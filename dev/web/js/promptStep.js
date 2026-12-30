// 그림 생성 단계: LLM이 프롬프트 작성 → 확인 · 수정 → 생성
import { h, toast, busy } from './ui.js';
import { api, tryApi, cancelGeneration } from './api.js';
import { state } from './state.js';

export const SOURCE_LABEL = { ai: 'LLM이 쓴 프롬프트', mock: '기본 태그 (LLM 없음)', template: '기본 태그 (AI 작성 꺼짐)', manual: '직접 수정한 프롬프트' };
export const negativeNote = () => ((state.settings?.comfy?.cfg ?? 2) <= 1 ? ' (지금 CFG가 1이라 적용되지 않아요)' : '');

/**
 * @param {()=>object|null} getInput 콘티 (빠진 칸이 있으면 null)
 * @param {(gen:object)=>Promise<any>} generate
 */
export function promptStep({ getInput, generate, kind = 'card' }) {
  const promptBox = h('textarea', { rows: 7, placeholder: '1girl, silver hair, ... / no humans, scenery, ...' });
  const negBox = h('textarea', { rows: 2 });
  const source = h('span', { class: 'chip' });
  let written = null; // 마지막으로 받은 프롬프트 (직접 고쳤는지 판단)
  const editor = h('div', { class: 'prompt-editor', hidden: true },
    h('div', { class: 'row between' }, h('b', {}, '그림 프롬프트'), source), promptBox,
    h('label', { class: 'field' }, `네거티브${negativeNote()}`, negBox));
  const go = h('button', { class: 'btn primary', onclick: run });
  const label = () => (go.textContent = editor.hidden ? 'AI가 쓰고 바로 그리기' : '이 프롬프트로 그리기');

  function open(r, text) {
    promptBox.value = r?.prompt || '';
    negBox.value = r?.negative || '';
    source.textContent = text;
    editor.hidden = false;
    label();
  }

  async function write() {
    const input = getInput();
    if (!input) return;
    const r = await busy('LLM이 콘티를 프롬프트로 바꾸는 중…', () => tryApi(() => api.post('/api/prompt/write', { input, kind })));
    if (!r) return;
    written = r;
    open(r, SOURCE_LABEL[r.source]);
  }

  function manual() {
    if (editor.hidden) {
      written = null;
      open(null, SOURCE_LABEL.manual);
    }
    promptBox.focus();
  }

  async function run() {
    const input = getInput();
    if (!input) return;
    const gen = {};
    if (!editor.hidden) {
      if (!promptBox.value.trim()) return toast('프롬프트가 비어 있어요', 'error');
      const same = written && written.prompt === promptBox.value && (written.negative || '') === negBox.value;
      Object.assign(gen, { prompt: promptBox.value, negative: negBox.value, promptSource: same ? written.source : 'manual' });
    }
    await busy('그리는 중… (PC 성능에 따라 수십 초에서 몇 분)', () => generate(gen), { onCancel: cancelGeneration });
  }

  label();
  return {
    el: h('div', { class: 'prompt-step' },
      h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: write }, 'AI로 프롬프트 쓰기'), h('button', { class: 'btn', onclick: manual }, '직접 쓰기'), go),
      kind === 'card' && h('p', { class: 'muted small' }, '인물 칸을 비우면 사람이 없는 그림으로, 채우면 사람이 있는 그림으로 자동으로 맞춰요.'),
      editor),
    reset() {
      editor.hidden = true;
      written = null;
      label();
    },
  };
}
