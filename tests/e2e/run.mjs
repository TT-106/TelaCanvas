// One-command browser regression run against the mock host.
//   npm ci
//   CHROME_PATH=/path/to/chrome node tests/e2e/run.mjs
// Optional:
//   TELA_E2E_PORT=18777              mock host port (default random)
//   TELA_E2E_BASELINE_ROOT=<dir>     optional 5d43e7f tree for shallow clones
//   TELA_E2E_BASELINE_PORT=18778     baseline mock host port

import { canLoadBaseline, BASELINE_REVISION, createMockHost } from "./mock-host.mjs";
import { runGlassSuite } from "./glass.spec.mjs";
import { runInspectorSuite } from "./inspector.spec.mjs";
import { runHistorySuite } from "./history.spec.mjs";
import { runImportRetrySuite } from "./import-retry.spec.mjs";
import { runTakeCompareSuite } from "./take-compare.spec.mjs";
import { runServiceSuite } from "./service.spec.mjs";
import { runCreationSuite } from "./creation.spec.mjs";
import { runWorkspaceSuite } from "./workspace.spec.mjs";
import { runPreferencesSuite } from "./preferences.spec.mjs";
import { runJobFeedbackSuite } from "./job-feedback.spec.mjs";
import { runDockSuite } from "./dock.spec.mjs";
import { runShellUiSuite } from "./shell-ui.spec.mjs";
import { runRenderingSuite } from "./rendering.spec.mjs";
import { runSnapshotSuite } from "./snapshots.spec.mjs";
import { runSubmissionSuite } from "./submission.spec.mjs";
import { runWriterSuite } from "./writer.spec.mjs";
import { runRecoverySuite } from "./recovery.spec.mjs";
import { runCanvasUiSuite } from "./canvas-ui.spec.mjs";
import { runDay3Suite } from "./day3.spec.mjs";
import { runReviewSuite } from "./review.spec.mjs";
import { runStorageRecoverySuite } from "./storage-recovery.spec.mjs";
import { runVisualSuite } from "./visual.spec.mjs";
import { resetArtifacts, writeIndex } from "./artifacts.mjs";

const chromePath = process.env.CHROME_PATH || "";
const startedAt = new Date().toISOString();

const host = createMockHost();
const server = await host.listen();
const base = `http://127.0.0.1:${server.address().port}`;
console.log(`mock host ${base}`);

await resetArtifacts();

const baselineRoot = process.env.TELA_E2E_BASELINE_ROOT || "";
const baselineReady = Boolean(baselineRoot) || canLoadBaseline();
const baselineHost = baselineReady
  ? createMockHost({ root: baselineRoot, baseline: true })
  : null;
const baselineServer = baselineHost
  ? await baselineHost.listen(Number(process.env.TELA_E2E_BASELINE_PORT || 0))
  : null;
const baselineBase = baselineServer ? `http://127.0.0.1:${baselineServer.address().port}` : null;
if (baselineBase) console.log(`baseline host ${baselineBase}`);
else console.warn(`WARN 缺少基线对象 ${BASELINE_REVISION}，S01 记 SKIP；其余用例照常运行`);

let existing;
let storage;
let visual;
// One crashing suite must not hide the rest of the browser gate: record it and
// keep running, then fail the run at the end.
const suiteFailures = [];
try {
  existing = { cases: 0, assertions: 0 };
  for (const suite of [runGlassSuite, runShellUiSuite, runDockSuite, runInspectorSuite, runServiceSuite, runCreationSuite, runHistorySuite, runImportRetrySuite, runTakeCompareSuite, runWorkspaceSuite, runPreferencesSuite, runJobFeedbackSuite,
    runRenderingSuite, runWriterSuite, runSubmissionSuite, runSnapshotSuite, runRecoverySuite, runCanvasUiSuite,
    runDay3Suite,
    runReviewSuite]) {
    try {
      const { cases, assertions } = await suite({ base, chromePath });
      if (!(cases > 0 && assertions > 0)) throw Error(suite.name + " 没有返回用例或断言");
      existing.cases += cases;
      existing.assertions += assertions;
    } catch (error) {
      suiteFailures.push({ id: suite.name, message: error.message });
      console.log(`FAIL ${suite.name} · ${error.message}`);
    }
  }
  try {
    storage = await runStorageRecoverySuite({ base, chromePath });
  } catch (error) {
    suiteFailures.push({ id: runStorageRecoverySuite.name, message: error.message });
    console.log(`FAIL ${runStorageRecoverySuite.name} · ${error.message}`);
    storage = { counts: { cases: 0, assertions: 0 }, evidence: [], failures: [] };
  }
  try {
    visual = await runVisualSuite({ base, baselineBase, chromePath });
  } catch (error) {
    suiteFailures.push({ id: runVisualSuite.name, message: error.message });
    console.log(`FAIL ${runVisualSuite.name} · ${error.message}`);
    visual = { counts: { cases: 0, assertions: 0 }, screenshots: [], failures: [] };
  }
} finally {
  await host.close();
  if (baselineHost) await baselineHost.close();
}

const failures = [...suiteFailures, ...storage.failures, ...visual.failures];
existing.failed = suiteFailures.length;
await writeIndex({ base, baselineBase, existing, storage, visual, startedAt, chromePath, failures });

console.log(`functional ${existing.cases} cases · ${existing.assertions} assertions`);
console.log(`new E01–E12 ${storage.counts.cases} cases · ${storage.counts.assertions} assertions`);
console.log(`visual S01–S10 ${visual.counts.cases} screenshots · ${visual.counts.assertions} assertions`);
console.log(
  `cases ${existing.cases + storage.counts.cases + visual.counts.cases} · assertions ${
    existing.assertions + storage.counts.assertions + visual.counts.assertions
  }`,
);
if (failures.length) {
  console.log(`failed ${failures.length}`);
  process.exitCode = 1;
}
