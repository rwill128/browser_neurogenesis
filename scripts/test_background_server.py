"""Run with python3 -B -m unittest scripts.test_background_server."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest

from scripts.background_server import API, BackgroundRequests, BackgroundRuns, MAX_SAVE_BYTES, Problem


# Exercise the actual subprocess pipes, locks and shutdown with an inexpensive
# stand-in. The separate engine tests check the contents of .ngz worlds.
CHILD = r"""
import json, os, pathlib, select, sys, time
folder = pathlib.Path(sys.argv[1]).resolve()
world = folder / "world.ngz"
data = world.read_bytes()
if data == b"crash":
    os._exit(1)
if data == b"error":
    print(json.dumps({"state":"error","error":"Invalid file "+str(world)}))
    sys.exit(1)
print('{"state":"running","tick":100}',flush=True)
assert sys.stdin.readline() == "stop\n"
print('{"state":"saving"}',flush=True)
time.sleep(.1)
assert not select.select([sys.stdin], [], [], 0)[0], "Stop requested twice"
world.write_bytes(data + b"!")
record = '{"state":"ready","tick":123}'
(folder / "ready.json").write_text(record)
print(record)
"""
KEY = "12" * 16
OTHER = "ab" * 16


class Requests(BackgroundRequests, BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass


@unittest.skipUnless(os.name == "posix", "Background handoff needs POSIX file locking")
class TestBackgroundServer(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = Path(folder.name)
        self.server = self.launch()

    def launch(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Requests)
        service = BackgroundRuns(self.directory, self.directory / "saved")
        service.runner = [sys.executable, "-c", CHILD], os.environ.copy()
        server.background = service
        threading.Thread(target=server.serve_forever, args=(.01,), daemon=True).start()
        self.addCleanup(service.close)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server

    def ask(self, op, status=200, *, key=KEY, data=b"", headers=None, server=None):
        server = server or self.server
        connection = HTTPConnection(*server.server_address, timeout=5)
        request = {"X-World-Key": key, "Origin": "http://127.0.0.1:%d" % server.server_port,
                   "Content-Type": "application/octet-stream"}
        request.update(headers or {})
        with self.subTest(op=op, status=status):
            try:
                connection.request("POST" if op else "GET", API + ("/" + op if op else ""), data, request)
                response = connection.getresponse()
                body = response.read()
                self.assertEqual(response.status, status, body[:120])
                self.assertIsNone(response.getheader("Access-Control-Allow-Origin"))
                return body if response.getheader("Content-Type") == "application/octet-stream" else json.loads(body)
            finally:
                connection.close()

    def wait(self, state, key=KEY):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            result = self.ask("status", key=key)
            if result["state"] == state:
                return result
            time.sleep(.02)
        self.fail("Expected %s, got %s" % (state, result))

    def test_origin_key_and_upload_validation(self):
        self.assertEqual(self.ask(""), {"version": 1, "available": True})
        for wrong in ({"Origin": "null"}, {"Host": "localhost"},
                      {"Origin": "http://127.0.0.1:1"}, {"Sec-Fetch-Site": "cross-site"}):
            self.ask("start", 403, headers=wrong, data=b"not accepted")
        for bad in ("../../checkpoint", "", "00" * 15, "A" * 32, "z" * 32):
            self.ask("status", 403, key=bad)
        self.ask("start", 413)
        self.ask("start", 413, headers={"Content-Length": str(MAX_SAVE_BYTES+1)})
        self.ask("start", 415, headers={"Content-Type": "text/plain"})
        self.ask("start", 400, headers={"Transfer-Encoding": "chunked"})
        self.ask("status", 404)
        self.assertFalse((self.directory / "saved").exists())
        self.server.background.runner = None
        self.assertFalse(self.ask("")["available"])
        self.ask("start", 503, data=b"unavailable")

    def test_stop_once_then_return_exactly_once(self):
        body = b"one" * 400000
        self.assertEqual(self.ask("start", data=body)["state"], "starting")
        self.wait("running")
        self.ask("start", 409, data=b"collision")
        self.ask("download", 409)
        self.ask("ack", 409)
        self.ask("status", 404, key=OTHER)
        second = self.launch()
        for op in ("status", "download", "stop", "ack"):
            self.ask(op, 409, server=second)
        self.ask("stop")
        self.ask("stop")
        self.assertEqual(self.wait("ready")["tick"], 123)
        self.assertEqual(self.ask("download", server=second), body+b"!")
        self.assertEqual(self.ask("download"), body+b"!")
        self.assertEqual(self.ask("ack")["state"], "returned")
        self.assertEqual((self.directory / "saved/last-returned.ngz").read_bytes(), body+b"!")
        for op in ("status", "stop", "ack", "download"):
            self.ask(op, 404, server=second)

    def test_two_runners_shutdown_and_restart(self):
        for key in (KEY, OTHER):
            self.ask("start", key=key, data=key.encode())
        self.server.background.close()
        fresh = self.launch()
        for key in (KEY, OTHER):
            self.assertEqual(self.ask("status", key=key, server=fresh)["state"], "ready")
            self.assertEqual(self.ask("download", key=key, server=fresh), key.encode()+b"!")
        def acknowledge(server):
            try:
                server.background.action(KEY, "ack")
                return 200
            except Problem as error:
                return error.code

        with ThreadPoolExecutor(max_workers=2) as pool:
            codes = list(pool.map(acknowledge, [fresh, self.server]))
        self.assertEqual(codes.count(200), 1)
        self.assertTrue(404 in codes or 409 in codes)
        self.assertEqual(self.ask("download", key=OTHER, server=fresh), OTHER.encode()+b"!")

    def test_crash_recovery_uses_last_complete_file(self):
        for data in (b"crash", b"error"):
            self.ask("start", data=data)
            result = self.wait("error")
            self.assertNotIn(KEY, result["error"])
            self.assertEqual(self.ask("download"), data)
            self.ask("ack")
