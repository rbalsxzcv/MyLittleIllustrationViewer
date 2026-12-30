"""내보내기, 배포물 검사, 버전 값, git"""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from .base import DEV, PERSON, Base

from cardstudio import cards, config, export, gitops, imaging, jobs

SECRET = "비밀콘티XYZ"


class ExportTest(Base):
    def add(self, name="카드", **over):
        job = jobs.create({**PERSON, "name": name, "scene": SECRET, **over})
        imaging.generate_attempt(job)
        return cards.approve(job, 1, "holo")

    def public(self):
        return json.loads((config.SITE / "data" / "cards.json").read_text(encoding="utf-8"))["cards"]

    def test_only_public_fields(self):
        self.add()
        r = export.run()
        self.assertEqual(r["problems"], [])
        self.assertEqual(set(self.public()[0]), {"id", "name", "rarity", "createdAt", "art", "thumb", "mask"})
        for p in config.SITE.rglob("*"):
            if p.is_file():
                data = p.read_bytes()
                self.assertNotIn(SECRET.encode(), data, p)
                self.assertNotIn(b"NEGATIVE", data, p)
        self.assertFalse(any(self.public()[0][k].startswith("/") for k in ("art", "thumb", "mask")))

    def test_hidden_deleted_and_mask_off(self):
        a, b, c = self.add("가"), self.add("나"), self.add("다")
        export.run()
        cards.update(a["id"], {"public": False})
        cards.delete(b["id"])
        cards.update(c["id"], {"useMask": False})
        plan = export.plan()
        self.assertEqual({x["id"] for x in plan["removed"]}, {a["id"], b["id"]})
        self.assertEqual([x["id"] for x in plan["changed"]], [c["id"]])
        self.assertEqual(export.run()["problems"], [])
        self.assertEqual([x["id"] for x in self.public()], [c["id"]])
        self.assertNotIn("mask", self.public()[0])
        self.assertEqual(sorted(p.name for p in (config.SITE / "cards").iterdir()), [c["id"]])
        self.assertFalse((config.SITE / "cards" / c["id"] / "mask.webp").exists())

    def test_version_changes_with_content(self):
        c = self.add()
        export.run()
        before = self.public()[0]["art"]
        v1 = json.loads((config.SITE / "version.json").read_text())["files"]["data/cards.json"]
        job = jobs.load(c["jobId"])
        imaging.generate_attempt(job)
        cards.approve(job, 2, "holo")
        export.run()
        self.assertNotEqual(before, self.public()[0]["art"])
        self.assertNotEqual(v1, json.loads((config.SITE / "version.json").read_text())["files"]["data/cards.json"])

    def test_checker_catches_leaks(self):
        self.add()
        export.run()
        data = self.public()
        data[0]["conti"] = {"scene": SECRET}
        (config.SITE / "data" / "cards.json").write_text(json.dumps({"cards": data}), encoding="utf-8")
        (config.SITE / ".env").write_text("X=1")
        (config.SITE / "job.py").write_text("x")
        (config.SITE / "a.js").write_text("const k='-----BEGIN PRIVATE KEY-----'")
        from PIL import Image

        exif = Image.Exif()
        exif[0x010E] = "prompt"
        Image.new("RGB", (8, 8)).save(config.SITE / "x.webp", exif=exif)
        (config.SITE / data[0]["art"].split("?")[0]).unlink()
        found = "\n".join(export.check_site.check(config.SITE))
        for word in ("conti", ".env", "job.py", "a.js", "x.webp", "art.webp 파일이 없음"):
            self.assertIn(word, found)


class RealSiteTest(unittest.TestCase):
    def test_site_is_clean_and_self_contained(self):
        site = DEV.parent / "site"
        self.assertEqual(export.check_site.check(site), [])
        repo = DEV.parent.name
        for p in [*site.rglob("*.js"), *site.rglob("*.css"), *site.rglob("*.html")]:
            text = p.read_text(encoding="utf-8")
            self.assertNotIn(repo, text, p)
            self.assertNotIn("/api/", text, p)
            self.assertNotRegex(text, r"""(?:src|href)=["']/|from ['"]/|url\(\s*["']?/|https?://(?!www\.w3\.org)""", p)

    def test_first_page_is_the_game(self):
        site = DEV.parent / "site"
        self.assertIn("js/game/main.js", (site / "index.html").read_text(encoding="utf-8"))
        self.assertIn("js/app.js", (site / "gallery.html").read_text(encoding="utf-8"))

    def test_every_rarity_has_css(self):
        site = DEV.parent / "site"
        for r in json.loads((site / "rarities.json").read_text(encoding="utf-8")):
            self.assertIn(f'data-rarity="{r["key"]}"', (site / r["css"]).read_text(encoding="utf-8"))


