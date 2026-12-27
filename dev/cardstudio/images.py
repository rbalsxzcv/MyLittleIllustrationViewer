"""Pillow 이미지 도우미: 열기, 카드 비율 자르기, 메타데이터 없는 저장, 단색 배경 지우기."""
import io

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps, UnidentifiedImageError

from . import config


def open_image(data_or_path):
    src = io.BytesIO(data_or_path) if isinstance(data_or_path, (bytes, bytearray)) else data_or_path
    try:
        img = Image.open(src)
        img.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as e:
        raise ValueError("그림 파일을 읽지 못했어요 (PNG, WebP, JPG만 가능)") from e
    return img


def clean_copy(img, mode="RGB"):
    """픽셀만 새 그림에 복사. ComfyUI PNG에는 프롬프트와 워크플로가 메타데이터로 들어 있어서
    그대로 저장하면 공개 그림에 섞여 나갈 수 있음"""
    img = img.convert(mode)
    out = Image.new(mode, img.size)
    out.paste(img)
    return out


# ── 카드 비율(63:88) 자르기: 그림과 마스크가 반드시 같은 상자 · 같은 크기를 써야 함 ──
def card_box(size):
    w, h = size
    rw, rh = config.CARD_RATIO
    if w * rh >= h * rw:  # 가로가 남음 → 가운데
        cw = round(h * rw / rh)
        left = (w - cw) // 2
        return (left, 0, left + cw, h)
    ch = round(w * rh / rw)
    top = round((h - ch) * config.CROP_Y)
    return (0, top, w, top + ch)


def card_size(box):
    w = min(box[2] - box[0], config.CARD_MAX_W)
    return w, round(w * config.CARD_RATIO[1] / config.CARD_RATIO[0])


def to_card(img):
    box = card_box(img.size)
    return img.crop(box).resize(card_size(box), Image.LANCZOS)


def alpha_webp(alpha, path):
    """L 마스크 → 알파만 있는 WebP (CSS mask-image용)"""
    out = Image.new("RGBA", alpha.size, (0, 0, 0, 0))
    out.putalpha(alpha)
    out.save(path, "WEBP", quality=80, method=6, exif=b"", icc_profile=b"")


def save_webp(img, path, quality=90):
    clean_copy(img).save(path, "WEBP", quality=quality, method=6, exif=b"", icc_profile=b"")


# ── 간단 배경 제거 (RMBG가 없을 때) ──
def estimate_bg_color(img):
    rgb = img.convert("RGB")
    w, h = rgb.size
    pts = [rgb.getpixel(p) for p in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]]
    pts.sort(key=sum)
    return pts[len(pts) // 2]


def background_mask(img, tolerance=18):
    """테두리와 이어진 '배경색 비슷한' 영역 = 255, 나머지 = 0"""
    rgb = img.convert("RGB")
    bg = Image.new("RGB", rgb.size, estimate_bg_color(rgb))
    r, g, b = ImageChops.difference(rgb, bg).split()
    diff = ImageChops.lighter(ImageChops.lighter(r, g), b)
    binary = diff.point(lambda v: 0 if v <= tolerance else 255)
    w, h = binary.size
    step = max(1, min(w, h) // 64)
    seeds = [(x, y) for x in range(0, w, step) for y in (0, h - 1)] + [(x, y) for y in range(0, h, step) for x in (0, w - 1)]
    for s in seeds:
        if binary.getpixel(s) == 0:
            ImageDraw.floodfill(binary, s, 128, thresh=0)
    return binary.point(lambda v: 255 if v == 128 else 0)


def simple_cutout(img, tolerance=18):
    rgba = img.convert("RGBA")
    alpha = ImageOps.invert(background_mask(rgba, tolerance)).filter(ImageFilter.GaussianBlur(0.8))
    rgba.putalpha(ImageChops.multiply(alpha, rgba.getchannel("A")))
    return rgba
