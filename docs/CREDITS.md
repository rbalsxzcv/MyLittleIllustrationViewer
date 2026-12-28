# 출처와 라이선스

| 항목 | 쓰는 곳 | 라이선스 |
|---|---|---|
| BRIA RMBG-2.0 / 1.4 | 인물 마스크 (`dev/cardstudio/cutout.py`) | **비상업.** 상업적으로 쓰려면 별도 계약 필요. 대체 모델은 아래 표 |
| 샘플 그림 3장 (`dev/samples`)과 마스크 (`site/img/game/sample-knight-mask.webp`) | 포일 확인판, 연습장의 윤곽 자르기 | 원본 게임 레포의 그림. 만든 모델과 LoRA의 라이선스 **확인 필요** |
| 포일 질감 (`site/img/foil`) | 포일 | `dev/tools/make_textures.py`로 직접 생성 |
| 글꼴 | 전체 | 파일을 넣지 않고 기기에 있는 글꼴 사용 |
| 소리 | 게임 효과음 | 파일 없음. `site/js/game/sound.js`가 직접 만들어 냄 |
| 그림이 없는 자리의 파일명 | 게임 카드, 배경, 인물 | `textImage.js`가 글자만 적은 SVG |

## 배경 제거 모델 대안 (2026-12 조사)

`dev/.env`의 `TG_RMBG_MODEL`로 바꿔 끼움. **아직 이 프로젝트에서 돌려 보지 않음.** 쓰기 전에 배포처의 LICENSE를 직접 확인할 것.

| 모델 | 가중치 라이선스 (모델 카드 표시) | 메모 |
|---|---|---|
| [BiRefNet](https://huggingface.co/ZhengPeng7/BiRefNet) | MIT | 첫 후보. RMBG-2.0과 부르는 방법이 같아서 `TG_RMBG_MODEL=ZhengPeng7/BiRefNet`만으로 될 것으로 보임. 학습 데이터 일부에 연구용 조건이 있다는 지적이 있음 |
| [ToonOut](https://huggingface.co/joelseytre/toonout) | MIT (학습 데이터는 CC-BY 4.0) | BiRefNet을 애니메이션 그림에 맞춰 다시 학습. 그림체에는 가장 맞지만 불러오는 코드를 고쳐야 할 수 있음 |
| [BEN2](https://huggingface.co/PramaLLC/BEN2) | MIT | 부르는 방법이 달라 `cutout.py`를 고쳐야 함. 연구용이라고 적은 재배포본도 있어 원본 확인 필요 |
