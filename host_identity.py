"""Match the two local HTTP listeners to this installation and loaded build."""
from __future__ import annotations

import hashlib
import json
import os
from http.client import HTTPConnection, HTTPException
from pathlib import Path
from time import time_ns

APP_VERSION = "0.1.0.dev0"
STATUS_PATH = "/canvas/identity"


def identity(here: Path) -> dict[str, str]:
    # Compute once when the host loads. Re-reading after an update would
    # identify an old Python process as if it were running the new modules.
    here = here.resolve()
    build = hashlib.sha256()
    for pattern in ("*.py", "js/*.js", "*.css", "index.html", "icons.js", "liquid.js", "requirements.txt", "requirements-win.lock"):
        for file in sorted(here.glob(pattern)):
            if file.is_file() and not file.is_symlink():
                build.update(file.relative_to(here).as_posix().encode("utf8") + b"\0")
                build.update(hashlib.sha256(file.read_bytes()).digest())
    return {
        "app": "TelaCanvas",
        "version": APP_VERSION,
        "build": build.hexdigest(),
        "installation": hashlib.sha256(os.fsencode(os.path.normcase(here))).hexdigest(),
    }


def running_identity(here: Path) -> dict[str, str]:
    return {**identity(here), "instance": f"{os.getpid()}-{time_ns()}"}


def _read(port: int) -> dict:
    conn = HTTPConnection("127.0.0.1", port, timeout=1)
    try:
        conn.request("GET", STATUS_PATH, headers={"Connection": "close"})
        response = conn.getresponse()
        if response.status != 200 or response.headers.get_content_type() != "application/json":
            raise ValueError
        raw = response.read(4097)
        if len(raw) > 4096:
            raise ValueError
        data = json.loads(raw)
        if not isinstance(data, dict) or data.get("app") != "TelaCanvas":
            raise ValueError
        return data
    except (HTTPException, OSError, ValueError, RecursionError) as error:
        raise RuntimeError(f"无法确认 {port} 是当前画布服务，请检查端口占用或旧版进程。") from error
    finally:
        conn.close()


def verify_host(here: Path, main_port: int = 17888, native_port: int = 17891) -> dict:
    expected = identity(here)
    main = _read(main_port)
    if main.get("role") != "canvas" or not main.get("instance"):
        raise RuntimeError(f"端口 {main_port} 不是可用的画布主服务。")
    if main.get("installation") != expected["installation"]:
        raise RuntimeError("当前运行的是其他目录的画布。请使用原目录，或保存工作并退出旧服务后再启动。")
    if any(main.get(key) != expected[key] for key in ("version", "build")):
        raise RuntimeError("运行中的画布与本地版本不一致。请保存工作，等待任务结束，再退出旧服务并重新启动。")
    native = _read(native_port)
    if native.get("role") != "native" or any(native.get(k) != main[k] for k in (*expected, "instance")):
        raise RuntimeError(f"{main_port} 和 {native_port} 不属于同一个画布服务，请检查端口占用。")
    return main
