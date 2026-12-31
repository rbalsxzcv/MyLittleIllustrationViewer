"""그림 생성: 콘티 → 프롬프트 작성(LLM) → ComfyUI → 시도로 기록."""
import io
import random

from . import comfy, config, genai, jobs, prompts, settings
from .genai import GenError

ASPECTS = {"card": "2:3", "background": "16:9", "character": "2:3", "icon": "2:3"}


def write_prompt(inp, reasons=(), previous=None, kind="card"):
    """→ {prompt, negative, source}. source: 'ai' | 'mock'(LLM 설정 없음) | 'template'(AI 작성 꺼짐)"""
    s = settings.load()
    if not s["aiPrompt"] or genai.is_mock():
        prompt, negative = prompts.template_prompt(inp, reasons, kind)
        source = "mock" if s["aiPrompt"] else "template"
    else:
        data = genai.generate_json(prompts.writer_prompt(inp, config.style(), reasons, previous, kind))
        data = data if isinstance(data, dict) else {}
        prompt, negative, source = str(data.get("prompt") or "").strip(), str(data.get("negative") or "").strip(), "ai"
        if not prompt:
            raise GenError("LLM이 프롬프트를 만들지 못했어요. 다시 시도하거나 직접 입력해 주세요")
    person = prompts.has_person(inp)
    return {"prompt": prompts.enforce(prompt, person)[0], "negative": prompts.clean_negative(negative, person), "source": source}


def _assemble(inp, core, negative, c):
    """핵심 프롬프트 → 실제로 보낼 프롬프트/네거티브/LoRA"""
    person = prompts.has_person(inp)
    core, removed = prompts.enforce(core, person)
    if not core or core == "no humans":
        raise ValueError("프롬프트에 그릴 내용이 없어요")
    lp = c["loraProfiles"]["person" if person else "scene"]
    loras = comfy.active_loras(lp["loras"])
    full = prompts.merge_tags(c["quality"], lp["trigger"] if loras else "", core, config.style())
    neg = prompts.merge_tags(prompts.clean_negative(negative, person), prompts.negative_for(person), c["negative"])
    notes = [f"카드에 맞지 않는 태그를 뺐어요: {', '.join(removed)[:200]}"] if removed else []
    if c["cfg"] <= 1.0:
        notes.append("CFG 1이라 네거티브는 적용되지 않아요")
    text = full + f"\n\nNEGATIVE: {neg}"
    if loras:
        text += "\n\nLORA: " + ", ".join(f"{l['name']} (model {l['model']:g} / clip {l['clip']:g})" for l in loras)
    return {"full": full, "neg": neg, "loras": loras, "notes": notes, "text": text, "person": person}


def _check(cancel):
    if cancel is not None and cancel.is_set():
        raise comfy.Cancelled("중단했어요")


def generate_attempt(job, prompt=None, negative="", source="manual", rewrite=False, cancel=None):
    """작업에 시도 하나 추가
    - prompt를 주면 그대로 (확인 · 수정한 프롬프트)
    - 없으면: 처음이거나 rewrite(거절 후) → LLM이 작성, 이전 프롬프트와 모든 거절 사유를 함께 보냄
              그 외 → 직전 프롬프트로 다시 뽑기 (새 seed)
    """
    last = job["attempts"][-1] if job["attempts"] else None
    if prompt is None:
        if last and not rewrite:
            prompt, negative, source = last["corePrompt"], last["negative"], last["promptSource"] or "manual"
        else:
            w = write_prompt(job["input"], jobs.reject_reasons(job), last["corePrompt"] if last else None, jobs.kind_of(job))
            prompt, negative, source = w["prompt"], w["negative"], w["source"]
    _check(cancel)
    c = settings.load()["comfy"]
    a = _assemble(job["input"], prompt, negative, c)
    aspect = ASPECTS[jobs.kind_of(job)]
    if config.FORCE_MOCK:
        seed = random.randint(1, 2**31)
        image = genai.mock_image(comfy.SIZES[c["resolution"]][aspect], job["input"]["name"], f"a{len(job['attempts']) + 1:02d}-original.png")
        a["notes"].append("모의 모드 그림이에요 (TG_MOCK=1)")
    else:
        image, seed = comfy.generate(a["full"], a["neg"], aspect, c, cancel=cancel, loras=a["loras"])
    jobs.add_attempt(job, a["text"], image, {"corePrompt": prompt, "negative": negative or "", "seed": seed, "promptSource": source, "genWarning": " · ".join(a["notes"]) or None})
    return job


def hires_attempt(job, n, cancel=None):
    """고른 시도의 원본을 확대해서 짧은 img2img 한 번 → 새 시도"""
    src = jobs.get_attempt(job, n)
    if src.get("hires"):
        raise ValueError("이미 하이레스로 다듬은 시도예요 (원래 시도에서 다시 해 주세요)")
    _check(cancel)
    c = settings.load()["comfy"]
    hr = c["hires"]
    a = _assemble(job["input"], src["corePrompt"], src["negative"], c)
    original = jobs.original_path(job, src).read_bytes()
    if config.FORCE_MOCK:
        from PIL import Image

        img = Image.open(io.BytesIO(original))
        buf = io.BytesIO()
        img.resize((round(img.width * hr["scale"]), round(img.height * hr["scale"])), Image.LANCZOS).save(buf, "PNG")
        image, seed = buf.getvalue(), src["seed"]
        a["notes"].append("모의 모드: 확대만 했어요 (TG_MOCK=1)")
    else:
        image, seed = comfy.refine(a["full"], a["neg"], original, c, hr, cancel=cancel, loras=a["loras"], seed=src["seed"])
    jobs.add_attempt(job, a["text"], image, {"corePrompt": src["corePrompt"], "negative": src["negative"], "seed": seed, "promptSource": src["promptSource"], "genWarning": " · ".join(a["notes"]) or None, "hires": {"of": src["n"], **hr}})
    return job
