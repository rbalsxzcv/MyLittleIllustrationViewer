"""포일 카드 스튜디오 개발자 툴.

    (가상환경을 켠 상태에서) python server.py  → http://127.0.0.1:5051

내 컴퓨터(127.0.0.1)에서만 접속할 수 있고, 인터넷에 공개되지 않습니다.
"""
import os
import socket
import sys
import threading
import webbrowser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cardstudio import config, genai  # noqa: E402
from cardstudio.api import app  # noqa: E402


def port_in_use(port):
    """Windows는 같은 포트에 서버를 두 개 켤 수 있어서, 예전 서버가 계속 응답하는 일을 막으려고 직접 확인"""
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


def main():
    url = f"http://127.0.0.1:{config.PORT}"
    if port_in_use(config.PORT):
        sys.exit(f"{config.PORT} 포트에 이미 서버가 켜져 있어요. 예전 서버를 켠 터미널에서 Ctrl + C로 끄고 다시 실행해 주세요.\n"
                 f"터미널을 못 찾겠으면 PowerShell에서: Get-NetTCPConnection -LocalPort {config.PORT} -State Listen | ForEach-Object {{ Stop-Process -Id $_.OwningProcess }}")
    mode = "모의 모드 (TG_MOCK=1)" if config.FORCE_MOCK else (f"키 없음 → 기본 태그 사용 ({genai.status()['keyProblem']})" if genai.is_mock() else "Vertex AI")
    print(f"포일 카드 스튜디오 개발자 툴\n 주소: {url}\n LLM: {mode}\n 종료: Ctrl + C")
    if os.getenv("TG_NO_BROWSER") != "1":
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    # 127.0.0.1에만 열기 → 같은 와이파이의 다른 기기에서도 접속 불가
    app.run(host="127.0.0.1", port=config.PORT, debug=False, threaded=True)


if __name__ == "__main__":
    main()
