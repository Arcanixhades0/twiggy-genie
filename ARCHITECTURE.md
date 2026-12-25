# System design

```mermaid
flowchart TD
  Browser -->|POST chat| Planner[Genie intent and dialogue rules]
  Browser -->|profile and cart| API[Express commerce routes]
  Client[MCP client] -->|POST /mcp| SDK[Stateless MCP SDK server]
  SDK --> Registry[Typed tool registry]
  Planner --> Registry
  API --> Registry
  Registry --> Policy[Catalogue filters and cart validation]
  Policy --> Dataset[In-memory JSON catalogue]
  Registry --> DB[(Local SQLite or private Vercel Blob)]
  DB --> SSE[Order status projection]
  SSE -->|GET /api/events| Browser
```

## Request boundaries

A bearer session resolves to a user ID before any protected route. The tool schema has no user ID. The MCP transport creates a fresh server per request. Its registered callbacks and Genie both invoke the same local handler with schema parsing before and after execution. Genie avoids a loopback HTTP hop. The browser sees tool names, arguments and short summaries. The restaurant projection discards descriptions during module initialization. UI text uses textContent for dynamic values.

## Data and invariants

- users(id, unique nullable email, hash, state) stores a JSON aggregate containing profile, cart quantities keyed by dish ID, latest preview, dialogue context and newest-first order snapshots. The password hash uses scrypt with a random per-user UUID salt. Guests have no email or password.
- sessions(key, uid, expires) stores SHA-256 digests of random opaque tokens. Sessions last 24 hours. Logout deletes the current digest. The browser retains the bearer in session storage. Protect against XSS and never log credentials.
- Catalogue IDs and prices are server-owned. Diet permissions form nested sets. Jain requires veg and jain_friendly. Eggetarian excludes nonveg. Allergen overlap vetoes a dish. The stored budget is a hard cap. Chat price, ETA, diet and allergen limits are checked in the shared transaction for chat, web API and MCP edits, previews and placements. Removal is permitted to resolve conflicts. Search-only arguments provided directly to MCP do not change the saved profile. External clients must carry those filters across turns.
- Distance uses the haversine formula in km. Travel takes ceil(distance × 2.5) minutes. A dish adds prep_minutes. The basket uses the slowest item because one kitchen prepares items concurrently. An address label alone uses city-centre coordinates. No geocoding. is_open is authoritative.
- Each synchronous tool runs inside BEGIN IMMEDIATE with rollback on failure. Preview is a random ID on one user aggregate, valid for five minutes. Cart edits, profile edits or another preview invalidate it. Placement validates again and atomically consumes the ID. Above ₹2,000 the first placement rotates the ID without placing. A second request with the new ID is required. A remote client must actually ask the human. A bearer alone cannot prove human intent.
- The simulator projects status from wall time since creation in 30-second steps. It survives restarts without timers per order. Cancellation is durable. The simulator runs faster than displayed delivery estimates. An SSE connection checks recent orders every two seconds.

## Production on Vercel

The SQL tables and transactions above describe local development. On Vercel, cloud.js keeps a private JSON object per user. Session keys and account lookup keys use SHA-256 digests. Sessions expire after 24 hours. Guest data and session objects have a two-day storage lifetime. Registered profiles persist. Order streams poll every eight seconds in production.

Reads bypass the CDN. Each write checks the version of the whole user record with an ETag so two callers cannot consume one preview. A retry checks the original state again before writing. A conflict requires another review. Each record is independent, so signup can leave an orphaned profile if account creation fails. The daily usage counters share one conditional write per reservation. This design suits a demo with modest traffic. A relational database would simplify transactions across records.

## Alternative Docker deployment

Use one long-running Node instance behind HTTPS with a persistent writable volume. The Dockerfile sets HOST to 0.0.0.0 and DB_PATH to /data/twiggy.sqlite. Mount /data with write access for the node user. For local development npm start binds to loopback. Environment overrides are shown in .env.example. Supply them via the shell or node --env-file=.env server.js. Docker deployment has not been tested.

