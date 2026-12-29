"""Run the browser test pages against an isolated copy of the static ZIP."""

import argparse
import json
import shutil
import subprocess
import tempfile
import threading
import time
from contextlib import suppress
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from zipfile import ZipFile

from build_web import OUTPUT, ROOT


BROWSERS = {
    "chrome": ("google-chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
    "edge": ("microsoft-edge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    "firefox": ("firefox", r"C:\Program Files\Mozilla Firefox\firefox.exe"),
}
SUITES = ("playback", "badges", "browser")


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def copyfile(self, source, outputfile):
        # A reload or a terminated worker can cancel an in-flight download.
        with suppress(BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            super().copyfile(source, outputfile)

    def log_request(self, code="-", size="-"):
        if int(code) >= 400:
            super().log_request(code, size)

    def do_POST(self):
        if self.path != "/result":
            self.send_error(404)
            return
        report = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(204)
        self.end_headers()
        self.server.reports.put(report)


def check_results(process, reports):
    for suite in SUITES:
        print(f"Running {suite}...", flush=True)
        deadline = time.monotonic() + 300
        while time.monotonic() < deadline:
            try:
                report = reports.get(timeout=1)
                break
            except Empty:
                if process.poll() is not None:
                    raise SystemExit(f"Browser exited during {suite} (code {process.returncode})")
        else:
            raise SystemExit(f"Timed out waiting for {suite}")
        lines = report["log"].splitlines()
        if report["suite"] != suite or report["state"] != "passed":
            raise SystemExit(f"Unexpected result for {suite}:\n" + "\n".join(lines[-12:]))
        for line in lines:
            if line.startswith("BENCH "):
                print(line)
        checks = sum(line.startswith("PASS ") for line in lines)
        print(f"{checks} checks passed." if checks else lines[-1], flush=True)


def run(browser, executable, folder):
    site = folder / "site"
    project = site / "project"
    with ZipFile(OUTPUT) as archive:
        archive.extractall(project)
    # Only add the test harness. Missing application files must fail the checks.
    tests = project / "tests"
    tests.mkdir()
    for name in SUITES:
        shutil.copy(ROOT / "tests" / f"{name}.html", tests)
    shutil.copy(ROOT / "tests/browser.js", tests)
    shutil.copy(ROOT / "tools/check_web.html", project)

    profile = folder / "profile"
    profile.mkdir()
    if browser == "firefox":
        args = ["-headless", "-no-remote", "-profile", str(profile)]
    else:
        args = ["--headless", "--no-first-run", "--disable-default-apps", f"--user-data-dir={profile}"]

    handler = partial(Handler, directory=str(site))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        server.reports = Queue()
        url = f"http://127.0.0.1:{server.server_port}/project/check_web.html"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with subprocess.Popen([executable, *args, url]) as process:
                try:
                    check_results(process, server.reports)
                finally:
                    process.terminate()
        finally:
            server.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=BROWSERS)
    parser.add_argument("--executable", help="Path to a browser installed in a custom location")
    args = parser.parse_args()
    command, windows_path = BROWSERS[args.browser]
    executable = args.executable or shutil.which(command) or windows_path
    if not Path(executable).is_file():
        parser.error(f"Cannot find {args.browser}. Specify its path with --executable.")
    if not OUTPUT.is_file():
        parser.error("Build the ZIP first with python tools/build_web.py")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as directory:
        run(args.browser, executable, Path(directory))
