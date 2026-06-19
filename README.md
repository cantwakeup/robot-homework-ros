# robot-homework-ros

语音/文字驱动的 Franka 桌面 pick-and-place 课设。系统运行在 ROS 2 Humble + Gazebo + MoveIt2 上，外环由 Claude Code/LLM 通过 MCP 工具做任务拆解，内环由 ROS 节点负责感知、运动规划、夹爪、失败反馈和安全边界。

当前 README 是接手入口；详细历史进度见 [PROGRESS.md](./PROGRESS.md)，架构契约见 [DESIGN.md](./DESIGN.md)，逐场景演示脚本见 [docs/DEMO_GUIDE.md](./docs/DEMO_GUIDE.md)。

## 项目展示

- [课程设计展示 PDF](./docs/slides/course-design-report.pdf)
- [课程演示视频](https://github.com/cantwakeup/robot-homework-ros/releases/download/v0.1-course-demo/course-demo.mov)
- [GitHub Release: v0.1-course-demo](https://github.com/cantwakeup/robot-homework-ros/releases/tag/v0.1-course-demo)

## 当前状态（2026-06-18）

项目已经从早期的“单步 MCP 工具 + 感知 demo”推进到“真实 Gazebo 全栈 + ROS-LLM 风格任务闭环 + 实时三栏前端”。

| 维度 | 状态 | 说明 |
|------|------|------|
| Gazebo/MoveIt 仿真底座 | 已验证 | 单 Gazebo 世界里有 Panda、桌面、红/绿方块、蓝盘、俯视 RGB-D 相机 |
| 感知黑板 | 已验证 | HSV + depth + TF 发布 `/scene_state`；红/绿/蓝稳定检测；canonical object id |
| pick/place 内环 | 已验证 | `/pick_place/pick_object`、`/pick_place/place_at`、`/pick_place/abort` 可用；物理抓取用 Gazebo DetachableJoint |
| MCP/LLM 外环 | 已验证 | Claude Code 作为 MCP 客户端真栈跑通；结构化错误驱动重规划 |
| 实时前端 | 已验证 | Claude Code <-> MCP 工具流经 SSE 镜像到三栏操作台 |
| 组合验收场景 | 已验证为主 | S1/S5/S6/S7/S8/S9/S10/S11/S12/S13 真全栈端到端；S2/S3 已验证；S4 拆解正确但卡物理夹取 |
| 主要缺口 | 待补 | YOLO 主感知未接入；S4 方块叠方块受 Gazebo 抓取脆弱影响；4.3 重复跑鲁棒性仍在收口 |

一句话答辩口径：**通用性在组合层，不在底层原语层**。LLM 只把自然语言拆成受限、安全的工具序列；实时控制、坐标、碰撞、夹爪和错误上报都在 ROS 内环。

## 文档地图

| 文件 | 内容 |
|------|------|
| [PROGRESS.md](./PROGRESS.md) | 最新进度、验证记录、已知缺口 |
| [DESIGN.md](./DESIGN.md) | 架构、MCP 契约、错误码、S1-S13 验收场景 |
| [docs/DEMO_GUIDE.md](./docs/DEMO_GUIDE.md) | 答辩/录屏逐场景脚本 |
| [docs/slides/course-design-report.pdf](./docs/slides/course-design-report.pdf) | 课程设计展示 PDF |
| [CLAUDE.md](./CLAUDE.md) | 开发者运维命令、Docker、构建、排障 |
| [robot_cc/CLAUDE.md](./robot_cc/CLAUDE.md) | Claude Code 作为“机械臂操作员”的工作守则 |
| [prompts/llm_system_prompt.md](./prompts/llm_system_prompt.md) | LLM ReAct system prompt |
| [ros2_ws/src/panda_pick_place/config/atomic_actions.json](./ros2_ws/src/panda_pick_place/config/atomic_actions.json) | 协作扩展用 atomic action library |
| [frontend/README.md](./frontend/README.md) | 三栏前端与 live 模式说明 |

## 一键演示

宿主机仓库根目录运行：

```bash
./scripts/run_demo.sh start
```

它会拉起：

| 组件 | 地址/窗口 |
|------|-----------|
| Docker 容器 | `ros2_gazebo_dev` |
| Gazebo + MoveIt + 感知 + executor | 容器内 ROS 2 全栈 |
| SSE 桥 | `http://127.0.0.1:8000` |
| 前端操作台 | `http://localhost:5173` |

启动完成后，在浏览器把前端切到 **live 模式**。然后注册 MCP 并以操作员角色启动 Claude Code：

```bash
claude mcp add panda-pick-place -- $(pwd)/scripts/mcp_server_in_container.sh
cd robot_cc
claude
```

在 `robot_cc` 里的 Claude Code 直接说自然语言指令，例如：

```text
把红方块放到盘子里
```

常用演示辅助：

```bash
./scripts/run_demo.sh status
./scripts/demo_scene.sh list
./scripts/demo_scene.sh default
./scripts/demo_scene.sh blocks_apart
./scripts/run_demo.sh stop
```

栈每次重启后 MCP 客户端通常需要 `/mcp` reconnect 一次。

## 手动启动和验证

首次构建容器工作区：

```bash
xhost +local:docker
docker compose build
docker compose up -d
docker compose exec ros2-gazebo bash
/root/scripts/setup_vendor.sh
/root/scripts/bootstrap_workspace.sh
source /root/ros2_ws/install/setup.bash
```

常规验证：

```bash
./scripts/run_in_container.sh start-phase2-unified
./scripts/run_in_container.sh verify-phase2
./scripts/run_in_container.sh smoke
./scripts/run_in_container.sh stop
```

轻量软件校验，不需要 Gazebo：

```bash
python3 scripts/validate_action_library.py
python3 scripts/validate_plan_executor.py
python3 scripts/exp_4_1_plan_validation.py
```

## 系统分层

```text
用户自然语言
  -> Claude Code / LLM
  -> MCP tools: scan_scene / pick_object / place_at / abort / home_arm / execute_plan
  -> ROS action/service bridge
  -> 感知黑板 + MoveIt + executor_node
  -> Gazebo Panda + 桌面物体
```

| 层 | 关键文件 | 职责 |
|----|----------|------|
| 感知 | [perception_node.py](./ros2_ws/src/panda_pick_place/panda_pick_place/perception_node.py) | RGB-D 图像、HSV 检测、深度反投影、TF 到 `panda_link0`、发布 `/scene_state` |
| 任务执行 | [executor_node.py](./ros2_ws/src/panda_pick_place/panda_pick_place/executor_node.py) | pick/place/abort action，MoveIt 接近，夹爪开合，Gazebo attach，planning scene，自动 home-and-retry |
| 运动封装 | [moveit_helper.py](./ros2_ws/src/panda_pick_place/panda_pick_place/moveit_helper.py) | 向 MoveIt `move_action` 发位置/姿态约束目标 |
| 碰撞场景 | [planning_scene_helper.py](./ros2_ws/src/panda_pick_place/panda_pick_place/planning_scene_helper.py) | world collision objects、attach/detach grasped object |
| 语义放置 | [offset_resolver.py](./ros2_ws/src/panda_pick_place/panda_pick_place/offset_resolver.py) | `above/left_of/right_of/front_of/behind` 到放置 pose |
| 安全边界 | [workspace_envelope.py](./ros2_ws/src/panda_pick_place/panda_pick_place/workspace_envelope.py) | 工作空间 envelope，越界拒绝 |
| MCP server | [mcp_pick_place_brain.py](./ros2_ws/mcp_pick_place_brain.py) | 把 ROS action/service 包成 LLM 工具，记录 recent events，推 UI events |
| 运行时观察 | [robot_context.py](./ros2_ws/src/panda_pick_place/panda_pick_place/robot_context.py) | `get_robot_context`，给 LLM scene freshness、readiness、last_error、recommended_next_step |
| 计划校验 | [plan_executor.py](./ros2_ws/src/panda_pick_place/panda_pick_place/plan_executor.py) | 校验短线性 plan，拒绝 debug/raw motion/未知参数/非法 enum |
| 能力契约 | [atomic_actions.json](./ros2_ws/src/panda_pick_place/config/atomic_actions.json) | 显式声明可被 LLM 调用的正式能力 |
| 实时 UI 桥 | [ui_events.py](./ros2_ws/src/panda_pick_place/panda_pick_place/ui_events.py)、[frontend/bridge/server.py](./frontend/bridge/server.py) | MCP 工具流镜像到浏览器 SSE |
| 前端 | [frontend/src](./frontend/src) | 三栏操作台：用户输入、LLM 规划、执行状态 |

## ROS-LLM 风格三支柱

1. **Atomic Action Library**
   所有正式能力登记在 `atomic_actions.json`。协作者新增能力时，先更新契约，再实现 ROS action/service 或 MCP tool。

2. **Robot Context + Scene Blackboard**
   `/scene_state` 保存可见物体的稳定 id、label、置信度和 pose。`get_robot_context()` 汇总 scene freshness、依赖 readiness、工作空间、最近错误和建议下一步。

3. **Plan Executor + Structured Feedback**
   `execute_plan(plan_json)` 先校验，再顺序执行。任一步失败都会停止并返回 `failed_step_index`、每步 Observation 和 `final_context`，供 LLM 重规划。

## MCP 工具能力

| 工具 | 类型 | 用途 |
|------|------|------|
| `get_action_library()` | 只读 | 返回能力目录和契约 |
| `get_robot_context()` | 只读 | 返回场景、readiness、最近错误和建议下一步 |
| `scan_scene()` | 感知 | 刷新桌面物体 id 列表 |
| `execute_plan(plan_json)` | 计划执行 | 执行短线性安全工具计划 |
| `pick_object(id)` | 动作 | 抓起指定 object id |
| `place_at(target_id, offset)` | 动作 | 放到目标物体的语义 offset |
| `abort_current_task()` | 中断 | 抢占当前 pick/place |
| `home_arm()` | 恢复 | 机械臂回 ready 姿态，避免遮挡相机和影响下次规划 |
| `announce(phase, text)` | UI | 同步用户指令/最终回复到前端，不影响机器人 |

`set_gripper` 和 `execute_arm_move` 仍存在于 MCP server 里，但属于 debug 工具，操作员 prompt 明确禁止常规任务调用。

## 验收场景

| 场景 | 指令类型 | 状态 |
|------|----------|------|
| S1 | 把红方块放到盘子里 | 真全栈端到端 |
| S2 | 把所有方块放进盘子 | 已验证 |
| S3 | 交换红/绿方块位置 | 已验证 |
| S4 | 把红方块叠到绿方块上 | 拆解正确，物理夹取易失败 |
| S5 | 执行中目标被移走，失败后重规划 | 真全栈端到端 |
| S6 | 执行中说“停” | 真全栈端到端 |
| S7 | 把不在盘子里的方块都收进盘子 | 真全栈端到端 |
| S8 | 按红绿蓝顺序在盘子前排成一行 | 真全栈端到端 |
| S9 | 先挪开绿块，再把红块放到绿块原位 | 真全栈端到端 |
| S10 | 把方块放到月球上 | 真全栈拒绝不可达 |
| S11 | 把那个方块放好 | 真全栈澄清歧义 |
| S12 | 整理一下桌面 | 真全栈给解读并请求确认 |
| S13 | 把红块放到工作区外面角落 | 真全栈拒绝越界并收尾 |

演示细节和录屏建议见 [docs/DEMO_GUIDE.md](./docs/DEMO_GUIDE.md)。

## 已知局限

- **感知**：当前主路径是 HSV + depth + TF，YOLO 尚未接入。报告中应诚实说明 HSV 是仿真兜底实现。
- **物理抓取**：Gazebo 方块/夹爪接触仍脆弱，S4 方块叠方块容易因下降碰移或 grasp abort 失败。
- **重复跑鲁棒性**：Part 4.3 仍在收口，重复 trial 间归位、遮挡和物体重置还要继续打磨。
- **实时前端**：前端是透明化观察层，不是控制层。真正控制路径仍是 Claude Code -> MCP -> ROS。
- **MCP 重连**：全栈重启后 MCP client 可能需要 `/mcp` reconnect。

## 协作开发约定

- 新能力先改 `atomic_actions.json`，再补 MCP tool 或 ROS action/service。
- 任务执行相关变化至少跑：

```bash
python3 scripts/validate_action_library.py
python3 scripts/validate_plan_executor.py
./scripts/run_in_container.sh verify-phase2
./scripts/run_in_container.sh smoke
```

- 演示场景变更要同步更新 [PROGRESS.md](./PROGRESS.md) 和 [docs/DEMO_GUIDE.md](./docs/DEMO_GUIDE.md)。
- vendor `ros2_ws/src/vendor/franka_ros2` 由 `scripts/setup_vendor.sh` 拉取，不纳入 git。

## Agent skills

- Cursor / Codex：`.agents/skills/`（协作规范见 `grt-collaborating`）
- Claude Code：`.claude/skills` -> `.agents/skills`
