// 저장: IndexedDB에 자동 저장 한 칸. 파일로 내보내고 다시 읽기
const open = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('night-foil', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('saves');
  r.onsuccess = () => resolve(r.result);
  r.onerror = r.onblocked = () => reject(r.error ?? new Error('막힘'));
});
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction('saves', mode);
      const q = fn(t.objectStore('saves'));
      t.oncomplete = () => resolve(q.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}
let last = Promise.resolve();
/** 앞의 저장이 끝난 뒤 이어서 (순서가 뒤바뀌지 않게). 실패하면 false */
export function store(state) {
  const copy = structuredClone(state);
  last = last.then(() => run('readwrite', (s) => s.put(copy, 'auto'))).then(() => true, () => false);
  return last;
}
export const read = () => run('readonly', (s) => s.get('auto')).catch(() => null);
export const clear = () => run('readwrite', (s) => s.delete('auto')).catch(() => null);

export function download(state) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `night-foil-day${state.day}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function pickFile() {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    input.onchange = async () => {
      try {
        resolve(JSON.parse(await input.files[0].text()));
      } catch {
        resolve(undefined);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
