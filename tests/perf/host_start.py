"""Local cold process, warm filesystem. Never start a generation backend."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile
from statistics import median
from time import perf_counter

ROOT = Path(__file__).resolve().parents[2]
CHILD = """
import asyncio, json, psutil, server
from aiohttp import ClientSession, web
async def run():
    host = server.CanvasHost(expected_host=None, native_host=None)
    runners = []
    try:
        for app in (host.create_main_app(), host.create_native_app()):
            runner = web.AppRunner(app, access_log=None)
            runners.append(runner)
            await runner.setup()
            await web.TCPSite(runner, '127.0.0.1', 0).start()
        url = "http://127.0.0.1:" + str(runners[0].addresses[0][1]) + "/"
        async with ClientSession() as client, client.get(url) as page:
            assert page.status == 200 and "Tela" in await page.text()
        print(json.dumps({"rss":psutil.Process().memory_info().rss}), flush=True)
    finally:
        for runner in reversed(runners):
            await runner.cleanup()
asyncio.run(run())
"""

def measure():
    results = []
    with tempfile.TemporaryDirectory(prefix="Tela 计时 ") as tmp:
        folder = Path(tmp) / "测试 画布"
        folder.mkdir()
        for pattern in ("*.py", "*.css", "index.html", "icons.js", "liquid.js", "requirements.txt", "requirements-win.lock"):
            for path in ROOT.glob(pattern):
                shutil.copy2(path, folder)
        shutil.copytree(ROOT / "js", folder / "js")
        for attempt in range(6):
            start = perf_counter()
            with subprocess.Popen(
                [sys.executable, "-X", "utf8", "-c", CHILD], cwd=folder,
                env={**os.environ, "PYTHONPATH":""}, stdout=subprocess.PIPE,
            ) as child:
                output = child.stdout.readline()
                elapsed = round((perf_counter() - start) * 1000, 2)
                code = child.wait(timeout=15)
                assert not code and output, (code, output)
                result = {"time_ms": elapsed, **json.loads(output)}
                print("warmup" if not attempt else "sample", result)
                if attempt:
                    results.append(result)
    print("median", {k: median(row[k] for row in results) for k in results[0]})

if __name__ == "__main__":
    measure()
