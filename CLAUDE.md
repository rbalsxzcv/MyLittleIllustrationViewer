# 포일 카드 스튜디오 — 작업 규칙

콘티 → LLM 프롬프트 → ComfyUI → 검토 · 승인 → 포일 카드. 사용법은 README.md.

## 구조
- `site/`: GitHub Pages로 배포되는 전부. 카드 컴포넌트(`js/card.js`, `js/tilt.js`, `css/card.css`)도 여기 있고, 개발자 툴이 `/site/`로 불러다 씀
- `dev/`: 로컬 전용. Flask(`cardstudio/api.py`) + 빌드 없는 ES 모듈(`web/`)
- 흐름: `imaging`(프롬프트 → 그림) → `jobs`(시도 기록) → `cards`(승인, 마스크) → `export`(site로 복사) → `gitops`

## 규칙
- 화면 문구와 주석은 한국어. 프런트엔드 프레임워크와 빌드 단계 없음. Python 3.11 이상.
- **`no humans`는 인물 칸이 비었을 때만.** 그림으로 보내는 모든 프롬프트는 `prompts.enforce`를 거침 (AI 작성, 직접 쓰기, 다시 뽑기, 하이레스)
- `enforce`에 `from side`, `from behind`, `2girls` 같은 구도 · 인원 태그를 거르는 규칙을 넣지 않음 (콘티 입력이 무시됨)
- 거절 사유는 전부 누적해서 다음 `writer_prompt`에 넣음
- **그림과 마스크는 반드시 `images.to_card`로 같이 자름.** 여백 자르기 금지. `simple` 모드 마스크는 저장하지 않음
- 카드 id(`card_0001`)는 재사용하지 않음 (공유한 링크가 다른 카드를 가리키지 않게)

### 포일
- 레어도 = `site/rarities.json` 항목 + `site/css/foils/<key>.css`. JS와 `card.css`에 레어도 이름을 쓰지 않음
- 블렌드가 그림과 섞여야 하므로 레이어를 묶는 요소에 `opacity`, `mask`, `filter`, `transform`을 주지 않음. 마스크는 레이어마다
- 정면(`--d: 0`)에서는 그림이 잘 보이고, 세기는 `--d`로 올림. 길이는 `cqw`
- 움직이는 빛띠는 배경을 `400cqw`로 크게 잡음 (100%면 이음매가 보임)
- 마스크 없는 카드도 모든 레어도에서 확인. 확인판: `dev/samples/foil-lab.html`
- 질감 타일은 `dev/tools/make_textures.py`로 생성. CSS가 부르는 타일에는 버전 값이 안 붙으므로 바꾸면 파일 이름도 바꿈
- 실제 카드 게임의 로고, 틀, 기호, 문양을 따라 만들지 않음

### 배포와 보안
- `site/`의 경로는 모두 상대 경로 (`siteUrl()`). 레포 이름, 절대 경로, 외부 주소, `/api/` 호출 금지 (`test_export.RealSiteTest`가 검사)
- 공개 항목은 `export.public_entry`에 적은 것만. 항목을 늘리면 `tools/check_site.py`의 `ALLOWED_KEYS`도 확인
- `tools/stamp.py`, `tools/check_site.py`는 Actions에서도 도니 표준 라이브러리만 사용. `site/version.json`은 생성물 (gitignore)
- 서버는 `127.0.0.1`에만. Host 검사와 `X-Card-Studio` 헤더 검사 유지. 키, 키 경로와 파일 이름, 프로젝트 ID를 응답이나 로그에 넣지 않음
- Vertex AI 키는 `dev/secrets/`의 JSON 하나 (`vertexkey.py`). 이 폴더에서 git에 올리는 것은 `README.md`뿐. 키 파일을 열어 보거나 출력하지 않음
- 브랜치는 `main` 하나만 씀. 새 브랜치를 만들지 않고 `main`에 바로 커밋
- 푸시는 사용자가 확인했을 때만. 커밋은 `site/`만

