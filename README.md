# 포일 카드 스튜디오

콘티를 글로 적으면 LLM이 그림 프롬프트를 쓰고, ComfyUI가 그림을 그리고, 검토해서 승인한 그림을 포일 카드로 감상하는 프로젝트예요. 포일은 마우스 위치와 휴대폰 기울기에 실시간으로 반응해요.

- **개발자 툴** (`dev/`): 카드를 만들고 관리해요. 내 PC(`127.0.0.1`)에서만 열려요.
- **게임과 감상 화면** (`site/`): 서버 없이 동작하는 정적 페이지예요. GitHub Pages에는 이 폴더만 올라가요. 첫 화면은 게임이고, 카드 감상 화면은 `gallery.html`이에요.

## 1. 설치 (처음 한 번)

[python.org](https://www.python.org/downloads/)의 Python 3.11 이상이 필요해요. MSYS2에 들어 있는 Python으로는 패키지가 설치되지 않아요. PowerShell에서 실행해요.

```powershell
cd dev
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

### LLM (Vertex AI Gemini)
콘티를 영어 프롬프트로 바꾸는 데 써요. 호출할 때마다 Google Cloud 요금이 나와요.
1. [Google Cloud 콘솔](https://console.cloud.google.com/)에서 Vertex AI API를 켜고, **Vertex AI 사용자** 역할의 서비스 계정 키(JSON)를 받아요.
2. 받은 JSON 파일을 `dev/secrets` 폴더에 그대로 **하나만** 넣어요. 이름은 바꾸지 않아도 되고, 프로젝트 ID는 파일에서 읽어요.
3. 개발자 툴을 새로고침하면 화면 위 표시가 모델 이름으로 바뀌어요. 서버를 다시 켤 필요는 없어요.

`dev/secrets`에 넣은 파일은 GitHub에 올라가지 않아요 (안내 파일만 올라감). 다른 폴더에는 복사해 두지 마세요. 키를 넣지 않으면 적은 글에 기본 태그만 붙여서 써요.

### 인물 마스크 (선택)
설치하면 풀아트와 스페셜 일러스트에서 인물 위의 포일이 약해져요. 없으면 카드 전체에 포일이 들어가요. 용량이 수 GB예요.
1. NVIDIA 그래픽카드가 있으면 [pytorch.org](https://pytorch.org)의 명령으로 torch를 먼저 설치해요.
2. `.venv\Scripts\python -m pip install -r requirements-rmbg.txt`
3. [RMBG-2.0 페이지](https://huggingface.co/briaai/RMBG-2.0)에서 라이선스에 동의하고, 토큰을 `dev/.env`의 `HF_TOKEN`에 넣어요.

> **BRIA RMBG 모델은 비상업 라이선스예요.** 상업적으로 쓰려면 BRIA와 별도 계약이 필요해요. 대신 쓸 만한 모델은 `docs/CREDITS.md`에 있어요. 그림 모델과 LoRA의 라이선스도 각 배포처에서 확인하세요.

## 2. 실행

```powershell
cd dev
.venv\Scripts\python server.py
```

http://127.0.0.1:5051 이 열려요. 끌 때는 `Ctrl + C`를 눌러요.

LLM과 ComfyUI 없이 흐름만 연습하려면 먼저 `$env:TG_MOCK=1`을 실행해요. 이때 만든 카드도 실제 작업 공간에 저장되니, 연습이 끝나면 카드 관리에서 지우세요.

## 3. ComfyUI 연결

1. ComfyUI를 켜요. 기본 주소는 `http://127.0.0.1:8188`이에요.
2. **설정** 탭에서 **연결 확인**을 누르면 모델, LoRA, 샘플러 목록이 채워져요.
3. 모델 불러오기 방식을 고르고 저장해요.
   - 체크포인트 한 파일: SDXL, SD 1.5 등
   - 따로 나뉜 파일: Anima, Flux 등. 텍스트 인코더 종류는 모델 배포처의 예제 워크플로와 같게 맞춰요.
4. Turbo 모델은 CFG 1, 스텝 8~12 정도로 맞춰요. CFG가 1이면 네거티브는 적용되지 않아요.

워크플로는 툴에 들어 있어서 ComfyUI에서 따로 만들 필요가 없어요.

## 4. 카드 만들기

1. **카드 만들기**에서 콘티를 적어요. 카드 이름과 장면은 꼭 필요해요. 인물을 비우면 사람이 없는 그림이 돼요.
2. **AI로 프롬프트 쓰기**로 확인하고 고친 뒤 그리거나, 바로 그려요.
3. 결과를 검토해요. 승인하기 전에도 포일 8종을 입혀 볼 수 있어요. 거절하면서 적은 사유는 계속 쌓여서 다음 프롬프트에 반영돼요.
4. 승인하면 그림을 카드 비율(63:88)로 잘라 저장해요. 위아래가 조금 잘려요.
5. **카드 관리**에서 이름, 기본 레어도, 마스크, 공개 여부를 바꿔요.

승인한 카드(`dev/workspace/`)와 작업 기록(`dev/history/`)은 GitHub에 올라가지 않아요. **PC에만 있으니 따로 백업하세요.** 삭제한 카드는 `dev/trash/`에 남아요.

## 5. GitHub Pages 배포

### 처음 한 번
1. GitHub에 레포를 만들고 `origin`으로 연결해요. 무료 계정은 공개 레포에서만 Pages를 쓸 수 있어요. 공개하면 `dev/`의 코드와 샘플 그림도 레포에서 보여요 (Pages 사이트에는 올라가지 않아요).
2. 레포의 **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 골라요.
3. 프로젝트 전체를 커밋하고 `main`에 푸시해요. 커밋하기 전에 `git status`에 키 파일(JSON), `.env`, `dev/workspace`가 없는지 확인해요.
4. **Actions** 탭에서 "게임 배포"가 끝나면 `https://<아이디>.github.io/<레포 이름>/`에서 게임이 열려요. 카드 감상 화면은 주소 뒤에 `gallery.html`을 붙여요. 2번보다 먼저 푸시했다면 Actions에서 **Run workflow**로 다시 실행해요.

### 카드를 올릴 때마다
**배포** 탭에서 순서대로 눌러요.
1. **내보내기**: 공개로 표시한 카드의 그림, 이름, 레어도만 `site/`로 복사해요. 콘티와 프롬프트는 들어가지 않아요.
2. **site 폴더 커밋**: 바뀐 파일을 확인하고 커밋해요. `site/` 밖의 변경은 들어가지 않아요.
3. **GitHub에 푸시**: 확인 창에서 커밋 목록을 보고 눌러요. 아직 올리지 않은 커밋이 모두 함께 올라가요.

한 번 공개한 그림은 카드를 지워도 git 기록에 남아요.

## 6. 레어도 추가

파일 두 개만 고치면 버튼, 비교 보기, 개발자 툴에 모두 나와요.

1. `site/rarities.json`에 항목을 추가해요.

   | 항목 | 값 |
   |---|---|
   | `key` | 영문 이름. 주소와 CSS에 쓰니 나중에 바꾸지 마세요 |
   | `name`, `mark` | 표시 이름, 카드 구석의 짧은 표시 |
   | `layout` | `framed`(테두리와 그림 창) 또는 `full`(그림이 가득) |
   | `region` | 포일 영역: `none`, `window`(창 안), `outside`(창 밖), `full` |
   | `figure` | 인물 위의 포일 세기 0~1. 마스크가 있는 카드에만 적용 |
   | `css` | `css/foils/<key>.css` |

2. `site/css/foils/<key>.css`를 만들어요. 쓸 레이어를 `display: block`으로 켜고 배경을 정해요.

   ```css
   .fc[data-rarity="mint"] .fc-rainbow {
     display: block;
     background: linear-gradient(110deg, #000, #7fe, #000) var(--px) 0 / 300% 100%;
     opacity: calc(.1 + var(--d) * .7);
   }
   ```

   - 레이어: `.fc-texture`(질감), `.fc-tint`(색 입힘), `.fc-rainbow`(무지개), `.fc-sparkle`(반짝임), `.fc-glare`(하이라이트)
   - 값: `--px`, `--py`(빛 위치), `--sx`, `--sy`(중심에서 -0.5~0.5), `--d`(기울인 정도 0~1). 길이는 `cqw`(카드 폭의 1%)로 써요.

샘플 그림으로 모든 포일을 보려면 프로젝트 폴더에서 `dev\.venv\Scripts\python -m http.server 8123 --bind 127.0.0.1`을 실행하고 http://127.0.0.1:8123/dev/samples/foil-lab.html 을 열어요.

## 7. 게임 "야간 포일"

개발자 툴 위쪽의 **게임 열기**를 누르면 새 탭에서 열려요 (주소는 http://127.0.0.1:5051/site/). 가로 화면으로 하는 게임이라 휴대폰은 옆으로 돌려야 해요. 낮에는 카드 가게, 밤에는 몰래 포일 작업을 하면서 만기 전에 빚을 모두 갚는 게임이에요. 주소 뒤에 `?seed=5`처럼 붙이면 매번 같은 판이 나와요.

| 탭 | 하는 일 |
|---|---|
| 게임 설정 | 원금, 만기, 이자. 저장하기 전에 예상 금액을 보고 시험 플레이할 수 있어요 |
| 게임 카드 | 능력치와 가격, 그림 연결. 콘티로 그림을 만들어 승인하면 카드에 이어져요 |
| 이벤트 | 대사와 선택지. 게임 화면으로 미리 보고, 문제가 없을 때만 공개할 수 있어요 |
| 배경 · 인물 · 버튼 | 장면에 쓰는 그림과 선택지, 상품 카드의 그림. 승인하면 바로 연결돼요 |
| 일괄 생성 | 그림이 없는 카드, 배경, 인물, 버튼 카드를 저장된 콘티로 한꺼번에 그려요. 검토한 뒤 모두 승인하면 각 자리에 연결돼요 |

고친 내용은 **배포 탭에서 내보내야** 게임에 들어가요. 원본은 `dev/game/`에 있고 배포 탭의 커밋에는 들어가지 않으니 따로 커밋해 주세요.

```powershell
git add dev/game
git commit -m "게임 데이터 수정"
```

수치를 바꾼 뒤에는 전략 봇과 대결 시험으로 균형을 확인해요 (Node.js 필요).

```powershell
node dev/tools/strategy_bots.mjs 60
node dev/tools/battle_sim.mjs 1000 3
```

그림이 아직 없는 자리에는 `g001.webp`, `shop_day.webp`, `loan_shark-smile.webp`처럼 필요한 파일명만 글자로 나와요. 연습장의 윤곽 자르기에 쓰는 마스크는 `dev\.venv\Scripts\python dev/tools/make_placeholders.py`로 다시 만들어요. 내보내기를 하면 공개 카드의 윤곽선도 `site/data/game/outlines.json`에 만들어져요.

## 8. 테스트

```powershell
cd dev
.venv\Scripts\python -m unittest discover -s tests -t .
cd ..
node --test "dev/tests/js/*.test.mjs"
```

아래 줄은 [Node.js](https://nodejs.org/) 22.7 이상이 필요해요.

## 문제 해결
- **배포 주소에서 게임 대신 README가 나와요**: 저장소 **Settings → Pages → Source**가 "Deploy from a branch"로 되어 있어요. **GitHub Actions**로 바꾸고 다시 배포해요.
- **LLM 키 없음**이라고 나와요: 표시에 마우스를 올리면 이유가 나와요. `dev/secrets`에 서비스 계정 키(JSON)가 하나만 있는지 확인하고 새로고침해요.
- **ComfyUI "Value not in list"**: 설정에서 연결 확인을 다시 누르고 목록에 있는 파일을 골라요.
- **인물 마스크가 안 만들어져요**: 화면 위 "인물 마스크" 표시에 마우스를 올리면 이유가 나와요. RMBG-2.0이 안 되면 `.env`에 `TG_RMBG_MODEL=briaai/RMBG-1.4`를 넣어 보세요.
- **포트가 이미 쓰이고 있어요**: `.env`에 `TG_DEV_PORT=5052`를 넣어요.
- **휴대폰에서 기울기가 안 돼요**: HTTPS인 github.io 주소에서 열어야 해요. iPhone은 권한 창에서 허용을 눌러야 하고, 거부했다면 Safari를 완전히 닫았다가 다시 열어요.
