// 개발 도구 공용 UI 도우미: 요소 만들기, 알림, 모달, 날짜 변환
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'text') el.textContent = value;
    else if (key === 'value') el.value = value;
    else if (key === 'checked') el.checked = !!value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  const add = (list) => {
    for (const c of list) {
      if (c == null || c === false) continue;
      if (Array.isArray(c)) add(c);
      else el.append(c instanceof Node ? c : String(c));
    }
  };
  add(children);
  return el;
}

// ── 알림 ──
export function toast(message, type = 'info', ms = 3000) {
  const layer = document.getElementById('toasts');
  const el = h('div', { class: `toast ${type}` }, message);
  layer.append(el);
  setTimeout(() => el.remove(), ms);
}

// ── 모달 ──
/** body와 버튼으로 모달을 열고, 누른 버튼의 value를 돌려줌
 * body가 함수면 body(close)로 만들어요 → 안의 요소가 close(value)로 직접 닫을 수 있음 (그림 고르기 등) */
export function modal({ title, body, buttons = [{ label: '닫기', value: null }], wide = false }) {
  return new Promise((resolve) => {
    const close = (v) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => e.key === 'Escape' && close(null);
    const panel = h(
      'div',
      { class: ['modal', wide && 'wide'] },
      title && h('h2', {}, title),
      h('div', { class: 'modal-body' }, typeof body === 'function' ? body((v) => close(v)) : body),
      h(
        'div',
        { class: 'modal-actions' },
        buttons.map((b) =>
          h(
            'button',
            {
              class: ['btn', b.primary && 'primary', b.danger && 'danger'],
              onclick: async () => {
                if (b.onClick && (await b.onClick()) === false) return;
                close(b.value);
              },
            },
            b.label,
          ),
        ),
      ),
    );
    const backdrop = h('div', { class: 'backdrop' }, panel);
    document.body.append(backdrop);
    document.addEventListener('keydown', onKey);
    setTimeout(() => panel.querySelector('textarea, input, .btn.primary')?.focus(), 30);
  });
}

export function confirmBox(title, message, { ok = '확인', danger = false } = {}) {
  return modal({
    title,
    body: h('p', { class: 'pre' }, message),
    buttons: [
      { label: '취소', value: false },
      { label: ok, value: true, primary: !danger, danger },
    ],
  });
}

/** 한 줄/여러 줄 입력 받기. 취소하면 null */
export async function promptBox(title, label, { multiline = true, value = '', placeholder = '' } = {}) {
  const input = multiline ? h('textarea', { rows: 4, placeholder }, value) : h('input', { value, placeholder });
  const result = await modal({
    title,
    body: h('label', { class: 'field' }, label, input),
    buttons: [
      { label: '취소', value: null },
      { label: '확인', value: 'ok', primary: true },
    ],
  });
  return result === 'ok' ? input.value.trim() : null;
}

// ── 진행 중 표시 ──
let busyCount = 0;
/** onCancel을 주면 중단 버튼이 보임 */
export async function busy(message, fn, { onCancel } = {}) {
  const el = document.getElementById('busy');
  const btn = el.querySelector('button');
  busyCount++;
  el.querySelector('span').textContent = message;
  btn.hidden = !onCancel;
  btn.disabled = false;
  btn.onclick = () => {
    btn.disabled = true;
    onCancel?.();
  };
  el.hidden = false;
  try {
    return await fn();
  } finally {
    if (--busyCount === 0) el.hidden = true;
  }
}

/** '2026-12-01T09:30:00+09:00' → '2026-12-01 09:30' */
export const fmt = (iso) => (iso ? iso.slice(0, 16).replace('T', ' ') : '—');
