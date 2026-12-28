// 카드에 찍힌 글자의 자리와 획을 읽어서 따라 그을 길로 바꿈
import { thin, spread } from './thin.js';

/** 이름에서 그을 부분: 가장 긴 낱말, 최대 max글자 */
export function pickWord(text, max) {
  let best = { start: 0, length: 0 };
  for (const m of text.matchAll(/\S+/gu)) {
    const chars = [...m[0]];
    const take = chars.slice(0, max).join('').length;
    if (Math.min(chars.length, max) > best.chars || !best.length) best = { start: m.index, length: take, chars: Math.min(chars.length, max) };
  }
  return best;
}

/**
 * @param node 글자가 든 요소 (.fc-name 또는 .fc-mark)
 * @returns {{guide, tol:number, rect, glyph:{canvas, rect}}}
 */
export function letterGuide(bench, node, { maxChars, tolerance }) {
  const textNode = node.firstChild;
  const text = textNode.data;
  const word = pickWord(text, maxChars);
  const style = getComputedStyle(node);
  const size = parseFloat(style.fontSize) / bench.scale; // 카드 단위
  const boxes = [];
  for (let i = word.start; i < word.start + word.length; ) {
    const ch = String.fromCodePoint(text.codePointAt(i));
    const range = document.createRange();
    range.setStart(textNode, i);
    range.setEnd(textNode, i + ch.length);
    boxes.push({ ch, ...bench.toUnits(range.getBoundingClientRect()) });
    i += ch.length;
  }
  const x0 = Math.min(...boxes.map((b) => b.x)) - size * 0.15;
  const y0 = Math.min(...boxes.map((b) => b.y)) - size * 0.1;
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + size * 0.15;
  const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + size * 0.1;
  const res = 56 / size; // 글자 하나를 56px로 그림
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((x1 - x0) * res);
  canvas.height = Math.ceil((y1 - y0) * res);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `${style.fontWeight} 56px ${style.fontFamily}`;
  ctx.fillStyle = '#fff';
  for (const b of boxes) {
    const m = ctx.measureText(b.ch);
    const tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    ctx.fillText(b.ch, (b.x - x0) * res, (b.y - y0 + b.h / 2) * res - tall / 2 + m.fontBoundingBoxAscent);
  }
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3] > 120 ? 1 : 0;
  const gap = 3;
  const pts = spread(thin(solid, width, height), width, height, gap).map(([x, y]) => [x0 + (x + 0.5) / res, y0 + (y + 0.5) / res]);
  const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return { guide: { pts, length: (pts.length * gap * 1.15) / res }, tol: size * tolerance, rect, glyph: canvas };
}
