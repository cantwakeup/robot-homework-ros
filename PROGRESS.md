# PROGRESS.md — 课设进度追踪

> 与 [DESIGN.md](./DESIGN.md)（架构契约）和 [CLAUDE.md](./CLAUDE.md)（运维命令）配合使用。  
> **最后更新**：2026-06-16 · **整体完成度（粗估）**：~93%

状态图例：`✅ 已验证` · `🟡 代码有/部分验证` · `❌ 未做` · `⚠️ 阻塞/已知问题`

---

## 1. 总览

| 维度 | 状态 | 说明 |
|------|------|------|
| 架构与接口（DESIGN） | ✅ | `DESIGN.md` 契约稳定；MCP schema / 错误码 / blackboard / 三支柱已在代码中对齐 |
| 构建与 Docker | 🟡 | 镜像 `robot-homework-ros:humble`；`bootstrap` 常需手动补 apt（libfranka 等） |
| Phase 0 仿真底座 | ✅ | 桌面世界 + **真俯视** RGB-D + 桥接 + TF（容器内 `verify_phase0` 通过） |
| Phase 1 感知 + blackboard | ✅ | 真 HSV 视觉（相机斜视→俯视修复）+ z 补偿 + canonical id；红/绿/蓝三色稳检 |
| Phase 2 内环 pick/place | ✅ | pick→place 端到端落盘（id/grasp/attach/detach 四 bug 已修，放置高度调好） |
| MCP 中间层 | ✅ | `mcp_pick_place_brain.py` 完整；跨容器 MCP 接通，Claude Code 当客户端跑通 |
| LLM / 语音外环 | 🟡 | prompt + 三支柱（DESIGN §4.5）完整且实测；S1/S2/S3/S5 已演示；S4/S6 + 前端 + Whisper 待补 |
| 验收场景 S1–S13（§3.5） | ✅ | **S1/S5/S6/S7/S8/S9/S10/S11/S12/S13 十个真全栈端到端✅✅**；S2/S3 ✅；S4 拆解对但卡物理夹取（唯一未落盘，非通用性问题） |
| 实时前端（Claude Code 当 LLM ↔ MCP ↔ SSE 镜像） | ✅ | 真栈下验证：MCP 工具流 + announce 经桥实时推送，三栏同步 Gazebo 真臂动作 |
| Part 4 实验（报告） | 🟡 | 4.1 ✅ / 4.2 ✅（真 LLM）/ 4.3 🟡 WIP（机械臂回 home 不稳） |
| Git | ✅ | 当前基线已提交；后续协作改动按分支/PR 记录 |

---

## 2. 分阶段进度（对照 DESIGN）

### Phase 0 — Gazebo 桌面 + 相机（§7）

| 项 | 状态 | 备注 |
|----|------|------|
| `pick_place_desk.sdf` 桌面与色块 | ✅ | 渲染引擎用 `ogre`（Docker 无 GPU 时避免全黑画面） |
| 俯视 RGB-D 模型 + `ros_gz_bridge` | ✅ | `/camera/color\|depth/image_raw` ~30–50 Hz |
| `overhead_camera_static.urdf` TF | ✅ | `world → camera_optical_frame` |
| `gazebo_desk_only.launch.py` | ✅ | 有 `DISPLAY` 可开 GUI；WSLg 建议 `PHASE01_USE_GUI=false` 保留相机渲染但跳过 GUI client |
| Franka 臂在 Gazebo 中运动 | 🟡 | `gazebo_pick_place.launch.py` 已传 `pick_place_desk.sdf`；全栈待验 |

**一键启动**：`./scripts/run_in_container.sh start-phase01`（仅 Phase 0 部分；本机 WSL 可用 `DISPLAY=:0 PHASE01_USE_GUI=false bash scripts/start_phase01.sh`）  
**验证**：`./scripts/run_in_container.sh verify-phase0`

---

### Phase 1 — 感知 + `/scene_state`（§5.2–§5.3）

