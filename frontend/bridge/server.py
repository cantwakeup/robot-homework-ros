#!/usr/bin/env python3
"""UI bridge — fans MCP tool events out to the operator-console frontend over SSE.

Topology (DESIGN §3.4 — the frontend is a transparency layer, not a controller):

    Claude Code (LLM)  --stdio-->  MCP server (mcp_pick_place_brain.py)
                                        |  ui_events.emit_* (HTTP POST)
                                        v
                                  THIS bridge  --SSE-->  browser (3-panel UI)

The MCP server stays the single execution path; this bridge only mirrors what
flows through it. Pure stdlib (http.server) so it needs no extra install — run
with the same python3 that has nothing but the standard library.

Endpoints:
  POST /api/ingest   <- ui_events posts {type, session, ...} here
  GET  /api/events   -> text/event-stream; the frontend subscribes
  GET  /api/health   -> {"ok": true, "clients": N}

Run on the host (browser side), then point the MCP server at it:
  python3 frontend/bridge/server.py            # listens on :8000
  UI_BRIDGE_URL=http://<host>:8000 python3 ros2_ws/mcp_pick_place_brain.py
"""

from __future__ import annotations

import json
import os
import queue
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Bind to loopback only. The MCP container uses network_mode: host, so it reaches
# the bridge at 127.0.0.1 directly; nothing off-host should be able to inject
# events into the operator UI or read the SSE stream. Override with UI_BRIDGE_HOST
# only if you knowingly need LAN access (then add auth — see do_POST notes).
HOST = os.environ.get("UI_BRIDGE_HOST", "127.0.0.1")
PORT = int(os.environ.get("UI_BRIDGE_PORT", "8000"))

# Only echo CORS for the Vite dev origins; the browser talks to /api via Vite's
# proxy in practice, but a direct cross-origin fetch must not get a wildcard ACAO.
_ALLOWED_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",  # vite preview
    "http://127.0.0.1:4173",
}

# Cap ingest bodies — events are tiny JSON; anything large is abuse/accident.
MAX_INGEST_BYTES = 64 * 1024

# Each connected browser gets a Queue; ingest fans events into all of them.
_subscribers: set[queue.Queue] = set()
_subs_lock = threading.Lock()
# Small replay buffer so a browser that connects mid-run still sees recent events.
_recent: list[dict] = []
_RECENT_MAX = 200
_recent_lock = threading.Lock()


def _broadcast(event: dict) -> None:
    with _recent_lock:
        _recent.append(event)
        if len(_recent) > _RECENT_MAX:
            del _recent[: len(_recent) - _RECENT_MAX]
    with _subs_lock:
        dead = []
        for q in _subscribers:
            try:
                q.put_nowait(event)
            except queue.Full:
                dead.append(q)
        for q in dead:
            _subscribers.discard(q)


class Handler(BaseHTTPRequestHandler):
    # Quieter logs (one line per request is noisy during a run).
    def log_message(self, *args):  # noqa: D401, ANN002
        pass

    def _cors(self) -> None:
        # Echo Origin only if allowlisted; never wildcard.
        origin = self.headers.get("Origin")
        if origin in _ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):  # noqa: N802
        if self.path.startswith("/api/health"):
            with _subs_lock:
                n = len(_subscribers)
            body = json.dumps({"ok": True, "clients": n}).encode()
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self._cors()
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if self.path.startswith("/api/events"):
            self._stream_events()
            return

        self.send_error(404, "not found")

    def _stream_events(self) -> None:
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("cache-control", "no-cache")
        self.send_header("connection", "keep-alive")
        self._cors()
        self.end_headers()

        q: queue.Queue = queue.Queue(maxsize=1000)
        with _subs_lock:
            _subscribers.add(q)
        # Replay recent events so a late-joining browser catches up.
        with _recent_lock:
            backlog = list(_recent)
        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            for ev in backlog:
                self._send_event(ev)
            while True:
                try:
                    ev = q.get(timeout=15.0)
                    self._send_event(ev)
                except queue.Empty:
                    # heartbeat keeps proxies / browsers from dropping the stream
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with _subs_lock:
                _subscribers.discard(q)

    def _send_event(self, ev: dict) -> None:
        self.wfile.write(f"data: {json.dumps(ev)}\n\n".encode())
        self.wfile.flush()

    def do_POST(self):  # noqa: N802
        if not self.path.startswith("/api/ingest"):
            self.send_error(404, "not found")
            return
        # CSRF guard: a page in the operator's browser could fire a "simple" POST
        # at 127.0.0.1:8000 and inject fake events. The legit producer is
        # ui_events.py (no Origin header at all); a browser always sends Origin.
        # So reject any request that carries an Origin not on the allowlist.
        origin = self.headers.get("Origin")
        if origin is not None and origin not in _ALLOWED_ORIGINS:
            self.send_error(403, "origin not allowed")
            return
        try:
            length = int(self.headers.get("content-length", 0))
        except (TypeError, ValueError):
            self.send_error(400, "bad content-length")
            return
        if length > MAX_INGEST_BYTES:
            self.send_error(413, "payload too large")
            return
        raw = self.rfile.read(length) if length else b"{}"
        try:
            event = json.loads(raw.decode("utf-8"))
        except Exception:  # noqa: BLE001
            self.send_error(400, "bad json")
            return
        # Re-serialize defensively: the replay buffer keeps only what we can
        # re-emit, and MAX_INGEST_BYTES already bounds the size.
        event.setdefault("ts", time.time())
        if not isinstance(event.get("type"), str):
            self.send_error(400, "missing event type")
            return
        _broadcast(event)
        self.send_response(204)
        self._cors()
        self.end_headers()


def main() -> int:
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[ui-bridge] listening on http://{HOST}:{PORT}", file=sys.stderr)
    print(f"[ui-bridge]   SSE:    GET  /api/events", file=sys.stderr)
    print(f"[ui-bridge]   ingest: POST /api/ingest", file=sys.stderr)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n[ui-bridge] bye", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
