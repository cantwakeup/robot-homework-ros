#!/usr/bin/env bash
# Bridge an MCP stdio client (e.g. Claude Code on the host) to the pick-and-place
# MCP server running INSIDE the ros2_gazebo_dev container, where ROS 2 lives.
#
# `docker exec -i` wires the host's stdin/stdout straight to the in-container python
# process, so the MCP JSON-RPC stream tunnels across the container boundary with no
# extra socket server. ROS C++ logs are forced to stderr (RCUTILS_LOGGING_USE_STDERR,
# set inside the server) so stdout stays a clean JSON-RPC channel.
#
# Register in Claude Code:  claude mcp add panda-pick-place -- /abs/path/to/this/script
set -euo pipefail

CONTAINER="${ROS_CONTAINER:-ros2_gazebo_dev}"

# Optional operator-console mirror: if UI_BRIDGE_URL is set on the host, pass it
# through so the MCP server posts tool events to the SSE bridge (frontend live
# mode). The container uses network_mode: host, so http://127.0.0.1:8000 reaches
# the host-side bridge directly. Unset -> server runs identically with no mirror.
UI_BRIDGE_URL="${UI_BRIDGE_URL:-}"

exec docker exec -i -e "UI_BRIDGE_URL=${UI_BRIDGE_URL}" "$CONTAINER" bash -lc '
  source /opt/ros/humble/setup.bash >/dev/null 2>&1
  source /root/ros2_ws/install/setup.bash >/dev/null 2>&1
  cd /root/ros2_ws
  exec python3 mcp_pick_place_brain.py
'
