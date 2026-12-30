// 이벤트 탭: 목록과 일정표 → 고치기(대사와 선택지) → 실제 게임 화면으로 미리 보기
import { h, toast, confirmBox } from '../ui.js';
import { api, tryApi } from '../api.js';
import { fill, loadGame, sel, num, field, cardButton, finishPicker, gamePreview, previewScenes, PHASES } from '../gameKit.js';
import { MOODS } from './scenes.js';

const TRIGGERS = { day: '날짜가 되면', foil_success: '포일 작업에 성공하면', foil_fail: '포일 작업에 실패하면', foil_count: '포일 작업을 하면', card_gained: '카드를 얻으면', card_sold: '카드를 팔면', tournament: '대회가 끝나면', interest_paid: '이자를 내면', interest_missed: '이자를 못 내면', money: '가진 돈이 바뀌면', suspicion: '의심이 바뀌면', reputation: '평판이 바뀌면', flag: '표시가 바뀌면', choice: '다른 이벤트에서 고르면' };
const COUNTED = ['foil_success', 'foil_fail', 'foil_count', 'card_gained', 'card_sold', 'interest_paid', 'interest_missed'];
const WHEN = { same_day: '그날', next_day: '다음 날', days_later: '며칠 뒤', fixed_day: '정해진 날', before_deadline: '만기 며칠 전' };
const STATS = { money: '가진 돈', debt: '남은 빚', suspicion: '의심', reputation: '평판', day: '날짜', days_left: '만기까지 남은 날', foils: '포일 작업 수', foil_success: '성공한 작업 수', foil_fail: '실패한 작업 수', wins: '대회 우승 수', interest_missed: '못 낸 이자 횟수' };
const COMPARE = { '>=': '이상', '<=': '이하', '>': '초과', '<': '미만', '==': '같음', '!=': '다름' };
const EFFECTS = { money: '돈', debt: '빚', suspicion: '의심', reputation: '평판', card: '카드 주기', lose_card: '카드 빼앗기', tool: '도구 한 단계 올리기', job: '포일 의뢰 넣기', flag: '표시 바꾸기', schedule: '다른 이벤트 예약', ending: '결말로 끝내기' };
const POSITIONS = { '': '자동', left: '왼쪽', center: '가운데', right: '오른쪽' };
const TOKENS = { '{debt}': '남은 빚', '{money}': '가진 돈', '{day}': '오늘 날짜', '{days_left}': '만기까지 남은 날', '{deadline}': '만기일', '{cycle}': '이자 주기', '{rate}': '이자율', '{penalty}': '미납 배율' };

const isFixed = (e) => ['fixed_day', 'before_deadline'].includes(e.schedule.when);
const pairs = Object.entries;

