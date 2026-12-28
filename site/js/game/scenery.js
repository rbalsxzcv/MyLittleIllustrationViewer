// 배경과 인물의 임시 그림(SVG). scenes.json에 그림이 연결되면 그 그림을 씀
import { h } from './dom.js';

const uri = (w, ht, body, defs = '') => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${ht}" width="${w}" height="${ht}"><defs>${defs}</defs>${body}</svg>`)}`;
const packs = (x, y, n, seed) => Array.from({ length: n }, (_, i) => {
  const hue = (seed * 67 + i * 83) % 360;
  return `<rect x="${x + i * 34}" y="${y}" width="27" height="42" rx="2" fill="hsl(${hue} 52% 52%)"/><rect x="${x + i * 34}" y="${y + 6}" width="27" height="5" fill="hsl(${hue} 60% 78%)"/><circle cx="${x + i * 34 + 13.5}" cy="${y + 26}" r="7" fill="hsl(${hue + 40} 70% 80%)"/>`;
}).join('');
const shelf = (x, y, n, seed) => `${packs(x + 8, y - 42, n, seed)}<rect x="${x}" y="${y}" width="${n * 34 + 10}" height="8" fill="#6b4329"/><rect x="${x}" y="${y + 8}" width="${n * 34 + 10}" height="4" fill="#4b2d1b"/>`;

