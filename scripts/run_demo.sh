#!/usr/bin/env bash
# run_demo.sh — 一键启动/停止整个演示系统（宿主机入口）。
#
# 拉起：Docker 容器 → 容器内全栈（Gazebo+MoveIt+感知+executor）→ 宿主 SSE 桥 →
#       前端 dev server → 自动打开浏览器。再让 Claude Code（robot_cc 角色）当 MCP
#       客户端指挥机械臂即可。
#
# 用法：
#   ./scripts/run_demo.sh start      # 起整套系统并打开浏览器
#   ./scripts/run_demo.sh stop       # 停容器内全栈 + 宿主桥/前端
#   ./scripts/run_demo.sh status     # 看各组件健康状态
#   ./scripts/run_demo.sh restart    # = stop 然后 start
#
# 环境变量：
#   NO_BROWSER=1   起完不自动开浏览器
#   GAZEBO_USE_GUI=0  无头跑 Gazebo（不显示窗口，仍出相机图）
set -eo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTAINER="${ROS_CONTAINER:-ros2_gazebo_dev}"
BRIDGE_URL="http://127.0.0.1:8000"
FRONTEND_URL="http://localhost:5173"
HOST_RUN_DIR="/tmp/robot_homework_ros_host"
BRIDGE_PID="$HOST_RUN_DIR/bridge.pid"
FRONTEND_PID="$HOST_RUN_DIR/frontend.pid"
mkdir -p "$HOST_RUN_DIR"

c_green() { printf '\033[32m%s\033[0m\n' "$*"; }
c_yellow() { printf '\033[33m%s\033[0m\n' "$*"; }
c_red() { printf '\033[31m%s\033[0m\n' "$*"; }

# ---------------------------------------------------------------------------
_ensure_container() {
  if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
    c_yellow "==> 容器 $CONTAINER 未运行，docker compose up -d ..."
    (cd "$ROOT" && docker compose up -d)
    sleep 3
  fi
  c_green "==> 容器 $CONTAINER 运行中"
}

_start_stack() {
  c_yellow "==> 启动容器内全栈（Gazebo+MoveIt+感知+executor，约 90s）..."
  docker exec "$CONTAINER" bash -lc \
    "GAZEBO_USE_GUI=${GAZEBO_USE_GUI:-1} nohup bash /root/scripts/start_phase2_rviz.sh \
       > /tmp/robot_homework_ros/start_phase2.out 2>&1 & echo started"
  c_yellow "==> 等待 pick_object action server 就绪..."
  local tries=0
  until docker exec "$CONTAINER" bash -lc \
      'source /opt/ros/humble/setup.bash; source /root/ros2_ws/install/setup.bash 2>/dev/null; ros2 action list 2>/dev/null | grep -q /pick_place/pick_object' 2>/dev/null; do
    tries=$((tries+1))
    if [[ $tries -gt 60 ]]; then
      c_red "!! 栈启动超时（300s）。看日志：docker exec $CONTAINER tail -50 /tmp/robot_homework_ros/start_phase2.out"
      return 1
    fi
    sleep 5
  done
  c_green "==> 全栈就绪（pick/place/abort + 感知 + MoveIt）"
}

_start_bridge() {
  if curl -s "$BRIDGE_URL/api/health" >/dev/null 2>&1; then
    c_green "==> SSE 桥已在运行（$BRIDGE_URL）"
    return
  fi
  c_yellow "==> 启动 SSE 桥 ..."
  (cd "$ROOT/frontend" && nohup python3 bridge/server.py > "$HOST_RUN_DIR/bridge.log" 2>&1 & echo $! > "$BRIDGE_PID")
  sleep 2
  if curl -s "$BRIDGE_URL/api/health" >/dev/null 2>&1; then
    c_green "==> SSE 桥就绪（$BRIDGE_URL）"
  else
    c_red "!! SSE 桥启动失败，看 $HOST_RUN_DIR/bridge.log"
  fi
}