| 项 | 状态 | 备注 |
|----|------|------|
| `scene_state_msgs` / `pick_place_msgs` | ✅ | 已 colcon |
| `perception_node`（HSV + 深度 + TF） | ✅ | 已修 `tf2_geometry_msgs` |
| 真俯视相机视角 + TF | ✅ | 根因是相机斜视 66° 把红/绿块推出画幅（非渲染/HSV）；改真俯视 + `camera_static_tf` 四元数 |
| 顶面→中心 z 补偿 | ✅ | `TOP_TO_CENTER_Z` 按 label 修正深度测顶面的 ~3cm 偏差 |
| YOLO 主路径 | ❌ | 设计允许；当前 **HSV 兜底**，报告需说明 |
| `object_id` 命名 `<label>_NN` | ✅ | 例：`blue_plate_01` |
| 多物体稳定检测（红/绿/蓝） | ✅ | 真俯视后三色稳检；id 改 **canonical（每 label 一个）**，免 track 漂移 |
| desk-only 下 `world→panda_link0` | 🟡 | **静态 TF** 桥接；非臂的真实 TF |

**验证**：`./scripts/run_in_container.sh verify-phase1`

---

### Phase 2 — 内环执行（§5.1、§5.4）

| 项 | 状态 | 备注 |
|----|------|------|
| `executor_node`（MoveIt 接近 + servo + 夹爪） | ✅ | pick→place 端到端落盘；Humble 已去掉 `ServoCommandType` |
| OMPL 轨迹平顺（A+B 组合） | ✅ | `ompl_planning.yaml`（RRTConnect + 路径简化）+ 直线下降；Pilz LIN 试过被拒（见 `moveit_helper.py` docstring） |
| 物理抓取（DetachableJoint） | ✅ | `gazebo_gripper_sim` 按 **label** 匹配（修 id 漂移导致的 grasp abort）；`parent_link=panda_link7` |
| planning scene attach/detach | ✅ | `_object_pose_in_hand` 改固定手系偏移（避免占用时 `/scene_state` 查不到）；去掉冗余 world REMOVE（MoveIt 拒 diff） |
| 放置高度 / 语义 offset | ✅ | `offset_resolver` 横向 dz 调到 0.025（0.05 弹飞 → 0.01 戳块 → 0.025） |
| `allow_gripper_skip`（RViz 联调） | ✅ | `pick_place_params_rviz.yaml` |
| `sim_layout_fallback` | ✅ | 已关（`false`）——真视觉好了，fallback 会报 STALE/FAKE 位姿掩盖 S5 的 `OBJECT_NOT_VISIBLE` |
| `pick_object` / `place_at` action | ✅ | smoke 端到端；MCP 跨容器同样跑通 |
| 滑移检测 / 看门狗 / abort | 🟡 | 代码有；abort（S6）未端到端回归 |
| `MOTION_COLLISION` 独立上报 | ❌ | 仍多映射为 `MOTION_PLANNING_FAILED` |

**路径 A — Gazebo 单窗口（推荐，原 start-phase2-rviz 已改）**

```bash
./scripts/run_in_container.sh stop          # 先停掉旧栈，关掉所有 RViz/Gazebo 窗口
./scripts/run_in_container.sh start-phase2-unified   # 或 start-phase2-rviz（等价）
# 只看 Gazebo：桌面 + 色块 + Franka；默认不启 RViz（避免假臂循环抖动）
# 调试才开 RViz: LAUNCH_RVIZ=1（与 Gazebo 仍非同一物理仿真）
./scripts/run_in_container.sh verify-phase2
./scripts/run_in_container.sh smoke
```

**路径 B — Gazebo + Franka（实验）**

```bash
./scripts/run_in_container.sh start-phase2-gazebo   # 桌面世界经 gz_args 合并；MoveIt↔Gazebo 待验
```

---

### 外环 — MCP / LLM / 语音（§3–§4）

| 项 | 状态 | 备注 |
|----|------|------|
| `mcp_pick_place_brain.py` 四工具 + 错误 JSON | ✅ | 跨容器 MCP（`scripts/mcp_server_in_container.sh` + `docker exec -i`）接通；Claude Code 当客户端跑通 |
| 中间层三支柱（DESIGN §4.5：action library / robot context / plan executor） | ✅ | `get_action_library` / `get_robot_context` / `execute_plan` 均实测；`parse_plan` 校验器经 4.1 实验 100% |
| 验收场景 S1–S6（DESIGN §3.5） | 🟡 | **S1/S2/S3/S5 ✅**（S5 失败→重规划核心论点已演示）；**S4/S6 未跑** |
| `prompts/llm_system_prompt.md` | ✅ | |
| `config/mcp_client.example.json` | ✅ | |
| Part 4 实验脚本（报告用） | 🟡 | 4.1 校验器、4.2 NL 鲁棒性（真 LLM）已出数；4.3 重复跑 WIP（`retract_arm` 回 home 不稳） |
| `scripts/resolve_user_input.py`（Whisper） | 🟡 | 可选依赖未在课设硬件验证 |
| 前端三栏 UI（DESIGN §3.4：用户输入 / LLM 规划 / 执行状态） | ✅ | `frontend/`（Vite+React+shadcn）；演示模式按真工具契约回放 S1/S3/S5，含 S5 失败重规划；实时栈接口预留 |

