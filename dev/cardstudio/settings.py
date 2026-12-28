"""작업 환경 설정 (dev/settings.json, git에 안 올라감). 키는 여기에 넣지 않고 dev/secrets/에만."""
import copy
import threading

from . import config, store

_lock = threading.Lock()
LORA_MAX = 8

DEFAULTS = {
    "aiPrompt": True,  # False면 LLM 대신 입력값 + 기본 태그
    "comfy": {
        "url": "http://127.0.0.1:8188",
        "loader": "checkpoint",  # 'checkpoint'(한 파일) | 'split'(확산 모델 + 텍스트 인코더 + VAE)
        "checkpoint": "",
        "unet": "",
        "weightDtype": "default",
        "clip": "",
        "clipType": "stable_diffusion",
        "vae": "",
        "resolution": "sdxl",  # 'sdxl'(832×1216) | 'sd15'(512×768)
        "steps": 28,
        "cfg": 6.0,
        "sampler": "euler_ancestral",
        "scheduler": "normal",
        "quality": "masterpiece, best quality, safe",
        "hires": {"scale": 1.25, "steps": 13, "denoise": 0.4},
        "negative": "worst quality, low quality, lowres, blurry, jpeg artifacts, bad anatomy, bad hands, extra fingers, missing fingers, text, watermark, signature, artist name, nsfw",
        # 인물 칸이 있는 카드는 person, 비운 카드는 scene
        "loraProfiles": {"person": {"loras": [], "trigger": ""}, "scene": {"loras": [], "trigger": ""}},
    },
}


def _num(v, lo, hi, default, conv=float):
    try:
        n = conv(v)
    except (TypeError, ValueError, OverflowError):
        return default
    return default if n != n else max(lo, min(hi, n))


def _lora_profile(p):
    p = p if isinstance(p, dict) else {}
    loras = []
    for l in p.get("loras") if isinstance(p.get("loras"), list) else []:
        name = str(l.get("name") or "").strip()[:300] if isinstance(l, dict) else ""
        if name:
            loras.append({"name": name, "model": round(_num(l.get("model"), -5, 5, 1.0), 3), "clip": round(_num(l.get("clip"), -5, 5, 1.0), 3), "on": l.get("on", True) is not False})
    return {"loras": loras[:LORA_MAX], "trigger": str(p.get("trigger") or "")[:500]}


def _merge(base, extra):
    out = copy.deepcopy(base)
    for k, v in (extra or {}).items():
        if k in out:
            out[k] = _merge(out[k], v) if isinstance(out[k], dict) and isinstance(v, dict) else v
    return out


def clean(s):
    """값 범위 정리 (잘못된 값은 기본값으로)"""
    d = DEFAULTS["comfy"]
    c = s["comfy"] = s["comfy"] if isinstance(s.get("comfy"), dict) else copy.deepcopy(d)
    s["aiPrompt"] = s.get("aiPrompt") is not False
    url = str(c.get("url") or d["url"]).strip().rstrip("/")
    c["url"] = url if url.startswith(("http://", "https://")) else d["url"]
    c["loader"] = c["loader"] if c.get("loader") in ("checkpoint", "split") else "checkpoint"
    c["resolution"] = c["resolution"] if c.get("resolution") in ("sdxl", "sd15") else "sdxl"
    for k in ("checkpoint", "unet", "clip", "vae", "quality"):
        c[k] = str(c.get(k) or "")[:300]
    for k in ("weightDtype", "clipType", "sampler", "scheduler"):
        c[k] = str(c.get(k) or d[k])[:60]
    c["steps"] = _num(c.get("steps"), 1, 150, d["steps"], int)
    c["cfg"] = _num(c.get("cfg"), 1.0, 30.0, d["cfg"])
    h = c.get("hires") if isinstance(c.get("hires"), dict) else {}
    c["hires"] = {
        "scale": round(_num(h.get("scale"), 1.0, 2.0, d["hires"]["scale"]), 2),
        "steps": _num(h.get("steps"), 1, 50, d["hires"]["steps"], int),
        "denoise": round(_num(h.get("denoise"), 0.1, 0.9, d["hires"]["denoise"]), 2),
    }
    c["negative"] = str(c.get("negative") or "")[:2000]
    lp = c.get("loraProfiles") if isinstance(c.get("loraProfiles"), dict) else {}
    c["loraProfiles"] = {k: _lora_profile(lp.get(k)) for k in d["loraProfiles"]}
    return s


def load():
    try:
        raw = store.read_json(config.SETTINGS, {})
    except store.JsonError:
        raw = {}
    return clean(_merge(DEFAULTS, raw if isinstance(raw, dict) else {}))


def save(new):
    with _lock:
        merged = clean(_merge(load(), new if isinstance(new, dict) else {}))
        store.write_json(config.SETTINGS, merged)
        return merged
