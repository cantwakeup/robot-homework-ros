# frontend — 三栏操作台

DESIGN.md §3.4 要求的最简前端：一屏三块内容，把「自然语言 → LLM 拆解 → 受限原语执行」全程透明化。
**前端只做透明化，不做控制逻辑。**

```
┌─ 01 用户输入 ─┐ ┌─ 02 LLM 规划 ─┐ ┌─ 03 执行状态 ─┐
│ 文字 / 语音   │ │ Thought       │ │ 逐步 Observation│
│ 验收场景按钮  │ │ 工具序列(plan)│ │ 结构化错误      │
│               │ │ 失败重规划    │ │ 状态徽章 + 回复 │
└───────────────┘ └───────────────┘ └─────────────────┘
```

技术栈：Vite + React 19 + TypeScript + Tailwind v4 + shadcn/ui（neutral，浅色卡片风）。

## 运行

```bash
cd frontend
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # 产物在 dist/
```

## 两种数据来源

### 1) 演示模式（默认，当前实现）

`src/lib/scenarios.ts` 用**真实工具契约**（DESIGN §4.2–§4.3 的 schema、§4.3 的错误码、
§4.5.3 的逐步反馈）脚本化复现验收场景，`useRunner.ts` 按真实时序回放，三栏像实时运行一样动画。

内置场景：

| 场景 | 证明的「通用」 |
|------|----------------|
| **S1** 基线放置 | 名词 grounding：自然语言 → 持久 `object_id` → pick/place |
| **S3** 交换 | 没有 swap 原语，LLM 自己推出临时位中转 → 纯组合拆解 |
| **S5** 失败重规划（核心） | 目标被移走 → `OBJECT_NOT_VISIBLE` → 读上下文 → 重扫 → 针对性重规划 |

这种形态**不依赖 ROS 栈**，适合答辩演示与离线展示。脚本里的 `StepResult` 形状与实时栈完全一致——
接真数据只是把回放换成订阅。

### 2) 实时模式（镜像 Claude Code ↔ MCP，已实现）

演示时 **LLM 就是 Claude Code**——它通过 MCP 工具驱动机械臂。前端不接 LLM API、不发指令，
它是一个**观察窗**：把这条 stdio 链路上每个工具调用/结果镜像出来。

```
你在 Claude Code 里说“把红方块放到盘子里”
  → Claude Code(LLM) 调 MCP 工具 scan/pick/place
  → MCP server 执行 + ui_events.emit_*（HTTP POST，stdout 不受污染）
  → bridge/server.py 用 SSE 转发
  → 前端「实时」模式三栏实时刷新
```

**启动（三步）：**

```bash
# 1) 事件桥（host 侧，浏览器能直连）
python3 frontend/bridge/server.py            # :8000，纯 stdlib，无需 pip

# 2) 前端（切到右上角“实时”）
pnpm dev                                       # :5173，/api 代理到 :8000

# 3) MCP server 带上 UI_BRIDGE_URL 启动
#    （容器是 network_mode: host，127.0.0.1 直通）
UI_BRIDGE_URL=http://127.0.0.1:8000 \
  bash scripts/mcp_server_in_container.sh      # 或在容器内直接 export 后跑 brain
```

`UI_BRIDGE_URL` 未设置时，`ui_events` 全程 no-op——生产/无头运行完全不受影响。

工具流（scan/pick/place/get_robot_context）会自动出现在面板。用户指令与最终回复
不走机器人工具，由 LLM 通过 **`announce`** 工具同步到前端（系统 prompt 已要求：
任务开始 `announce(phase="instruction", ...)`、结束 `announce(phase="report_ok|report_failed|report_aborted", ...)`）。
`announce` 仅作界面透明化、不影响机器人，无前端时也安全 no-op。

> 也可手动补事件（调试用）：
> ```bash
> curl -s -XPOST localhost:8000/api/ingest -H 'content-type: application/json' \
>   -d '{"type":"user_instruction","text":"把红方块放到盘子里"}'
> ```

实现：`src/lib/useLiveRun.ts` 订阅 `/api/events`，把事件翻译成与演示模式同构的
`Turn`/`StepResult`，所以三栏组件零改动。

## 目录

```
src/
  lib/
    types.ts        # MCP 工具契约 / 错误码 / Turn·StepResult（与后端同构）
    scenarios.ts    # S1/S3/S5 脚本化 trace（真实 schema）
    useRunner.ts    # 按时序把脚本回放成 Turn 状态
    format.ts       # 工具/参数的中文渲染
  components/
    Panel.tsx       # 三栏统一外壳
    InputPanel.tsx  # 01 用户输入 + 场景选择
    PlanPanel.tsx   # 02 Thought + 工具序列 + 重规划
    ExecutionPanel.tsx # 03 逐步结果 + 状态 + 回复
    StepRow.tsx     # 单步结果行（含结构化错误）
    ui/             # shadcn 组件
```
