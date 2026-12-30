// 시드 난수: 같은 시드면 항상 같은 결과 (저장, 테스트, 다시 하기에 필요)
export function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    get state() { return a; }, // 저장했다가 createRng(state)로 그대로 이어감
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    weighted(table) {
      let left = next() * Object.values(table).reduce((x, y) => x + y, 0);
      for (const k in table) if ((left -= table[k]) < 0) return k;
      return Object.keys(table).at(-1);
    },
    shuffle(list) {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    range: (lo, hi) => lo + next() * (hi - lo),
    sign: () => (next() < 0.5 ? -1 : 1),
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}
