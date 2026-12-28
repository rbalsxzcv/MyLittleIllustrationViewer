"""인물 마스크 → 게임의 윤곽 자르기 길 (그림 기준 0..1 좌표).

머리카락과 가는 소품은 뭉개고, 떨어진 조각은 버리고, 카드 가장자리에 닿은 부분은 자를 필요가 없으므로 뺍니다.
"""
import math

from PIL import Image, ImageDraw, ImageFilter

from . import images

GRID = (126, 176)
PAD = 6
MAX_LENGTH = 4.2  # 카드 폭의 몇 배까지 (30초 안에 자를 수 있는 길이)


def _blob(alpha, opening, blur):
    """가장 큰 덩어리 하나만, 구멍은 메움"""
    small = alpha.resize(GRID, Image.BOX)
    m = Image.new("L", (GRID[0] + PAD * 2, GRID[1] + PAD * 2), 0)
    m.paste(small, (PAD, PAD))
    # 가장자리를 밖으로 늘려서, 닿은 부분이 둥글게 깎이지 않게
    for i in range(PAD):
        m.paste(m.crop((PAD, 0, PAD + 1, m.height)), (i, 0))
        m.paste(m.crop((PAD + GRID[0] - 1, 0, PAD + GRID[0], m.height)), (PAD + GRID[0] + i, 0))
    for i in range(PAD):
        m.paste(m.crop((0, PAD, m.width, PAD + 1)), (0, i))
        m.paste(m.crop((0, PAD + GRID[1] - 1, m.width, PAD + GRID[1])), (0, PAD + GRID[1] + i))
    m = m.point(lambda v: 255 if v > 127 else 0)
    m = m.filter(ImageFilter.MinFilter(opening)).filter(ImageFilter.MaxFilter(opening)).filter(ImageFilter.GaussianBlur(blur))
    m = m.point(lambda v: 255 if v > 127 else 0)
    best, size = None, 0
    left = m.copy()
    while box := left.getbbox():
        y = box[1]
        x = next(x for x in range(box[0], box[2]) if left.getpixel((x, y)))
        ImageDraw.floodfill(left, (x, y), 128)
        part = left.point(lambda v: 255 if v == 128 else 0)
        n = part.histogram()[255]
        if n > size:
            best, size = part, n
        left = left.point(lambda v: 0 if v == 128 else v)
    if best is None or size < GRID[0] * GRID[1] * 0.02:
        return None
    # 바깥에서 이어지지 않는 빈 곳 = 구멍
    big = Image.new("L", (best.width + 2, best.height + 2), 0)
    big.paste(best, (1, 1))
    ImageDraw.floodfill(big, (0, 0), 128)
    return big.point(lambda v: 0 if v == 128 else 255)


def _contour(m):
    """바깥 테두리를 한 바퀴 (Moore 이웃 따라가기)"""
    px = m.load()
    w, h = m.size
    on = lambda x, y: 0 <= x < w and 0 <= y < h and px[x, y] > 0  # noqa: E731
    start = next((x, y) for y in range(h) for x in range(w) if on(x, y))
    around = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
    out, p, back = [start], start, 0
    for _ in range(w * h):
        for i in range(1, 9):
            d = (back + i) % 8
            q = (p[0] + around[d][0], p[1] + around[d][1])
            if on(*q):
                back = (d + 4) % 8
                p = q
                break
        else:
            break
        if p == start:
            break
        out.append(p)
    return out


def _average(pts, k=3):
    n = len(pts)
    return [tuple(sum(pts[(i + j) % n][a] for j in range(-k, k + 1)) / (2 * k + 1) for a in (0, 1)) for i in range(n)]


def _simplify(pts, eps=0.45):
    """꺾은선 줄이기 (Douglas-Peucker)"""
    if len(pts) < 3:
        return pts
    (ax, ay), (bx, by) = pts[0], pts[-1]
    length = math.hypot(bx - ax, by - ay)
    far, at = 0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i]
        d = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length if length > 1e-9 else math.hypot(x - ax, y - ay)
        if d > far:
            far, at = d, i
    if far <= eps:
        return [pts[0], pts[-1]]
    return _simplify(pts[: at + 1], eps)[:-1] + _simplify(pts[at:], eps)


def _length(line):
    return sum(math.dist(a, b) for a, b in zip(line, line[1:])) / GRID[0]


def trace(mask):
    """마스크 그림(알파 = 인물) → {"lines": 자를 길들, "poly": 닫힌 윤곽} 또는 None"""
    alpha = mask.getchannel("A") if "A" in mask.getbands() else mask.convert("L")
    for opening, blur in ((7, 2.5), (11, 3.5), (15, 5), (21, 7)):
        blob = _blob(alpha, opening, blur)
        if blob is None:
            return None
        ring = [(x - PAD - 1, y - PAD - 1) for x, y in _average(_contour(blob))]
        edge = 1.5
        keep = [edge < x < GRID[0] - 1 - edge and edge < y < GRID[1] - 1 - edge for x, y in ring]
        if not any(keep):
            return None  # 화면을 꽉 채운 인물: 자를 선이 없음
        # 가장자리에서 시작해야 한 선이 둘로 끊기지 않음
        first = keep.index(False) if not all(keep) else 0
        ring, keep = ring[first:] + ring[:first], keep[first:] + keep[:first]
        lines, part = [], []
        for p, k in zip(ring, keep):
            if k:
                part.append(p)
            elif part:
                lines.append(part)
                part = []
        if part:
            lines.append([*part, part[0]] if all(keep) else part)
        lines = [line for line in lines if len(line) > 8]
        if not lines:
            return None
        if sum(map(_length, lines)) <= MAX_LENGTH:
            break
    norm = lambda line: [[round(min(1, max(0, x / (GRID[0] - 1))), 4), round(min(1, max(0, y / (GRID[1] - 1))), 4)] for x, y in line]  # noqa: E731
    half = len(ring) // 2  # 닫힌 선은 둘로 나눠서 줄임 (시작과 끝이 같은 점이라)
    poly = _simplify(ring[: half + 1])[:-1] + _simplify(ring[half:])
    return {"lines": [norm(_simplify(line[: len(line) // 2 + 1])[:-1] + _simplify(line[len(line) // 2 :])) for line in lines], "poly": norm(poly)}


def trace_file(path):
    return trace(images.open_image(path))
