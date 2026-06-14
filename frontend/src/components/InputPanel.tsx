import { useState } from "react"
import { MessageSquareText, Mic, Send, RotateCcw, Sparkles } from "lucide-react"
import { Panel } from "./Panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { SCENARIOS, type Scenario } from "@/lib/scenarios"

export function InputPanel({
  busy,
  activeKey,
  onRun,
  onReset,
}: {
  busy: boolean
  activeKey?: string
  onRun: (s: Scenario) => void
  onReset: () => void
}) {
  const [text, setText] = useState("")
  const [voice, setVoice] = useState(false)

  const submitText = () => {
    const t = text.trim()
    if (!t || busy) return
    // Match a demo scenario by instruction; fall back to S1's flow shape.
    const match =
      SCENARIOS.find((s) => s.instruction === t) ??
      (t.includes("交换") ? SCENARIOS.find((s) => s.key === "s3") : undefined) ??
      SCENARIOS[0]
    onRun({ ...match, instruction: t })
  }

  return (
    <Panel
      step="01"
      title="用户输入"
      subtitle="自然语言指令（文字 / 语音）"
      icon={<MessageSquareText className="size-5" />}
    >
      <div className="flex h-full flex-col gap-4">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitText()}
              placeholder={voice ? "语音输入已开启…（演示用文字）" : "例如：把红方块放到盘子里"}
              disabled={busy}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setVoice((v) => !v)}
              title="语音输入开关"
              className={cn(
                "absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md transition-colors",
                voice
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:bg-accent"
              )}
            >
              <Mic className="size-4" />
            </button>
          </div>
          <Button onClick={submitText} disabled={busy || !text.trim()} size="icon">
            <Send className="size-4" />
          </Button>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="size-3.5" />
            验收场景（点击运行）
          </div>
          <div className="grid gap-2">
            {SCENARIOS.map((s) => (
              <button
                key={s.key}
                disabled={busy}
                onClick={() => {
                  setText(s.instruction)
                  onRun(s)
                }}
                className={cn(
                  "group rounded-xl border bg-card px-3.5 py-3 text-left transition-all hover:border-primary/40 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50",
                  activeKey === s.key && "border-primary/50 bg-primary/[0.03] shadow-sm"
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                    {s.tag}
                  </span>
                  <span className="text-sm font-medium">{s.title}</span>
                </div>
                <p className="mt-1 text-sm text-foreground/80">“{s.instruction}”</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {s.point}
                </p>
              </button>
            ))}
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setText("")
            onReset()
          }}
          disabled={busy}
          className="mt-auto self-start text-muted-foreground"
        >
          <RotateCcw className="size-3.5" />
          清空
        </Button>
      </div>
    </Panel>
  )
}
