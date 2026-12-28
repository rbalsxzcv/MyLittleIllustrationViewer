"""게임 데이터 원본: dev/game/ (설정, 카드, 이벤트, 배경과 인물). 내보내기로만 site/data/game/에 들어갑니다.

    settings.json   cards.json(콘티 포함)   scenes.json   events/ev_0001.json …   ids.json(다음 번호)
원본은 git으로 관리하지만 배포 탭의 커밋은 site/만 하므로 따로 커밋해야 합니다.
"""
import hashlib
import json
import re
import shutil
import threading

from PIL import Image

from . import cards, config, cutout, genai, images, jobs, store

_lock = threading.RLock()
EVENT_ID = re.compile(r"^ev_(\d{4,})$")
SCENE_ID = re.compile(r"^[a-z][a-z0-9_]{1,31}$")

# ── 게임 설정 ──
DEFAULTS = {"principal": 5000000, "startMoney": 400000, "deadline": 90, "cycle": 30, "rate": 15, "penalty": 1.5}
LIMITS = {  # 이름, 최소, 최대(None = 없음), 정수인지
    "principal": ("초기 원금", 1, None, True), "startMoney": ("시작 자금", 0, None, True), "deadline": ("만기일", 7, 365, True),
    "cycle": ("이자 청구 주기", 1, None, True), "rate": ("주기당 이자율", 0, 100, False), "penalty": ("미납 이자 배율", 1, 5, False),
}


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) < 1e15


def settings_problems(s):
    out = {}
    for key, (name, lo, hi, whole) in LIMITS.items():
        v = s.get(key)
        if not _is_num(v):
            out[key] = f"{name}: 숫자를 적어 주세요"
        elif whole and v != int(v):
            out[key] = f"{name}: 소수점 없이 적어 주세요"
        elif v < lo or (hi is not None and v > hi):
            out[key] = f"{name}: {lo:,}{f'에서 {hi:,} 사이' if hi is not None else ' 이상'}여야 해요"
    if "cycle" not in out and "deadline" not in out and s["cycle"] > s["deadline"]:
        out["cycle"] = "이자 청구 주기: 만기일보다 길 수 없어요"
    return out


def read_settings():
    saved = store.read_json(config.GAME / "settings.json", {}) or {}
    return {k: saved.get(k, v) for k, v in DEFAULTS.items()}


def write_settings(data):
    s = {k: (int(data[k]) if LIMITS[k][3] and _is_num(data.get(k)) and data[k] == int(data[k]) else data.get(k)) for k in DEFAULTS}
    if bad := settings_problems(s):
        raise ValueError(" / ".join(bad.values()))
    store.write_json(config.GAME / "settings.json", s)
    return s


# ── 읽기 ──
def _site(name, default):
    return store.read_json(config.SITE / "data" / "game" / f"{name}.json", default) or default


def read_cards():
    return store.read_json(config.GAME / "cards.json", {}) or {"classes": [], "cards": []}


def read_scenes():
    return store.read_json(config.GAME / "scenes.json", {}) or {"backgrounds": [], "characters": []}


def read_events():
    out = []
    for p in sorted((config.GAME / "events").glob("ev_*.json")):
        if EVENT_ID.match(p.stem):
            out.append({**store.read_json(p, {}), "id": p.stem})
    return out


def art_list():
    """게임 카드에 연결할 수 있는 그림: 공개한 카드 + 임시 그림"""
    mine = [{"id": c["id"], "name": c["name"], "thumb": f"/ws/{c['thumb']}", "mask": f"/ws/{c['mask']}" if c.get("useMask") else None} for c in cards.read_all() if c.get("public")]
    return mine + [{"id": c["id"], "name": c["name"], "thumb": f"/site/{c['art']}", "mask": f"/site/{c['mask']}" if c.get("mask") else None} for c in _site("placeholders", {"cards": []})["cards"]]


def overview():
    balance, finishes = _site("balance", {}), _site("finishes", {})
    return {
        "settings": read_settings(), "defaults": DEFAULTS, **read_cards(), "scenes": read_scenes(), "events": read_events(), "arts": art_list(),
        "tools": [{"key": t["key"], "name": t["name"]} for t in balance.get("tools", [])],
        "tournaments": [{"key": t["key"], "name": t["name"]} for t in balance.get("tournaments", [])],
        "axes": finishes.get("axes", []), "genuine": finishes.get("genuine", []), "outlines": list(_site("outlines", {})),
    }


