import { useCallback, useRef, useState } from "react"
import type { Scenario, ScriptStep } from "./scenarios"
import type { StepResult, Turn } from "./types"

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function toStepResult(s: ScriptStep, index: number): StepResult {
  return {
    index,
    step: s.step,
    status: s.error ? "failed" : "ok",
    result: s.result,
    error: s.error,
  }
}

/**
 * Drives one scripted scenario into a live Turn, animating panel state:
 * planning -> per-step running/ok/failed -> (optional replan) -> final report.
 * Mirrors how a real execute_plan / ReAct stream would arrive over SSE.
 */
export function useRunner() {
  const [turn, setTurn] = useState<Turn | null>(null)
  const [busy, setBusy] = useState(false)
  const cancelled = useRef(false)

  const run = useCallback(async (scenario: Scenario) => {
    cancelled.current = false
    setBusy(true)

    const base: Turn = {
      id: `${scenario.key}-${Date.now()}`,
      instruction: scenario.instruction,
      thought: scenario.thought,
      plan: scenario.steps.map((s) => s.step),
      steps: scenario.steps.map((s, i) => ({
        index: i,
        step: s.step,
        status: "pending",
      })),
      status: "planning",
    }
    setTurn(base)
    await wait(700) // "LLM is planning…"
    if (cancelled.current) return setBusy(false)

    setTurn((t) => (t ? { ...t, status: "executing" } : t))

    // execute primary plan
    let failed = false
    for (let i = 0; i < scenario.steps.length; i++) {
      if (cancelled.current) return setBusy(false)
      setTurn((t) =>
        t
          ? {
              ...t,
              steps: t.steps.map((st) =>
                st.index === i ? { ...st, status: "running" } : st
              ),
            }
          : t
      )
      await wait(scenario.steps[i].durationMs)
      if (cancelled.current) return setBusy(false)
      const res = toStepResult(scenario.steps[i], i)
      setTurn((t) =>
        t
          ? { ...t, steps: t.steps.map((st) => (st.index === i ? res : st)) }
          : t
      )
      if (res.status === "failed") {
        failed = true
        break
      }
    }

    // failure -> replan branch (S5)
    if (failed && scenario.replan) {
      await wait(900)
      if (cancelled.current) return setBusy(false)
      const replanSteps: StepResult[] = scenario.replan.steps.map((s, i) => ({
        index: i,
        step: s.step,
        status: "pending",
      }))
      setTurn((t) =>
        t
          ? {
              ...t,
              replan: {
                thought: scenario.replan!.thought,
                plan: scenario.replan!.steps.map((s) => s.step),
                steps: replanSteps,
                status: "executing",
              },
            }
          : t
      )
      for (let i = 0; i < scenario.replan.steps.length; i++) {
        if (cancelled.current) return setBusy(false)
        setTurn((t) =>
          t && t.replan
            ? {
                ...t,
                replan: {
                  ...t.replan,
                  steps: t.replan.steps.map((st) =>
                    st.index === i ? { ...st, status: "running" } : st
                  ),
                },
              }
            : t
        )
        await wait(scenario.replan.steps[i].durationMs)
        if (cancelled.current) return setBusy(false)
        const res = toStepResult(scenario.replan.steps[i], i)
        setTurn((t) =>
          t && t.replan
            ? {
                ...t,
                replan: {
                  ...t.replan,
                  steps: t.replan.steps.map((st) =>
                    st.index === i ? res : st
                  ),
                },
              }
            : t
        )
      }
      setTurn((t) =>
        t && t.replan
          ? { ...t, replan: { ...t.replan, status: "ok" } }
          : t
      )
    }

    await wait(500)
    setTurn((t) =>
      t
        ? {
            ...t,
            status: failed ? "failed" : "ok",
            report: scenario.report,
          }
        : t
    )
    setBusy(false)
  }, [])

  const reset = useCallback(() => {
    cancelled.current = true
    setTurn(null)
    setBusy(false)
  }, [])

  return { turn, busy, run, reset }
}
