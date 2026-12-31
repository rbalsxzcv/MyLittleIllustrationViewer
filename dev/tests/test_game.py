"""게임 데이터: 설정, 카드, 이벤트 검사, 배경과 인물, 내보내기"""
import json
import re
import shutil

from .base import DEV, PERSON, Base

from cardstudio import api, cards, config, export, gamedata, imaging, jobs, prompts

H = {"X-Card-Studio": "1"}
SITE_GAME = DEV.parent / "site" / "data" / "game"


def engine_keys(path, name):
    """JS의 객체 리터럴에서 맨 바깥 키만"""
    src = (DEV.parent / "site" / "js" / "game" / path).read_text(encoding="utf-8")
    block = re.search(rf"const {name} = \{{\n(.*?)\n\}};", src, re.S).group(1)
    return set(re.findall(r"^  (\w+)[:(]", block, re.M))


class GameBase(Base):
    def setUp(self):
        super().setUp()
        shutil.copytree(DEV / "game", config.GAME)
        shutil.copytree(SITE_GAME, config.SITE / "data" / "game")
        self.c = api.app.test_client()

    def call(self, method, url, data=None, code=200):
        r = getattr(self.c, method)(url, json=data, headers=H)
        self.assertEqual(r.status_code, code, r.get_data(as_text=True))
        return r.get_json()

    def event(self, **over):
        return {**gamedata.blank_event(), "nodes": {"n1": {"type": "line", "speaker": "me", "text": "안녕", "next": "end"}, "end": {"type": "end"}}, **over}

    def texts(self, e):
        return " ".join(p["text"] for p in gamedata.check_event(e))


class SettingsTest(GameBase):
    def test_limits_and_save(self):
        good = {**gamedata.DEFAULTS, "principal": 1, "startMoney": 0, "deadline": 7, "cycle": 7, "rate": 0, "penalty": 1}
        self.assertEqual(self.call("put", "/api/game/settings", good), good)
        for key, value in (("principal", 0), ("startMoney", -1), ("deadline", 6), ("deadline", 366), ("cycle", 0), ("cycle", 91), ("rate", 101), ("penalty", 0.9), ("penalty", 5.1), ("deadline", 30.5), ("rate", "15"), ("principal", None), ("rate", True)):
            bad = {**gamedata.DEFAULTS, key: value}
            self.assertIn(gamedata.LIMITS[key][0], self.call("put", "/api/game/settings", bad, 400)["error"], (key, value))
        self.assertEqual(gamedata.read_settings(), good, "틀린 값은 저장하지 않음")

    def test_short_deadline_lists_lost_events(self):
        gamedata.update_event("ev_0002", {"schedule": {"when": "fixed_day", "day": 40, "phase": "day"}})
        late = self.call("post", "/api/game/settings/check", {**gamedata.DEFAULTS, "deadline": 30, "cycle": 30})["late"]
        self.assertEqual({e["id"] for e in late}, {"ev_0002", "ev_0005"})


class CardTest(GameBase):
    def test_whitelists_match_the_game(self):
        self.assertEqual(set(gamedata.OPS), engine_keys("battle/engine.js", "OPS"))
        self.assertEqual(set(gamedata.EFFECTS), engine_keys("rules/events.js", "EFFECTS"))

    def test_every_card_survives_saving_unchanged(self):
        for c in gamedata.read_cards()["cards"]:
            self.assertEqual(gamedata.update_card(c["id"], c), c, c["name"])

    def test_edit_and_reject(self):
        c = self.call("put", "/api/game/cards/g007", {"name": "새 부싯돌", "cost": 2, "kind": "character", "id": "x"})
        self.assertEqual((c["name"], c["cost"], c["kind"], c["id"]), ("새 부싯돌", 2, "skill", "g007"))
        for bad in ({"name": " "}, {"cost": 9}, {"tier": "SS"}, {"art": "card_9999"}, {"effects": []}, {"effects": [{"op": "eval", "n": 1}]}, {"effects": [{"op": "hit", "n": 500}]}, {"base": 0}):
            self.call("put", "/api/game/cards/g007", bad, 400)
        self.call("put", "/api/game/cards/g999", {}, 404)

    def test_link_public_art_only(self):
        job = jobs.create({**PERSON, "name": "그림"})
        imaging.generate_attempt(job)
        art = cards.approve(job, 1, "holo")
        gamedata.update_card("g007", {"art": art["id"]})
        self.assertEqual(export.run()["problems"], [])
        cards.update(art["id"], {"public": False})
        self.assertIn(art["id"], " ".join(gamedata.problems()))
        with self.assertRaises(ValueError):
            export.run()
        self.assertEqual(len(json.loads((config.SITE / "data" / "cards.json").read_text(encoding="utf-8"))["cards"]), 1, "막히면 아무것도 바꾸지 않음")


