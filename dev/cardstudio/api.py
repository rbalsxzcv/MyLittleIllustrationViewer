"""개발자 툴 웹 서버 (Flask). 반드시 127.0.0.1에서만 열립니다.

보안
- Host 헤더가 localhost/127.0.0.1이 아니면 거부 (DNS 리바인딩 방지)
- 데이터를 바꾸는 요청은 'X-Card-Studio: 1' 헤더가 있어야 함 → 다른 웹사이트가 몰래 파일을 바꾸거나 푸시하지 못하게
"""
import io
import threading
from contextlib import contextmanager

from flask import Flask, abort, jsonify, request, send_file, send_from_directory

from . import assets, cards, comfy, config, cutout, export, gamedata, genai, gitops, images, imaging, jobs, settings, store
from .genai import GenError

app = Flask(__name__, static_folder=None)
app.json.ensure_ascii = False
app.json.sort_keys = False
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024

ALLOWED_HOSTS = {"localhost", "127.0.0.1"}


@app.before_request
def guard():
    host = (request.host or "").rsplit(":", 1)[0]
    if host not in ALLOWED_HOSTS:
        abort(403)
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("X-Card-Studio") != "1":
        abort(403)


@app.after_request
def headers(resp):
    resp.headers["Cache-Control"] = "no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@app.errorhandler(GenError)
def on_gen_error(e):
    return jsonify(error=str(e), cancelled=isinstance(e, comfy.Cancelled)), 502


@app.errorhandler(ValueError)
def on_value_error(e):
    return jsonify(error=str(e)), 400


@app.errorhandler(FileNotFoundError)
def on_missing(e):
    return jsonify(error="파일을 찾을 수 없어요" if e.filename else str(e)), 404


@app.errorhandler(store.JsonError)
def on_json_error(e):
    return jsonify(error=str(e)), 409


def body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("요청 형식이 잘못됐어요 (JSON 객체 필요)")
    return data


def text(data, key, limit, label=None):
    value = data.get(key)
    value = value.strip()[:limit] if isinstance(value, str) else ""
    if label and not value:
        raise ValueError(f"{label} 칸을 채워 주세요")
    return value


def card_input(data, kind="card"):
    data = data if isinstance(data, dict) else {}
    if kind == "background":  # 배경에는 사람을 그리지 않음
        data = {**data, "person": ""}
    if kind == "character":
        text(data, "person", 1000, "인물")
        data = {"scene": "단조로운 배경, 혼자 서 있음", **{k: v for k, v in data.items() if v}}
    return {
        "name": text(data, "name", 40, "카드 이름"),
        "person": text(data, "person", 1000),
        "scene": text(data, "scene", 2000, "장면"),
        "composition": text(data, "composition", 500),
        "mood": text(data, "mood", 500),
        "extra": text(data, "extra", 1000),
    }


# ── 한 번에 하나씩 그리고, 중단할 수 있게 ──
_busy = threading.Lock()
_cancel = threading.Event()


@contextmanager
def generating():
    if not _busy.acquire(blocking=False):
        raise ValueError("이미 그리는 중이에요. 끝난 뒤에 다시 시도하거나 중단해 주세요")
    _cancel.clear()
    try:
        yield _cancel
    finally:
        _busy.release()


@app.post("/api/cancel")
def cancel():
    _cancel.set()
    return jsonify(ok=True)


# ── 화면과 파일 ──
@app.get("/")
def index():
    return send_from_directory(config.WEB, "dev.html")


@app.get("/web/<path:path>")
def web(path):
    return send_from_directory(config.WEB, path)


@app.get("/site/<path:path>")
def site(path):
    """게임, 감상 화면과 공용 카드 컴포넌트 (배포되는 파일 그대로)"""
    return send_from_directory(config.SITE, path)


@app.get("/site/")
def site_index():
    return send_from_directory(config.SITE, "index.html")


@app.get("/ws/cards/<card_id>/<name>")
def workspace_file(card_id, name):
    return send_from_directory(cards.folder(card_id), name)


@app.get("/history/<job_id>/<name>")
def history_file(job_id, name):
    return send_from_directory(jobs.job_dir(job_id), name)


