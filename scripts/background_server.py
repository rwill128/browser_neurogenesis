"""Loopback handoff for the local Observatory. Checkpoints never enter the web root."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from threading import Lock, Thread

try:
    import fcntl
except ImportError:
    # The static launcher and in-tab counter also work on Windows.
    fcntl = None


MAX_SAVE_BYTES = 2 * 1024**3
BLOCK = 1024**2
API = "/__background"


class Problem(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def find_runner(repo):
    """Finder may launch with a shorter PATH than the user's shell."""
    script = repo / "scripts/background-run.mjs"
    if not script.is_file():
        return None
    cached = Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/node"
    env = os.environ.copy()
    if (cached / "node_modules").is_dir():
        # Node checks the repository's installed dependencies first.
        env["NODE_PATH"] = os.pathsep.join(filter(None, [
            env.get("NODE_PATH"), str(cached / "node_modules"),
        ]))
    check = """
        const [major,minor] = process.versions.node.split('.').map(Number);
        if (major < 22 || (major === 22 && minor < 12)) process.exit(1);
        require.resolve('playwright-core');
    """
    for exe in (shutil.which("node"), "/opt/homebrew/bin/node", "/usr/local/bin/node",
                cached / "bin/node", "/Applications/ChatGPT.app/Contents/Resources/node"):
        if not exe or not os.access(exe, os.X_OK):
            continue
        try:
            probe = subprocess.run([exe, "-e", check], cwd=repo / "sim-server", env=env,
                                   capture_output=True, timeout=5)
            if not probe.returncode:
                return [exe, script], env
        except (OSError, subprocess.TimeoutExpired):
            continue
    return None


def lock_directory(directory):
    # Another launcher may be using a different port, or a child may still
    # be publishing its final save after its launcher went away.
    try:
        fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except FileNotFoundError:
        raise Problem(404, "Unknown background world.")
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        os.close(fd)
        raise Problem(409, "This world is busy in another launcher.")
    return fd


class Run:
    def __init__(self, process):
        self.process = process
        self.status = {"state": "starting"}
        self.stopping = False

    def stop(self):
        if not self.stopping:
            self.stopping = True
            try:
                self.process.stdin.write(b"stop\n")
                self.process.stdin.flush()
            except (OSError, ValueError):
                pass  # The monitor handles an already exited process.


class BackgroundRuns:
    def __init__(self, repo, directory=None):
        self.directory = (directory or repo / "sim-server/data/background").resolve()
        public = (repo / "sim-server/public").resolve()
        if self.directory == public or public in self.directory.parents:
            raise ValueError("Background saves must be outside the public web root.")
        self.runner = find_runner(repo) if fcntl else None
        self.lock = Lock()
        self.runs = {}
        self.closing = False

    def start(self, key, body, remaining):
        if not self.runner:
            raise Problem(503, "The background runner is unavailable.")
        directory = self.directory / key
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        try:
            directory.mkdir(mode=0o700)
        except FileExistsError:
            raise Problem(409, "That background world already exists.")
        fd = lock_directory(directory)
        try:
            # A partial upload can never appear as a downloadable world.
            part = directory / "upload.part"
            with part.open("xb") as out:
                os.fchmod(out.fileno(), 0o600)
                while remaining:
                    block = body.read(min(remaining, BLOCK))
                    if not block:
                        raise Problem(400, "Incomplete checkpoint upload.")
                    out.write(block)
                    remaining -= len(block)
                out.flush()
                os.fsync(out.fileno())
            part.replace(directory / "world.ngz")
            with self.lock:
                if self.closing:
                    raise Problem(503, "The launcher is shutting down.")
                command, env = self.runner
                # Resolve '.' inside the private directory so process listings
                # do not contain the world's secret. The inherited directory
                # lock lasts until both this launcher and the child release it.
                child = subprocess.Popen([*command, "."], cwd=directory, env=env, pass_fds=(fd,),
                                         stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                         stderr=subprocess.DEVNULL, start_new_session=True)
                run = Run(child)
                run.monitor = Thread(target=self._watch, args=(key, run, fd))
                self.runs[key] = run
                run.monitor.start()
        except Exception:
            os.close(fd)
            shutil.rmtree(directory, ignore_errors=True)
            raise
        return {"state": "starting"}

    def _watch(self, key, run, fd):
        # Terminal states are visible only after the writer has exited.
        failure = None
        try:
            with run.process as process:
                for line in process.stdout:
                    try:
                        event = json.loads(line)
                    except (UnicodeError, ValueError):
                        continue
                    if not isinstance(event, dict):
                        continue
                    if event.get("state") in ("starting", "running", "saving"):
                        with self.lock:
                            run.status = event
                    elif event.get("state") == "error":
                        failure = str(event.get("error", "Background run failed.")).replace(key, "[world]")
            if failure:
                (self.directory / key / "ready.json").write_text(
                    json.dumps({"state": "error", "error": failure}), encoding="utf-8")
        except OSError:
            pass  # A complete checkpoint remains available without metadata.
        finally:
            with self.lock:
                os.close(fd)
                self.runs.pop(key, None)

    def action(self, key, op):
        if not fcntl:
            raise Problem(503, "This launcher cannot lock a background world.")
        with self.lock:
            run = self.runs.get(key)
            if run:
                if op == "stop":
                    run.stop()
                if op in ("stop", "status"):
                    return run.status
                raise Problem(409, "Wait for the background world to finish saving.")
            directory = self.directory / key
            fd = lock_directory(directory)
            try:
                save = directory / "world.ngz"
                if not save.is_file() or save.is_symlink():
                    raise Problem(404, "No complete background save was found.")
                if op == "download":
                    return save.open("rb")
                if op == "ack":
                    # A second tab cannot claim this save after the rename.
                    save.replace(self.directory / "last-returned.ngz")
                    shutil.rmtree(directory, ignore_errors=True)
                    return {"state": "returned"}
                try:
                    status = json.loads((directory / "ready.json").read_bytes())
                    if isinstance(status, dict) and status.get("state") in ("ready", "error"):
                        return status
                except (OSError, ValueError):
                    pass
                return {"state": "error", "error": "The runner stopped. The last complete save is available."}
            finally:
                os.close(fd)

    def close(self):
        with self.lock:
            self.closing = True
            active = list(self.runs.values())
            for run in active:
                run.stop()
        for run in active:
            run.monitor.join()


