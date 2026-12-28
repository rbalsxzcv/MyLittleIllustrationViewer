"""승인한 카드: dev/workspace/cards.json + cards/<id>/art.webp · thumb.webp · mask.webp

마스크(알파 = 인물)는 카드 그림과 같은 상자로 자르고 같은 크기로 줄여서 위치가 정확히 맞습니다.
믿을 수 없는 마스크(간단 모드, 인물이 거의 없음/거의 전부)는 저장하지 않고 카드 전체에 포일을 씁니다.
"""
import threading

from PIL import Image

from . import config, cutout, genai, images, jobs, prompts, store
from .timeutil import now_iso

_lock = threading.RLock()
COVER_MIN, COVER_MAX = 0.03, 0.92  # 인물이 차지하는 비율이 이 밖이면 배경 제거 실패로 봄


def rarities():
    return store.read_json(config.SITE / "rarities.json", [])


def _check_rarity(key):
    if key not in {r["key"] for r in rarities()}:
        raise ValueError("알 수 없는 레어도예요")
    return key


def read_all():
    data = store.read_json(config.WORKSPACE / "cards.json", [])
    return data if isinstance(data, list) else []


def write_all(cards):
    store.write_json(config.WORKSPACE / "cards.json", cards)


def get(cards, card_id):
    for c in cards:
        if c["id"] == card_id:
            return c
    raise FileNotFoundError("카드를 찾을 수 없어요")


def folder(card_id):
    if not store.CARD_ID_RE.match(str(card_id)):
        raise ValueError("잘못된 카드 id")
    return config.WORKSPACE / "cards" / card_id


# ── 마스크 ──
def _coverage(alpha):
    hist = alpha.histogram()
    return sum(i * n for i, n in enumerate(hist)) / 255 / (alpha.width * alpha.height)


def make_mask(original, person):
    """원본 → (카드 크기 L 마스크 또는 None, 방법, 안내 문구)"""
    if not person:
        return None, "none", "인물이 없는 카드라 카드 전체에 포일을 써요"
    if config.FORCE_MOCK:
        alpha, method, warning = genai.mock_mask(original.size), "mock", None
    else:
        full, method, warning = cutout.cutout_full(original)
        alpha = full.getchannel("A")
    if method == "simple":
        return None, method, f"RMBG를 쓸 수 없어 마스크를 만들지 않았어요 → 카드 전체 포일 ({warning or '간단 모드'})"
    alpha = images.to_card(alpha)
    cover = _coverage(alpha)
    if not COVER_MIN <= cover <= COVER_MAX:
        return None, method, f"인물을 제대로 찾지 못해 마스크를 쓰지 않아요 (인물 영역 {cover:.0%}) → 카드 전체 포일"
    return alpha, method, None


def attempt_mask(job, n, force=False):
    """시도의 마스크를 한 번만 만들어 기록 폴더에 저장 (승인 전 미리보기와 승인이 같은 마스크를 씀)"""
    a = jobs.get_attempt(job, n)
    if a.get("mask") and not force:
        return a["mask"]
    original = images.open_image(jobs.original_path(job, a))
    alpha, method, note = make_mask(original, prompts.has_person(job["input"]))
    name = None
    if alpha is not None:
        name = f"a{a['n']:02d}-mask.webp"
        images.alpha_webp(alpha, jobs.job_dir(job["id"]) / name)
    a["mask"] = {"file": name, "method": method, "note": note}
    jobs.save(job)
    return a["mask"]