@app.get("/api/jobs/<job_id>/card/<int:n>")
def job_card_image(job_id, n):
    """승인 전 미리보기: 승인할 때와 똑같이 63:88로 자른 그림 (마스크와 위치가 맞음)"""
    job = jobs.load(job_id)
    img = images.to_card(images.open_image(jobs.original_path(job, jobs.get_attempt(job, n))).convert("RGB"))
    buf = io.BytesIO()
    images.save_webp(img, buf)
    buf.seek(0)
    return send_file(buf, mimetype="image/webp")


# ── 상태와 설정 ──
@app.get("/api/status")
def status():
    s = settings.load()
    git = gitops.status()
    return jsonify(ai={**genai.status(), "aiPrompt": s["aiPrompt"]}, comfy={"url": s["comfy"]["url"], "model": comfy.model_label(s["comfy"])}, rmbg=cutout.status(), git={"available": git["available"], "branch": git.get("branch")})


@app.get("/api/settings")
def get_settings():
    return jsonify(settings.load())


@app.put("/api/settings")
def put_settings():
    return jsonify(settings.save(body()))


@app.post("/api/comfy/check")
def comfy_check():
    """연결 확인 + 모델 · 샘플러 목록 (저장하기 전 주소로도 시험)"""
    s = settings.load()
    url = request.get_json(silent=True) or {}
    if isinstance(url.get("url"), str) and url["url"].strip():
        s["comfy"]["url"] = url["url"]
        s = settings.clean(s)
    try:
        return jsonify({**comfy.check(s["comfy"]), "url": s["comfy"]["url"]})
    except GenError as e:
        return jsonify(ok=False, url=s["comfy"]["url"], error=str(e))


# ── 생성과 검토 ──
def job_kind(data):
    kind = data.get("kind") or "card"
    if kind not in jobs.KINDS:
        raise ValueError("알 수 없는 작업 종류예요")
    return kind


def gen_options(data):
    source = data.get("promptSource")
    return {"prompt": text(data, "prompt", 4000) or None, "negative": text(data, "negative", 2000), "source": source if source in ("ai", "mock", "template", "manual") else "manual"}


@app.post("/api/prompt/write")
def prompt_write():
    data = body()
    kind = job_kind(data)
    return jsonify(imaging.write_prompt(card_input(data.get("input"), kind), kind=kind))


@app.post("/api/jobs")
def job_create():
    data = body()
    kind = job_kind(data)
    return jsonify(start_job(card_input(data.get("input"), kind), kind, gen_options(data)))


def start_job(inp, kind, opts, asset=None):
    """새 작업을 만들고 첫 시도를 그림"""
    with generating() as stop:
        if opts["prompt"] is None:  # 작업을 만들기 전에 프롬프트부터 → 실패해도 빈 작업이 남지 않음
            w = imaging.write_prompt(inp, kind=kind)
            opts = {"prompt": w["prompt"], "negative": w["negative"], "source": w["source"]}
        job = jobs.create(inp, kind, asset)
        try:
            return imaging.generate_attempt(job, **opts, cancel=stop)
        except Exception:
            store.move_to_trash(jobs.job_dir(job["id"]))
            raise


@app.get("/api/jobs")
def job_list():
    return jsonify(jobs.list_jobs(kind=job_kind(request.args)))


@app.get("/api/jobs/<job_id>")
def job_get(job_id):
    return jsonify(jobs.load(job_id))


@app.post("/api/jobs/<job_id>/reject")
def job_reject(job_id):
    """거절: 사유를 기록하고, 지금까지의 사유를 모두 반영해 프롬프트를 다시 써서 생성"""
    data = body()
    reason = text(data, "reason", 1000, "거절 사유")
    with generating() as stop:
        job = jobs.load(job_id)
        jobs.reject(job, data.get("attempt"), reason)
        return jsonify(imaging.generate_attempt(job, rewrite=True, cancel=stop))


@app.post("/api/jobs/<job_id>/regenerate")
def job_regenerate(job_id):
    """prompt를 주면 그 프롬프트로, 없으면 고른 시도(attempt)의 프롬프트로 새 seed"""
    data = body()
    opts = gen_options(data)
    with generating() as stop:
        job = jobs.load(job_id)
        if opts["prompt"] is None and data.get("attempt"):
            a = jobs.get_attempt(job, data["attempt"])
            opts = {"prompt": a["corePrompt"], "negative": a["negative"], "source": a["promptSource"] or "manual"}
        return jsonify(imaging.generate_attempt(job, **opts, cancel=stop))


@app.post("/api/jobs/<job_id>/hires")
def job_hires(job_id):
    n = body().get("attempt")
    with generating() as stop:
        return jsonify(imaging.hires_attempt(jobs.load(job_id), n, cancel=stop))


