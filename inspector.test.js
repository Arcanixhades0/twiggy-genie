import { execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
process.env.DB_PATH = ":memory:";
delete process.env.GEMINI_API_KEY;
delete process.env.GNANI_API_KEY;
const { app } = await import("./server.js");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const base = "http://127.0.0.1:" + server.address().port;
  const { token } = await (
    await fetch(base + "/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city: "Bengaluru",
        budget: 500,
        diet: "veg",
        allergens: ["peanut"],
      }),
    })
  ).json();
  async function inspector(name, args = {}) {
    const flags = name
      ? [
          "--method",
          "tools/call",
          "--tool-name",
          name,
          ...Object.entries(args).flatMap(([k, v]) => [
            "--tool-arg",
            k + "=" + v,
          ]),
        ]
      : ["--method", "tools/list"];
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        process.argv[2] ||
          "node_modules/@modelcontextprotocol/inspector/clients/launcher/build/index.js",
        "--cli",
        base + "/mcp",
        "--transport",
        "http",
        "--header",
        "Authorization: Bearer " + token,
        ...flags,
      ],
      { timeout: 60000, maxBuffer: 3000000 },
    ).catch((e) => {
      throw Error(
        "Inspector CLI failed: " +
          e.stderr?.replaceAll(token, "[redacted]").slice(-350),
      );
    });
    const result = JSON.parse(stdout);
    assert.ok(!result.isError, name);
    console.log("OK", name || "tools/list");
    return result.structuredContent ?? result;
  }
  assert.equal((await inspector()).tools.length, 8);
  await inspector("search_restaurants", { max_price: 350 });
  await inspector("get_menu", { restaurant_id: "R001" });
  await inspector("add_to_cart", { dish_id: "D0001" });
  assert.equal((await inspector("view_cart")).total, 343);
  const { confirmation_id } = await inspector("preview_order");
  const { order } = await inspector("place_order", { confirmation_id });
  assert.equal((await inspector("track_order")).order_id, order.order_id);
  assert.equal((await inspector("cancel_order")).status, "CANCELLED");
} finally {
  server.close();
}