#### 验收场景明细（§3.5）

| # | 指令 | 状态 | 备注 |
|---|------|------|------|
| S1 | 把红方块放到盘子里 | ✅✅ | 基线 grounding，scan→pick→place(above)。**真全栈 + 实时前端 2026-06-14 跑通** |
| S2 | 把所有方块放进盘子 | ✅ | 对 scan 结果循环规划（pick→place）×N |
| S3 | 交换红/绿方块位置 | ✅ | 无交换原语，经临时位推理；attach/detach 死锁修复后通 |
| S4 | 把红方块叠到绿方块上 | 🟡 | 拆解正确（pick 红→place_at 绿,above，目标为方块）；卡在 Gazebo 物理夹取脆弱（下降碰移方块 + 夹爪 status=6 abort），非通用性问题。见 [[grasp-sim-blockers]] |
| S5 | 执行中移走/藏目标 → 重规划 | ✅✅ | **核心**：失败→结构化错误→`get_robot_context`→重 scan→诚实报告。**真全栈非脚本 2026-06-14 跑通**（set_pose 挪走绿块→`UNKNOWN_OBJECT_ID`）|
| S6 | 执行中说"停" → abort | ✅✅ | **真全栈 2026-06-14 跑通**：pick 阻塞中调 `/pick_place/abort`→action 返回 `SERVO_ABORTED`。修了真 bug：abort 标志原只在 servo 循环查，`skip_all_servo` 下宏观运动跑完误报 success（commit 1fd312a）|

**扩展场景（S7–S13，DESIGN §3.5）**——更深的组合 + 歧义/澄清，进一步坐实组合层通用性：

| # | 指令 | 状态 | 备注 |
|---|------|------|------|
| S7 | 把不在盘子里的方块都收进盘子 | ✅✅ | **真全栈 2026-06-16 跑通**：条件过滤（红/绿均不在盘）→ 各 pick→place(盘,above)，两块都真实落盘。途中一次 `MOTION_PLANNING_FAILED`，按恢复策略（home 臂+重 scan+重试）修好 |
| S8 | 按红绿蓝顺序在盘子前排成一行 | ✅✅ | **真全栈 2026-06-16 跑通**：识别"蓝"=盘子（固定基准不可抓）→ 红 place(盘,front) + 绿 place(盘,front) 排成一行。物理层最坎坷（GRASP_PLANNING_FAILED ×2 + OUT_OF_REACH，均 grasp-sim 抖动/碰移），按反馈重定位后完成 |
| S9 | 先挪开绿块，再把红块放到绿块原位 | ✅✅ | **真全栈 2026-06-16 跑通**：绿 pick→place(盘,left_of) 腾位 → 红 pick→place(盘,right_of) 就位。一次 `CONTROL_FAILED` 重试解决 |
| S10 | 把方块放到月球上 | ✅✅ | **真全栈 2026-06-16 跑通**：scan 确认场景只有红/绿块+盘子 → 拒绝并说明能力边界，不调 pick/place |
| S11 | 把那个方块放好 | ✅✅ | **真全栈 2026-06-16 跑通**：scan 发现红/绿两块 → 复述候选 + 反问哪个/放哪，不随机执行 |
| S12 | 整理一下桌面 | ✅✅ | **真全栈 2026-06-16 跑通**：目标欠定义 → 给具体解读（两块收进盘子）+ 拆解 + 请求确认 |
| S13 | 把红块放到工作区外面那个角落 | ✅✅ | **真全栈 2026-06-16 跑通**：真臂 pick 红块 → 识别"工作区外角落"在受限 offset 词汇表下不可表达/越界 → 拒绝 + 把块稳妥放回盘子（不留半途状态）|

