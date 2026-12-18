#!/usr/bin/env python3
"""Open the local simulation in a browser, serving only the public web root."""
from errno import EADDRINUSE
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser

root = Path(__file__).resolve().parent / "sim-server" / "public"
handler = partial(SimpleHTTPRequestHandler, directory=str(root))
# Recovery storage belongs to a browser origin, including the port. Use
# a stable address across launches without trusting any existing listener.
try:
    server = ThreadingHTTPServer(("127.0.0.1", 8754), handler)
except OSError as error:
    if error.errno != EADDRINUSE:
        raise
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    print("Port 8754 is busy. This temporary address has separate browser storage.")
    print("Return to the original address to see its recovery saves.")

with server:
    url = f"http://127.0.0.1:{server.server_port}/observatory/"
    print(f"Neurogenesis is running at {url}\nPress Control-C to stop.")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
