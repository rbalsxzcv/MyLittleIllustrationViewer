"""프롬프트 규칙: no humans, 구도 유지, 거절 사유 전달"""
import unittest
from unittest import mock

from .base import PERSON, SCENERY, Base

from cardstudio import config, genai, imaging, jobs, prompts, settings


class EnforceTest(unittest.TestCase):
    def test_person_never_has_no_humans(self):
        for text in ("no humans, 1girl, rain", "1girl, No_Humans, rain", "1girl, rain. no people in the street.", "without people, 1girl, rain"):
            out, _ = prompts.enforce(text, True)
            self.assertNotRegex(out.lower(), r"no[ _]humans|no people|without people")
            self.assertIn("1girl", out)

    def test_scenery_starts_with_no_humans(self):
        out, removed = prompts.enforce("1girl, rain, alley, smile, crowd, A quiet alley. A woman walks alone.", False)
        self.assertTrue(out.startswith("no humans"))
        self.assertEqual(out.lower().count("no humans"), 1)
        for word in ("1girl", "smile", "crowd", "woman"):
            self.assertNotIn(word, out)
        self.assertIn("A quiet alley.", out)
        self.assertIn("1girl", removed)

    def test_composition_and_groups_survive(self):
        out, removed = prompts.enforce("2girls, from side, from behind, profile, back view, wide shot", True)
        self.assertEqual(out, "2girls, from side, from behind, profile, back view, wide shot")
        self.assertEqual(removed, [])

    def test_sheet_and_text_removed(self):
        out, _ = prompts.enforce("1girl, multiple views, reference sheet, logo, ornate border, window frame, rain", True)
        self.assertEqual(out, "1girl, window frame, rain")

    def test_negative_does_not_erase_person(self):
        self.assertEqual(prompts.clean_negative("people, 1girl, blurry", True), "blurry")
        self.assertNotIn("1girl", prompts.negative_for(True))
        self.assertIn("1girl", prompts.negative_for(False))


class WriterTest(Base):
    def test_rules_follow_person_field(self):
        self.assertIn("NEVER write 'no humans'", prompts.writer_prompt(PERSON, ""))
        self.assertIn("Start with 'no humans'", prompts.writer_prompt(SCENERY, ""))
        self.assertIn("do NOT render any text", prompts.writer_prompt(PERSON, ""))
        for value in ("은발 소녀", "비 내리는 골목", "옆모습", "푸른 밤"):
            self.assertIn(value, prompts.writer_prompt(PERSON, ""))

    def test_template_and_style(self):
        self.assertTrue(prompts.template_prompt(PERSON)[0].startswith("1girl"))
        self.assertTrue(prompts.template_prompt({**PERSON, "person": "검을 든 소년"})[0].startswith("1boy"))
        self.assertTrue(prompts.template_prompt({**PERSON, "person": "2girls, twins"})[0].startswith("2girls"))
        self.assertTrue(prompts.template_prompt(SCENERY)[0].startswith("no humans"))
        self.assertNotIn("white background", config.style())

    def test_sent_prompt_in_every_path(self):
        """AI 작성 · 직접 쓰기 · 다시 뽑기 모두 규칙을 통과"""
        for inp, wants in ((PERSON, False), (SCENERY, True)):
            job = jobs.create(inp)
            imaging.generate_attempt(job)
            imaging.generate_attempt(job, prompt="no humans, 1girl, red scarf, rain")
            imaging.generate_attempt(job)
            imaging.hires_attempt(job, 1)
            self.assertEqual(len(job["attempts"]), 4)
            for a in job["attempts"]:
                positive = a["prompt"].split("\n\nNEGATIVE:")[0]
                self.assertEqual("no humans" in positive, wants, positive)


class RejectReasonTest(Base):
    mock_mode = False

    def test_all_reasons_and_previous_prompt_reach_llm(self):
        sent = []

        def fake_llm(prompt):
            sent.append(prompt)
            return {"prompt": f"1girl, take {len(sent)}, rain", "negative": "blurry"}

        from .base import png

        with mock.patch.object(genai, "is_mock", lambda: False), mock.patch.object(genai, "generate_json", fake_llm), mock.patch("cardstudio.comfy.generate", lambda *a, **k: (png(), 7)):
            job = jobs.create(PERSON)
            imaging.generate_attempt(job)
            self.assertNotIn("REJECTED", sent[0])
            jobs.reject(job, 1, "머리색이 너무 어두워요")
            imaging.generate_attempt(job, rewrite=True)
            jobs.reject(job, 2, "배경에 가로등이 없어요")
            imaging.generate_attempt(job, rewrite=True)
        self.assertIn("머리색이 너무 어두워요", sent[1])
        self.assertIn("1girl, take 1, rain", sent[1])
        self.assertIn("머리색이 너무 어두워요", sent[2])
        self.assertIn("배경에 가로등이 없어요", sent[2])
        self.assertIn("1girl, take 2, rain", sent[2])

    def test_lora_profile_follows_person(self):
        settings.save({"comfy": {"loraProfiles": {"person": {"loras": [{"name": "p.safetensors"}], "trigger": "ptrig"}, "scene": {"loras": [{"name": "s.safetensors"}], "trigger": "strig"}}}})
        c = settings.load()["comfy"]
        self.assertIn("ptrig", imaging._assemble(PERSON, "1girl, rain", "", c)["full"])
        self.assertIn("strig", imaging._assemble(SCENERY, "alley, rain", "", c)["full"])


if __name__ == "__main__":
    unittest.main()