export function eventsTab(root, { select }) {
  let g;
  let ev = null; // 고치는 중인 이벤트 (저장 전)
  let saved = '';
  let word = '';
  let checkTurn = 0;
  let problems = [];
  const test = { day: 1, money: 400000, debt: 5000000, suspicion: 0, reputation: 10, flags: '' };
  const listBox = h('div', { class: 'event-list' });
  const timeline = h('div');
  const editor = h('section', { class: 'card' });
  const side = h('div', { class: 'preview-side' });
  const problemBox = h('div');
  const nodeBox = h('div', { class: 'node-list' });
  const played = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const saveBar = h('div', { class: 'row wrap' });
  const preview = gamePreview((m) => {
    for (const el of nodeBox.children) el.classList.toggle('is-playing', el.dataset.node === m.node);
    played.textContent = m.done ? `장면 끝. 돈 ${Math.round(m.money).toLocaleString('ko-KR')}원 · 빚 ${Math.round(m.debt).toLocaleString('ko-KR')}원 · 의심 ${Math.round(m.suspicion)} · 평판 ${Math.round(m.reputation)}` : '';
  });
  const dirty = () => ev && JSON.stringify(ev) !== saved;
  const leave = (e) => {
    if (!root.isConnected) return removeEventListener('beforeunload', leave);
    if (dirty()) e.preventDefault();
  };
  addEventListener('beforeunload', leave);

  // ── 목록과 일정표 ──
  const dayOf = (e) => (e.schedule.when === 'fixed_day' ? e.schedule.day : g.settings.deadline - e.schedule.days);
  const whenText = (e) => {
    const s = e.schedule;
    const at = { same_day: '그날', next_day: '다음 날', days_later: `${s.days}일 뒤`, fixed_day: `${s.day}일째`, before_deadline: `만기 ${s.days}일 전` }[s.when];
    return isFixed(e) ? `${at} ${PHASES[s.phase]}` : `${TRIGGERS[e.trigger.type]} → ${at} ${PHASES[s.phase]}`;
  };
  const chip = (e) => h('span', { class: ['chip', e.status === 'public' ? 'ok' : 'warn'] }, e.status === 'public' ? '공개' : '초안');
  function paintList() {
    const list = g.events.filter((e) => `${e.title} ${e.note ?? ''} ${JSON.stringify(e.nodes)}`.includes(word));
    listBox.replaceChildren(...list.map((e) => h('button', { class: ['event-row', e.id === ev?.id && 'active'], onclick: () => open(e.id) }, h('b', {}, e.title), chip(e), h('span', { class: 'muted small' }, whenText(e)))));
    if (!list.length) listBox.append(h('p', { class: 'muted' }, '찾는 이벤트가 없어요.'));
    const end = g.settings.deadline;
    const fixed = g.events.filter(isFixed).sort((a, b) => dayOf(a) - dayOf(b));
    const marks = [];
    for (let d = g.settings.cycle; d <= end; d += g.settings.cycle) marks.push(d);
    const at = (d) => `${((Math.min(end, Math.max(1, d)) - 1) / Math.max(1, end - 1)) * 100}%`;
    timeline.replaceChildren(
      h('div', { class: 'timeline', role: 'img', 'aria-label': `1일째부터 ${end}일째까지` },
        marks.map((d) => h('span', { class: 'tick', style: { left: at(d) } }, `${d}일 이자`)),
        fixed.map((e, i) => h('button', { class: ['pin', e.status !== 'public' && 'draft', e.id === ev?.id && 'active'], style: { left: at(dayOf(e)), top: `${(i % 3) * 26}px` }, title: `${whenText(e)} · ${e.title}`, onclick: () => open(e.id) }, `${dayOf(e)}일`))),
      h('p', { class: 'muted small' }, `날짜가 정해진 이벤트 ${fixed.length}개. 나머지 ${g.events.length - fixed.length}개는 조건이 맞을 때 나와요: `, g.events.filter((e) => !isFixed(e)).map((e, i) => [i ? ', ' : '', h('a', { href: `#events/${e.id}`, onclick: (x) => (x.preventDefault(), open(e.id)) }, e.title)])));
  }

  async function open(id) {
    if (dirty() && !(await confirmBox('저장하지 않은 내용이 있어요', '버리고 다른 이벤트를 열까요?', { ok: '버리고 열기' }))) return;
    const e = g.events.find((x) => x.id === id);
    if (!e) return;
    ev = structuredClone(e);
    saved = JSON.stringify(ev);
    history.replaceState(null, '', `#events/${id}`);
    test.day = isFixed(ev) ? Math.max(1, dayOf(ev)) : test.day;
    paintList();
    paint();
  }
  async function create(copyOf) {
    const e = await tryApi(() => api.post('/api/game/events', copyOf ? { copyOf } : {}));
    if (!e) return;
    g.events.push(e);
    ev = null;
    open(e.id);
  }
  async function remove() {
    if (!(await confirmBox('이벤트를 지울까요?', `'${ev.title}'을(를) dev/trash로 옮겨요. 번호 ${ev.id}는 다시 쓰지 않아요.`, { ok: '지우기', danger: true }))) return;
    if (!(await tryApi(() => api.del(`/api/game/events/${ev.id}`)))) return;
    g.events = g.events.filter((e) => e.id !== ev.id);
    ev = null;
    history.replaceState(null, '', '#events');
    fill(editor, h('div', { class: 'empty' }, '이벤트를 고르세요.'));
    side.hidden = true;
    paintList();
  }
  async function save(status = ev.status) {
    const r = await tryApi(() => api.put(`/api/game/events/${ev.id}`, { ...ev, status }));
    if (!r) return;
    g.events = g.events.map((e) => (e.id === r.event.id ? r.event : e));
    ev = structuredClone(r.event);
    saved = JSON.stringify(ev);
    toast(status === 'public' ? '저장했어요. 배포 탭에서 내보내면 게임에 들어가요' : '초안으로 저장했어요', 'success');
    paintList();
    paint();
  }

  // ── 조건: {all:[…]} 또는 {any:[…]} ──
  function conditions(get, set) {
    const box = h('div', { class: 'stack cond' });
    const read = () => {
      const c = get();
      if (!c) return { key: 'all', items: [] };
      if (c.all || c.any) return { key: c.any ? 'any' : 'all', items: c.any ?? c.all };
      return { key: 'all', items: [c] };
    };
    const write = (key, items) => {
      set(items.length ? { [key]: items } : null);
      draw();
      changed();
    };
    const draw = () => {
      const { key, items } = read();
      const kindOf = (c) => ('flag' in c ? 'flag' : 'seen' in c ? 'seen' : 'stat');
      fill(box, ...(items.length > 1 ? [sel([['all', '모두 맞을 때'], ['any', '하나라도 맞을 때']], key, (k) => write(k, items))] : []),
        ...items.map((c, i) => {
          const put = (x) => write(key, items.map((y, j) => (j === i ? x : y)));
          const quiet = (part) => { Object.assign(c, part); set({ [key]: items }); changed(); };
          return h('div', { class: 'row wrap' },
            sel([['stat', '값'], ['flag', '표시'], ['seen', '본 이벤트']], kindOf(c), (k) => put(k === 'stat' ? { stat: 'money', op: '>=', value: 0 } : k === 'flag' ? { flag: '', value: true } : { seen: g.events[0].id, value: true })),
            kindOf(c) === 'stat' && [sel(pairs(STATS), c.stat, (v) => quiet({ stat: v })), num(c.value, (v) => quiet({ value: v }), { class: 'num-input' }), sel(pairs(COMPARE), c.op, (v) => quiet({ op: v }))],
            kindOf(c) === 'flag' && [flagInput(c.flag, (v) => quiet({ flag: v })), sel([['true', '켜짐'], ['false', '꺼짐']], String(c.value ?? true), (v) => quiet({ value: v === 'true' }))],
            kindOf(c) === 'seen' && [eventSelect(c.seen, (v) => quiet({ seen: v })), sel([['true', '봤음'], ['false', '안 봤음']], String(c.value ?? true), (v) => quiet({ value: v === 'true' }))],
            h('button', { class: 'btn tiny', type: 'button', 'aria-label': '조건 빼기', onclick: () => write(key, items.filter((_, j) => j !== i)) }, '빼기'));
        }),
        h('button', { class: 'btn tiny', type: 'button', onclick: () => write(key, [...items, { stat: 'money', op: '>=', value: 0 }]) }, '조건 더하기'));
    };
    draw();
    return box;
  }
  const eventSelect = (value, on) => sel(g.events.map((e) => [e.id, e.title]), value, on);
  const flagInput = (value, on) => h('input', { value: value ?? '', placeholder: '예: took_first', class: 'small-input', list: 'flags', oninput: (e) => on(e.target.value.trim()) });

  // ── 선택 결과 ──
  function effects(o) {
    const box = h('div', { class: 'stack' });
    const START = { money: { value: 10000 }, debt: { value: -100000 }, suspicion: { value: 5 }, reputation: { value: 2 }, card: () => ({ card: g.cards[0].id, finish: {}, genuine: true }), lose_card: () => ({ card: g.cards[0].id }), tool: () => ({ key: g.tools[0].key }), job: () => ({ card: g.cards[0].id, finish: { [g.axes[0].key]: g.axes[0].levels.find((l) => l.tasks?.length).key }, days: 3 }), flag: { key: '', value: true }, schedule: () => ({ event: g.events[0].id, days: 1 }), ending: { title: '', text: '' } };
    const draw = () => {
      fill(box, ...(o.effects ?? []).map((x, i) => {
        const put = (part) => { Object.assign(x, part); changed(); };
        const again = (part) => { put(part); draw(); };
        const body = {
          card: () => [cardButton(g, x.card, (id) => again({ card: id })), sel([['true', '진짜'], ['false', '가짜']], String(x.genuine !== false), (v) => put({ genuine: v === 'true' })), finishPicker(g, x.finish, x.card, (f) => again({ finish: f }))],
          lose_card: () => cardButton(g, x.card, (id) => again({ card: id })),
          tool: () => sel(g.tools.map((t) => [t.key, t.name]), x.key, (v) => put({ key: v })),
          job: () => [cardButton(g, x.card, (id) => again({ card: id })), field('받을 돈 (비우면 자동)', num(x.fee, (v) => put({ fee: v ?? undefined }), { class: 'num-input' })), field('기한 (일)', num(x.days, (v) => put({ days: v }), { class: 'tiny-input' })), finishPicker(g, x.finish, x.card, (f) => again({ finish: f }))],
          flag: () => [flagInput(x.key, (v) => put({ key: v })), sel([['true', '켜기'], ['false', '끄기']], String(x.value ?? true), (v) => put({ value: v === 'true' }))],
          schedule: () => [eventSelect(x.event, (v) => put({ event: v })), num(x.days, (v) => put({ days: v ?? 0 }), { class: 'tiny-input', min: 0 }), '일 뒤'],
          ending: () => h('div', { class: 'grow' }, field('결말 제목', h('input', { value: x.title ?? '', maxlength: 40, oninput: (e) => put({ title: e.target.value }) })), field('결말 글', h('textarea', { rows: 3, oninput: (e) => put({ text: e.target.value }) }, x.text ?? ''))),
        }[x.type] ?? (() => [num(x.value, (v) => put({ value: v }), { class: 'num-input' }), h('span', { class: 'muted small' }, '빼려면 −를 붙여요')]);
        return h('div', { class: 'row wrap effect-row' }, sel(pairs(EFFECTS), x.type, (t) => { const s = START[t]; o.effects[i] = { type: t, ...(typeof s === 'function' ? s() : s) }; changed(); draw(); }), body(), h('button', { class: 'btn tiny', type: 'button', onclick: () => { o.effects.splice(i, 1); changed(); draw(); } }, '빼기'));
      }), h('button', { class: 'btn tiny', type: 'button', onclick: () => { (o.effects ??= []).push({ type: 'money', value: 10000 }); changed(); draw(); } }, '결과 더하기'));
    };
    draw();
    return box;
  }

  // ── 대사와 선택지: 화면의 순서가 곧 칸의 순서. '바로 아래 칸'으로 이어 둔 것은 순서를 바꿔도 따라감 ──
  const order = () => Object.keys(ev.nodes).filter((k) => ev.nodes[k].type !== 'end');
  const endKey = () => Object.keys(ev.nodes).find((k) => ev.nodes[k].type === 'end') ?? (ev.nodes.end = { type: 'end' }, 'end');
  const links = (n) => (n.type === 'line' ? [n] : n.options);
  function rearrange(change) {
    const before = order();
    const below = new Map(before.map((k, i) => [k, before[i + 1] ?? endKey()]));
    const auto = [];
    for (const k of before) links(ev.nodes[k]).forEach((l) => l.next === below.get(k) && auto.push([k, l]));
    const wasFirst = ev.start === before[0];
    const { keys, gone } = change(before);
    const end = endKey();
    const next = new Map(keys.map((k, i) => [k, keys[i + 1] ?? end]));
    for (const [k, l] of auto) if (next.has(k)) l.next = next.get(k);
    if (gone) for (const k of keys) for (const l of links(ev.nodes[k])) if (l.next === gone) l.next = below.get(gone);
    const nodes = Object.fromEntries(keys.map((k) => [k, ev.nodes[k]]));
    for (const [k, n] of pairs(ev.nodes)) if (n.type === 'end') nodes[k] = n;
    ev.nodes = nodes;
    if (wasFirst || !nodes[ev.start]) ev.start = keys[0] ?? end;
    paintNodes();
    changed();
  }
  const move = (k, d) => rearrange((keys) => {
    const i = keys.indexOf(k);
    const out = [...keys];
    out.splice(i, 1);
    out.splice(i + d, 0, k);
    return { keys: out };
  });
  function add(type, after) {
    let n = 1;
    while (ev.nodes[`n${n}`]) n++;
    const key = `n${n}`;
    rearrange((keys) => {
      const i = after ? keys.indexOf(after) + 1 : keys.length;
      const last = ev.nodes[keys[i - 1]];
      const next = keys[i] ?? endKey();
      ev.nodes[key] = type === 'line' ? { type, speaker: last?.speaker ?? 'regular', expression: 'normal', text: '', next } : { type, options: [{ text: '', next, effects: [] }, { text: '', next, effects: [] }] };
      const out = [...keys];
      out.splice(i, 0, key);
      return { keys: out };
    });
    nodeBox.querySelector(`[data-node="${key}"] :is(textarea, .option input)`)?.focus();
  }
  const labelOf = (k, keys) => (ev.nodes[k]?.type === 'end' ? '장면 끝' : keys.includes(k) ? `${keys.indexOf(k) + 1}. ${ev.nodes[k].type === 'line' ? ev.nodes[k].text.slice(0, 14) || '(빈 대사)' : '선택지'}` : '끊어짐');
  const nextSelect = (l, keys) => {
    const known = [...keys, endKey()];
    const all = known.includes(l.next) ? known : [l.next, ...known];
    return h('label', { class: 'inline small' }, '다음', sel(all.map((k) => [k, labelOf(k, keys)]), l.next, (v) => ((l.next = v), changed())));
  };
  function paintNodes() {
    const keys = order();
    const people = g.scenes.characters.map((c) => [c.id, c.name || '해설 (이름 없음)']);
    const places = [['', '바꾸지 않음'], ...g.scenes.backgrounds.map((b) => [b.id, b.name])];
    fill(nodeBox, ...keys.map((k, i) => {
      const n = ev.nodes[k];
      const put = (o, part) => { Object.assign(o, part); changed(); };
      const text = n.type === 'line' && h('textarea', { rows: 2, placeholder: '대사', oninput: () => put(n, { text: text.value }) }, n.text);
      const body = n.type === 'line'
        ? [h('div', { class: 'row wrap' }, sel(people, n.speaker, (v) => put(n, { speaker: v })), sel(pairs(MOODS), n.expression ?? 'normal', (v) => put(n, { expression: v })), sel(pairs(POSITIONS).map(([v, l]) => [v, `위치: ${l}`]), n.position ?? '', (v) => { if (v) n.position = v; else delete n.position; changed(); }),
            sel([['', '숫자 넣기…'], ...pairs(TOKENS)], '', (v) => { if (!v) return; text.setRangeText(v, text.selectionStart, text.selectionEnd, 'end'); put(n, { text: text.value }); text.focus(); })), text, nextSelect(n, keys)]
        : [n.options.map((o, j) => h('div', { class: 'option' },
            h('div', { class: 'row' }, h('input', { value: o.text, placeholder: `선택지 ${j + 1}`, class: 'grow', maxlength: 60, oninput: (e) => put(o, { text: e.target.value }) }), h('button', { class: 'btn tiny', type: 'button', disabled: !j, 'aria-label': '위로', onclick: () => { n.options.splice(j - 1, 0, ...n.options.splice(j, 1)); changed(); paintNodes(); } }, '↑'), h('button', { class: 'btn tiny', type: 'button', disabled: n.options.length < 2, onclick: () => { n.options.splice(j, 1); changed(); paintNodes(); } }, '빼기')),
            h('details', { open: !!o.if }, h('summary', {}, '보일 조건'), conditions(() => o.if, (c) => { if (c) o.if = c; else delete o.if; })),
            h('details', { open: !!o.effects?.length }, h('summary', {}, '고르면 생기는 일'), effects(o)),
            nextSelect(o, keys))), h('button', { class: 'btn small', type: 'button', disabled: n.options.length > 4, onclick: () => { n.options.push({ text: '', next: keys[i + 1] ?? endKey(), effects: [] }); changed(); paintNodes(); } }, '선택지 더하기')];
      return h('article', { class: ['node', `is-${n.type}`], dataset: { node: k } },
        h('header', { class: 'row between' }, h('b', {}, `${i + 1}. ${n.type === 'line' ? '대사' : '선택지'}${ev.start === k ? ' · 시작' : ''}`),
          h('div', { class: 'row' }, h('button', { class: 'btn tiny', type: 'button', disabled: !i, 'aria-label': '위로', onclick: () => move(k, -1) }, '↑'), h('button', { class: 'btn tiny', type: 'button', disabled: i === keys.length - 1, 'aria-label': '아래로', onclick: () => move(k, 1) }, '↓'), h('button', { class: 'btn tiny', type: 'button', disabled: keys.length < 2, onclick: () => rearrange((x) => ({ keys: x.filter((y) => y !== k), gone: k })) }, '지우기'))),
        body, h('details', { open: !!n.background }, h('summary', {}, '배경'), sel(places, n.background ?? '', (v) => { if (v) n.background = v; else delete n.background; changed(); })),
        h('ul', { class: 'issue-list error node-issues' }),
        h('div', { class: 'row insert' }, h('button', { class: 'btn tiny', type: 'button', onclick: () => add('line', k) }, '아래에 대사'), h('button', { class: 'btn tiny', type: 'button', onclick: () => add('choice', k) }, '아래에 선택지')));
    }));
    if (!keys.length) nodeBox.append(h('button', { class: 'btn', onclick: () => add('line') }, '첫 대사 쓰기'));
    paintProblems();
  }

  function paintProblems() {
    const keys = order();
    fill(problemBox, problems.length ? h('div', { class: 'note' }, h('b', {}, `공개하려면 고칠 곳 ${problems.length}개`), h('ul', { class: 'issue-list error' }, problems.map((p) => h('li', {}, p.node ? `${keys.indexOf(p.node) + 1}번 칸: ${p.text}` : p.text)))) : h('p', { class: 'ok-text' }, '문제가 없어요. 공개할 수 있어요.'));
    for (const el of nodeBox.querySelectorAll('.node')) el.querySelector('.node-issues').replaceChildren(...problems.filter((p) => p.node === el.dataset.node).map((p) => h('li', {}, p.text)));
    fill(saveBar, 
      h('button', { class: 'btn primary', disabled: ev.status === 'public' && !!problems.length, onclick: () => save() }, ev.status === 'public' ? '저장 (공개 중)' : '초안 저장'),
      ev.status === 'public' ? h('button', { class: 'btn', onclick: () => save('draft') }, '초안으로 내리기') : h('button', { class: 'btn', disabled: !!problems.length, onclick: () => save('public') }, '공개하기'),
      h('button', { class: 'btn', onclick: () => create(ev.id) }, '복사'), h('button', { class: 'btn danger-outline', onclick: remove }, '지우기'),
      dirty() && h('span', { class: 'chip warn' }, '저장 안 됨'));
  }
  let timer;
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++checkTurn;
      const r = await api.post('/api/game/events/check', ev).catch(() => null);
      if (!r || mine !== checkTurn || !ev) return;
      problems = r.problems;
      paintProblems();
    }, 250);
  }

  function paint() {
    problems = [];
    const redo = () => (paintMeta(), changed());
    const meta = h('div');
    const paintMeta = () => {
      const trig = ev.trigger;
      const put = (o) => (part) => { Object.assign(o, part); for (const k in o) if (o[k] === undefined || o[k] === '') delete o[k]; changed(); };
      const T = put(trig);
      const fixed = isFixed(ev);
      fill(meta, 
        h('h3', {}, '언제 나오나요'),
        h('div', { class: 'row wrap' }, sel([['fixed_day', '정해진 날에'], ['before_deadline', '만기 며칠 전에'], ['event', '어떤 일이 생기면']], fixed ? ev.schedule.when : 'event', (v) => {
          if (v === 'event') ev.trigger = { type: 'foil_success' };
          else ev.trigger = { type: 'day' };
          ev.schedule = v === 'fixed_day' ? { when: v, day: 5, phase: ev.schedule.phase } : v === 'before_deadline' ? { when: v, days: 10, phase: ev.schedule.phase } : { when: 'next_day', phase: ev.schedule.phase };
          redo();
        }),
        ev.schedule.when === 'fixed_day' && [num(ev.schedule.day, (v) => ((ev.schedule.day = v), changed()), { class: 'tiny-input', name: 'day' }), '일째'],
        ev.schedule.when === 'before_deadline' && ['만기', num(ev.schedule.days, (v) => ((ev.schedule.days = v), changed()), { class: 'tiny-input', name: 'days' }), '일 전'],
        fixed && sel(pairs(PHASES), ev.schedule.phase, (v) => ((ev.schedule.phase = v), changed()))),
        !fixed && h('div', { class: 'row wrap' },
          sel(pairs(TRIGGERS), trig.type, (v) => { ev.trigger = { type: v, ...(['money', 'suspicion', 'reputation'].includes(v) ? { op: '>=', value: 50 } : v === 'flag' ? { key: '', value: true } : v === 'choice' ? { event: g.events[0].id } : {}) }; redo(); }),
          COUNTED.includes(trig.type) && [num(trig.count, (v) => T({ count: v ?? undefined }), { class: 'tiny-input', placeholder: '매번' }), '번째에'],
          ['foil_success', 'foil_fail', 'foil_count', 'card_gained', 'card_sold'].includes(trig.type) && sel([['', '어떤 카드든'], ...g.cards.map((c) => [c.id, c.name])], trig.card ?? '', (v) => T({ card: v })),
          trig.type === 'tournament' && [sel([['', '결과 상관없이'], ['win', '우승하면'], ['lose', '우승하지 못하면']], trig.result ?? '', (v) => T({ result: v })), sel([['', '모든 대회'], ...g.tournaments.map((x) => [x.key, x.name])], trig.tier ?? '', (v) => T({ tier: v }))],
          ['money', 'suspicion', 'reputation'].includes(trig.type) && [num(trig.value, (v) => T({ value: v }), { class: 'num-input' }), sel(pairs(COMPARE), trig.op, (v) => T({ op: v })), '이(가) 되는 순간'],
          trig.type === 'flag' && [flagInput(trig.key, (v) => T({ key: v })), sel([['true', '켜지면'], ['false', '꺼지면']], String(trig.value ?? true), (v) => ((trig.value = v === 'true'), changed()))],
          trig.type === 'choice' && choiceTrigger(trig, T, redo)),
        !fixed && h('div', { class: 'row wrap' }, '→', sel(['same_day', 'next_day', 'days_later'].map((k) => [k, WHEN[k]]), ev.schedule.when, (v) => { ev.schedule = { when: v, phase: ev.schedule.phase, ...(v === 'days_later' ? { days: 3 } : {}) }; redo(); }), ev.schedule.when === 'days_later' && [num(ev.schedule.days, (v) => ((ev.schedule.days = v), changed()), { class: 'tiny-input' }), '일 뒤'], sel(pairs(PHASES), ev.schedule.phase, (v) => ((ev.schedule.phase = v), changed()))),
        field('더 필요한 조건', conditions(() => ev.conditions, (c) => (ev.conditions = c ?? { all: [] }))),
        h('div', { class: 'row wrap' }, h('label', { class: 'inline' }, '반복', sel([['once', '한 번만'], ['always', '매번']], ev.repeat, (v) => ((ev.repeat = v), changed()))), h('label', { class: 'inline' }, '우선순위', num(ev.priority, (v) => ((ev.priority = v ?? 0), changed()), { class: 'tiny-input' })), h('span', { class: 'muted small' }, '한 시간대에 최대 2개. 넘치면 우선순위가 낮은 것이 다음 날로 밀려요')));
    };
    paintMeta();
    fill(editor, 
      h('div', { class: 'row between' }, h('h2', {}, ev.id), chip(ev)),
      field('제목', h('input', { value: ev.title, maxlength: 60, name: 'title', oninput: (e) => ((ev.title = e.target.value), changed()) })),
      field('메모 (게임에 나오지 않고 내보내지 않아요)', h('textarea', { rows: 2, oninput: (e) => ((ev.note = e.target.value), changed()) }, ev.note ?? '')),
      meta, h('h3', {}, '장면'),
      h('div', { class: 'row wrap' }, h('label', { class: 'inline' }, '배경', sel(g.scenes.backgrounds.map((b) => [b.id, b.name]), ev.background, (v) => ((ev.background = v), changed()))), h('label', { class: 'inline' }, '시작하는 칸', sel(order().map((k) => [k, labelOf(k, order())]), ev.start, (v) => ((ev.start = v), changed(), paintNodes()))), h('a', { class: 'btn small', href: '#scenes' }, '배경 · 인물 그리기')),
      nodeBox);
    side.hidden = false;
    const keep = [['day', '날짜'], ['money', '돈'], ['debt', '빚'], ['suspicion', '의심'], ['reputation', '평판']];
    fill(side, 
      h('section', { class: 'card' }, saveBar, problemBox),
      h('section', { class: 'card' }, h('h2', {}, '미리 보기'),
        h('div', { class: 'grid3 even' }, keep.map(([k, label]) => field(label, num(test[k], (v) => (test[k] = v ?? 0)))), field('켜 둘 표시 (쉼표로)', h('input', { value: test.flags, oninput: (e) => (test.flags = e.target.value) }))),
        h('button', { class: 'btn primary', onclick: play }, '이 상태로 재생'), played, preview.el));
    paintNodes();
    changed();
  }
  /** 어느 이벤트의 어느 선택지였는지 */
  function choiceTrigger(trig, T, redo) {
    const target = g.events.find((e) => e.id === trig.event);
    const list = pairs(target?.nodes ?? {}).filter(([, n]) => n.type === 'choice').flatMap(([k, n]) => n.options.map((o, i) => [`${k}/${i}`, o.text]));
    return [eventSelect(trig.event, (v) => { ev.trigger = { type: 'choice', event: v }; redo(); }), sel([['', '무엇을 고르든'], ...list], trig.node ? `${trig.node}/${trig.option}` : '', (v) => { const [node, option] = v.split('/'); T(v ? { node, option: Number(option) } : { node: undefined, option: undefined }); })];
  }
  function play() {
    const flags = Object.fromEntries(test.flags.split(',').map((x) => x.trim()).filter(Boolean).map((k) => [k, true]));
    preview.send({ type: 'event', event: ev, scenes: previewScenes(g), settings: g.settings, state: { day: test.day, money: test.money, debt: test.debt, suspicion: test.suspicion, reputation: test.reputation, flags } });
  }

  tryApi(loadGame).then((r) => {
    if (!r) return;
    g = r;
    Object.assign(test, { money: g.settings.startMoney, debt: g.settings.principal });
    const known = new Set();
    JSON.stringify(g.events, (k, v) => { if (v?.type === 'flag' && v.key) known.add(v.key); if (v?.flag) known.add(v.flag); return v; });
    side.hidden = true;
    root.append(h('datalist', { id: 'flags' }, [...known].map((k) => h('option', { value: k }))),
      h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, '일정'), h('div', { class: 'row' }, h('input', { placeholder: '제목, 메모, 대사로 찾기', oninput: (e) => ((word = e.target.value.trim()), paintList()) }), h('button', { class: 'btn primary', onclick: () => create() }, '새 이벤트'))), timeline),
      h('div', { class: 'event-cols' }, h('section', { class: 'card' }, h('h2', {}, '이벤트'), listBox, h('p', { class: 'muted small' }, '원본은 dev/game/events에 저장돼요. 배포 탭의 커밋은 site 폴더만 하므로 원본은 따로 커밋해 주세요.')), editor, side));
    editor.append(h('div', { class: 'empty' }, '이벤트를 고르거나 새로 만드세요.'));
    paintList();
    if (select && g.events.some((e) => e.id === select)) open(select);
  });
}
