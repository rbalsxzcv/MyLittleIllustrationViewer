"""포일 확인용 샘플 만들기 (원본 게임 레포의 그림 사용): python dev/tools/make_samples.py <MylittleGachaGame 폴더>"""
import sys
from pathlib import Path

from PIL import Image

SRC = Path(sys.argv[1]) / "assets"
OUT = Path(__file__).resolve().parents[1] / "samples"
W, H = 700, 978  # 63:88


def fit(img, center_y=0.3):
    h = round(img.width * 88 / 63)
    top = round((img.height - h) * center_y)
    return img.crop((0, top, img.width, top + h)).resize((W, H), Image.LANCZOS)


bg = fit(Image.open(SRC / "memories/memory_0010.webp").convert("RGB"))
fig = Image.open(SRC / "chars/char_0012.png").convert("RGBA")
s = H * 1.32 / fig.height
fig = fig.resize((round(fig.width * s), round(fig.height * s)), Image.LANCZOS)
layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
layer.paste(fig, ((W - fig.width) // 2 - 20, 50))
knight = bg.copy()
knight.paste(layer, (0, 0), layer)
mask = Image.new("RGBA", (W, H), (0, 0, 0, 0))
mask.putalpha(layer.getchannel("A"))
knight.save(OUT / "knight.webp", quality=90)
mask.save(OUT / "knight-mask.webp", quality=80)
fit(Image.open(SRC / "memories/memory_0018.webp").convert("RGB")).save(OUT / "duelist.webp", quality=90)
fit(Image.open(SRC / "memories/memory_0008.webp").convert("RGB")).save(OUT / "sunset.webp", quality=90)