@app.post("/api/jobs/<job_id>/mask")
def job_mask(job_id):
    data = body()
    with generating():
        job = jobs.load(job_id)
        cards.attempt_mask(job, data.get("attempt"), force=data.get("force") is True)
        return jsonify(job)


@app.post("/api/jobs/<job_id>/approve")
def job_approve(job_id):
    data = body()
    with generating():
        job = jobs.load(job_id)
        if jobs.kind_of(job) != "card":
            to, mood = assets.target(job)
            return jsonify(gamedata.approve_scene(job, data.get("attempt"), data.get("target") or to, data.get("mood") or mood))
        card = cards.approve(job, data.get("attempt"), data.get("rarity"), data.get("useMask") is not False)
        assets.link_card(job, card)
        return jsonify(card)


# ── 일괄 생성 ──
@app.get("/api/assets")
def asset_list():
    return jsonify(assets.overview())


@app.post("/api/assets/draw")
def asset_draw():
    """에셋 하나를 저장된 콘티로 그림. 여러 개는 화면이 하나씩 차례로 부름 (그래야 중간에 멈추고 이어서 할 수 있음)"""
    data = body()
    a = assets.find(data.get("key"))
    person = data.get("person") if isinstance(data.get("person"), bool) else None
    return jsonify(start_job(card_input(assets.job_input(a, person), a["kind"]), a["kind"], gen_options({}), a["key"]))


# ── 카드 관리 ──
@app.get("/api/cards")
def card_list():
    return jsonify(cards.read_all())


@app.put("/api/cards/<card_id>")
def card_update(card_id):
    return jsonify(cards.update(card_id, body()))


@app.put("/api/cards/<card_id>/mask")
def card_mask(card_id):
    """본문 = 마스크 그림 파일 바이트"""
    return jsonify(cards.replace_mask(card_id, request.get_data()))


@app.delete("/api/cards/<card_id>")
def card_delete(card_id):
    cards.delete(card_id)
    return jsonify(ok=True)


# ── 게임 데이터 ──
@app.get("/ws/scenes/<name>")
def scene_image(name):
    gamedata.scene_file(name)
    return send_from_directory(gamedata.scenes_dir(), name)


@app.get("/api/game")
def game_overview():
    return jsonify(gamedata.overview())


@app.put("/api/game/settings")
def game_settings():
    return jsonify(gamedata.write_settings(body()))


@app.post("/api/game/settings/check")
def game_settings_check():
    """저장하기 전: 잘못된 칸과, 만기를 줄여서 못 나오게 되는 이벤트"""
    data = body()
    bad = gamedata.settings_problems(data)
    return jsonify(problems=bad, late=[] if "deadline" in bad else gamedata.late_events(data["deadline"]))


@app.put("/api/game/cards/<card_id>")
def game_card(card_id):
    return jsonify(gamedata.update_card(card_id, body()))


@app.post("/api/game/events")
def event_create():
    return jsonify(gamedata.create_event(body().get("copyOf")))


@app.post("/api/game/events/check")
def event_check():
    return jsonify(problems=gamedata.check_event(body()))


@app.put("/api/game/events/<event_id>")
def event_update(event_id):
    return jsonify(gamedata.update_event(event_id, body()))


@app.delete("/api/game/events/<event_id>")
def event_delete(event_id):
    gamedata.delete_event(event_id)
    return jsonify(ok=True)


@app.put("/api/game/scenes")
def scene_update():
    data = body()
    return jsonify(gamedata.update_scene(data.get("kind"), data.get("id"), data.get("name"), data.get("conti")))


# ── 내보내기와 배포 ──
@app.get("/api/export")
def export_plan():
    return jsonify(export.plan())


@app.post("/api/export")
def export_run():
    return jsonify(export.run())


@app.get("/api/git")
def git_status():
    return jsonify(gitops.status())


@app.post("/api/git/commit")
def git_commit():
    data = body()
    problems = export.check_site.check(config.SITE)
    if problems:
        raise ValueError("배포물 검사에 걸려서 커밋하지 않았어요: " + " / ".join(problems[:5]))
    return jsonify(log=gitops.commit_site(data.get("message")), git=gitops.status())


@app.post("/api/git/push")
def git_push():
    data = body()
    return jsonify(log=gitops.push(data.get("confirm"), data.get("head")), git=gitops.status())