const BACKGROUNDS = {
  shop_day: () => uri(390, 640, `<rect width="390" height="640" fill="#e4c592"/><rect y="0" width="390" height="70" fill="#c99e63"/>
    <rect x="232" y="96" width="140" height="180" fill="#6b4329"/><rect x="240" y="104" width="124" height="164" fill="#bfe0e2"/><path d="M240 230L275 190L300 216L330 176L364 214V268H240Z" fill="#8fb98c"/><path d="M302 104V268M240 186H364" stroke="#6b4329" stroke-width="6"/>
    ${shelf(14, 150, 6, 1)}${shelf(14, 222, 6, 4)}${shelf(14, 294, 6, 9)}
    <g><path d="M320 330q-26-46-6-70q6 40 12 60q6-50 34-52q-6 40-26 62z" fill="#4d8a54"/><path d="M302 326h44l-7 40h-30z" fill="#b65a38"/></g>
    <circle cx="112" cy="34" r="5" fill="#6b4329"/><path d="M112 0V34M88 62q24-46 48 0z" stroke="#6b4329" stroke-width="3" fill="#f3e3b5"/>`),
  shop_night: () => uri(390, 640, `<rect width="390" height="640" fill="#1b1512"/>${Array.from({ length: 15 }, (_, i) => `<rect y="${i * 22}" width="390" height="19" fill="${i % 2 ? '#2a2320' : '#26201d'}"/>`).join('')}
    <path d="M150 0h6v96h-6z" fill="#0b0807"/><path d="M104 128q49-62 98 0z" fill="#a93a2a"/><path d="M104 128h98l120 330H-16z" fill="url(#l)"/><rect y="330" width="390" height="310" fill="#33241a"/><rect y="330" width="390" height="10" fill="#5a4030"/><rect x="40" y="372" width="310" height="190" rx="6" fill="#24463f"/>`, '<linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffdf9c" stop-opacity=".62"/><stop offset="1" stop-color="#ffdf9c" stop-opacity=".04"/></linearGradient>'),
  street: () => uri(390, 640, `<rect width="390" height="640" fill="#3c4a68"/><circle cx="310" cy="80" r="30" fill="#f6e6ae"/><path d="M0 170L70 130L140 170V480H0ZM250 150L320 112L390 150V480H250Z" fill="#2a324a"/><rect x="20" y="210" width="34" height="42" fill="#f1c76f"/><rect x="82" y="210" width="34" height="42" fill="#4a5675"/><rect x="280" y="200" width="34" height="42" fill="#4a5675"/><rect x="334" y="200" width="34" height="42" fill="#f1c76f"/><rect y="470" width="390" height="170" fill="#58514f"/><path d="M196 470V220q0-26 26-26" fill="none" stroke="#15181f" stroke-width="7"/><circle cx="224" cy="200" r="13" fill="#ffe7a3"/>`),
  hall: () => uri(390, 640, `<rect width="390" height="640" fill="#4a2f3b"/><path d="M0 0L90 330H0ZM390 0L300 330H390Z" fill="#6b3f4c"/><path d="M0 40Q195 120 390 40" stroke="#e7c26d" stroke-width="4" fill="none"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${20 + i * 42} ${54 + Math.sin((i / 8) * Math.PI) * 26}h24l-12 26z" fill="${['#d2572c', '#2f7fa8', '#e7c26d'][i % 3]}"/>`).join('')}<rect y="330" width="390" height="310" fill="#33212a"/><path d="M40 390H350L390 640H0Z" fill="#24463f"/>`),
};

const LOOKS = {
  loan_shark: { skin: '#e2b48f', hair: '#2b2622', style: 'slick', top: '#5b2436', collar: '#e9dcc3', tie: '#d9a441', glasses: 'dark' },
  regular: { skin: '#f0c9a4', hair: '#6d4528', style: 'puff', top: '#4d8a54', collar: '#f3e3b5' },
  client: { skin: '#dcae88', hair: '#3a3340', style: 'cap', top: '#4a5675', collar: '#2f3850' },
  inspector: { skin: '#eac3a0', hair: '#1f2430', style: 'bob', top: '#27313f', collar: '#fff', tie: '#27313f', glasses: 'clear' },
  rival: { skin: '#e6b892', hair: '#b65a38', style: 'side', top: '#d2872c', collar: '#fff' },
  me: { skin: '#edc19c', hair: '#40342c', style: 'messy', top: '#7c5b43', collar: '#e4c592' },
};
const STYLES = ['slick', 'puff', 'bob', 'side', 'messy', 'cap', 'long'];
const SKINS = ['#f3cfae', '#e6b892', '#cf9b72', '#a8734e', '#edc19c'];
const HAIRS = ['#2b2622', '#6d4528', '#8a5a34', '#40342c', '#7a7672', '#5b3a5e', '#30465a'];
const TOPS = ['#4d8a54', '#b65a38', '#4a5675', '#d2a13c', '#7a4a6b', '#3f7f86', '#8a8378'];

const HAIR = {
  slick: (c) => `<path d="M96 104q4-52 54-52t54 52q-14-26-54-28t-54 28z" fill="${c}"/>`,
  puff: (c) => `<circle cx="110" cy="80" r="27" fill="${c}"/><circle cx="150" cy="62" r="32" fill="${c}"/><circle cx="190" cy="80" r="27" fill="${c}"/>`,
  bob: (c) => `<path d="M88 158V104q0-54 62-54t62 54v54h-22v-50q-40 0-52-20q-10 20-28 22v48z" fill="${c}"/>`,
  side: (c) => `<path d="M94 116q-6-66 60-66q56 0 52 66q-8-24-22-32q-40 14-70-4q-14 12-20 36z" fill="${c}"/>`,
  messy: (c) => `<path d="M92 116l-6-30 14 6-2-26 18 10 6-24 18 14 16-18 12 18 20-10 2 22 18-2-6 40q-14-28-52-28t-58 28z" fill="${c}"/>`,
  cap: (c) => `<path d="M94 122q0-10 2-20h108q2 10 2 20l-8-12H102z" fill="${c}"/><path d="M92 98q0-50 58-50t58 50z" fill="#8f3b2e"/><path d="M84 96h150q0 12-12 12H92q-8 0-8-12z" fill="#6f2c22"/>`,
  long: (c) => `<path d="M84 220V108q0-58 66-58t66 58v112h-26V110q-40-2-50-22q-12 20-30 22v110z" fill="${c}"/>`,
};
function person(k, mood = 'normal') {
  const brow = { angry: ['M118 106l22 8', 'M182 106l-22 8'], smile: ['M118 106q11-8 22 0', 'M160 106q11-8 22 0'] }[mood] ?? ['M118 107h21', 'M161 107h21'];
  const mouth = { angry: 'M136 154q14-10 28 0', smile: 'M134 146q16 18 32 0' }[mood] ?? 'M138 151h24';
  const back = k.style === 'long' ? HAIR.long(k.hair) : '';
  return uri(300, 340, `${back}<path d="M34 340q2-104 72-118h88q70 14 72 118z" fill="${k.top}"/><path d="M130 176h40v40l-20 24-20-24z" fill="${k.skin}" /><path d="M130 188q20 18 40 0v10q-20 16-40 0z" fill="#000" opacity=".14"/><path d="M112 222l18-14 20 32-22 22zM188 222l-18-14-20 32 22 22z" fill="${k.collar}"/>${k.tie ? `<path d="M143 240h14l8 74-15 18-15-18z" fill="${k.tie}"/>` : ''}
    <ellipse cx="150" cy="122" rx="52" ry="62" fill="${k.skin}"/><circle cx="98" cy="126" r="10" fill="${k.skin}"/><circle cx="202" cy="126" r="10" fill="${k.skin}"/>
    ${HAIR[k.style === 'long' ? 'side' : k.style](k.hair)}<g fill="none" stroke="#2a1d16" stroke-width="4.5" stroke-linecap="round"><path d="${brow[0]}"/><path d="${brow[1]}"/><path d="${mouth}"/></g>
    <circle cx="129" cy="123" r="5" fill="#2a1d16"/><circle cx="171" cy="123" r="5" fill="#2a1d16"/><path d="M150 126l-5 14h8" fill="none" stroke="#2a1d16" stroke-opacity=".45" stroke-width="3"/>
    ${k.glasses === 'dark' ? '<path d="M108 114h38v14q-4 12-18 12t-20-14zM154 114h38v12q-6 14-20 14t-18-12zM146 118h8" fill="#17120f" stroke="#17120f" stroke-width="3"/>' : k.glasses ? '<g fill="#dfeef2" fill-opacity=".35" stroke="#27313f" stroke-width="3.5"><circle cx="129" cy="123" r="16"/><circle cx="171" cy="123" r="16"/><path d="M145 122h10"/></g>' : ''}`);
}
/** 손님: 번호가 같으면 항상 같은 얼굴. spy면 옷차림에서 티가 남 */
export function customerArt(look, { spy = false, hidden = false } = {}) {
  const at = (list, n) => list[Math.floor(look / n) % list.length];
  const k = { skin: at(SKINS, 1), hair: at(HAIRS, 7), style: at(STYLES, 53), top: at(TOPS, 397), collar: '#f3e3b5', glasses: Math.floor(look / 2999) % 4 ? null : 'clear' };
  if (hidden) Object.assign(k, { style: 'cap', top: '#4a5675', collar: '#2f3850' });
  if (spy) Object.assign(k, { top: '#27313f', collar: '#fff', tie: '#27313f', glasses: 'clear' });
  return person(k);
}
export function characterArt(d, id, mood) {
  const c = d.scenes.characters.find((x) => x.id === id);
  const linked = c?.images?.[mood] ?? c?.images?.normal;
  if (linked) return d.url(linked);
  return LOOKS[id] ? person(LOOKS[id], mood) : id === 'narrator' ? null : customerArt([...id].reduce((n, x) => (n * 31 + x.charCodeAt(0)) >>> 0, 1));
}
export function backdrop(d, id) {
  const b = d.scenes.backgrounds.find((x) => x.id === id);
  const src = b?.image ? d.url(b.image) : (BACKGROUNDS[id] ?? BACKGROUNDS.shop_day)();
  return h('div', { class: 'backdrop', style: `background-image:url("${src}")`, 'aria-hidden': 'true' });
}
export const BACKGROUND_KEYS = Object.keys(BACKGROUNDS);
