// Scripted demo scenarios mirroring DESIGN.md §3.5 (S1–S6). Each is a realistic
// trace of one turn: instruction -> LLM plan -> stepwise tool results, using the
// exact tool contract and error codes from §4.2–§4.3. The player (driver.ts)
// replays these with timing so the three-panel UI animates like a live run.
//
// These are the same shapes a live MCP/LLM bridge would stream — swapping in the
// real backend means feeding the panels real StepResults instead of scripted ones.

import type { Offset, PlanStep, ToolError } from "./types"

export interface ScriptStep {
  step: PlanStep
  // simulated tool latency (ms) before the result lands
  durationMs: number
  result?: string
  error?: ToolError
}

export interface Scenario {
  key: string
  tag: string // S1 / S3 / S5 ...
  title: string
  instruction: string
  point: string // what this scenario proves about generality
  thought: string
  steps: ScriptStep[]
  // optional failure->replan continuation (S5)
  replan?: {
    thought: string
    steps: ScriptStep[]
  }
  report: string
}

const ok = (s: string) => s

export const SCENARIOS: Scenario[] = [
  {
    key: "s1",
    tag: "S1",
    title: "基线 · 放置",
    instruction: "把红方块放到盘子里",
    point: "名词 grounding：自然语言 → 持久 object_id → pick/place",
    thought: "需要先观察场景拿到 id，再抓红块、放到蓝盘上方。",
    steps: [
      {
        step: { tool: "scan_scene", args: {} },
        durationMs: 900,
        result: ok(
          '{"status":"ok","objects":[{"id":"red_block_01","label":"red_block"},{"id":"green_block_01","label":"green_block"},{"id":"blue_plate_01","label":"blue_plate"}]}'
        ),
      },
      {
        step: { tool: "pick_object", args: { id: "red_block_01" } },
        durationMs: 2600,
        result: ok('{"status":"ok","id":"red_block_01"}'),
      },
      {
        step: {
          tool: "place_at",
          args: { target_id: "blue_plate_01", offset: "above" as Offset },
        },
        durationMs: 2200,
        result: ok('{"status":"ok","target_id":"blue_plate_01"}'),
      },
    ],
    report: "已完成：红方块已放进蓝盘子。",
  },

  {
    key: "s3",
    tag: "S3",
    title: "组合推理 · 交换",
    instruction: "交换红方块和绿方块的位置",
    point: "没有“交换”原语——LLM 自己推出临时位中转，纯组合拆解",
    thought:
      "没有 swap 工具。思路：红块先挪到临时位（绿块右侧），绿块移到红块原位，再把红块放到绿块原位。需要 4 步。",
    steps: [
      {
        step: { tool: "scan_scene", args: {} },
        durationMs: 850,
        result: ok(
          '{"status":"ok","objects":[{"id":"red_block_01","label":"red_block"},{"id":"green_block_01","label":"green_block"}]}'
        ),
      },
      {
        step: { tool: "pick_object", args: { id: "red_block_01" } },
        durationMs: 2400,
        result: ok('{"status":"ok","id":"red_block_01"}'),
      },
      {
        step: {
          tool: "place_at",
          args: { target_id: "green_block_01", offset: "right_of" as Offset },
        },
        durationMs: 2100,
        result: ok('{"status":"ok","target_id":"green_block_01"}'),
      },
      {
        step: { tool: "pick_object", args: { id: "green_block_01" } },
        durationMs: 2400,
        result: ok('{"status":"ok","id":"green_block_01"}'),
      },
    ],
    report:
      "红、绿方块位置已交换（红块经临时位中转）。受限 8 步内完成组合拆解。",
  },

  {
    key: "s5",
    tag: "S5",
    title: "失败反馈 · 重规划（核心）",
    instruction: "把红方块放到盘子里",
    point:
      "执行中目标被移走 → 结构化错误 → 读运行时上下文 → 针对性重规划，而非盲目重试",
    thought: "标准流程：scan → pick(红) → place(蓝盘上方)。",
    steps: [
      {
        step: { tool: "scan_scene", args: {} },
        durationMs: 800,
        result: ok(
          '{"status":"ok","objects":[{"id":"red_block_01","label":"red_block"},{"id":"blue_plate_01","label":"blue_plate"}]}'
        ),
      },
      {
        step: { tool: "pick_object", args: { id: "red_block_01" } },
        durationMs: 2600,
        // target physically removed mid-run -> inner loop loses sight of it
        error: {
          code: "OBJECT_NOT_VISIBLE",
          reason: "red_block_01 在视野外，相机最后一次见到它是 6 秒前",
          suggestion: "调用 scan_scene 重新定位，或要求用户把物体移回工作区",
        },
      },
    ],
    replan: {
      thought:
        "pick 失败，错误码 OBJECT_NOT_VISIBLE。不盲目重试——先看运行时上下文，再重新扫描确认物体是否还在。",
      steps: [
        {
          step: { tool: "get_robot_context", args: {} },
          durationMs: 500,
          result: ok(
            '{"status":"ok","scene":{"fresh":true,"objects":[{"id":"blue_plate_01","label":"blue_plate","in_workspace":true}]},"last_error":{"code":"OBJECT_NOT_VISIBLE"},"recommended_next_step":"scan_scene"}'
          ),
        },
        {
          step: { tool: "scan_scene", args: {} },
          durationMs: 850,
          result: ok('{"status":"ok","objects":[{"id":"blue_plate_01","label":"blue_plate"}]}'),
        },
      ],
    },
    report:
      "无法完成：红方块已不在工作区（重扫后仍未发现）。蓝盘仍在原位。请把红方块放回桌面后再让我继续。",
  },
]
