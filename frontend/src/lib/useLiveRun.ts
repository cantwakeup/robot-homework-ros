import { useCallback, useEffect, useRef, useState } from "react"
import type {
  PlanStep,
  StepResult,
  ToolError,
  ToolName,
  Turn,
} from "./types"

// Events emitted by ui_events.py on the MCP server, fanned out by bridge/server.py.
interface BridgeEvent {
  type:
    | "tool_start"
    | "tool_result"
    | "plan_start"
    | "user_instruction"
    | "report"
  session?: string
  ts?: number
  tool?: ToolName
  args?: Record<string, string>
  result?: { status?: string; code?: string; reason?: string; suggestion?: string }
  plan?: PlanStep[]
  text?: string
  status?: string
}

export type LiveStatus = "connecting" | "online" | "offline"

const OBSERVATION_TOOLS = new Set(["get_robot_context", "get_action_library"])

function toError(r: BridgeEvent["result"]): ToolError | undefined {
  if (!r || r.status !== "failed") return undefined
  return {
    code: (r.code as ToolError["code"]) ?? "INTERNAL_ERROR",
    reason: r.reason ?? "工具执行失败",
    suggestion: r.suggestion ?? "查看日志或重试",
  }
}

/**
 * Live mode: mirrors the Claude-Code <-> MCP tool stream into a Turn, driven by
 * SSE from the bridge. Each tool_start appends a running step; the matching
 * tool_result resolves it. This is the same Turn shape demo mode produces, so
 * the three panels render identically — only the data source differs.
 */
export function useLiveRun(enabled: boolean) {
  const [status, setStatus] = useState<LiveStatus>("offline")
  const [turn, setTurn] = useState<Turn | null>(null)
  const esRef = useRef<EventSource | null>(null)
  // index of the in-flight (running) step within turn.steps
  const runningIdx = useRef<number>(-1)

  const reset = useCallback(() => {
    setTurn(null)
    runningIdx.current = -1
  }, [])

  const handle = useCallback((ev: BridgeEvent) => {
    if (ev.type === "user_instruction") {
      runningIdx.current = -1
      setTurn({
        id: `live-${ev.ts ?? Date.now()}`,
        instruction: ev.text ?? "(实时指令)",
        plan: [],
        steps: [],
        status: "executing",
      })
      return
    }

    if (ev.type === "tool_start" && ev.tool) {
      const step: PlanStep = { tool: ev.tool, args: ev.args ?? {} }
      setTurn((t) => {
        const base: Turn =
          t ?? {
            id: `live-${Date.now()}`,
            instruction: "（来自 Claude Code 的实时会话）",
            plan: [],
            steps: [],
            status: "executing",
          }
        const idx = base.steps.length
        runningIdx.current = idx
        const sr: StepResult = { index: idx, step, status: "running" }
        return {
          ...base,
          status: "executing",
          plan: [...base.plan, step],
          steps: [...base.steps, sr],
        }
      })
      return
    }

    if (ev.type === "tool_result" && ev.tool) {
      const err = toError(ev.result)
      setTurn((t) => {
        if (!t) return t
        const idx = runningIdx.current
        // resolve the running step; if none matched (e.g. observation-only), append.
        let steps = t.steps
        if (idx >= 0 && steps[idx] && steps[idx].status === "running") {
          steps = steps.map((s, i) =>
            i === idx
              ? {
                  ...s,
                  status: err ? "failed" : "ok",
                  error: err,
                  result: JSON.stringify(ev.result ?? {}),
                }
              : s
          )
        } else {
          const newIdx = steps.length
          steps = [
            ...steps,
            {
              index: newIdx,
              step: { tool: ev.tool!, args: ev.args ?? {} },
              status: err ? "failed" : "ok",
              error: err,
              result: JSON.stringify(ev.result ?? {}),
            },
          ]
        }
        runningIdx.current = -1
        const failed = steps.some((s) => s.status === "failed")
        // an observation tool result doesn't end the turn; a failed pick/place might
        const isObs = OBSERVATION_TOOLS.has(ev.tool!)
        return {
          ...t,
          steps,
          plan: t.plan.length ? t.plan : steps.map((s) => s.step),
          status: failed && !isObs ? "failed" : t.status,
        }
      })
      return
    }

    if (ev.type === "report") {
      setTurn((t) =>
        t
          ? {
              ...t,
              report: ev.text,
              status:
                ev.status === "failed"
                  ? "failed"
                  : ev.status === "aborted"
                    ? "aborted"
                    : "ok",
            }
          : t
      )
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      esRef.current?.close()
      esRef.current = null
      setStatus("offline")
      return
    }
    setStatus("connecting")
    const es = new EventSource("/api/events")
    esRef.current = es
    es.onopen = () => setStatus("online")
    es.onerror = () => setStatus("connecting") // EventSource auto-retries
    es.onmessage = (m) => {
      try {
        handle(JSON.parse(m.data) as BridgeEvent)
      } catch {
        /* ignore malformed */
      }
    }
    return () => {
      es.close()
      esRef.current = null
    }
  }, [enabled, handle])

  return { status, turn, reset }
}
