"""Vertex AI 서비스 계정 키(JSON). dev/secrets/에 넣은 파일을 찾아 읽습니다.

파일 이름은 아무거나 괜찮습니다. 키 파일 이름에는 보통 프로젝트 ID가 들어 있으므로
내용뿐 아니라 파일 이름과 경로도 안내 문구에 넣지 않습니다.
"""
import json

from . import config

NEEDED = ("project_id", "private_key", "client_email", "token_uri")


def _read(path):
    """서비스 계정 키면 dict, 아니면 None"""
    try:
        info = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return None
    if not isinstance(info, dict) or info.get("type") != "service_account":
        return None
    return info if all(isinstance(info.get(k), str) and info[k].strip() for k in NEEDED) else None


def load():
    """(키 dict 또는 None, 쓸 수 없는 이유 또는 None). 부를 때마다 읽으므로 서버를 다시 켜지 않아도 됨"""
    files = sorted(p for p in config.SECRETS.glob("*") if p.suffix.lower() == ".json" and p.is_file())
    if not files:
        return None, "dev/secrets 폴더에 Vertex AI 서비스 계정 키(JSON) 파일을 넣어 주세요"
    if len(files) > 1:
        return None, f"dev/secrets 폴더에 JSON 파일이 {len(files)}개 있어요. 쓸 키 하나만 남겨 주세요"
    info = _read(files[0])
    if info is None:
        return None, "dev/secrets 폴더의 JSON 파일이 서비스 계정 키가 아니에요. Google Cloud 콘솔에서 받은 파일을 그대로 넣어 주세요"
    return info, None


def hide(text):
    """문구에서 키 폴더 경로, 파일 이름, 프로젝트 ID, 계정 정보 가리기"""
    info = load()[0] or {}
    secrets = [str(p) for p in config.SECRETS.glob("*.json")] + [p.name for p in config.SECRETS.glob("*.json")]
    secrets += [str(config.SECRETS)] + [info.get(k) for k in ("private_key", "client_email", "private_key_id", "client_id", "project_id")]
    for s in secrets:
        if s:
            text = text.replace(s, "***").replace(json.dumps(s)[1:-1], "***")  # 뒤는 \\와 줄바꿈이 풀려 적힌 꼴
    return text
