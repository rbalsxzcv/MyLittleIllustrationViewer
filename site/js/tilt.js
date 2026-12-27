// 기울기: 포인터 · 드래그 · 휴대폰 센서 → 정규화한 값 → CSS 변수
//   --mx --my  빛 위치 0..1      --rx --ry  카드 각도(deg)
//   --d        기울인 정도 0..1  (포일 세기는 CSS가 이 값으로 정함)
// 움직이는 대상만 requestAnimationFrame 하나에서 계산하고, 멈추면 루프도 멈춰요.

const MAX_DEG = 17;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const moving = new Set();
let frame = 0;
let last = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  for (const t of [...moving]) if (!t._step(dt)) moving.delete(t);
  frame = moving.size ? requestAnimationFrame(loop) : 0;
}
function wake(t) {
  moving.add(t);
  if (!frame) {
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }
}

export class Tilt {
  /** target: CSS 변수를 넣을 요소 (카드 하나, 또는 여러 카드를 함께 움직일 부모) */
  constructor(target) {
    this.target = target;
    this.x = this.y = 0; // 지금 값 -1..1 (0,0 = 정면)
    this.tx = this.ty = 0; // 목표 값
    this.speed = 14;
  }

  /** x, y: -1..1 */
  aim(x, y) {
    if (reducedMotion.matches) return;
    this.tx = clamp(x, -1, 1);
    this.ty = clamp(y, -1, 1);
    this.speed = 14;
    this.target.classList.add('is-tilting');
    wake(this);
  }

  /** 부드럽게 정면으로 */
  release() {
    this.tx = this.ty = 0;
    this.speed = 5;
    wake(this);
  }

  _step(dt) {
    const k = 1 - Math.exp(-this.speed * dt);
    this.x += (this.tx - this.x) * k;
    this.y += (this.ty - this.y) * k;
    const done = Math.abs(this.tx - this.x) + Math.abs(this.ty - this.y) < 0.002;
    if (done) [this.x, this.y] = [this.tx, this.ty];
    if (done && !this.x && !this.y) {
      this.clear();
      return false;
    }
    const s = this.target.style;
    s.setProperty('--mx', (0.5 + this.x / 2).toFixed(4));
    s.setProperty('--my', (0.5 + this.y / 2).toFixed(4));
    s.setProperty('--rx', `${(-this.y * MAX_DEG).toFixed(2)}deg`);
    s.setProperty('--ry', `${(this.x * MAX_DEG).toFixed(2)}deg`);
    s.setProperty('--d', Math.min(1, Math.hypot(this.x, this.y)).toFixed(4));
    return !done;
  }

  clear() {
    moving.delete(this);
    this.x = this.y = this.tx = this.ty = 0;
    for (const p of ['--mx', '--my', '--rx', '--ry', '--d']) this.target.style.removeProperty(p);
    this.target.classList.remove('is-tilting');
  }
}

/**
 * 포인터 연결. 마우스는 올리면, 터치는 드래그하면 움직임
 * @param {HTMLElement} area 포인터를 받을 요소 (회전하지 않는 바깥 요소)
 * @param {Tilt} tilt
 * @returns {() => void} 연결 해제
 */
export function attachPointer(area, tilt, { onStart, onEnd } = {}) {
  let touchId = null;
  const move = (e) => {
    if (e.pointerType !== 'mouse' && e.pointerId !== touchId) return;
    const r = area.getBoundingClientRect();
    onStart?.();
    tilt.aim(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  };
  const down = (e) => {
    if (e.pointerType === 'mouse') return;
    touchId = e.pointerId;
    area.setPointerCapture?.(e.pointerId);
    move(e);
  };
  const end = (e) => {
    if (e.pointerType !== 'mouse' && e.pointerId !== touchId) return;
    touchId = null;
    tilt.release();
    onEnd?.();
  };
  const list = [['pointerdown', down], ['pointermove', move], ['pointerup', (e) => e.pointerType !== 'mouse' && end(e)], ['pointercancel', end], ['pointerleave', end]];
  for (const [k, f] of list) area.addEventListener(k, f);
  return () => {
    for (const [k, f] of list) area.removeEventListener(k, f);
    tilt.release();
  };
}

const RANGE = 24; // 이만큼(도) 기울이면 끝까지
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/** 휴대폰 기울기 센서. 반드시 버튼을 누른 순간에 start()를 불러야 함 (iOS 권한 규칙) */
export class MotionSensor {
  constructor(tilt) {
    this.tilt = tilt;
    this.on = false;
    this.paused = false; // 드래그하는 동안은 손가락이 우선
    this._handle = (e) => this._onMotion(e);
    this._reset = () => (this.base = null);
  }

  static get supported() {
    return isSecureContext && 'DeviceOrientationEvent' in window;
  }

  /** @returns {Promise<'on'|'denied'|'unsupported'>} */
  async start() {
    if (!MotionSensor.supported || reducedMotion.matches) return 'unsupported';
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const answer = await DeviceOrientationEvent.requestPermission().catch(() => 'denied');
      if (answer !== 'granted') return 'denied';
    }
    this.base = null;
    this.on = true;
    const alive = new Promise((resolve) => {
      this._first = () => resolve('on');
      setTimeout(() => resolve('unsupported'), 1500); // PC 브라우저: API는 있지만 값이 오지 않음
    });
    addEventListener('deviceorientation', this._handle);
    screen.orientation?.addEventListener?.('change', this._reset);
    const result = await alive;
    if (result !== 'on') this.stop();
    return result;
  }

  stop() {
    this.on = false;
    removeEventListener('deviceorientation', this._handle);
    screen.orientation?.removeEventListener?.('change', this._reset);
    this.tilt.release();
  }

  _onMotion(e) {
    if (e.beta == null || e.gamma == null) return;
    this._first?.();
    this._first = null;
    this.base ??= { beta: e.beta, gamma: e.gamma }; // 켠 순간의 자세 = 정면
    if (this.paused) return;
    const b = wrap(e.beta - this.base.beta) / RANGE;
    const g = wrap(e.gamma - this.base.gamma) / RANGE;
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    const [x, y] = { 90: [b, -g], 180: [-g, -b], 270: [-b, g] }[(angle + 360) % 360] || [g, b];
    this.tilt.aim(x, y);
  }
}