@unittest.skipUnless(shutil.which("git"), "git 없음")
class GitTest(Base):
    def git(self, *args, cwd=None):
        return subprocess.run(["git", *args], cwd=cwd or self.tmp, capture_output=True, text=True, encoding="utf-8", check=True).stdout.strip()

    def setUp(self):
        super().setUp()
        self.git("init", "-q", "-b", "main")
        for k, v in (("user.name", "t"), ("user.email", "t@example.com"), ("commit.gpgsign", "false"), ("core.hooksPath", "none")):
            self.git("config", k, v)
        (self.tmp / "README.md").write_text("a")
        (self.tmp / ".gitignore").write_text("workspace/\nhistory/\ntrash/\n*.git/\n")
        self.git("add", "-A")
        self.git("commit", "-qm", "처음")
        bare = Path(str(self.tmp) + "-remote.git")
        self.addCleanup(shutil.rmtree, bare, ignore_errors=True)
        self.git("init", "-q", "--bare", str(bare))
        self.git("remote", "add", "origin", str(bare))
        self.git("push", "-q", "-u", "origin", "main")

    def test_commit_only_site_and_push_needs_confirm(self):
        (self.tmp / "README.md").write_text("작업 중", encoding="utf-8")
        (self.tmp / "staged.txt").write_text("x")
        self.git("add", "staged.txt")
        (self.tmp / "site" / "새 파일.txt").write_text("y")
        s = gitops.status()
        self.assertEqual([f["path"] for f in s["files"]], ["site/새 파일.txt"])
        self.assertTrue(all(x["code"] == 0 for x in gitops.commit_site("카드")))
        self.assertEqual(self.git("-c", "core.quotepath=off", "show", "--format=", "--name-only", "HEAD"), "site/새 파일.txt")
        self.assertIn("A  staged.txt", self.git("status", "--porcelain"))
        s = gitops.status()
        self.assertEqual((len(s["unpushed"]), s["unpushed"][0]["outside"]), (1, 0))
        head, remote = s["unpushed"][0]["hash"], self.git("rev-parse", "origin/main")
        for args in ((None, head), ("true", head), (True, "0000000")):
            with self.assertRaises(ValueError):
                gitops.push(*args)
        self.assertEqual(self.git("ls-remote", "origin", "main").split()[0], remote)
        self.assertEqual(gitops.push(True, head)[0]["code"], 0)
        self.assertEqual(gitops.status()["unpushed"], [])
        with self.assertRaises(ValueError):
            gitops.commit_site("빈 커밋")

    def test_key_file_is_never_committed_or_pushed(self):
        key = '{"private_key"' + ': "-----BEGIN PRIVATE KEY-----"}'
        leak = self.tmp / "site" / "아무 이름.json"
        leak.write_text(key, encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "키로 보이는"):
            gitops.commit_site("카드")
        leak.unlink()
        # 다른 폴더에 직접 커밋한 뒤 지웠어도 기록에 남으므로 막아야 함
        (self.tmp / "my-project-1a2b.json").write_text(key)
        self.git("add", "my-project-1a2b.json")
        self.git("commit", "-qm", "실수")
        self.git("rm", "-q", "my-project-1a2b.json")
        self.git("commit", "-qm", "지움")
        before = self.git("ls-remote", "origin", "main")
        with self.assertRaisesRegex(ValueError, "키로 보이는"):
            gitops.push(True, gitops.status()["unpushed"][0]["hash"])
        self.assertEqual(self.git("ls-remote", "origin", "main"), before)

    def test_outside_changes_are_reported(self):
        (self.tmp / "README.md").write_text("b")
        self.git("commit", "-qam", "밖")
        self.assertEqual(gitops.status()["unpushed"][0]["outside"], 1)


if __name__ == "__main__":
    unittest.main()
