#!/usr/bin/env python3
"""Move the Panda to its 'ready' joint home so it doesn't occlude the overhead camera.

Used between repeat-run trials (exp 4.3): after a failed pick the arm parks over the block
and hides it from perception, causing the next trial to fail with UNKNOWN_OBJECT_ID. A
joint-space move home (no Cartesian goal needed) clears the table view.
"""
from __future__ import annotations
import time
import rclpy
from rclpy.action import ActionClient
from rclpy.node import Node
from moveit_msgs.action import MoveGroup
from moveit_msgs.msg import Constraints, JointConstraint

# panda 'ready' pose (the standard MoveIt resources home).
READY = {
    "panda_joint1": 0.0,
    "panda_joint2": -0.785,
    "panda_joint3": 0.0,
    "panda_joint4": -2.356,
    "panda_joint5": 0.0,
    "panda_joint6": 1.571,
    "panda_joint7": 0.785,
}


def main() -> int:
    rclpy.init()
    node = Node("retract_arm")
    client = ActionClient(node, MoveGroup, "move_action")
    if not client.wait_for_server(timeout_sec=10.0):
        node.get_logger().error("move_action not available")
        return 1

    goal = MoveGroup.Goal()
    goal.request.group_name = "panda_arm"
    goal.request.num_planning_attempts = 10
    goal.request.allowed_planning_time = 5.0
    goal.request.max_velocity_scaling_factor = 0.3
    goal.request.max_acceleration_scaling_factor = 0.3
    jcs = []
    for name, pos in READY.items():
        jc = JointConstraint()
        jc.joint_name = name
        jc.position = pos
        jc.tolerance_above = 0.01
        jc.tolerance_below = 0.01
        jc.weight = 1.0
        jcs.append(jc)
    goal.request.goal_constraints = [Constraints(joint_constraints=jcs)]

    send = client.send_goal_async(goal)
    rclpy.spin_until_future_complete(node, send, timeout_sec=10.0)
    gh = send.result()
    if gh is None or not gh.accepted:
        node.get_logger().error("retract goal rejected")
        return 1
    res = gh.get_result_async()
    rclpy.spin_until_future_complete(node, res, timeout_sec=30.0)
    time.sleep(0.5)
    node.destroy_node()
    rclpy.shutdown()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
