import express from "express";
import { rateLimit } from "express-rate-limit";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { registry, profile, check, status } from "./commerce.js";
import { reply } from "./genie.js";
import { log, history, resetCartState } from "./personal.js";
import { prepare, translate, voice, gnani, weather } from "./providers.js";
import { allowed } from "./commerce.js";
import * as cloud from "./cloud.js";
const hosted = process.env.VERCEL === "1" && process.env.NODE_ENV !== "test";
const db = hosted
  ? null
  : new DatabaseSync(process.env.DB_PATH || "twiggy.sqlite");
db?.exec(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,hash TEXT,state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),expires INTEGER)",
);
// Reserve once per outgoing paid request, even if the upstream call times out.
db?.exec(
  "CREATE TABLE IF NOT EXISTS usage(day TEXT, uid TEXT, calls INTEGER, PRIMARY KEY(day,uid))",
);
function paidCall(uid) {
  return () => {
    const userLimit = Number(process.env.PAID_DAILY_USER_LIMIT ?? 60);
    const globalLimit = Number(process.env.PAID_DAILY_TOTAL_LIMIT ?? 300);
    const day = new Date().toISOString().slice(0, 10);
    if (hosted) return cloud.reserve(day, uid, userLimit, globalLimit);
    const result = db
      .prepare(
        `INSERT INTO usage(day,uid,calls)
 SELECT ?,?,1 WHERE
 COALESCE((SELECT SUM(calls) FROM usage WHERE day=?),0) < ?
 AND COALESCE((SELECT calls FROM usage WHERE day=? AND uid=?),0) < ?
 ON CONFLICT(day,uid) DO UPDATE SET calls=calls+1`,
      )
      .run(day, uid, day, globalLimit, day, uid, userLimit);
    check(result.changes === 1, "Daily AI request limit reached");
  };
}
export const app = express();
export default app;
if (hosted) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
  res
    .set("Cache-Control", "no-store")
    .set("X-Content-Type-Options", "nosniff")
    .set(
      "Content-Security-Policy",
      "default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'",
    );
  if (
    req.headers.origin &&
    ![
      "https://" + req.headers.host,
      "http://" + req.headers.host,
      process.env.INSPECTOR_ORIGIN,
    ].includes(req.headers.origin)
  )
    return res.sendStatus(403);
  next();
});
app.use(express.static("public"), express.json({ limit: "16kb" }));
if (hosted) app.get("/", (_, res) => res.redirect("/index.html"));
const digest = (t) => createHash("sha256").update(t).digest("hex");
const password = async (p, id) => await promisify(scrypt)(p, id, 64);
const account = z.object({
  email: z.email().max(180).toLowerCase(),
  password: z.string().min(10).max(128),
});
app.post(
  ["/api/eval/token", "/api/signup", "/api/login"],
  rateLimit({ windowMs: 60000, limit: 100 }),
  async (req, res) => {
    const guest = req.path.endsWith("token"),
      login = req.path.endsWith("login");
    const a = guest ? {} : account.parse(req.body);
    let id = (guest ? "guest-" : "") + randomUUID();
    if (login) {
      const row = hosted
        ? await cloud.findAccount(digest(a.email))
        : db.prepare("select id,hash from users where email=?").get(a.email);
      const hash = await password(a.password, row?.id ?? id);
      check(
        row && timingSafeEqual(hash, Buffer.from(row.hash, "hex")),
        "Invalid credentials",
      );
      id = row.id;
    } else {
      const state = {
        profile: profile.parse(guest ? req.body : req.body.profile),
        cart: {},
        orders: [],
      };
      const hash = guest
        ? null
        : (await password(a.password, id)).toString("hex");
      if (hosted)
        await cloud.create(id, guest ? null : digest(a.email), hash, state);
      else
        check(
          db
            .prepare("insert or ignore into users values(?,?,?,?)")
            .run(id, a.email ?? null, hash, JSON.stringify(state)).changes,
          "Account already exists",
        );
    }
    const token = randomUUID() + randomUUID();
    if (hosted) await cloud.issue(digest(token), id, Date.now() + 86400000);
    else
      db.prepare("insert into sessions values(?,?,?)").run(
        digest(token),
        id,
        Date.now() + 86400000,
      );
    res.json({ token });
  },
);
function read(id) {
  if (hosted) return cloud.read(id);
  return JSON.parse(
    db.prepare("select state from users where id=?").get(id).state,
  );
}
function transaction(id, fn) {
  if (hosted) return cloud.transaction(id, fn);
  db.exec("BEGIN IMMEDIATE");
  try {
    const u = read(id),
      result = fn(u);
    db.prepare("update users set state=? where id=?").run(
      JSON.stringify(u),
      id,
    );
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
// Validate inside the same transaction on every write path, including MCP.
function enforceChatLimits(u, name, args, result) {
  if (name === "add_to_cart" && args.mode === "set" && args.quantity === 0)
    return;
  if (!["add_to_cart", "preview_order", "place_order"].includes(name)) return;
  const c =
    result.order ??
    (name === "place_order" ? registry.view_cart.run(u, {}) : result);
  const f = u.context?.filters ?? {};
  check(c.total <= (f.max_price ?? Infinity), "Above your chat budget");
  check(
    c.eta_minutes <= (f.max_eta_minutes ?? Infinity),
    "Outside your delivery time limit",
  );
  check(
    c.items.every(
      (d) =>
        !d.allergens.some((a) => f.exclude_allergens?.includes(a)) &&
        (!f.veg || allowed(d, "veg")) &&
        allowed(d, f.diet ?? "nonveg"),
    ),
    "Conflict with your chat restrictions",
  );
}
function invoke(id, name, args) {
  check(Object.hasOwn(registry, name), "Unknown tool");
  const t = registry[name],
    input = t.inputSchema.parse(args);
  return transaction(id, (u) => {
    const before = { ...u.cart };
    const result = t.outputSchema.parse(t.run(u, input));
    enforceChatLimits(u, name, input, result);
    if (name === "add_to_cart") {
      snapshot(u, before, u.context?.filters);
      u.context = { filters: u.context?.filters };
    }
    if (result.order) resetCartState(u);
    if (!["view_cart", "search_restaurants", "get_menu", "track_order"].includes(name))
      log(u, name, result.order ?? result);
    return result;
  });
}
app.use(async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  req.key = digest(token || "");
  req.uid = hosted
    ? token && (await cloud.session(req.key))
    : db
        .prepare("select uid from sessions where key=? and expires>?")
        .get(req.key, Date.now())?.uid;
  if (!req.uid) return res.set("WWW-Authenticate", "Bearer").sendStatus(401);
  next();
});
app.post("/api/logout", async (req, res) => {
  if (hosted) await cloud.revoke(req.key);
  else db.prepare("delete from sessions where key=?").run(req.key);
  res.json({ ok: true });
});
app.post("/api/reset", async (req, res) =>
  res.json(
    await transaction(req.uid, (u) => {
      u.context = {};
      u.preview = null;
      return { ok: true };
    }),
  ),
);
app.get("/api/me", async (req, res) => {
  let u = await read(req.uid);
  res.json({
    profile: u.profile,
    settings: u.settings ?? {},
    insights: history(u),
    audit: u.audit ?? [],
    gnani: gnani(),
    gemini: !!process.env.GEMINI_API_KEY,
    expires:
      u.context?.id && u.context.id === u.preview?.confirmation_id
        ? u.preview.expires_at
        : null,
    cart: registry.view_cart.run(u, {}),
    orders: u.orders.slice(0, 10).map((o) => status(o)),
  });
});
app.put("/api/profile", async (req, res) =>
  res.json(
    await transaction(req.uid, (u) => {
      u.cart = {};
      u.preview = null;
      u.context = null;
      resetCartState(u);
      return (u.profile = profile.parse(req.body));
    }),
  ),
);
app.post("/api/tools/:name", async (req, res) => {
  res.json(await invoke(req.uid, req.params.name, req.body));
});
const message = (e) =>
  e instanceof z.ZodError
    ? "Invalid input: " + e.issues[0].path.join(".")
    : e.code
      ? "Service error"
      : e.message;
app.post("/mcp", async (req, res) => {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });
  for (const [
    name,
    { description, inputSchema, outputSchema },
  ] of Object.entries(registry)) {
    server.registerTool(
      name,
      { description, inputSchema, outputSchema },
      async (args) => {
        try {
          const out = await invoke(req.uid, name, args);
          return {
            structuredContent: out,
            content: [{ type: "text", text: JSON.stringify(out) }],
          };
        } catch (e) {
          return {
            isError: true,
            content: [{ type: "text", text: message(e) }],
          };
        }
      },
    );
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (_, res) => res.sendStatus(405));
const stream = (res) => {
  res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  return (data) => res.write("data: " + JSON.stringify(data) + "\n\n");
};
app.get("/api/events", (req, res) => {
  const send = stream(res);
  let prev = "";
  const sessionActive = db?.prepare(
    "SELECT 1 FROM sessions WHERE key=? AND uid=? AND expires>?",
  );
  async function tick() {
    const active = hosted
      ? (await cloud.session(req.key)) === req.uid
      : sessionActive.get(req.key, req.uid, Date.now());
    if (!active || res.destroyed) return res.end();
    const orders = (await read(req.uid)).orders
      .slice(0, 10)
      .map((o) => status(o));
    const key = JSON.stringify(orders.map((o) => [o.order_id, o.status]));
    if (key !== prev) {
      send({ orders });
      prev = key;
    } else res.write(": ping\n\n");
  }
  let timer;
  async function poll() {
    try {
      await tick();
    } catch {
      return res.end();
    }
    if (!res.destroyed && !res.writableEnded)
      timer = setTimeout(poll, hosted ? 8000 : 2000);
  }
  res.on("close", () => clearTimeout(timer));
  poll();
});

function snapshot(u, cart, filters) {
  u.undo = [...(u.undo ?? []).slice(-14), { cart, filters }];
  u.redo = [];
}
const settings = z.strictObject({
  avoid: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  monthly: z.int().min(0).max(1000000).optional(),
  reminder: z
    .union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)])
    .optional(),
  weekdays: z.boolean().optional(),
  places: z
    .array(z.object({ label: z.enum(["Home", "Office"]), profile }))
    .max(2)
    .optional(),
  forget: z.boolean().optional(),
});
app.post("/api/settings", async (req, res) =>
  res.json(
    await transaction(req.uid, (u) => {
      const { forget, ...changes } = settings.parse(req.body);
      u.settings = { ...u.settings, ...changes };
      if (forget) {
        u.settings.reset = Date.now();
        u.settings.avoid = [];
      }
      return u.settings;
    }),
  ),
);
app.get("/api/weather", async (req, res) =>
  res.json(await weather((await read(req.uid)).profile.city)),
);
const voiceLimit = rateLimit({ limit: 30, windowMs: 60000 });
app.post(
  "/api/stt",
  voiceLimit,
  express.raw({ type: "audio/wav", limit: "2mb" }),
  async (req, res) => {
    check(Buffer.isBuffer(req.body), "Expected audio");
    res.json({
      text: await voice("stt", req.query.lang, req.body, paidCall(req.uid)),
    });
  },
);
app.post("/api/tts", voiceLimit, async (req, res) =>
  res
    .type("audio/wav")
    .send(
      await voice(
        "tts",
        req.body.lang,
        z.string().min(1).max(1500).parse(req.body.text),
        paidCall(req.uid),
      ),
    ),
);
import { execFile } from "node:child_process";
let evaluating = false;
app.post("/api/scenario", (req, res) => {
  const start = performance.now(),
    tools = [];
  const { profile: p, text } = z
    .object({ profile, text: z.string().trim().min(1).max(600) })
    .parse(req.body);
  const u = { profile: p, orders: [], cart: {} };
  const call = (name, args = {}) => {
    const t = registry[name];
    tools.push(name);
    return t.outputSchema.parse(t.run(u, t.inputSchema.parse(args)));
  };
  const answer = reply(text, u, {}, call);
  res.json({
    answer,
    tools,
    cart: u.cart,
    ms: Math.round(performance.now() - start),
    modelCostUSD: 0,
  });
});
app.post(
  "/api/lab",
  rateLimit({ limit: 6, windowMs: 60000 }),
  async (req, res) => {
    check(!evaluating, "A run is active. Try again shortly.");
    evaluating = true;
    try {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ["evaluate.js", "--json"],
        {
          timeout: 60000,
          windowsHide: true,
          env: { NODE_ENV: "test", PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
        },
      );
      res.json(JSON.parse(stdout));
    } catch (error) {
      console.warn("Evaluation failed", error.code, error.stderr?.match(/(?:Error|Exception): [^\n]+/)?.[0]?.slice(0,160));
      throw new Error("Evaluation unavailable. Please try again.");
    } finally {
      evaluating = false;
    }
  },
);
app.post("/api/chat", async (req, res) => {
  const text = z.string().trim().min(1).max(600).parse(req.body.text);
  const id = req.uid,
    send = stream(res);
  const initial = await read(id);
  const ai = await prepare(text, initial.profile, false, paidCall(id));
  if (["hi", "te", "ta", "mr", "kn", "en"].includes(req.body.language))
    ai.lang = req.body.language;
  send({ engine: ai.engine, lang: ai.lang });
  let answer;
  try {
    answer = await transaction(id, (u) => {
      const context = u.context ?? {};
      check(
        initial.preview?.confirmation_id === u.preview?.confirmation_id &&
          JSON.stringify(initial.context) === JSON.stringify(u.context) &&
          JSON.stringify(initial.cart) === JSON.stringify(u.cart) &&
          JSON.stringify(initial.profile) === JSON.stringify(u.profile),
        "Your cart or profile changed. Please review it.",
      );
      u.context = context;
      const before = { ...u.cart },
        filters = structuredClone(context.filters);
      let placed = false;
      function call(name, args = {}) {
        const tool = registry[name];
        const result = tool.outputSchema.parse(
          tool.run(u, tool.inputSchema.parse(args)),
        );
        enforceChatLimits(u, name, args, result);
        if (result.order) placed = true;
        log(u, name, result.order ?? result);
        send({
          tool: name,
          args: name === "place_order" ? {} : args,
          summary: result.restaurants
            ? result.restaurants.length + " restaurants"
            : (result.status ??
              (result.total != null ? "₹" + result.total : "OK")),
        });
        return result;
      }
      const result = reply(text, u, context, call, ai);
      if (placed) resetCartState(u);
      else if (
        !u.restored &&
        JSON.stringify(before) !== JSON.stringify(u.cart)
      ) {
        snapshot(u, before, filters);
        delete context.options;
      }
      delete u.restored;
      return result;
    });
  } catch (e) {
    answer = "I couldn’t do that. " + message(e);
    await transaction(id, (u) => {
      if (u.context?.id === initial.context?.id && u.context) {
        u.preview = null;
        delete u.context.id;
        delete u.context.pending;
        delete u.context.alternative;
      }
      log(u, "Blocked request · cart unchanged");
    });
    send({ blocked: true });
  }
  if (ai.weather)
    answer =
      ai.weather.city +
      " · " +
      ai.weather.temperature +
      "°C · " +
      (ai.weather.rain ? "raining" : "dry") +
      " (Open-Meteo)\n" +
      answer;
  else if (ai.weather === null) answer = "Live weather unavailable. " + answer;
  for (const chunk of answer.match(/.{1,22}(?:\s|$)|.{1,22}/gs)) {
    send({ chunk });
    await new Promise((done) => setTimeout(done, 16));
  }
  const translated = await translate(
    answer.replaceAll(initial.profile.address, "your address"),
    ai.lang,
    paidCall(id),
  );
  if (translated) send({ translated });
  res.end();
});
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  res.status(400).json({ error: message(e) });
});
if (!hosted && process.env.NODE_ENV !== "test")
  app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
    () => console.log("Twiggy listening on port " + (process.env.PORT || 3000)),
  );
