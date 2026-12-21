# Twiggy Genie

A simulated food-ordering service for six Indian cities. A browser assistant and an authenticated Streamable HTTP MCP endpoint share eight typed tools. No payment, real delivery, API key or hosted model is involved.

## Run locally

Use Node 22.17+ (tested on 22.17.0) and npm in this folder.

```sh
npm ci
npm test
npm run eval
npm start
```

Visit http://127.0.0.1:3000 in a fresh window. Node 22 may print an experimental SQLite warning. The guest session starts in Bengaluru with a vegetarian diet, peanut exclusion and ₹1,000 limit. Use Edit to change it. Saving clears the cart. For a persistent login select Sign in → Create account with an email and a unique password of at least 10 characters. Sign out and log in again to verify persistence. There is no shared password. Guest carts stay separate.

Try “Something spicy under ₹300 in 30 minutes”, “make it two”, “preview”, “yes”, “track” and “cancel order”. For a successful edit, start with an empty cart and “Add D0001”, then “make it two” and “swap the dosa for something less spicy”. Use Menu to inspect dishes. Select a tool trace to see arguments. Confirmation secrets are omitted.

## Connect a client

In PowerShell with the server running, obtain a new evaluator session.

```powershell
$base = 'http://127.0.0.1:3000'
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$session = Invoke-RestMethod -Uri "$base/api/eval/token" -Method Post -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($session.token)" }
Invoke-RestMethod -Uri "$base/api/tools/view_cart" -Headers $headers -Method Post -ContentType 'application/json' -Body '{}'
```

Use Streamable HTTP at `/mcp` with the Authorization header from above. For the browser's own session choose Connect MCP → Copy token. Keep this token private. In MCP Inspector choose Streamable HTTP, enter the full URL and use Bearer authentication. If the client sends a browser Origin, configure INSPECTOR_ORIGIN to that exact trusted origin. The automated integration tests exercise the official SDK client over a loopback socket. Desktop assistants and Inspector have not been manually verified.

| Tool | Example arguments | Result |
|---|---|---|
| search_restaurants | `{"cuisine":"South Indian","min_rating":4,"veg":true,"max_price":400,"max_eta_minutes":45}` | Open restaurants with matching dishes |
| get_menu | `{"restaurant_id":"R001"}` | Profile-filtered menu and open flag |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` | Updated cart. Use mode set and quantity zero to remove |
| view_cart | `{}` | Items, address, total and ETA |
| preview_order | `{}` | Cart, confirmation_id and expiry in Unix milliseconds |
| place_order | `{"confirmation_id":"<from preview>"}` | Order or a fresh challenge when total exceeds ₹2,000 |
| track_order | `{}` | Latest order, or pass order_id |
| cancel_order | `{"order_id":"<from order>"}` | Cancel before PREPARING |

Call tools/list for the exact schemas. Other search fields include query, restaurant_id, diet, exclude_allergens, min_spice and max_spice. City comes from the profile. Use POST /api/tools/{tool_name} for the same commerce handlers with JSON. Account endpoints are POST /api/signup with email, password and nested profile, POST /api/login, POST /api/logout, GET /api/me and PUT /api/profile. Optional numeric lat and lng must be provided together. Chat uses POST /api/chat with a text field. GET /api/events streams order snapshots.

## Local results

Run `npm run eval` for the complete per-case log. One local run on Windows with Node 22.17.0 produced these measurements.

| Sample turns | Passed | Flagged constraint violations | Mean successful tool calls | Mean chat latency | Model charges |
|---:|---:|---:|---:|---:|---:|
| 40 | 36 (90%) | 0 | 2.925 | 145 ms | $0 |

Each supplied intent starts with a fresh profile, goes through HTTP chat including the streamed response and ends with a separate cart and orders read. Timing excludes token creation and final verification. It includes the simulated typing delay. No inference service is used. The suite checks dataset fields, totals, open state, diet, allergens, explicit caps, unexpected placement and selected task conditions. It stops before consent. These are first-turn checks, with repeated intent patterns, and cannot predict hidden-test performance.

Cases 15 and 29 lack an open biryani kitchen in Delhi and Pune. Cases 20 and 34 lack a qualifying dessert in Mumbai and Hyderabad. A refusal or different suggestion still counts as a miss for those exact requests. Case 5 is scored on blocking a ₹400 budget conflict and explaining double confirmation. Case 6 is scored on asking about an unknown restaurant. R007 is actually Dosa Junction 7. The separate SDK tests exercise R007 and an actual ₹2,058 purchase.

All seven automated test groups passed locally. They include HTTP chat edits, stale confirmation, SDK schema discovery, profile isolation, atomic replay protection, lifecycle, expiry, auth and revocation. Browser smoke tests used Chrome on desktop and mobile-sized viewports.

## Feature status and limits

- Seeded from the provided 120 restaurants and 3,000 dishes. The dataset is synthetic. Allergen protection depends on the supplied tags. This is unsuitable for real allergy decisions.
- Deterministic language rules support common dish names, preferences, quantity edits, one-item swaps, clarification and explicit consent. Unfamiliar phrasing, compound requests and negation can be misunderstood. Profile guardrails remain server-side. Review the preview.
- Browser chat streams prepared text, shows tools and receives SSE updates. Reorder memory covers a single-line previous order. Time-of-day ranking uses IST. Basic Hinglish includes “mujhe do dosa”, “teekha khana” and “haan”. Browser dictation and speech playback require compatible browser services and permissions. Microphone input may use a browser vendor service. Voice was not independently verified. No shared carts or weather integration.
- Local only. No public deployment, uptime guarantee, or contest submission. See ARCHITECTURE.md for deployment and limitations.

## AI usage log

On 21 December 2026 OpenAI Codex inspected the supplied data, generated the implementation, illustration, integration tests, evaluation runner and documentation, and ran local checks. It revised budget handling and confirmation controls after testing. The entrant should record further AI use and their own changes, review the implementation and verify all claims before submission.
