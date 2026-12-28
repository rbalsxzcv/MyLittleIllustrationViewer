// 작업대 설정 (이 기기에만 저장)
const KEY = 'night-foil-options';
export const options = { easy: false, untimed: false, calm: false, lens: false, mute: false };
try {
  const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
  for (const k in options) if (typeof saved[k] === 'boolean') options[k] = saved[k];
} catch { /* 저장소를 못 쓰면 기본값 */ }

export function setOption(key, value) {
  options[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch { /* 이번 방문에만 적용 */ }
}
