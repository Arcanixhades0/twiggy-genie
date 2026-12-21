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
const db = new DatabaseSync(process.env.DB_PATH || "twiggy.sqlite");
db.exec(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,hash TEXT,state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),expires INTEGER)",
);
export const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res
    .set("Cache-Control", "no-store")
    .set("X-Content-Type-Options", "nosniff")
    .set(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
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
    let id = randomUUID();
    if (login) {
      const row = db
        .prepare("select id,hash from users where email=?")
        .get(a.email);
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
      check(
        db
          .prepare("insert or ignore into users values(?,?,?,?)")
          .run(id, a.email ?? null, hash, JSON.stringify(state)).changes,
        "Account already exists",
      );
    }
    const token = randomUUID() + randomUUID();
    db.prepare("insert into sessions values(?,?,?)").run(
      digest(token),
      id,
      Date.now() + 86400000,
    );
    res.json({ token });
  },
);
function read(id) {
  return JSON.parse(
    db.prepare("select state from users where id=?").get(id).state,
  );
}
function transaction(id, fn) {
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
function invoke(id, name, args) {
  check(Object.hasOwn(registry, name), "Unknown tool");
  const t = registry[name],
    input = t.inputSchema.parse(args);
  return transaction(id, (u) => t.outputSchema.parse(t.run(u, input)));
}
app.use((req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  req.key = digest(token || "");
  req.uid = db
    .prepare("select uid from sessions where key=? and expires>?")
    .get(req.key, Date.now())?.uid;
  if (!req.uid) return res.set("WWW-Authenticate", "Bearer").sendStatus(401);
  next();
});
app.post("/api/logout", (req, res) => {
  db.prepare("delete from sessions where key=?").run(req.key);
  res.json({ ok: true });
});
app.post("/api/reset", (req, res) =>
  res.json(
    transaction(req.uid, (u) => {
      u.context = {};
      u.preview = null;
      return { ok: true };
    }),
  ),
);
app.get("/api/me", (req, res) => {
  let u = read(req.uid);
  res.json({
    profile: u.profile,
    cart: invoke(req.uid, "view_cart", {}),
    orders: u.orders.slice(0, 10).map((o) => status(o)),
  });
});
app.put("/api/profile", (req, res) =>
  res.json(
    transaction(req.uid, (u) => {
      u.cart = {};
      u.preview = null;
      u.context = null;
      return (u.profile = profile.parse(req.body));
    }),
  ),
);
app.post("/api/tools/:name", (req, res) => {
  if (req.params.name === "add_to_cart") {
    const u = read(req.uid),
      a = registry.add_to_cart.inputSchema.parse(req.body);
    const c = registry.add_to_cart.run(u, a);
    check(
      c.total <= (u.context?.filters?.max_price ?? Infinity),
      "Above your chat budget",
    );
  }
  res.json(invoke(req.uid, req.params.name, req.body));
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
      (args) => {
        try {
          const out = invoke(req.uid, name, args);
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
  function tick() {
    const orders = read(req.uid)
      .orders.slice(0, 10)
      .map((o) => status(o));
    const key = JSON.stringify(orders.map((o) => [o.order_id, o.status]));
    if (key !== prev) {
      send({ orders });
      prev = key;
    } else res.write(": ping\n\n");
  }
  tick();
  const timer = setInterval(tick, 2000);
  res.on("close", () => clearInterval(timer));
});
app.post("/api/chat", async (req, res) => {
  const text = z.string().trim().min(1).max(600).parse(req.body.text);
  const send = stream(res),
    id = req.uid,
    u = read(id);
  const context = u.context ?? {};
  function call(name, args = {}) {
    const result = invoke(id, name, args);
    send({
      tool: name,
      args: name === "place_order" ? {} : args,
      summary:
        result.restaurants?.length != null
          ? result.restaurants.length + " restaurants"
          : (result.status ??
            (result.total != null ? "₹" + result.total : "OK")),
    });
    return result;
  }
  let answer;
  try {
    answer = reply(text, u, context, call);
  } catch (e) {
    answer = "I couldn’t do that. " + message(e);
    send({ blocked: true });
  }
  transaction(id, (user) => {
    user.context = context;
  });
  for (const chunk of answer.match(/.{1,22}(?:\s|$)|.{1,22}/gs)) {
    send({ chunk });
    await new Promise((done) => setTimeout(done, 16));
  }
  res.end();
});
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  res.status(400).json({ error: message(e) });
});
if (process.env.NODE_ENV !== "test")
  app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
    () => console.log("Twiggy listening on port " + (process.env.PORT || 3000)),
  );
