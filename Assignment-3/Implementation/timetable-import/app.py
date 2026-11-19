"""Local-only school timetable import prototype. Run: python app.py"""

from datetime import datetime, timedelta, timezone
import json
import logging
import os
from pathlib import Path
import secrets
import threading
import time
from urllib.parse import quote

from flask import Flask, jsonify, redirect, render_template, request, session

from normalizer import normalize
from page_import import import_page_export
from browser_import import BrowserImportError, ImportCancelled, collect_timetable
from school_client import SchoolClient, SchoolError


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
local_env = ROOT / ".env.timetable.local"
if local_env.exists():
    for line in local_env.read_text(encoding="utf-8-sig").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            if key.strip().startswith("TIMETABLE_"):
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))

PORT = int(os.environ.get("TIMETABLE_PORT", "8765"))
BASE = f"http://127.0.0.1:{PORT}"
app = Flask(__name__)
app.secret_key = secrets.token_bytes(32)
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax", MAX_CONTENT_LENGTH=2 * 1024 * 1024)
client = SchoolClient(os.environ.get("TIMETABLE_CLIENT_ID", ""),
                      BASE + "/auth/callback", os.environ.get("TIMETABLE_CLIENT_SECRET", ""))
lock = threading.RLock()
states = {}
logging.getLogger("werkzeug").setLevel(logging.ERROR)


def state():
    with lock:
        now = time.time()
        for key in list(states):
            if states[key]["touched"] < now - 1800:
                del states[key]
        sid = session.get("sid")
        if not sid or sid not in states:
            sid = secrets.token_urlsafe(32)
            session.clear()
            session["sid"] = sid
            states[sid] = {"csrf": secrets.token_urlsafe(32), "touched": now,
                           "credentials": None, "result": None, "error": "", "flow": None,
                           "revision": 0, "browser_job": None, "browser_cancel": None}
        value = states[sid]
        value["touched"] = now
        return value


@app.before_request
def guard():
    if request.host not in {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}:
        return jsonify(error="只接受本机访问。"), 400
    if request.method == "POST":
        current = state()
        if request.headers.get("Origin") != BASE or not secrets.compare_digest(
            request.headers.get("X-CSRF-Token", ""), current["csrf"]
        ):
            return jsonify(error="页面已更新，请刷新后操作。"), 403