```sh
docker build -t twiggy .
docker run --rm -p 127.0.0.1:3000:3000 -v twiggy-data:/data twiggy
```

Use a proxy that forwards Host, supports POST /mcp and disables buffering for event streams. Validate client IP rate limits behind the chosen proxy, add guest retention cleanup and cap event connections before broad public traffic. Run smoke tests after restart, including an existing login and cart. Verify public availability through 31 January. Stateless functions with ephemeral disks would lose carts. For multiple replicas move state to Postgres with row locks, normalize order lines, enforce foreign keys and replace per-stream polling with notifications. The current design serializes writes and rewrites order history on each tool. It prioritizes local reproducibility.
## Personal features and agent execution

The provider layer prepares an optional structured Gemini interpretation outside the database transaction. A conversation turn compares its initial preview, dialogue context, cart and profile against current values before applying edits. All chat tools in a turn share one synchronous transaction. A failed later edit rolls back earlier edits. Tool events describe attempted calls, so refresh the cart after a blocked turn. Up to 15 prior edits and 150 activity entries are stored with each user. Checkout and profile changes clear undo history.

planner.js handles ranked alternatives, comparisons, substitutions, same-kitchen pairs and edits. personal.js computes taste and spending from delivered snapshots. providers.js fetches weather only at city granularity and proxies Gnani speech. Browser microphone capture uses silence detection and a 14.5 second phrase limit. The client sends a mono PCM WAV and can interrupt speech playback. The server stores no recordings. The evaluation dashboard runs a fixed child process using an in-memory database with the two API keys removed. The playground uses an isolated test token and direct MCP JSON-RPC requests.

SQLite usage(day, uid, calls) tracks requests per UTC day. A conditional atomic upsert reserves capacity against both the user and global counters before provider I/O. These quotas limit request counts. Provider billing limits still matter because request prices vary. Guest authentication alone cannot prevent credit abuse. Real background reminders would require server scheduling or push notifications. The current timer runs in the browser and can miss notifications when the tab sleeps.

## Interface

The browser loads a locally bundled entry point. React owns the welcome screen, preference list, tracking timeline and enhanced chat cards. The existing browser controller owns form input, the stream reader, dialogs and the cart. Plain text renders as each chunk arrives. After refresh, a valid preview can render a receipt derived from the actual server cart. Comparison buttons send ordinary numbered chat turns. The server owns all ordering decisions. Static graphics, fonts and code ship locally. The design-time shadcn registry is independent of the /mcp commerce service.

### Voice animation

The browser samples audio about every 32 ms independently of WebGL rendering and measures amplitude in `public/speech.js` and smooths the level with a fast attack and slower release. The local adaptation of `ui/CrystalizedBall.jsx` reads that level through a React ref on each animation frame and updates shader uniforms for size, glow and movement. This avoids React renders at audio frame rates. Preserve these edits when refreshing the registry component. The animation itself requires no network calls.

## Consent and session lifetime

A new chat instruction invalidates an earlier preview unless it is a recognized affirmative. Alternative suggestions and proposed swaps have their own acceptance step before checkout. A multi-item quantity change stores the requested edit and asks for the dish. The next reply must identify one item, and all limits are checked again. Event streams recheck their session on each two-second tick so logout and expiry close an existing connection.

## Evaluation boundary

The lab launches evaluate.js with a separate in-memory database and no provider keys. The original first-turn outcome remains independent of the additional availability assessment. availability.js reads the raw JSON files and computes distances separately using the spherical law of cosines. It cannot modify the agent or catalogue. Where an alternative exists, the runner submits an isolated consent turn through HTTP and checks the resulting cart and order history. UI rows show both outcomes. The sample vocabulary and strict response wording are deliberate limits of this local test.
