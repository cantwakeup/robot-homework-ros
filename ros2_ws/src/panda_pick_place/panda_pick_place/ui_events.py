"""Fire-and-forget UI event emitter for the operator-console frontend.

The MCP server is the single choke point for every LLM tool call (DESIGN §3.4:
the frontend is a transparency layer over the Claude-Code <-> MCP link). This
module lets each tool emit a small JSON event to a local HTTP bridge, which
re-broadcasts it to the browser over SSE.

Hard rules (CLAUDE.md "stdout is sacred"):
  * never write to stdout — MCP talks to the LLM client over stdio.
  * never block the calling tool — events go out on a daemon thread queue.
  * never raise into the caller — a missing/unreachable bridge is a no-op.

Enable by setting UI_BRIDGE_URL (e.g. http://127.0.0.1:8000). When unset, every
call here is a cheap no-op so production / headless runs are unaffected.
"""

from __future__ import annotations

import json
import os
import queue
import sys
import threading
import urllib.request
import uuid
from typing import Any

_BRIDGE_URL = os.environ.get("UI_BRIDGE_URL", "").rstrip("/")
_ENABLED = bool(_BRIDGE_URL)

# A correlation id for the current console session so the frontend can group
# events. Regenerated per process; the bridge also tolerates it being absent.
_SESSION_ID = os.environ.get("UI_SESSION_ID") or uuid.uuid4().hex[:12]

_q: "queue.Queue[dict[str, Any]] | None" = None
_worker: threading.Thread | None = None
_lock = threading.Lock()


def _log(msg: str) -> None:
    # stderr only — never stdout.
    print(f"[ui_events] {msg}", file=sys.stderr)


def _ensure_worker() -> None:
    global _q, _worker
    if _worker is not None:
        return
    with _lock:
        if _worker is not None:
            return
        _q = queue.Queue(maxsize=1000)
        _worker = threading.Thread(target=_drain, name="ui-events", daemon=True)
        _worker.start()


def _drain() -> None:
    assert _q is not None
    while True:
        event = _q.get()
        try:
            data = json.dumps(event).encode("utf-8")
            req = urllib.request.Request(
                f"{_BRIDGE_URL}/api/ingest",
                data=data,
                headers={"content-type": "application/json"},
                method="POST",
            )
            urllib.request.urlopen(req, timeout=2.0).close()
        except Exception as exc:  # noqa: BLE001 — best-effort, never propagate
            _log(f"drop event ({event.get('type')}): {exc}")
        finally:
            _q.task_done()


def emit(event_type: str, **fields: Any) -> None:
    """Queue one UI event. No-op unless UI_BRIDGE_URL is set. Never raises."""
    if not _ENABLED:
        return
    try:
        _ensure_worker()
        assert _q is not None
        payload = {"type": event_type, "session": _SESSION_ID, **fields}
        _q.put_nowait(payload)
    except Exception as exc:  # noqa: BLE001
        _log(f"enqueue failed: {exc}")


def emit_tool_start(tool: str, args: dict[str, Any] | None = None) -> None:
    emit("tool_start", tool=tool, args=args or {})


def emit_tool_result(tool: str, args: dict[str, Any] | None, result_json: str) -> None:
    """Emit a tool's final result. result_json is the raw JSON string the tool returns."""
    try:
        payload = json.loads(result_json)
    except Exception:  # noqa: BLE001
        payload = {"status": "unknown", "raw": result_json}
    emit("tool_result", tool=tool, args=args or {}, result=payload)


def emit_user_instruction(text: str) -> None:
    emit("user_instruction", text=text)


def emit_report(text: str, status: str = "ok") -> None:
    emit("report", text=text, status=status)
