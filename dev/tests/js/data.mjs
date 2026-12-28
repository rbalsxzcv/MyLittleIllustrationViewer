// 테스트 공용: 배포되는 데이터를 화면과 같은 모양으로 읽음
import { readFileSync } from 'node:fs';
import { bindArt } from '../../../site/js/game/art.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../../../site/data/${p}.json`, import.meta.url), 'utf8'));
export function load() {
  const { classes, cards } = json('game/cards');
  const d = { classes, cards, settings: json('game/settings'), balance: json('game/balance'), finishes: json('game/finishes'), patterns: json('game/patterns').patterns, outlines: json('game/outlines'), events: json('game/events').events };
  return bindArt(d, [...json('cards').cards, ...json('game/placeholders').cards], (p) => p);
}