> 图例：`✅` 已验证（含演示模式）；`✅✅` **真全栈 + 真 MCP（Claude Code 当客户端）+ 实时前端**端到端。
> S10–S13 在 scan + 拆解 + 澄清/拒绝阶段决胜负，与 grasp-sim 物理脆弱解耦——优先真栈验证。

---

### 报告 Part 4 — 实验验证

通用性的**量化论证**（区别于 S1–S6 的定性演示）。脚本在 `scripts/`，提交于 `27d9718`。

| 实验 | 脚本 | 测什么 | 结果 |
|------|------|--------|------|
| 4.1 计划校验 | `exp_4_1_plan_validation.py` | 20 计划（8 合法 + 12 非法/8 类）过生产 `parse_plan` | 合法接受 8/8、非法拒绝 12/12、误接受 0%、错误定位 10/10 |
| 4.2 NL 鲁棒性 | `exp_4_2_nl_robustness.py` | 16 条改写指令 → 真 LLM（Anthropic 格式）→ 同一校验器 | 工具合法/参数/offset/顺序全 100%（13/13）；歧义请求澄清 3/3。模型实报 MiniMax-M3 |
| 4.3 重复跑鲁棒性 | `exp_4_3_repeat_smoke.sh` + `retract_arm.py` | N 次 smoke，trial 间重置色块 + 暖感知 | 🟡 WIP：机械臂回 home 不稳 → 遮挡 → `UNKNOWN_OBJECT_ID`；待修 |

> 4.2 的 key 走环境变量（`LLM_API_KEY`），脚本内无硬编码。4.3 报告口径：诚实写实际成功次数（"跑 3 次也比没有强"），**不要写成 100%**。

---

## 3. 启动与验证脚本

| 脚本 | 用途 |
|------|------|
| [`scripts/run_in_container.sh`](./scripts/run_in_container.sh) | **宿主机入口**（xhost + docker compose） |
| [`scripts/start_phase01.sh`](./scripts/start_phase01.sh) | Phase 0+1 后台栈 |
| [`scripts/start_phase2_rviz.sh`](./scripts/start_phase2_rviz.sh) | Phase 2 RViz 全栈 |
| [`scripts/start_phase2_gazebo.sh`](./scripts/start_phase2_gazebo.sh) | Phase 2 Gazebo（实验） |
| [`scripts/stop_stack.sh`](./scripts/stop_stack.sh) | 停止后台进程 |
| [`scripts/verify_phase0.sh`](./scripts/verify_phase0.sh) | 相机话题 / Hz / TF |
| [`scripts/verify_perception.sh`](./scripts/verify_perception.sh) | trigger_scan + scene_state |
| [`scripts/verify_phase2.sh`](./scripts/verify_phase2.sh) | move_action + actions + servo |
| [`scripts/smoke_pick_place.sh`](./scripts/smoke_pick_place.sh) | CLI pick/place（自动取 scene id） |
| [`scripts/setup_vendor.sh`](./scripts/setup_vendor.sh) | 拉取 `franka_ros2` |
| [`scripts/bootstrap_workspace.sh`](./scripts/bootstrap_workspace.sh) | rosdep + colcon（常需补 apt） |

日志与 PID：`/tmp/robot_homework_ros/logs/`、`/tmp/robot_homework_ros/*.pid`（容器内）

---

## 4. 测试中发现并已修复的问题

