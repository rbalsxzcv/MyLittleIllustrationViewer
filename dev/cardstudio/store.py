"""파일 읽기/쓰기: 원자적 JSON 저장, 휴지통, 카드 id 발급."""
import json
import os
import re
import shutil
import tempfile
import time
from pathlib import Path

from . import config
from .timeutil import stamp

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
CARD_ID_RE = re.compile(r"^card_(\d{4,})$")


class JsonError(Exception):
    pass


def valid_id(value):
    return isinstance(value, str) and bool(ID_RE.match(value))


def read_json(path, default=None):
    path = Path(path)
    if not path.exists():
        return default
    try:
        return json.loads(_retry(lambda: path.read_text(encoding="utf-8")))
    except json.JSONDecodeError as e:
        raise JsonError(f"{path.name}: JSON 문법 오류 ({e.lineno}행 {e.colno}열) {e.msg}") from e


def _retry(fn, tries=20):
    """Windows는 다른 요청이 읽는 중인 파일을 바꾸거나 옮기지 못함 → 잠깐 뒤에 다시"""
    for i in range(tries):
        try:
            return fn()
        except PermissionError:
            if i == tries - 1:
                raise
            time.sleep(0.03)


def write_json(path, obj):
    """임시 파일에 쓴 뒤 교체 → 저장 중 꺼져도 파일이 깨지지 않음"""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(obj, ensure_ascii=False, indent=2) + "\n")
    _retry(lambda: os.replace(tmp, path))


def move_to_trash(path):
    """삭제 대신 dev/trash로 이동 (실수 복구용)"""
    path = Path(path)
    if not path.exists():
        return
    config.TRASH.mkdir(parents=True, exist_ok=True)
    dst, n = config.TRASH / f"{stamp()}-{path.name}", 1
    while dst.exists():
        dst, n = config.TRASH / f"{stamp()}-{n}-{path.name}", n + 1
    _retry(lambda: os.replace(path, dst) if path.drive == dst.drive else shutil.move(str(path), str(dst)))


def next_card_id(existing):
    """card_0001 … 번호는 늘기만 하고 삭제해도 다시 쓰지 않음 (예전 링크가 다른 카드를 가리키지 않게).
    작업 공간을 잃어버려도 공개한 카드와 겹치지 않도록 site의 카드도 함께 봄"""
    path = config.WORKSPACE / "ids.json"
    saved = (read_json(path, {}) or {}).get("next", 1)
    public = read_json(config.SITE / "data" / "cards.json", {}) or {}
    ids = [*existing, *(c.get("id") for c in public.get("cards", []))]
    used = [int(m.group(1)) for m in (CARD_ID_RE.match(str(i or "")) for i in ids) if m]
    n = max([saved, *(u + 1 for u in used)])
    write_json(path, {"next": n + 1})
    return f"card_{n:04d}"
