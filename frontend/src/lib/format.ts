import type { PlanStep, ToolName } from "./types"

export const TOOL_LABEL: Record<ToolName, string> = {
  scan_scene: "扫描场景",
  pick_object: "抓取",
  place_at: "放置",
  get_robot_context: "读取上下文",
  abort_current_task: "中断任务",
}

const OFFSET_LABEL: Record<string, string> = {
  above: "上方",
  left_of: "左侧",
  right_of: "右侧",
  front_of: "前方",
  behind: "后方",
}

/** Render a plan step the way the LLM "spoke" it: tool(args). */
export function stepSignature(step: PlanStep): string {
  const a = step.args
  switch (step.tool) {
    case "scan_scene":
      return "scan_scene()"
    case "get_robot_context":
      return "get_robot_context()"
    case "abort_current_task":
      return "abort_current_task()"
    case "pick_object":
      return `pick_object(${a.id ?? "?"})`
    case "place_at":
      return `place_at(${a.target_id ?? "?"}, ${a.offset ?? "?"})`
    default:
      return `${step.tool}(${Object.values(a).join(", ")})`
  }
}

/** Human one-liner for the plan-summary chip row. */
export function stepHuman(step: PlanStep): string {
  const a = step.args
  switch (step.tool) {
    case "scan_scene":
      return "观察桌面"
    case "get_robot_context":
      return "读取运行时状态"
    case "abort_current_task":
      return "中断当前动作"
    case "pick_object":
      return `抓起 ${a.id}`
    case "place_at":
      return `放到 ${a.target_id} ${OFFSET_LABEL[a.offset] ?? a.offset}`
    default:
      return step.tool
  }
}
