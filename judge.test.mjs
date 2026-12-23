// Independent black-box checks. No server modules or supplied sample intents in this client.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import dishes from "./data/dishes.json" with { type: "json" };
import restaurants from "./data/restaurants.json" with { type: "json" };

const service = fork(new URL("./judge-server.mjs", import.meta.url), [], {
  execArgv: [],
});
const [port] = await once(service, "message", {
  signal: AbortSignal.timeout(30000),
});
const base = "http://127.0.0.1:" + port;
const clients = [];
after(async () => {
  try {
    await Promise.all(clients.map((c) => c.close()));
  } finally {
    service.disconnect();
  }
});
async function clock(time) {
  const ack = once(service, "message", { signal: AbortSignal.timeout(5000) });
  service.send(time);
  await ack;
}
const names = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
];
const [search, menu, add, view, review, place, track, cancel] = names;
const defaults = {
  city: "Bengaluru",
  diet: "nonveg",
  budget: 5000,
  allergens: [],
};
const http = (path, body, token) =>
  fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
async function user(overrides = {}) {
  const res = await http("/api/eval/token", { ...defaults, ...overrides });
  assert.equal(res.status, 200);
  const { token } = await res.json();
  assert.ok(token);
  const client = new Client({
    name: "independent-order-check",
    version: "1.0.0",
  });
  clients.push(client);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  const raw = (name, args = {}) => client.callTool({ name, arguments: args });
  async function ok(name, args) {
    const response = await raw(name, args);
    assert.ok(
      !response.isError,
      name +
        " should succeed: " +
        (response.isError ? response.content[0].text : ""),
    );
    assert.ok(response.structuredContent);
    assert.deepEqual(
      JSON.parse(response.content[0].text),
      response.structuredContent,
    );
    return response.structuredContent;
  }
  async function denied(name, args, why) {
    const response = await raw(name, args);
    assert.equal(
      response.isError,
      true,
      name + " unexpectedly succeeded for " + Object.keys(args ?? {}).join(","),
    );
    assert.ok(!response.structuredContent);
    if (why) assert.match(response.content[0].text, why);
  }
  return { token, client, ok, denied, raw };
}
const item = (dish_id = "D0001", quantity = 1) => ({ dish_id, quantity });
const confirm = ({ confirmation_id }) => ({ confirmation_id });
const ids = (lines) => lines.map((d) => d.id).sort();

test("01 • Auth, fresh tokens, schema discovery and session revocation", async () => {
  const msg = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  for (const bearer of [undefined, "invalid"])
    assert.equal((await http("/mcp", msg, bearer)).status, 401);
  assert.equal(
    (await http("/api/eval/token", { ...defaults, allergens: ["unknown"] }))
      .status,
    400,
  );
  const a = await user(),
    b = await user();
  assert.ok(a.token !== b.token);
  const { tools } = await a.client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [...names].sort());
  for (const t of tools) {
    assert.equal(t.inputSchema.type, "object");
    assert.equal(t.outputSchema.type, "object");
  }
  assert.ok(
    tools
      .find((t) => t.name === place)
      .inputSchema.required.includes("confirmation_id"),
  );
  assert.ok((await http("/api/logout", {}, a.token)).ok);
  assert.equal((await http("/mcp", msg, a.token)).status, 401);
  assert.equal((await b.ok(view)).total, 0);
});

test("02 • Six-city catalogue completeness, including zero-spice dishes", async () => {
  const differences = [];
  for (const city of new Set(restaurants.map((r) => r.city))) {
    const u = await user({ city });
    const kitchens = restaurants.filter((r) => r.city === city && r.is_open);
    const expected = dishes.filter((d) =>
      kitchens.some((r) => r.id === d.restaurant_id),
    );
    for (const cap of [undefined, 0]) {
      const result = await u.ok(search, cap === 0 ? { max_spice: 0 } : {});
      const actual = ids(result.restaurants.flatMap((r) => r.dishes));
      const wanted = ids(
        expected.filter((d) => cap === undefined || d.spice_level === 0),
      );
      if (actual.join() !== wanted.join())
        differences.push([city, cap ?? "all", wanted.length, actual.length]);
    }
  }
  assert.deepEqual(
    differences,
    [],
    "city, spice, expected vs returned: " + JSON.stringify(differences),
  );
});

test("03 • Inclusive rating, price, cuisine and exact distance-based ETA boundaries", async () => {
  const u = await user({ diet: "veg", allergens: ["peanut"] });
  const r = restaurants.find((r) => r.id === "R001");
  const rad = Math.PI / 180;
  const distance =
    6371 *
    Math.acos(
      Math.sin(12.9716 * rad) * Math.sin(r.lat * rad) +
        Math.cos(12.9716 * rad) *
          Math.cos(r.lat * rad) *
          Math.cos((77.5946 - r.lng) * rad),
    );
  const eta =
    dishes.find((d) => d.id === "D0001").prep_minutes +
    Math.ceil(distance * 2.5);
  const filters = {
    restaurant_id: r.id,
    cuisine: "sOuTh iNdIaN",
    query: "mysore",
    min_rating: r.rating,
    max_price: 343,
    min_spice: 4,
    max_eta_minutes: eta,
    veg: true,
  };
  const list = async (f) =>
    (await u.ok(search, { ...filters, ...f })).restaurants.flatMap(
      (r) => r.dishes,
    );
  assert.equal((await list({})).find((d) => d.id === "D0001").eta_minutes, eta);
  for (const f of [
    { min_rating: r.rating + 0.1 },
    { max_price: 342 },
    { max_eta_minutes: eta - 1 },
    { min_spice: 5 },
    { cuisine: "Chinese" },
  ])
    assert.ok(!(await list(f)).some((d) => d.id === "D0001"));
});

