import test, { after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { status, registry, restaurants } from "./commerce.js";
import { once } from "node:events";
process.env.NODE_ENV = "test";
process.env.DB_PATH = ":memory:";
const { app } = await import("./server.js");
const s = app.listen(0, "127.0.0.1");
await once(s, "listening");
const url = "http://127.0.0.1:" + s.address().port;
const profile = {
  city: "Bengaluru",
  diet: "veg",
  allergens: ["peanut"],
  budget: 5000,
};
const post = (path, body, token) =>
  fetch(url + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
async function connect(p) {
  const { token } = await (await post("/api/eval/token", p)).json();
  const client = new Client({ name: "twiggy-test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  const call = async (name, args = {}, error = false) => {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(!!result.isError, error, result.content[0].text.slice(0, 120));
    return result.structuredContent;
  };
  return { call, client, token };
}
const a = await connect(profile),
  b = await connect({ ...profile, budget: 500 });
after(async () => {
  await a.client.close();
  await b.client.close();
  s.close();
});
const add = "add_to_cart",
  place = "place_order",
  item = { dish_id: "D0001" };
test("Genie edits, spoken cap, swap, reset, affirmative gate and memory", async () => {
  const { token } = await (await post("/api/eval/token", profile)).json();
  const chat = async (text) =>
    (await (await post("/api/chat", { text }, token)).text())
      .trim()
      .split("\n\n")
      .map((s) => JSON.parse(s.slice(6)).chunk)
      .join("");
  assert.match(
    await chat("something spicy under 300 in 30 minutes"),
    /confirm/,
  );
  assert.match(await chat("make it two"), /exceed/);
  assert.match(await chat("yes"), /review/);
  await chat("clear cart");
  assert.match(await chat("add D0001"), /Mysore/);
  assert.match(await chat("make it two"), /₹686/);
  assert.match(await chat("swap the dosa for something less spicy"), /confirm/);
  const cart = await (await post("/api/tools/view_cart", {}, token)).json();
  assert.ok(cart.items[0].spice_level < 4 && cart.items[0].quantity === 2);
  await post("/api/reset", {}, token);
  assert.match(await chat("yes"), /review/);
  await chat("preview");
  assert.match(await chat("yes"), /Placed/);
  assert.match(await chat("my usual"), /confirm/);
});
test("auth, schemas and data projection", async () => {
  assert.equal((await post("/mcp", {})).status, 401);
  const { tools } = await a.client.listTools();
  assert.equal(tools.length, 8);
  assert.ok(tools.every((t) => t.inputSchema && t.outputSchema));
  const menu = await a.call("get_menu", { restaurant_id: "R007" });
  assert.ok(!("description" in menu));
  const result = await a.call("search_restaurants", {
    min_rating: 4,
    cuisine: "South Indian",
    max_price: 350,
    max_eta_minutes: 40,
  });
  assert.ok(
    result.restaurants.length &&
      result.restaurants.every(
        (r) =>
          r.rating >= 4 &&
          r.dishes.every(
            (d) =>
              d.price <= 350 && d.eta_minutes <= 40 && d.veg_type === "veg",
          ),
      ),
  );
});
test("diet, allergy, closed restaurant, budget and rollback", async () => {
  for (const dish_id of ["D0002", "D0010"])
    await a.call(add, { dish_id }, true);
  const closed = restaurants.find((r) => r.city === "Bengaluru" && !r.is_open);
  const menu = await a.call("get_menu", { restaurant_id: closed.id });
  await a.call(add, { dish_id: menu.dishes[0].id }, true);
  await b.call(add, { ...item, quantity: 2 }, true);
  assert.equal((await b.call("view_cart")).total, 0);
});
test("owner binding, stale preview, replay, cancellation and race", async () => {
  await a.call(add, item);
  await a.call(place, {}, true);
  await a.call(place, { confirmation_id: "fake" }, true);
  const old = await a.call("preview_order");
  const stale = { confirmation_id: old.confirmation_id };
  await b.call(place, stale, true);
  await a.call(add, item);
  await a.call(place, stale, true);
  const { confirmation_id } = await a.call("preview_order");
  const results = await Promise.all(
    [1, 2].map(() =>
      a.client.callTool({ name: place, arguments: { confirmation_id } }),
    ),
  );
  assert.equal(results.filter((x) => x.isError).length, 1);
  const { order_id } = results.find((x) => !x.isError).structuredContent.order;
  await b.call("track_order", { order_id }, true);
  await b.call("cancel_order", { order_id }, true);
  assert.equal(
    (await a.call("cancel_order", { order_id })).status,
    "CANCELLED",
  );
});
test("large order requires a rotated second confirmation", async () => {
  await a.call(add, { ...item, quantity: 6 });
  const { confirmation_id } = await a.call("preview_order");
  const next = await a.call(place, { confirmation_id });
  assert.ok(
    next.needs_confirmation && next.confirmation_id !== confirmation_id,
  );
  await a.call(place, { confirmation_id }, true);
  assert.equal(
    (await a.call(place, { confirmation_id: next.confirmation_id })).order
      .total,
    2058,
  );
});
test("expiry and lifecycle", () => {
  assert.throws(
    () =>
      registry.place_order.run(
        { preview: { confirmation_id: "a", expires_at: 1 } },
        { confirmation_id: "a" },
      ),
    /expired/,
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => status({ created_at: 0 }, 30000 * i).status),
    ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"],
  );
});
test("account and session revocation", async () => {
  const auth = { email: "test@example.org", password: "testing1234", profile };
  assert.ok((await post("/api/signup", auth)).ok);
  assert.equal(
    (await post("/api/login", { ...auth, password: "wrong-secret" })).status,
    400,
  );
  const { token } = await (await post("/api/login", auth)).json();
  assert.ok((await post("/api/logout", {}, token)).ok);
  assert.equal((await post("/api/tools/view_cart", {}, token)).status, 401);
});

async function guestSession(budget = 1000) {
  const { token } = await (
    await post("/api/eval/token", { ...profile, budget })
  ).json();
  return {
    chat: async (text) =>
      (await (await post("/api/chat", { text }, token)).text())
        .trim()
        .split("\n\n")
        .map((s) => JSON.parse(s.slice(6)).chunk)
        .join(""),
    me: async () =>
      (
        await fetch(url + "/api/me", {
          headers: { Authorization: "Bearer " + token },
        })
      ).json(),
    token,
  };
}
test("combined cart edits roll back, undo and redo require fresh review", async () => {
  const { chat, me } = await guestSession(1000);
  await chat("add D0001");
  await chat("add D0005");
  assert.equal((await me()).cart.total, 629);
  assert.match(await chat("double everything"), /budget/);
  assert.equal((await me()).cart.total, 629);
  assert.match(await chat("yes"), /review/);
  await chat("remove the cheapest item");
  assert.equal((await me()).cart.total, 343);
  await chat("undo");
  assert.equal((await me()).cart.total, 629);
  await chat("redo");
  assert.equal((await me()).cart.total, 343);
  assert.match(await chat("budget rescue"), /Save/);
  await chat("yes");
  assert.ok((await me()).cart.total < 343);
});
test("combos require a separate add and checkout; comparisons respect caps", async () => {
  const { chat, me } = await guestSession();
  assert.match(await chat("Build a complete dinner under ₹500"), /Add both/);
  assert.equal((await me()).cart.total, 0);
  assert.match(await chat("yes"), /confirm/);
  const state = await me();
  assert.equal(state.cart.items.length, 2);
  assert.ok(state.cart.total <= 500 && state.orders.length === 0);
  await chat("clear cart");
  assert.match(await chat("compare three options under 300"), /Fastest/);
  assert.match(await chat("go with the second one"), /confirm/);
  assert.ok((await me()).cart.total <= 300);
});
test("personal memory, reports and reminders are isolated", async () => {
  const { chat, me } = await guestSession();
  assert.match(await chat("I dislike paneer"), /Remember/);
  await chat("yes");
  assert.deepEqual((await me()).settings.avoid, ["paneer"]);
  assert.match(
    await chat("remind me to order lunch every weekday at 1 pm"),
    /13:00/,
  );
  assert.match(await chat("check D0010"), /allergen/);
  assert.match(await chat("which dishes contain dairy at R001?"), /list dairy/);
  const other = await guestSession();
  assert.deepEqual((await other.me()).settings, {});
});
test("delivered spend and taste memory reset independently", async () => {
  const { history } = await import("./personal.js");
  const user = {
    orders: [
      {
        created_at: Date.now() - 180000,
        total: 343,
        items: [
          { name: "Dosa", quantity: 1, spice_level: 4, restaurant_id: "R001" },
        ],
        restaurant: "Test",
      },
    ],
  };
  assert.equal(history(user).spicy, 100);
  user.settings = { reset: Date.now() };
  assert.equal(history(user).portions, 0);
  assert.equal(
    history(user).spend,
    new Date(Date.now() - 180000 + 19800000).getUTCMonth() ===
      new Date(Date.now() + 19800000).getUTCMonth()
      ? 343
      : 0,
  );
});

test("isolated custom scenarios, deadline, and strict spending challenge", async () => {
  const { chat, me, token } = await guestSession();
  const result = await (
    await post("/api/scenario", { profile, text: "Add D0001" }, token)
  ).json();
  assert.equal(result.cart.D0001, 1);
  assert.equal((await me()).cart.total, 0);
  assert.match(await chat("meal before 12:00 am"), /later time/);
  await chat("200 rupee challenge");
  await chat("second");
  assert.ok((await me()).cart.total > 0 && (await me()).cart.total <= 200);
});
test("voice and model provider fallbacks without real credentials", async () => {
  const { voice, prepare } = await import("./providers.js");
  const previous = globalThis.fetch,
    old = { ...process.env };
  process.env.GNANI_API_KEY = "mock";
  process.env.GEMINI_API_KEY = "mock";
  try {
    globalThis.fetch = async (url, init) => {
      if (url.includes("generativelanguage"))
        return new Response("", { status: 503 });
      assert.equal(init.headers["X-API-Key-ID"], "mock");
      if (url.includes("inference"))
        return new Response("RIFF", {
          headers: { "content-type": "audio/wav" },
        });
      assert.equal(init.body.get("language_code"), "en-IN");
      return Response.json({ transcript: "masala dosa" });
    };
    const audio = await voice("tts", "en", "masala dosa");
    assert.equal(await voice("stt", "en", audio), "masala dosa");
    assert.match(
      (await prepare("recommend a meal", {}, true)).engine,
      /offline/,
    );
  } finally {
    globalThis.fetch = previous;
    for (const k of ["GNANI_API_KEY", "GEMINI_API_KEY"])
      if (old[k]) process.env[k] = old[k];
      else delete process.env[k];
  }
});
