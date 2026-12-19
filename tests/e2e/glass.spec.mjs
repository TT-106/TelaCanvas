import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { artifactPath } from "./artifacts.mjs";

function makeGridNodes(count) {
  const nodes = [];
  const cols = 10;
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    nodes.push({
      id: `n${i}`,
      k: i % 3 === 0 ? "text" : "video",
      x: 40 + col * 320,
      y: 60 + row * 240,
      links: i % 3 !== 0 && i > 0 ? [`n${i - 1}`] : [],
      p: i % 3 === 0 ? {} : { seconds: 5 },
      ...(i % 3 === 0 ? { text: `镜头 ${i} 测试提示词` } : {}),
    });
  }
  return nodes;
}

export async function runGlassSuite({ base, chromePath }) {
  let assertions = 0;
  let cases = 0;
  const check = (actual, expected, message) => {
    assert.deepEqual(actual, expected, message);
    assertions++;
  };

  // 1. Default off state: zero WebGL initialization and zero glass hosts
  {
    const browser = await chromium.launch({
      ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }),
      args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    });
    try {
      const errors = [];
      const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.__webglCalls = 0;
        const origGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          if (type === "webgl" || type === "webgl2") window.__webglCalls++;
          return origGetContext.call(this, type, ...rest);
        };
      });
      await page.route((url) => url.origin !== base, (route) => route.abort());
      await page.route(`${base}/tools/config`, (route) => route.fulfill({ json: { model: "test" } }));
      await page.goto(base);
      await page.waitForFunction(() => Boolean(window.telaCanvas));
      await page.waitForTimeout(250);
      check(await page.evaluate(() => window.telaCanvas.isLiquidGlassEnabled()), false, "默认关闭 Liquid Glass");
      check(
        await page.evaluate(() => document.documentElement.dataset.liquidGlass ?? null),
        null,
        "默认无 data-liquid-glass 属性",
      );
      check(await page.evaluate(() => window.__webglCalls), 0, "默认关闭态零 WebGL 上下文初始化");
      check(await page.locator("[data-glass-host]").count(), 0, "默认关闭态零玻璃宿主");
      check(await page.locator("[data-glass-ready]").count(), 0, "默认关闭态零玻璃就绪节点");
      await page.screenshot({ path: artifactPath("screenshots/glass-default-off.png") });
      check(errors, [], "默认关闭态无页面异常");
      cases++;
      console.log("PASS Liquid Glass 默认关闭态零 WebGL");
    } finally {
      await browser.close();
    }
  }

  // 2 & 3. Explicit opt-in (WebGL2 vs --disable-webgl fallback)
  for (const webglEnabled of [true, false]) {
    const browser = await chromium.launch({
      ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }),
      args: webglEnabled ? ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : ["--disable-webgl"],
    });
    try {
      const errors = [];
      const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route((url) => url.origin !== base, (route) => route.abort());
      await page.route(`${base}/tools/config`, (route) => route.fulfill({ json: { model: "test" } }));
      await page.goto(base);
      await page.waitForFunction(() => Boolean(window.telaCanvas));

      // Enable via Preferences UI and verify persistence across reload
      await page.locator('header [data-action="preferences"]').click();
      await page.locator("#prefGlass").selectOption("on");
      check(
        await page.evaluate(() => [
          localStorage.telaLiquidGlass,
          document.documentElement.dataset.liquidGlass,
          window.telaCanvas.isLiquidGlassEnabled(),
        ]),
        ["on", "on", true],
        "偏好设置开启 Liquid Glass 并写入持久化",
      );
      await page.locator("#preferences .glassClose").click();
      await page.reload();
      await page.waitForFunction(() => Boolean(window.telaCanvas));
      check(
        await page.evaluate(() => [
          document.documentElement.dataset.liquidGlass,
          window.telaCanvas.isLiquidGlassEnabled(),
        ]),
        ["on", true],
        "刷新后保持 Liquid Glass 开启态",
      );

      const material = async (selector) => {
        const host = page.locator(selector);
        await host.waitFor();
        if (webglEnabled) {
          await page.locator(`${selector}[data-glass-ready]`).waitFor();
          check(
            await host.evaluate((el) => {
              const c = el.querySelector(":scope > canvas");
              if (!c || c.width < 2 || c.height < 2) return false;
              return c.getContext("2d").getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] > 0;
            }),
            true,
            `${selector} 中心有可见玻璃像素`,
          );
        } else {
          check(
            await host.evaluate((el) => el.hasAttribute("data-glass-ready")),
            false,
            `${selector} 无 WebGL2 时保留 CSS 外观`,
          );
        }
      };

      for (const selector of [
        ".headerOptics",
        ".canvasTools > nav > .shellOptics",
        ".canvasTools > nav > button.dark > .buttonOptics",
        ".canvasTools > footer > .shellOptics",
      ]) {
        await material(selector);
      }
      check(await page.locator("#cards [data-glass-host]").count(), 0, "节点不创建折射层");
      await page.screenshot({
        path: artifactPath(`screenshots/glass-${webglEnabled ? "on-light" : "on-fallback"}.png`),
      });

      await page.locator("header [data-action=preferences]").click();
      await material("#settingsTab0 .tabOptics");
      await material("#appearance .glassField:has(#scheme) > .fieldOptics");
      await page.locator("#scheme").selectOption("dark");
      await page.locator("#settingsTab1").click();
      await material("#settingsTab1 .tabOptics");
      await material("#cloudArea .glassField > .fieldOptics");
      await page.locator("#secret").fill("mock-input");
      check(await page.locator("#secret").inputValue(), "mock-input", "玻璃输入框接受键盘输入");
      await page.locator("#preferences .glassClose").click();
      await page.locator("#preferences").waitFor({ state: "hidden" });
      await page.locator("nav > button.dark").click();
      await page.locator("#nodePicker").waitFor();
      if (webglEnabled) {
        await page.screenshot({ path: artifactPath("screenshots/glass-on-dark-picker.png") });
      }
      const before = await page.locator("#cards article").count();
      await page.locator('#nodePicker [data-arg="text"]').click();
      check(await page.locator("#cards article").count(), before + 1, "从菜单添加节点");

      // Hot-disable cleans up all glass hosts and canvases
      await page.locator("header [data-action=preferences]").click();
      await page.locator("#prefGlass").selectOption("off");
      await page.locator("#preferences button[data-action=close-dialog]").click();
      check(
        await page.evaluate(() => [
          localStorage.telaLiquidGlass,
          document.documentElement.dataset.liquidGlass ?? null,
          document.querySelectorAll("[data-glass-host]").length,
          document.querySelectorAll("[data-glass-ready]").length,
        ]),
        ["off", null, 0, 0],
        "热关闭后清理全部玻璃宿主与画布",
      );
      check(errors, [], "玻璃控件无页面异常");
      cases++;
      console.log(`PASS Liquid Glass ${webglEnabled ? "显式开启 WebGL2 绘制与热关" : "无 WebGL2 CSS 回退"}`);
    } finally {
      await browser.close();
    }
  }

  // 4. 10-node and 200-node pan/zoom must not redraw WebGL glass per frame
  {
    const browser = await chromium.launch({
      ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }),
      args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    });
    try {
      for (const nodeCount of [10, 200]) {
        const errors = [];
        const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
        await context.addInitScript(
          ({ nodes }) => {
            localStorage.telaLiquidGlass = "on";
            localStorage.telaBoards = JSON.stringify({
              index: 0,
              boards: [{ title: `perf-${nodes.length}`, x: 20, y: 20, z: 0.7, nodes }],
            });
          },
          { nodes: makeGridNodes(nodeCount) },
        );
        const page = await context.newPage();
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route((url) => url.origin !== base, (route) => route.abort());
        await page.route(`${base}/tools/config`, (route) => route.fulfill({ json: { model: "test" } }));
        await page.goto(base);
        await page.waitForFunction(() => Boolean(window.telaCanvas));
        for (const selector of [
          ".headerOptics[data-glass-ready]",
          ".canvasTools > nav > .shellOptics[data-glass-ready]",
          ".canvasTools > footer > .shellOptics[data-glass-ready]",
        ]) {
          await page.locator(selector).waitFor();
        }
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await page.evaluate(() => {
          window.__glassDrawCalls = 0;
          window.__glassFrozenDraws = 0;
          const proto = WebGL2RenderingContext.prototype;
          if (!proto.__telaOrigDrawArrays) {
            proto.__telaOrigDrawArrays = proto.drawArrays;
            proto.drawArrays = function (...args) {
              window.__glassDrawCalls++;
              // Sample the freeze flag at draw time: only frames painted while
              // navigating/gesturing count as a per-frame redraw regression.
              if (
                document.getElementById("view")?.classList.contains("navigating") ||
                document.body.classList.contains("canvasGesture")
              ) {
                window.__glassFrozenDraws++;
              }
              return proto.__telaOrigDrawArrays.apply(this, args);
            };
          }
        });

        // Pan gesture on empty bottom-left canvas space
        await page.mouse.move(140, 620);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) {
          await page.mouse.move(140 + i * 8, 620 - i * 4);
        }
        await page.mouse.up();
        // Wheel zoom gesture
        await page.mouse.move(140, 620);
        for (let i = 0; i < 6; i++) {
          await page.mouse.wheel(0, -100);
        }
        const frozenDraws = await page.evaluate(() => window.__glassFrozenDraws);
        check(frozenDraws, 0, `${nodeCount} 节点手势期间不逐帧重绘 WebGL 玻璃`);

        // Wait for zoom timer (160ms) + staggered restore
        await page.waitForFunction(
          () => !document.getElementById("view")?.classList.contains("navigating"),
        );
        for (const selector of [
          ".headerOptics[data-glass-ready]",
          ".canvasTools > nav > .shellOptics[data-glass-ready]",
          ".canvasTools > footer > .shellOptics[data-glass-ready]",
        ]) {
          await page.locator(selector).waitFor();
        }
        check(errors, [], `${nodeCount} 节点平移缩放无异常`);
        cases++;
        await context.close();
        console.log(`PASS Liquid Glass ${nodeCount} 节点手势冻结零重绘并恢复`);
      }
    } finally {
      await browser.close();
    }
  }

  return { cases, assertions };
}