## 테스트
```
cd dev
.venv/Scripts/python -m unittest discover -s tests -t .
```
`tests/base.py`가 작업물과 site를 임시 폴더로 돌림. 화면을 바꾸면 `TG_MOCK=1`로 콘티 → 거절 → 승인 → 내보내기 → 감상까지 브라우저로 확인하고, `site/`는 하위 경로 정적 서버로도 확인.
`TG_DATA_DIR`은 작업물만 옮기고 `site/`는 그대로이므로, 내보내기까지 시험할 때는 프로젝트를 복사해서 실행.

## 게임 (야간 포일)
- 배포 주소의 첫 화면. 화면은 `site/index.html`(감상 화면은 `site/gallery.html`) + `site/js/game/` + `site/css/game.css`(작업대), `counter.css`(낮 장사), `shop.css`(나머지). 데이터는 `site/data/game/`에만 (`cards.json`에 섞지 않음)
- 규칙은 화면과 나눈 순수 함수로, 난수는 `rng.js`의 시드 난수만. `foiling/score.js`, `bubbles.js`, `guides.js`, `finish.js`는 DOM을 쓰지 않음
- 인물 그림은 배경까지 그린 원본을 그대로 씀. 배경 제거, 여백 자르기, 단순한 배경을 만들라는 지침을 넣지 않음
- 마감 단계, 작업 순서, 판정 수치는 `finishes.json`에. JS에 레어도 이름과 수치를 쓰지 않음
- 가로 화면 전제. 667×320, 844×390, PC 크기에서 확인하고, 세로는 `.rotate` 안내만 보임
- 화면 문구는 `text.js`에만. 제목은 `TITLE` 하나
- 추가 마감의 모양은 `css/finish.css`. `setFinish`를 부르지 않은 카드는 감상 화면과 똑같아야 함
- 입체는 인물 마스크와 `outlines.json` 항목이 모두 있는 카드만. 포일의 인물 마스크도 같은 만큼 움직여야 함
- 문지르기로는 통과할 수 없어야 함 (`foiling.test.mjs`가 모든 길에서 검사). 길을 추가하면 테스트도 통과하는지 확인
- 원본은 `dev/game/`(설정, 카드, 장면, 이벤트). `site/data/game/`의 `settings, cards, scenes, events.json`은 내보내기로만 바꿈 (둘이 다르면 `test_game`이 실패). `balance, finishes, patterns.json`은 site가 원본
- 규칙은 `js/game/rules/`(하루, 빚, 의뢰, 경매, 이벤트)와 `js/game/battle/`. 낮 장사와 이벤트는 같은 틀(`screens/table.js`)과 카드 부품(`playCard.js`)을 씀. 화면(`screens/`)은 규칙 함수를 부른 뒤 `ui.commit()`으로 저장. 저장 형식을 바꾸면 `VERSION`과 `migrate`도 고침
- 들어온 구매 손님은 반드시 하나 이상 삼. 값의 영향은 낮을 열 때 `makeCustomers`에서만 (`customers.test`가 검사)
- 파는 물건은 `balance.json`의 `goods`에만. 상품 이름, 색, 무늬를 JS와 CSS에 쓰지 않음
- 빚 계산은 `rules/debt.js` 한 곳. 금액과 날짜를 코드, 문구, 대사에 직접 쓰지 않음 (대사는 `{debt}` 같은 자리 표시)
- 이벤트 효과나 카드 효과 종류를 늘리면 `gamedata.py`의 `EFFECTS`, `OPS`도 함께 (`test_game`이 비교)
- 그림이 없는 자리는 `textImage.js`로 파일명만 보여 줌. 임시 그림이나 샘플 그림을 넣지 않음. 그림이 필요한 에셋 목록은 `assets.py`의 `missing()` 한 곳
- 이벤트 id는 재사용하지 않음. 콘티와 작성자 메모는 site에 넣지 않음 (`check_site`가 검사)
- AI는 `blindCopy`로만 셈함. 카드나 AI를 고치면 `battle_sim.mjs 1000`으로 직업 승률 45~55% 확인
- 정한 것은 `docs/DECISIONS.md`, 용어는 `docs/GLOSSARY.md`, 출처는 `docs/CREDITS.md`에 기록
- JS 테스트 (Node 22.7 이상): `node --test "dev/tests/js/*.test.mjs"`
