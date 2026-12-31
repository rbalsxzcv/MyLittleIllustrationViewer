"""카드 그림 프롬프트: 콘티 → 요청서 → (LLM) → 용도에 맞게 정리.

원본(MylittleGachaGame)의 ANIMA_RULES와 memory 규칙을 카드용으로 바꾼 것.
핵심 규칙: 인물 칸이 비었을 때만 'no humans'. 인물이 있으면 절대 넣지 않음.
"""
import re

ANIMA_RULES = """Target model: Anima — an anime-style diffusion model (Qwen3 text encoder) running in ComfyUI.
Anima understands Danbooru-style tags AND short natural-language English sentences, and works best with a mix of both.

Write 'prompt' in this shape:
  1. Tags first, in this order: subject count tag (1girl / 1boy / 2girls / no humans ...), the main subject, then details (hair, eyes, outfit, props), pose and expression, then composition / camera / lighting / background tags.
  2. Then 1-2 short English sentences that describe the whole picture (composition, mood, what the subject is doing).
Tag rules:
  - lowercase English, spaces instead of underscores ('long hair', not 'long_hair'), comma-separated, 20-40 tags.
  - no duplicate or near-duplicate tags (Anima gets worse when tags repeat), no weights like (tag:1.2).
  - no artist names, no '@' tags, no real brands, no existing copyrighted characters or series.
  - do NOT write quality / rating tags (masterpiece, best quality, score_*, safe) — they are prepended automatically.
  - do not write negative phrases like 'no text' in the prompt; put unwanted things in 'negative' instead (except the count tag 'no humans', which is a normal tag).
Write 'negative' as a few comma-separated tags this specific image must avoid (a base negative list is added automatically)."""

CARD_RULES = """ASSET: portrait (2:3) illustration for a collectible foil card — one finished, full illustrated scene like a key frame from a story, not a standee and not a character sheet. The card frame and the name are drawn by the app.
- A detailed, story-like background that belongs to the scene; deliberate lighting and depth. Fill the whole picture edge to edge.
- Keep faces and the main subject inside the central area: a thin strip at the top and bottom is cropped to fit the card.
- Follow the requested composition (camera distance, angle, gaze) and mood literally when they are given; otherwise choose ones that tell the story best.
- Never put text, letters, a logo, a frame or a border in the picture. The card name is only a hint about the subject: never write it as text to draw."""

BACKGROUND_RULES = """ASSET: wide landscape (16:9) background for a visual-novel style game scene. Characters and a text box are drawn over it by the app.
- One place seen from eye level, with a clear floor or counter. Keep the middle and the lower third calm and uncluttered; put the interesting details at the sides and in the upper half. A thin strip at the top and bottom may be cropped on wide screens.
- Even, readable lighting that matches the requested time of day. Fill the whole picture edge to edge.
- Never put text, letters, signs with writing, a logo, a frame or a border in the picture. The name is only a hint: never write it as text to draw."""

CHARACTER_RULES = """ASSET: portrait (2:3) picture of one game character, shown whole as a large card. Nothing is cut out or cropped afterwards.
- Upper body from the waist up, facing the viewer, whole head and both shoulders inside the picture with empty space above the head.
- Paint a real place around the character, edge to edge: use the requested scene, or choose a place that fits who they are. The character stays the clear focus.
- Follow the requested expression exactly.
- Never put text, letters, a logo, a frame or a border in the picture. The name is only a hint: never write it as text to draw."""

ICON_RULES = """ASSET: portrait (2:3) picture on a small game card that works like a button. It is shown as small as a thumbnail, and the app writes the label under it.
- One clear subject (an object or a small still life), large and centered, readable at a glance. Few details, strong shapes and light.
- Fill the whole picture edge to edge with a fitting background.
- Never put text, letters, numbers, a logo, a frame or a border in the picture. The name is only a hint: never write it as text to draw."""

KIND_RULES = {"background": BACKGROUND_RULES, "character": CHARACTER_RULES, "icon": ICON_RULES}

PERSON_RULES = """- This card HAS people. Start with the correct count tag (1girl / 1boy / 2girls / 1girl, 1boy ...) and describe exactly the people requested. NEVER write 'no humans'.
- Keep the requested hair, eyes, outfit, expression and props; do not add other people unless the scene asks for them."""

SCENERY_RULES = """- This card has NO people. Start with 'no humans' and describe only the place, objects, animals, nature and light.
- FORBIDDEN: any person, character, silhouette, crowd, hands or face."""

BASE_NEGATIVE = "letters, logo, title, speech bubble, frame, border, card frame, multiple views, reference sheet, split screen"
PERSON_NEGATIVE = "cropped head"
SCENERY_NEGATIVE = "people, 1girl, 1boy, character, silhouette"

