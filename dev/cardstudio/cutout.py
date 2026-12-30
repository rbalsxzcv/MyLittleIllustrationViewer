"""인물 마스크: BRIA RMBG(로컬 AI 모델) → 원본과 같은 크기의 알파.

원본 색은 건드리지 않고 마스크만 가져옵니다. 여백을 자르지 않으므로 그림과 위치가 정확히 맞습니다.
torch / transformers가 없거나 불러오기에 실패하면 '간단 모드'(단색 배경 지우기)로 처리하고 method='simple'을 돌려줍니다.
카드 그림은 배경이 복잡해서 간단 모드의 마스크는 쓰지 않습니다 (cards.py 참고).

torch는 서버가 아니라 따로 띄운 프로세스 하나의 메인 스레드에서만 씁니다 (_run_in_worker).
Windows + Python 3.15 + torch 2.14에서는 torch를 처음 불러온 스레드가 아닌 곳에서 쓰면 프로세스째 죽는데,
Flask는 요청마다 새 스레드를 쓰기 때문입니다. 나눠 두면 torch가 죽어도 서버는 계속 켜져 있습니다.

※ BRIA RMBG 모델은 비상업 라이선스입니다. 상업적으로 쓰려면 BRIA와 별도 계약이 필요합니다.
"""
import importlib.util
import multiprocessing
import os
import signal
import threading
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool

from PIL import Image, ImageFilter

from . import config, images

_lock = threading.Lock()
_pool = None
_state = {"loaded": False, "error": None, "device": None}  # 서버 쪽: 화면에 보여 줄 상태
_worker = {"model": None, "kind": None, "error": None, "tried": False, "device": None}  # 누끼 프로세스 쪽: 불러온 모델


def libs_installed():
    return all(importlib.util.find_spec(m) is not None for m in ("torch", "torchvision", "transformers"))


def status():
    return {
        "installed": libs_installed(),
        "loaded": _state["loaded"],
        "model": config.RMBG_MODEL,
        "device": _state["device"],
        "error": _state["error"],
    }


def _init_worker():
    """누끼 프로세스 시작: Ctrl + C는 서버가 처리하고, 서버가 강제로 꺼지면 같이 꺼짐 (그래픽 메모리를 붙잡지 않게)"""
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    parent = multiprocessing.parent_process()
    threading.Thread(target=lambda: (parent.join(), os._exit(0)), daemon=True).start()


def _run_in_worker(fn, *args):
    """누끼 프로세스의 메인 스레드에서 실행. 프로세스가 죽었으면 버리고 다음 요청 때 새로 띄움"""
    global _pool
    with _lock:
        if _pool is None:
            _pool = ProcessPoolExecutor(1, mp_context=multiprocessing.get_context("spawn"), initializer=_init_worker)
        pool = _pool
    try:
        return pool.submit(fn, *args).result()
    except BrokenProcessPool:
        with _lock:
            if _pool is pool:
                _pool = None
        pool.shutdown(wait=False)
        _state["loaded"] = False
        raise RuntimeError("배경 제거 프로세스가 갑자기 꺼졌어요. 다시 시도하면 새로 켜요") from None


def _rmbg_mask(img):
    """RMBG로 전경 마스크 계산 → 원본(img)과 정확히 같은 크기의 L 마스크 (쓸 수 없으면 None)"""
    if not libs_installed():
        _state["error"] = "torch/transformers 미설치 → 간단 모드 사용"
        return None
    mask, state = _run_in_worker(_worker_mask, img)
    _state.update(state)
    return mask


