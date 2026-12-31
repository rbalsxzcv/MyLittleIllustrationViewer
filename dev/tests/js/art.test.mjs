// 그림이 없는 자리는 파일명만 글자로
import test from 'node:test';
import assert from 'node:assert/strict';
import { bindArt } from '../../../site/js/game/art.js';
import { characterArt, iconArt, iconOf, customerId } from '../../../site/js/game/scenery.js';

const text = (src) => decodeURIComponent(src).match(/<text[^>]*>([^<]+)</)[1];
const d = bindArt({ cards: [{ id: 'g001', name: '가', art: null }, { id: 'g002', name: '나', art: 'card_0001' }], url: (p) => p, scenes: { backgrounds: [], characters: [{ id: 'rival', images: { normal: 'r.webp' } }], icons: [{ id: 'choice_pay', image: 'p.webp' }] } }, [{ id: 'card_0001', art: 'a.webp' }], (p) => p);

test('카드: 그림이 없으면 카드 id.webp, 있으면 그 그림', () => {
  assert.equal(text(d.artOf('g001').art), 'g001.webp');
  assert.equal(d.artOf('g001').mask, null);
  assert.equal(d.artOf('g002').art, 'a.webp');
});
test('인물: 없는 표정은 보통 그림, 그것도 없으면 파일명', () => {
  assert.equal(characterArt(d, 'rival', 'angry'), 'r.webp');
  assert.equal(text(characterArt(d, 'baker', 'smile')), 'baker-smile.webp');
  assert.equal(characterArt(d, 'narrator', 'normal'), null);
  assert.equal(text(characterArt(d, customerId({ kind: 'buy', look: 13 }), 'normal')), 'customer_2-normal.webp');
  assert.equal(text(characterArt(d, customerId({ kind: 'foil', look: 13, undercover: true }), 'normal')), 'customer_spy-normal.webp');
  assert.equal(text(characterArt(d, customerId({ kind: 'foil', look: 13 }), 'normal')), 'client-normal.webp');
});
test('버튼 카드: 연결한 그림, 없으면 파일명. 내보낸 파일에 icons가 없어도 됨', () => {
  assert.equal(iconArt(d, 'choice_pay'), 'p.webp');
  assert.equal(text(iconArt(d, 'choice_accept')), 'choice_accept.webp');
  assert.equal(iconOf(d, 'good_street'), null);
  assert.equal(iconOf({ ...d, scenes: { backgrounds: [], characters: [] } }, 'choice_pay'), null);
});