_NO_HUMANS = re.compile(r"\b(?:no|without|zero)[ _-]+(?:humans?|people|persons?|characters?)\b(?:[ _]+(?:in|on|at)\b[^,.!?]*)?", re.I)
# 구도 입력(옆모습, 뒷모습)과 여러 인물을 막지 않도록 설정화 · 분할 화면 · 글자/틀만 거름
_SHEET = re.compile(
    r"\b(multiple views|(?:reference|character|model|design) sheet|turnaround|split screen|collage|expression chart|"
    r"comic panels?|speech bubbles?|text|lettering|letters|captions?|logo|watermark|signature|(?:card|picture|ornate|decorative) (?:frame|border)|framed|border(?:ed)?)\b",
    re.I,
)
_HUMAN = re.compile(
    r"\b(\d+ ?(girl|boy|other)s?|(multiple )?(girls?|boys?|others)|wom[ae]n|m[ae]n|persons?|people|crowds?|characters?|"
    r"figures?|silhouettes?|humans?|solo|couple|child|children|kids?|visitors?|pedestrians?|villagers?|"
    r"audience|hands?|faces?|portrait|looking at viewer|smil(?:e|ing))\b",
    re.I,
)


def merge_tags(*parts):
    """쉼표로 나눈 태그를 순서대로 합치고 중복 제거"""
    out, seen = [], set()
    for part in parts:
        for tag in (part or "").replace("\n", ", ").split(","):
            t = tag.strip()
            if t and t.lower() not in seen:
                seen.add(t.lower())
                out.append(t)
    return ", ".join(out)


def has_person(inp):
    return bool((inp.get("person") or "").strip())


def enforce(prompt, person):
    """프롬프트 정리 → (정리된 프롬프트, 뺀 것 목록). AI가 쓴 것과 직접 쓴 것 모두 통과함"""
    keep, removed = [], []
    parts = (prompt or "").replace("\n", ", ").split(",")
    for seg in (x for p in parts for x in re.split(r"(?<=[.!?])\s+", p)):
        t = seg.strip()
        if not t:
            continue
        rest = _NO_HUMANS.sub("", t).strip(" .,_-")
        if rest != t.strip(" .,_-"):  # 'no humans' 계열은 일단 빼고, 필요하면 아래에서 맨 앞에 붙임
            if person:
                removed.append(t)
            if not rest or len(rest.split()) < 2:
                continue
            t = rest
        if _SHEET.search(t) or (not person and _HUMAN.search(t)):
            removed.append(t)
        else:
            keep.append(t)
    return merge_tags("" if person else "no humans", ", ".join(keep)), removed


def negative_for(person):
    return merge_tags(BASE_NEGATIVE, PERSON_NEGATIVE if person else SCENERY_NEGATIVE)


def clean_negative(negative, person):
    """인물이 있는 카드의 네거티브에 사람을 막는 태그가 들어가면 인물이 사라지므로 뺌"""
    if not person:
        return negative
    return ", ".join(t.strip() for t in (negative or "").split(",") if t.strip() and not re.fullmatch(r"(humans?|people|persons?|characters?|1girl|1boy)", t.strip(), re.I))


FIELDS = (("person", "People"), ("scene", "Scene (place, action, situation)"), ("composition", "Composition (distance, angle, gaze)"), ("mood", "Mood (lighting, colors, time of day)"), ("extra", "Additional direction"))


def brief(inp):
    lines = [f"Card name (do NOT render any text): {inp['name']}"]
    for key, label in FIELDS:
        value = (inp.get(key) or "").strip()
        if key == "person" and not value:
            value = "(none — a picture without any people)"
        if value:
            lines.append(f"{label}: {value}")
    return "\n".join(lines)


def writer_prompt(inp, style, reasons=(), previous=None, kind="card"):
    text = f"""You are a prompt engineer for an image generation model. The request is a storyboard note (usually in Korean) for one original {"card illustration" if kind == "card" else "game image"}.

{ANIMA_RULES}

{KIND_RULES.get(kind, CARD_RULES)}
{PERSON_RULES if has_person(inp) else SCENERY_RULES}

These tags are added automatically after your prompt, so do not repeat them and do not contradict them:
STYLE: {style or '(none)'}

REQUEST:
{brief(inp)}
"""
    if previous:
        text += f"\nPREVIOUS PROMPT (rejected by the artist):\n{previous}\n"
    if reasons:
        text += "\nTHE ARTIST REJECTED EARLIER RESULTS FOR THESE REASONS — the new prompt MUST fix all of them (reasons may be in Korean):\n"
        text += "\n".join(f"- {r}" for r in reasons) + "\n"
    return text + '\nTranslate every Korean detail into English. Return ONLY JSON: {"prompt": "...", "negative": "..."}'


_MALE = re.compile(r"남자|남성|소년|청년|왕자|아저씨|할아버지|\b(boy|man|male)\b", re.I)


def template_prompt(inp, reasons=(), kind="card"):
    """LLM 없이 만드는 프롬프트 (번역은 못 함) → (prompt, negative)"""
    person = has_person(inp)
    if person:
        given = re.search(r"\b\d+(girl|boy|other)s?\b", inp["person"], re.I)
        head = "" if given else ("1boy" if _MALE.search(inp["person"]) else "1girl")
        base = "detailed background, cinematic lighting, depth of field"
    else:
        head, base = "no humans, scenery", "detailed background, cinematic lighting, depth of field"
    if kind == "character":
        base = "upper body, standing, looking at viewer, detailed background, soft lighting"
    elif kind == "icon":
        base = "still life, close-up, centered, detailed background, soft lighting"
    elif kind == "background":
        base = "wide open space, eye level, detailed background, soft lighting"
    prompt = merge_tags(head, *(inp.get(k) or "" for k, _ in FIELDS), base)
    if reasons:
        prompt += ". Fix these problems: " + "; ".join(reasons)
    return prompt, ""
