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
- Make genuine progress commits on separate days. Never fabricate dates. The next release checks include persistent hosted storage, public MCP interoperability and a final incognito rehearsal.
- Check dataset redistribution terms before pushing a public copy. Inspect staged files and history for secrets and local databases. Keep the public repo and live service available through 31 January.
- Test the production URL from a signed-out window and a separate MCP client. Validate /api/eval/token, /mcp, all eight tools, order persistence after a restart, SSE and rate limits. Record real measurements in the README.
- Verify both links before the irreversible submission. The supplied deadline is 27 December at 11:59 PM IST. Leave time for deployment issues.

## Three-line draft

Twiggy Genie searches 3,000 dishes across six cities and helps users edit, confirm and track simulated orders in chat or over MCP.
Node, SQLite and eight typed tools enforce profile limits, block unsafe carts and require single-use confirmation IDs.
Next I’d expand language coverage and migrate order storage to Postgres for multiple service instances.

## Practice answers in plain language

**How does the assistant work?**

The chat understands common commands directly. For some complex wording or regional languages Gemini helps interpret the request. The server checks the menu and the user's saved rules. The same tool handlers serve the browser and MCP clients. Open `server.js` and compare `invoke` with the chat transaction.

**Why is confirmation in code?**

A conversation can be misunderstood. The backend issues a short-lived ID after checking the cart. It belongs to that user and disappears on a cart change or successful purchase. Above ₹2,000, the first yes gives a fresh challenge. The second yes completes it. A client using MCP must get consent from its user. The server can verify the ID and state, but cannot hear what someone told a separate assistant.

**When does Genie ask instead of acting?**

With two dishes in the cart, “make it two” could refer to either. Genie asks which item, remembers the quantity, then checks the total again. Demonstrate with “add D0001”, “add D0005”, “make it two”, “idli”. At a ₹1,000 profile budget the result is ₹915. Repeat with ₹700 and explain the rejection.

**What failed, and what changed?**

The same chat budget was not checked uniformly when another interface edited the cart. The shared transaction now checks price, delivery time, diet and allergens. Show the test named “Chat restrictions follow the same user into MCP and menu edits”. For a dataset failure, show case 15. No open Delhi menu has chicken biryani. Genie offers two chicken rolls and waits for approval. The exact request still counts as a miss.

**How do you know the AI worked?**

Separate three measurements. The 40 sample prompts test the rules path with 14 additional substitute reviews, stopping before checkout. The 24 core tests include full confirmation and cancellation. The six paid synthetic speech examples test transcription and Gemini interpretation. None of these tests guarantee every real-world conversation will succeed.

**How does the orb react?**

The browser measures the volume of small pieces of audio. It smooths fast changes and passes the result to the drawing code. The sphere grows and brightens. The test waits for both the measured volume and rendered glow to change, then checks that ending the session releases the microphone.

## Final personal rehearsal

Use headphones and a real microphone. Speak a request, interrupt a reply, say “no” at the preview and verify there is no order. Then preview again, confirm and cancel. Practice explaining the functions above without reading these notes. Record your own contributions and the AI assistance honestly.

## Explaining the two scores

Open My Genie → Evaluations → Run evaluation. Expand the Delhi chicken biryani example and a Mumbai chicken biryani example side by side. Delhi has zero qualifying matches. Mumbai has matching dishes, so the same refusal in Mumbai would fail. Show the negative test in tests.js.

“I kept my original score of 36 out of 40. The new measure checks how Genie handles the request given the stock in each city. It independently scans the raw menu and checks any substitute against a real item. When I accept a substitute, it must still show a preview. The result is 40 appropriate responses, including 17 direct previews, 14 verified substitute previews, seven clarification questions and two cases with no eligible alternative. I haven’t tested the hidden prompts.”

Show the ₹150 dessert examples too. Mumbai offers a labelled savoury option. Hyderabad has no eligible item at that price, so Genie asks what to change. It never raises the budget on its own.

## Two bugs to explain from the MCP rehearsal

Run `npm run test:judge` and open tests 02 and 09 in judge.test.mjs. Both originally failed.

- The field guide said 1 to 5, so a default spice minimum of 1 seemed reasonable. Comparing the IDs returned by all six cities against the raw data exposed 401 missing dishes from open kitchens. Search now includes level 0 unless the user requests a higher minimum. Demonstrate with R001, max_spice 0 and D0013.
- A swap used to remove the old item before checking whether the new quantity was positive. A zero quantity could remove the old dish without validating its replacement. A swap now requires a positive quantity. A removal must name an existing line with mode set and quantity 0. The test verifies that a rejected change preserves the cart and the old confirmation remains usable.

The strongest evidence comes from showing both the initial failures and the tests that now catch a regression. The organizer’s private test cases are unknown.