class EventTest(GameBase):
    def test_seed_events_have_no_problem(self):
        for e in gamedata.read_events():
            self.assertEqual(gamedata.check_event(e), [], e["title"])

    def test_structure_problems(self):
        line = lambda to, text="말": {"type": "line", "speaker": "me", "text": text, "next": to}  # noqa: E731
        cases = [
            ("끊겼", {"nodes": {"n1": line("없음"), "end": {"type": "end"}}}),
            ("이어지지 않는", {"nodes": {"n1": line("end"), "n2": line("end"), "end": {"type": "end"}}}),
            ("계속 돌아요", {"nodes": {"n1": line("n2"), "n2": line("n1"), "end": {"type": "end"}}}),
            ("비어", {"nodes": {"n1": line("end", " "), "end": {"type": "end"}}}),
            ("시작하는", {"start": "zz"}),
            ("없는 인물", {"nodes": {"n1": {**line("end"), "speaker": "ghost"}, "end": {"type": "end"}}}),
            ("없는 배경", {"background": "moon"}),
            ("일정", {"schedule": {"when": "fixed_day", "day": 91, "phase": "day"}}),
            ("일정", {"schedule": {"when": "before_deadline", "days": 90, "phase": "day"}}),
            ("시간대", {"schedule": {"when": "next_day", "phase": "noon"}}),
            ("계기", {"trigger": {"type": "meteor"}}),
        ]
        for word, over in cases:
            self.assertIn(word, self.texts(self.event(**over)), word)
        self.assertEqual(self.texts(self.event()), "")

    def choice(self, *options):
        return self.event(nodes={"n1": {"type": "choice", "options": list(options)}, "end": {"type": "end"}})

    def test_choices_and_effects(self):
        hard = {"text": "가", "next": "end", "if": {"stat": "money", "op": ">=", "value": 10}}
        self.assertIn("안 보일", self.texts(self.choice(hard)))
        self.assertEqual(self.texts(self.choice(hard, {"text": "나", "next": "end"})), "")
        for fx, word in (({"type": "script", "code": "x"}, "종류"), ({"type": "card", "card": "g999"}, "없는 카드"), ({"type": "card", "card": "g001", "finish": {"foil": "laser"}}, "없는 마감"), ({"type": "money"}, "숫자"),
                         ({"type": "job", "card": "g001", "finish": {}, "days": 3}, "하나 이상"), ({"type": "schedule", "event": "ev_9999"}, "없는 이벤트"), ({"type": "tool", "key": "laser"}, "없는 도구"), ({"type": "ending"}, "결말")):
            self.assertIn(word, self.texts(self.choice({"text": "가", "next": "end", "effects": [fx]})), word)

    def test_publish_needs_no_problem_and_ids_are_not_reused(self):
        e = self.call("post", "/api/game/events", {})
        self.assertEqual((e["id"], e["status"]), ("ev_0006", "draft"))
        self.assertIn("공개", self.call("put", f"/api/game/events/{e['id']}", {"status": "public"}, 400)["error"])
        self.assertTrue(self.call("put", f"/api/game/events/{e['id']}", {"title": "초안"})["problems"])
        self.call("delete", f"/api/game/events/{e['id']}")
        self.assertTrue(list(config.TRASH.glob("*ev_0006.json")))
        copy = self.call("post", "/api/game/events", {"copyOf": "ev_0001"})
        self.assertEqual((copy["id"], copy["status"]), ("ev_0007", "draft"))
        self.call("put", "/api/game/events/..%2fsettings", {}, 404)

    def test_event_in_use_is_not_deleted(self):
        gamedata.update_event("ev_0002", {"trigger": {"type": "choice", "event": "ev_0001"}, "schedule": {"when": "next_day", "phase": "day"}})
        self.assertIn("쓰고 있어요", self.call("delete", "/api/game/events/ev_0001", code=400)["error"])


