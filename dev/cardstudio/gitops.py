"""배포용 git: site/만 커밋하고, 확인을 받았을 때만 푸시."""
import os
import shutil
import subprocess

from . import config


def _git(*args, timeout=60):
    # 로그인 창을 기다리며 멈추지 않게: 터미널 입력을 끔 (Git Credential Manager 창은 그대로 뜸)
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    try:
        r = subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=config.ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout, env=env)
    except subprocess.TimeoutExpired:
        return {"cmd": "git " + " ".join(args), "code": -1, "out": f"{timeout}초 안에 끝나지 않아 멈췄어요"}
    return {"cmd": "git " + " ".join(args), "code": r.returncode, "out": (r.stdout + r.stderr).strip()}


def _available():
    return bool(shutil.which("git")) and _git("rev-parse", "--is-inside-work-tree")["code"] == 0


def status():
    """브랜치, site/의 바뀐 파일, 아직 푸시하지 않은 커밋"""
    if not _available():
        return {"available": False}
    branch = _git("symbolic-ref", "--short", "HEAD")
    name = branch["out"] if branch["code"] == 0 else ""
    raw = _git("status", "--porcelain", "-uall", "--no-renames", "--", "site")["out"]
    files = [{"state": line[:2].strip(), "path": line[2:].strip().strip('"')} for line in raw.splitlines() if line.strip()]
    remote = _git("remote", "get-url", "origin")["code"] == 0
    upstream = _git("rev-parse", "--verify", "-q", f"refs/remotes/origin/{name}")["code"] == 0
    rng = [f"origin/{name}..HEAD"] if upstream else ["HEAD"]
    commits = []
    log = _git("log", "--format=%h%x09%s", "-n", "50", *rng)
    for line in log["out"].splitlines() if log["code"] == 0 else []:
        h, _, subject = line.partition("\t")
        changed = _git("show", "--format=", "--name-only", h)["out"].splitlines()
        commits.append({"hash": h, "subject": subject, "outside": sum(1 for f in changed if f and not f.startswith("site/"))})
    return {"available": True, "branch": name, "hasRemote": remote, "files": files, "unpushed": commits}


def commit_site(message):
    """site/ 안의 변경만 커밋. 이미 스테이징한 다른 파일은 그대로 두고 커밋에 넣지 않음"""
    message = " ".join(str(message or "").split())[:200] or "카드 업데이트"
    if not status().get("files"):
        raise ValueError("site/에 커밋할 변경이 없어요")
    log = [_git("add", "-A", "--", "site")]
    if log[-1]["code"] == 0:
        log.append(_git("commit", "-m", message, "--", "site"))
    return log


def push(confirmed, expected_head):
    """확인 창에서 본 커밋 그대로일 때만 푸시 (강제 푸시는 하지 않음)"""
    if confirmed is not True:
        raise ValueError("푸시하려면 확인이 필요해요")
    s = status()
    if not s.get("available") or not s["hasRemote"]:
        raise ValueError("원격 저장소(origin)가 없어요")
    if not s["branch"]:
        raise ValueError("브랜치에 있지 않아서 푸시할 수 없어요")
    head = s["unpushed"][0]["hash"] if s["unpushed"] else None
    if head is None:
        raise ValueError("푸시할 커밋이 없어요")
    if head != expected_head:
        raise ValueError("확인한 뒤에 커밋이 바뀌었어요. 다시 확인해 주세요")
    return [_git("push", "-u", "origin", f"HEAD:refs/heads/{s['branch']}", timeout=180)]
