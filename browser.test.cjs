const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  process.env.NODE_ENV = "test";
  process.env.DB_PATH = ":memory:";
  delete process.env.GNANI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const { app } = await import("./server.js");
  const browser = await chromium.launch({ channel: "chrome" });
  const server = app.listen(0, "127.0.0.1");
  try {
    await require("node:events").once(server, "listening");
    for (const width of [360, 390, 1360]) {
      const p = await browser.newPage({
        viewport: { width, height: 800 },
        isMobile: width < 500,
        hasTouch: width < 500,
        reducedMotion: "reduce",
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(16000);
      await p.goto("http://127.0.0.1:" + server.address().port);
      await p.waitForSelector(".empty");
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Horizontal overflow at " + width,
        );
      await fits();
      await p.click("#browse");
      await p.fill("#filter", "Mysore");
      await p.waitForSelector("#results details");
      await p.click("#close");
      async function send(text) {
        await p.fill("#chat input", text);
        await p.press("#chat input", "Enter");
        await p.waitForSelector("#chat:not([inert])");
      }
      await send("Something spicy under ₹300 in 30 minutes");
      await p.waitForSelector("#log .actions .primary");
      await fits();
      await send("make it two");
      await p.waitForSelector("text=exceed");
      assert.equal(await p.locator("#log .actions .primary").count(), 0);
      await p.click("text=Review order");
      await p.click("text=Yes, confirm");
      await p.waitForSelector("#tracking:not(:empty)");
      await fits();
      await p.click("#hub");
      for (const name of ["Memory", "Places", "History", "MCP"])
        await p.getByRole("button", { name, exact: true }).click();
      await p.click("text=New test session");
      await p.click("text=Call tool");
      await p.waitForSelector("#panel pre:not(:empty)");
      assert.match(await p.innerText("#panel pre"), /total|restaurants/);
      if (width === 390) {
        await p
          .getByRole("button", { name: "Evaluations", exact: true })
          .click();
        await p.click("text=Run evaluation");
        await p.waitForSelector("#panel details", { timeout: 65000 });
        const text = await p.innerText("#panel");
        assert.match(text, /Original score 36\/40/);
        assert.match(text, /Availability-aware 40\/40/);
        assert.equal(await p.locator("#panel details").count(), 40);
        await fits();
        console.log("Evaluation dashboard shows both scores and all 40 rows");
      }
      await p.click("#dismiss");
      assert.deepEqual(errors, []);
      console.log(
        width,
        "menu, chat, cap rejection, fresh consent, order, tracking and MCP passed",
      );
      await p.close();
    }
  } finally {
    server.close();
    await browser.close();
  }
})();
