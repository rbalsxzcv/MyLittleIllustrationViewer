// 게임 데이터 한꺼번에 불러오기
import { loadRarities, siteUrl } from '../rarities.js';
import { bindArt } from './art.js';
import { textImage } from './textImage.js';
import { describe } from './battle/describe.js';

const json = async (path) => {
  const res = await fetch(siteUrl(path));
  if (!res.ok) throw new Error(`${path} (${res.status})`);
  return res.json();
};
export async function loadData() {
  const names = ['settings', 'balance', 'cards', 'finishes', 'patterns', 'outlines', 'events', 'scenes', 'placeholders'];
  const [rarities, gallery, ...files] = await Promise.all([loadRarities(), json('data/cards.json'), ...names.map((n) => json(`data/game/${n}.json`))]);
  const f = Object.fromEntries(names.map((n, i) => [n, files[i]]));
  const local = (c) => ({ ...c, art: textImage(630, 880, c.file), mask: siteUrl(c.mask) });
  const d = {
    settings: f.settings, balance: f.balance, classes: f.cards.classes, cards: f.cards.cards, finishes: f.finishes, patterns: f.patterns.patterns, outlines: f.outlines, events: f.events.events, scenes: f.scenes,
    placeholders: f.placeholders.cards.map(local), rarityOf: (key) => rarities.find((r) => r.key === key) ?? rarities[0], url: siteUrl, describe,
  };
  return bindArt(d, gallery.cards, siteUrl);
}
