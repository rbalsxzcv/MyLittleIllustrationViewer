"""site/version.json 만들기: 파일마다 내용 해시 → 주소 뒤에 ?v=로 붙여 예전 캐시가 남지 않게 함.
표준 라이브러리만 사용 (내보내기와 GitHub Actions가 함께 씀): python dev/tools/stamp.py [site 폴더]"""
import hashlib
import json
import sys
from pathlib import Path

VERSIONED = {".js", ".css", ".json"}


def stamp(site):
    site = Path(site)
    files = {}
    for p in sorted(site.rglob("*")):
        rel = p.relative_to(site).as_posix()
        if p.is_file() and p.suffix in VERSIONED and rel != "version.json":
            # 줄바꿈 차이(Windows/Linux)로 값이 달라지지 않게
            files[rel] = hashlib.sha256(p.read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:10]
    (site / "version.json").write_text(json.dumps({"files": files}, indent=1) + "\n", encoding="utf-8", newline="\n")
    return files


if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "site"
    print(f"version.json: {len(stamp(root))}개 파일")
