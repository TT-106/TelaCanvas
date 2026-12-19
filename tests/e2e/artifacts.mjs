// Shared artifact helpers for the M1-001 storage-recovery E2E run.
// Screenshots, evidence logs and index.md all live under tests/e2e/artifacts/.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ARTIFACT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "artifacts",
  new Date().toISOString().replaceAll(":", "-") + "-" + process.pid,
);

export const artifactPath = (rel) => path.join(ARTIFACT_ROOT, rel);

export async function resetArtifacts() {
  console.log(`E2E 证据目录 ${ARTIFACT_ROOT}`);
  await mkdir(artifactPath("screenshots"), { recursive: true });
  await mkdir(artifactPath("logs"), { recursive: true });
  await mkdir(artifactPath("exports"), { recursive: true });
}

async function save(rel, data) {
  const file = artifactPath(rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
  return file;
}

export const writeText = (rel, text) => save(rel, text);
export const writeBinary = (rel, buffer) => save(rel, buffer);

export function writeJson(rel, data) {
  return save(rel, `${JSON.stringify(data, null, 2)}\n`);
}

const cell = (value) => String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");

function table(headers, rows) {
  const line = `| ${headers.map(cell).join(" | ")} |`;
  return [line, `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)]
    .join("\n");
}

// A skipped prerequisite (for example a checkout without the 5d43e7f object)
// is surfaced as PASS（S01 SKIP）instead of hiding the missing coverage.
function visualResult(visual) {
  if ((visual?.failures || []).length) return "FAIL";
  const skipped = (visual?.screenshots || []).filter((s) => s.status === "SKIP").map((s) => s.id);
  return skipped.length ? `PASS（${skipped.join("、")} SKIP）` : "PASS";
}

export async function writeIndex({ base, baselineBase, existing, storage, visual, startedAt, failures: runFailures }) {
  const coverage = storage?.evidence || [];
  const failures = runFailures || [...(storage?.failures || []), ...(visual?.failures || [])];
  const lines = [
    "# 画布 E2E 与视觉验证",
    "",
    `- 运行时间：${startedAt || new Date().toISOString()}`,
    "- S01 对照基线 `5d43e7f62a8a28ac77d6ac5360cf7e29110503b6`",
    `- 应用地址：${base}`,
    `- 修复前基线地址：${baselineBase || "未提供（S01 记为 SKIP）"}`,
    `- 浏览器：${visual?.browserVersion || "Google Chrome (真实 headless)"}`,
    "",
    "## 用例汇总",
    "",
    table(
      ["范围", "用例", "断言", "结果"],
      [
        ["画布、任务、多页与备份", existing?.cases ?? 0, existing?.assertions ?? 0, existing?.failed ? "FAIL" : "PASS"],
        ["新增 E01–E12", storage?.counts?.cases ?? 0, storage?.counts?.assertions ?? 0, (storage?.failures || []).length ? "FAIL" : "PASS"],
        ["视觉 S01–S10", visual?.counts?.cases ?? 0, visual?.counts?.assertions ?? 0, visualResult(visual)],
      ],
    ),
    "",
    "## E01–E12 明细",
    "",
    table(
      ["编号", "场景", "结果", "断言", "失败原文"],
      coverage.map((c) => [c.id, c.title, c.status, c.assertions, c.failure || "—"]),
    ),
    "",
    "## 截图 S01–S10",
    "",
    table(
      ["编号", "文件", "场景", "关键证据"],
      (visual?.screenshots || []).map((s) => [
        s.id,
        s.file ? `[${s.file}](screenshots/${s.file})` : "—",
        s.title,
        s.evidence || "—",
      ]),
    ),
    "",
    "## 证据日志",
    "",
    ...coverage.map((c) => `- \`logs/${c.id}.json\`：注入前 / 读取后 / 操作后 / 刷新后的原始串摘要、原键 setItem 次数、可见状态、控制台异常`),
    "",
    "## 失败与缺陷",
    "",
    failures.length
      ? failures.map((f) => `- **${f.id}**：${f.message}`).join("\n")
      : "- 无",
    "",
    "## 复现命令",
    "",
    "```",
    "npm ci",
    "npm run test:e2e",
    "```",
    "",
    "> S01 从 Git 读取 5d43e7f 的静态文件。浅克隆可设置 `TELA_E2E_BASELINE_ROOT` 指向该版本目录。",
    "",
  ];
  return save("index.md", lines.join("\n"));
}