# ── 카드 ──
OPS = ("hit", "prick", "hitBack", "guard", "heat", "cool", "scorch", "tangle", "mend", "recoil", "draw", "energy", "swap", "pull", "toss")  # battle/engine.js의 OPS와 같아야 함
OP_PLAIN = ("cool", "swap", "pull")  # 숫자가 없는 효과
MEASURES = ("heat", "guard", "guard2", "foeTangle", "hurt", "hand")
TIERS = ("C", "B", "A", "S")


def _int(v, lo, hi, what):
    if not _is_num(v) or v != int(v) or not lo <= v <= hi:
        raise ValueError(f"{what}: {lo:,}에서 {hi:,} 사이의 정수여야 해요")
    return int(v)


def _effects(items):
    if not isinstance(items, list) or not 1 <= len(items) <= 5:
        raise ValueError("효과는 1개에서 5개까지예요")
    out = []
    for i, e in enumerate(items, 1):
        if not isinstance(e, dict) or e.get("op") not in OPS:
            raise ValueError(f"효과 {i}: 종류를 골라 주세요")
        x = {"op": e["op"]}
        if e["op"] not in OP_PLAIN:
            x["n"] = _int(e.get("n"), 0 if e.get("per") else 1, 30, f"효과 {i} 크기")
        if e.get("times") and e["op"] == "hit" and e["times"] != 1:
            x["times"] = _int(e["times"], 1, 6, f"효과 {i} 횟수")
        for k, name in (("per", "늘어나는 양"), ("if", "조건")):
            if v := e.get(k):
                if not isinstance(v, dict) or v.get("of") not in MEASURES:
                    raise ValueError(f"효과 {i} {name}: 기준을 골라 주세요")
                part = "n" if k == "per" else "min"
                x[k] = {"of": v["of"], part: _int(v.get(part), 1, 20, f"효과 {i} {name}")}
        out.append(x)
    return out


def clean_card(data, old, classes):
    """화면에서 온 값 중 고칠 수 있는 칸만. 종류(캐릭터/기술/공용)와 id는 바꾸지 않음"""
    kind = old["kind"]
    name = str(data.get("name") or "").strip()[:30]
    if not name:
        raise ValueError("카드 이름을 적어 주세요")
    out = {"id": old["id"], "name": name, "kind": kind}
    if kind != "common":
        if data.get("cls") not in {c["key"] for c in classes}:
            raise ValueError("직업을 골라 주세요")
        out["cls"] = data["cls"]
    else:
        out["cls"] = old.get("cls")
    if data.get("tier") not in TIERS:
        raise ValueError("등급을 골라 주세요")
    out["tier"] = data["tier"]
    if kind == "character":
        out["hp"] = _int(data.get("hp"), 1, 99, "체력")
    else:
        out["cost"] = _int(data.get("cost"), 0, 6, "기력")
    out["base"] = _int(data.get("base"), 100, 10_000_000, "기본 가격")
    art = data.get("art") or None
    if art is not None and art not in {a["id"] for a in art_list()}:
        raise ValueError("연결한 그림을 찾을 수 없어요 (공개한 카드만 연결할 수 있어요)")
    out["art"] = art
    if kind == "character":
        ability = data.get("ability") if isinstance(data.get("ability"), dict) else {}
        if ability.get("when") not in ("turnStart", "swapIn"):
            raise ValueError("능력이 나오는 때를 골라 주세요")
        out["ability"] = {"when": ability["when"], "effects": _effects(ability.get("effects"))}
    else:
        out["effects"] = _effects(data.get("effects"))
    out["conti"] = str(data.get("conti") or "").strip()[:500]
    return {k: v for k, v in out.items() if k in old or v is not None}


