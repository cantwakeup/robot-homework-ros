#!/usr/bin/env bash
# Experiment 4.3 — repeat-run robustness.
# Runs the full pick->place smoke test N times and reports success count, average
# duration, and failure reasons. Resets the block poses before each run so every
# trial starts from the same layout (otherwise round 2 picks an already-moved block).
#
# Requires the full Phase-2 stack already running (Gazebo + MoveIt + executor + perception).
# Run inside the container:
#   N=10 bash /root/scripts/exp_4_3_repeat_smoke.sh
set -eo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source /opt/ros/humble/setup.bash >/dev/null 2>&1 || true
source /root/ros2_ws/install/setup.bash >/dev/null 2>&1 || true

N="${N:-10}"
WORLD="${WORLD:-pick_place_desk}"

reset_blocks() {
  ros2 service call "/world/${WORLD}/set_pose" ros_gz_interfaces/srv/SetEntityPose \
    "{entity: {name: red_block_01, type: 2}, pose: {position: {x: 0.35, y: 0.05, z: 0.06}, orientation: {w: 1.0}}}" >/dev/null 2>&1 || true
  ros2 service call "/world/${WORLD}/set_pose" ros_gz_interfaces/srv/SetEntityPose \
    "{entity: {name: green_block_01, type: 2}, pose: {position: {x: 0.42, y: -0.12, z: 0.06}, orientation: {w: 1.0}}}" >/dev/null 2>&1 || true
  ros2 service call "/world/${WORLD}/set_pose" ros_gz_interfaces/srv/SetEntityPose \
    "{entity: {name: blue_plate_01, type: 2}, pose: {position: {x: 0.42, y: 0.20, z: 0.055}, orientation: {w: 1.0}}}" >/dev/null 2>&1 || true
  # Let physics settle, then warm up perception so the block has a fresh /scene_state track
  # before smoke scans (otherwise round N hits UNKNOWN_OBJECT_ID — a test-harness timing
  # artifact, not a real grasp failure).
  sleep 4
  for _ in 1 2 3; do
    ros2 service call /perception/trigger_scan pick_place_msgs/srv/TriggerScan "{}" >/dev/null 2>&1 || true
    sleep 1
  done
}

pass=0
fail=0
total_dur=0
declare -a reasons

echo "=== Experiment 4.3 — repeat-run robustness (N=$N) ==="
echo
printf "%-6s %-8s %-9s %s\n" "run" "result" "dur(s)" "failure reason"
echo "----------------------------------------------------------------------"

for i in $(seq 1 "$N"); do
  # Park the arm at home first so it doesn't occlude the block from the overhead camera
  # (a failed pick leaves it hovering over the block -> next trial sees UNKNOWN_OBJECT_ID).
  python3 "$ROOT/scripts/retract_arm.py" >/dev/null 2>&1 || true
  reset_blocks
  start=$(date +%s)
  set +e
  out="$(SMOKE_PICK_ID=red_block_01 SMOKE_PLACE_ID=blue_plate_01 \
         bash "$ROOT/scripts/smoke_pick_place.sh" 2>&1)"
  rc=$?
  set -e
  end=$(date +%s)
  dur=$((end - start))
  total_dur=$((total_dur + dur))

  if [[ $rc -eq 0 ]]; then
    pass=$((pass + 1))
    printf "%-6s %-8s %-9s %s\n" "$i" "PASS" "$dur" "-"
  else
    fail=$((fail + 1))
    reason="$(printf '%s\n' "$out" | grep -E '^\[FAIL\]' | tail -1 | sed 's/^\[FAIL\] //')"
    [[ -z "$reason" ]] && reason="(rc=$rc, see log)"
    reasons+=("run $i: $reason")
    printf "%-6s %-8s %-9s %s\n" "$i" "FAIL" "$dur" "$reason"
  fi
done

echo "----------------------------------------------------------------------"
echo
echo "=== summary ==="
echo "Success rate : $pass/$N = $(awk "BEGIN{printf \"%.0f%%\", $pass/$N*100}")"
echo "Avg duration : $(awk "BEGIN{printf \"%.1f\", $total_dur/$N}") s"
if [[ $fail -gt 0 ]]; then
  echo "Failure reasons:"
  for r in "${reasons[@]}"; do echo "  - $r"; done
fi
