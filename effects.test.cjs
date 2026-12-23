const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  process.env.NODE_ENV = "test";
  process.env.DB_PATH = ":memory:";
  process.env.GNANI_API_KEY = "mock";
  delete process.env.GEMINI_API_KEY;
  const { app } = await import("./server.js");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const server = app.listen(0, "127.0.0.1");
  try {
    await require("node:events").once(server, "listening");
    const p = await browser.newPage({
      reducedMotion: "no-preference",
      viewport: { width: 1360, height: 860 },
      deviceScaleFactor: 0.65,
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text().slice(0, 200));
    });
    let captured;
    await p.route("**/api/stt?*", (r) => {
      captured = r.request().postDataBuffer();
      return r.fulfill({ json: { text: "add D0001" } });
    });
    await p.route("**/api/tts", (r) =>
      r.fulfill({ body: captured, contentType: "audio/wav" }),
    );
    await p.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype;
      const locate = proto.getUniformLocation,
        write = proto.uniform1f,
        labels = new WeakMap();
      window.readings = {};
      proto.getUniformLocation = function (prg, key) {
        const h = locate.call(this, prg, key);
        if (h) labels.set(h, key);
        return h;
      };
      proto.uniform1f = function (loc, n) {
        if (this.canvas.closest(".crystalized-ball"))
          window.readings[labels.get(loc)] = n;
        return write.call(this, loc, n);
      };
      navigator.mediaDevices.getUserMedia = async () => {
        const ac = (window.simulated = new AudioContext());
        const osc = ac.createOscillator(),
          gain = (window.gain = ac.createGain()),
          dest = ac.createMediaStreamDestination();
        gain.gain.value = 0;
        osc.frequency.value = 240;
        osc.connect(gain).connect(dest);
        osc.start();
        await ac.resume();
        window.mockTrack = dest.stream.getAudioTracks()[0];
        return dest.stream;
      };
    });
    await p.goto("http://127.0.0.1:" + server.address().port);
    await p.waitForSelector(".empty");
    await p.waitForSelector(".heatwave-container canvas", { timeout: 6500 });
    assert.equal(
      await p.locator(".brand").evaluate((el) => el.textContent.trim()),
      "TwiggyGenie",
    );
    assert.equal(
      await p.locator(".brand img, .brand canvas, .brand svg").count(),
      0,
    );
    await p.click("#mic");
    await p.waitForSelector(".crystalized-ball canvas", { timeout: 8000 });
    const read = async (value) => {
      await p.evaluate((v) => (window.gain.gain.value = v), value);
      // Wait for both the audio envelope and a matching rendered frame.
      await p.waitForFunction(
        (v) => {
          const n = +document
            .querySelector("#voiceStage")
            .style.getPropertyValue("--level");
          const glow = window.readings.uGlow;
          if (v === 0) return n === 0 && glow > 0 && glow < 1;
          return v < 0.1
            ? n > 0.45 && n < 0.7 && glow > 1.3 && glow < 1.6
            : n > 0.85 && glow > 1.65;
        },
        value,
        { timeout: 12000 },
      );
      return p.evaluate(() => ({
        energy: parseFloat(
          document
            .querySelector("#voiceStage")
            .style.getPropertyValue("--level"),
        ),
        radius: readings.uRadius,
        glow: readings.uGlow,
      }));
    };
    const low = await read(0),
      mid = await read(0.06),
      high = await read(0.34);
    console.log({ low, mid, high, errors });
    for (const k of ["energy", "radius", "glow"])
      assert.ok(high[k] > mid[k] && mid[k] > low[k], k);
    await p.evaluate(() => (window.gain.gain.value = 0));
    await p.waitForSelector("#log .actions .primary", { timeout: 25000 });
    assert.equal(captured.toString("ascii", 0, 4), "RIFF");
    assert.equal(captured.readUInt32LE(24), 16000);
    assert.match(await p.innerText("aside"), /Mysore Masala Dosa/);
    await p.click("#endVoice");
    await p.waitForSelector("#voiceStage", { state: "hidden" });
    assert.equal(await p.evaluate(() => mockTrack.readyState), "ended");
    await p.evaluate(() => simulated.close());
    await p.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("Denied", "NotAllowedError");
      };
    });
    await p.click("#mic");
    await p.waitForSelector("text=Microphone unavailable");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#voiceStage", { state: "hidden" });
    assert.deepEqual(errors, []);
    console.log("Audio level, shader modulation and microphone stop passed");
  } finally {
    server.close();
    await browser.close();
  }
})();
