// 레어도 정의 불러오기. 정의는 site/rarities.json 한 파일에만 있어요.
// 새 레어도 = rarities.json 항목 하나 + css/foils/<키>.css 하나

const ROOT = new URL('../', import.meta.url); // site/ 폴더 (하위 경로에 배포돼도 맞음)

/** site/ 기준 상대 경로 → 전체 주소. 배포 버전 값이 있으면 ?v=를 붙임 (예전 파일 캐시 방지) */
export function siteUrl(path) {
  const url = new URL(path, ROOT);
  const v = globalThis.__siteVersion?.files?.[path];
  if (v) url.searchParams.set('v', v);
  return url.href;
}

function loadCss(path) {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = siteUrl(path);
    link.onload = resolve;
    link.onerror = () => {
      console.error(`포일 CSS를 불러오지 못했어요: ${path}`);
      resolve();
    };
    document.head.append(link);
  });
}

let loading = null;
/** 레어도 목록 (한 번만 불러오고, 포일 CSS도 함께 붙임) */
export function loadRarities() {
  loading ??= (async () => {
    const res = await fetch(siteUrl('rarities.json'));
    if (!res.ok) throw new Error(`레어도 정의를 불러오지 못했어요 (${res.status})`);
    const list = await res.json();
    await Promise.all(list.map((r) => loadCss(r.css)));
    return list;
  })();
  return loading;
}
