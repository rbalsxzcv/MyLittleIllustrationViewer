// 배포 탭: 내보내기 → 바뀐 파일 확인 → 커밋 → (확인 후) 푸시
import { h, toast, modal, busy } from '../ui.js';
import { api, tryApi } from '../api.js';

const STATE = { '??': '새 파일', A: '새 파일', M: '바뀜', D: '삭제' };

export function publishTab(root) {
  const exportBox = h('div');
  const filesBox = h('div');
  const pushBox = h('div');
  const log = h('pre', { class: 'git-log', hidden: true });
  const message = h('input', { value: '카드 업데이트', maxlength: 200, class: 'grow' });

  const showLog = (steps) => {
    log.hidden = false;
    log.textContent = steps.map((s) => `$ ${s.cmd}\n${s.out || '(출력 없음)'}${s.code ? `\n실패 (코드 ${s.code})` : ''}`).join('\n\n');
    return steps.every((s) => s.code === 0);
  };

  async function refresh() {
    const [plan, git] = await Promise.all([tryApi(() => api.get('/api/export')), tryApi(() => api.get('/api/git'))]);
    if (plan) paintPlan(plan);
    if (git) paintGit(git);
  }

  function paintPlan(p) {
    const row = (label, cls, items) => items.map((c) => h('li', { class: cls }, h('span', { class: 'chip' }, label), ' ', c.name, ' ', h('span', { class: 'muted small' }, c.id)));
    const rows = [...row('추가', 'added', p.added), ...row('변경', '', p.changed), ...row('제거', 'removed', p.removed)];
    const g = p.game;
    const LABEL = { added: '추가', changed: '변경', removed: '제거' };
    const group = (title, items) => items.length && [h('h3', {}, title), h('ul', { class: 'file-list' }, items.map((x) => h('li', { class: x.state }, h('span', { class: 'chip' }, LABEL[x.state]), ' ', x.name, ' ', h('span', { class: 'muted small' }, x.id))))];
    const show = (v) => (v == null ? '없음' : v.toLocaleString('ko-KR'));
    const game = g && [
      g.settings.length ? [h('h3', {}, '게임 설정'), h('ul', { class: 'file-list' }, g.settings.map((x) => h('li', {}, h('span', { class: 'chip' }, '변경'), ` ${x.name}: ${show(x.old)} → `, h('b', {}, show(x.new)))))] : null,
      group('게임 카드', g.cards), group('이벤트', g.events), group('배경 · 인물', g.scenes),
      g.drafts ? h('p', { class: 'muted small' }, `초안이라서 빠진 이벤트 ${g.drafts}개`) : null,
      g.problems.length ? [h('p', { class: 'error' }, '아래 문제를 고쳐야 내보낼 수 있어요.'), h('ul', { class: 'issue-list error' }, g.problems.map((x) => h('li', {}, x)))] : null,
    ];
    exportBox.replaceChildren(h('div', {},
      rows.length ? h('ul', { class: 'file-list' }, rows) : h('p', { class: 'muted' }, '감상 화면이 카드 목록과 같아요.'),
      h('p', { class: 'muted small' }, `그대로인 카드 ${p.same}장${p.hidden ? ` · 비공개라서 빠진 카드 ${p.hidden}장` : ''}`),
      p.problems?.length ? h('ul', { class: 'issue-list error' }, p.problems.map((x) => h('li', {}, x))) : null,
      game,
    ));
  }

  function paintGit(g) {
    if (!g.available) {
      filesBox.replaceChildren(h('p', { class: 'error' }, 'git을 찾을 수 없거나 git 저장소가 아니에요.'));
      pushBox.replaceChildren();
      return;
    }
    filesBox.replaceChildren(
      g.files.length ? h('ul', { class: 'file-list' }, g.files.map((f) => h('li', { class: f.state === 'D' ? 'removed' : f.state === 'M' ? '' : 'added' }, h('span', { class: 'chip' }, STATE[f.state] || f.state), ' ', h('code', {}, f.path)))) : h('p', { class: 'muted' }, 'site 폴더에 커밋할 변경이 없어요.'),
      h('div', { class: 'row', style: { marginTop: '10px' } }, message, h('button', { class: 'btn primary', disabled: !g.files.length, onclick: commit }, `site 폴더 커밋 (${g.files.length}개)`)),
      h('p', { class: 'muted small' }, 'site 폴더 밖에서 바뀐 파일은 이 커밋에 들어가지 않아요. 게임 카드와 이벤트의 원본(dev/game)은 터미널에서 따로 커밋해 주세요.'),
    );
    pushBox.replaceChildren(
      g.unpushed.length ? commitList(g.unpushed) : h('p', { class: 'muted' }, '올릴 커밋이 없어요.'),
      !g.hasRemote && h('p', { class: 'error' }, '원격 저장소(origin)가 없어요. README의 GitHub Pages 배포를 먼저 진행해 주세요.') || '',
      !['main', 'night-foil-game'].includes(g.branch) ? h('p', { class: 'note' }, `지금 브랜치는 ${g.branch || '(없음)'}예요. 게임과 감상 화면은 main이나 night-foil-game에 푸시했을 때만 배포돼요.`) : '',
      h('button', { class: 'btn primary', disabled: !g.unpushed.length || !g.hasRemote || !g.branch, onclick: () => push(g) }, 'GitHub에 푸시…'),
    );
  }

  const commitList = (list) => h('ul', { class: 'file-list' }, list.map((c) => h('li', {}, h('code', {}, c.hash), ' ', c.subject, c.outside ? h('span', { class: 'chip warn' }, `site 밖 파일 ${c.outside}개 포함`) : null)));

  async function runExport() {
    const r = await busy('감상 화면으로 내보내는 중…', () => tryApi(() => api.post('/api/export')));
    if (!r) return;
    await refresh();
    if (r.problems.length) {
      exportBox.append(h('ul', { class: 'issue-list error' }, r.problems.map((x) => h('li', {}, x))));
      toast('배포물 검사에서 문제가 나왔어요', 'error', 6000);
    } else toast('내보냈어요. 아래에서 바뀐 파일을 확인해 주세요', 'success');
  }

  async function commit() {
    const r = await busy('커밋하는 중…', () => tryApi(() => api.post('/api/git/commit', { message: message.value })));
    if (!r) return;
    toast(showLog(r.log) ? '커밋했어요' : '커밋하지 못했어요. 아래 기록을 확인해 주세요', r.log.every((s) => !s.code) ? 'success' : 'error');
    paintGit(r.git);
  }

  async function push(g) {
    const outside = g.unpushed.some((c) => c.outside);
    const ok = await modal({
      title: 'GitHub에 푸시할까요?',
      body: h('div', {},
        h('p', {}, `${g.branch} 브랜치의 커밋 ${g.unpushed.length}개가 GitHub에 올라가요.`), commitList(g.unpushed),
        outside && h('p', { class: 'note' }, 'site 폴더 밖의 파일이 들어 있는 커밋도 함께 올라가요. 공개 레포라면 누구나 볼 수 있어요.')),
      buttons: [{ label: '취소', value: false }, { label: '푸시', value: true, primary: true }],
    });
    if (!ok) return;
    const r = await busy('푸시하는 중…', () => tryApi(() => api.post('/api/git/push', { confirm: true, head: g.unpushed[0].hash })));
    if (!r) return refresh();
    const good = showLog(r.log);
    toast(good ? '푸시했어요. 몇 분 뒤 감상 화면에 반영돼요' : '푸시하지 못했어요. 아래 기록을 확인해 주세요', good ? 'success' : 'error', 6000);
    paintGit(r.git);
  }

  root.append(h('div', { class: 'steps' },
    h('section', { class: 'card' }, h('h2', {}, '감상 화면으로 내보내기'), h('p', { class: 'muted small' }, '공개로 표시한 카드의 그림과 이름, 레어도만 site 폴더로 복사해요. 콘티와 프롬프트는 들어가지 않아요.'), exportBox,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: runExport }, '내보내기'), h('a', { class: 'btn', href: '/site/gallery.html', target: '_blank' }, '감상 화면 열기'))),
    h('section', { class: 'card' }, h('h2', {}, '바뀐 파일 확인하고 커밋'), filesBox),
    h('section', { class: 'card' }, h('h2', {}, '푸시'), pushBox, log)));
  refresh();
}
