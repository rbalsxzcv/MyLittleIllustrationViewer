// 기포 움직임. 미는 방향으로 움직이고, 닿으면 합쳐지고, 가장자리로 나가면 빠짐
import { W, H } from './guides.js';

const area = (b) => b.r * b.r;

/**
 * @param region 필름을 붙인 자리 {x,y,w,h}. hole이 있으면 그 안쪽은 필름이 없고 기포도 못 들어감
 */
export function createBubbles(rng, { count, minR, maxR }, region = { x: 0, y: 0, w: W, h: H }, hole = null) {
  const list = [];
  for (let tries = 0; list.length < count && tries < 4000; tries++) {
    const r = rng.range(minR, maxR);
    const x = rng.range(region.x + r, region.x + region.w - r);
    const y = rng.range(region.y + r, region.y + region.h - r);
    if (hole && x > hole.x && x < hole.x + hole.w && y > hole.y && y < hole.y + hole.h) continue;
    if (list.some((b) => Math.hypot(b.x - x, b.y - y) < (b.r + r) * 1.1)) continue;
    list.push({ x, y, r, vx: 0, vy: 0 });
  }
  return { list, region, hole, total: list.reduce((s, b) => s + area(b), 0), wrinkles: [], rush: 0, popped: 0 };
}

export const remaining = (s) => (s.total ? s.list.reduce((a, b) => a + area(b), 0) / s.total : 0);

/**
 * 밀대를 (x,y)에서 (dx,dy)만큼 움직임
 * @param speed 1초에 움직인 거리. limit보다 빠르게 계속 밀면 필름에 주름
 * @returns {{wrinkled:boolean}}
 */
export function push(s, { x, y, dx, dy, speed }, { reach, limit }) {
  const len = Math.hypot(dx, dy);
  if (!len) return { wrinkled: false };
  const [ux, uy] = [dx / len, dy / len];
  for (const b of s.list) {
    const ox = b.x - x;
    const oy = b.y - y;
    const ahead = ox * ux + oy * uy;
    const side = -ox * uy + oy * ux;
    if (Math.abs(side) > reach + b.r * 0.4 || ahead < -b.r * 0.4 || ahead > b.r + 3 + len) continue;
    const k = Math.max(0.5, Math.min(1, 1.12 - b.r * 0.035)); // 큰 기포는 무거워서 덜 밀림
    const slip = (side / (reach + b.r)) * len * 0.22; // 밀대 끝으로는 옆으로 샘
    b.x += dx * k - uy * slip;
    b.y += dy * k + ux * slip;
    b.vx = dx * 5;
    b.vy = dy * 5;
  }
  s.rush = speed > limit ? s.rush + len : 0;
  if (s.rush < 14) return { wrinkled: false };
  s.rush = -25; // 바로 이어서 또 생기지 않게
  s.wrinkles.push({ x, y, angle: Math.atan2(dy, dx) });
  return { wrinkled: true };
}

/** 미끄러짐, 합치기, 빠져나가기. 이번에 빠진 기포들을 돌려줌 */
export function settle(s, dt) {
  const { region: g, hole: o } = s;
  for (const b of s.list) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const f = Math.exp(-7 * dt);
    b.vx *= f;
    b.vy *= f;
    if (o && b.x > o.x && b.x < o.x + o.w && b.y > o.y && b.y < o.y + o.h) {
      // 창 안쪽으로는 못 들어가고 가까운 창틀로 밀려남
      const d = [b.x - o.x, o.x + o.w - b.x, b.y - o.y, o.y + o.h - b.y];
      const i = d.indexOf(Math.min(...d));
      if (i === 0) b.x = o.x;
      else if (i === 1) b.x = o.x + o.w;
      else if (i === 2) b.y = o.y;
      else b.y = o.y + o.h;
    }
  }
  for (let i = 0; i < s.list.length; i++) {
    for (let j = s.list.length - 1; j > i; j--) {
      const a = s.list[i];
      const b = s.list[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) > (a.r + b.r) * 0.8) continue;
      const t = area(b) / (area(a) + area(b));
      a.x += (b.x - a.x) * t;
      a.y += (b.y - a.y) * t;
      a.r = Math.sqrt(area(a) + area(b));
      s.list.splice(j, 1);
    }
  }
  const outside = (b) => {
    const m = Math.min(b.r * 0.4, 3);
    return b.x < g.x + m || b.x > g.x + g.w - m || b.y < g.y + m || b.y > g.y + g.h - m;
  };
  const gone = s.list.filter(outside);
  s.list = s.list.filter((b) => !outside(b));
  s.popped += gone.length;
  return gone;
}