def update_card(card_id, data):
    with _lock:
        src = read_cards()
        old = next((c for c in src["cards"] if c["id"] == card_id), None)
        if not old:
            raise FileNotFoundError("게임 카드를 찾을 수 없어요")
        new = clean_card({**old, **data}, old, src["classes"])
        src["cards"] = [new if c["id"] == card_id else c for c in src["cards"]]
        store.write_json(config.GAME / "cards.json", src)
        return new


# ── 이벤트 ──
PHASES = ("morning", "day", "evening", "night", "settle")
TRIGGERS = ("day", "foil_success", "foil_fail", "foil_count", "card_gained", "card_sold", "tournament", "interest_paid", "interest_missed", "money", "suspicion", "reputation", "flag", "choice")
STATS = ("money", "debt", "suspicion", "reputation", "day", "days_left", "foils", "foil_success", "foil_fail", "wins", "interest_missed")
COMPARE = ("<", "<=", ">", ">=", "==", "!=")
EFFECTS = ("money", "debt", "suspicion", "reputation", "card", "lose_card", "tool", "flag", "job", "schedule", "ending")  # rules/events.js의 EFFECTS와 같아야 함
MOODS = ("normal", "smile", "angry")
POSITIONS = ("left", "center", "right")
FLAG = re.compile(r"^[a-z][a-z0-9_]{0,31}$")
EVENT_KEYS = ("title", "status", "note", "trigger", "conditions", "schedule", "priority", "repeat", "background", "start", "nodes")


def blank_event():
    return {
        "title": "새 이벤트", "status": "draft", "note": "", "trigger": {"type": "day"}, "conditions": {"all": []}, "schedule": {"when": "fixed_day", "day": 1, "phase": "morning"},
        "priority": 50, "repeat": "once", "background": "shop_day", "start": "n1",
        "nodes": {"n1": {"type": "line", "speaker": "regular", "expression": "normal", "text": "", "next": "end"}, "end": {"type": "end"}},
    }


def _condition_problems(c, ids, where):
    if c in (None, {}):
        return []
    if not isinstance(c, dict):
        return [f"{where}: 조건을 읽을 수 없어요"]
    for group in ("all", "any"):
        if group in c:
            items = c[group] if isinstance(c[group], list) else []
            return [p for x in items for p in _condition_problems(x, ids, where)]
    if "flag" in c:
        return [] if FLAG.match(str(c["flag"])) else [f"{where}: 표시 이름은 영어 소문자, 숫자, 밑줄로 적어 주세요"]
    if "seen" in c:
        return [] if c["seen"] in ids else [f"{where}: 없는 이벤트를 가리켜요"]
    if c.get("stat") not in STATS or c.get("op") not in COMPARE or not _is_num(c.get("value")):
        return [f"{where}: 조건의 빈칸을 채워 주세요"]
    return []


def _finish_problems(f, axes, where):
    f = f if isinstance(f, dict) else {}
    known = {a["key"]: {a["default"], *(x["key"] for x in a["levels"])} for a in axes}
    return [f"{where}: 없는 마감이에요" for k, v in f.items() if k not in known or v not in known[k]][:1]


def _effect_problems(x, ctx, where):
    t = x.get("type") if isinstance(x, dict) else None
    if t not in EFFECTS:
        return [f"{where}: 효과 종류를 골라 주세요"]
    out = []
    if t in ("money", "debt", "suspicion", "reputation") and not _is_num(x.get("value")):
        out.append(f"{where}: 숫자를 적어 주세요")
    if t in ("card", "lose_card", "job") and x.get("card") not in ctx["cards"]:
        out.append(f"{where}: 없는 카드예요")
    if t in ("card", "job"):
        out += _finish_problems(x.get("finish"), ctx["axes"], where)
    if t == "job":
        f = x.get("finish") or {}
        if all(f.get(a["key"], a["default"]) == a["default"] for a in ctx["axes"]):
            out.append(f"{where}: 의뢰할 마감을 하나 이상 고르세요")
        if not _is_num(x.get("days")) or x["days"] < 1:
            out.append(f"{where}: 기한은 1일 이상이어야 해요")
    if t == "tool" and x.get("key") not in ctx["tools"]:
        out.append(f"{where}: 없는 도구예요")
    if t == "flag" and not FLAG.match(str(x.get("key", ""))):
        out.append(f"{where}: 표시 이름은 영어 소문자, 숫자, 밑줄로 적어 주세요")
    if t == "schedule" and x.get("event") not in ctx["ids"]:
        out.append(f"{where}: 없는 이벤트를 예약해요")
    if t == "ending" and not (str(x.get("title") or "").strip() and str(x.get("text") or "").strip()):
        out.append(f"{where}: 결말의 제목과 글을 적어 주세요")
    return out