# ── 승인 · 수정 · 삭제 ──
def approve(job, n, rarity, use_mask=True):
    if jobs.kind_of(job) != "card":
        raise ValueError("카드 그림이 아닌 작업이에요")
    a = jobs.get_attempt(job, n)
    _check_rarity(rarity)
    mask = attempt_mask(job, n)
    art = images.to_card(images.open_image(jobs.original_path(job, a)).convert("RGB"))
    with _lock:
        cards = read_all()
        old = next((c for c in cards if c["id"] == (job.get("approved") or {}).get("cardId")), None)
        cid = old["id"] if old else store.next_card_id([c["id"] for c in cards])
        dest = folder(cid)
        dest.mkdir(parents=True, exist_ok=True)
        images.save_webp(art, dest / "art.webp")
        h = round(config.THUMB_W * art.height / art.width)
        images.save_webp(art.resize((config.THUMB_W, h), Image.LANCZOS), dest / "thumb.webp", 82)
        if mask["file"]:
            (dest / "mask.webp").write_bytes((jobs.job_dir(job["id"]) / mask["file"]).read_bytes())
        else:
            store.move_to_trash(dest / "mask.webp")
        rel = f"cards/{cid}"
        card = {
            "id": cid,
            "name": old["name"] if old else job["input"]["name"],
            "conti": {k: v for k, v in job["input"].items() if k != "name"},
            "art": f"{rel}/art.webp",
            "thumb": f"{rel}/thumb.webp",
            "mask": f"{rel}/mask.webp" if mask["file"] else None,
            "useMask": bool(use_mask and mask["file"]),
            "maskNote": mask["note"],
            "rarity": rarity,
            "public": old["public"] if old else True,
            "createdAt": old["createdAt"] if old else now_iso(),
            "updatedAt": now_iso(),
            "jobId": job["id"],
        }
        write_all([card if c["id"] == cid else c for c in cards] if old else [*cards, card])
    jobs.mark_approved(job, n, cid)
    return card


def update(card_id, data):
    """이름 · 기본 레어도 · 마스크 사용 · 공개 여부"""
    with _lock:
        cards = read_all()
        c = get(cards, card_id)
        if "name" in data:
            name = str(data["name"] or "").strip()[:40]
            if not name:
                raise ValueError("카드 이름을 입력해 주세요")
            c["name"] = name
        if "rarity" in data:
            c["rarity"] = _check_rarity(data["rarity"])
        if "useMask" in data:
            if data["useMask"] and not c["mask"]:
                raise ValueError("이 카드에는 마스크가 없어요. 마스크 파일을 올려 주세요")
            c["useMask"] = bool(data["useMask"])
        if "public" in data:
            c["public"] = bool(data["public"])
        c["updatedAt"] = now_iso()
        write_all(cards)
        return c


def replace_mask(card_id, data):
    """직접 만든 마스크: 투명 그림이면 알파, 아니면 흑백(흰색 = 인물). 카드 그림과 비율이 같아야 함"""
    img = images.open_image(data)
    transparent = img.mode in ("RGBA", "LA") or "transparency" in img.info
    alpha = img.convert("RGBA").getchannel("A") if transparent else img.convert("L")
    if transparent and alpha.getextrema()[0] == 255:  # 알파 채널은 있지만 전부 불투명 → 흑백으로 읽음
        alpha = img.convert("L")
    if alpha.getextrema()[1] < 128:
        raise ValueError("마스크가 비어 있어요. 인물 부분을 흰색(또는 불투명)으로 칠해 주세요")
    with _lock:
        cards = read_all()
        c = get(cards, card_id)
        w, h = images.open_image(config.WORKSPACE / c["art"]).size
        if abs(alpha.width / alpha.height - w / h) > 0.01:
            raise ValueError(f"마스크 비율이 카드 그림과 달라요. {w}×{h}(63:88)로 맞춰 주세요 (올린 파일 {alpha.width}×{alpha.height})")
        path = folder(card_id) / "mask.webp"
        store.move_to_trash(path)
        images.alpha_webp(alpha.resize((w, h), Image.LANCZOS), path)
        c.update(mask=f"cards/{card_id}/mask.webp", useMask=True, maskNote="직접 올린 마스크", updatedAt=now_iso())
        write_all(cards)
        return c


def delete(card_id):
    with _lock:
        cards = read_all()
        get(cards, card_id)
        store.move_to_trash(folder(card_id))
        write_all([c for c in cards if c["id"] != card_id])
