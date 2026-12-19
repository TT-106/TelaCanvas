// Boot, degradation and undo/redo latency on a 200-node board.
// Real Chrome, same mock host as the e2e suite; writes one JSON per run.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createMockHost } from "../tests/e2e/mock-host.mjs";

const root = process.cwd();
const host = createMockHost({ root });
const base = "http://127.0.0.1:" + (await host.listen(0)).address().port;
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const viewport = { width: 1536, height: 864 };
const rev = execFileSync("git", ["-C", root, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
const percentile = (values, p) =>
  Number([...values].sort((a, b) => a - b)[Math.max(1, Math.ceil(p * values.length)) - 1].toFixed(2));

function board(count) {
  const nodes = Array.from({ length: count }, (_, i) => {
    const node = i % 2
      ? { id: "bench" + i, k: "video", x: (i % 6) * 460, y: Math.floor(i / 6) * 420, links: ["bench" + (i - 1)], p: { aspect: "16:9", mp: "0.5", seconds: 5 } }
      : { id: "bench" + i, k: "text", x: (i % 6) * 460, y: Math.floor(i / 6) * 420, links: [], p: {} };
    if (node.k === "text") node.text = "雨后的街角，灯光落在路面上。" + i;
    return node;
  });
  return { index: 0, boards: [{ title: "基线 200", nodes, z: 0.72, x: 60, y: 80 }] };
}

// Each scenario boots a fresh context: storage is seeded in an init script,
// so the app sees exactly the state under test before its first module runs.
async function scenario(seed, body, arg) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(seed, arg);
  try {
    const result = await body(page);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await context.close();
  }
}

const waitFor = (page, expression) => page.waitForFunction(expression, null, { timeout: 20000 });

const results = { rev, chrome: browser.version(), viewport };
try {
  const db = board(200);
  results.storedChars = JSON.stringify(db).length;
  results.load = await scenario((payload) => {
    localStorage.setItem("telaBoards", JSON.stringify(payload));
  }, async (page) => {
    await page.goto(base);
    await waitFor(page, () => window.telaCanvas && document.querySelectorAll("#cards article").length === 200);
    const first = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      return {
        readyMs: Number(performance.now().toFixed(2)),
        domContentLoadedMs: nav.domContentLoadedEventEnd,
        loadEventMs: nav.loadEventEnd,
        cards: document.querySelectorAll("#cards article").length,
        wires: document.querySelectorAll("#lines .wireBase").length,
      };
    });
    assert.equal(first.cards, 200);
    assert.equal(first.wires, 100);
    // Twelve real drags record twelve undo steps; undo/redo also pay for the redraw.
    const box = await page.locator("#bench1").boundingBox();
    let x = box.x + 40;
    let y = box.y + 8;
    for (let i = 0; i < 12; i++) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 8 + i, y + 4, { steps: 3 });
      await page.mouse.up();
      x += 8 + i;
      y += 4;
    }
    const history = await page.evaluate(() => {
      const api = window.telaCanvas;
      const settle = () => document.querySelector("#cards").lastElementChild.getBoundingClientRect();
      const xBefore = api.getNode("bench1").x;
      const undo = [];
      for (let i = 0; i < 12; i++) {
        const start = performance.now();
        api.undo();
        settle();
        undo.push(performance.now() - start);
      }
      const xAfterUndo = api.getNode("bench1").x;
      const redo = [];
      for (let i = 0; i < 12; i++) {
        const start = performance.now();
        api.redo();
        settle();
        redo.push(performance.now() - start);
      }
      return { undo, redo, xBefore, xAfterUndo, xAfterRedo: api.getNode("bench1").x, cards: document.querySelectorAll("#cards article").length };
    });
    assert.equal(history.cards, 200);
    assert.equal(history.xAfterUndo, 460);
    assert.equal(history.xAfterRedo, history.xBefore);
    return {
      first,
      undoMedianMs: percentile(history.undo, 0.5),
      undoP95Ms: percentile(history.undo, 0.95),
      redoMedianMs: percentile(history.redo, 0.5),
      redoP95Ms: percentile(history.redo, 0.95),
    };
  }, db);

  results.empty = await scenario(() => {
    localStorage.setItem("telaBoards", JSON.stringify({ index: 0, boards: [{ title: "空白", nodes: [], z: 1, x: 0, y: 0 }] }));
  }, async (page) => {
    await page.goto(base);
    await waitFor(page, () => window.telaCanvas && document.querySelector("#emptyGuide") && !document.querySelector("#emptyGuide").hidden);
    const state = await page.evaluate(() => ({
      readyMs: Number(performance.now().toFixed(2)),
      cards: document.querySelectorAll("#cards article").length,
      guideVisible: !document.querySelector("#emptyGuide").hidden,
    }));
    assert.equal(state.cards, 0);
    return state;
  });

  results.invalidJson = await scenario(() => {
    localStorage.setItem("telaBoards", "{broken");
  }, async (page) => {
    await page.goto(base);
    await waitFor(page, () => window.telaCanvas && !document.querySelector("#tela-recovery").hidden);
    const state = await page.evaluate(() => ({
      readyMs: Number(performance.now().toFixed(2)),
      title: document.querySelector("#tela-recovery [id$='-title']")?.textContent.trim() || "",
      cards: document.querySelectorAll("#cards article").length,
      raw: localStorage.getItem("telaBoards"),
    }));
    assert.equal(state.raw, "{broken");
    assert.equal(state.cards, 3);
    return state;
  });

  results.readFailed = await scenario(() => {
    const proto = Object.getPrototypeOf(window.localStorage);
    const blocked = () => { throw new DOMException("storage blocked", "SecurityError"); };
    proto.getItem = blocked;
    proto.setItem = blocked;
  }, async (page) => {
    await page.goto(base);
    await waitFor(page, () => window.telaCanvas && !document.querySelector("#tela-recovery").hidden);
    const state = await page.evaluate(() => ({
      readyMs: Number(performance.now().toFixed(2)),
      title: document.querySelector("#tela-recovery [id$='-title']")?.textContent.trim() || "",
      cards: document.querySelectorAll("#cards article").length,
      exportEnabled: !document.querySelector("[data-recovery-action='export-raw']")?.disabled,
    }));
    assert.equal(state.cards, 3);
    return state;
  });

  await mkdir("output/playwright", { recursive: true });
  const path = "output/playwright/bench-states-" + rev + "-" + Date.now() + ".json";
  await writeFile(path, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 1));
  console.log(browser.version(), path);
} finally {
  await browser.close();
  await host.close();
}
