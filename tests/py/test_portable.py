"""Development ZIP verification using this repository, never a user's installation."""

from io import BytesIO
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts import portable
from server import STATIC_ROOT_FILES


class PortableTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory(prefix="画布 包验证 ")
        cls.addClassCleanup(temp.cleanup)
        cls.base = Path(temp.name)
        cls.path = portable.build(cls.base)
        cls.commit, cls.payload = portable.verify(cls.path)

    def test_from_committed_sources_only_and_complete_runtime(self):
        files = portable.sources(self.commit)
        self.assertIn(portable.version(files), self.path.name)
        self.assertEqual(self.path.read_bytes(), portable.archive(self.commit, files))
        with ZipFile(self.path) as package:
            self.assertIsNone(package.testzip())
            self.assertEqual(sorted(package.namelist()), sorted(files))
            for name in files:
                self.assertEqual(package.read(name), files[name], name)
        for name in ("启动画布.cmd", "托管工作手册.md", "LUCIDE-LICENSE.txt",
                     "mie-template/custom_nodes/MieTela-H3Upscale/LICENSE"):
            self.assertIn(name, files)
        self.assertNotIn(b"\n", files["启动画布.cmd"].replace(b"\r\n", b""))
        for name, content in files.items():
            if name.endswith(".py"):
                compile(content, name, "exec")
            if name.startswith("js/"):
                for module in re.findall(rb"""(?:from|import)\s*["']\./([^"']+\.js)["']""", content):
                    self.assertIn("js/" + module.decode(), files, name)
            self.assertFalse(name.startswith((".venv/", ".packages/", "tests/", "output/")))
            self.assertFalse(name.endswith((".log", ".mp4", ".png", ".sqlite3", ".env")))
            if name.endswith(".json"):
                self.assertEqual(name, "seed.json")
        self.assertEqual(files["index.html"], portable.git("show", self.commit + ":index.html"))

    def test_entry_assets_are_in_package_and_served(self):
        files = portable.sources(self.commit)
        assets = re.findall(rb"""(?:href|src)=["']([^"']+\.(?:css|js))["']""", files["index.html"])
        self.assertIn(b"style.css", assets)
        self.assertIn(b"js/app.js", assets)
        for asset in assets:
            name = asset.decode()
            self.assertIn(name, files, "请同步更新 scripts/portable.py 的 RUNTIME")
            if not name.startswith("js/"):
                self.assertIn("/" + name, STATIC_ROOT_FILES, "请同步更新 server.py 的静态文件清单")

    def test_worktree_glass_assets_are_distributable(self):
        self.assertIn('from "../liquid.js"', (ROOT / "js/app.js").read_text(encoding="utf8"))
        self.assertIn('href="liquid.css"', (ROOT / "index.html").read_text(encoding="utf8"))
        for name in ("liquid.js", "liquid.css", "LIQUID-GLASS-LICENSE.txt", "UI-LICENSES.txt"):
            self.assertIn(name, portable.RUNTIME)
            self.assertGreater((ROOT / name).stat().st_size, 0)
            if not name.endswith(".txt"):
                self.assertIn("/" + name, STATIC_ROOT_FILES)

    def test_rollback_uses_historical_allowlist(self):
        # A developer checkout may already have a different manifest from the archive.
        self.assertEqual(portable.runtime_at(self.commit), frozenset(portable.sources(self.commit)))
        self.assertEqual(portable.parse_runtime(Path(portable.__file__).read_text(encoding="utf8")), portable.RUNTIME)
        with patch.object(portable, "RUNTIME", portable.RUNTIME | {"README.md"}):
            self.assertEqual(portable.verify(self.path), (self.commit, self.payload))
            portable.unpack(self.path, self.base / "回滚")
            self.assertFalse((self.base / "回滚" / "README.md").exists())
        for name in ("../escape", "D:/other", "file:stream", "a\\b", "sub/./app"):
            raw = ('RUNTIME = frozenset("""' + name + '""".split())').encode()
            with patch.object(portable, "git", return_value=raw), self.assertRaises(ValueError):
                portable.runtime_at(self.commit)

    def test_version_is_data_not_executed_code(self):
        version = portable.version({"host_identity.py": b'raise RuntimeError\nAPP_VERSION = "0.1.0.dev0"'})
        self.assertEqual(version, "0.1.0.dev0")
        with self.assertRaises(ValueError):
            portable.version({"host_identity.py": b'APP_VERSION = "../folder"'})

    def test_unpack_fresh_directory_import_host_and_preserve_previous(self):
        previous = self.base / "上一版本"
        previous.mkdir()
        marker = previous / "libraries.json"
        marker.write_bytes(b"previous")
        with self.assertRaises(FileExistsError):
            portable.build(self.base)
        with self.assertRaises(FileExistsError):
            portable.unpack(self.path, previous)
        self.assertEqual(marker.read_bytes(), b"previous")
        self.assertEqual(self.path.read_bytes(), self.payload)
        target = self.base / "便携版 测试"
        portable.unpack(self.path, target)
        observed = {p.relative_to(target).as_posix(): p.read_bytes()
                    for p in target.rglob("*") if p.is_file()}
        self.assertEqual(observed, portable.sources(self.commit))
        result = subprocess.check_output(
            [sys.executable, "-IB", "-c",
             "import sys; sys.path.insert(0, '.'); import launch,server; print(server.CanvasHost.__name__)"],
            cwd=target, text=True,
        )
        self.assertEqual(result.strip(), "CanvasHost")

    def test_reject_corruption_or_unsafe_entries_before_creation(self):
        with ZipFile(BytesIO(self.payload)) as package:
            files = {name: package.read(name) for name in package.namelist()}
        attacks = [
            b"PK", self.payload[:-12], self.payload + b"extra",
            portable.archive(self.commit, {**files, "server.py": b"edited"}),
            portable.archive(self.commit, {k: v for k, v in files.items() if k != "index.html"}),
        ]
        for path in ["../outside", "D:/foreign", "js\\..\\outside", "INDEX.HTML", "libraries.json"]:
            attacks.append(portable.archive(self.commit, {**files, path: b"bad"}))
        for i, data in enumerate(attacks):
            suspect = self.base / f"invalid-{i}.zip"
            suspect.write_bytes(data)
            with self.assertRaises(ValueError, msg=f"zip {i}"):
                portable.unpack(suspect, self.base / "unsafe")
            self.assertFalse((self.base / "unsafe").exists())
            self.assertEqual(suspect.read_bytes(), data)
        self.assertFalse((self.base / "outside").exists())


if __name__ == "__main__":
    unittest.main()
