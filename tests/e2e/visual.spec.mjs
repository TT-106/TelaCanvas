// Visual evidence for M1-001 (Agent F): S01–S10 screenshots from real Chrome runs.
// S01 runs against the unpatched 5d43e7f worktree (TELA_E2E_BASELINE_ROOT);
// every other shot runs against the patched tree.
//
// Run: CHROME_PATH=/path/to/chrome \
//      TELA_E2E_BASELINE_ROOT=/path/to/5d43e7f-worktree node tests/e2e/run.mjs

import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { artifactPath } from "./artifacts.mjs";
import { storageProbe } from "./storage-probe.mjs";

const CORRUPT_JSON = '{"index":0,"boards":[{"title":"损坏存档 · café 🎬","nodes":[';
const VALID_SEED = JSON.stringify({
  index: 0,
  boards: [
    {
      title: "正常画布",
      x: 30,
      y: 40,
      z: 1,
      nodes: [
        { id: "p1", k: "text", x: 40, y: 80, links: [], p: {}, text: "雨夜的深夜咖啡馆，暖色钨丝灯，手持镜头缓慢推近。" },
        { id: "v1", k: "video", x: 420, y: 60, links: ["p1"], p: { seconds: 5 } },
      ],
    },
  ],
});

export async function runVisualSuite({ base, baselineBase, chromePath }) {
  const browser = await chromium.launch(
    chromePath
      ? { executablePath: chromePath, headless: true, args: ["--no-sandbox"] }
      : { channel: "chrome", headless: true },
  );
  const browserVersion = `Google Chrome ${browser.version()}`;
  const counts = { cases: 0, assertions: 0 };
  const screenshots = [];
  const failures = [];
  const eq = (actual, expected, message) => {
    counts.assertions += 1;
    assert.equal(actual, expected, message);
  };
  const ok = (value, message) => {
    counts.assertions += 1;
    assert.ok(value, message);
  };

  const open = async (targetBase, options, errors) => {
    const {
      seedRaw = null,
      theme = "light",
      failRead = false,
      viewport = { width: 1400, height: 900 },
    } = options || {};
    const context = await browser.newContext({
      viewport,
      colorScheme: theme,
      locale: "zh-CN",
    });
    await context.addInitScript(storageProbe, {
      key: "telaBoards",
      seedRaw,
      theme,
      failRead,
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()}`);
    });
    await page.goto(`${targetBase}/`, { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.telaCanvas), null, { timeout: 10000 });
    return { context, page };
  };

  const waitPanel = (page) =>
    page.waitForFunction(
      () => {
        const panel = document.querySelector("#tela-recovery .tr-panel");
        return Boolean(panel) && !panel.hidden;
      },
      null,
      { timeout: 10000 },
    );

  const waitBanner = (page) =>
    page.waitForFunction(
      () => {
        const banner = document.querySelector("#tela-recovery .tr-banner");
        return Boolean(banner) && !banner.hidden;
      },
      null,
      { timeout: 10000 },
    );

  const capture = (page, file) => page.screenshot({ path: artifactPath(`screenshots/${file}`) });

  // A case whose prerequisites are absent from this checkout is reported as
  // SKIP instead of FAIL, so the rest of the browser gate still runs.
  class SkipCase extends Error {}
  const skip = (reason) => {
    throw new SkipCase(reason);
  };

  async function shot(id, file, title, run) {
    const before = counts.assertions;
    const errors = [];
    let failure = null;
    let skipped = "";
    let detail = "";
    try {
      detail = await run(errors);
      if (!detail) throw new Error("缺少证据说明");
    } catch (error) {
      if (error instanceof SkipCase) skipped = error.message;
      else failure = error;
    }
    counts.cases += 1;
    const pageErrors = errors.filter((e) => e.startsWith("pageerror"));
    if (!failure && !skipped && pageErrors.length) {
      failure = new Error(`页面异常：${pageErrors.join(" | ")}`);
    }
    screenshots.push({
      id,
      file: failure || skipped ? "" : file,
      title,
      evidence: skipped || detail || (failure ? failure.message : ""),
      status: skipped ? "SKIP" : failure ? "FAIL" : "PASS",
    });
    console.log(
      `${skipped ? "SKIP" : failure ? "FAIL" : "PASS"} ${id} ${title} · ${counts.assertions - before} assertions`,
    );
    if (skipped) console.log(`  ${skipped}`);
    if (failure) failures.push({ id, message: failure.message });
  }

  try {
    await shot("S01", "S01-baseline-corrupted.png", "修复前 5d43e7f：损坏存档被默认画布覆盖", async (errors) => {
      if (!baselineBase) skip("缺少 5d43e7f 基线对象；设置 TELA_E2E_BASELINE_ROOT 或使用完整 Git 历史后重跑");
      const { context, page } = await open(baselineBase, { seedRaw: CORRUPT_JSON, theme: "light" }, errors);
      try {
        await page.waitForFunction(() => document.querySelectorAll("#cards article").length > 0, null, {
          timeout: 10000,
        });
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => ({
          raw: window.__telaProbe.read(),
          writes: window.__telaCalls.setByKey.telaBoards || 0,
          panel: Boolean(document.querySelector("#tela-recovery")),
          cards: document.querySelectorAll("#cards article").length,
        }));
        await capture(page, "S01-baseline-corrupted.png");
        ok(state.writes >= 1, `基线加载即写盘（实际 ${state.writes} 次）`);
        eq(state.raw === CORRUPT_JSON, false, "基线覆盖了损坏存档");
        eq(state.panel, false, "基线没有恢复提示");
        eq(state.cards, 3, "基线显示默认画布节点");
        return `原键 setItem ${state.writes} 次；存档被替换为 ${state.raw.length} 字节默认画布；无恢复面板`;
      } finally {
        await context.close();
      }
    });

    await shot("S02", "S02-recovery-light.png", "修复后恢复提示（浅色）", async (errors) => {
      const { context, page } = await open(base, { seedRaw: CORRUPT_JSON, theme: "light" }, errors);
      try {
        await waitPanel(page);
        const state = await page.evaluate(() => ({
          saved: document.querySelector("#saved").textContent.trim(),
          raw: window.__telaProbe.read(),
          writes: window.__telaCalls.setByKey.telaBoards || 0,
          code: document.querySelector("#tela-recovery .tr-code").textContent.trim(),
        }));
        await capture(page, "S02-recovery-light.png");
        eq(state.saved, "保护模式 · 未写入", "#saved 保护文案");
        eq(state.writes, 0, "原键 setItem 次数为 0");
        eq(state.raw, CORRUPT_JSON, "原始存储不变");
        ok(state.code.includes("INVALID_JSON"), "面板显示 INVALID_JSON");
        return `#saved「${state.saved}」· 面板 ${state.code} · 原键写入 0 次`;
      } finally {
        await context.close();
      }
    });

    await shot("S03", "S03-recovery-dark.png", "修复后恢复提示（深色）", async (errors) => {
      const { context, page } = await open(base, { seedRaw: CORRUPT_JSON, theme: "dark" }, errors);
      try {
        await waitPanel(page);
        const state = await page.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          saved: document.querySelector("#saved").textContent.trim(),
          writes: window.__telaCalls.setByKey.telaBoards || 0,
        }));
        await capture(page, "S03-recovery-dark.png");
        eq(state.theme, "dark", "深色主题生效");
        eq(state.saved, "保护模式 · 未写入", "#saved 保护文案");
        eq(state.writes, 0, "原键 setItem 次数为 0");
        return `theme=${state.theme} · #saved「${state.saved}」· 原键写入 0 次`;
      } finally {
        await context.close();
      }
    });

    await shot("S04", "S04-temp-canvas-banner.png", "临时画布与常驻提示", async (errors) => {
      const { context, page } = await open(base, { seedRaw: CORRUPT_JSON, theme: "light" }, errors);
      try {
        await waitPanel(page);
        await page.locator('[data-recovery-action="temp"]').click();
        await waitBanner(page);
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => ({
          banner: document.querySelector("#tela-recovery .tr-bannerText").textContent.trim(),
          chip: !document.querySelector("#tela-recovery .tr-chip").hidden,
          temp: window.telaCanvas.storage.status().tempBoards,
          writes: window.__telaCalls.setByKey.telaBoards || 0,
          raw: window.__telaProbe.read(),
        }));
        await capture(page, "S04-temp-canvas-banner.png");
        eq(state.banner, "临时画布 · 未写入原存档", "常驻横幅文案");
        eq(state.temp, 1, "临时画布数量");
        eq(state.writes, 0, "原键 setItem 次数为 0");
        eq(state.raw, CORRUPT_JSON, "原始存储不变");
        ok(state.chip, "折叠后的重开入口可见");
        return `横幅「${state.banner}」· tempBoards=${state.temp} · 原键写入 0 次`;
      } finally {
        await context.close();
      }
    });

    await shot("S05", "S05-normal-canvas.png", "正常画布", async (errors) => {
      const { context, page } = await open(base, { seedRaw: VALID_SEED, theme: "light" }, errors);
      try {
        await page.waitForFunction(() => window.telaCanvas.getBoard().title === "正常画布");
        await page.waitForTimeout(300);
        const state = await page.evaluate(() => ({
          load: window.telaCanvas.storage.status().load,
          panel: Boolean(document.querySelector("#tela-recovery") && !document.querySelector("#tela-recovery").hidden),
          cards: document.querySelectorAll("#cards article").length,
        }));
        await capture(page, "S05-normal-canvas.png");
        eq(state.load, "VALID", "加载分级 VALID");
        eq(state.panel, false, "无恢复面板");
        eq(state.cards, 2, "正常渲染两个节点");
        return `load=${state.load} · 节点 ${state.cards} 个 · 无恢复面板`;
      } finally {
        await context.close();
      }
    });

    await shot("S06", "S06-reread-failed.png", "重新读取失败提示", async (errors) => {
      const { context, page } = await open(base, { seedRaw: CORRUPT_JSON, theme: "light" }, errors);
      try {
        await waitPanel(page);
        await page.locator('[data-recovery-action="retry-panel"]').click();
        await page.waitForFunction(
          () => document.querySelector("#tela-recovery .tr-notice")?.textContent.includes("操作未完成"),
          null,
          { timeout: 8000 },
        );
        const state = await page.evaluate(() => ({
          notice: document.querySelector("#tela-recovery .tr-notice").textContent.trim(),
          panel: !document.querySelector("#tela-recovery .tr-panel").hidden,
          raw: window.__telaProbe.read(),
          writes: window.__telaCalls.setByKey.telaBoards || 0,
        }));
        await capture(page, "S06-reread-failed.png");
        eq(state.notice, "操作未完成，请重试。", "失败提示文案");
        eq(state.panel, true, "面板保持打开");
        eq(state.writes, 0, "原键 setItem 次数为 0");
        eq(state.raw, CORRUPT_JSON, "原始存储不变");
        return `提示「${state.notice}」· 面板仍为 INVALID_JSON · 原键写入 0 次`;
      } finally {
        await context.close();
      }
    });

    await shot("S07", "S07-read-blocked.png", "读取受限提示", async (errors) => {
      const { context, page } = await open(base, { seedRaw: VALID_SEED, failRead: true, theme: "light" }, errors);
      try {
        await waitPanel(page);
        const state = await page.evaluate(() => {
          const panel = document.querySelector("#tela-recovery .tr-panel");
          return {
            title: panel.querySelector("h2").textContent.trim(),
            code: panel.querySelector(".tr-code").textContent.trim(),
            exportDisabled: panel.querySelector('[data-recovery-action="export"]').disabled,
            saved: document.querySelector("#saved").textContent.trim(),
          };
        });
        await capture(page, "S07-read-blocked.png");
        eq(state.title, "无法读取本地存储", "读取受限标题");
        ok(state.code.includes("READ_FAILED"), "错误代码 READ_FAILED");
        eq(state.exportDisabled, true, "导出按钮禁用");
        eq(state.saved, "保护模式 · 未写入", "#saved 保护文案");
        return `「${state.title}」${state.code} · 导出禁用 · 原键写入 0 次`;
      } finally {
        await context.close();
      }
    });

    await shot("S08", "S08-keyboard-focus.png", "键盘焦点可见", async (errors) => {
      const { context, page } = await open(base, { seedRaw: CORRUPT_JSON, theme: "light" }, errors);
      try {
        await waitPanel(page);
        for (let i = 0; i < 40; i += 1) {
          await page.keyboard.press("Tab");
          const inside = await page.evaluate(() =>
            Boolean(document.activeElement?.closest("#tela-recovery .tr-panel")),
          );
          if (inside) break;
        }
        const state = await page.evaluate(() => {
          const el = document.activeElement;
          const style = getComputedStyle(el);
          return {
            inside: Boolean(el?.closest("#tela-recovery .tr-panel")),
            tag: el?.tagName,
            text: el?.textContent?.trim(),
            outline: style.outlineStyle,
            width: style.outlineWidth,
          };
        });
        await capture(page, "S08-keyboard-focus.png");
        eq(state.inside, true, "焦点进入恢复面板");
        eq(state.outline, "solid", "焦点描边为实线");
        ok(parseFloat(state.width) >= 1.5, `描边宽度足够 (${state.width})`);
        return `焦点 ${state.tag}「${state.text}」· outline ${state.outline} ${state.width}`;
      } finally {
        await context.close();
      }
    });

    for (const [id, file, width, height] of [
      ["S09", "S09-1366x768.png", 1366, 768],
      ["S10", "S10-1024x768.png", 1024, 768],
    ]) {
      await shot(id, file, `${width}×${height} 视口下的恢复面板`, async (errors) => {
        const { context, page } = await open(
          base,
          { seedRaw: CORRUPT_JSON, theme: "light", viewport: { width, height } },
          errors,
        );
        try {
          await waitPanel(page);
          const box = await page.evaluate(() => {
            const rect = document.querySelector("#tela-recovery .tr-panel").getBoundingClientRect();
            return {
              rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
              vw: innerWidth,
              vh: innerHeight,
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
          });
          await capture(page, file);
          eq(box.overflow, 0, "无横向滚动");
          ok(
            box.rect.left >= -1 &&
              box.rect.right <= box.vw + 1 &&
              box.rect.top >= -1 &&
              box.rect.bottom <= box.vh + 1,
            `面板在视口内 ${JSON.stringify(box.rect)}`,
          );
          return `${width}×${height} · 面板 ${Math.round(box.rect.right - box.rect.left)}×${Math.round(box.rect.bottom - box.rect.top)} · 无横向滚动`;
        } finally {
          await context.close();
        }
      });
    }
  } finally {
    await browser.close();
  }

  return { counts, screenshots, failures, browserVersion };
}
