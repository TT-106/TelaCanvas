"""Single-process CanvasHost module serving :17888 (Canvas + all APIs) and :17891 (/native iframe seam)."""

from __future__ import annotations

import asyncio
import json
import os
import re
from pathlib import Path
from typing import Any

from aiohttp import ClientError, ClientSession, ClientTimeout, web
from PIL import UnidentifiedImageError

from engine_adapters import (
    CANVAS_ORIGIN,
    PROXY_ALLOWLIST,
    MieGateway,
    SeedVR2Gateway,
    StudioGateway,
    has_unsafe_path_tokens,
)
from canvas_backups import CanvasBackups
from host_identity import STATUS_PATH, identity, running_identity
from job_receipts import JobReceipts
from media_cli import MediaCLI
from media_production import MediaProduction
from media_workspace import (
    MediaWorkspace,
    PathSecurityError,
    ResourceNotFoundError,
    media_digest,
)
from process_supervisor import ProcessSupervisor
from render_planner import RenderPlanner
from setup_manager import SetupManager
from system_probe import SystemProbe

HERE = Path(__file__).resolve().parent
FAVICON_SVG = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'>"
    "<rect width='28' height='28' rx='8' fill='#111111'/>"
    "<path d='M6 9h17M10 13h10M15 10l-4 11' stroke='white' stroke-width='2.8' fill='none'/>"
    "</svg>"
)

STATIC_ROOT_FILES = frozenset(
    {
        "/",
        "/style.css",
        "/nodes.css",
        "/skins.css",
        "/setup-ui.css",
        "/shell-ui.css",
        "/inspector.css",
        "/icons.js",
        "/liquid.js",
        "/liquid.css",
    }
)
JS_MODULE_PATTERN = re.compile(r"^/js/([a-z0-9-]+\.js)$")
MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
AUDIO_CONTENT_TYPES = {
    "wav": "audio/wav",
    "mp3": "audio/mpeg",
    "m4a": "audio/mp4",
    "flac": "audio/flac",
    "ogg": "audio/ogg",
}
SUBTITLE_CONTENT_TYPES = {"srt": "text/plain", "ass": "text/x-ssa"}

HTTP_CLIENT_KEY: web.AppKey[ClientSession] = web.AppKey("http_client", ClientSession)
HOST_KEY: web.AppKey["CanvasHost"] = web.AppKey("host", object)


