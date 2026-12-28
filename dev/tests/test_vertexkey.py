"""키 폴더: 자동으로 찾기, 잘못된 파일 안내, 새어 나가지 않는지"""
import json
import shutil
import subprocess
import unittest
from unittest import mock

from cardstudio import config, genai, vertexkey

from .base import DEV, Base

# 진짜 키처럼 보이는 글자가 저장소에 남지 않게 나눠서 만듦
KEY = {"type": "service_account", "project_id": "my-secret-project", "private_key_id": "abc123id", "private_key": "-----BEGIN " + "PRIVATE KEY-----\nZZZ\n", "client_email": "bot@my-secret-project.iam.gserviceaccount.com", "token_uri": "https://oauth2.googleapis.com/token"}


class KeyTest(Base):
    mock_mode = False

    def put(self, name, value, encoding="utf-8"):
        config.SECRETS.mkdir(exist_ok=True)
        (config.SECRETS / name).write_text(value if isinstance(value, str) else json.dumps(value), encoding=encoding)

    def test_dropped_file_is_found_without_restart(self):
        self.assertTrue(genai.is_mock())
        self.assertIn("넣어 주세요", genai.status()["keyProblem"])
        self.put("my-secret-project-1a2b.JSON", KEY, "utf-8-sig")
        self.assertFalse(genai.is_mock())
        self.assertIsNone(genai.status()["keyProblem"])
        with mock.patch.object(config, "FORCE_MOCK", True):
            self.assertTrue(genai.is_mock())

    def test_bad_files_are_explained(self):
        for bad in ("{", "[]", {**KEY, "type": "authorized_user"}, {k: v for k, v in KEY.items() if k != "project_id"}, {**KEY, "private_key": 1}):
            self.put("my-secret-project.json", bad)
            info, problem = vertexkey.load()
            self.assertIsNone(info)
            self.assertIn("서비스 계정 키가 아니에요", problem)
            self.assertNotIn("my-secret-project", problem)
        self.put("my-secret-project.json", KEY)
        self.put("b.json", KEY)
        self.assertIn("2개", vertexkey.load()[1])

    def test_broken_private_key_is_explained(self):
        self.put("k.json", KEY)
        with self.assertRaises(genai.GenError) as e:
            genai.generate_json("x")
        self.assertIn("손상", str(e.exception))
        self.assertNotIn("ZZZ", str(e.exception))

    def test_client_uses_key_and_follows_replacement(self):
        from cryptography.hazmat.primitives import serialization as s
        from cryptography.hazmat.primitives.asymmetric import rsa

        pem = rsa.generate_private_key(65537, 2048).private_bytes(s.Encoding.PEM, s.PrivateFormat.PKCS8, s.NoEncryption()).decode()
        self.put("k.json", {**KEY, "private_key": pem})
        # 컴퓨터에 다른 설정이 있어도 폴더의 키를 써야 함
        with mock.patch.dict("os.environ", {"GOOGLE_CLOUD_PROJECT": "other", "GOOGLE_API_KEY": "other"}):
            a = genai._get_client()
        self.assertIs(genai._get_client(), a)
        self.assertEqual((a._api_client.project, a._api_client._credentials.service_account_email, a._api_client.api_key), (KEY["project_id"], KEY["client_email"], None))
        self.put("k.json", {**KEY, "private_key": pem, "project_id": "next-project"})
        self.assertEqual(genai._get_client()._api_client.project, "next-project")

    def test_errors_hide_secrets(self):
        self.put("my-key-file.json", KEY)
        text = genai._safe(Exception(f"{config.SECRETS / 'my-key-file.json'} my-key-file.json {KEY}"))
        for secret in ("my-key-file", "my-secret-project", "abc123id", "ZZZ", str(config.SECRETS)):
            self.assertNotIn(secret, text)


@unittest.skipUnless(shutil.which("git") and (DEV.parent / ".git").exists(), "git 없음")
class IgnoreTest(unittest.TestCase):
    def test_only_guide_can_be_committed(self):
        def ignored(path):
            return subprocess.run(["git", "check-ignore", "-q", "--no-index", path], cwd=DEV.parent).returncode == 0

        for name in ("my-project-1a2b3c.json", "KEY.JSON", "키.json", "a/b.json", "key.json.bak"):
            self.assertTrue(ignored(f"dev/secrets/{name}"), name)
        self.assertFalse(ignored("dev/secrets/README.md"))
        tracked = subprocess.run(["git", "ls-files", "dev/secrets"], cwd=DEV.parent, capture_output=True, text=True).stdout.split()
        self.assertLessEqual(set(tracked), {"dev/secrets/README.md"})


if __name__ == "__main__":
    unittest.main()
