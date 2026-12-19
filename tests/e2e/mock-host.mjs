// Mock CanvasHost for browser regression tests. Serves the real static UI and
// fakes every backend endpoint used by the canvas; no models, no inference.

import http from "node:http";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

// The pre-recovery UI is read from Git history. Shallow clones and single-commit
// bundles do not contain it, so the baseline is optional instead of fatal.
export const BASELINE_REVISION = "5d43e7f62a8a28ac77d6ac5360cf7e29110503b6";

export function canLoadBaseline() {
  try {
    execFileSync("git", ["cat-file", "-e", `${BASELINE_REVISION}^{tree}`], {
      cwd: defaultRoot,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

// Keep the pre-recovery UI in memory. Only tracked frontend files are read,
// never arbitrary request data, user storage, or model files.
function baselineFiles() {
  const revision = BASELINE_REVISION;
  const git = (...args) => execFileSync("git", args, { cwd: defaultRoot });
  const names = git("ls-tree", "-r", "--name-only", revision)
    .toString().split(/\r?\n/).filter((name) => /^(?:index\.html|[^/]+\.css|icons\.js|js\/.+\.js)$/.test(name));
  return new Map(names.map((name) => ["/" + name, git("show", revision + ":" + name)]));
}

export function createMockHost({ root: rootOption = "", baseline = false } = {}) {
  const root = rootOption ? path.resolve(rootOption) : defaultRoot;
  const snapshot = baseline && !rootOption && canLoadBaseline() ? baselineFiles() : null;
  const state = {
    polls: 0,
    generateCalls: 0,
    seedRuns: 0,
    mode: "normal",
    statusDown: false,
  };

  const json = (res, body, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };
  const text = (res, body, status = 404) => {
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(body);
  };
  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let raw = "";
      req.on("data", (chunk) => {
        raw += chunk;
      });
      req.on("end", () => resolve(raw));
      req.on("error", reject);
    });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const p = url.pathname;

    if (p === "/__state") return json(res, state);
    if (p === "/__reset") {
      state.polls = 0;
      state.generateCalls = 0;
      state.seedRuns = 0;
      state.mode = url.searchParams.get("mode") || "normal";
      state.statusDown = url.searchParams.get("statusDown") === "1";
      return json(res, state);
    }
    if (p === "/backups" && url.searchParams.has("auto")) return json(res, { created: true });
    if (p === "/ports") {
      return json(res, { 17860: !state.statusDown, 17870: false, 8191: false, 8192: false });
    }
    if (p === "/paths") return json(res, { projects: "/tmp/tela-projects" });
    if (p === "/metrics") return json(res, {});
    if (p === "/vault/moves") return json(res, {});
    if (p === "/prod/book") return json(res, { ok: true });
    if (p === "/tools/stage") {
      let files = [];
      try {
        const raw = await readBody(req);
        files = JSON.parse(raw).files || [];
      } catch {}
      return json(res, Object.fromEntries(files.map((f) => [f, f])));
    }
    if (p === "/t/openapi.json") return json(res, { paths: {}, components: { schemas: {} } });
    if (p === "/t/api/status") {
      if (state.statusDown) return json(res, { detail: "Studio 暂未连接" }, 502);
      return json(res, {
        version: "0.4.15-test",
        models: { catalog: [], available_dit: [], search_roots: [{ path: "/tmp/models" }] },
        environment: { gpus: [], driver: {} },
      });
    }
    if (p === "/t/api/task") return json(res, { queue: { active: null, pending: [] } });
    if (p === "/m/api/health") return json(res, { ok: false });
    if (p === "/m/api/jobs") {
      if (state.mode === "mie-empty") return json(res, []);
      return json(res, []);
    }
    if (p === "/t/api/preview-cmd") {
      return json(res, {
        vram_plan: { level: "ok", summary: "测试预检通过", vram_budget_gb: 0 },
        readiness: { ready: true, reasons: [] },
        conflicts: [],
      });
    }
    if (p.startsWith("/seed/") && p !== "/seed/run") {
      if (state.mode === "seed404") return text(res, "404: Not Found");
      return json(res, { status: "running", progress_text: "SeedVR2 超分中", pct: 10 });
    }
    if (p === "/seed/run") {
      state.seedRuns += 1;
      return json(res, { id: "seed-child-job" });
    }
    if (p.startsWith("/t/api/history/")) {
      state.polls += 1;
      if (state.mode === "outage" && state.polls <= 3) {
        return json(res, { detail: "服务 http://127.0.0.1:17860 暂未连接" }, 502);
      }
      if (state.mode === "studio404") return json(res, { detail: "任务不存在" }, 404);
      if (state.mode === "studio404plain") return text(res, "404: Not Found");
      const runningPolls = state.mode === "slow" ? 6 : 3;
      if (state.polls <= runningPolls) {
        return json(res, {
          task: { id: "job-e2e", status: "running", progress_text: "采样 2 / 8", elapsed_sec: 3 },
        });
      }
      if (state.mode === "fail") {
        return json(res, {
          task: { id: "job-e2e", status: "failed", error: "显存不足，请降低分辨率" },
        });
      }
      return json(res, {
        task: {
          id: "job-e2e",
          status: "done",
          result_url: "/media/out.mp4",
          result: { path: "/tmp/tela-projects/out.mp4" },
          elapsed_sec: 12,
        },
      });
    }
    if (p.startsWith("/t/api/generate/")) {
      state.generateCalls += 1;
      return json(res, { tasks: [{ id: "job-new" }] });
    }

    const name = p === "/" ? "/index.html" : p;
    const file = path.join(root, name);
    if (!file.startsWith(root)) return text(res, "forbidden", 403);
    try {
      const body = snapshot ? snapshot.get(name) : await readFile(file);
      if (!body) return text(res, "not found");
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
      });
      res.end(body);
    } catch {
      text(res, "not found");
    }
  });

  return {
    state,
    listen(port = Number(process.env.TELA_E2E_PORT || 0)) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server));
      });
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
