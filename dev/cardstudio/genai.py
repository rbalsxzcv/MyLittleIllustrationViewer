"""LLM(Vertex AI Gemini) 글 생성 + 모의 모드.

인증: dev/secrets/에 넣은 서비스 계정 키(JSON). 프로젝트 ID도 그 파일에서 읽습니다 (vertexkey.py).
키 내용과 경로, 프로젝트 ID는 화면이나 로그에 내보내지 않습니다.
키가 없으면 기본 태그로 프롬프트를 만들고, TG_MOCK=1이면 그림도 가짜로 만듭니다.
"""
import hashlib
import io
import json
import random
import threading

from . import config, vertexkey

_client = None
_client_key = None  # _client를 만든 키. 폴더의 키가 바뀌면 다시 만듦
_lock = threading.Lock()


class GenError(Exception):
    """사용자에게 보여줄 생성 오류"""


def is_mock():
    return config.FORCE_MOCK or vertexkey.load()[0] is None


def status():
    return {"mock": is_mock(), "forcedMock": config.FORCE_MOCK, "textModel": config.TEXT_MODEL, "keyProblem": vertexkey.load()[1]}


def _get_client():
    global _client, _client_key
    key, problem = vertexkey.load()
    if problem:
        raise GenError(problem)
    with _lock:
        if _client is None or _client_key != key:
            try:
                from google import genai
                from google.oauth2 import service_account
            except ImportError as e:
                raise GenError("google-genai 패키지가 설치되지 않았어요 (pip install -r requirements.txt)") from e
            try:
                cred = service_account.Credentials.from_service_account_info(key, scopes=["https://www.googleapis.com/auth/cloud-platform"])
            except Exception:  # noqa: BLE001 (원래 오류에는 키 내용이 섞일 수 있어 옮기지 않음)
                raise GenError("dev/secrets 폴더의 키 파일이 손상됐어요. Google Cloud 콘솔에서 새 키를 받아 주세요") from None
            _client = genai.Client(vertexai=True, credentials=cred, project=key["project_id"], location=config.GCP_LOCATION)
            _client_key = key
        return _client


def _safe(e):
    """오류 문구에서 프로젝트 ID와 키 경로 가리기"""
    return vertexkey.hide(str(e))[:600]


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
# 모의 모드: 파일명만 적은 그림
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


def mock_image(size, *lines):
    """단색 바탕에 파일명만 적은 그림 → PNG 바이트"""
    from PIL import Image, ImageDraw

    w, h = size
    img = Image.new("RGB", size, (201, 205, 213))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, w - 1, h - 1), outline=(91, 98, 112), width=max(4, w // 80))
    font = _font(w // 14)
    while font.size > 12 and max(d.textlength(x, font=font) for x in lines) > w * 0.88:
        font = _font(font.size - 4)
    d.multiline_text((w / 2, h / 2), "\n".join(lines), fill=(38, 43, 54), font=font, anchor="mm", align="center", spacing=w // 40)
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
