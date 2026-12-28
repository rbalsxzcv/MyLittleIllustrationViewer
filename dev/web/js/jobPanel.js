// 생성 결과 검토: 원본 + 포일 미리보기, 승인 / 거절(사유) / 다시 뽑기 / 고쳐서 다시 / 하이레스 / 두 시도 비교 / 마스크
import { h, toast, modal, promptBox, busy } from './ui.js';
import { api, tryApi, cancelGeneration } from './api.js';
import { SOURCE_LABEL, negativeNote } from './promptStep.js';
import { foilPreview, maskView } from './foilPreview.js';
import { state } from './state.js';
import { sel } from './gameKit.js';

const original = (job, a) => `/history/${job.id}/${a.original}`;

/** @param {{onApproved:(card)=>void, onChange?:()=>void, scene?:{items, target, mood?, moods}}} opts  scene: 게임 배경 · 인물 작업일 때 연결할 곳 */
export function jobPanel(job, { onApproved, onChange, scene = null }) {
  let current = job;
  let selected = job.attempts.at(-1).n;
  let rarity = state.cards.find((c) => c.id === job.approved?.cardId)?.rarity || 'illust';
  let useMask = true;
  let target = scene?.items.some((x) => x.id === scene.target) ? scene.target : scene?.items[0]?.id;
  let mood = scene?.mood ?? 'normal';
  const root = h('div', { class: 'job-panel' });
  const url = (path) => `/api/jobs/${current.id}/${path}`;

  function render() {
    const a = current.attempts.find((x) => x.n === selected) || current.attempts.at(-1);
    root.replaceChildren(
      h('div', { class: 'job-head' }, h('b', {}, current.input.name), h('span', { class: 'muted' }, `시도 ${current.attempts.length}번`),
        current.approved && h('span', { class: 'chip ok' }, `시도 ${current.approved.attempt} 승인됨 · ${current.approved.cardId}`)),
      h('div', { class: 'attempt-strip' },
        current.attempts.map((x) => h('button', {
          class: ['attempt-thumb', x.n === a.n && 'active', x.rejectReason && 'rejected'],
          title: x.rejectReason ? `거절: ${x.rejectReason}` : `시도 ${x.n}`,
          onclick: () => ((selected = x.n), render()),
        }, h('img', { src: original(current, x), alt: '' }), h('span', {}, `#${x.n}`))),
        current.attempts.length > 1 && h('button', { class: 'btn small', onclick: compare }, '두 시도 비교')),
      view(a),
    );
  }

  const originalView = (a) => h('div', {},
        h('img', { class: 'original', src: original(current, a), alt: '원본 그림' }),
        h('div', { class: 'attempt-meta' },
          h('span', { class: 'chip' }, SOURCE_LABEL[a.promptSource] || '프롬프트'),
          a.seed != null && h('span', { class: 'chip' }, `seed ${a.seed}`),
          a.hires && h('span', { class: 'chip ok' }, `하이레스 (#${a.hires.of}에서 ${a.hires.scale}배)`),
          a.genWarning && h('span', { class: 'chip warn' }, a.genWarning)),
        a.rejectReason && h('p', { class: 'reject-note' }, `거절 사유: ${a.rejectReason}`),
        h('details', { class: 'prompt' }, h('summary', {}, '사용한 프롬프트 보기'), h('pre', {}, a.prompt)));

  function view(a) {
    const redo = h('div', { class: 'row wrap' },
      h('button', { class: 'btn small', onclick: () => draw('같은 프롬프트로 다시 그리는 중…', 'regenerate', { attempt: a.n }) }, '같은 프롬프트로 다시'),
      h('button', { class: 'btn small', onclick: () => edit(a) }, '프롬프트 고쳐서 다시'),
      !a.hires && h('button', { class: 'btn small', title: '이 시도의 원본을 키워서 짧게 한 번 더 그려요', onclick: () => draw('하이레스로 다듬는 중…', 'hires', { attempt: a.n }) }, `하이레스 다듬기 (${state.settings.comfy.hires.scale}배)`));
    const rejectBtn = h('button', { class: 'btn danger-outline', onclick: () => reject(a.n) }, '거절하고 사유 반영해서 다시 그리기');
    if (scene) {
      return h('div', { class: 'review' }, originalView(a), h('div', { class: 'job-panel' },
        h('label', { class: 'field' }, '연결할 곳', sel(scene.items.map((x) => [x.id, x.name]), target, (v) => (target = v))),
        current.kind === 'character' && h('label', { class: 'field' }, '표정', sel(Object.entries(scene.moods), mood, (v) => (mood = v))),
        h('button', { class: 'btn primary', onclick: () => approve(a.n) }, `시도 #${a.n} 승인하고 연결`), rejectBtn, redo,
        current.kind === 'character' && h('p', { class: 'muted small' }, `승인할 때 배경을 지워요 (${state.status.rmbg.model}).${/briaai/i.test(state.status.rmbg.model) ? ' 이 모델은 비상업 라이선스예요.' : ''}`)));
    }
    const art = url(`card/${a.n}`);
    const maskUrl = a.mask?.file ? `/history/${current.id}/${a.mask.file}` : null;
    const preview = foilPreview({ name: current.input.name, art, mask: useMask ? maskUrl : null }, { rarity, onRarity: (k) => (rarity = k) });
    const toggle = h('input', { type: 'checkbox', checked: useMask, onchange: () => ((useMask = toggle.checked), preview.card.setMask(useMask ? maskUrl : null)) });
    return h('div', { class: 'review' },
      originalView(a),
      h('div', { class: 'job-panel' },
        preview.el,
        h('div', { class: 'row' },
          maskUrl && maskView(art, maskUrl),
          h('div', {},
            !a.mask && [h('p', { class: 'muted small' }, '인물 마스크를 만들면 풀아트와 스페셜에서 인물 위 포일이 약해져요. 만들지 않아도 승인할 때 자동으로 만들어요.'), h('button', { class: 'btn small', onclick: () => makeMask(a.n) }, '인물 마스크 미리 보기')],
            maskUrl && [h('label', { class: 'inline' }, toggle, '인물 마스크 쓰기'), h('p', { class: 'muted small' }, '붉은 부분이 인물로 잡힌 영역이에요. 승인한 뒤 카드 관리에서 직접 만든 마스크로 바꿀 수 있어요.')],
            a.mask?.note && h('p', { class: 'note small' }, a.mask.note))),
        h('button', { class: 'btn primary', onclick: () => approve(a.n) }, current.approved ? `시도 #${a.n}로 카드 그림 바꾸기` : `시도 #${a.n} 승인하고 카드로 등록`),
        rejectBtn, redo));
  }

  async function draw(message, path, body) {
    const r = await busy(message, () => tryApi(() => api.post(url(path), body)), { onCancel: cancelGeneration });
    // 실패하거나 중단해도 거절 사유는 기록되므로 다시 불러옴
    current = r || (await tryApi(() => api.get(`/api/jobs/${current.id}`))) || current;
    if (r) selected = r.attempts.at(-1).n;
    render();
    onChange?.();
  }

  async function reject(n) {
    const reason = await promptBox('거절하고 다시 그리기', '무엇이 문제인가요? 지금까지 적은 사유를 모두 반영해서 프롬프트를 다시 써요.', { placeholder: '예: 머리색을 더 밝은 분홍으로 / 배경의 성이 보이게' });
    if (reason) await draw('사유를 반영해 프롬프트를 고치고 다시 그리는 중…', 'reject', { attempt: n, reason });
  }

  async function edit(a) {
    const prompt = h('textarea', { rows: 9 }, a.corePrompt);
    const negative = h('textarea', { rows: 2 }, a.negative);
    const ok = await modal({
      title: '프롬프트 고쳐서 다시 그리기', wide: true,
      body: h('div', {}, h('label', { class: 'field' }, '프롬프트 (품질 태그와 공통 스타일은 자동으로 붙어요)', prompt), h('label', { class: 'field' }, `네거티브${negativeNote()}`, negative)),
      buttons: [{ label: '취소', value: null }, { label: '이 프롬프트로 그리기', value: 'go', primary: true }],
    });
    if (ok === 'go' && prompt.value.trim()) await draw('그리는 중…', 'regenerate', { prompt: prompt.value, negative: negative.value, promptSource: 'manual' });
  }

  async function makeMask(n) {
    const r = await busy('인물을 찾는 중… (처음에는 모델을 불러오느라 오래 걸려요)', () => tryApi(() => api.post(url('mask'), { attempt: n })));
    if (r) ((current = r), render());
  }

  async function approve(n) {
    const card = await busy(scene ? '저장하는 중… (처음에는 모델을 불러오느라 오래 걸려요)' : '카드로 등록하는 중…', () => tryApi(() => api.post(url('approve'), { attempt: n, rarity, useMask, target, mood })));
    if (!card) return;
    current = (await tryApi(() => api.get(`/api/jobs/${current.id}`))) || current;
    render();
    if (scene) toast(`장면에 연결했어요${card.note ? `\n${card.note}` : ''}`, 'success', 6000);
    else toast(`카드를 등록했어요: ${card.name}${card.maskNote ? `\n${card.maskNote}` : ''}`, 'success', 5000);
    onApproved(card);
  }

  function compare() {
    const pickers = [current.attempts.at(-2).n, current.attempts.at(-1).n].map((n) => {
      const s = h('select', { onchange: () => paint() }, current.attempts.map((x) => h('option', { value: x.n }, `시도 #${x.n}${x.rejectReason ? ' (거절)' : ''}`)));
      s.value = String(n);
      return s;
    });
    const box = h('div', { class: 'compare-row two' });
    const paint = () => box.replaceChildren(...pickers.map((s) => {
      const x = current.attempts.find((y) => String(y.n) === s.value);
      return h('figure', {}, h('figcaption', {}, `#${x.n}${x.rejectReason ? ` 거절: ${x.rejectReason}` : ''}`), h('img', { src: original(current, x), alt: '' }));
    }));
    paint();
    modal({ title: '두 시도 비교', wide: true, body: h('div', {}, h('div', { class: 'grid2' }, pickers), box) });
  }

  render();
  return { el: root };
}