class ExportGameTest(GameBase):
    def site(self, name):
        return json.loads((config.SITE / "data" / "game" / f"{name}.json").read_text(encoding="utf-8"))

    def test_sources_match_what_is_published(self):
        plan = export.plan()["game"]
        self.assertEqual([plan[k] for k in ("settings", "cards", "events", "scenes", "problems")], [[]] * 5, "dev/game을 고쳤으면 내보내기를 해야 함")

    def test_only_public_events_without_notes(self):
        gamedata.write_settings({**gamedata.DEFAULTS, "principal": 7000000})
        gamedata.update_event("ev_0003", {"status": "draft", "note": "비밀 메모"})
        plan = export.plan()["game"]
        self.assertEqual(plan["settings"], [{"key": "principal", "name": "초기 원금", "old": 5000000, "new": 7000000}])
        self.assertEqual([(x["state"], x["id"]) for x in plan["events"]], [("removed", "ev_0003")])
        self.assertEqual(export.run()["problems"], [])
        self.assertEqual(self.site("settings")["principal"], 7000000)
        self.assertNotIn("ev_0003", [e["id"] for e in self.site("events")["events"]])
        text = "".join(p.read_text(encoding="utf-8") for p in (config.SITE / "data").rglob("*.json"))
        for word in ("비밀 메모", '"note"', '"status"', '"conti"'):
            self.assertNotIn(word, text)

    def test_checker_catches_notes_and_conti(self):
        export.run()
        for name, group, key in (("events", "events", "note"), ("cards", "cards", "conti")):
            data = self.site(name)
            data[group][0][key] = "x"
            (config.SITE / "data" / "game" / f"{name}.json").write_text(json.dumps(data), encoding="utf-8")
        found = "\n".join(export.check_site.check(config.SITE))
        self.assertIn("note", found)
        self.assertIn("conti", found)


class SceneTest(GameBase):
    def draw(self, kind, **inp):
        return self.call("post", "/api/jobs", {"kind": kind, "input": {"name": "그림", **inp}})

    def test_background_has_no_people_and_is_wide(self):
        job = self.draw("background", scene="비 오는 골목", person="소녀")
        a = job["attempts"][0]
        self.assertIn("no humans", a["prompt"])
        from PIL import Image

        w, h = Image.open(jobs.original_path(job, a)).size
        self.assertGreater(w / h, 1.7)
        r = self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "target": "street"})
        self.assertEqual(next(b for b in r["scenes"]["backgrounds"] if b["id"] == "street")["image"], "street.webp")
        self.assertEqual(self.c.get("/ws/scenes/street.webp").status_code, 200)
        self.assertEqual(export.run()["problems"], [])
        link = json.loads((config.SITE / "data/game/scenes.json").read_text(encoding="utf-8"))["backgrounds"][2]["image"]
        self.assertTrue((config.SITE / link.split("?")[0]).exists())
        self.assertFalse(link.startswith("/"))

    def test_character_keeps_whole_picture_and_is_linked_per_mood(self):
        self.assertIn("인물", self.call("post", "/api/jobs", {"kind": "character", "input": {"name": "x"}}, 400)["error"])
        job = self.draw("character", person="안경 쓴 감별관")
        self.assertNotIn("no humans", job["attempts"][0]["prompt"])
        self.assertEqual(job["input"]["scene"], "", "배경 지시를 몰래 넣지 않음")
        for sent in (job["attempts"][0]["prompt"], prompts.writer_prompt(job["input"], "", kind="character")):
            self.assertNotRegex(sent.lower(), r"(simple|plain|white|blank|clean|empty) background|clean silhouette|단조로운|단색")
        self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "target": "inspector", "mood": "crying"}, 400)
        self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "target": "nobody"}, 400)
        self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "target": "inspector", "mood": "smile"})
        from PIL import Image

        img = Image.open(gamedata.scenes_dir() / "inspector-smile.webp")
        original = Image.open(jobs.original_path(job, job["attempts"][0]))
        self.assertEqual(img.mode, "RGB", "배경을 지우지 않음")
        self.assertAlmostEqual(img.width / img.height, original.width / original.height, 2, "자르지 않음")
        self.assertEqual(cards.read_all(), [], "카드로 등록되지 않음")
        self.assertEqual(self.call("get", "/api/jobs"), [], "카드 작업 목록에는 안 나옴")
        self.assertEqual(len(self.call("get", "/api/jobs?kind=character")), 1)

    def test_new_scene_names(self):
        self.call("put", "/api/game/scenes", {"kind": "character", "id": "baker", "name": "빵집 주인"})
        self.assertIn("baker", gamedata.event_context()["characters"])
        self.call("put", "/api/game/scenes", {"kind": "character", "id": "../x", "name": "가"}, 400)

    def test_missing_workspace_keeps_published_picture(self):
        job = self.draw("background", scene="골목")
        self.call("post", f"/api/jobs/{job['id']}/approve", {"attempt": 1, "target": "hall"})
        export.run()
        shutil.rmtree(config.WORKSPACE)
        self.assertEqual(export.plan()["game"]["scenes"], [])
        export.run()
        self.assertTrue((config.SITE / gamedata.SCENE_IMG / "hall.webp").exists())