# ── 아래 _load, _worker_mask는 누끼 프로세스 안에서만 실행 ──
def _load():
    """모델을 처음 쓸 때 한 번만 불러옴 (몇 초~수십 초 걸릴 수 있음)"""
    if _worker["model"] is not None or _worker["tried"]:
        return _worker["model"]
    _worker["tried"] = True
    # transformers 5의 병렬 불러오기는 Windows + Python 3.15에서 프로세스째 죽음 (접근 위반) → 차례로 불러옴
    os.environ.setdefault("HF_DEACTIVATE_ASYNC_LOAD", "1")
    try:
        import torch

        device = "cuda" if torch.cuda.is_available() else "cpu"
        model_id = config.RMBG_MODEL
        if "1.4" in model_id:
            from transformers import pipeline

            _worker["model"] = pipeline("image-segmentation", model=model_id, trust_remote_code=True, device=0 if device == "cuda" else -1)
            _worker["kind"] = "pipeline"
        else:
            from transformers import AutoModelForImageSegmentation

            model = AutoModelForImageSegmentation.from_pretrained(model_id, trust_remote_code=True)
            model.to(device).eval()
            _worker["model"] = model
            _worker["kind"] = "rmbg2"
        _worker["device"] = device
        _worker["error"] = None
    except Exception as e:  # 모델 다운로드 실패, 라이선스 미동의 등
        _worker["error"] = f"RMBG 불러오기 실패: {e}"
        _worker["model"] = None
    return _worker["model"]


def _as_mask(out):
    """모델 출력 그림에서 마스크만: RGBA면 알파 채널, 아니면 흑백(L)"""
    if out.mode in ("RGBA", "LA") or (out.mode == "P" and "transparency" in out.info):
        return out.convert("RGBA").getchannel("A")
    return out.convert("L")


def _upscale_mask(mask, size):
    """마스크를 원본 크기로 고품질 확대 (실수 정밀도로 LANCZOS → 0~255로 자르고 L)"""
    if mask.size == size:
        return mask.convert("L") if mask.mode != "L" else mask
    import numpy as np

    f = np.asarray(mask.convert("F").resize(size, Image.LANCZOS), dtype=np.float32)
    return Image.fromarray(np.clip(np.rint(f), 0, 255).astype(np.uint8), mode="L")


def _worker_mask(img):
    """returns: (L 마스크 또는 None, 서버에 알려 줄 상태)"""
    model = _load()
    mask = _predict(model, img) if model is not None else None
    return mask, {"loaded": model is not None, "error": _worker["error"], "device": _worker["device"]}


def _predict(model, img):
    if _worker["kind"] == "pipeline":
        return _upscale_mask(_as_mask(model(img, return_mask=True)), img.size)

    import numpy as np
    import torch
    from torchvision import transforms

    transform = transforms.Compose(
        [
            transforms.Resize((1024, 1024)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ]
    )
    tensor = transform(img.convert("RGB")).unsqueeze(0).to(_worker["device"])
    with torch.no_grad():
        pred = model(tensor)[-1].sigmoid().cpu()[0].squeeze()
    # 8비트로 줄이기 전에 실수(0~255) 그대로 확대 → 계단/띠 없이 부드러운 가장자리
    small = Image.fromarray((pred.numpy().astype(np.float32) * 255.0), mode="F")
    return _upscale_mask(small, img.size)


def refine_mask(mask, erode_px=None, feather_px=None):
    """흰 테두리 없애기: erode_px만큼 깎고(MinFilter) feather_px만큼 부드럽게(GaussianBlur)"""
    erode_px = config.CUTOUT_ERODE_PX if erode_px is None else erode_px
    feather_px = config.CUTOUT_FEATHER_PX if feather_px is None else feather_px
    if erode_px > 0:
        mask = mask.filter(ImageFilter.MinFilter(2 * int(erode_px) + 1))
    if feather_px > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(feather_px))
    return mask


def cutout_full(original):
    """배경 제거: 원본과 같은 W×H의 RGBA
    returns: (RGBA 이미지, 'rmbg' | 'simple', 경고 메시지 또는 None)
    """
    base = original.convert("RGB")
    warning, method = None, "rmbg"
    try:
        mask = _rmbg_mask(base)
    except Exception as e:  # noqa: BLE001 — 모델 오류는 간단 모드로
        mask = None
        _state["error"] = f"RMBG 실행 오류: {e}"
    if mask is None:
        method, warning = "simple", _state["error"]
        full = images.simple_cutout(base)
    else:
        full = base.convert("RGBA")
        full.putalpha(refine_mask(mask))
    if full.size != original.size:
        raise RuntimeError(f"배경 제거 결과 크기가 원본과 달라요 ({full.size} ≠ {original.size})")
    return full, method, warning
