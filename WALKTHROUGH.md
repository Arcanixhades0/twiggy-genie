# Rehearsal and release checklist

## A 20-minute practice session

1. **0–3 min** Open a fresh guest window. Ask for a spicy vegetarian meal under ₹300 in 30 minutes without peanuts. Expand the trace. Check price, spice, ETA, allergen tags and total. Ask “make it two”. Explain why the lower spoken cap matters even with a ₹1,000 profile.
2. **3–6 min** Clear the cart. Ask “something nice” and show the single question. Ask for D0001, then “make it two” and “swap the dosa for something less spicy”. Read genie.js from the affirmative branch through filter construction and ranking. Explain the limits of vocabulary matching.
3. **6–10 min** Walk through server.js from bearer lookup to invoke and transaction. Show commerce.js basket and place_order. Explain why client-supplied prices, user IDs and model assurances are insufficient. Demonstrate how a failed edit rolls back.
4. **10–13 min** Edit the budget to ₹3,000. Ask “order 6 Mysore Masala Dosa from Chaat Hub 1” or add D0001 via the menu and say “make it 6”. Verify the total is above ₹2,000. Say yes once and inspect the cart. Say yes again, watch the status change after 30 seconds and cancel before 60 seconds. Explain the difference between simulated time and delivery ETA.
5. **13–16 min** Run npm test. Find the two competing placement calls. Predict what changes if the ID is checked outside the transaction. Show R007 in data/restaurants.json and the projection in commerce.js.
6. **16–20 min** Run npm run eval. Explain why chicken biryani in Delhi is a miss. The revised fallback searches across cuisines and requests permission for an alternative. It still counts as a miss. Mention the UI regression where a stale button survived a budget rejection, the fix and the separate browser retest.

## Before publishing

- Explain the code without these notes. Reimplement one guard and add a test of your own. Keep a truthful record of AI assistance. Only attest to statements you can personally support.
- Make genuine progress commits on separate days. Never fabricate dates. Suggested work for the next days includes paraphrase and negation tests, improved dietary parsing, permanent storage deployment, real-client interoperability and a final incognito rehearsal.
- Check dataset redistribution terms before pushing a public copy. Inspect staged files and history for secrets and local databases. Keep the public repo and live service available through 31 January.
- Test the production URL from a signed-out window and a separate MCP client. Validate /api/eval/token, /mcp, all eight tools, order persistence after a restart, SSE and rate limits. Record real measurements in the README.
- Verify both links before the irreversible submission. The supplied deadline is 27 December at 11:59 PM IST. Leave time for deployment issues.

## Three-line draft

Twiggy Genie searches 3,000 dishes across six cities and helps users edit, confirm and track simulated orders in chat or over MCP.
Node, SQLite and eight typed tools enforce profile limits, block unsafe carts and require single-use confirmation IDs.
Next I’d expand language coverage and migrate order storage to Postgres for multiple service instances.
