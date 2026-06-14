import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function Panel({
  step,
  title,
  subtitle,
  icon,
  children,
  className,
}: {
  step: string
  title: string
  subtitle: string
  icon: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        "flex min-h-0 flex-col rounded-2xl border bg-card shadow-sm",
        className
      )}
    >
      <header className="flex items-center gap-3 border-b px-5 py-4">
        <div className="flex size-9 items-center justify-center rounded-xl bg-primary/8 text-primary">
          {icon}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
              {step}
            </span>
            <h2 className="truncate text-sm font-semibold">{title}</h2>
          </div>
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
    </section>
  )
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-32 items-center justify-center px-4 text-center text-sm text-muted-foreground/70">
      {children}
    </div>
  )
}
