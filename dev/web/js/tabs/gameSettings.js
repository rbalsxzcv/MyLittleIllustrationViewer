// 게임 설정 탭: 빚과 만기. 예상 금액은 게임이 쓰는 계산 함수를 그대로 불러다 씀
import { h, toast, confirmBox } from '../ui.js';
import { api, tryApi } from '../api.js';
import { loadGame, num, gamePreview, previewScenes } from '../gameKit.js';
import { scenarios } from '/site/js/game/rules/debt.js';

const FIELDS = [
  ['principal', '초기 원금', '원', '사채업자에게 빌린 돈'],
  ['startMoney', '시작 자금', '원', '첫날 가진 돈'],
  ['deadline', '만기일', '일째', '이날 밤까지 모두 갚아야 해요 (7~365)'],
  ['cycle', '이자 청구 주기', '일마다', '1에서 만기일까지'],
  ['rate', '주기당 이자율', '%', '0~100. 남은 원금에만 붙어요'],
  ['penalty', '미납 이자 배율', '배', '1~5. 못 낸 이자에 곱해 원금에 더해요'],
];
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

export function gameSettingsTab(root) {
  let g;
  let values;
  let extra = 1000000;
  let clean = false;
  let turn = 0;
  const form = h('div');
  const table = h('div');
  const late = h('div');
  const errors = {};
  const saveBtn = h('button', { class: 'btn primary', onclick: save }, '저장');
  const playBtn = h('button', { class: 'btn', onclick: play }, '이 값으로 시험 플레이');
  const preview = gamePreview();
  preview.el.hidden = true;

  async function check() {
    const mine = ++turn;
    const r = await api.post('/api/game/settings/check', values).catch(() => null);
    if (!r || mine !== turn) return;
    clean = !Object.keys(r.problems).length;
    for (const [k] of FIELDS) errors[k].textContent = r.problems[k] ?? '';
    saveBtn.disabled = playBtn.disabled = !clean;
    late.replaceChildren(r.late.length ? h('div', { class: 'note' }, h('b', {}, `이 만기로는 나올 수 없는 이벤트 ${r.late.length}개`), h('ul', {}, r.late.map((e) => h('li', {}, h('a', { href: `#events/${e.id}` }, e.title), ` (${e.day}일째${e.status === 'draft' ? ', 초안' : ''})`)))) : '');
    if (!clean) return table.replaceChildren(h('p', { class: 'muted' }, '값을 고치면 예상 금액을 보여 줘요.'));
    const s = scenarios(values, Math.max(0, extra || 0));
    const rows = [['한 푼도 안 갚으면', s.nothing], ['이자일마다 이자만 내면', s.interest], ['이자일마다 이자와 원금을 더 내면', s.extra]];
    table.replaceChildren(h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['갚는 방법', '만기일에 남은 돈', '모두 합쳐 낼 돈'].map((x) => h('th', {}, x)))), h('tbody', {}, rows.map(([name, r2]) => h('tr', {}, h('td', {}, name), h('td', {}, won(r2.due)), h('td', {}, won(r2.total)))))));
  }

  function paint() {
    form.replaceChildren(...FIELDS.map(([k, label, unit, hint]) => {
      errors[k] = h('span', { class: 'error small', role: 'alert' });
      return h('label', { class: 'field' }, label, h('span', { class: 'row' }, num(values[k], (v) => ((values[k] = v), check()), { name: k, class: 'small-input' }), unit), h('span', { class: 'muted small' }, hint), errors[k]);
    }));
    check();
  }
  async function save() {
    const r = await tryApi(() => api.put('/api/game/settings', values));
    if (!r) return;
    g.settings = r;
    toast('저장했어요. 배포 탭에서 내보내면 게임에 들어가요. 하던 게임은 시작할 때의 값을 그대로 써요', 'success', 6000);
  }
  function play() {
    preview.el.hidden = false;
    preview.send({ type: 'play', settings: values, scenes: previewScenes(g) });
    preview.el.scrollIntoView({ block: 'nearest' });
  }
  async function reset() {
    if (!(await confirmBox('기본값으로 되돌릴까요?', '저장을 눌러야 파일에 반영돼요.'))) return;
    values = { ...g.defaults };
    paint();
  }

  root.append(h('div', { class: 'two-col' },
    h('div', { class: 'col-left' }, h('section', { class: 'card' }, h('h2', {}, '빚과 만기'), form, late, h('div', { class: 'row wrap' }, saveBtn, h('button', { class: 'btn', onclick: reset }, '기본값으로'), playBtn))),
    h('div', { class: 'col-right' },
      h('section', { class: 'card' }, h('h2', {}, '예상 금액'), h('p', { class: 'muted small' }, '저장하기 전 값으로 바로 계산해요. 게임과 같은 계산식이에요.'), h('label', { class: 'inline' }, '이자일마다 원금을 더 갚는 돈', num(extra, (v) => ((extra = v), check()), { class: 'small-input', name: 'extra' }), '원'), table),
      preview.el)));
  tryApi(loadGame).then((r) => {
    if (!r) return;
    g = r;
    values = { ...g.settings };
    paint();
  });
}
