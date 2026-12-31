// 일괄 생성 탭: 그림이 없는 카드 · 배경 · 인물 · 버튼 카드를 골라 차례로 그리고, 검토한 뒤 한꺼번에 승인
import { h, toast, busy, confirmBox } from '../ui.js';
import { api, tryApi, cancelGeneration } from '../api.js';
import { reloadCards } from '../state.js';
import { jobPanel } from '../jobPanel.js';
import { loadGame } from '../gameKit.js';
import { textImage } from '/site/js/game/textImage.js';
import { MOODS } from './scenes.js';

const KIND = { card: '게임 카드', background: '배경', character: '인물', icon: '버튼 카드' };
const SIZE = { card: [252, 352], background: [352, 198], character: [300, 440], icon: [252, 378] };
const RARITY = 'illust'; // 한꺼번에 승인할 때의 기본 레어도 (카드 관리에서 바꿀 수 있음)
const MAX_FAILS = 3; // 잇달아 이만큼 실패하면 멈춤 (ComfyUI가 꺼져 있을 때)

// 다른 탭에 다녀와도 이어지도록 화면 밖에 둠
let run = null; // { total, done, failed, now, stop }
let redraw = () => {};
const picked = new Map(); // key → 고름
const people = new Map(); // key → 사람이 나오는 그림인지 (직접 바꾼 것만)
const errors = new Map();
addEventListener('beforeunload', (e) => run && e.preventDefault());

async function drawAll(items) {
  run = { total: items.length, done: 0, failed: 0, now: null, stop: false };
  let streak = 0;
  for (const a of items) {
    if (run.stop) break;
    run.now = a;
    redraw();
    try {
      await api.post('/api/assets/draw', { key: a.key, person: people.get(a.key) ?? a.person });
      errors.delete(a.key);
      run.done++;
      streak = 0;
    } catch (e) {
      if (e.data?.cancelled) break;
      errors.set(a.key, e.message);
      run.failed++;
      if (!e.data || ++streak >= MAX_FAILS) {
        toast(`계속 실패해서 멈췄어요: ${e.message}`, 'error', 8000);
        break;
      }
    }
  }
  const { done, failed, total } = run;
  run = null;
  toast(`${total}개 중 ${done}개를 그렸어요${failed ? ` · 실패 ${failed}개` : ''}. 검토하고 승인해 주세요`, failed ? 'error' : 'success', 6000);
  redraw();
}

