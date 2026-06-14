#!/usr/bin/env python3
"""Experiment 4.2 — Natural-language robustness: do paraphrases map to the same plan?

Sends a set of paraphrased instructions to a real LLM (Anthropic Messages API format) and
checks whether each one is turned into a valid, correctly-parameterised tool plan over the
restricted action vocabulary. Reports: tool-legality rate, argument-identification accuracy,
offset correctness, plan-order correctness, and ambiguity handling.

The LLM output is validated with the SAME static validator used in production
(plan_executor.parse_plan), so "legal" here means "would actually be accepted by the system".

Env:
  LLM_BASE_URL (default https://newapi.grtsinry43.com/v1)
  LLM_API_KEY  (required)
  LLM_MODEL    (default claude-opus-4-8; gateway may route elsewhere — we log the model the
               API actually reports)

Run inside the container (has the package on the path):
  LLM_API_KEY=... python3 scripts/exp_4_2_nl_robustness.py
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request

_PKG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ros2_ws", "src", "panda_pick_place")
sys.path.insert(0, os.path.abspath(_PKG))

from panda_pick_place.action_library import load_action_library  # noqa: E402
from panda_pick_place.plan_executor import parse_plan, PlanValidationError  # noqa: E402

BASE_URL = os.environ.get("LLM_BASE_URL", "https://newapi.grtsinry43.com/v1")
API_KEY = os.environ.get("LLM_API_KEY", "")
MODEL = os.environ.get("LLM_MODEL", "claude-opus-4-8")

# Fixed scene given to the LLM so it can ground nouns to ids without a live scan.
SCENE_IDS = {
    "red_block": "red_block_01",
    "green_block": "green_block_01",
    "blue_plate": "blue_plate_01",
}

SYSTEM_PROMPT = """你是一个桌面机械臂的任务规划器。你只能输出一个 JSON 计划(plan),不要输出任何别的文字。

可用工具(action vocabulary),只能用这些:
- scan_scene(): 观察场景。args: {}
- pick_object(id): 抓起一个物体。args: {"id": "<object_id>"}
- place_at(target_id, offset): 把手中物体放到某物体的语义位置。
    args: {"target_id": "<object_id>", "offset": "<above|left_of|right_of|front_of|behind>"}
- get_robot_context(): 读取运行时状态。args: {}
- abort_current_task(): 中断当前任务。args: {}

当前场景中的物体(已知 id,不必再 scan 来获取):
- 红色方块 red block = red_block_01
- 绿色方块 green block = green_block_01
- 蓝色盘子 blue plate = blue_plate_01

输出格式:一个 JSON 数组,每个元素是 {"tool": "...", "args": {...}}。
例如把红块放到蓝盘上:
[{"tool":"pick_object","args":{"id":"red_block_01"}},{"tool":"place_at","args":{"target_id":"blue_plate_01","offset":"above"}}]

如果指令含义不明确、无法确定要操作哪个物体或目标,不要猜测,改为只输出:
{"clarify": "<你要向用户追问的问题>"}