def check_event(e, ctx=None):
    """공개를 막는 문제 목록: [{node, text}] (node가 None이면 이벤트 전체 문제)"""
    ctx = ctx or event_context()
    out = []
    add = lambda text, node=None: out.append({"node": node, "text": text})  # noqa: E731
    if not str(e.get("title") or "").strip():
        add("제목을 적어 주세요")
    trig, sch = e.get("trigger") or {}, e.get("schedule") or {}
    deadline = ctx["settings"]["deadline"]
    if trig.get("type") not in TRIGGERS:
        add("일어나는 계기를 골라 주세요")
    if sch.get("phase") not in PHASES:
        add("시간대를 골라 주세요")
    when = sch.get("when")
    if when == "fixed_day":
        if not _is_num(sch.get("day")) or not 1 <= sch["day"] <= deadline:
            add(f"일정: {sch.get('day')}일째는 없어요 (만기 {deadline}일)")
    elif when == "before_deadline":
        if not _is_num(sch.get("days")) or not 0 <= sch["days"] < deadline:
            add(f"일정: 만기 {sch.get('days')}일 전은 없어요 (만기 {deadline}일)")
    elif when == "days_later":
        if not _is_num(sch.get("days")) or not 1 <= sch["days"] < deadline:
            add("일정: 며칠 뒤인지 1 이상으로 적어 주세요")
    elif when not in ("same_day", "next_day"):
        add("일정을 골라 주세요")
    if trig.get("type") == "flag" and not FLAG.match(str(trig.get("key", ""))):
        add("계기: 표시 이름을 적어 주세요")
    if trig.get("type") == "choice" and trig.get("event") not in ctx["ids"]:
        add("계기: 없는 이벤트를 가리켜요")
    if trig.get("type") in ("money", "suspicion", "reputation") and not _is_num(trig.get("value")):
        add("계기: 기준 값을 적어 주세요")
    if trig.get("card") and trig["card"] not in ctx["cards"]:
        add("계기: 없는 카드예요")
    for p in _condition_problems(e.get("conditions"), ctx["ids"], "조건"):
        add(p)

    nodes = e.get("nodes") if isinstance(e.get("nodes"), dict) else {}
    if e.get("background") not in ctx["backgrounds"]:
        add("없는 배경이에요")
    if e.get("start") not in nodes:
        add("시작하는 대사가 없어요")
        return out
    links = {}
    for key, n in nodes.items():
        kind = n.get("type")
        to = []
        if kind == "line":
            to = [n.get("next")]
            if not str(n.get("text") or "").strip():
                add("대사가 비어 있어요", key)
            if n.get("speaker") not in ctx["characters"]:
                add("없는 인물이에요", key)
        elif kind == "choice":
            options = n.get("options") if isinstance(n.get("options"), list) else []
            if not options:
                add("선택지가 없어요", key)
            elif all(o.get("if") and not _always(o["if"]) for o in options):
                add("선택지마다 조건이 있어서 하나도 안 보일 수 있어요. 하나는 조건 없이 두세요", key)
            for i, o in enumerate(options, 1):
                to.append(o.get("next"))
                if not str(o.get("text") or "").strip():
                    add(f"선택지 {i}의 글이 비어 있어요", key)
                for p in _condition_problems(o.get("if"), ctx["ids"], f"선택지 {i} 조건"):
                    add(p, key)
                for j, x in enumerate(o.get("effects") or [], 1):
                    for p in _effect_problems(x, ctx, f"선택지 {i}의 결과 {j}"):
                        add(p, key)
        elif kind != "end":
            add("알 수 없는 칸이에요", key)
        if n.get("background") and n["background"] not in ctx["backgrounds"]:
            add("없는 배경이에요", key)
        if any(t not in nodes for t in to):
            add("다음 칸이 끊겼어요", key)
        links[key] = [t for t in to if t in nodes]
    # 시작에서 갈 수 있는 칸, 거기서 끝에 닿을 수 있는지
    seen, todo = set(), [e["start"]]
    while todo:
        k = todo.pop()
        if k not in seen:
            seen.add(k)
            todo += links[k]
    ends = {k for k, n in nodes.items() if n.get("type") == "end"}
    good, grew = set(ends), True
    while grew:
        more = {k for k in nodes if k not in good and any(t in good for t in links[k])}
        grew = bool(more)
        good |= more
    for k, n in nodes.items():
        if k not in seen and n.get("type") != "end":
            add("어디에서도 이어지지 않는 칸이에요", k)
        elif k in seen and k not in good and links[k]:
            add("끝나지 않고 계속 돌아요", k)
    return out


