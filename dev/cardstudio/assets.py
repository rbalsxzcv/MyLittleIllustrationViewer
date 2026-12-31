"""일괄 생성: 그림이 없는 게임 카드, 배경, 인물 표정, 버튼 카드를 모아서 콘티로 그리고, 승인하면 바로 연결.

에셋 key: card:g001 | background:street | character:rival:smile | icon:choice_accept
파일명(g001.webp, street.webp, rival-smile.webp)은 그림이 생기기 전까지 게임 화면에 글자로 보이는 이름과 같습니다.
"""
import re

from . import cards, gamedata, jobs

MOOD_TEXT = {"normal": "차분한 표정", "smile": "환하게 웃는 표정", "angry": "화난 표정"}
MOOD_NAME = {"normal": "보통", "smile": "웃음", "angry": "화남"}
# 기술 · 공용 카드의 콘티에 사람이 나오는지 (화면에서 바꿀 수 있음)
_PEOPLE = re.compile(r"사람|인물|아이들|소녀|소년|지기|그림자|무릎|손(?!전등|잡이|수건|수레)")


def _used_moods():
    """이벤트에 실제로 나오는 (인물, 표정). 안 쓰는 표정까지 그리지 않게"""
    return {(n.get("speaker"), n.get("expression") or "normal") for e in gamedata.read_events() for n in (e.get("nodes") or {}).values() if n.get("type") == "line"}


def missing():
    """그림이 필요한 에셋 전부 (비공개라도 카드 관리에 있는 그림은 있는 것으로 봄)"""
    known = {c["id"] for c in cards.read_all()} | {c["id"] for c in gamedata._site_gallery()}
    out = []
    for c in gamedata.read_cards()["cards"]:
        if c.get("art") not in known:
            conti = c.get("conti") or ""
            out.append({"key": f"card:{c['id']}", "kind": "card", "id": c["id"], "mood": None, "file": f"{c['id']}.webp", "name": c["name"], "conti": conti, "person": c["kind"] == "character" or bool(_PEOPLE.search(conti))})
    scenes = gamedata.read_scenes()
    for kind in ("background", "icon"):
        for b in scenes[gamedata.GROUPS[kind]]:
            if not (b.get("image") and gamedata._scene_link(b["image"])):
                out.append({"key": f"{kind}:{b['id']}", "kind": kind, "id": b["id"], "mood": None, "file": f"{b['id']}.webp", "name": b["name"], "conti": b.get("conti") or "", "person": False})
    used = _used_moods()
    for c in scenes["characters"]:
        if c["id"] == "narrator":
            continue
        for mood in gamedata.MOODS:
            have = (c.get("images") or {}).get(mood)
            if (mood == "normal" or (c["id"], mood) in used) and not (have and gamedata._scene_link(have)):
                out.append({"key": f"character:{c['id']}:{mood}", "kind": "character", "id": c["id"], "mood": mood, "file": f"{c['id']}-{mood}.webp", "name": f"{c['name']} ({MOOD_NAME[mood]})", "conti": c.get("conti") or "", "person": True})
    return out


def overview():
    """에셋마다 아직 승인하지 않은 가장 새 작업을 붙임"""
    drawn = jobs.open_by_asset()
    return [{**a, "job": drawn.get(a["key"])} for a in missing()]


def find(key):
    for a in missing():
        if a["key"] == key:
            return a
    raise ValueError("이미 그림이 있거나 없는 에셋이에요. 목록을 새로고침해 주세요")


def job_input(a, person=None):
    """에셋 → 작업의 콘티 칸. person: 카드에 사람이 나오는지 직접 정할 때"""
    conti = a["conti"].strip()
    if not conti:
        raise ValueError(f"{a['file']}: 콘티가 비어 있어요")
    if a["kind"] in ("background", "icon"):
        return {"name": a["name"], "scene": conti}
    if a["kind"] == "character":
        return {"name": a["name"], "person": f"{conti}, {MOOD_TEXT[a['mood']]}"}
    return {"name": a["name"], "person": conti if (a["person"] if person is None else person) else "", "scene": conti}


def link_card(job, card):
    """일괄 생성으로 그린 카드 그림을 승인하면 게임 카드에 연결"""
    kind, _, rest = (job.get("asset") or "").partition(":")
    if kind == "card" and any(c["id"] == rest for c in gamedata.read_cards()["cards"]):
        gamedata.update_card(rest, {"art": card["id"]})


def target(job):
    """배경 · 인물 · 버튼 카드 작업이 연결될 곳 → (id, 표정)"""
    _, _, rest = (job.get("asset") or "").partition(":")
    scene_id, _, mood = rest.partition(":")
    return scene_id or None, mood or "normal"