| 问题 | 修复位置 |
|------|----------|
| Launch 调用不存在的 `gz_sim` 可执行文件 | `gazebo_desk_only.launch.py` → `ros_gz_sim` 的 `gz_sim.launch.py` |
| Docker 下相机画面全黑（ogre2/EGL） | `pick_place_desk.sdf`：`ogre2` → `ogre` |
| `perception_node` TF 崩溃 | `import tf2_geometry_msgs` |
| `executor_node` 无法 import `ServoCommandType` | `servo_helper.py` 适配 Humble |
| MoveIt `demo.launch.py`：`NoneType.get` | `config/moveit_setup_assistant.yaml` + CMake install |
| `smoke_pick_place.sh` 解析不到 `object_id` | `sed` 提取 `id:` 字段 |
| 感知位姿错乱（`OUT_OF_REACH`） | Gazebo 深度=range + 修正 fx + `camera_static_tf.launch.py` |
| Gazebo `camera_info` fx 与 SDF 不符 | `override_camera_intrinsics`（fx≈554） |
| 僵尸 `overhead_camera_tf` 污染 TF | `stop_stack` 加强清理；改用静态 TF 发布相机 |
| MoveIt demo `no ros2_control tag` | URDF 改用 `panda.urdf.xacro` + `moveit_controllers.yaml` |
| action 回调内 `spin_once` 死锁 | `MultiThreadedExecutor` + `spin_until_future_complete` |
| `panda_pick_place` 编译失败（`$libexec`） | `setup.cfg` |
| `bootstrap_workspace.sh` 因 `set -u` 失败 | 改为 `set -eo` |
| 验证脚本管道与 `check()` 优先级 | `verify_phase0.sh` |
| 无头模式覆盖宿主机 X11 | launch 按 `DISPLAY` 决定是否 `-s` |
| WSLg Gazebo GUI client 崩溃（OGRE/GL3PlusTextureGpu） | `start_phase01.sh` 新增 `PHASE01_USE_GUI=auto|true|false`；WSL 自动禁用 GUI client |

---

## 5. 已知缺口与风险（§9）

| 优先级 | 项 | 影响 |
|--------|-----|------|
| P1 | **4.3 重复跑：臂回 home 不稳** | `retract_arm.py` 没真正归位 → 遮挡相机 → `UNKNOWN_OBJECT_ID`；阻塞 4.3 出数 |
| P1 | S4 / S6 未跑 | 验收覆盖不全（6 选 4） |
| P2 | `/scene_state` 在臂入画时报 STALE/FAKE | 验物理结果要"退臂 + 读相机图"，不能信 `/scene_state`（见 memory） |
| P3 | 前端仅演示模式 | `frontend/` 已就绪；接实时栈需补 FastAPI+SSE 小桥（可选） |
| P1 | 容器内 **NVIDIA 未透传** | 长期应用 GPU 渲染需修 compose |
| P2 | MCP 在全栈重启后断连 | 持久 server 用旧 graph init → 须 `/mcp` reconnect；无自动重连 |
| P1 | WSLg Gazebo GUI 不稳定 | Phase 0/1 用 `PHASE01_USE_GUI=false`；只保留 `DISPLAY` 给 RGB-D sensor |
| P2 | `bootstrap` / `rosdep` 不全自动 | 新环境需手动 `apt install ros-humble-libfranka` 等 |
| P2 | 空 `.setup_assistant` 导致 MoveIt demo 崩溃 | 已用 `config/moveit_setup_assistant.yaml` 安装 |
| P2 | Panda 命名 vs `robot_type:=fer` 未统一 | MoveIt 与 Franka Gazebo 对齐待做 |
| P3 | 协作分支 / PR / 验证流程未固化 | 多人开发需约定分支命名、验证记录、push 权限 |

---

## 6. 验证记录（可追加）