_start_frontend() {
  if curl -s "$FRONTEND_URL" >/dev/null 2>&1; then
    c_green "==> 前端已在运行（$FRONTEND_URL）"
    return
  fi
  c_yellow "==> 启动前端 dev server ..."
  (cd "$ROOT/frontend" && nohup pnpm dev > "$HOST_RUN_DIR/frontend.log" 2>&1 & echo $! > "$FRONTEND_PID")
  local tries=0
  until curl -s "$FRONTEND_URL" >/dev/null 2>&1; do
    tries=$((tries+1)); [[ $tries -gt 30 ]] && { c_red "!! 前端启动超时，看 $HOST_RUN_DIR/frontend.log"; return; }
    sleep 1
  done
  c_green "==> 前端就绪（$FRONTEND_URL）"
}

_open_browser() {
  [[ "${NO_BROWSER:-0}" == "1" ]] && return
  c_yellow "==> 打开浏览器 $FRONTEND_URL"
  (xdg-open "$FRONTEND_URL" >/dev/null 2>&1 || sensible-browser "$FRONTEND_URL" >/dev/null 2>&1 || true) &
}

_print_next() {
  echo ""
  c_green "================ 系统已就绪 ================"
  echo "  前端操作台 : $FRONTEND_URL  （切到 live 模式看实时）"
  echo "  Gazebo 窗口: 已弹出（机械臂 + 桌面 + 相机）"
  echo "  SSE 桥     : $BRIDGE_URL"
  echo ""
  echo "  下一步——在 robot_cc/ 目录启动 Claude Code 当 MCP 客户端："
  echo "    claude mcp add panda-pick-place -- $ROOT/scripts/mcp_server_in_container.sh"
  echo "    然后在 robot_cc/ 下开 cc，直接对它说自然语言指令。"
  echo ""
  echo "  切换演示场景：  ./scripts/demo_scene.sh <预设名>"
  echo "  停止整套系统：  ./scripts/run_demo.sh stop"
  echo "==========================================="
}

# ---------------------------------------------------------------------------
do_start() {
  _ensure_container
  _start_stack
  _start_bridge
  _start_frontend
  _open_browser
  _print_next
}

do_stop() {
  c_yellow "==> 停容器内全栈 ..."
  docker exec "$CONTAINER" bash -lc 'bash /root/scripts/stop_stack.sh' 2>/dev/null || true
  for pf in "$FRONTEND_PID" "$BRIDGE_PID"; do
    if [[ -f "$pf" ]]; then
      kill "$(cat "$pf")" 2>/dev/null || true
      rm -f "$pf"
    fi
  done
  pkill -f 'frontend/bridge/server.py' 2>/dev/null || true
  c_green "==> 已停止全栈、桥、前端（容器本身保留，stop 不删容器）"
}

do_status() {
  echo "容器        : $(docker ps --format '{{.Names}}' | grep -qx "$CONTAINER" && c_green up || c_red down)"
  echo -n "pick_object : "
  docker exec "$CONTAINER" bash -lc 'source /opt/ros/humble/setup.bash; source /root/ros2_ws/install/setup.bash 2>/dev/null; ros2 action list 2>/dev/null | grep -q /pick_place/pick_object' 2>/dev/null \
    && c_green up || c_red down
  echo -n "SSE 桥      : "; curl -s "$BRIDGE_URL/api/health" >/dev/null 2>&1 && c_green up || c_red down
  echo -n "前端        : "; curl -s "$FRONTEND_URL" >/dev/null 2>&1 && c_green up || c_red down
}

case "${1:-start}" in
  start)   do_start ;;
  stop)    do_stop ;;
  status)  do_status ;;
  restart) do_stop; sleep 2; do_start ;;
  *) echo "用法: $0 {start|stop|status|restart}"; exit 1 ;;
esac
