"""내보내기: 공개로 표시한 카드만 site/로 복사. 콘티와 프롬프트는 넣지 않습니다.

공개 항목은 아래 public_entry에 적은 것만 (작업 공간 항목을 통째로 복사하지 않음).
"""
import hashlib
import shutil
import sys

from . import cards, config, gamedata, outline, store

sys.path.insert(0, str(config.DEV / "tools"))
import check_site  # noqa: E402
import stamp  # noqa: E402

FILES = ("art", "thumb", "mask")


def _digest(data):
    return hashlib.sha256(data).hexdigest()[:10]


def public_entry(c):
    out = {"id": c["id"], "name": c["name"], "rarity": c["rarity"], "createdAt": c["createdAt"]}
    for key in FILES:
        if c.get(key) and (key != "mask" or c.get("useMask")):
            data = (config.WORKSPACE / c[key]).read_bytes()
            out[key] = f"cards/{c['id']}/{key}.webp?v={_digest(data)}"
    return out


def _public():
    return (store.read_json(config.SITE / "data" / "cards.json", {}) or {}).get("cards", [])


def plan():
    """지금 내보내면 무엇이 바뀌는지"""
    new = {c["id"]: public_entry(c) for c in cards.read_all() if c.get("public")}
    old = {c["id"]: c for c in _public()}
    pick = lambda ids, src: [{"id": i, "name": src[i]["name"]} for i in ids]  # noqa: E731
    return {
        "added": pick([i for i in new if i not in old], new),
        "changed": pick([i for i in new if i in old and new[i] != old[i]], new),
        "removed": pick([i for i in old if i not in new], old),
        "same": sum(1 for i in new if old.get(i) == new[i]),
        "hidden": sum(1 for c in cards.read_all() if not c.get("public")),
        "game": gamedata.plan(),
    }


def _write_outlines(entries):
    """게임의 윤곽 자르기 길. 카드가 아닌 항목(임시 그림)은 그대로 둠"""
    path = config.SITE / "data" / "game" / "outlines.json"
    old = store.read_json(path, {}) or {}
    out = {k: v for k, v in old.items() if not store.CARD_ID_RE.match(k)}
    for e in entries:
        if "mask" in e and (found := outline.trace_file(cards.folder(e["id"]) / "mask.webp")):
            out[e["id"]] = found
    path.parent.mkdir(parents=True, exist_ok=True)
    store.write_json(path, out)


def run():
    before = plan()
    gamedata.run()  # 문제가 있으면 아무것도 바꾸기 전에 멈춤
    entries = [public_entry(c) for c in cards.read_all() if c.get("public")]
    root = config.SITE / "cards"
    keep = {c["id"] for c in entries}
    for e in entries:
        dest = root / e["id"]
        dest.mkdir(parents=True, exist_ok=True)
        for key in FILES:
            target = dest / f"{key}.webp"
            if key in e:
                shutil.copyfile(cards.folder(e["id"]) / f"{key}.webp", target)
            else:
                target.unlink(missing_ok=True)
    if root.exists():
        for d in root.iterdir():
            if d.is_dir() and store.CARD_ID_RE.match(d.name) and d.name not in keep:
                shutil.rmtree(d)  # 작업 공간에 원본이 있거나 휴지통에 있음 (site는 복사본)
    store.write_json(config.SITE / "data" / "cards.json", {"cards": entries})
    _write_outlines(entries)
    stamp.stamp(config.SITE)
    return {**before, "problems": check_site.check(config.SITE)}
