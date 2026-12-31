// 개발자 툴 시작점: 탭 전환(주소 #탭/항목 id), 상단 상태 표시
import { h } from './ui.js';
import { tryApi } from './api.js';
import { state, reloadCards, reloadStatus, reloadSettings } from './state.js';
import { loadRarities } from '/site/js/rarities.js';
import { createTab } from './tabs/create.js';
import { cardsTab } from './tabs/cards.js';
import { publishTab } from './tabs/publish.js';
import { settingsTab } from './tabs/settings.js';
import { gameSettingsTab } from './tabs/gameSettings.js';
import { gameCardsTab } from './tabs/gameCards.js';
import { eventsTab } from './tabs/events.js';
import { assetsTab } from './tabs/assets.js';
import { scenesTab } from './tabs/scenes.js';

const TABS = [['create', '카드 만들기', createTab], ['cards', '카드 관리', cardsTab], ['gamecards', '게임 카드', gameCardsTab], ['events', '이벤트', eventsTab], ['scenes', '배경 · 인물 · 버튼', scenesTab], ['assets', '일괄 생성', assetsTab], ['gamesettings', '게임 설정', gameSettingsTab], ['publish', '배포', publishTab], ['settings', '설정', settingsTab]];
const nav = document.getElementById('tabs');
const main = document.getElementById('main');

function renderStatus() {
  const { ai, comfy, rmbg, git } = state.status;
  const chip = (ok, text, title) => h('span', { class: ['chip', ok ? 'ok' : 'warn'], title }, text);
  document.getElementById('status').replaceChildren(
    ai.forcedMock ? chip(false, '모의 모드', 'TG_MOCK=1: LLM과 ComfyUI를 부르지 않아요') : chip(!ai.mock && ai.aiPrompt, ai.mock ? 'LLM 키 없음' : ai.aiPrompt ? ai.textModel : 'AI 작성 꺼짐', ai.keyProblem || 'LLM이 콘티를 프롬프트로 바꿔요'),
    chip(!!comfy.model, comfy.model || 'ComfyUI 모델 미설정', comfy.url),
    chip(rmbg.installed && !rmbg.error, rmbg.installed && !rmbg.error ? '인물 마스크: RMBG' : '인물 마스크 없음', rmbg.error || (rmbg.installed ? rmbg.model : 'requirements-rmbg.txt를 설치하면 인물 마스크를 만들어요')),
    git.available ? h('span', { class: 'chip' }, `git: ${git.branch}`) : '',
  );
}

function route() {
  const [name, select] = location.hash.slice(1).split('/');
  const tab = TABS.find((t) => t[0] === name) || TABS[0];
  nav.replaceChildren(...TABS.map(([id, label]) => h('a', { href: `#${id}`, class: id === tab[0] && 'active' }, label)));
  const host = h('div');
  main.replaceChildren(host);
  tab[2](host, { select: select && decodeURIComponent(select), onSaved: renderStatus });
}

const ok = await tryApi(async () => {
  [state.rarities] = await Promise.all([loadRarities(), reloadStatus(), reloadSettings(), reloadCards()]);
  return true;
});
if (ok) {
  renderStatus();
  route();
  addEventListener('hashchange', route);
} else main.replaceChildren(h('p', { class: 'error' }, '데이터를 불러오지 못했어요. 위 알림을 확인한 뒤 새로고침해 주세요.'));