@app.after_request
def privacy(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'"
    return response


@app.get("/")
def index():
    state()
    source = '\n'.join((HERE / 'static' / name).read_text(encoding='utf-8')
                       for name in ('extractor.js', 'bookmarklet.js'))
    return render_template("index.html", bookmarklet_href='javascript:' + quote(source, safe=''))


@app.get("/api/status")
def status():
    current = state()
    return jsonify(csrf=current["csrf"], connected=bool(current["credentials"]),
                   result=current["result"], error=current["error"],
                   oauth_configured=bool(client.client_id),
                   browser_job=current['browser_job'],
                   client_label="本地浏览器自动导入 · 不使用 OneTJ 应用身份")


@app.post('/api/browser-import/start')
def start_browser_import():
    current = state()
    with lock:
        job = current.get('browser_job')
        if job and job['state'] not in {'done', 'error', 'cancelled'}:
            return jsonify(error='学校登录窗口已经打开，请在该窗口继续。'), 409
        cancel = threading.Event()
        current['revision'] += 1
        revision = current['revision']
        current.update(browser_cancel=cancel, error='', browser_job={'state': 'opening', 'message': '正在打开学校登录窗口…'})

    def progress(stage, message):
        with lock:
            if current['revision'] == revision:
                current['browser_job'] = {'state': stage, 'message': message}

    def run():
        started = time.monotonic()
        try:
            payload = collect_timetable(cancel, progress)
            result = import_page_export(payload)
            result['source_mode'] = 'school_page_browser'
            result['request_elapsed_ms'] = round((time.monotonic() - started) * 1000)
            with lock:
                if current['revision'] != revision or cancel.is_set():
                    return
                current.update(result=result, credentials=None, flow=None, error='',
                               browser_job={'state': 'done', 'message': '课表已自动导入，请核对课程列表。'})
        except ImportCancelled:
            progress('cancelled', '本次导入已取消。')
        except (BrowserImportError, ValueError) as error:
            progress('error', str(error))
        except Exception:
            progress('error', '本地导入未完成，请重新点击导入。')

    threading.Thread(target=run, daemon=True, name='local-timetable-import').start()
    return jsonify(ok=True), 202


@app.post("/api/auth/start")
def start():
    if not client.client_id:
        return jsonify(error="尚未配置本项目的学校应用身份，请使用书签提取课表。"), 409
    current = state()
    flow, url = client.authorize()
    current.update(flow=flow, error="")
    return jsonify(url=url)


def import_courses(current):
    with lock:
        current["revision"] += 1
        revision = current["revision"]
        credentials = current["credentials"]
    if not credentials:
        raise SchoolError("请先完成学校登录。")
    if credentials["expires_at"] <= time.time() + 30:
        credentials = client.refresh(credentials)
        with lock:
            if current["revision"] != revision:
                raise SchoolError("本次操作已结束。")
            current["credentials"] = credentials
    started = time.monotonic()
    timetable = client.read_dataset("timetable", credentials)
    calendar = client.read_dataset("calendar", credentials)
    result = normalize(timetable, calendar)
    result["source_mode"] = "school_oauth"
    result["request_elapsed_ms"] = round((time.monotonic() - started) * 1000)
    with lock:
        if current["revision"] != revision:
            raise SchoolError("本次操作已结束。")
        current.update(result=result, error="")
    return result


@app.get("/auth/callback")
def callback():
    current = state()
    flow = current.get("flow")
    current["flow"] = None
    if not flow or time.time() - flow["created"] > 600 or not secrets.compare_digest(
        request.args.get("state", ""), flow["state"]
    ):
        current["error"] = "这次登录已结束，请重新点击导入。"
        return redirect(BASE, code=303)
    if request.args.get("error") or not request.args.get("code"):
        current["error"] = "学校登录未完成，可以重新点击导入。"
        return redirect(BASE, code=303)
    try:
        current["credentials"] = client.exchange(request.args["code"], flow)
        import_courses(current)
    except (SchoolError, ValueError) as error:
        current["error"] = str(error)
    return redirect(BASE, code=303)


@app.post("/api/import")
def refresh_courses():
    try:
        return jsonify(result=import_courses(state()))
    except (SchoolError, ValueError) as error:
        return jsonify(error=str(error)), 502


@app.post("/api/file-import")
def file_import():
    try:
        started = time.monotonic()
        result = import_page_export(request.get_json(silent=True))
        result['request_elapsed_ms'] = round((time.monotonic() - started) * 1000)
        current = state()
        with lock:
            current['revision'] += 1
            current.update(credentials=None, flow=None, result=result, error='')
        return jsonify(result=result)
    except (ValueError, TypeError, OverflowError) as error:
        return jsonify(error=str(error)), 400


@app.post("/api/disconnect")
def disconnect():
    current = state()
    with lock:
        if current.get('browser_cancel'):
            current['browser_cancel'].set()
        current["revision"] += 1
        current.update(credentials=None, result=None, flow=None, error="", browser_job=None)
    return jsonify(ok=True)


@app.post("/api/evidence")
def evidence():
    result = state()["result"]
    if result is None:
        return jsonify(error="导入完成后再保存摘要。"), 400
    # Evidence contains counts only, never tokens, course names or personal IDs.
    page_mode = result.get('source_mode') in {'school_page_bookmarklet', 'school_page_browser'}
    record = {"executed_at": datetime.now(timezone(timedelta(hours=8))).isoformat(),
              "mode": result['source_mode'] if page_mode else "real_school_oauth",
              "course_count": result["course_count"], "session_count": result["session_count"],
              "conversion_issue_count": len(result["issues"]),
              "elapsed_ms" if result.get('source_mode') == 'school_page_browser' else
              "processing_elapsed_ms" if page_mode else "request_elapsed_ms": result["request_elapsed_ms"]}
    if page_mode:
        record['extraction_check'] = result['extraction_check']
        record['school_api_called_by_local_server'] = False
        record['elapsed_includes_user_login'] = result['source_mode'] == 'school_page_browser'
        if result.get('source_page_path'):
            record['school_page_path'] = result['source_page_path']
    else:
        record.update(oauth_identity_verified=True, timetable_read=True, calendar_read=True)
    if result.get('campus_audit'):
        record['campus_audit'] = result['campus_audit']
    path = HERE / "runs" / datetime.now().strftime("%Y%m%d-%H%M%S-%f") / "summary.json"
    path.parent.mkdir(parents=True, exist_ok=False)
    path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return jsonify(ok=True, record=record)


if __name__ == "__main__":
    print(f"Timetable import: {BASE}", flush=True)
    app.run(host="127.0.0.1", port=PORT, debug=False, use_reloader=False)
