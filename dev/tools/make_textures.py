"""포일 질감 타일 만들기 → site/img/foil/*.webp (이음매 없는 흑백 타일, 전부 수식으로 그린 자체 무늬)

    pip install numpy pillow
    python dev/tools/make_textures.py

타일을 바꾸면 파일 이름도 바꿔 주세요 (CSS가 이름으로 부르기 때문에 예전 그림이 캐시에 남을 수 있어요).
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "site" / "img" / "foil"
TAU = 2 * np.pi


def grid(n):
    v = np.arange(n) / n
    return np.meshgrid(v, v)


def smooth_noise(n, waves, seed):
    """끝이 이어지는 부드러운 잡음 (정수 주파수 사인파의 합)"""
    rnd = np.random.default_rng(seed)
    x, y = grid(n)
    out = np.zeros((n, n))
    for _ in range(waves * 6):
        kx, ky = rnd.integers(-waves, waves + 1, 2)
        if kx == 0 and ky == 0:
            continue
        out += np.sin(TAU * (kx * x + ky * y) + rnd.uniform(0, TAU)) / np.hypot(kx, ky)
    return (out - out.min()) / (out.max() - out.min())


def relief(height, strength):
    """높이 → 왼쪽 위에서 빛을 받은 요철 (회색 128 = 평평)"""
    dx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
    dy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    return np.clip(0.5 - (dx + dy) * strength, 0, 1)


def save(name, a, quality=82):
    OUT.mkdir(parents=True, exist_ok=True)
    img = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "L")
    img.save(OUT / f"{name}.webp", "WEBP", quality=quality, method=6)
    print(name, img.size, (OUT / f"{name}.webp").stat().st_size)


def wave(n=512):
    """풀아트: 비스듬히 흐르는 가는 요철 선"""
    x, y = grid(n)
    warp = 0.35 * np.sin(TAU * (x - y)) + 0.22 * np.sin(TAU * (2 * x + y))
    save("wave", relief(np.sin(TAU * (22 * x + 34 * y + warp * 3)), 1.1))


def contour(n=512):
    """스페셜: 지문처럼 촘촘한 등고선 요철"""
    h = smooth_noise(n, 3, 11)
    save("contour", relief(np.sin(TAU * h * 34), 0.95))


def glitter(name, seed, n=384, cell=3, density=0.16):
    """작은 알갱이마다 밝기가 다른 반짝이"""
    rnd = np.random.default_rng(seed)
    m = n // cell
    v = rnd.random((m, m))
    v = np.where(v > 1 - density, rnd.random((m, m)) ** 0.7, 0.02)
    a = np.kron(v, np.ones((cell, cell)))
    a = (a * 2 + np.roll(a, 1, 0) + np.roll(a, 1, 1)) / 4
    save(name, a, 70)


def stars(n=512, count=110, seed=5):
    """홀로: 크기가 다른 네 갈래 별빛"""
    rnd = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n]
    a = np.zeros((n, n))
    for i in range(count):
        cx, cy = rnd.uniform(0, n, 2)
        r = rnd.uniform(7, 14) if i % 5 else rnd.uniform(20, 32)
        dx = np.abs((xx - cx + n / 2) % n - n / 2)
        dy = np.abs((yy - cy + n / 2) % n - n / 2)
        ray = np.clip(1 - (np.sqrt(dx / r) + np.sqrt(dy / r)), 0, 1) * 3
        core = np.exp(-((dx**2 + dy**2) / (r * 0.22) ** 2))
        a = np.maximum(a, np.clip(ray + core, 0, 1) * rnd.uniform(0.6, 1))
    save("stars", a)


def motif(n=256):
    """리버스: 엇갈려 놓인 '접힌 연' 무늬 (자체 도안)"""
    x, y = grid(n)
    a = np.full((n, n), 0.10)
    for ox, oy, flip in ((0.25, 0.25, 1), (0.75, 0.75, -1)):
        dx, dy = (x - ox + 0.5) % 1 - 0.5, ((y - oy + 0.5) % 1 - 0.5) * flip
        body = np.abs(dx) / 0.17 + np.abs(dy) / 0.215
        lit = np.where(dx * dy > 0, 0.95, 0.55)
        a = np.where(body < 1, lit, a)
        a = np.where((body > 1.14) & (body < 1.26), 0.7, a)
        a = np.where(np.hypot(dx, dy) < 0.035, 0.1, a)
    for ox, oy in ((0.75, 0.25), (0.25, 0.75)):
        d = np.hypot((x - ox + 0.5) % 1 - 0.5, (y - oy + 0.5) % 1 - 0.5)
        a = np.where((d < 0.055) | ((d > 0.085) & (d < 0.1)), 0.8, a)
    save("motif", a, 88)


def engrave(n=512):
    """골드: 물결 고리가 겹치는 새김 무늬 (지폐 무늬 같은 기요셰)"""
    x, y = grid(n)
    h = np.zeros((n, n))
    for ox, oy, petals in ((0, 0, 8), (0.5, 0.5, 12)):
        dx, dy = (x - ox + 0.5) % 1 - 0.5, (y - oy + 0.5) % 1 - 0.5
        r, t = np.hypot(dx, dy), np.arctan2(dy, dx)
        ring = np.sin(TAU * (r * 30 + 0.55 * np.cos(petals * t) * np.minimum(1, r * 5)))
        w = np.clip((0.36 - r) / 0.02, 0, 1)
        h = h * (1 - w) + ring * w
        h += 2.2 * np.exp(-(((r - 0.355) / 0.006) ** 2))
    save("engrave", relief(h, 0.42))


if __name__ == "__main__":
    wave()
    contour()
    glitter("glitter-a", 1)
    glitter("glitter-b", 2)
    stars()
    motif()
    engrave()