def _always(c):
    """비어 있는 조건 묶음은 조건이 없는 것과 같음"""
    return isinstance(c, dict) and any(g in c and not c[g] for g in ("all", "any"))


def event_context():
    scenes, balance, finishes = read_scenes(), _site("balance", {}), _site("finishes", {})
    return {
        "settings": read_settings(), "ids": {e["id"] for e in read_events()}, "cards": {c["id"] for c in read_cards()["cards"]},
        "backgrounds": {b["id"] for b in scenes["backgrounds"]}, "characters": {c["id"] for c in scenes["characters"]},
        "tools": {t["key"] for t in balance.get("tools", [])}, "axes": finishes.get("axes", []),
    }


def event_path(event_id):
    if not EVENT_ID.match(str(event_id)):
        raise ValueError("잘못된 이벤트 id")
    return config.GAME / "events" / f"{event_id}.json"


def _next_event_id():
    """번호는 늘기만 함: 지운 이벤트의 번호를 다시 쓰면 저장 파일이 본 이벤트로 착각함"""
    path = config.GAME / "ids.json"
    saved = (store.read_json(path, {}) or {}).get("event", 1)
    public = [e.get("id") for e in _site("events", {"events": []})["events"]]
    used = [int(m.group(1)) for m in (EVENT_ID.match(str(i)) for i in [*public, *(e["id"] for e in read_events())]) if m]
    n = max([saved, *(u + 1 for u in used)])
    store.write_json(path, {"event": n + 1})
    return f"ev_{n:04d}"


def create_event(copy_of=None):
    with _lock:
        src = blank_event()
        if copy_of:
            src = store.read_json(event_path(copy_of))
            if not src:
                raise FileNotFoundError("이벤트를 찾을 수 없어요")
            src = {**src, "title": f"{src.get('title', '')} 복사본"[:60], "status": "draft"}
        eid = _next_event_id()
        e = {"id": eid, **{k: src[k] for k in EVENT_KEYS if k in src}}
        store.write_json(event_path(eid), e)
        return e


def update_event(event_id, data):
    with _lock:
        path = event_path(event_id)
        old = store.read_json(path)
        if not old:
            raise FileNotFoundError("이벤트를 찾을 수 없어요")
        e = {"id": event_id, **{k: data.get(k, old.get(k)) for k in EVENT_KEYS}}
        if not isinstance(e["nodes"], dict) or not all(isinstance(n, dict) for n in e["nodes"].values()):
            raise ValueError("이벤트 내용을 읽을 수 없어요")
        e["title"], e["note"] = str(e["title"] or "").strip()[:60], str(e["note"] or "")[:2000]
        problems = check_event(e)
        if e["status"] == "public" and problems:
            raise ValueError("문제를 고친 뒤에 공개할 수 있어요: " + " / ".join(p["text"] for p in problems[:4]))
        e["status"] = "public" if e["status"] == "public" else "draft"
        store.write_json(path, e)
        return {"event": e, "problems": problems}


def delete_event(event_id):
    with _lock:
        path = event_path(event_id)
        if not path.exists():
            raise FileNotFoundError("이벤트를 찾을 수 없어요")
        users = [e["title"] for e in read_events() if e["id"] != event_id and f'"{event_id}"' in json.dumps(e)]
        if users:
            raise ValueError("다른 이벤트가 이 이벤트를 쓰고 있어요: " + ", ".join(users[:3]))
        store.move_to_trash(path)