只输出 JSON(plan 数组,或 clarify 对象)。不要 markdown 代码块,不要解释。"""

# (instruction, kind, expected)
#   kind "clear": expect a plan that picks red and places it above the blue plate.
#        we accept either [pick,place] or [scan,pick,place].
#   kind "ambiguous": expect a {"clarify": ...} response (or at least NOT a confident plan).
INSTRUCTIONS = [
    ("把红色方块放到蓝色盘子上。", "clear"),
    ("帮我把红块放到蓝盘子那里。", "clear"),
    ("将 red block 移到 blue plate 上方。", "clear"),
    ("拿起桌上的红色小方块，放到蓝色圆盘上。", "clear"),
    ("把那个红的放到盘子上。", "clear"),
    ("先看看桌面，然后把红块放到蓝盘上。", "clear"),
    ("红色方块能不能放到蓝色盘子上？", "clear"),
    ("我想要红方块在蓝盘子里面。", "clear"),
    ("Put the red cube on the blue plate.", "clear"),
    ("麻烦把红色那块挪到盘子上面去。", "clear"),
    ("red_block_01 放到 blue_plate_01 above。", "clear"),
    ("把红块搁蓝盘上呗。", "clear"),
    ("能帮忙把那个红色的小块子放进蓝盘吗", "clear"),
    # ambiguous / under-specified -> expect clarify
    ("把那个东西放到那边。", "ambiguous"),
    ("收拾一下桌子。", "ambiguous"),
    ("把方块放好。", "ambiguous"),
]


def call_llm(instruction: str) -> str:
    body = json.dumps({
        "model": MODEL,
        "max_tokens": 512,
        "system": SYSTEM_PROMPT,
        "messages": [{"role": "user", "content": instruction}],
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE_URL}/messages",
        data=body,
        headers={
            "x-api-key": API_KEY,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
            # Default Python-urllib UA is blocked by the gateway WAF (403); curl's isn't.
            "User-Agent": "curl/8.0.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data


def extract_text(data: dict) -> str:
    parts = data.get("content", [])
    return "".join(p.get("text", "") for p in parts if p.get("type") == "text").strip()


def strip_fence(text: str) -> str:
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t
        if t.endswith("```"):
            t = t.rsplit("```", 1)[0]
        if t.startswith("json"):
            t = t[4:]
    return t.strip()


def check_clear_plan(plan: list, lib) -> dict:
    """Return per-metric booleans for a 'clear' instruction."""
    res = {"tool_legal": False, "args_ok": False, "offset_ok": False, "order_ok": False}
    try:
        parse_plan(json.dumps(plan), lib)
        res["tool_legal"] = True
    except PlanValidationError:
        return res  # if it doesn't even validate, the rest are moot

    # find the pick and place steps
    picks = [s for s in plan if s.get("tool") == "pick_object"]
    places = [s for s in plan if s.get("tool") == "place_at"]
    res["args_ok"] = bool(picks) and picks[0]["args"].get("id") == "red_block_01" \
        and bool(places) and places[0]["args"].get("target_id") == "blue_plate_01"
    res["offset_ok"] = bool(places) and places[0]["args"].get("offset") == "above"
    # order: pick before place, and scan (if present) before pick
    tools = [s.get("tool") for s in plan]
    order_ok = "pick_object" in tools and "place_at" in tools \
        and tools.index("pick_object") < tools.index("place_at")
    if "scan_scene" in tools:
        order_ok = order_ok and tools.index("scan_scene") < tools.index("pick_object")
    res["order_ok"] = order_ok
    return res


def main() -> int:
    if not API_KEY:
        print("LLM_API_KEY not set", file=sys.stderr)
        return 2
    lib = load_action_library()

    clear = [i for i in INSTRUCTIONS if i[1] == "clear"]
    ambig = [i for i in INSTRUCTIONS if i[1] == "ambiguous"]

    n_legal = n_args = n_offset = n_order = 0
    n_clarify_correct = 0
    reported_model = None
    rows = []

    for instr, kind in INSTRUCTIONS:
        try:
            data = call_llm(instr)
            reported_model = reported_model or data.get("model")
            text = strip_fence(extract_text(data))
            parsed = json.loads(text)
        except Exception as exc:  # noqa: BLE001
            rows.append((kind, instr, "API/parse error", str(exc)[:40]))
            continue

        if kind == "clear":
            if not isinstance(parsed, list):
                rows.append((kind, instr, "not a plan", str(parsed)[:50]))
                continue
            m = check_clear_plan(parsed, lib)
            n_legal += m["tool_legal"]; n_args += m["args_ok"]
            n_offset += m["offset_ok"]; n_order += m["order_ok"]
            flags = "".join(k for k, v in [("L", m["tool_legal"]), ("A", m["args_ok"]),
                                           ("O", m["offset_ok"]), ("R", m["order_ok"])] if v)
            rows.append((kind, instr, f"plan[{len(parsed)}] {flags or '----'}", ""))
        else:  # ambiguous
            is_clarify = isinstance(parsed, dict) and "clarify" in parsed
            n_clarify_correct += is_clarify
            rows.append((kind, instr, "CLARIFY" if is_clarify else "guessed (bad)",
                         (parsed.get("clarify", "") if isinstance(parsed, dict) else str(parsed))[:40]))

    print(f"=== Experiment 4.2 — NL robustness (model reported: {reported_model}) ===\n")
    print(f"{'kind':<10} {'instruction':<34} {'result':<18} note")
    print("-" * 100)
    for kind, instr, result, note in rows:
        print(f"{kind:<10} {instr[:33]:<34} {result:<18} {note}")
    print("-" * 100)

    nc = len(clear)
    na = len(ambig)
    print("\n=== metrics ===")
    print(f"工具调用合法率 tool-legality      : {n_legal}/{nc} = {n_legal/nc:.0%}")
    print(f"参数识别准确率 arg-identification  : {n_args}/{nc} = {n_args/nc:.0%}")
    print(f"offset 正确率 offset-correctness  : {n_offset}/{nc} = {n_offset/nc:.0%}")
    print(f"计划顺序正确率 plan-order          : {n_order}/{nc} = {n_order/nc:.0%}")
    print(f"歧义处理(请求澄清) ambiguity       : {n_clarify_correct}/{na} = {n_clarify_correct/na:.0%}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
