"""보안 검사와 전체 흐름 (모의 모드)"""
import json
import unittest
from unittest import mock

from .base import PERSON, Base

from cardstudio import api, config, genai, settings

H = {"X-Card-Studio": "1"}


class ApiTest(Base):
    def setUp(self):
        super().setUp()
        self.c = api.app.test_client()

    def post(self, url, data=None, code=200, method="post"):
        r = getattr(self.c, method)(url, json=data or {}, headers=H)
        self.assertEqual(r.status_code, code, r.get_data(as_text=True))
        return r.get_json()

    def test_host_and_header_guard(self):
        self.assertEqual(self.c.get("/api/cards").status_code, 200)
        for host in ("evil.example", "192.168.0.5:5051", "127.0.0.1.evil.example"):
            self.assertEqual(self.c.get("/api/cards", headers={"Host": host}).status_code, 403, host)
        for method, url in (("post", "/api/jobs"), ("put", "/api/settings"), ("delete", "/api/cards/card_0001"), ("post", "/api/git/push"), ("post", "/api/cancel")):
            self.assertEqual(getattr(self.c, method)(url).status_code, 403, url)

    def test_path_traversal(self):
        (self.tmp / "settings.json").write_text("{}")
        for url in ("/site/../settings.json", "/site/%2e%2e/settings.json", "/history/..%2f/settings.json", "/ws/cards/card_0001/..%2f..%2fcards.json", "/web/..%5cserver.py"):
            self.assertIn(self.c.get(url, follow_redirects=True).status_code, (400, 404), url)

    def test_required_fields(self):
        self.assertIn("장면", self.post("/api/jobs", {"input": {"name": "x"}}, 400)["error"])
        self.assertIn("카드 이름", self.post("/api/jobs", {"input": {"scene": "x"}}, 400)["error"])

    def test_full_flow(self):
        w = self.post("/api/prompt/write", {"input": PERSON})
        job = self.post("/api/jobs", {"input": PERSON, "prompt": w["prompt"], "promptSource": w["source"]})
        job = self.post(f"/api/jobs/{job['id']}/reject", {"attempt": 1, "reason": "더 밝게"})
        self.assertIn("더 밝게", job["attempts"][1]["corePrompt"])
        job = self.post(f"/api/jobs/{job['id']}/regenerate", {"attempt": 1})
        self.assertEqual(job["attempts"][2]["corePrompt"], job["attempts"][0]["corePrompt"])
        job = self.post(f"/api/jobs/{job['id']}/hires", {"attempt": 2})
        job = self.post(f"/api/jobs/{job['id']}/mask", {"attempt": 4})
        self.assertTrue(job["attempts"][3]["mask"]["file"])
        self.assertEqual(self.c.get(f"/api/jobs/{job['id']}/card/4").mimetype, "image/webp")
        self.post(f"/api/jobs/{job['id']}/approve", {"attempt": 4, "rarity": "없는것"}, 400)
        card = self.post(f"/api/jobs/{job['id']}/approve", {"attempt": 4, "rarity": "gold"})
        self.assertEqual(self.c.get(f"/ws/{card['art']}").status_code, 200)
        self.assertEqual(self.post("/api/export")["problems"], [])
        self.assertEqual(self.c.get("/site/data/cards.json").get_json()["cards"][0]["rarity"], "gold")
        self.post(f"/api/cards/{card['id']}", {}, method="delete")
        self.assertEqual(self.c.get("/api/cards").get_json(), [])

    def test_failed_first_draw_leaves_no_job(self):
        with mock.patch("cardstudio.imaging.genai.mock_image", side_effect=genai.GenError("끊김")):
            self.post("/api/jobs", {"input": PERSON}, 502)
        self.assertEqual(self.c.get("/api/jobs").get_json(), [])

    def test_secrets_not_in_responses(self):
        config.SECRETS.mkdir()
        key = {"type": "service_account", "project_id": "my-secret-project", "private_key": "secret-pem", "client_email": "secret-bot@x", "token_uri": "https://x"}
        for name, data in (("secret-file.json", key), ("secret-file2.json", key)):  # 하나일 때와 여러 개라 안내가 나올 때
            (config.SECRETS / name).write_text(json.dumps(data), encoding="utf-8")
            for url in ("/api/status", "/api/settings"):
                text = self.c.get(url).get_data(as_text=True)
                for secret in ("my-secret", "secret-pem", "secret-bot", "secret-file"):
                    self.assertNotIn(secret, text)

    def test_settings_are_cleaned(self):
        s = self.post("/api/settings", {"comfy": {"url": "file:///x", "steps": 9999, "cfg": "x", "hires": {"scale": 9}, "sampler": None}, "junk": 1}, method="put")
        self.assertEqual((s["comfy"]["url"], s["comfy"]["steps"], s["comfy"]["cfg"], s["comfy"]["hires"]["scale"]), ("http://127.0.0.1:8188", 150, 6.0, 2.0))
        self.assertNotIn("junk", json.dumps(s))


class ComfyWorkflowTest(unittest.TestCase):
    def test_workflow_chain(self):
        from cardstudio import comfy

        cfg = settings.clean(settings._merge(settings.DEFAULTS, {"comfy": {"checkpoint": "m.safetensors"}}))["comfy"]
        wf = comfy.build_workflow("a", "b", 832, 1216, 5, cfg, [{"name": "l", "model": 1, "clip": 1, "on": True}])
        self.assertEqual(wf["3"]["inputs"]["model"], ["20", 0])
        self.assertEqual((wf["5"]["inputs"]["width"], wf["5"]["inputs"]["height"]), (832, 1216))
        self.assertIsNotNone(comfy.missing_model({**cfg, "checkpoint": ""}))


if __name__ == "__main__":
    unittest.main()
