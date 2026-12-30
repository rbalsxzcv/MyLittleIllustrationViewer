"""테스트 공용: 작업물과 site/를 임시 폴더로 돌려서 실제 카드와 설정을 건드리지 않음"""
import io
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

DEV = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEV))

from PIL import Image  # noqa: E402

from cardstudio import config  # noqa: E402

PERSON = {"name": "비 오는 날", "person": "은발 소녀, 검은 우비", "scene": "비 내리는 골목", "composition": "옆모습", "mood": "푸른 밤", "extra": ""}
SCENERY = {**PERSON, "person": ""}


class Base(unittest.TestCase):
    mock_mode = True

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        site = self.tmp / "site"
        (site / "data").mkdir(parents=True)
        shutil.copy(DEV.parent / "site" / "rarities.json", site)
        (site / "data" / "cards.json").write_text('{"cards": []}', encoding="utf-8")
        values = dict(ROOT=self.tmp, SITE=site, GAME=self.tmp / "game", WORKSPACE=self.tmp / "workspace", HISTORY=self.tmp / "history", TRASH=self.tmp / "trash", SETTINGS=self.tmp / "settings.json", FORCE_MOCK=self.mock_mode, SECRETS=self.tmp / "secrets")
        p = mock.patch.multiple(config, **values)
        p.start()
        self.addCleanup(p.stop)


def png(size=(832, 1216), color=(90, 120, 160), **save):
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, "PNG", **save)
    return buf.getvalue()
