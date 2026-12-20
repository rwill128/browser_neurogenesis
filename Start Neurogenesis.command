#!/usr/bin/env python3
"""Open the local simulation in a browser, serving only the public web root."""
from argparse import ArgumentParser
from errno import EADDRINUSE
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import signal
import sys
import webbrowser

sys.dont_write_bytecode = True
from scripts.background_server import API, BackgroundRequests, BackgroundRuns


class LocalFiles(BackgroundRequests, SimpleHTTPRequestHandler):
    # Module imports must agree across checkpoints. The default server lets
    # Chrome reuse old JavaScript based on the age of Last-Modified alone.
    def send_head(self):
        if "If-Modified-Since" in self.headers:
            del self.headers["If-Modified-Since"]
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        # Allow a world's local workers to read the same completed current.
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()

    def log_request(self, code="-", size="-"):
        # Keep the long-running server independent of terminal output buffers.
        if int(code) >= 400 and not getattr(self, "path", "").startswith(API):
            super().log_request(code, size)


class LocalServer(ThreadingHTTPServer):
    request_queue_size = 64


parser = ArgumentParser(description=__doc__)
parser.add_argument("--no-browser", action="store_true", help="Print the local URL without opening it")
parser.add_argument("--port", type=int, default=8754, help="Local port, or 0 for a temporary port")
options = parser.parse_args()
root = Path(__file__).resolve().parent / "sim-server" / "public"
handler = partial(LocalFiles, directory=str(root))
# Recovery storage belongs to a browser origin, including the port. Use
# a stable address across launches without trusting any existing listener.
try:
    server = LocalServer(("127.0.0.1", options.port), handler)
except OSError as error:
    if error.errno != EADDRINUSE:
        raise
    server = LocalServer(("127.0.0.1", 0), handler)
    print(f"Port {options.port} is busy. This temporary address has separate browser storage.")
    print("Return to the original address to see its recovery saves.")

with server:
    folder = os.environ.get("NEUROGENESIS_BACKGROUND_DIR")
    server.background = BackgroundRuns(root.parents[1], Path(folder) if folder else None)
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    url = f"http://127.0.0.1:{server.server_port}/observatory/"
    print(f"Neurogenesis is running at {url}\nPress Control-C to stop.", flush=True)
    if not options.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.background.close()
