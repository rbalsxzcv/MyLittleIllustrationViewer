"""일괄 생성: 그림이 필요한 에셋 찾기, 그리기, 승인하면 연결"""
import json
import threading
import time
from unittest import mock

from cardstudio import assets, cards, config, export, gamedata, genai, jobs, store

from .test_game import GameBase


class AssetTest(GameBase):
    def keys(self):
        return {a["key"] for a in self.call("get", "/api/assets")}

    def draw(self, key, **more):
        return self.call("post", "/api/assets/draw", {"key": key, **more})

    def test_lists_everything_without_a_picture(self):
        found = {a["key"]: a for a in self.call("get", "/api/assets")}
        self.assertEqual({k for k in found if k.startswith("card:")}, {f"card:{c['id']}" for c in gamedata.read_cards()["cards"] if not c.get("art")})
        self.assertIn("background:street", found)
        self.assertIn("character:loan_shark:smile", found)
        self.assertNotIn("character:rival:smile", found, "이벤트에 안 나오는 표정은 빼고")
        self.assertFalse(any("narrator" in k for k in found))
        self.assertEqual((found["card:g001"]["file"], found["character:loan_shark:smile"]["file"]), ("g001.webp", "loan_shark-smile.webp"))
        self.assertEqual([k for k, a in found.items() if not a["conti"]], [], "바로 그릴 수 있게 콘티가 모두 있음")

    def test_people_in_a_card(self):
        by = {a["id"]: a["person"] for a in assets.missing()}
        self.assertEqual([by[i] for i in ("g001", "g007", "g019", "g050", "g058")], [True, False, True, True, False])
        self.assertIn("no humans", self.draw("card:g007")["attempts"][0]["prompt"])
        self.assertNotIn("no humans", self.draw("card:g050")["attempts"][0]["prompt"])
        self.assertNotIn("no humans", self.draw("card:g008", person=True)["attempts"][0]["prompt"])

    def test_draw_approve_and_link_a_card(self):
        job = self.draw("card:g007")
        row = next(a for a in self.call("get", "/api/assets") if a["key"] == "card:g007")
        self.assertEqual((row["job"]["id"], row["job"]["attempt"]), (job["id"], 1))
        card = self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "rarity": "illust"})
        self.assertEqual(next(c for c in gamedata.read_cards()["cards"] if c["id"] == "g007")["art"], card["id"])
        self.assertNotIn("card:g007", self.keys())
        self.assertIn("이미 그림이", self.call("post", "/api/assets/draw", {"key": "card:g007"}, 400)["error"])
        self.assertEqual(export.run()["problems"], [])

    def test_scenes_link_to_their_own_place(self):
        for key in ("background:hall", "character:loan_shark:smile"):
            job = self.draw(key)
            self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "rarity": "illust"})
            self.assertNotIn(key, self.keys())
        self.assertIn("character:loan_shark:normal", self.keys())
        shark = next(c for c in gamedata.read_scenes()["characters"] if c["id"] == "loan_shark")
        self.assertEqual(shark["images"], {"smile": "loan_shark-smile.webp"})
        self.assertEqual(cards.read_all(), [])

    def test_conti_is_needed_saved_and_never_published(self):
        self.call("put", "/api/game/scenes", {"kind": "background", "id": "street", "name": "골목", "conti": ""})
        self.assertIn("콘티", self.call("post", "/api/assets/draw", {"key": "background:street"}, 400)["error"])
        self.call("put", "/api/game/scenes", {"kind": "background", "id": "street", "name": "골목", "conti": "비밀 콘티"})
        self.call("put", "/api/game/scenes", {"kind": "background", "id": "street", "name": "새 골목"})
        self.assertEqual(next(a for a in assets.missing() if a["key"] == "background:street")["conti"], "비밀 콘티", "이름만 고치면 콘티는 그대로")
        self.assertEqual(export.run()["problems"], [])
        path = config.SITE / "data" / "game" / "scenes.json"
        self.assertNotIn("conti", path.read_text(encoding="utf-8"))
        data = json.loads(path.read_text(encoding="utf-8"))
        data["characters"][0]["conti"] = "x"
        path.write_text(json.dumps(data), encoding="utf-8")
        self.assertIn("conti", " ".join(export.check_site.check(config.SITE)))

    def test_failed_drawing_leaves_no_job(self):
        with mock.patch("cardstudio.imaging.genai.mock_image", side_effect=genai.GenError("끊김")):
            self.call("post", "/api/assets/draw", {"key": "card:g007"}, 502)
        self.assertEqual(jobs.open_by_asset(), {})
        self.call("post", "/api/assets/draw", {"key": "../x"}, 400)

    def test_saving_waits_for_a_reader(self):
        """목록을 읽는 순간에 저장해도 실패하지 않음 (Windows)"""
        path = config.HISTORY / "x" / "job.json"
        store.write_json(path, {"n": 0})
        reader = path.open(encoding="utf-8")
        threading.Thread(target=lambda: (time.sleep(0.1), reader.close())).start()
        store.write_json(path, {"n": 1})
        self.assertEqual(store.read_json(path), {"n": 1})