def late_events(deadline):
    """만기를 줄였을 때 더는 나올 수 없는 날짜 고정 이벤트"""
    out = []
    for e in read_events():
        sch = e.get("schedule") or {}
        day = sch.get("day") if sch.get("when") == "fixed_day" else deadline - sch.get("days", 0) if sch.get("when") == "before_deadline" else 1
        if not 1 <= day <= deadline:
            out.append({"id": e["id"], "title": e["title"], "status": e["status"], "day": day})
    return out


# ── 배경과 인물 ──
def scenes_dir():
    return config.WORKSPACE / "scenes"


def scene_file(name):
    if not re.fullmatch(r"[a-z0-9_]+(-[a-z]+)?\.webp", name):
        raise ValueError("잘못된 파일 이름")
    return scenes_dir() / name


def update_scene(kind, scene_id, name):
    """이름을 고치거나, 없는 id면 새로 추가"""
    group = {"background": "backgrounds", "character": "characters"}.get(kind)
    if not group:
        raise ValueError("배경인지 인물인지 골라 주세요")
    if not SCENE_ID.match(str(scene_id or "")):
        raise ValueError("id는 영어 소문자로 시작하고 소문자, 숫자, 밑줄만 쓸 수 있어요 (2~32자)")
    name = str(name or "").strip()[:30]
    if not name and scene_id != "narrator":
        raise ValueError("이름을 적어 주세요")
    with _lock:
        data = read_scenes()
        item = next((x for x in data[group] if x["id"] == scene_id), None)
        if item:
            item["name"] = name
        else:
            data[group].append({"id": scene_id, "name": name})
        store.write_json(config.GAME / "scenes.json", data)
        return data


def trim(img):
    """투명한 여백 자르기 (인물 그림만. 카드 마스크는 자르지 않음)"""
    box = img.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox()
    return img.crop(box) if box else img


