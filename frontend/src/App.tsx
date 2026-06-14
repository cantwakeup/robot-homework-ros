import { Bot, Layers, Code2, Radio, FlaskConical } from "lucide-react"
import { useState } from "react"
import { InputPanel } from "@/components/InputPanel"
import { PlanPanel } from "@/components/PlanPanel"
import { ExecutionPanel } from "@/components/ExecutionPanel"
import { useRunner } from "@/lib/useRunner"
import { useLiveRun } from "@/lib/useLiveRun"
import { cn } from "@/lib/utils"
import type { Scenario } from "@/lib/scenarios"

type Mode = "demo" | "live"

export default function App() {
  const [mode, setMode] = useState<Mode>("demo")

  // Demo: scripted replay. Live: SSE mirror of the Claude-Code <-> MCP stream.
  const demo = useRunner()
  const live = useLiveRun(mode === "live")
  const [activeKey, setActiveKey] = useState<string>()

  const turn = mode === "demo" ? demo.turn : live.turn
  const busy = mode === "demo" ? demo.busy : false

  const handleRun = (s: Scenario) => {
    setActiveKey(s.key)
    demo.run(s)
  }
  const handleReset = () => {
    setActiveKey(undefined)
    if (mode === "demo") demo.reset()
    else live.reset()
  }

  return (
    <div className="bg-grid min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1500px] flex-col px-5 py-5">
        <header className="mb-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Bot className="size-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight">
                语义动作约束框架 · 操作台
              </h1>
              <p className="text-xs text-muted-foreground">
                自然语言 → LLM 任务拆解 → 受限原语执行 · Franka Panda
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ModeToggle mode={mode} setMode={setMode} liveStatus={live.status} />
            <span className="hidden items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground lg:inline-flex">
              <Layers className="size-3.5" />
              组合通用 · 失败重规划
            </span>
            <a
              href="https://github.com/grtsinry43/robot-homework-ros"
              target="_blank"
              rel="noreferrer"
              className="flex size-9 items-center justify-center rounded-xl border bg-card text-muted-foreground transition-colors hover:text-foreground"
            >
              <Code2 className="size-4" />
            </a>
          </div>
        </header>

        <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(320px,1fr)_minmax(360px,1.1fr)_minmax(380px,1.2fr)]">
          <InputPanel
            mode={mode}
            liveStatus={live.status}
            busy={busy}
            activeKey={activeKey}
            instruction={mode === "live" ? turn?.instruction : undefined}
            onRun={handleRun}
            onReset={handleReset}
          />
          <PlanPanel turn={turn} />
          <ExecutionPanel turn={turn} />
        </main>

        <footer className="mt-4 text-center text-xs text-muted-foreground/60">
          {mode === "demo" ? (
            <>演示模式：脚本复现真实工具契约（DESIGN §4.2–§4.5）。</>
          ) : (
            <>
              实时模式：镜像 Claude Code ↔ MCP 工具流（SSE）。需运行{" "}
              <code className="font-mono">frontend/bridge/server.py</code> 并以{" "}
              <code className="font-mono">UI_BRIDGE_URL</code> 启动 MCP server。
            </>
          )}
        </footer>
      </div>
    </div>
  )
}

function ModeToggle({
  mode,
  setMode,
  liveStatus,
}: {
  mode: Mode
  setMode: (m: Mode) => void
  liveStatus: "connecting" | "online" | "offline"
}) {
  return (
    <div className="flex items-center rounded-xl border bg-card p-0.5 text-xs font-medium shadow-sm">
      <button
        onClick={() => setMode("demo")}
        className={cn(
          "flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 transition-colors",
          mode === "demo"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <FlaskConical className="size-3.5" />
        演示
      </button>
      <button
        onClick={() => setMode("live")}
        className={cn(
          "flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 transition-colors",
          mode === "live"
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <Radio
          className={cn(
            "size-3.5",
            mode === "live" && liveStatus === "online" && "text-[var(--color-success)]"
          )}
        />
        实时
        {mode === "live" && (
          <span
            className={cn(
              "ml-0.5 size-1.5 rounded-full",
              liveStatus === "online"
                ? "bg-[var(--color-success)]"
                : liveStatus === "connecting"
                  ? "animate-pulse bg-[var(--color-warning)]"
                  : "bg-muted-foreground/40"
            )}
          />
        )}
      </button>
    </div>
  )
}