export function assetsTab(root) {
  let items = [];
  let scenes = null;
  let kind = '';
  let open = null;
  let turn = 0;
  const head = h('div', { class: 'stack' });
  const list = h('div', { class: 'card-grid' });
  const right = h('section', { class: 'card' });
  const blank = () => {
    open = null;
    right.replaceChildren(h('div', { class: 'empty' }, '왼쪽에서 하나를 고르면 콘티를 고치거나 그린 그림을 검토할 수 있어요.'));
  };
  const shown = () => items.filter((a) => !kind || a.kind === kind);
  const canDraw = (a) => !a.job && !!a.conti.trim();
  const isPicked = (a) => canDraw(a) && (picked.get(a.key) ?? true);

  async function refresh() {
    const mine = ++turn; // 늦게 온 예전 목록이 새 목록을 덮지 않게
    const r = await tryApi(() => Promise.all([api.get('/api/assets'), loadGame()]));
    if (!r || !root.isConnected || mine !== turn) return;
    items = r[0];
    scenes = r[1].scenes;
    paint();
  }

  function paint() {
    const todo = shown().filter(isPicked);
    const ready = shown().filter((a) => a.job);
    const count = (k) => items.filter((a) => !k || a.kind === k).length;
    head.replaceChildren(
      h('div', { class: 'row wrap' }, [['', '전체'], ...Object.entries(KIND)].map(([k, v]) => h('button', { class: ['btn small', k === kind && 'primary'], onclick: () => ((kind = k), paint()) }, `${v} ${count(k)}`))),
      run
        ? h('div', { class: 'batch-run' }, h('b', { role: 'status' }, `그리는 중 ${run.done + run.failed + 1}/${run.total}: ${run.now?.name ?? ''}`), h('progress', { max: run.total, value: run.done + run.failed }),
          h('button', { class: 'btn danger-outline', disabled: run.stop, onclick: () => { run.stop = true; cancelGeneration(); paint(); } }, run.stop ? '멈추는 중…' : '중단'),
          h('p', { class: 'muted small' }, '다른 탭을 봐도 계속 그려요. 창을 닫거나 새로고침하면 멈추고, 그린 그림은 남아요.'))
        : h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', disabled: !todo.length, onclick: () => drawAll(todo) }, `고른 ${todo.length}개 그리기`),
          h('button', { class: 'btn', disabled: !ready.length, onclick: () => approveAll(ready) }, `그린 ${ready.length}개 모두 승인하고 연결`),
          h('button', { class: 'btn small', onclick: () => (shown().forEach((a) => picked.set(a.key, true)), paint()) }, '모두 고르기'),
          h('button', { class: 'btn small', onclick: () => (shown().forEach((a) => picked.set(a.key, false)), paint()) }, '모두 풀기')));
    list.replaceChildren(...shown().map((a) => {
      const now = run?.now?.key === a.key;
      const box = h('input', { type: 'checkbox', checked: isPicked(a), disabled: !canDraw(a) || !!run, 'aria-label': `${a.name} 고르기`, onchange: () => (picked.set(a.key, box.checked), paint()) });
      const note = now ? '그리는 중…' : errors.has(a.key) ? '실패' : a.job ? '검토 기다림' : a.conti.trim() ? KIND[a.kind] : '콘티 없음';
      return h('div', { class: 'asset-cell' }, box, h('button', { class: ['card-pick', a.key === open && 'active'], title: errors.get(a.key), onclick: () => show(a) },
        h('img', { class: `is-${a.kind}`, src: a.job ? `/history/${a.job.id}/${a.job.thumb}` : textImage(...SIZE[a.kind], a.file), loading: 'lazy', alt: '' }),
        h('b', {}, a.name), h('span', { class: errors.has(a.key) && !now ? 'error' : 'muted' }, note)));
    }));
    if (!items.length) list.replaceChildren(h('p', { class: 'muted' }, '그림이 필요한 에셋이 없어요.'));
  }
  redraw = refresh;

  async function show(a) {
    open = a.key;
    paint();
    if (!a.job) return edit(a);
    const job = await tryApi(() => api.get(`/api/jobs/${a.job.id}`));
    if (!job || open !== a.key) return;
    const scene = a.kind === 'card' ? null : { items: scenes[`${a.kind}s`].filter((c) => c.id !== 'narrator'), target: a.id, mood: a.mood ?? 'normal', moods: MOODS };
    right.replaceChildren(h('p', { class: 'muted small' }, `승인하면 ${a.file} 자리에 바로 연결돼요.`), jobPanel(job, { scene, onChange: refresh, onApproved: async () => { await tryApi(reloadCards); refresh(); } }).el);
  }

  /** 아직 안 그린 에셋: 콘티 고치기 */
  function edit(a) {
    const conti = h('textarea', { rows: 5, maxlength: 500 }, a.conti);
    const person = h('input', { type: 'checkbox', checked: people.get(a.key) ?? a.person, onchange: () => people.set(a.key, person.checked) });
    const save = async () => {
      const text = conti.value.trim();
      const name = scenes[`${a.kind}s`]?.find((x) => x.id === a.id)?.name;
      const ok = await tryApi(() => (a.kind === 'card' ? api.put(`/api/game/cards/${a.id}`, { conti: text }) : api.put('/api/game/scenes', { kind: a.kind, id: a.id, name, conti: text })));
      if (!ok) return;
      toast('콘티를 저장했어요', 'success');
      await refresh();
      const next = items.find((x) => x.key === a.key);
      if (next && open === a.key) edit(next);
    };
    right.replaceChildren(h('h2', {}, a.name, ' ', h('span', { class: 'muted small' }, a.file)),
      errors.has(a.key) ? h('p', { class: 'error' }, errors.get(a.key)) : '',
      h('label', { class: 'field' }, '콘티', conti),
      a.kind === 'character' ? h('p', { class: 'muted small' }, '콘티는 이 인물의 모든 표정이 함께 써요. 표정은 자동으로 붙어요.') : '',
      a.kind === 'icon' ? h('p', { class: 'muted small' }, '작은 카드에 들어가는 그림이에요. 물건 하나를 크게, 사람 없이 적어 주세요. 글자는 게임이 붙여요.') : '',
      a.kind === 'card' ? h('label', { class: 'inline' }, person, '사람이 나오는 그림 (끄면 사람을 그리지 않아요)') : '',
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, '콘티 저장')));
  }

  async function approveAll(ready) {
    if (!(await confirmBox('모두 승인할까요?', `그린 그림 ${ready.length}개를 가장 최근 시도로 승인하고 연결해요.\n게임 카드 그림은 카드 관리에 공개 카드로 등록돼요.`, { ok: '모두 승인' }))) return;
    let stop = false;
    let done = 0;
    await busy(`승인하는 중… (${ready.length}개)`, async () => {
      for (const a of ready) {
        if (stop) break;
        // 표정과 연결할 곳은 서버가 작업 기록에서 찾음
        if (await tryApi(() => api.post(`/api/jobs/${a.job.id}/approve`, { attempt: a.job.attempt, rarity: RARITY }))) done++;
      }
    }, { onCancel: () => (stop = true) });
    toast(`${done}개를 승인하고 연결했어요. 배포 탭에서 내보내면 게임에 나와요`, done === ready.length ? 'success' : 'info', 6000);
    await tryApi(reloadCards);
    blank();
    refresh();
  }

  root.append(h('div', { class: 'two-col even' },
    h('section', { class: 'card' }, h('h2', {}, '그림이 필요한 에셋'), h('p', { class: 'muted small' }, '게임에서는 그림을 연결하기 전까지 파일명만 글자로 나와요 (상품은 단순한 봉투로 나와요). 저장된 콘티로 하나씩 차례로 그려요.'), head, list),
    h('div', { class: 'col-right asset-side' }, right)));
  blank();
  refresh();
}
