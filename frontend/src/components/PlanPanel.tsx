import { BrainCircuit, ArrowRight, Lightbulb, RefreshCw } from "lucide-react"
import { Panel, EmptyHint } from "./Panel"
import { stepHuman, stepSignature } from "@/lib/format"
import type { PlanStep, Turn } from "@/lib/types"

function PlanFlow({ plan }: { plan: PlanStep[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {plan.map((s, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <div className="rounded-lg border bg-secondary/60 px-2.5 py-1.5">
            <div className="font-mono text-xs font-medium text-foreground">
              {stepSignature(s)}
            </div>
            <div className="text-[11px] text-muted-foreground">{stepHuman(s)}</div>
          </div>
          {i < plan.length - 1 && (
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/50" />
          )}
        </div>
      ))}
    </div>
  )
}

function Thought({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-primary/15 bg-primary/[0.04] px-3.5 py-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-primary">
        <Lightbulb className="size-3.5" />
        Thought
      </div>
      <p className="text-sm leading-relaxed text-foreground/85">{text}</p>
    </div>
  )
}

export function PlanPanel({ turn }: { turn: Turn | null }) {
  return (
    <Panel
      step="02"
      title="LLM 规划"
      subtitle="拆解为受限原语词汇表上的计划"
      icon={<BrainCircuit className="size-5" />}
    >
      {!turn ? (
        <EmptyHint>
          选择一个场景或输入指令，
          <br />
          LLM 的拆解计划会显示在这里。
        </EmptyHint>
      ) : (
        <div className="space-y-4">
          {turn.thought && <Thought text={turn.thought} />}

          <div>
            <div className="mb-2 text-xs font-medium text-muted-foreground">
              工具序列
            </div>
            <PlanFlow plan={turn.plan} />
          </div>

          {turn.replan && (
            <div className="space-y-3 border-t border-dashed pt-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-warning)]">
                <RefreshCw className="size-3.5" />
                失败后重规划
              </div>
              <Thought text={turn.replan.thought} />
              <div>
                <div className="mb-2 text-xs font-medium text-muted-foreground">
                  修补计划
                </div>
                <PlanFlow plan={turn.replan.plan} />
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}
