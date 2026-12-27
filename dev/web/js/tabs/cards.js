// 카드 관리 탭: 이름 · 기본 레어도 · 마스크 · 공개 여부 수정, 삭제
import { h, toast, confirmBox, busy, fmt } from '../ui.js';
import { api, tryApi } from '../api.js';
import { state, reloadCards } from '../state.js';
import { foilPreview, maskView } from '../foilPreview.js';

const LABEL = { person: '인물', scene: '장면', composition: '구도', mood: '분위기', extra: '추가 요청' };

export function cardsTab(root, { select }) {
  let id = select || state.cards.at(-1)?.id;
  const list = h('div', { class: 'card-grid' });
  const detail = h('section', { class: 'card' });
  const file = (c, key) => `/ws/${c[key]}?t=${encodeURIComponent(c.updatedAt)}`;
  const nameOf = (key) => state.rarities.find((r) => r.key === key)?.name || key;

  function render() {
    list.replaceChildren(...[...state.cards].reverse().map((c) => h('button', {
      class: ['card-pick', c.id === id && 'active', !c.public && 'is-hidden'],
      onclick: () => { id = c.id; history.replaceState(null, '', `#cards/${id}`); render(); },
    }, h('img', { src: file(c, 'thumb'), loading: 'lazy', alt: '' }), h('b', {}, c.name), h('span', { class: 'muted' }, `${nameOf(c.rarity)}${c.public ? '' : ' · 비공개'}`))));
    const c = state.cards.find((x) => x.id === id);
    detail.replaceChildren(c ? editor(c) : h('div', { class: 'empty' }, state.cards.length ? '카드를 골라 주세요.' : '아직 등록한 카드가 없어요. 카드 만들기에서 그림을 승인하면 여기에 나와요.'));
  }

  const change = async (c, data, message) => {
    const r = await tryApi(() => api.put(`/api/cards/${c.id}`, data));
    if (r) toast(message, 'success');
    await tryApi(reloadCards);
    render();
  };

  function editor(c) {
    const preview = foilPreview({ name: c.name, art: file(c, 'art'), mask: c.useMask ? file(c, 'mask') : null }, { rarity: c.rarity, onRarity: () => sync() });
    const name = h('input', { value: c.name, maxlength: 40, class: 'grow' });
    const saveRarity = h('button', { class: 'btn', onclick: () => change(c, { rarity: preview.rarity }, '기본 레어도를 바꿨어요') });
    const sync = () => {
      const same = preview.rarity === c.rarity;
      saveRarity.disabled = same;
      saveRarity.textContent = same ? `기본 레어도: ${nameOf(c.rarity)}` : `${nameOf(preview.rarity)}를 기본 레어도로`;
    };
    sync();
    const use = h('input', { type: 'checkbox', checked: c.useMask, disabled: !c.mask, onchange: () => change(c, { useMask: use.checked }, use.checked ? '마스크를 켰어요' : '마스크를 껐어요. 카드 전체에 포일이 들어가요') });
    const pub = h('input', { type: 'checkbox', checked: c.public, onchange: () => change(c, { public: pub.checked }, pub.checked ? '다음 내보내기에 포함해요' : '다음 내보내기에서 빼요') });
    const upload = h('input', {
      type: 'file', accept: 'image/png,image/webp', hidden: true,
      onchange: async () => {
        const f = upload.files[0];
        if (!f) return;
        const r = await busy('마스크를 바꾸는 중…', () => tryApi(() => api.put(`/api/cards/${c.id}/mask`, f)));
        if (r) toast('마스크를 바꿨어요', 'success');
        await tryApi(reloadCards);
        render();
      },
    });
    return h('div', { class: 'review' },
      h('div', {},
        h('h2', {}, c.name),
        h('div', { class: 'row', style: { marginBottom: '12px' } }, name, h('button', { class: 'btn', onclick: () => change(c, { name: name.value }, '이름을 바꿨어요') }, '이름 저장')),
        h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, saveRarity, h('label', { class: 'inline' }, pub, '감상 화면에 공개')),
        h('h3', {}, '인물 마스크'),
        h('div', { class: 'row' }, c.mask && maskView(file(c, 'art'), file(c, 'mask')),
          h('div', {}, h('label', { class: 'inline' }, use, '마스크 쓰기'), c.maskNote && h('p', { class: 'muted small' }, c.maskNote),
            h('p', { class: 'muted small' }, '직접 만든 마스크는 카드 그림과 같은 비율이어야 해요. 투명 PNG는 불투명한 부분이, 흑백 그림은 흰 부분이 인물이에요.'),
            h('div', { class: 'row wrap' }, h('button', { class: 'btn small', onclick: () => upload.click() }, '마스크 파일 올리기'), h('a', { class: 'btn small', href: file(c, 'art'), download: `${c.id}.webp` }, '카드 그림 내려받기')), upload)),
        h('h3', {}, '콘티'),
        h('dl', { class: 'conti' }, Object.entries(LABEL).filter(([k]) => c.conti?.[k]).map(([k, l]) => [h('dt', {}, l), h('dd', {}, c.conti[k])])),
        h('p', { class: 'muted small' }, `${c.id} · ${fmt(c.createdAt)} 등록 · `, h('a', { href: `#create/${c.jobId}` }, '작업 기록 열기')),
        h('button', { class: 'btn danger-outline', onclick: () => remove(c) }, '카드 삭제')),
      preview.el);
  }

  async function remove(c) {
    if (!(await confirmBox('카드 삭제', `${c.name} 카드를 삭제할까요?\n그림은 dev/trash로 옮겨져요. 감상 화면에서는 다음에 내보내고 배포할 때 사라져요.`, { ok: '삭제', danger: true }))) return;
    if (await tryApi(() => api.del(`/api/cards/${c.id}`))) toast('카드를 삭제했어요');
    await tryApi(reloadCards);
    id = state.cards.at(-1)?.id;
    render();
  }

  root.append(h('div', { class: 'two-col' },
    h('div', { class: 'col-left' }, h('section', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, `카드 ${state.cards.length}장`), h('a', { class: 'btn small', href: '#publish' }, '내보내기')), list)),
    h('div', { class: 'col-right' }, detail)));
  render();
}
