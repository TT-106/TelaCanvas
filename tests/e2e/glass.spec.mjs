import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { artifactPath } from "./artifacts.mjs";

export async function runGlassSuite({ base, chromePath }) {
  let assertions = 0;
  const check = (actual, expected, message) => {
    assert.deepEqual(actual, expected, message);
    assertions++;
  };
  for (const enabled of [true, false]) {
    const browser = await chromium.launch({
      ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }),
      args: enabled ? ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : ["--disable-webgl"],
    });
    try {
      const errors = [];
      const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route(
        (url) => url.origin !== base,
        (route) => route.abort(),
      );
      await page.route(base + "/tools/config", (route) => route.fulfill({ json: { model: "test" } }));
      await page.goto(base);
      await page.waitForFunction(() => Boolean(window.telaCanvas));
      const material = async (selector) => {
        const host = page.locator(selector);
        await host.waitFor();
        if (enabled) {
          await page.locator(selector + "[data-glass-ready]").waitFor();
          check(
            await host.evaluate((el) => {
              const c = el.querySelector(":scope > canvas");
              return c.getContext("2d").getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] > 0;
            }),
            true,
            selector + " 中心有可见玻璃像素",
          );
        } else {
          check(
            await host.evaluate((el) => el.hasAttribute("data-glass-ready")),
            false,
            selector + " 保留 CSS 外观",
          );
        }
      };
      for (const selector of [".headerOptics", "nav", "nav > button.dark", "footer"])
        await material(selector);
      check(await page.locator("#cards [data-glass-host]").count(), 0, "节点不创建折射层");
      const capture = (name) => page.screenshot({ path: artifactPath("screenshots/glass-" + name + ".png") });
      await capture(enabled ? "light" : "fallback");
      await page.locator("header [data-action=preferences]").click();
      await material("#settingsTab0 .tabOptics");
      await material("#appearance .glassField:has(#scheme)");
      await page.locator("#scheme").selectOption("dark");
      await page.locator("#settingsTab1").click();
      await material("#settingsTab1 .tabOptics");
      await material("#cloudArea .glassField");
      await page.locator("#secret").fill("mock-input");
      check(await page.locator("#secret").inputValue(), "mock-input", "玻璃输入框接受键盘输入");
      await page.locator("#preferences .glassClose").click();
      await page.locator("#preferences").waitFor({ state: "hidden" });
      await page.locator("nav > button.dark").click();
      await page.locator("#nodePicker").waitFor();
      if (enabled) await capture("dark-picker");
      const before = await page.locator("#cards article").count();
      await page.locator('#nodePicker [data-arg="text"]').click();
      check(await page.locator("#cards article").count(), before + 1, "从菜单添加节点");
      check(errors, [], "玻璃控件无页面异常");
      console.log("PASS Liquid Glass " + (enabled ? "WebGL2 绘制" : "无 WebGL 回退"));
    } finally {
      await browser.close();
    }
  }
  return { cases: 2, assertions };
}
