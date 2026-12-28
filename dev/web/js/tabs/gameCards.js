// 게임 카드 탭: 능력치와 그림 연결, 콘티로 그림 만들기
import { h, toast } from '../ui.js';
import { api, tryApi } from '../api.js';
import { fill, loadGame, sel, num, field, KINDS } from '../gameKit.js';
import { describe } from '/site/js/game/battle/describe.js';

const OPS = { hit: '피해', prick: '막 무시 피해', hitBack: '뒤 캐릭터 피해', guard: '막', heat: '열기', cool: '열기 모두 씀', scorch: '그을음', tangle: '얽힘', mend: '체력 회복', recoil: '나도 피해', draw: '카드 뽑기', energy: '기력 얻기', swap: '교대', pull: '상대 교대', toss: '상대 손패 버리기' };
const PLAIN = ['cool', 'swap', 'pull'];
const OF = { heat: '열기', guard: '막', guard2: '막 2', foeTangle: '상대 얽힘', hurt: '체력 절반 이하', hand: '손패' };
export const FOR_GAME = 'cardstudio.forGame'; // 이 콘티로 그리는 중인 게임 카드

export function gameCardsTab(root, { select }) {
  let g;
  let filter = { cls: '', kind: '', art: '', word: '' };
  const list = h('div', { class: 'card-grid' });
  const right = h('section', { class: 'card' });
  const count = h('p', { class: 'muted small' });

  function paintList(current) {
    const items = g.cards.filter((c) => (!filter.cls || (c.cls ?? 'common') === filter.cls) && (!filter.kind || c.kind === filter.kind) && (!filter.art || (filter.art === 'none') === !c.art) && c.name.includes(filter.word));
    count.textContent = `${items.length}장 · 그림이 없는 카드 ${g.cards.filter((c) => !c.art).length}장 (게임에서는 파일명 글자로 나와요. 일괄 생성 탭에서 한꺼번에 그릴 수 있어요)`;
    list.replaceChildren(...items.map((c) => h('button', { class: ['card-pick', c.id === current && 'active'], onclick: () => open(c.id) }, h('img', { src: g.artOf(c.id).thumb, loading: 'lazy', alt: '' }), h('b', {}, c.name), h('span', { class: 'muted' }, `${KINDS[c.kind]} · ${c.tier}${c.art ? '' : ' · 그림 없음'}`))));
  }

  function open(id) {
    const c = structuredClone(g.cards.find((x) => x.id === id));
    history.replaceState(null, '', `#gamecards/${id}`);
    paintList(id);
    const effects = () => (c.kind === 'character' ? c.ability.effects : c.effects);
    const text = h('p', { class: 'note' });
    const rows = h('div', { class: 'stack' });
    const say = () => {
      try {
        text.textContent = `게임에 나오는 설명: ${describe(c)}`;
      } catch {
        text.textContent = '효과의 빈칸을 채워 주세요';
      }
    };
    const paintRows = () => {
      rows.replaceChildren(...effects().map((e, i) => {
        const extra = (key, part, label) => [sel([['', `${label} 없음`], ...Object.entries(OF).filter(([k]) => key === 'if' || k !== 'hurt').map(([k, v]) => [k, key === 'per' ? `${v}마다 더하기` : `${v}일 때만`])], e[key]?.of ?? '', (v) => {
          if (v) e[key] = { of: v, [part]: e[key]?.[part] ?? 1 };
          else delete e[key];
          paintRows();
        }), e[key] && !(key === 'if' && e.if.of === 'hurt') && num(e[key][part], (v) => ((e[key][part] = v), say()), { class: 'tiny-input', 'aria-label': `${label} 값` })];
        return h('div', { class: 'row wrap effect-row' },
          sel(Object.entries(OPS), e.op, (v) => { e.op = v; if (PLAIN.includes(v)) { delete e.n; delete e.per; } else e.n ??= 1; if (v !== 'hit') delete e.times; paintRows(); }),
          !PLAIN.includes(e.op) && num(e.n, (v) => ((e.n = v), say()), { class: 'tiny-input', 'aria-label': '크기' }),
          e.op === 'hit' && [num(e.times ?? 1, (v) => ((e.times = v), say()), { class: 'tiny-input', 'aria-label': '횟수' }), '번'],
          !PLAIN.includes(e.op) && extra('per', 'n', '늘어남'), extra('if', 'min', '조건'),
          h('button', { class: 'btn tiny', disabled: effects().length < 2, onclick: () => (effects().splice(i, 1), paintRows()) }, '빼기'));
      }), h('button', { class: 'btn small', disabled: effects().length > 4, onclick: () => (effects().push({ op: 'hit', n: 1 }), paintRows()) }, '효과 더하기'));
      say();
    };
    paintRows();
    const art = h('img', { class: 'art-now', src: g.artOf(id).thumb, alt: '지금 그림' });
    const conti = h('textarea', { rows: 3, oninput: () => (c.conti = conti.value) }, c.conti ?? '');
    const draw = () => {
      // 카드 만들기 탭에 콘티를 채워 두고 이동. 승인하면 이 카드에 이어짐
      const person = c.kind === 'character' ? c.conti : '';
      localStorage.setItem('cardstudio.draft', JSON.stringify({ name: c.name, person, scene: c.conti, composition: '', mood: '', extra: '' }));
      localStorage.setItem(FOR_GAME, JSON.stringify({ id: c.id, name: c.name }));
      location.hash = '#create';
    };
    fill(right, 
      h('h2', {}, c.name, ' ', h('span', { class: 'muted small' }, `${c.id} · ${KINDS[c.kind]}`)),
      h('div', { class: 'edit-grid' }, art, h('div', {},
        field('이름', h('input', { value: c.name, maxlength: 30, oninput: (e) => (c.name = e.target.value) })),
        h('div', { class: 'grid3 even' },
          c.kind !== 'common' && field('직업', sel(g.classes.map((x) => [x.key, x.name]), c.cls, (v) => (c.cls = v))),
          field('등급', sel(['C', 'B', 'A', 'S'].map((t) => [t, t]), c.tier, (v) => (c.tier = v))),
          c.kind === 'character' ? field('체력', num(c.hp, (v) => (c.hp = v))) : field('기력', num(c.cost, (v) => (c.cost = v))),
          field('기본 가격', num(c.base, (v) => (c.base = v)))),
        field('연결한 그림', sel([['', '없음 (파일명으로 표시)'], ...g.arts.map((a) => [a.id, `${a.name} (${a.id})`])], c.art ?? '', (v) => {
          c.art = v || null;
          const a = g.arts.find((x) => x.id === v);
          if (a) art.src = a.thumb;
        })))),
      h('h3', {}, c.kind === 'character' ? '고유 능력' : '효과'),
      c.kind === 'character' && field('나오는 때', sel([['turnStart', '내 차례가 시작될 때'], ['swapIn', '앞으로 나올 때 (한 턴에 한 번)']], c.ability.when, (v) => ((c.ability.when = v), say()))),
      rows, text,
      h('h3', {}, '콘티'), conti,
      h('div', { class: 'row wrap' }, h('button', { class: 'btn primary', onclick: save }, '저장'), h('button', { class: 'btn', disabled: !c.conti, onclick: draw }, '이 콘티로 그림 만들기')),
      h('p', { class: 'muted small' }, '저장한 값은 배포 탭에서 내보내면 게임에 들어가요. 능력치를 바꾸면 dev/tools/battle_sim.mjs로 직업별 승률을 다시 확인해 주세요.'));
    async function save() {
      const r = await tryApi(() => api.put(`/api/game/cards/${id}`, c));
      if (!r) return;
      toast('저장했어요', 'success');
      g = await loadGame();
      open(id);
    }
  }

  const pick = (key, options) => sel(options, '', (v) => ((filter[key] = v), paintList()));
  tryApi(loadGame).then((r) => {
    if (!r) return;
    g = r;
    root.append(h('div', { class: 'two-col' },
      h('div', { class: 'col-left' }, h('section', { class: 'card' }, h('h2', {}, '게임 카드'),
        h('div', { class: 'row wrap filters' }, pick('cls', [['', '모든 직업'], ...g.classes.map((c) => [c.key, c.name]), ['common', '공용']]), pick('kind', [['', '모든 종류'], ...Object.entries(KINDS)]), pick('art', [['', '그림 전체'], ['none', '그림 없음'], ['has', '그림 있음']]), h('input', { placeholder: '이름', class: 'small-input', oninput: (e) => ((filter.word = e.target.value.trim()), paintList()) })), count, list)),
      h('div', { class: 'col-right' }, right)));
    right.append(h('div', { class: 'empty' }, '왼쪽에서 카드를 고르세요.'));
    if (select && g.cards.some((c) => c.id === select)) open(select);
    else paintList();
  });
}
