"""연습 카드의 인물 마스크와 윤곽선 만들기: dev/samples → site. python dev/tools/make_placeholders.py

그림은 만들지 않음 (그림이 없는 자리는 textImage.js가 파일명만 글자로 보여 줌).
"""
import sys
from pathlib import Path

DEV = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEV))

from cardstudio import images, outline, store  # noqa: E402

SITE = DEV.parent / "site"
OUT = SITE / "img" / "game"
OUT.mkdir(parents=True, exist_ok=True)
mask = images.open_image(DEV / "samples" / "knight-mask.webp")
images.alpha_webp(mask.getchannel("A"), OUT / "sample-knight-mask.webp")
path = SITE / "data" / "game" / "outlines.json"
data = store.read_json(path, {}) or {}
data["sample_knight"] = outline.trace(mask)
store.write_json(path, data)