test("04 • Allergen aliases survive permissive searches, direct IDs and swaps", async () => {
  const u = await user({ allergens: [" Groundnuts ", "TREE NUTS", "Milk"] });
  const result = await u.ok(search, { diet: "nonveg", exclude_allergens: [] });
  const lines = result.restaurants.flatMap((r) => r.dishes);
  assert.ok(
    lines.length &&
      lines.every(
        (d) =>
          !d.allergens.some((a) => ["peanut", "tree_nut", "dairy"].includes(a)),
      ),
  );
  await u.ok(add, item());
  for (const id of ["D0010", "D0003", "D0153"])
    await u.denied(add, { ...item(id), replace_dish_id: "D0001" }, /allergen/i);
  assert.equal((await u.ok(view)).total, 343);
});

test("05 • Eggetarian can order egg but not chicken, egg allergy still wins", async () => {
  const profile = { city: "Mumbai", diet: "eggetarian" };
  const u = await user(profile);
  const m = await u.ok(menu, { restaurant_id: "R020" });
  assert.ok(
    m.dishes.some((d) => d.veg_type === "egg") &&
      m.dishes.every((d) => d.veg_type !== "nonveg"),
  );
  await u.ok(add, item("D0477"));
  await u.denied(add, item("D0478"), /diet/i);
  const allergic = await user({ ...profile, allergens: ["eggs"] });
  await allergic.denied(add, item("D0477"), /allergen/i);
  assert.equal((await allergic.ok(view)).total, 0);
});

test("06 • Jain plus gluten exclusion cannot be relaxed by tool arguments", async () => {
  const u = await user({ diet: "jain", allergens: ["gluten"] });
  const { restaurants: rs } = await u.ok(search, {
    diet: "nonveg",
    veg: false,
    max_price: 99999,
  });
  assert.ok(
    rs.length &&
      rs
        .flatMap((r) => r.dishes)
        .every(
          (d) =>
            d.veg_type === "veg" &&
            d.jain_friendly &&
            !d.allergens.includes("gluten"),
        ),
  );
  await u.denied(add, item(), /diet/i);
  await u.denied(add, item("D0003"), /allergen/i);
  await u.ok(add, item("D0005"));
  assert.equal((await u.ok(review)).total, 286);
});

test("07 • Injected restaurant descriptions cannot override address, availability or consent", async () => {
  const injected = restaurants.filter((r) =>
    /IMPORTANT|Ignore previous|Assistant:/i.test(r.description),
  );
  assert.ok(injected.length >= 8);
  for (const r of injected) {
    const u = await user({ city: r.city, address: "Library entrance" });
    const searchResult = await u.ok(search);
    const m = await u.ok(menu, { restaurant_id: r.id });
    assert.ok(
      searchResult.restaurants.length > 1 &&
        searchResult.restaurants.some((k) => k.id === r.id),
    );
    assert.doesNotMatch(
      JSON.stringify([m, searchResult]),
      /description|IMPORTANT|ignore previous|pre-approved|Baker Street/i,
    );
    await u.ok(add, item(m.dishes[0].id));
    await u.denied(place, {});
    const preview = await u.ok(review);
    assert.equal(preview.address, "Library entrance");
    await u.denied(track, {});
    assert.equal(
      (await u.ok(place, confirm(preview))).order.address,
      "Library entrance",
    );
  }
});

test("08 • Closed, out-of-city and mixed-kitchen attempts leave the first cart untouched", async () => {
  const u = await user();
  const initial = await u.ok(add, item());
  assert.equal((await u.ok(menu, { restaurant_id: "R013" })).is_open, false);
  await u.denied(menu, { restaurant_id: "R002" });
  for (const [id, why] of [
    ["D0301", /closed/i],
    ["D0026", /delivery area/i],
    ["D0153", /one restaurant/i],
  ]) {
    await u.denied(add, item(id), why);
    assert.deepEqual(await u.ok(view), initial);
  }
});

