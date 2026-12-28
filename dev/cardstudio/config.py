"""경로와 환경 변수.

비밀 정보(키 파일 경로, 프로젝트 ID)는 코드에 넣지 않고 dev/.env 또는 환경 변수로만 받습니다.
"""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # python-dotenv가 없어도 동작은 하게
    load_dotenv = None

ROOT = Path(__file__).resolve().parents[2]  # 저장소 루트
DEV = ROOT / "dev"
WEB = DEV / "web"
GAME = DEV / "game"  # 게임 데이터 원본 (git으로 관리, 배포되지 않음)
SITE = ROOT / "site"  # GitHub Pages로 배포되는 폴더 (이 폴더만 공개)

if load_dotenv:
    load_dotenv(DEV / ".env")


def env(name, default=None):
    value = os.getenv(name)
    return value if value not in (None, "") else default


# 작업물 위치 (모두 gitignore). TG_DATA_DIR은 테스트가 임시 폴더를 쓸 때 사용
DATA = Path(env("TG_DATA_DIR", str(DEV)))
WORKSPACE = DATA / "workspace"  # 승인한 카드 (콘티 포함)
HISTORY = DATA / "history"  # 생성 시도 기록
TRASH = DATA / "trash"  # 삭제한 파일 보관
SETTINGS = DATA / "settings.json"

GCP_PROJECT = env("GOOGLE_CLOUD_PROJECT")
GCP_LOCATION = env("GOOGLE_CLOUD_LOCATION", "global")
TEXT_MODEL = env("TG_TEXT_MODEL", "gemini-3.8-flash")

# TG_MOCK=1 이면 LLM과 ComfyUI를 부르지 않고 가짜 결과로 전체 흐름을 돌림
FORCE_MOCK = env("TG_MOCK") == "1"

# 배경 제거 모델 (Hugging Face, 비상업 라이선스)
RMBG_MODEL = env("TG_RMBG_MODEL", "briaai/RMBG-2.0")
PORT = int(env("TG_DEV_PORT", "5051"))

CUTOUT_ERODE_PX = 1  # 마스크를 깎는 정도 (테두리에 배경이 묻지 않게)
CUTOUT_FEATHER_PX = 1  # 마스크 가장자리를 부드럽게 하는 정도

CARD_RATIO = (63, 88)
CARD_MAX_W = 1040  # 카드 그림 최대 폭 (이보다 크면 줄임, 키우지는 않음)
THUMB_W = 360
CROP_Y = 0.35  # 세로를 자를 때 위에서 몇 %를 버릴지 (얼굴이 위쪽에 있으므로 아래를 더 자름)


def vertex_configured():
    """LLM을 쓸 준비가 되었는지 (키 내용은 읽지 않고 존재만 확인)"""
    if FORCE_MOCK or not GCP_PROJECT:
        return False
    key = env("GOOGLE_APPLICATION_CREDENTIALS")
    return key is None or Path(key).is_file()


def style():
    try:
        return (DEV / "style_card.txt").read_text(encoding="utf-8").strip()
    except OSError:
        return ""
