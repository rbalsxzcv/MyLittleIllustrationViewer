// 효과음. 소리 파일 없이 브라우저가 그때그때 만듦 (라이선스 걱정 없음)
import { options } from './options.js';

let ctx = null;
// [파형, 시작 음, 끝 음, 길이, 크기, 늦게]
const SOUNDS = {
  tap: [['triangle', 420, 300, 0.05, 0.05]],
  coin: [['triangle', 980, 980, 0.07, 0.07], ['triangle', 1310, 1310, 0.16, 0.07, 0.07]],
  flip: [['triangle', 240, 520, 0.09, 0.07]],
  shine: [['sine', 660, 660, 0.4, 0.05], ['sine', 990, 990, 0.45, 0.045, 0.09], ['sine', 1320, 1320, 0.7, 0.04, 0.18]],
  pop: [['sine', 300, 900, 0.07, 0.06]],
  fail: [['sawtooth', 220, 90, 0.4, 0.05]],
  hit: [['square', 160, 60, 0.12, 0.05]],
  bell: [['sine', 880, 880, 0.5, 0.05], ['sine', 1760, 1760, 0.35, 0.02]],
  door: [['sine', 1175, 1175, 0.35, 0.03], ['sine', 880, 880, 0.45, 0.03, 0.14]],
  shutter: [['sawtooth', 120, 55, 0.5, 0.05], ['square', 70, 48, 0.55, 0.03, 0.05]],
};
/** 손을 댄 뒤에만 소리가 남 (브라우저 규칙) */
export function play(name) {
  if (options.mute || !SOUNDS[name] || !(navigator.userActivation?.hasBeenActive ?? true)) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    for (const [type, from, to, len, gain, delay = 0] of SOUNDS[name]) {
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + len);
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(gain, t + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(amp).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + len + 0.02);
    }
  } catch { /* 소리를 못 내는 기기 */ }
}
