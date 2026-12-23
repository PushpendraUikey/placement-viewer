"""The local website. Run:  .venv/bin/python -m placement.app

It listens on 127.0.0.1 only, so other devices cannot open it: the data is
about real students and comes from behind the institute login.
"""
import json
import threading
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, Response, abort, jsonify, request, send_from_directory

from . import build, changes, fetch, files, session

PORT = 5050
STATIC = Path(__file__).resolve().parent / "static"
app = Flask(__name__, static_folder=None)

job = {"running": False, "step": "", "error": "", "need_login": False, "result": None}
lock = threading.Lock()


@app.before_request
def only_this_machine():
    """Refuse requests another website might trick the browser into sending."""
    if urlsplit("//" + request.host).hostname not in ("127.0.0.1", "localhost"):
        abort(403)
    origin = request.headers.get("Origin")
    if request.method == "POST" and (not origin or urlsplit(origin).netloc != request.host):
        abort(403)


@app.after_request
def headers(r):
    r.headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "no-referrer"
    r.headers["Cache-Control"] = "no-store"
    return r


@app.get("/")
def index():
    return send_from_directory(STATIC, "index.html")


@app.get("/static/<path:name>")
def static_file(name):
    return send_from_directory(STATIC, name)


@app.get("/api/data")
def data():
    if not build.DERIVED.exists():
        return jsonify(empty=True)
    return Response(build.DERIVED.read_bytes(), mimetype="application/json")


@app.get("/api/changes")
def last_changes():
    if not changes.CHANGES.exists():
        return jsonify(empty=True)
    return Response(changes.CHANGES.read_bytes(), mimetype="application/json")


@app.get("/api/status")
def status():
    return jsonify(job)


def run_sync(with_login: bool, full: bool):
    def step(text):
        job["step"] = text
    try:
        if with_login:
            step("Waiting for you to sign in, in the window that opened…")
            session.login()
        old_posts, old_files = fetch.load_raw(), files.load_index()
        step("Downloading posts…")
        result = fetch.sync(full=full, log=lambda m: step(f"Downloading posts: {m}"))
        step("Downloading linked lists…")
        result["files"] = files.sync_files(list(fetch.load_raw().values()))
        step("Working out the statistics…")
        data = build.build()
        result["changed"] = bool(old_posts) and changes.save(build.build(old_posts, old_files, save=False), data)
        job["result"] = result
    except session.LoginRequired as e:
        job.update(need_login=True, error=str(e))
    except Exception as e:  # shown in the page; details stay in the terminal
        app.logger.exception("sync failed")
        job["error"] = f"{type(e).__name__}: {e}"[:300]
    finally:
        job.update(running=False, step="")


@app.post("/api/sync")
def start_sync():
    opts = request.get_json(silent=True)
    if not isinstance(opts, dict) or not all(isinstance(opts.get(k, False), bool) for k in ("login", "full")):
        return jsonify(error="Expected a JSON object; login and full must be true or false."), 400
    with lock:
        if job["running"]:
            return jsonify(job), 409
        job.update(running=True, step="Starting…", error="", need_login=False, result=None)
    try:
        threading.Thread(target=run_sync, args=(opts.get("login", False), opts.get("full", False)), daemon=True).start()
    except RuntimeError as e:  # the system refused a new thread; do not stay "running" for ever
        job.update(running=False, step="", error=str(e))
        return jsonify(job), 500
    return jsonify(job), 202


if __name__ == "__main__":
    print(f"Open http://127.0.0.1:{PORT}")
    app.run(host="127.0.0.1", port=PORT, threaded=True)
