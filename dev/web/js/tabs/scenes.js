// 배경 · 인물 · 버튼 카드 탭: 그림을 그려서 장면에 바로 연결
import { h, toast } from '../ui.js';
import { api, tryApi } from '../api.js';
import { promptStep } from '../promptStep.js';
import { jobPanel } from '../jobPanel.js';
import { loadGame, sel, field } from '../gameKit.js';
import { characterArt, iconArt, backdrop } from '/site/js/game/scenery.js';

const KIND = { background: '배경', character: '인물', icon: '버튼 카드' };
const HINT = {
  background: '장소, 시간대, 놓인 물건. 사람은 그리지 않아요',
  character: '외형, 의상, 표정, 있는 곳. 배경까지 그대로 큰 카드가 돼요. 있는 곳을 비우면 어울리는 곳으로 그려요',
  icon: '크게 보일 물건 하나와 배경. 사람은 그리지 않고, 글자는 게임이 붙여요',
};
export const MOODS = { normal: '보통', smile: '웃음', angry: '화남' };

export function scenesTab(root, { select }) {
  let g;
  let [kind, target] = (select || 'background').split(':');
  if (!KIND[kind]) kind = 'background';
  const left = h('div', { class: 'col-left' });
  const right = h('section', { class: 'card' });
  const items = () => g.scenes[`${kind}s`].filter((c) => c.id !== 'narrator');
  const show = (job) => right.replaceChildren(jobPanel(job, { onChange: jobs, onApproved: refresh, scene: { items: items(), target, moods: MOODS } }).el);
  const jobBox = h('div', { class: 'card-grid' });

  async function refresh() {
    g = await loadGame();
    paint();
  }
  async function jobs() {
    const list = (await tryApi(() => api.get(`/api/jobs?kind=${kind}`))) || [];
    jobBox.replaceChildren(...(list.length ? list.map((j) => h('button', { class: 'card-pick', onclick: async () => { const job = await tryApi(() => api.get(`/api/jobs/${j.id}`)); if (job?.attempts.length) show(job); } }, j.thumb && h('img', { src: `/history/${j.id}/${j.thumb}`, loading: 'lazy', alt: '' }), h('b', {}, j.name), h('span', { class: 'muted' }, j.status === 'approved' ? '승인됨' : `시도 ${j.attempts}번`))) : [h('p', { class: 'muted small' }, '아직 없어요')]));
  }

  function sceneThumb(x) {
    const d = { scenes: { backgrounds: [], characters: [], icons: [] }, url: (u) => u };
    if (kind === 'background') {
      d.scenes.backgrounds = [{ ...x, image: x.image && `/ws/scenes/${x.image}` }];
      return h('span', { class: 'scene-thumb' }, backdrop(d, x.id));
    }
    if (kind === 'icon') {
      d.scenes.icons = [{ ...x, image: x.image && `/ws/scenes/${x.image}` }];
      return h('span', { class: 'scene-thumb is-person' }, h('img', { src: iconArt(d, x.id), alt: '' }));
    }
    return h('span', { class: 'scene-thumb is-person' }, Object.keys(MOODS).map((m) => {
      d.scenes.characters = [{ ...x, images: x.images && Object.fromEntries(Object.entries(x.images).map(([k, f]) => [k, `/ws/scenes/${f}`])) }];
      return h('img', { src: characterArt(d, x.id, m), alt: MOODS[m], title: `${MOODS[m]}${x.images?.[m] ? '' : ' (그림 없음)'}` });
    }));
  }

  function paint() {
    const inputs = { name: h('input', { maxlength: 40 }), main: h('textarea', { rows: 4, placeholder: HINT[kind] }), mood: h('textarea', { rows: 2, placeholder: '조명, 색감' }) };
    const now = items().find((x) => x.id === target);
    if (now) {
      inputs.name.value = now.name;
      inputs.main.value = now.conti ?? '';
    }
    const getInput = () => {
      const main = inputs.main.value.trim();
      const name = inputs.name.value.trim();
      if (!main || !name) return toast('이름과 설명을 채워 주세요', 'error'), null;
      return { name, person: kind === 'character' ? main : '', scene: kind === 'character' ? '' : main, mood: inputs.mood.value.trim() };
    };
    const step = promptStep({ kind, getInput, generate: async (gen) => {
      const job = await tryApi(() => api.post('/api/jobs', { kind, input: getInput(), ...gen }));
      if (job) (show(job), jobs());
    } });
    const newId = h('input', { placeholder: 'id (영어 소문자)', class: 'small-input' });
    const newName = h('input', { placeholder: '이름', class: 'small-input' });
    left.replaceChildren(
      h('section', { class: 'card' }, h('div', { class: 'row' }, Object.entries(KIND).map(([k, v]) => h('button', { class: ['btn', k === kind && 'primary'], onclick: () => { kind = k; target = null; right.replaceChildren(h('div', { class: 'empty' }, '그림을 그리면 여기에서 검토해요.')); paint(); jobs(); } }, v))),
        h('div', { class: 'scene-list' }, items().map((x) => h('button', { class: ['scene-row', x.id === target && 'active'], onclick: () => ((target = x.id), paint()) }, sceneThumb(x), h('span', {}, h('b', {}, x.name), h('span', { class: 'muted small' }, x.image || x.images ? '그림 연결됨' : '그림 없음'))))),
        h('div', { class: 'row wrap' }, newId, newName, h('button', { class: 'btn small', onclick: async () => { if (await tryApi(() => api.put('/api/game/scenes', { kind, id: newId.value.trim(), name: newName.value }))) { target = newId.value.trim(); refresh(); } } }, `${KIND[kind]} 추가`))),
      h('section', { class: 'card' }, h('h2', {}, `${KIND[kind]} 그리기`), field('이름', inputs.name), field('설명', inputs.main), now && h('button', { class: 'btn small', onclick: async () => { if (await tryApi(() => api.put('/api/game/scenes', { kind, id: now.id, name: inputs.name.value, conti: inputs.main.value }))) { toast('이름과 설명을 저장했어요', 'success'); refresh(); } } }, '이름과 설명 저장'), field('분위기', inputs.mood), step.el),
      h('section', { class: 'card' }, h('h2', {}, '작업 기록'), jobBox));
  }
  root.append(h('div', { class: 'two-col' }, left, h('div', { class: 'col-right' }, right)));
  right.append(h('div', { class: 'empty' }, '그림을 그리면 여기에서 검토하고, 승인하면 장면에 바로 연결돼요.'));
  refresh().then(jobs);
}
