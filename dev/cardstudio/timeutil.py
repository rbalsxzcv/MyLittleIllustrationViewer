"""KST(한국 표준시) 시간 유틸. 모든 시각은 '+09:00'이 붙은 ISO 문자열로 저장합니다."""
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))


def now():
    return datetime.now(KST)


def now_iso():
    return now().replace(microsecond=0).isoformat()


def stamp():
    """파일/작업 이름용: 20261119-130501"""
    return now().strftime("%Y%m%d-%H%M%S")
