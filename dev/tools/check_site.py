"""배포물 검사: site/에 공개하면 안 되는 것이 없는지. 문제가 있으면 종료 코드 1
표준 라이브러리만 사용 (내보내기와 GitHub Actions가 함께 씀): python dev/tools/check_site.py [site 폴더]"""
import json
import re
import sys
from pathlib import Path

ALLOWED_KEYS = {"id", "name", "rarity", "art", "thumb", "mask", "createdAt"}
ALLOWED_EXT = {".html", ".css", ".js", ".json", ".webp", ".svg", ".txt"}
SECRET = re.compile(rb"-----BEGIN [A-Z ]*PRIVATE KEY|\"private_key\"|AIza[0-9A-Za-z_-]{30}|hf_[A-Za-z0-9]{30}|GOOGLE_APPLICATION_CREDENTIALS")
META = (b"EXIF", b"XMP ")


def webp_chunks(data):
    pos, out = 12, []
    while pos + 8 <= len(data):
        out.append(data[pos : pos + 4])
        size = int.from_bytes(data[pos + 4 : pos + 8], "little")
        pos += 8 + size + (size & 1)
    return out


def check(site):
    site, problems, names = Path(site), [], set()
    for p in site.rglob("*"):
        if not p.is_file():
            continue
        rel = p.relative_to(site).as_posix()
        names.add(rel)
        if p.name.startswith(".") or p.suffix not in ALLOWED_EXT:
            problems.append(f"{rel}: 배포하지 않는 파일 형식")
            continue
        data = p.read_bytes()
        if p.suffix == ".webp":
            if any(c in META for c in webp_chunks(data)):
                problems.append(f"{rel}: 그림에 메타데이터가 있음 (프롬프트가 들어 있을 수 있음)")
        elif SECRET.search(data):
            problems.append(f"{rel}: 키로 보이는 내용")
    try:
        cards = json.loads((site / "data" / "cards.json").read_text(encoding="utf-8"))["cards"]
    except (OSError, ValueError, KeyError) as e:
        return [*problems, f"data/cards.json을 읽을 수 없음: {e}"]
    for name, group, private in (("cards", "cards", {"conti"}), ("events", "events", {"note", "status"})):  # 게임: 콘티와 작성자 메모
        path = site / "data" / "game" / f"{name}.json"
        if path.exists():
            for x in json.loads(path.read_text(encoding="utf-8")).get(group, []):
                if private & set(x):
                    problems.append(f"game/{name}.json {x.get('id')}: 공개하지 않는 항목 {sorted(private & set(x))}")
    path = site / "data" / "game" / "scenes.json"
    if path.exists():
        for group in json.loads(path.read_text(encoding="utf-8")).values():
            problems += [f"game/scenes.json {x.get('id')}: 공개하지 않는 항목 ['conti']" for x in group if "conti" in x]
    used = set()
    for c in cards:
        extra = set(c) - ALLOWED_KEYS
        if extra:
            problems.append(f"cards.json {c.get('id')}: 공개하지 않는 항목 {sorted(extra)}")
        for key in ("art", "thumb", "mask"):
            if c.get(key):
                path = c[key].split("?")[0]
                used.add(path)
                if path not in names:  # 대소문자까지 정확히
                    problems.append(f"cards.json {c.get('id')}: {path} 파일이 없음")
    problems += [f"{n}: 목록에 없는 카드 그림" for n in sorted(names) if n.startswith("cards/") and n not in used]
    return problems


if __name__ == "__main__":
    found = check(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "site")
    print("\n".join(found) or "배포물 검사 통과")
    sys.exit(1 if found else 0)
