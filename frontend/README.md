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

### 2) 实时模式（接 ROS 栈，预留）

`vite.config.ts` 已把 `/api` 代理到 `http://127.0.0.1:8000`。要接实时栈，加一个小桥（FastAPI/Flask）：

1. 接收用户指令 → 调 LLM（Anthropic/MiniMax 格式，见 `scripts/exp_4_2_nl_robustness.py`）生成 plan。
2. 把 plan 经 MCP（`scripts/mcp_server_in_container.sh`）或直接 ROS action 发到执行层。
3. 用 SSE/WebSocket 把 `Turn` / `StepResult`（与 `src/lib/types.ts` 同构）推给前端。

前端侧把 `useRunner` 的脚本回放换成订阅 `/api/run`（SSE）即可，三栏组件不用改。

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
