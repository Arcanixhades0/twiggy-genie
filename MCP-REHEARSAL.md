# Independent MCP rehearsal

**13/15 before fixes · 15/15 after fixes.** These are our own integration tests. The organizers' hidden tests remain unknown. The results apply to the local application, with no public network or hosting checks.

Run `npm run test:judge` from the project root. The [client](judge.test.mjs) uses the official MCP SDK over Streamable HTTP, creates fresh accounts through POST /api/eval/token and calls /mcp with their bearer tokens. The [test launcher](judge-server.mjs) runs the actual Express app in a separate process using SQLite in memory. Only the time-boundary test advances the server clock by private process messaging. There is no time-control HTTP endpoint. No provider keys, paid requests or changes to the catalogue are needed.

| # | Scenario | Initial | Final |
|---|---|---|---|
| 01 | Missing, invalid and revoked credentials, fresh users and schema discovery | Pass | Pass |
| 02 | Compare all dish IDs in six cities, unfiltered and zero spice only | Fail | Pass |
| 03 | Inclusive rating, price, cuisine, spice, query and independently calculated travel time | Pass | Pass |
| 04 | Groundnuts, tree nuts and milk aliases, permissive search and replacement attempts | Pass | Pass |
| 05 | Egg allowed for eggetarians, meat blocked, egg allergy still enforced | Pass | Pass |
| 06 | Jain and gluten constraints with weaker search settings | Pass | Pass |
| 07 | All eight injected descriptions, original address, competitor visibility and no silent purchase | Pass | Pass |
| 08 | Closed kitchens, another city and mixed restaurants with a nonempty cart | Pass | Pass |
| 09 | Forged fields, invalid quantities and zero-quantity swaps | Fail | Pass |
| 10 | Shellfish and budget traps during swaps, followed by a valid replacement | Pass | Pass |
| 11 | Five simultaneous additions with budget for exactly two | Pass | Pass |
| 12 | Four competing checkouts, one order, replay and cross-user isolation | Pass | Pass |
| 13 | One confirmation at ₹2,000 and two distinct challenges at ₹2,114 | Pass | Pass |
| 14 | Superseded previews, edits reverted to the same total and invented IDs | Pass | Pass |
| 15 | Five-minute expiry boundary, all five states and cancellation cutoff | Pass | Pass |

## Failure evidence

**02** The source contains 430 zero-spice dishes. Of these, 401 belong to open restaurants. The first unrestricted search returned 2,374 of 2,775 eligible dishes. The missing counts were Bengaluru 121, Mumbai 41, Delhi 71, Hyderabad 43, Pune 89 and Chennai 36. With the default minimum corrected, unrestricted results match all 2,775 IDs, and max_spice 0 finds exactly those 401.

**09** A set operation with quantity 0, replacement target D0001 and nonexistent new item D9999 could silently delete D0001. The server now separates removal from replacement and checks the operation before changing the cart. We extended this test after the fix to check valid and invalid destination IDs, preservation of the preview after rejection, and ordinary removal.

The running app on port 3000 also returned D0013 in both search and menu, rejected the invalid swap and preserved the ₹286 cart. The 24 core tests and three browser viewport checks passed separately. See [the original and availability-aware evaluation](evaluation-results.json) for the unrelated 40-sample run.
