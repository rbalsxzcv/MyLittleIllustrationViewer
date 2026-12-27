"""LLM(Vertex AI Gemini) 글 생성 + 모의 모드.

인증: GOOGLE_APPLICATION_CREDENTIALS(서비스 계정 키 파일 경로) 또는 gcloud 로그인.
키 내용과 경로, 프로젝트 ID는 화면이나 로그에 내보내지 않습니다.
Vertex 설정이 없으면 기본 태그로 프롬프트를 만들고, TG_MOCK=1이면 그림도 가짜로 만듭니다.
"""
import hashlib
import io
import json
import random
import threading

from . import config

_client = None
_lock = threading.Lock()


class GenError(Exception):
    """사용자에게 보여줄 생성 오류"""


def is_mock():
    return not config.vertex_configured()


def status():
    return {"mock": is_mock(), "forcedMock": config.FORCE_MOCK, "textModel": config.TEXT_MODEL}


def _get_client():
    global _client
    with _lock:
        if _client is None:
            try:
                from google import genai
            except ImportError as e:
                raise GenError("google-genai 패키지가 설치되지 않았어요 (pip install -r requirements.txt)") from e
            _client = genai.Client(vertexai=True, project=config.GCP_PROJECT, location=config.GCP_LOCATION)
        return _client


def _safe(e):
    """오류 문구에서 프로젝트 ID와 키 경로 가리기"""
    s = str(e)
    for secret in (config.GCP_PROJECT, config.env("GOOGLE_APPLICATION_CREDENTIALS")):
        if secret:
            s = s.replace(secret, "***").replace(secret.replace("\\", "\\\\"), "***")
    return s[:600]


def generate_json(prompt):
    """프롬프트 → JSON 객체"""
    from google.genai import types

    try:
        resp = _get_client().models.generate_content(model=config.TEXT_MODEL, contents=prompt, config=types.GenerateContentConfig(response_mime_type="application/json"))
    except GenError:
        raise
    except Exception as e:  # noqa: BLE001
        raise GenError(f"LLM 요청 실패: {_safe(e)}") from None
    text = (resp.text or "").strip()
    if not text:
        raise GenError("LLM이 빈 응답을 돌려줬어요 (안전 필터 등)")
    return parse_json_text(text)


def parse_json_text(text):
    """모델이 ```json 으로 감싸서 줄 때도 처리"""
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t
        t = t.rsplit("```", 1)[0]
    try:
        return json.loads(t)
    except json.JSONDecodeError as e:
        raise GenError(f"AI 응답을 JSON으로 읽지 못했어요: {e}") from e


# ─────────────────────────────────────────────────────────
# 모의 모드: Pillow로 그린 가짜 장면
# ─────────────────────────────────────────────────────────
def _font(size):
    from PIL import ImageFont

    for name in ("malgun.ttf", "malgunbd.ttf", "AppleSDGothicNeo.ttc", "NotoSansCJK-Regular.ttc", "NanumGothic.ttf"):
        for base in ("C:/Windows/Fonts/", "/System/Library/Fonts/", "/usr/share/fonts/opentype/noto/", ""):
            try:
                return ImageFont.truetype(base + name, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size)
    except TypeError:
        return ImageFont.load_default()


def mock_image(prompt, size, label, person, salt=0):
    """배경이 있는 장면(+ 인물) → PNG 바이트. salt: 같은 프롬프트로 다시 뽑을 때 다른 그림"""
    from PIL import Image, ImageDraw

    rnd = random.Random(int(hashlib.sha1(f"{prompt}|{salt}".encode("utf-8")).hexdigest()[:8], 16))
    w, h = size
    hue = lambda lo=60, hi=230: tuple(rnd.randint(lo, hi) for _ in range(3))  # noqa: E731
    top, bottom = hue(30, 160), hue(120, 250)
    img = Image.new("RGB", size)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(round(top[i] * (1 - t) + bottom[i] * t) for i in range(3)))
    r = w * rnd.uniform(0.09, 0.16)
    sx, sy = w * rnd.uniform(0.15, 0.85), h * rnd.uniform(0.1, 0.25)
    d.ellipse((sx - r, sy - r, sx + r, sy + r), fill=(255, 244, 205))
    for k in range(3):  # 산
        base, c = h * (0.62 + k * 0.12), tuple(max(0, v - 45 * (k + 1)) for v in bottom)
        pts = [(0, h)] + [(w * i / 6, base - rnd.uniform(0, h * 0.16)) for i in range(7)] + [(w, h)]
        d.polygon(pts, fill=c)
    if person:
        d.bitmap((0, 0), mock_mask(size).convert("L"), fill=hue(90, 235))
        cx = w / 2
        d.ellipse((cx - w * 0.115, h * 0.2, cx + w * 0.115, h * 0.38), fill=(255, 224, 200))
        d.pieslice((cx - w * 0.135, h * 0.175, cx + w * 0.135, h * 0.38), 180, 360, fill=hue(40, 200))
        for s in (-1, 1):
            d.ellipse((cx + s * w * 0.05 - 8, h * 0.29, cx + s * w * 0.05 + 8, h * 0.315), fill=(40, 30, 60))
    d.text((w * 0.05, h * 0.06), f"MOCK · {label}", fill=(255, 255, 255), font=_font(max(14, w // 26)))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def mock_mask(size):
    """모의 그림의 인물 모양 (L)"""
    from PIL import Image, ImageDraw

    w, h = size
    m = Image.new("L", size, 0)
    d, cx = ImageDraw.Draw(m), w / 2
    d.ellipse((cx - w * 0.135, h * 0.175, cx + w * 0.135, h * 0.385), fill=255)
    d.rounded_rectangle((cx - w * 0.17, h * 0.37, cx + w * 0.17, h * 0.72), w * 0.08, fill=255)
    d.polygon([(cx - w * 0.15, h * 0.6), (cx + w * 0.15, h * 0.6), (cx + w * 0.26, h * 0.9), (cx - w * 0.26, h * 0.9)], fill=255)
    return m
