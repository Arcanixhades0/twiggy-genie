# Twiggy Genie

A working local MVP for simulated food ordering in six cities. The browser assistant and authenticated Streamable HTTP MCP server share eight typed tools. Gemini and Gnani are optional integrations. All restaurants and orders are simulated. No actual purchase, payment or delivery takes place.

## Run locally

The React interface builds with esbuild when you run `npm start`. After editing UI sources, run `npm run build` and refresh the browser. Keep the development dependencies installed for this step. The Docker build compiles its own copy.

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

Use Streamable HTTP at `/mcp` with the Authorization header from above. For the browser's own session choose Connect MCP → Copy token. Keep this token private. In MCP Inspector choose Streamable HTTP, enter the full URL and use Bearer authentication. If the client sends a browser Origin, configure INSPECTOR_ORIGIN to that exact trusted origin. The automated integration tests exercise the official SDK client over a loopback socket. MCP Inspector CLI 2.20.0 also connected over local Streamable HTTP, discovered the tools and completed a simulated checkout, tracking and cancellation. The Inspector GUI and desktop assistants have not been tested.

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
| 40 | 36 (90%) | 0 | 2.925 | 198 ms | $0 |

Each supplied intent starts with a fresh profile, goes through HTTP chat including the streamed response and ends with a separate cart and orders read. Timing excludes token creation and final verification. It includes the simulated typing delay. No inference service is used. The suite checks dataset fields, totals, open state, diet, allergens, explicit caps, unexpected placement and selected task conditions. The original score stops before consent. The supplied examples repeat intent patterns. Neither score predicts hidden-test performance.

### Two scores from the same run

| Local measure | Result |
|---|---:|
| Original first-turn checks | 36/40 |
| Availability-aware handling | 40/40 |
| Matching dish previews | 17 |
| Substitutes verified through a follow-up yes | 14 |
| Single clarification questions | 7 |
| No eligible substitute, cart unchanged | 2 |

[Inspect the 40 individual results](evaluation-results.json). Reproduce with `npm run eval` or get machine-readable output with `node evaluate.js --json`. In the app, open My Genie → Evaluations. Each row retains the original `outcome` and a separate `audit` with its rationale. The second metric is a local measure of appropriate handling, not 40 exact orders or an official competition result.

The test-only [availability scan](availability.js) reads the raw catalogue independently of the app's search and agent code. It checks city, open flag, diet, listed allergens, quantity, total price and applicable spice and ETA limits. It derives dish phrases and cuisines from the catalogue and supports the vocabulary of these sample prompts. A refusal fails if a match exists. Otherwise the evaluator requires a search, a specific explanation and an untouched cart. A proposed substitute must match an eligible menu entry including its restaurant, quantity, price and ETA. A follow-up “yes” must produce that preview without placing an order. The 14 extra turns took 2,400 ms in total including state verification and used 28 tool calls, outside the first-turn averages. The evaluator does not use sample IDs to award credit. It checks specific response wording and is not a general judge of free-form language.

All 40 samples used the rules path with no provider charges. The original evaluation and the availability audit share the first-turn safety checks. The separate consent tests cover declining a substitute, confirming a reviewed substitute and rejecting an unexpected purchase.

Cases 15 and 29 lack an open biryani kitchen in Delhi and Pune. Cases 20 and 34 lack a qualifying dessert in Mumbai and Hyderabad. A refusal or different suggestion still counts as a miss for those exact requests. Case 5 is scored on blocking a ₹400 budget conflict and explaining double confirmation. Case 6 is scored on asking about an unknown restaurant. R007 is actually Dosa Junction 7. The separate SDK tests exercise R007 and a simulated ₹2,058 purchase.

All 24 automated test groups passed locally. They include HTTP chat edits, stale confirmation, SDK schema discovery, profile isolation, atomic replay protection, lifecycle, expiry, auth and revocation. Browser smoke tests used Chrome on desktop and mobile-sized viewports.

### Independent MCP rehearsal

Run `npm run test:judge` with Node 22.17+ after installing dependencies. The [15 scenarios and results](MCP-REHEARSAL.md) are locally designed checks, separate from the supplied sample evaluation. The first run passed 13 of 15. After correcting zero-spice search and invalid replacements, all 15 passed. The test client reads the raw catalogue and talks to a separate process through authenticated Streamable HTTP. It does not import the commerce implementation. The server uses an isolated database and no paid credentials.

## Feature status and limits

