"""게임: 윤곽 자르기 길, 내보내기, 배포되는 게임 데이터"""
import json
import unittest

from PIL import Image, ImageDraw

from .base import DEV, PERSON, Base

from cardstudio import cards, config, export, imaging, jobs, outline, store


def mask_of(draw, size=(630, 880)):
    m = Image.new("L", size, 0)
    draw(ImageDraw.Draw(m))
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    out.putalpha(m)
    return out


class OutlineTest(unittest.TestCase):
    def test_circle_is_one_closed_line(self):
        r = outline.trace(mask_of(lambda d: d.ellipse((150, 250, 480, 580), fill=255)))
        self.assertEqual(len(r["lines"]), 1)
        self.assertEqual(r["lines"][0][0], r["lines"][0][-1])
        for x, y in r["lines"][0]:
            self.assertAlmostEqual(((x * 630 - 315) ** 2 + (y * 880 - 415) ** 2) ** 0.5, 165, delta=14)

    def test_islands_holes_and_thin_parts_are_ignored(self):
        def draw(d):
            d.ellipse((150, 250, 480, 580), fill=255)
            d.ellipse((280, 380, 350, 450), fill=0)
            d.ellipse((20, 20, 90, 90), fill=255)
            d.line((315, 260, 315, 60), fill=255, width=12)

        r = outline.trace(mask_of(draw))
        self.assertEqual(len(r["lines"]), 1)
        self.assertGreater(min(y for _, y in r["lines"][0]), 200 / 880)

    def test_card_edge_is_not_a_line_to_cut(self):
        r = outline.trace(mask_of(lambda d: d.rectangle((200, 300, 430, 880), fill=255)))
        self.assertEqual(len(r["lines"]), 1)
        a, b = r["lines"][0][0], r["lines"][0][-1]
        self.assertGreater(min(a[1], b[1]), 0.95)
        self.assertGreater(abs(a[0] - b[0]), 0.25)

    def test_nothing_to_cut(self):
        self.assertIsNone(outline.trace(mask_of(lambda d: None)))
        self.assertIsNone(outline.trace(mask_of(lambda d: d.rectangle((0, 0, 630, 880), fill=255))))


class OutlineExportTest(Base):
    def test_follows_mask_and_keeps_placeholders(self):
        path = config.SITE / "data" / "game" / "outlines.json"
        store.write_json(path, {"sample_x": {"lines": [], "poly": []}, "card_9999": {"lines": [], "poly": []}})
        job = jobs.create({**PERSON, "name": "카드"})
        imaging.generate_attempt(job)
        c = cards.approve(job, 1, "holo")
        mask_of(lambda d: d.ellipse((150, 250, 480, 580), fill=255)).save(cards.folder(c["id"]) / "mask.webp")
        self.assertEqual(export.run()["problems"], [])
        self.assertEqual(set(store.read_json(path)), {"sample_x", c["id"]})
        cards.update(c["id"], {"useMask": False})
        export.run()
        self.assertEqual(set(store.read_json(path)), {"sample_x"})


class GameDataTest(unittest.TestCase):
    def test_placeholders_are_complete(self):
        site = DEV.parent / "site"
        load = lambda n: json.loads((site / "data" / "game" / f"{n}.json").read_text(encoding="utf-8"))  # noqa: E731
        outlines = load("outlines")
        for c in load("placeholders")["cards"]:
            self.assertFalse(store.CARD_ID_RE.match(c["id"]))
            for key in ("art", "mask"):
                self.assertTrue(key not in c or (site / c[key]).is_file(), c)
            self.assertEqual("mask" in c, c["id"] in outlines)


if __name__ == "__main__":
    unittest.main()
