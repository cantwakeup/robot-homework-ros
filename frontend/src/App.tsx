import { Bot, Layers, Code2 } from "lucide-react"
import { useState } from "react"
import { InputPanel } from "@/components/InputPanel"
import { PlanPanel } from "@/components/PlanPanel"
import { ExecutionPanel } from "@/components/ExecutionPanel"
import { useRunner } from "@/lib/useRunner"
import type { Scenario } from "@/lib/scenarios"

export default function App() {
  const { turn, busy, run, reset } = useRunner()
  const [activeKey, setActiveKey] = useState<string>()

  const handleRun = (s: Scenario) => {
    setActiveKey(s.key)
    run(s)
  }
  const handleReset = () => {
    setActiveKey(undefined)
    reset()
  }

  return (
    <div className="bg-grid min-h-screen">
      <div className="mx-auto flex min-h-screen max-w-[1500px] flex-col px-5 py-5">
        <header className="mb-5 flex items-center justify-between">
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
            <span className="hidden items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground sm:inline-flex">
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
            busy={busy}
            activeKey={activeKey}
            onRun={handleRun}
            onReset={handleReset}
          />
          <PlanPanel turn={turn} />
          <ExecutionPanel turn={turn} />
        </main>

        <footer className="mt-4 text-center text-xs text-muted-foreground/60">
          演示模式：脚本复现真实工具契约（DESIGN §4.2–§4.5）。接入实时栈见{" "}
          <code className="font-mono">frontend/README.md</code>。
        </footer>
      </div>
    </div>
  )
}
