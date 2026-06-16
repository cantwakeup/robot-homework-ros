#!/usr/bin/env bash
# demo_scene.sh — 切换演示场景的物体布局（宿主机入口）。
#
# 通过 Gazebo 的 set_pose 服务把红块/绿块/盘子摆到预设位置，并把机械臂归位
# （直接给控制器发关节轨迹，比 MoveIt 在近奇异位更可靠）。每次演示新场景前
# 先切到对应布局，画面干净，可重复录屏。
#
# 用法：
#   ./scripts/demo_scene.sh list              # 列出所有预设
#   ./scripts/demo_scene.sh default           # 标准布局：红/绿分置桌面 + 盘子
#   ./scripts/demo_scene.sh blocks_apart      # 红绿明显分开（S7/S8/S9 用）
#   ./scripts/demo_scene.sh swap              # 红左绿右（S3 交换用）
#   ./scripts/demo_scene.sh home              # 只把机械臂归位，不动物体
#
# 环境变量：ROS_CONTAINER（默认 ros2_gazebo_dev）、WORLD（默认 pick_place_desk）
set -eo pipefail

CONTAINER="${ROS_CONTAINER:-ros2_gazebo_dev}"
WORLD="${WORLD:-pick_place_desk}"

# 每个预设：物体名 x y（z 固定 0.06，桌面上方一点）。盘子放固定基准位。
# 格式："name:x:y" 用空格分隔多个物体。
declare -A PRESETS=(
  [default]="red_block_01:0.46:0.12 green_block_01:0.46:-0.12 blue_plate_01:0.40:0.22"
  [blocks_apart]="red_block_01:0.46:0.15 green_block_01:0.46:-0.15 blue_plate_01:0.40:0.22"
  [swap]="red_block_01:0.45:-0.12 green_block_01:0.45:0.12 blue_plate_01:0.40:0.22"
  [stack]="red_block_01:0.48:0.10 green_block_01:0.42:-0.10 blue_plate_01:0.40:0.22"
)

declare -A PRESET_DESC=(
  [default]="标准布局：红/绿分置桌面两侧 + 盘子（S1/S5/S6/S10-S13 通用）"
  [blocks_apart]="红绿明显分开（S7 收集 / S8 排队 / S9 腾位用）"
  [swap]="红左绿右（S3 交换位置用）"
  [stack]="红绿就近（S4 红叠绿用）"
)

c_green() { printf '\033[32m%s\033[0m\n' "$*"; }
c_yellow() { printf '\033[33m%s\033[0m\n' "$*"; }
c_red() { printf '\033[31m%s\033[0m\n' "$*"; }

_home_arm() {
  c_yellow "==> 机械臂归位（直接发控制器轨迹）..."
  docker exec "$CONTAINER" bash -lc '
    source /opt/ros/humble/setup.bash; source /root/ros2_ws/install/setup.bash 2>/dev/null
    timeout 25 ros2 action send_goal /panda_arm_controller/follow_joint_trajectory \
      control_msgs/action/FollowJointTrajectory \
      "{trajectory: {joint_names: [panda_joint1,panda_joint2,panda_joint3,panda_joint4,panda_joint5,panda_joint6,panda_joint7], points: [{positions: [0.0,-0.785,0.0,-2.356,0.0,1.571,0.785], time_from_start: {sec: 4}}]}}" \
      2>/dev/null | tail -1' || true
}

_set_pose() {
  local name="$1" x="$2" y="$3"
  docker exec "$CONTAINER" bash -lc "
    source /opt/ros/humble/setup.bash 2>/dev/null
    ign service -s /world/$WORLD/set_pose \
      --reqtype ignition.msgs.Pose --reptype ignition.msgs.Boolean --timeout 4000 \
      --req 'name: \"$name\", position: {x: $x, y: $y, z: 0.06}'" >/dev/null 2>&1 || true
}

_apply_preset() {
  local key="$1"
  local spec="${PRESETS[$key]}"
  c_yellow "==> 应用场景预设：$key — ${PRESET_DESC[$key]}"
  for item in $spec; do
    local name="${item%%:*}" rest="${item#*:}"
    local x="${rest%%:*}" y="${rest#*:}"
    _set_pose "$name" "$x" "$y"
    echo "    $name -> ($x, $y)"
    sleep 1
  done
  _home_arm
  echo "==> 触发一次重扫描确认布局 ..."
  docker exec "$CONTAINER" bash -lc '
    source /opt/ros/humble/setup.bash; source /root/ros2_ws/install/setup.bash 2>/dev/null
    timeout 8 ros2 topic echo /scene_state --once 2>/dev/null | grep -iE "id:" | head' || true
  c_green "==> 场景 [$key] 就绪，可以开演了"
}

cmd="${1:-list}"
case "$cmd" in
  list)
    echo "可用场景预设："
    for k in "${!PRESETS[@]}"; do printf "  %-14s %s\n" "$k" "${PRESET_DESC[$k]}"; done
    echo "  home           只把机械臂归位，不动物体"
    ;;
  home)
    _home_arm; c_green "==> 机械臂已归位"
    ;;
  *)
    if [[ -n "${PRESETS[$cmd]:-}" ]]; then
      _apply_preset "$cmd"
    else
      c_red "未知预设：$cmd"; echo "用 './scripts/demo_scene.sh list' 看可用预设"; exit 1
    fi
    ;;
esac
