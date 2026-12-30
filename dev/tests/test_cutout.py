"""누끼 프로세스: torch는 한 프로세스의 메인 스레드에서만 쓰고, 그 프로세스가 죽어도 서버는 살아 있어야 함"""
import os
import threading
import unittest
from unittest import mock

from .base import Base

from PIL import Image

from cardstudio import cutout


def where():
    return os.getpid(), threading.current_thread() is threading.main_thread()


def crash(_img=None):
    os._exit(1)


class WorkerTest(Base):
    def setUp(self):
        super().setUp()
        self.addCleanup(self.stop)
        p = mock.patch.dict(cutout._state)
        p.start()
        self.addCleanup(p.stop)

    def stop(self):
        if cutout._pool:
            cutout._pool.shutdown()
        cutout._pool = None

    def test_requests_share_one_main_thread(self):
        seen = []
        for _ in range(3):  # Flask처럼 요청마다 새 스레드
            t = threading.Thread(target=lambda: seen.append(cutout._run_in_worker(where)))
            t.start()
            t.join()
        self.assertEqual(len(seen), 3)
        self.assertEqual(len(set(seen)), 1)
        pid, is_main = seen[0]
        self.assertNotEqual(pid, os.getpid())
        self.assertTrue(is_main)

    def test_crash_falls_back_and_recovers(self):
        img = Image.new("RGB", (64, 64), (255, 255, 255))
        with mock.patch.object(cutout, "libs_installed", lambda: True), mock.patch.object(cutout, "_worker_mask", crash):
            full, method, warning = cutout.cutout_full(img)
        self.assertEqual((full.size, method), (img.size, "simple"))
        self.assertIn("꺼졌어요", warning)
        self.assertTrue(cutout._run_in_worker(where)[1])  # 다음 요청은 새 프로세스로


if __name__ == "__main__":
    unittest.main()
