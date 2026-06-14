import {
  Activity,
  CheckCircle2,
  XCircle,
  Ban,
  Loader2,
  RefreshCw,
} from "lucide-react"
import { Panel, EmptyHint } from "./Panel"
import { StepRow } from "./StepRow"
import { cn } from "@/lib/utils"
import type { RunStatus, Turn } from "@/lib/types"

const RUN_META: Record<
  RunStatus,
  { label: string; icon: typeof Activity; cls: string }
> = {
  idle: { label: "待命", icon: Activity, cls: "text-muted-foreground bg-secondary" },
  planning: { label: "规划中", icon: Loader2, cls: "text-primary bg-primary/10" },
  executing: { label: "执行中", icon: Loader2, cls: "text-primary bg-primary/10" },
  ok: {
    label: "成功",
    icon: CheckCircle2,
    cls: "text-[var(--color-success)] bg-[var(--color-success)]/10",
  },
  failed: { label: "失败", icon: XCircle, cls: "text-destructive bg-destructive/10" },
  aborted: {
    label: "已中断",
    icon: Ban,
    cls: "text-[var(--color-warning)] bg-[var(--color-warning)]/10",
  },
}

function StatusPill({ status }: { status: RunStatus }) {
  const m = RUN_META[status]
  const Icon = m.icon
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        m.cls
      )}
    >
      <Icon
        className={cn(
          "size-3.5",
          (status === "planning" || status === "executing") && "animate-spin"
        )}
      />
      {m.label}
    </span>
  )
}

export function ExecutionPanel({ turn }: { turn: Turn | null }) {
  return (
    <Panel
      step="03"
      title="执行状态"
      subtitle="逐步 Observation · 结构化反馈"
      icon={<Activity className="size-5" />}
      className=""
    >
      {!turn ? (
        <EmptyHint>
          执行进度、每一步的工具返回、
          <br />
          以及失败时的结构化错误会显示在这里。
        </EmptyHint>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              主计划 · {turn.steps.length} 步
            </span>
            <StatusPill status={turn.status} />
          </div>

          <div className="space-y-2">
            {turn.steps.map((res) => (
              <StepRow key={res.index} res={res} n={res.index + 1} />
            ))}
          </div>

          {turn.replan && (
            <div className="space-y-2 border-t border-dashed pt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-warning)]">
                <RefreshCw className="size-3.5" />
                重规划执行 · {turn.replan.steps.length} 步
              </div>
              {turn.replan.steps.map((res) => (
                <StepRow key={`r-${res.index}`} res={res} n={res.index + 1} />
              ))}
            </div>
          )}

          {turn.report && (
            <div
              className={cn(
                "rounded-xl border px-4 py-3.5",
                turn.status === "ok"
                  ? "border-[var(--color-success)]/25 bg-[var(--color-success)]/[0.05]"
                  : turn.status === "failed"
                    ? "border-destructive/25 bg-destructive/[0.04]"
                    : "border-border bg-secondary/40"
              )}
            >
              <div className="mb-1 text-xs font-semibold text-muted-foreground">
                LLM 回复用户
              </div>
              <p className="text-sm leading-relaxed text-foreground/90">
                {turn.report}
              </p>
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}
