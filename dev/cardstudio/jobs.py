"""생성 작업 기록: dev/history/<작업 id>/

한 작업 = 카드 한 장을 완성하기까지의 모든 시도. 원본, 프롬프트, 거절 사유를 파일로 남깁니다.
    job.json   a01-original.png  a01-prompt.txt  a01-reject.txt   a02-original.png …
"""
import secrets

from . import config, images, store
from .timeutil import now_iso, stamp

KINDS = ("card", "background", "character", "icon")  # 카드 그림, 게임 배경, 게임 인물, 버튼 카드(선택지, 상품, 상품 종류)


def job_dir(job_id):
    if not store.valid_id(job_id):
        raise ValueError("잘못된 작업 id")
    return config.HISTORY / job_id


def load(job_id):
    job = store.read_json(job_dir(job_id) / "job.json")
    if not job:
        raise FileNotFoundError("작업을 찾을 수 없어요")
    return job


def save(job):
    store.write_json(job_dir(job["id"]) / "job.json", job)


def create(inp, kind="card", asset=None):
    """asset: 일괄 생성으로 그린 그림이 연결될 곳 (assets.py의 key)"""
    if kind not in KINDS:
        raise ValueError("알 수 없는 작업 종류예요")
    job = {"id": f"{kind}-{stamp()}-{secrets.token_hex(2)}", "kind": kind, "createdAt": now_iso(), "input": inp, "attempts": [], "status": "open", "approved": None, **({"asset": asset} if asset else {})}
    save(job)
    return job


def reject_reasons(job):
    """지금까지 거절하며 적은 사유 전부 (다음 프롬프트 작성 요청에 들어감)"""
    return [a["rejectReason"] for a in job["attempts"] if a.get("rejectReason")]


def add_attempt(job, prompt, image_bytes, meta=None):
    """새 그림을 시도로 추가. meta: corePrompt, negative, seed, promptSource, genWarning, hires"""
    n = len(job["attempts"]) + 1
    folder = job_dir(job["id"])
    name = f"a{n:02d}-original.png"
    images.clean_copy(images.open_image(image_bytes)).save(folder / name, "PNG")
    (folder / f"a{n:02d}-prompt.txt").write_text(prompt, encoding="utf-8")
    attempt = {"n": n, "createdAt": now_iso(), "prompt": prompt, "corePrompt": prompt, "negative": "", "seed": None, "promptSource": None, "genWarning": None, "hires": None, "original": name, "rejectReason": None, "mask": None}
    attempt.update({k: v for k, v in (meta or {}).items() if k in attempt})
    job["attempts"].append(attempt)
    save(job)
    return attempt


def get_attempt(job, n):
    for a in job["attempts"]:
        if str(a["n"]) == str(n):
            return a
    raise ValueError("시도를 찾을 수 없어요")


def original_path(job, attempt):
    return job_dir(job["id"]) / attempt["original"]


def reject(job, n, reason):
    a = get_attempt(job, n)
    a["rejectReason"] = reason.strip()
    (job_dir(job["id"]) / f"a{a['n']:02d}-reject.txt").write_text(a["rejectReason"], encoding="utf-8")
    save(job)
    return a


def mark_approved(job, n, card_id):
    job["status"] = "approved"
    job["approved"] = {"attempt": int(n), "cardId": card_id, "at": now_iso()}
    save(job)


def kind_of(job):
    return job.get("kind", "card")


def open_by_asset():
    """에셋 key → 승인을 기다리는 가장 새 작업 {id, attempt, thumb}"""
    out = {}
    for d in sorted(p for p in config.HISTORY.iterdir() if p.is_dir()) if config.HISTORY.exists() else []:
        try:
            job = store.read_json(d / "job.json")
        except (store.JsonError, OSError):
            continue
        if job and job.get("asset") and job["attempts"]:
            last = job["attempts"][-1]
            row = {"id": job["id"], "attempt": last["n"], "thumb": last["original"], "at": job["createdAt"]}
            if job["asset"] not in out or out[job["asset"]]["at"] <= row["at"]:
                out[job["asset"]] = {**row, "open": job["status"] == "open"}
    return {k: v for k, v in out.items() if v["open"]}


def list_jobs(limit=30, kind="card"):
    if not config.HISTORY.exists():
        return []
    out = []
    for d in sorted((p for p in config.HISTORY.iterdir() if p.is_dir()), reverse=True):
        try:
            job = store.read_json(d / "job.json")
        except (store.JsonError, OSError):
            continue
        if not job or kind_of(job) != kind:
            continue
        last = job["attempts"][-1]["original"] if job["attempts"] else None
        out.append({"id": job["id"], "createdAt": job["createdAt"], "status": job["status"], "name": job["input"].get("name", ""), "attempts": len(job["attempts"]), "thumb": last})
        if len(out) >= limit:
            break
    return out