class CanvasHost:
    """Deep host module unifying routes, shared HTTP pool, locks, and asset cache in one process."""

    def __init__(
        self,
        here: Path = HERE,
        root: Path | None = None,
        *,
        probe: SystemProbe | None = None,
        cli: MediaCLI | None = None,
        workspace: MediaWorkspace | None = None,
        supervisor: ProcessSupervisor | None = None,
        setup_manager: SetupManager | None = None,
        studio_gateway: StudioGateway | None = None,
        mie_gateway: MieGateway | None = None,
        seed_gateway: SeedVR2Gateway | None = None,
        render_planner: RenderPlanner | None = None,
        comfy_url: str = "http://127.0.0.1:8191",
        expected_host: str | None = "127.0.0.1:17888",
        native_host: str | None = "127.0.0.1:17891",
    ) -> None:
        self.here = Path(here).resolve()
        self._identity = running_identity(self.here)
        self.root = Path(root).resolve() if root else self.here.parent
        self.probe = probe or SystemProbe(self.here)
        self.cli = cli or MediaCLI()
        self.workspace = workspace or MediaWorkspace(self.here, self.root, cli=self.cli)
        self.production = MediaProduction(self.workspace, self.cli)
        self.supervisor = supervisor or ProcessSupervisor(
            self.here, self.root, probe=self.probe
        )
        self.setup_manager = setup_manager or SetupManager(
            self.here, self.root, probe=self.probe, supervisor=self.supervisor
        )
        self.studio = studio_gateway or StudioGateway(
            self.workspace, self.probe, self.supervisor, self.cli
        )
        self.mie = mie_gateway or MieGateway()
        self.seed = seed_gateway or SeedVR2Gateway(
            self.here, self.workspace, self.supervisor
        )
        self.planner = render_planner or RenderPlanner(
            self.workspace, self.cli, free_bytes_fn=self.probe.free_bytes
        )
        self.comfy_url = comfy_url.rstrip("/")
        self.expected_host = expected_host
        self.native_host = native_host
        self.book_path = self.here / "托管工作手册.md"
        self.mix_gate = asyncio.Lock()

    def _origin_for(self, request: web.Request, expected_host: str | None) -> str:
        host = expected_host or request.host
        return f"http://{host}"

    def _check_local_request(
        self, request: web.Request, expected_host: str | None, *, require_origin_on_mutating: bool = True
    ) -> None:
        if expected_host is not None and request.host != expected_host:
            raise web.HTTPForbidden()
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            raise web.HTTPForbidden()
        expected_origin = self._origin_for(request, expected_host)
        origin = request.headers.get("Origin")
        if origin is not None and origin != expected_origin:
            raise web.HTTPForbidden()
        if require_origin_on_mutating and request.method in MUTATING_METHODS:
            if origin != expected_origin:
                raise web.HTTPForbidden()

    def _session(self, request: web.Request) -> ClientSession:
        return request.app[HTTP_CLIENT_KEY]

    # ---------- Static & System Routes ----------

    async def handle_static(self, request: web.Request) -> web.StreamResponse:
        path = request.path
        if path == "/favicon.ico":
            return web.Response(
                text=FAVICON_SVG,
                content_type="image/svg+xml",
                headers={"Cache-Control": "public, max-age=86400"},
            )
        if path in STATIC_ROOT_FILES:
            filename = "index.html" if path == "/" else path.lstrip("/")
            target = self.here / filename
            if not target.is_file():
                raise web.HTTPNotFound()
            return web.FileResponse(target, headers={"Cache-Control": "no-store"})
        match = JS_MODULE_PATTERN.fullmatch(path)
        if match:
            target = (self.here / "js" / match.group(1)).resolve()
            js_root = (self.here / "js").resolve()
            if not target.is_relative_to(js_root) or not target.is_file():
                raise web.HTTPNotFound()
            return web.FileResponse(
                target,
                headers={
                    "Cache-Control": "no-store",
                    "Content-Type": "text/javascript; charset=utf-8",
                },
            )
        raise web.HTTPNotFound()

    async def handle_ports(self, request: web.Request) -> web.Response:
        ports = (17860, 17870, 8191, 8192, 17888, 17891)
        return web.json_response(await self.probe.ports_status(ports))

    async def handle_metrics(self, request: web.Request) -> web.Response:
        return web.json_response(await asyncio.to_thread(self.probe.system_metrics))

    async def handle_paths(self, request: web.Request) -> web.Response:
        return web.json_response(
            {"projects": self.workspace.mie_projects_dir.as_posix() + "/"}
        )

    # ---------- Setup & Model Download Routes ----------

    async def handle_setup_check(self, request: web.Request) -> web.Response:
        return web.json_response(await asyncio.to_thread(self.setup_manager.diagnostics))

    async def handle_setup_progress(self, request: web.Request) -> web.Response:
        return web.json_response(self.setup_manager.get_state())

    async def handle_setup_action(self, request: web.Request) -> web.Response:
        if request.method != "POST" or request.content_type != "application/json":
            raise web.HTTPForbidden()
        try:
            payload = await request.json()
            if not isinstance(payload, dict):
                raise ValueError("请求体必须为 JSON 对象")
            if request.path == "/setup/install" and payload.get("kind") == "studio":
                return web.json_response(
                    self.setup_manager.begin("studio", payload["source"], None)
                )
            session = self._session(request)
            raw_status = await self.studio.fetch_raw_status(session)
            if request.path == "/setup/install":
                if payload.get("kind") != "mie":
                    raise ValueError("未知安装项")
                directory = (raw_status.get("config") or {}).get("models_dir")
                if not directory:
                    raise ValueError("请打开 Studio 原生设置，先选择模型目录")
                return web.json_response(
                    self.setup_manager.begin("mie", payload["source"], Path(directory))
                )
            plan = await asyncio.to_thread(
                self.setup_manager.plan_model_download,
                raw_status,
                payload.get("ids"),
                payload.get("source"),
            )
            if plan["skipped"]:
                return web.json_response({"skipped": True})
            status_code, body = await self.studio.start_model_download(
                session, plan["ids"], plan["source"]
            )
            return web.json_response(body, status=status_code)
        except (ClientError, ConnectionError, asyncio.TimeoutError):
            return web.json_response(
                {
                    "detail": "未连接 Tela Studio（17860）。"
                    "请先在「全局设置 → 环境安装」安装或启动 Studio，再重试。"
                },
                status=503,
            )
        except Exception as exc:
            return web.json_response(
                {"detail": str(exc) or "连接 Studio 超时"}, status=400
            )

    # ---------- Graph & Engine Proxy Routes (/graph, /t, /m, /c) ----------

    async def handle_graph(self, request: web.Request) -> web.Response:
        sid = request.query.get("sid", "")
        item_id = request.query.get("id", "")
        hd = request.query.get("hd") == "true"
        return await self.mie.get_graph(self._session(request), sid, item_id, hd)

    async def handle_engine_proxy(self, request: web.Request) -> web.Response:
        name = request.match_info["engine"]
        tail = request.match_info["tail"]
        if (
            name not in PROXY_ALLOWLIST
            or ".." in tail
            or "\\" in tail
            or has_unsafe_path_tokens(request.path, request.raw_path)
        ):
            raise web.HTTPNotFound()
        if not PROXY_ALLOWLIST[name].fullmatch(tail):
            raise web.HTTPNotFound()
        if request.method == "DELETE" and not tail.startswith("api/queue/"):
            raise web.HTTPForbidden()
        upstream_base = {
            "t": self.studio.studio_url,
            "m": self.mie.mie_url,
            "c": self.comfy_url,
        }[name]
        session = self._session(request)
        try:
            content_type = request.headers.get("Content-Type")
            req_body = await request.read()
            async with session.request(
                request.method,
                f"{upstream_base}/{tail}",
                params=request.query,
                data=req_body or None,
                headers={"Content-Type": content_type} if content_type else None,
                timeout=ClientTimeout(total=120),
                allow_redirects=False,
            ) as resp:
                body = await resp.read()
                if name == "t" and tail == "api/status" and resp.ok:
                    return web.json_response(self.studio.sanitize_status(json.loads(body)))
                return web.Response(
                    body=body, status=resp.status, content_type=resp.content_type
                )
        except Exception as exc:
            label = {"t": "Tela Studio", "m": "Mie 工作台", "c": "ComfyUI"}[name]
            return web.json_response(
                {
                    "detail": f"未连接 {label}（{upstream_base}）。"
                    f"请在「全局设置 → 环境安装」检查或安装对应后端 · {exc}"
                },
                status=502,
            )

    # ---------- Library & Vault Routes (/lib/*, /vault/*) ----------

    async def handle_lib(self, request: web.Request) -> web.StreamResponse:
        path = request.path
        try:
            if path == "/lib/roots":
                if request.method == "POST":
                    data = await request.json()
                    if not isinstance(data, dict):
                        raise ValueError("请求体必须为 JSON 对象")
                    if data.get("pick"):
                        roots = await asyncio.to_thread(self.workspace.pick_and_add_root)
                    elif data.get("remove"):
                        roots = await asyncio.to_thread(
                            self.workspace.remove_root, data["remove"]
                        )
                    elif "add" in data:
                        raise web.HTTPForbidden(text="不允许直接注册路径，请使用目录选择器")
                    else:
                        roots = self.workspace.roots
                    return web.json_response(roots)
                return web.json_response(self.workspace.roots)

            if path == "/lib/search":
                res = await asyncio.to_thread(
                    self.workspace.search_library,
                    request.query.get("root"),
                    q=request.query.get("q", ""),
                    kind=request.query.get("kind", ""),
                    skip=int(request.query.get("skip", 0)),
                    refresh=bool(request.query.get("refresh")),
                )
                return web.json_response(res)

            if path.startswith("/lib/file/"):
                file_path, item = await asyncio.to_thread(
                    self.workspace.resolve_library_file, path
                )
                if "thumb" in request.query and item["kind"] == "image":
                    try:
                        tag = "thumb-v1-" + await asyncio.to_thread(media_digest, file_path)
                        headers = {"Cache-Control": "private, no-cache", "ETag": f'W/"{tag}"'}
                        if any(item.value == tag for item in request.if_none_match or ()):
                            return web.Response(status=304, headers=headers)
                        thumb = await asyncio.to_thread(self.workspace.thumbnail, file_path)
                    except (UnidentifiedImageError, OSError):
                        raise web.HTTPBadRequest(text="图片文件损坏或无法生成缩略图")
                    return web.Response(
                        body=thumb,
                        content_type="image/jpeg",
                        headers=headers,
                    )
                return web.FileResponse(file_path)
        except PathSecurityError:
            raise web.HTTPForbidden()
        except ResourceNotFoundError as exc:
            raise web.HTTPNotFound(text=str(exc))
        except ValueError as exc:
            raise web.HTTPBadRequest(text=str(exc))
        raise web.HTTPNotFound(text="素材未找到")

    async def handle_vault(self, request: web.Request) -> web.Response:
        sub = request.path[len("/vault") :]
        try:
            if sub == "/moves":
                return web.json_response(await asyncio.to_thread(self.workspace.moves_map))
            if request.method == "POST":
                data: Any = await request.json()
                if not isinstance(data, dict):
                    raise ValueError("请求体必须为 JSON 对象")
            else:
                data = request.query
            root = data.get("root")
            if sub == "/tree":
                return web.json_response(
                    await asyncio.to_thread(self.workspace.list_folders, root)
                )
            if sub == "/browse":
                res = await asyncio.to_thread(
                    self.workspace.browse_folder,
                    root,
                    folder=data.get("folder", ""),
                    kind=data.get("kind", ""),
                    skip=int(data.get("skip", 0)),
                )
                return web.json_response(res)
            if request.method != "POST":
                raise web.HTTPForbidden()
            if sub == "/mkdir":
                await asyncio.to_thread(
                    self.workspace.mkdir, root, data.get("folder", ""), data.get("name", "")
                )
                return web.json_response({"ok": True})
            if sub == "/move":
                await asyncio.to_thread(
                    self.workspace.move_file,
                    root,
                    data.get("folder", ""),
                    data.get("file", ""),
                )
                return web.json_response({"ok": True})
            raise web.HTTPNotFound()
        except PathSecurityError:
            raise web.HTTPForbidden()
        except ResourceNotFoundError as exc:
            raise web.HTTPNotFound(text=str(exc))
        except FileExistsError:
            return web.Response(status=409, text="目标已存在同名文件或目录，未覆盖")
        except (ValueError, OSError) as exc:
            return web.Response(status=400, text=str(exc))

    # ---------- SeedVR2 Routes (/seed/*) ----------

    async def handle_seed(self, request: web.Request) -> web.StreamResponse:
        path = request.path
        if path.startswith("/seed/output/"):
            filename = path[len("/seed/output/") :]
            try:
                target = self.workspace.resolve_seed_output(filename)
            except ResourceNotFoundError:
                raise web.HTTPNotFound()
            return web.FileResponse(target)
        session = self._session(request)
        try:
            if path in ("/seed/run", "/seed/graph"):
                if request.method != "POST":
                    raise web.HTTPMethodNotAllowed(request.method, {"POST"})
                payload = await request.json()
                if not isinstance(payload, dict):
                    raise ValueError("请求体必须为 JSON 对象")
                result = await self.seed.submit(
                    session, payload, graph_only=(path == "/seed/graph")
                )
                return web.json_response(result)
            prompt_id = path.split("/")[-1]
            result = await self.seed.job_status_or_cancel(
                session, prompt_id, cancel=(request.method == "POST")
            )
            return web.json_response(result)
        except web.HTTPException:
            raise
        except (ClientError, asyncio.TimeoutError, OSError):
            raise web.HTTPServiceUnavailable(text="Seed 服务断开")
        except ValueError as exc:
            raise web.HTTPBadRequest(text=str(exc))

    # ---------- Tools Routes (/tools/*) ----------

    async def handle_tools(self, request: web.Request) -> web.Response:
        if request.method != "POST":
            raise web.HTTPForbidden()
        sub = request.path[len("/tools") :]
        session = self._session(request)
        try:
            raw_body = await request.read()
            payload = json.loads(raw_body) if raw_body.strip() else {}
            if not isinstance(payload, dict):
                raise ValueError("请求体必须为 JSON 对象")
            if sub == "/config":
                return web.json_response(self.studio.read_llm_config())
            if sub == "/discover":
                return web.json_response(await self.studio.discover_local_llms(session))
            if sub == "/release":
                return web.json_response(await self.studio.release_memory(session))
            if sub == "/stage":
                files = payload.get("files") or []
                staged = {
                    item: await asyncio.to_thread(self.workspace.stage_media, item)
                    for item in set(files)
                    if item
                }
                return web.json_response(staged)
            if sub == "/save":
                return web.json_response(await self.studio.save_llm_settings(session, payload))
            if sub in ("/write", "/test"):
                return web.json_response(
                    await self.studio.run_llm_writer(session, sub.lstrip("/"), payload)
                )
            raise web.HTTPNotFound()
        except web.HTTPException:
            raise
        except ValueError as exc:
            return web.json_response({"detail": str(exc)}, status=400)
        except Exception:
            return web.json_response(
                {"detail": "本地服务暂不可用，请检查 Studio 或模型服务"}, status=503
            )

    # ---------- Production / Director Routes (/prod/*) ----------

    async def handle_prod(self, request: web.Request) -> web.StreamResponse:
        sub = request.path[len("/prod") :]
        try:
            if sub == "/capabilities":
                return web.json_response(
                    {"story_refs": True, "busy": self.studio.ai_gate.locked()}
                )
            if sub == "/catalog":
                return web.json_response(
                    await asyncio.to_thread(self.workspace.production_catalog)
                )
            if sub == "/book":
                text = self.book_path.read_text(encoding="utf-8-sig")
                return web.json_response({"text": text})
            if sub.startswith("/movie/"):
                parts = sub[len("/movie/") :].split("/", 1)
                if len(parts) != 2:
                    raise ValueError("无效视频")
                file_path = self.workspace.resolve_movie_file(parts[0], parts[1])
                return web.FileResponse(file_path)
            if sub.startswith("/frame/"):
                frame = await asyncio.to_thread(
                    self.workspace.resolve_frame_file, sub[len("/frame/") :]
                )
                return web.FileResponse(frame)
            if sub.startswith("/audio/"):
                audio = await asyncio.to_thread(
                    self.workspace.resolve_audio_file, sub[len("/audio/") :]
                )
                response = web.FileResponse(audio)
                response.content_type = AUDIO_CONTENT_TYPES.get(
                    audio.suffix.lower().lstrip("."), "application/octet-stream"
                )
                return response
            if sub.startswith("/subtitle/"):
                subtitle = await asyncio.to_thread(
                    self.workspace.resolve_subtitle_file, sub[len("/subtitle/") :]
                )
                response = web.FileResponse(subtitle)
                response.content_type = SUBTITLE_CONTENT_TYPES.get(
                    subtitle.suffix.lower().lstrip("."), "text/plain"
                )
                response.charset = "utf-8"
                return response
            if request.method != "POST":
                raise ValueError("无效操作")
            payload = await request.json()
            if not isinstance(payload, dict):
                raise ValueError("请求体必须为 JSON 对象")
            if sub == "/budget":
                return web.json_response(
                    await asyncio.to_thread(self.planner.estimate_budget, payload)
                )
            if sub == "/trash":
                return web.json_response(
                    await asyncio.to_thread(self.workspace.archive_or_restore, payload)
                )
            if sub == "/tts":
                return web.json_response(
                    await asyncio.to_thread(self.production.import_voice, payload)
                )
            if sub == "/subtitle":
                return web.json_response(
                    await asyncio.to_thread(self.production.subtitle, payload)
                )
            if sub == "/mix":
                if self.mix_gate.locked():
                    raise ValueError("已有混音任务，请稍后再试")
                async with self.mix_gate:
                    result = await asyncio.to_thread(self.production.mix, payload)
                return web.json_response(result)
            if sub == "/frame":
                return web.json_response(await asyncio.to_thread(self.production.frame, payload))
            if sub == "/check":
                return web.json_response(await asyncio.to_thread(self.production.check, payload))
            if sub == "/cpu":
                self.supervisor.launch_cpu_sensor()
                return web.json_response({})
            if self.studio.ai_gate.locked():
                raise ValueError("已有创作任务，请稍后再试")
            async with self.studio.ai_gate:
                if sub == "/ai":
                    book_text = self.book_path.read_text(encoding="utf-8-sig")
                    result = await self.studio.chat_director(
                        self._session(request), payload, book_text
                    )
                elif sub == "/render":
                    result = await asyncio.to_thread(self.planner.render, payload["clips"])
                elif sub == "/scene":
                    result = await asyncio.to_thread(
                        self.planner.export_scene, payload["boxes"]
                    )
                else:
                    raise ValueError("未知操作")
                return web.json_response(result)
        except web.HTTPException:
            raise
        except ResourceNotFoundError as exc:
            raise web.HTTPNotFound(text=str(exc))
        except Exception as exc:
            return web.json_response(
                {"detail": str(exc) or "服务超时或格式错误"}, status=400
            )

    def _identify(self, app: web.Application, role: str) -> None:
        async def identify(request: web.Request) -> web.Response:
            data = {**self._identity, "role": role}
            if role == "canvas" and request.query.get("check") == "1":
                try:
                    current = await asyncio.to_thread(identity, self.here)
                    data["update"] = current["build"] != data["build"]
                except OSError:
                    data["update"] = None
            return web.json_response(data, headers={"Cache-Control": "no-store"})

        app.router.add_get(STATUS_PATH, identify)

    # ---------- App Factories ----------

    def create_main_app(self) -> web.Application:
        @web.middleware
        async def local_guard(request: web.Request, handler):
            self._check_local_request(request, self.expected_host)
            return await handler(request)

        app = web.Application(
            middlewares=[local_guard], client_max_size=512 * 1024**2
        )
        self._identify(app, "canvas")
        app[HOST_KEY] = self
        receipts = JobReceipts(self.here / ".job-receipts.sqlite3")
        app.middlewares.append(receipts.capture)
        app.router.add_get("/jobs/receipts/{token}", receipts.lookup)

        async def on_startup(a: web.Application) -> None:
            a[HTTP_CLIENT_KEY] = ClientSession(
                timeout=ClientTimeout(total=120), trust_env=False
            )

        async def on_cleanup(a: web.Application) -> None:
            await self.seed.shutdown()
            client = a.get(HTTP_CLIENT_KEY)
            if client is not None:
                await client.close()
            self.setup_manager.shutdown()

        app.on_startup.append(on_startup)
        app.on_cleanup.append(on_cleanup)

        backups = CanvasBackups(self.here / ".canvas-backups")
        app.router.add_get("/backups", backups.handle)
        app.router.add_post("/backups", backups.handle)
        app.router.add_get("/backups/{name}", backups.handle)
        app.router.add_get("/ports", self.handle_ports)
        app.router.add_get("/metrics", self.handle_metrics)
        app.router.add_get("/paths", self.handle_paths)
        app.router.add_get("/setup/check", self.handle_setup_check)
        app.router.add_get("/setup/progress", self.handle_setup_progress)
        app.router.add_post("/setup/install", self.handle_setup_action)
        app.router.add_post("/setup/models", self.handle_setup_action)
        app.router.add_get("/graph", self.handle_graph)
        app.router.add_route("*", "/{engine:t|m|c}/{tail:.*}", self.handle_engine_proxy)
        app.router.add_route("*", "/lib/{tail:.*}", self.handle_lib)
        app.router.add_route("*", "/vault/{tail:.*}", self.handle_vault)
        app.router.add_route("*", "/seed/{tail:.*}", self.handle_seed)
        app.router.add_route("*", "/tools/{tail:.*}", self.handle_tools)
        app.router.add_route("*", "/prod/{tail:.*}", self.handle_prod)
        app.router.add_get("/{path:.*}", self.handle_static)
        return app

    def create_native_app(self) -> web.Application:
        """Dedicated same-process origin seam for Studio iframe (/native on :17891)."""

        @web.middleware
        async def native_guard(request: web.Request, handler):
            if self.native_host is not None and request.host != self.native_host:
                raise web.HTTPForbidden()
            if request.headers.get("Sec-Fetch-Site") == "cross-site":
                raise web.HTTPForbidden()
            if has_unsafe_path_tokens(request.path, request.raw_path):
                raise web.HTTPNotFound()
            return await handler(request)

        app = web.Application(
            middlewares=[native_guard], client_max_size=512 * 1024**2
        )

        async def on_startup(a: web.Application) -> None:
            a[HTTP_CLIENT_KEY] = ClientSession(
                timeout=ClientTimeout(total=600), trust_env=False
            )

        async def on_cleanup(a: web.Application) -> None:
            client = a.get(HTTP_CLIENT_KEY)
            if client is not None:
                await client.close()

        app.on_startup.append(on_startup)
        app.on_cleanup.append(on_cleanup)

        async def handle_native(request: web.Request) -> web.StreamResponse:
            native_origin = self._origin_for(request, self.native_host)
            canvas_origin = (
                f"http://{self.expected_host}" if self.expected_host else CANVAS_ORIGIN
            )
            try:
                return await self.studio.proxy_native(
                    request.app[HTTP_CLIENT_KEY],
                    request,
                    native_origin=native_origin,
                    canvas_origin=canvas_origin,
                )
            except (ClientError, ConnectionError, asyncio.TimeoutError, OSError):
                return web.Response(status=503, text="Studio 连接已关闭")

        self._identify(app, "native")
        app.router.add_route("*", "/{path:.*}", handle_native)
        return app


async def run_host(
    main_port: int = 17888, native_port: int = 17891, host: str = "127.0.0.1"
) -> None:
    os.chdir(HERE)
    canvas_host = CanvasHost(
        HERE,
        expected_host=f"{host}:{main_port}",
        native_host=f"{host}:{native_port}",
    )
    main_runner = web.AppRunner(canvas_host.create_main_app(), access_log=None)
    native_runner = web.AppRunner(canvas_host.create_native_app(), access_log=None)
    main_ready = False
    native_ready = False
    try:
        await main_runner.setup()
        main_ready = True
        await native_runner.setup()
        native_ready = True
        # Publish the main page only once the companion origin is listening.
        await web.TCPSite(native_runner, host, native_port).start()
        await web.TCPSite(main_runner, host, main_port).start()
        await asyncio.Event().wait()
    finally:
        if native_ready:
            await native_runner.cleanup()
        if main_ready:
            await main_runner.cleanup()


if __name__ == "__main__":
    try:
        asyncio.run(run_host())
    except KeyboardInterrupt:
        pass
