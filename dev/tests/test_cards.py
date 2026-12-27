"""작업 기록, 승인, 마스크"""
import io
import unittest
from unittest import mock

from PIL import Image, PngImagePlugin

from .base import PERSON, SCENERY, Base, png

from cardstudio import cards, comfy, config, cutout, images, imaging, jobs, store


class JobTest(Base):
    def test_history_files_and_reload(self):
        job = jobs.create(PERSON)
        imaging.generate_attempt(job)
        jobs.reject(job, 1, " 손이 이상해요 ")
        imaging.generate_attempt(job, rewrite=True)
        folder = jobs.job_dir(job["id"])
        self.assertEqual((folder / "a01-reject.txt").read_text(encoding="utf-8"), "손이 이상해요")
        for name in ("a01-original.png", "a01-prompt.txt", "a02-original.png", "a02-prompt.txt"):
            self.assertTrue((folder / name).exists(), name)
        again = jobs.load(job["id"])
        self.assertEqual(jobs.reject_reasons(again), ["손이 이상해요"])
        self.assertEqual([a["n"] for a in again["attempts"]], [1, 2])
        self.assertEqual(jobs.list_jobs()[0]["attempts"], 2)

    def test_regenerate_keeps_prompt_new_seed(self):
        job = jobs.create(PERSON)
        imaging.generate_attempt(job, prompt="1girl, red scarf")
        imaging.generate_attempt(job)
        a, b = job["attempts"]
        self.assertEqual(a["corePrompt"], b["corePrompt"])
        self.assertNotEqual(a["seed"], b["seed"])

    def test_comfy_metadata_is_dropped(self):
        meta = PngImagePlugin.PngInfo()
        meta.add_text("workflow", "SECRET-WORKFLOW")
        job = jobs.create(PERSON)
        jobs.add_attempt(job, "p", png(pnginfo=meta))
        self.assertNotIn(b"SECRET-WORKFLOW", (jobs.job_dir(job["id"]) / "a01-original.png").read_bytes())

    def test_bad_ids(self):
        for bad in ("../x", "a/b", ""):
            with self.assertRaises(ValueError):
                jobs.job_dir(bad)


class ApproveTest(Base):
    def make(self, inp=PERSON, **kw):
        job = jobs.create(inp)
        imaging.generate_attempt(job)
        return job, cards.approve(job, 1, "special", **kw)

    def test_saved_fields_and_sizes(self):
        job, c = self.make()
        self.assertEqual(c["id"], "card_0001")
        self.assertEqual(c["conti"]["scene"], PERSON["scene"])
        art, mask, thumb = (images.open_image(config.WORKSPACE / c[k]) for k in ("art", "mask", "thumb"))
        self.assertEqual(art.size, mask.size)
        self.assertAlmostEqual(art.width / art.height, 63 / 88, places=2)
        self.assertEqual(thumb.width, config.THUMB_W)
        self.assertEqual(jobs.load(job["id"])["approved"]["cardId"], c["id"])

    def test_mask_aligned_with_art(self):
        """같은 사각형을 그림과 마스크에 그려서, 자르고 줄인 뒤에도 같은 자리인지 (여러 크기)"""
        for size in ((832, 1216), (1040, 1520), (1664, 2432), (1000, 1000)):
            w, h = size
            box = (int(w * 0.35), int(h * 0.3), int(w * 0.6), int(h * 0.7))
            art = Image.new("RGB", size)
            art.paste((255, 255, 255), box)
            full = Image.new("RGBA", size, (0, 0, 0, 0))
            full.paste((255, 255, 255, 255), box)
            with mock.patch.object(config, "FORCE_MOCK", False), mock.patch.object(cutout, "cutout_full", lambda _o, full=full: (full, "rmbg", None)):
                mask, method, _ = cards.make_mask(art, True)
            out = images.to_card(art).convert("L")
            self.assertEqual(method, "rmbg")
            self.assertEqual(out.size, mask.size)
            a, b = (i.point(lambda v: 255 if v > 127 else 0).getbbox() for i in (out, mask))
            self.assertEqual(a, b, size)

    def test_simple_mode_saves_no_mask(self):
        job = jobs.create(PERSON)
        jobs.add_attempt(job, "p", png())
        with mock.patch.object(config, "FORCE_MOCK", False), mock.patch.object(cutout, "_rmbg_mask", lambda _i: None):
            c = cards.approve(job, 1, "holo")
        self.assertIsNone(c["mask"])
        self.assertFalse(c["useMask"])
        self.assertFalse((cards.folder(c["id"]) / "mask.webp").exists())
        self.assertIn("카드 전체 포일", c["maskNote"])

    def test_bad_coverage_and_no_person(self):
        for level in (0, 255):
            full = Image.new("RGBA", (832, 1216), (0, 0, 0, level))
            with mock.patch.object(config, "FORCE_MOCK", False), mock.patch.object(cutout, "cutout_full", lambda _o, full=full: (full, "rmbg", None)):
                self.assertIsNone(cards.make_mask(Image.new("RGB", (832, 1216)), True)[0])
        self.assertIsNone(self.make(SCENERY)[1]["mask"])

    def test_reapprove_updates_same_card(self):
        job, c = self.make()
        cards.update(c["id"], {"name": "새 이름", "public": False})
        imaging.generate_attempt(job)
        c2 = cards.approve(job, 2, "gold")
        self.assertEqual((c2["id"], c2["name"], c2["public"], c2["rarity"]), (c["id"], "새 이름", False, "gold"))
        self.assertEqual(len(cards.read_all()), 1)

    def test_ids_are_never_reused(self):
        _, c = self.make()
        cards.delete(c["id"])
        self.assertEqual(self.make()[1]["id"], "card_0002")
        self.assertTrue(any(config.TRASH.iterdir()))
        (config.WORKSPACE / "ids.json").unlink()
        cards.write_all([])
        store.write_json(config.SITE / "data" / "cards.json", {"cards": [{"id": "card_0007"}]})
        self.assertEqual(self.make()[1]["id"], "card_0008")

    def test_replace_mask(self):
        _, c = self.make(SCENERY)
        size = images.open_image(config.WORKSPACE / c["art"]).size
        with self.assertRaisesRegex(ValueError, "비율"):
            cards.replace_mask(c["id"], png((500, 500), (255, 255, 255)))
        with self.assertRaisesRegex(ValueError, "비어"):
            cards.replace_mask(c["id"], png(size, (0, 0, 0)))
        with self.assertRaisesRegex(ValueError, "읽지 못했어요"):
            cards.replace_mask(c["id"], b"not an image")
        half = Image.new("L", (size[0] // 2, size[1] // 2), 0)
        half.paste(255, (0, 0, half.width // 2, half.height))
        buf = io.BytesIO()
        half.save(buf, "PNG")
        c = cards.replace_mask(c["id"], buf.getvalue())
        alpha = images.open_image(config.WORKSPACE / c["mask"]).getchannel("A")
        self.assertEqual(alpha.size, size)
        self.assertGreater(alpha.getpixel((10, 10)), 240)
        self.assertLess(alpha.getpixel((size[0] - 10, 10)), 15)
        self.assertTrue(c["useMask"])

    def test_cancel(self):
        import threading

        stop = threading.Event()
        stop.set()
        job = jobs.create(PERSON)
        with self.assertRaises(comfy.Cancelled):
            imaging.generate_attempt(job, cancel=stop)
        self.assertEqual(job["attempts"], [])


if __name__ == "__main__":
    unittest.main()
