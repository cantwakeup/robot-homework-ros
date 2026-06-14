// Mirrors the MCP tool contract in DESIGN.md §4.2–§4.3 and §4.5.3.
// The frontend is a transparency layer (§3.4): it only renders these shapes.

export type ToolName =
  | "scan_scene"
  | "pick_object"
  | "place_at"
  | "get_robot_context"
  | "abort_current_task"

export type Offset = "above" | "left_of" | "right_of" | "front_of" | "behind"

export interface PlanStep {
  tool: ToolName
  args: Record<string, string>
}

// §4.3 error codes (pinned enum).
export type ErrorCode =
  | "OBJECT_NOT_VISIBLE"
  | "UNKNOWN_OBJECT_ID"
  | "OUT_OF_REACH"
  | "MOTION_PLANNING_FAILED"
  | "MOTION_COLLISION"
  | "GRASP_PLANNING_FAILED"
  | "GRIPPER_SLIPPED"
  | "SERVO_TIMEOUT"
  | "SERVO_ABORTED"
  | "INTERNAL_ERROR"

export interface ToolError {
  code: ErrorCode
  reason: string
  suggestion: string
}

export type StepStatus = "pending" | "running" | "ok" | "failed" | "aborted"

// One executed step's Observation, as surfaced by execute_plan's steps[] (§4.5.3).
export interface StepResult {
  index: number
  step: PlanStep
  status: StepStatus
  // free-form one-line result, e.g. `{"status":"ok","id":"red_block_01"}`
  result?: string
  error?: ToolError
}

export type RunStatus = "idle" | "planning" | "executing" | "ok" | "failed" | "aborted"

// A "turn": user instruction -> LLM plan -> stepwise execution.
// On S5-style failure->replan the same turn carries a follow-up plan.
export interface Turn {
  id: string
  instruction: string
  // LLM's narration before acting (ReAct Thought), optional.
  thought?: string
  plan: PlanStep[]
  steps: StepResult[]
  status: RunStatus
  // When the LLM replans after a failure, this holds the recovery narration.
  replan?: {
    thought: string
    plan: PlanStep[]
    steps: StepResult[]
    status: RunStatus
  }
  // Final natural-language report back to the user.
  report?: string
}