class BackgroundRequests:
    """Mix into the static request handler. No CORS or arbitrary file paths."""

    def _reply(self, code, data):
        raw = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _allowed(self):
        host = "127.0.0.1:" + str(self.server.server_port)
        origin = self.headers.get_all("Origin", [])
        return (self.headers.get_all("Host") == [host]
                and (origin == ["http://" + host] or (self.command == "GET" and not origin))
                and self.headers.get_all("Sec-Fetch-Site", ["same-origin"]) == ["same-origin"])

    def do_GET(self):
        if self.path != API:
            return super().do_GET()
        if not self._allowed():
            return self._reply(403, {"error": "Use the local launcher address."})
        self._reply(200, {"version": 1, "available": bool(self.server.background.runner)})

    def do_POST(self):
        try:
            result = self._command()
        except Problem as error:
            return self._reply(error.code, {"error": str(error)})
        except OSError:
            return self._reply(500, {"error": "Cannot access the background runner or its local saves."})
        if isinstance(result, dict):
            return self._reply(200, result)
        # Stream an already opened file without holding the registry lock.
        with result:
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(os.fstat(result.fileno()).st_size))
            self.end_headers()
            try:
                shutil.copyfileobj(result, self.wfile, BLOCK)
            except OSError:
                pass  # The original file survives an interrupted download.

    def _command(self):
        match = re.fullmatch(API + r"/(start|status|stop|download|ack)", self.path)
        if not match:
            raise Problem(404, "Unknown background operation.")
        op = match[1]
        keys = self.headers.get_all("X-World-Key", [])
        if not self._allowed() or len(keys) != 1 or not re.fullmatch("[0-9a-f]{32}", keys[0]):
            raise Problem(403, "Invalid local origin or world key.")
        if op != "start":
            return self.server.background.action(keys[0], op)
        if self.headers.get_content_type() != "application/octet-stream":
            raise Problem(415, "Expected an exported world.")
        lengths = self.headers.get_all("Content-Length", [])
        if ("Transfer-Encoding" in self.headers or len(lengths) != 1
                or not re.fullmatch("[0-9]{1,16}", lengths[0])):
            raise Problem(400, "Expected a checkpoint with a known size.")
        size = int(lengths[0])
        if not 0 < size <= MAX_SAVE_BYTES:
            raise Problem(413, "Expected a nonempty checkpoint up to 2 GiB.")
        self.connection.settimeout(90)
        return self.server.background.start(keys[0], self.rfile, size)