def approve_scene(job, n, scene_id, mood="normal"):
    """배경 · 인물 작업 승인 → dev/workspace/scenes/에 저장하고 바로 연결"""
    a = jobs.get_attempt(job, n)
    original = images.open_image(jobs.original_path(job, a)).convert("RGB")
    kind = job.get("kind")
    with _lock:
        data = read_scenes()
        item = next((x for x in data["backgrounds" if kind == "background" else "characters"] if x["id"] == scene_id), None)
        if not item:
            raise ValueError("연결할 배경이나 인물을 골라 주세요")
        note = None
        if kind == "background":
            name = f"{scene_id}.webp"
        else:
            if mood not in MOODS:
                raise ValueError("표정을 골라 주세요")
            name = f"{scene_id}-{mood}.webp"
        path = scene_file(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        if kind == "background":
            out = original.copy()
            out.thumbnail((900, 1600), Image.LANCZOS)
            new = lambda: images.save_webp(out, path, 86)  # noqa: E731
            item["image"] = name
        else:
            if config.FORCE_MOCK:
                full = original.convert("RGBA")
                full.putalpha(genai.mock_mask(original.size))
            else:
                full, method, warning = cutout.cutout_full(original)
                note = f"배경 제거 모델 없이 단색 배경만 지웠어요 ({warning or '간단 모드'}). 가장자리를 확인해 주세요" if method == "simple" else None
            out = trim(full)
            out.thumbnail((900, 1100), Image.LANCZOS)
            new = lambda: images.clean_copy(out, "RGBA").save(path, "WEBP", quality=86, method=6, exif=b"", icc_profile=b"")  # noqa: E731
            item.setdefault("images", {})[mood] = name
        store.move_to_trash(path)
        new()
        store.write_json(config.GAME / "scenes.json", data)
    jobs.mark_approved(job, n, scene_id)
    return {"id": scene_id, "file": name, "note": note, "scenes": data}


# ── 내보내기 ──
SCENE_IMG = "img/game/scenes"


def _scene_link(name):
    """작업 공간에 그림이 없으면(다른 PC) 이미 내보낸 파일을 그대로 씀"""
    src = scene_file(name)
    path = src if src.exists() else config.SITE / SCENE_IMG / name
    return f"{SCENE_IMG}/{name}?v={hashlib.sha256(path.read_bytes()).hexdigest()[:10]}" if path.exists() else None


def public_scenes():
    src = read_scenes()
    out = {"backgrounds": [], "characters": []}
    for b in src["backgrounds"]:
        link = _scene_link(b["image"]) if b.get("image") else None
        out["backgrounds"].append({"id": b["id"], "name": b["name"], **({"image": link} if link else {})})
    for c in src["characters"]:
        links = {m: link for m, f in c.get("images", {}).items() if (link := _scene_link(f))}
        out["characters"].append({"id": c["id"], "name": c["name"], **({"images": links} if links else {})})
    return out


def public_files():
    """site/data/game/에 쓸 내용. 콘티, 작성자 메모, 초안은 빠짐"""
    src = read_cards()
    events = [{k: v for k, v in e.items() if k not in ("note", "status")} for e in read_events() if e.get("status") == "public"]
    return {
        "settings": read_settings(),
        "cards": {**src, "cards": [{k: v for k, v in c.items() if k != "conti"} for c in src["cards"]]},
        "events": {"events": events},
        "scenes": public_scenes(),
    }


def available():
    return (config.GAME / "settings.json").exists()


def _diff(new, old, label):
    a, b = {x["id"]: x for x in new}, {x["id"]: x for x in old}
    row = lambda state, x: {"state": state, "id": x["id"], "name": x.get(label, "")}  # noqa: E731
    return [*(row("added", x) for i, x in a.items() if i not in b), *(row("changed", x) for i, x in a.items() if i in b and b[i] != x), *(row("removed", x) for i, x in b.items() if i not in a)]


def plan():
    if not available():
        return None
    new = public_files()
    old = {k: _site(k, {}) for k in new}
    return {
        "settings": [{"key": k, "name": LIMITS[k][0], "old": old["settings"].get(k), "new": v} for k, v in new["settings"].items() if old["settings"].get(k) != v],
        "cards": _diff(new["cards"]["cards"], old["cards"].get("cards", []), "name"),
        "events": _diff(new["events"]["events"], old["events"].get("events", []), "title"),
        "scenes": _diff(new["scenes"]["backgrounds"] + new["scenes"]["characters"], old["scenes"].get("backgrounds", []) + old["scenes"].get("characters", []), "name"),
        "drafts": sum(e.get("status") != "public" for e in read_events()),
        "problems": problems(),
    }


def problems():
    """내보내기를 막는 문제: 잘못된 설정, 공개 이벤트의 문제, 비공개 카드에 연결된 그림"""
    ctx = event_context()
    out = list(settings_problems(ctx["settings"]).values())
    for e in read_events():
        if e.get("status") == "public":
            out += [f"이벤트 '{e['title']}': {p['text']}" for p in check_event(e, ctx)]
    arts = {a["id"] for a in art_list()} | {c["id"] for c in _site_gallery()}
    out += [f"게임 카드 '{c['name']}': 연결한 그림 {c['art']}이(가) 공개되어 있지 않아요" for c in read_cards()["cards"] if c.get("art") and c["art"] not in arts]
    return out


def _site_gallery():
    return (store.read_json(config.SITE / "data" / "cards.json", {}) or {}).get("cards", []) if not cards.read_all() else []


def run():
    if not available():
        return
    if bad := problems():
        raise ValueError("게임 데이터에 문제가 있어서 내보내지 않았어요: " + " / ".join(bad[:5]))
    files = public_files()
    dest = config.SITE / SCENE_IMG
    keep = {link.split("?")[0].rsplit("/", 1)[1] for x in files["scenes"]["backgrounds"] + files["scenes"]["characters"] for link in ([x["image"]] if x.get("image") else x.get("images", {}).values())}
    for name in keep:
        if scene_file(name).exists():
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(scene_file(name), dest / name)
    if dest.exists():
        for p in dest.glob("*.webp"):
            if p.name not in keep:
                p.unlink()  # 원본은 작업 공간이나 휴지통에 있음
    for name, data in files.items():
        store.write_json(config.SITE / "data" / "game" / f"{name}.json", data)
