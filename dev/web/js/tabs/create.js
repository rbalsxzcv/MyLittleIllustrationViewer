// 카드 만들기 탭: 콘티 → 프롬프트 → 생성 → 검토 → 승인
import { h, toast } from '../ui.js';
import { api, tryApi } from '../api.js';
import { reloadCards } from '../state.js';
import { promptStep } from '../promptStep.js';
import { jobPanel } from '../jobPanel.js';
import { FOR_GAME } from './gameCards.js';

const FIELDS = [
  ['name', '카드 이름', 1, true, '카드에 표시할 이름. 그림에는 글자로 그리지 않아요'],
  ['person', '인물', 3, false, '외형, 의상, 표정. 비우면 인물 없는 그림이에요'],
  ['scene', '장면', 3, true, '장소, 행동, 상황'],
  ['composition', '구도', 2, false, '카메라 거리, 각도, 시선'],
  ['mood', '분위기', 2, false, '조명, 색감, 시간대'],
  ['extra', '추가 요청', 2, false, '더 넣고 싶은 내용'],
];
const DRAFT = 'cardstudio.draft'; // 새로고침해도 쓰던 콘티가 남게
const readDraft = () => {
  try {
    return JSON.parse(localStorage.getItem(DRAFT)) || {};
  } catch {
    return {};
  }
};

export function createTab(root, { select }) {
  const inputs = {};
  const draft = readDraft();
  const values = () => Object.fromEntries(FIELDS.map(([k]) => [k, inputs[k].value.trim()]));
  const save = () => localStorage.setItem(DRAFT, JSON.stringify(values()));
  const form = FIELDS.map(([key, label, rows, required, hint]) => {
    const props = { placeholder: hint, value: draft[key] || '', oninput: save };
    inputs[key] = rows === 1 ? h('input', { ...props, maxlength: 40 }) : h('textarea', { ...props, rows });
    return h('label', { class: 'field' }, h('span', {}, label, required && h('span', { class: 'req' }, ' *')), inputs[key]);
  });
  const fill = (v) => {
    for (const [k] of FIELDS) inputs[k].value = v[k] || '';
    save();
    step.reset();
  };
  const getInput = () => {
    const v = values();
    const miss = FIELDS.find(([k, , , required]) => required && !v[k]);
    if (!miss) return v;
    toast(`${miss[1]} 칸을 채워 주세요`, 'error');
    inputs[miss[0]].focus();
    return null;
  };

  const right = h('section', { class: 'card' });
  const jobs = h('div', { class: 'card-grid' });
  const empty = () => right.replaceChildren(h('div', { class: 'empty' }, '왼쪽에 콘티를 적고 그림을 그리면 여기에서 검토해요.'));
  const show = (job) => {
    history.replaceState(null, '', `#create/${job.id}`);
    right.replaceChildren(jobPanel(job, { onChange: listJobs, onApproved: async (card) => { await tryApi(reloadCards); listJobs(); linkGame(card); } }).el);
  };
  /** 게임 카드 탭에서 넘어온 콘티면, 승인한 그림을 그 카드에 연결 */
  async function linkGame(card) {
    const want = JSON.parse(localStorage.getItem(FOR_GAME) || 'null');
    if (want?.name !== card.name || !(await tryApi(() => api.put(`/api/game/cards/${want.id}`, { art: card.id })))) return;
    localStorage.removeItem(FOR_GAME);
    toast(`게임 카드 '${want.name}'에 연결했어요`, 'success', 5000);
  }
  const step = promptStep({
    getInput,
    generate: async (gen) => {
      const job = await tryApi(() => api.post('/api/jobs', { input: getInput(), ...gen }));
      if (!job) return;
      show(job);
      listJobs();
    },
  });

  async function listJobs() {
    const list = (await tryApi(() => api.get('/api/jobs'))) || [];
    jobs.replaceChildren(...list.map((j) => h('button', {
      class: 'card-pick',
      onclick: async () => {
        const job = await tryApi(() => api.get(`/api/jobs/${j.id}`));
        if (!job?.attempts.length) return;
        fill(job.input);
        show(job);
        scrollTo({ top: 0 });
      },
    }, j.thumb && h('img', { src: `/history/${j.id}/${j.thumb}`, loading: 'lazy', alt: '' }), h('b', {}, j.name), h('span', { class: 'muted' }, j.status === 'approved' ? '승인됨' : `시도 ${j.attempts}번`))));
    if (!list.length) jobs.replaceChildren(h('p', { class: 'muted small' }, '아직 없어요'));
  }

  root.append(h('div', { class: 'two-col' },
    h('div', { class: 'col-left' },
      h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, '콘티'), h('button', { class: 'btn small', onclick: () => { fill({}); empty(); history.replaceState(null, '', '#create'); inputs.name.focus(); } }, '새로 쓰기')), form, step.el),
      h('section', { class: 'card' }, h('h2', {}, '작업 기록'), jobs)),
    h('div', { class: 'col-right' }, right)));
  empty();
  listJobs();
  if (select) tryApi(() => api.get(`/api/jobs/${encodeURIComponent(select)}`)).then((j) => j?.attempts?.length && show(j));
}