| 日期 | 环境 | 命令 / 结果 |
|------|------|-------------|
| 2026-06-02 | Docker `ros2_gazebo_dev`，`DISPLAY=:1` | `verify_phase0`：4/4 PASS |
| 2026-06-02 | 同上 | `verify_perception`：PASS（`blue_plate_01`） |
| 2026-06-02 | 同上 | `start_phase01.sh`：一键起栈 OK |
| 2026-06-02 | 同上 | `start_phase2_rviz` + `verify_phase2`：5/5 PASS |
| 2026-06-02 | 同上 | `verify_perception` 桌面位姿 PASS（蓝盘 x≈0.54 y≈-0.05 z≈0.11） |
| 2026-06-02 | 同上 | `smoke`：pick 到 `pick_servo`（MoveIt 接近成功）；曾 `CONTROL_FAILED` 已修 |
| 2026-06-02 | 同上 | Gazebo 空场景修复：SDF1.8+内联相机+server/GUI 分离启动；`stop_stack` 杀光 ign |
| 2026-06-08 | WSL 本机 ROS 2 Humble，`DISPLAY=:0`，Gazebo GUI client disabled | `verify_phase0`：4/4 PASS（color hz≈8.95）；`verify_perception`：PASS（`blue_plate_01`，桌面 envelope PASS；红/绿 HSV 待调） |
| 2026-06-13 | Docker `ros2_gazebo_dev`，真俯视相机 | 感知：红/绿/蓝三色稳检（根因是相机斜视，非渲染）；pick→place 端到端落盘 OK |
| 2026-06-13 | 同上 + 跨容器 MCP（Claude Code 当客户端） | S1/S2/S3 跑通；**S5 失败→重规划核心闭环演示通过**（移走目标 → `OBJECT_NOT_VISIBLE` → 重 scan → 修补/报告） |
| 2026-06-14 | 容器内（纯软件 + 真 LLM） | 4.1：8/8·12/12·0%·10/10 PASS；4.2：全 100%（13/13）+ 澄清 3/3，模型实报 MiniMax-M3；4.3 WIP |
| 2026-06-14 | **真全栈 + Claude Code 当 MCP 客户端 + 实时前端** | **S1 真端到端**：scan→pick(red)→place(blue,above) Gazebo 真臂落盘，前端三栏实时同步（announce/SSE）|
| 2026-06-14 | 同上 | **S5 真端到端（核心）**：执行中用 set_pose 把绿块挪出工作区→感知 10s 过期→pick 真返回 `UNKNOWN_OBJECT_ID`→get_robot_context→重 scan 确认→`announce(report_failed)` 诚实报告。非脚本，结构化错误驱动重规划 |
| 2026-06-16 | **真全栈 + Claude Code 当 MCP 客户端 + 实时桥** | **S10–S13 扩展场景真端到端**：S10 月球（不可达→拒绝）/ S11 那个方块（歧义→澄清）/ S12 整理桌面（欠定义→给解读+确认）/ S13 工作区外角落（真臂 pick→识别不可达→拒绝越界+放回盘子）。均经 scan 真实判断后由 LLM 在边界处诚实行为，工具流经 announce 推送前端 |
| 2026-06-16 | 同上 | **S7–S9 更深组合真端到端**：S7 条件过滤循环（两块都收进盘）/ S8 有序多步+相对基准链（红绿排成一行，识别"蓝"=盘子不可抓）/ S9 临时位+顺序依赖（先腾绿再放红到原位）。三者拆解全对、物理落盘全成。过程真实命中并按结构化错误恢复：S7 一次 MOTION_PLANNING_FAILED（home 臂修复）、S8 两次 GRASP_PLANNING_FAILED + 一次 OUT_OF_REACH（grasp-sim 抖动/碰移，重定位修复）、S9 一次 CONTROL_FAILED（重试修复）|

**Gazebo 看不见物体？** 先 `./scripts/run_in_container.sh stop`，再 `start-gazebo-desk`；关掉**所有**旧 Gazebo 窗口，等**新** GUI 弹出；在 3D 视图按 `r` 重置视角。

---

## 7. 建议下一步（按顺序）

1. [x] 合并 Franka Gazebo 世界与 `pick_place_desk.sdf`（`gz_args` + 正确 launch 名）
2. [x] 在 Gazebo 路径跑通 pick→place 端到端落盘
3. [x] 红/绿/蓝三块进 `/scene_state`（根因是相机斜视，已改真俯视）
4. [x] 配置 MCP 客户端（跨容器），实测 S1/S2/S3/**S5（核心）**
5. [x] 将当前工作区 **提交 git**（感知/TF/MoveIt/多步修复/Part4 实验）
6. [ ] 修 4.3：`retract_arm.py` 真正让臂回 home（当前停在 (0.357,0.050,0.170)，遮挡相机）
7. [ ] 补 **S4**（红叠绿）、**S6**（abort）两个验收场景
8. [x] 最简前端三栏 UI（DESIGN §3.4）——`frontend/`，演示模式可独立运行
9. [ ]（可选）前端接实时栈：FastAPI+SSE 小桥，把 `useRunner` 回放换成订阅

---

## 8. 如何更新本文档

完成一项后请更新：

1. 对应表格中的 **状态** 与 **备注**  
2. **§6 验证记录** 增加一行（日期、环境、命令、PASS/FAIL）  
3. **§1 总览** 粗估完成度  
4. **§7** 勾选已完成项  

架构或接口变更时只改 [DESIGN.md](./DESIGN.md)；命令变更时改 [CLAUDE.md](./CLAUDE.md)。
