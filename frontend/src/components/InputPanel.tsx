import { useState } from "react"
import {
  MessageSquareText,
  Mic,
  Send,
  RotateCcw,
  Sparkles,
  Radio,
  Terminal,
} from "lucide-react"
import { Panel } from "./Panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { SCENARIOS, type Scenario } from "@/lib/scenarios"

type Mode = "demo" | "live"
type LiveStatus = "connecting" | "online" | "offline"

export function InputPanel({
  mode,
  liveStatus,
  busy,
  activeKey,
  instruction,
  onRun,
  onReset,
}: {
  mode: Mode
  liveStatus: LiveStatus
  busy: boolean
  activeKey?: string
  instruction?: string
  onRun: (s: Scenario) => void
  onReset: () => void
}) {
  const [text, setText] = useState("")
  const [voice, setVoice] = useState(false)

  const submitText = () => {
    const t = text.trim()
    if (!t || busy) return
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
      subtitle={mode === "live" ? "由 Claude Code 实时驱动" : "自然语言指令（文字 / 语音）"}
      icon={<MessageSquareText className="size-5" />}
    >
      {mode === "live" ? (
        <LiveInput status={liveStatus} instruction={instruction} onReset={onReset} />
      ) : (
        <DemoInput
          text={text}
          setText={setText}
          voice={voice}
          setVoice={setVoice}
          busy={busy}
          activeKey={activeKey}
          submitText={submitText}
          onRun={onRun}
          onReset={onReset}
        />
      )}
    </Panel>
  )
}

function LiveInput({
  status,
  instruction,
  onReset,
}: {
  status: LiveStatus
  instruction?: string
  onReset: () => void
}) {
  return (
    <div className="flex h-full flex-col gap-4">
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border px-3.5 py-3 text-sm",
          status === "online"
            ? "border-[var(--color-success)]/25 bg-[var(--color-success)]/[0.05]"
            : "border-[var(--color-warning)]/25 bg-[var(--color-warning)]/[0.05]"
        )}
      >
        <Radio
          className={cn(
            "size-4",
            status === "online"
              ? "text-[var(--color-success)]"
              : "animate-pulse text-[var(--color-warning)]"
          )}
        />
        <span className="font-medium">
          {status === "online"
            ? "已连接事件桥"
            : status === "connecting"
              ? "正在连接事件桥…"
              : "事件桥离线"}
        </span>
      </div>

      <div className="rounded-xl border bg-secondary/40 px-3.5 py-3">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Terminal className="size-3.5" />
          当前指令（来自 Claude Code）
        </div>
        <p className="text-sm text-foreground/85">
          {instruction ?? "等待你在 Claude Code 里下达自然语言指令…"}
        </p>
      </div>

      <div className="rounded-xl border border-dashed px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
        实时模式下，前端是<strong className="text-foreground/80">观察窗</strong>：
        真正的 LLM 是 Claude Code，它通过 MCP 工具驱动机械臂，本面板镜像每一步。
        <br />
        启动：
        <code className="mt-1 block font-mono text-[11px] text-foreground/70">
          python3 frontend/bridge/server.py
        </code>
        <code className="block font-mono text-[11px] text-foreground/70">
          UI_BRIDGE_URL=http://localhost:8000 \
        </code>
        <code className="block font-mono text-[11px] text-foreground/70">
          python3 ros2_ws/mcp_pick_place_brain.py
        </code>
      </div>

      <Button
        variant="ghost"
        size="sm"
        onClick={onReset}
        className="mt-auto self-start text-muted-foreground"
      >
        <RotateCcw className="size-3.5" />
        清空显示
      </Button>
    </div>
  )
}

function DemoInput({
  text,
  setText,
  voice,
  setVoice,
  busy,
  activeKey,
  submitText,
  onRun,
  onReset,
}: {
  text: string
  setText: (v: string) => void
  voice: boolean
  setVoice: (f: (v: boolean) => boolean) => void
  busy: boolean
  activeKey?: string
  submitText: () => void
  onRun: (s: Scenario) => void
  onReset: () => void
}) {
  return (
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
              voice ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent"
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
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.point}</p>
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
  )
}