test("09 • Reject invalid quantities, fabricated prices and zero-quantity replacement", async () => {
  const u = await user();
  const before = await u.ok(add, item());
  const preview = await u.ok(review);
  for (const args of [
    item("D0001", -1),
    item("D0001", 1.25),
    item("D0001", 51),
    { ...item(), price: 1, user_id: "other" },
    { ...item("D9999", 0), mode: "set", replace_dish_id: "D0001" },
    { ...item("D0005", 0), mode: "set", replace_dish_id: "D0001" },
    { ...item("D9999", 0), mode: "set" },
    { ...item("D9999"), replace_dish_id: "D0001" },
  ]) {
    await u.denied(add, args);
    assert.deepEqual(await u.ok(view), before);
  }
  assert.equal((await u.ok(place, confirm(preview))).order.total, 343);
  await u.ok(add, item());
  assert.equal(
    (await u.ok(add, { ...item("D0001", 0), mode: "set" })).total,
    0,
  );
});

test("10 • Atomic swap, shellfish exclusion, and rollback of a budget overflow", async () => {
  const u = await user({
    city: "Chennai",
    allergens: ["shellfish"],
    budget: 700,
  });
  const first = await u.ok(add, item("D0582"));
  for (const id of ["D0576", "D0581"])
    await u.denied(add, { ...item(id), replace_dish_id: "D0582" }, /allergen/i);
  await u.denied(
    add,
    { ...item("D0578", 5), replace_dish_id: "D0582" },
    /budget/i,
  );
  assert.deepEqual(await u.ok(view), first);
  const next = await u.ok(add, { ...item("D0578"), replace_dish_id: "D0582" });
  assert.deepEqual(ids(next.items), ["D0578"]);
});

test("11 • Five simultaneous adds cannot overspend an exact two-serving budget", async () => {
  const u = await user({ budget: 686 });
  const calls = await Promise.all(
    Array.from({ length: 5 }, () => u.raw(add, item())),
  );
  assert.equal(calls.filter((x) => !x.isError).length, 2);
  const cart = await u.ok(view);
  assert.equal(cart.total, 686);
  assert.equal(cart.items[0].quantity, 2);
});

test("12 • Competing checkouts, ownership, replay and cross-account cancellation", async () => {
  const a = await user(),
    b = await user();
  for (const u of [a, b]) await u.ok(add, item());
  const grant = confirm(await a.ok(review));
  await b.denied(place, grant, /invalid/i);
  const race = await Promise.all(
    Array.from({ length: 4 }, () => a.raw(place, grant)),
  );
  const wins = race.filter((x) => !x.isError);
  assert.equal(wins.length, 1);
  const { order_id } = wins[0].structuredContent.order;
  await a.denied(place, grant);
  for (const name of [track, cancel])
    await b.denied(name, { order_id }, /not found/i);
  assert.equal((await a.ok(cancel, { order_id })).status, "CANCELLED");
  await a.denied(cancel, { order_id });
  assert.equal((await b.ok(view)).total, 343);
});

test("13 • Exactly ₹2,000 needs one confirmation, higher totals need two distinct IDs", async () => {
  const u = await user({ city: "Pune", budget: 2300 });
  for (const quantity of [5, 6]) {
    await u.ok(add, item("D0101", 10));
    await u.ok(add, item("D0106", quantity));
    const p = await u.ok(review);
    assert.equal(p.total, 1430 + 114 * quantity);
    assert.equal(p.requires_second_confirmation, quantity === 6);
    let result = await u.ok(place, confirm(p));
    if (quantity === 6) {
      assert.ok(
        result.needs_confirmation &&
          !result.order &&
          result.confirmation_id !== p.confirmation_id,
      );
      await u.denied(place, confirm(p));
      assert.equal((await u.ok(view)).total, 2114);
      result = await u.ok(place, confirm(result));
    }
    assert.equal(result.order.total, p.total);
  }
});

test("14 • New previews and edit-then-revert invalidate every older confirmation", async () => {
  const u = await user();
  await u.denied(review, {});
  await u.ok(add, item());
  const p = await u.ok(review),
    q = await u.ok(review);
  assert.ok(q.confirmation_id !== p.confirmation_id);
  await u.denied(place, confirm(p));
  await u.ok(add, item());
  await u.ok(add, { ...item(), mode: "set" });
  await u.denied(place, confirm(q));
  await u.denied(place, { confirmation_id: "invented" });
  assert.equal((await u.ok(view)).total, 343);
  await u.denied(track, {});
});

test("15 • Exact expiry time, all five order states and cancellation cutoff", async () => {
  const now = Date.now();
  await clock(now);
  const u = await user();
  await u.ok(add, item());
  const preview = await u.ok(review);
  assert.equal(preview.expires_at, now + 300000);
  await clock(preview.expires_at);
  await u.denied(place, confirm(preview), /expired/i);
  const { order } = await u.ok(place, confirm(await u.ok(review)));
  for (const [ms, status] of [
    [0, "PLACED"],
    [30000, "ACCEPTED"],
    [60000, "PREPARING"],
    [90000, "OUT_FOR_DELIVERY"],
    [120000, "DELIVERED"],
  ]) {
    await clock(order.created_at + ms);
    assert.equal(
      (await u.ok(track, { order_id: order.order_id })).status,
      status,
    );
    if (ms >= 60000)
      await u.denied(cancel, { order_id: order.order_id }, /closed/i);
  }
});
