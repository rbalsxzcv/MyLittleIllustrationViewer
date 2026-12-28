"""게임 임시 그림 만들기: dev/samples → site/img/game + 윤곽선. python dev/tools/make_placeholders.py"""
import sys
from pathlib import Path

DEV = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEV))

from cardstudio import images, outline, store  # noqa: E402

SITE = DEV.parent / "site"
OUT = SITE / "img" / "game"
OUT.mkdir(parents=True, exist_ok=True)
for name in ("knight", "duelist", "sunset"):
    images.save_webp(images.open_image(DEV / "samples" / f"{name}.webp"), OUT / f"sample-{name}.webp")
mask = images.open_image(DEV / "samples" / "knight-mask.webp")
images.alpha_webp(mask.getchannel("A"), OUT / "sample-knight-mask.webp")
path = SITE / "data" / "game" / "outlines.json"
data = store.read_json(path, {}) or {}
data["sample_knight"] = outline.trace(mask)
store.write_json(path, data)