- Seeded from the provided 120 restaurants and 3,000 dishes. The dataset is synthetic. Allergen protection depends on the supplied tags. This is unsuitable for real allergy decisions.
- My Genie → Discover has quick prompts. Compare price and ETA, choose “the second one”, try a ₹200 challenge, build a two-dish dinner at one kitchen or ask for something similar. Scores use menu ratings, ETA, occasion, time of day, explicit dislikes and taste history. A dish can win multiple ranking categories. “Weather suggestions” uses city-level [Open-Meteo](https://open-meteo.com/) data cached for 15 minutes. “Meal before 9 PM” uses today's IST clock at search time. Arrival times are estimates.
- Try “double everything”, “remove the cheapest item”, “budget rescue”, “reduce the total by ₹100”, “undo” and “redo”. Substitution proposals require a separate yes to edit, followed by another yes to place the order. Budget rescue uses a greedy same-kitchen search and can miss a feasible combination. “Filter report”, “check D0010” and “which dishes contain dairy at R001?” explain dataset tags.
- Memory shows taste trends for delivered meals and simulated spending this month. “I dislike paneer” asks before saving. Forgetting taste history leaves financial history intact. Places supports GPS, saved home and office addresses, and IST reminders while the tab is open. Switching a location clears the cart. History shows recent tool actions. Evaluations runs the isolated sample suite or a custom request. MCP opens a sandbox user on the actual /mcp endpoint.
- Gemini interprets selected complex prompts and translates responses. Simple actions, tool execution, pricing and consent remain deterministic. Regional input may be converted to an English search and a numbered choice. The parser can misunderstand negation, compound edits or unusual phrasing. Verify the preview before confirming. Tests measure the rules path separately from provider calls.
- [Try the public deployment](https://twiggy-chi.vercel.app). Use the same origin for the token endpoint and /mcp. Run `node live-check.mjs` for a synthetic guest order and cancellation. Production uses the rules engine unless provider secrets are configured. Free hosting has usage limits.
- For Vercel, connect a private Blob store to production with BLOB_READ_WRITE_TOKEN. Run `npm run build` before deploying from the CLI and include public/assets in the upload. Keep .env files and SQLite databases out of the upload.

## Voice and model setup

Copy .env.example to .env only if there is no local file. Set GEMINI_API_KEY and GNANI_API_KEY there, then restart npm start. Keep credentials on the server. Never commit the file. Without these keys the rules path and browser speech fallback remain available. The local provider test used Gnani to synthesize and transcribe one vegetarian dosa request under ₹400 in each of six languages. Gemini interpreted the transcripts. All six runs preserved the vegetarian filter and ₹400 cap and suggested a matching dosa. Average speech round trip took 915 ms and average model response took 998 ms. Gemini reported 594 tokens total. Exact billing was unavailable. These samples do not establish accuracy across accents or an actual microphone.

The local server reserves a combined maximum of 60 paid requests per user and 300 across the app per UTC day by default. Set PAID_DAILY_USER_LIMIT and PAID_DAILY_TOTAL_LIMIT to customize these. Failures count toward the quota. The optional standalone provider check below calls the providers directly, outside server quotas.

Choose English, Hindi, Telugu, Kannada, Marathi or Tamil in the chat header. Auto detects text language and starts speech input with an English hint. Click the microphone once to start continuous voice mode and again to stop. Use headphones. Speaking above the microphone threshold interrupts playback. A transcribed affirmative can confirm a pending simulated order. Sound toggles read-aloud. Use sample data. Complex requests and translations may be sent to Google. Speech recordings and spoken replies can be sent to Gnani or handled by a browser speech service. Provider use can consume credits.


## AI usage log

Codex built the graphite interface with React Bits Heatwave, CrystalizedBall, Orb, BorderGlow, Magnet, TextType, FadeContent, ShinyText and SpotlightCard. The microphone opens a voice view, which becomes compact once the conversation begins. End voice or press Escape to stop. Expand the tool count, then each action, to inspect tool names and arguments. Components were imported from the [React Bits registry](https://reactbits.dev/get-started/mcp) into ui/. SpotlightCard skips the optional grain image when grain is zero. The local shadcn MCP registry configuration is for design work. The separate Twiggy endpoint still serves food ordering tools. Reopen the trusted project in Codex to load its project-scoped MCP configuration.

See ui/REACT-BITS-LICENSE.md for component terms, public/FLUENT-LICENSE.txt for [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) and public/FONT-LICENSE.txt for Geist. Food icons illustrate categories. Dish data and allergen labels come from the dataset.

On 21 December 2026 OpenAI Codex inspected the supplied data, generated the implementation, illustration, integration tests, evaluation runner and documentation, and ran local checks. It revised budget handling and confirmation controls after testing. The entrant should record further AI use and their own changes, review the implementation and verify all claims before submission.

Codex added the personal features, recommendation and cart logic, optional Gemini and Gnani adapters, Open-Meteo integration, browser controls, and regression tests. Local checks included Chrome and one successful live synthetic request per AI service stage. Costs for provider tests are excluded from the rules-only evaluation.

### Checking the animations

Run `npm run test:effects` with Google Chrome and WebGL 2 available. The test starts a temporary local server, checks the Heatwave canvas and text-only header, then feeds three synthetic audio levels to the voice screen. It checks that the crystal radius and glow increase and the mic track stops on exit. Try your own microphone by opening voice mode and allowing microphone access. Reduced motion or missing WebGL can switch the interface to simpler visuals.

## Repeatable local checks

- `npm test` runs the 24 test groups including a live event stream through logout, all six consent languages, a ₹2,058 double confirmation, replay protection, and chat restrictions across MCP and the web API.
- `npm run test:browser` uses fresh Chrome contexts at widths of 360, 390 and 1360 pixels. It tests menu search, chat, over-budget edits, confirmation, tracking and the MCP playground. The narrow views emulate phones.
- `npm run test:effects` also checks the recorded WAV, simulated transcription through to an actual cart preview, and denied microphone access.
- To repeat the Inspector CLI check, install it separately with `npm install --prefix .inspector --no-audit --no-fund @modelcontextprotocol/inspector@2.20.0` and run `npm run test:inspector -- .inspector/node_modules/@modelcontextprotocol/inspector/clients/launcher/build/index.js`. The check uses a temporary in-memory account and a loopback listener. A temporary token is passed to the local CLI.
- Optional paid check with real credentials only, `node --env-file=.env languages.live.js --paid`. This can use six Gemini requests and six Gnani synthesis and transcription pairs. Each printed row contains synthetic transcript, interpretation, filters, timing and a result excerpt. It uses the provider adapters directly with forced interpretation. No live order is placed.

Codex also revised the speech meter, consent and cross-interface validation, added provider quotas and the additional checks above, and used synthetic multilingual requests with permission. The local verification covered MCP Inspector CLI and Chrome. Codex also added the independent availability audit, alternative consent checks and dual-score display without changing the dataset. No public hosting or GitHub publication was performed.
