import {
  CheckCircle2,
  XCircle,
  Loader2,
  Circle,
  Ban,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { stepSignature, TOOL_LABEL } from "@/lib/format"
import type { StepResult } from "@/lib/types"

const STATUS_META = {
  pending: { icon: Circle, color: "text-muted-foreground/40", ring: "border-border" },
  running: { icon: Loader2, color: "text-primary", ring: "border-primary/40" },
  ok: { icon: CheckCircle2, color: "text-[var(--color-success)]", ring: "border-[var(--color-success)]/30" },
  failed: { icon: XCircle, color: "text-destructive", ring: "border-destructive/40" },
  aborted: { icon: Ban, color: "text-[var(--color-warning)]", ring: "border-[var(--color-warning)]/40" },
} as const

export function StepRow({ res, n }: { res: StepResult; n: number }) {
  const meta = STATUS_META[res.status]
  const Icon = meta.icon
  return (
    <div
      className={cn(
        "rounded-lg border bg-card/60 px-3 py-2.5 transition-all",
        meta.ring,
        res.status === "running" && "shadow-sm ring-1 ring-primary/10",
        res.status === "pending" && "opacity-60"
      )}
    >
      <div className="flex items-center gap-2.5">
        <span className="flex size-5 shrink-0 items-center justify-center text-[11px] font-medium text-muted-foreground">
          {n}
        </span>
        <Icon
          className={cn(
            "size-4 shrink-0",
            meta.color,
            res.status === "running" && "animate-spin"
          )}
        />
        <span className="text-sm font-medium">{TOOL_LABEL[res.step.tool]}</span>
        <code className="ml-auto truncate font-mono text-xs text-muted-foreground">
          {stepSignature(res.step)}
        </code>
      </div>

      {res.error && (
        <div className="mt-2 ml-7 rounded-md border border-destructive/20 bg-destructive/5 px-2.5 py-2">
          <div className="flex items-center gap-2">
            <span className="rounded bg-destructive/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-destructive">
              {res.error.code}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-destructive/90">
            {res.error.reason}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            建议：{res.error.suggestion}
          </p>
        </div>
      )}

      {res.result && res.status === "ok" && (
        <code className="mt-1.5 ml-7 block truncate font-mono text-[11px] text-muted-foreground/70">
          ← {res.result}
        </code>
      )}
    </div>
  )
}
