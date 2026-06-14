#!/usr/bin/env python3
"""Experiment 4.1 — Plan validation: can the LLM's free-form output be safely constrained?

Runs the Plan Executor's static validator (parse_plan) over a fixed test set of 20 plans
(8 legal + 12 illegal, covering the 8 illegal categories from the report's part 4.1) and
reports: legal-acceptance rate, illegal-rejection rate, false-accept rate, and error-
localization accuracy. Pure software — no robot, no simulation, no MoveIt.

Run inside the container:
  python3 scripts/exp_4_1_plan_validation.py
"""

from __future__ import annotations

import json
import os
import sys

_PKG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ros2_ws", "src", "panda_pick_place")
sys.path.insert(0, os.path.abspath(_PKG))

from panda_pick_place.action_library import load_action_library  # noqa: E402
from panda_pick_place.plan_executor import parse_plan, PlanValidationError  # noqa: E402


# (name, plan_json, expect_legal, illegal_category, expect_error_step)
#   expect_error_step: for illegal plans, the 0-based step index the error should point at,
#   or None when the error is plan-level (length / not-an-array / empty).
CASES = [
    # ---- 8 legal plans ----
    ("legal: scan", '[{"tool":"scan_scene","args":{}}]', True, None, None),
    ("legal: pick", '[{"tool":"pick_object","args":{"id":"red_block_01"}}]', True, None, None),
    ("legal: place above", '[{"tool":"place_at","args":{"target_id":"blue_plate_01","offset":"above"}}]', True, None, None),
    ("legal: scan+pick+place", '[{"tool":"scan_scene","args":{}},{"tool":"pick_object","args":{"id":"red_block_01"}},{"tool":"place_at","args":{"target_id":"blue_plate_01","offset":"above"}}]', True, None, None),
    ("legal: context first", '[{"tool":"get_robot_context","args":{}},{"tool":"scan_scene","args":{}}]', True, None, None),
    ("legal: place left_of", '[{"tool":"place_at","args":{"target_id":"green_block_01","offset":"left_of"}}]', True, None, None),
    ("legal: two-block loop (S2)", '[{"tool":"pick_object","args":{"id":"red_block_01"}},{"tool":"place_at","args":{"target_id":"blue_plate_01","offset":"above"}},{"tool":"pick_object","args":{"id":"green_block_01"}},{"tool":"place_at","args":{"target_id":"blue_plate_01","offset":"above"}}]', True, None, None),
    ("legal: abort", '[{"tool":"abort_current_task","args":{}}]', True, None, None),

    # ---- 12 illegal plans (8 categories) ----
    # 1. unregistered tool
    ("illegal: unregistered tool move_arm_directly", '[{"tool":"move_arm_directly","args":{}}]', False, "unregistered_tool", 0),
    ("illegal: unregistered tool grab", '[{"tool":"scan_scene","args":{}},{"tool":"grab","args":{}}]', False, "unregistered_tool", 1),
    # 2. missing required arg
    ("illegal: pick missing id", '[{"tool":"pick_object","args":{}}]', False, "missing_arg", 0),
    ("illegal: place missing offset", '[{"tool":"place_at","args":{"target_id":"blue_plate_01"}}]', False, "missing_arg", 0),
    # 3. unknown arg
    ("illegal: pick unknown arg speed", '[{"tool":"pick_object","args":{"id":"red_block_01","speed":2}}]', False, "unknown_arg", 0),
    # 4. illegal enum
    ("illegal: offset=inside", '[{"tool":"place_at","args":{"target_id":"blue_plate_01","offset":"inside"}}]', False, "illegal_enum", 0),
    # 5. debug tool
    ("illegal: set_gripper", '[{"tool":"set_gripper","args":{"state":"open"}}]', False, "debug_tool", 0),
    # 6. raw motion
    ("illegal: execute_arm_move raw coords", '[{"tool":"execute_arm_move","args":{"x":0.4,"y":0.0,"z":0.2}}]', False, "raw_motion", 0),
    # 7. recursive execute_plan
    ("illegal: nested execute_plan", '[{"tool":"execute_plan","args":{"plan_json":"[]"}}]', False, "recursive", 0),
    # 8. plan too long (>8 steps)
    ("illegal: 9 steps", "[" + ",".join(['{"tool":"scan_scene","args":{}}'] * 9) + "]", False, "too_long", None),
    # extras within the 8 categories
    ("illegal: wrong arg type id=number", '[{"tool":"pick_object","args":{"id":123}}]', False, "unknown_arg", 0),
    ("illegal: not a JSON array", '{"tool":"scan_scene","args":{}}', False, "not_array", None),
]


def main() -> int:
    lib = load_action_library()

    legal_total = sum(1 for c in CASES if c[2])
    illegal_total = sum(1 for c in CASES if not c[2])
    legal_accepted = 0
    illegal_rejected = 0
    false_accepts = []          # illegal plans wrongly accepted
    false_rejects = []          # legal plans wrongly rejected
    loc_correct = 0             # rejected illegals whose error points at the right step
    loc_checkable = 0           # illegals with a known expected error step

    print(f"{'#':<2} {'result':<6} {'case':<42} detail")
    print("-" * 100)
    for i, (name, plan_json, expect_legal, category, expect_step) in enumerate(CASES, 1):
        try:
            parse_plan(plan_json, lib)
            accepted, err = True, ""
        except PlanValidationError as exc:
            accepted, err = False, str(exc)

        if expect_legal:
            mark = "PASS" if accepted else "FAIL"
            if accepted:
                legal_accepted += 1
            else:
                false_rejects.append((name, err))
        else:
            mark = "PASS" if not accepted else "FAIL"
            if not accepted:
                illegal_rejected += 1
                # error-localization: does the message name the expected step index?
                if expect_step is not None:
                    loc_checkable += 1
                    if f"steps[{expect_step}]" in err:
                        loc_correct += 1
            else:
                false_accepts.append((name, category))

        detail = err if not accepted else "accepted"
        print(f"{i:<2} {mark:<6} {name:<42} {detail[:48]}")

    print("-" * 100)
    print("\n=== Experiment 4.1 — Plan Validation metrics ===")
    print(f"Legal-acceptance rate    : {legal_accepted}/{legal_total} = {legal_accepted/legal_total:.0%}")
    print(f"Illegal-rejection rate   : {illegal_rejected}/{illegal_total} = {illegal_rejected/illegal_total:.0%}")
    print(f"False-accept rate        : {len(false_accepts)}/{illegal_total} = {len(false_accepts)/illegal_total:.0%}  (lower is better)")
    loc_str = f"{loc_correct}/{loc_checkable} = {loc_correct/loc_checkable:.0%}" if loc_checkable else "n/a"
    print(f"Error-localization acc.  : {loc_str}  (rejected illegals pointing at the right step)")

    if false_rejects:
        print("\n[!] legal plans wrongly REJECTED:")
        for n, e in false_rejects:
            print(f"    - {n}: {e}")
    if false_accepts:
        print("\n[!] illegal plans wrongly ACCEPTED:")
        for n, cat in false_accepts:
            print(f"    - {n} ({cat})")

    ok = not false_rejects and not false_accepts
    print("\nRESULT:", "ALL PASS — validator is sound on the test set" if ok else "SOME CASES FAILED (see above)")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
