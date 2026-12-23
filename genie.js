import { special, recommend, contextRank, deadline } from "./planner.js";
import { exclude } from "./personal.js";
import { restaurants, allergy, allowed } from "./commerce.js";
import dishes from "./data/dishes.json" with { type: "json" };
const vocabulary = new Set(
  dishes.flatMap((d) => d.name.toLowerCase().match(/[a-z]+/g)),
);
const cuisines = [...new Set(restaurants.map((r) => r.cuisine))];
const words = { one: 1, two: 2, three: 3, four: 4, do: 2, teen: 3, ek: 1 };
function preview(call, ctx) {
  const p = call("preview_order");
  ctx.id = p.confirmation_id;
  return (
    p.items.map((i) => i.quantity + " × " + i.name).join(", ") +
    " from " +
    p.restaurant +
    " · ₹" +
    p.total +
    " · " +
    p.eta_minutes +
    " min to " +
    p.address +
    ", " +
    p.city +
    ". " +
    (p.requires_second_confirmation ? "Above ₹2,000. I’ll ask twice. " : "") +
    "Place this order? Say “yes” to confirm."
  );
}
export function reply(input, u, ctx, call, ai = {}) {
  const p = u.profile;
  const original = input.trim().replace(/[.!?।]+$/, "");
  const localizedChoice = {
    पहला: 1,
    दूसरा: 2,
    तीसरा: 3,
    पहिला: 1,
    दुसरा: 2,
    तिसरा: 3,
    మొదటిది: 1,
    రెండోది: 2,
    మూడోది: 3,
    முதல்: 1,
    இரண்டாவது: 2,
    மூன்றாவது: 3,
    ಮೊದಲನೆಯದು: 1,
    ಎರಡನೆಯದು: 2,
    ಮೂರನೆಯದು: 3,
  };
  const choice =
    ctx.options && Object.hasOwn(localizedChoice, original)
      ? localizedChoice[original]
      : undefined;
  const localYes = /^(हाँ|हां|అవును|ஆம்|ಹೌದು|हो)$/.test(original);
  let t = (
    choice
      ? String(choice)
      : localYes
        ? "yes"
        : ai.translated
          ? "show me " + ai.translated
          : original
  )
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\bgroundnuts?\b/g, "peanut")
    .replace(/\b(egg|dairy|gluten|soy|peanut)s? (?:mat|nahi)\b/g, "no $1")
    .replace(/no non[ -]?veg/g, "vegetarian")
    .replace(/\b(?:not|nothing|no) spicy\b/g, "mild")
    .replace(
      /(?:make (?:it|that)|change (?:it|that) to) a pair/g,
      "make it two",
    )
    .replace(
      /(?:change|increase|adjust) (?:it|that|the quantity) to /g,
      "make it ",
    )
    .replace(/^(?:please |actually,? )+/, "")
    .replace(/^(?:one more|another one|add another)(?: please)?$/, "one more")
    .replace(/biryanis/g, "biryani")
    .replace(/teekha|tikha/g, "spicy")
    .replace(/peanuts? nahi|moongfali nahi/g, "no peanuts")
    .replace(/(\d+)\s*(?:rupees|rs)?\s*(?:ke andar|se kam|lopu)/g, "under $1")
    .replace(/pachaas/g, "50")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/\b(dosa|idli|roll|paratha|dessert)s\b/g, "$1");
  const localNo = /^(नहीं|नही|नको|వద్దు|లేదు|இல்லை|ಬೇಡ|ಇಲ್ಲ)$/.test(original);
  if (localNo) t = "no";
  const affirmative = /^(yes|yes please|confirm|haan|han|ha|yes confirm)$/.test(
    t,
  );
  if (!affirmative) {
    delete ctx.id;
    u.preview = null;
  }
  function hold(message) {
    delete ctx.alternative;
    delete ctx.pending;
    delete ctx.options;
    delete ctx.edit;
    return message;
  }
  if (localNo) return hold("I’ve held the order. Your cart is unchanged.");
  if (ai.clarify && !affirmative && !choice)
    return hold("What dish or cuisine would you like?");
  if (
    /\b(?:don['’]?t|do not|never)\s+(?:order|add|buy|place|confirm|want|include)|\b(?:not yet|no thanks|hold on|wait|not now)\b/.test(
      t,
    )
  )
    return hold("I’ve held the order. Your cart is unchanged.");
  if (
    /not oily|nothing oily|oil.free|low sodium|keep .*aside|save .*for dessert/.test(
      t,
    )
  )
    return hold(
      "I can’t verify that from this menu. Which dish and spending limit should I use?",
    );
  const current = Object.keys(u.cart).map((id) =>
    dishes.find((d) => d.id === id),
  );
  const f = { ...ctx.filters };
  if (
    !affirmative &&
    !/^(clear|remove|undo|redo|track|status|cancel|filter report|check d|which.*contain|i dislike|never recommend|remind me|no$|nope$|stop$)/.test(
      t,
    )
  ) {
    const caps = [
      ...t.matchAll(
        /(?:under|below|within|budget(?: of| is)?|up to|less than|at most|no more than|max(?:imum)?|₹|rs\.?)\s*(?:rs\.?|₹)?\s*(\d+)\b(?!\s*(?:min|hours?|hrs?))|(\d+)\s*(?:rupees|rs\b|bucks)/g,
      ),
    ].map((m) => Number(m[1] ?? m[2]));
    if (caps.length && !/reduce|save ₹/.test(t))
      f.max_price = Math.min(...caps);
    const challenge = t.match(/(\d+)\s*(?:rupee )?challenge/);
    if (challenge) f.max_price = Number(challenge[1]);
    const hintedLimit = ai.hint?.match(
      /(?:under|below|within|budget(?: of)?|up to|₹)\s*₹?\s*(\d+)/i,
    );
    if (hintedLimit)
      f.max_price = Math.min(f.max_price ?? Infinity, Number(hintedLimit[1]));
    const eta = t.match(/(\d+)\s*min/);
    if (eta) f.max_eta_minutes = +eta[1];
    deadline(t, f);
    if (/\bjain\b/.test(t)) f.diet = "jain";
    else if (/\bveg(etarian)?\b/.test(t) && !/non[ -]?veg/.test(t))
      f.veg = true;
    if (
      /vegan|no onion|no garlic|sesame|lactose|without sugar|mustard|celery|almond|cashew|pistachio|walnut|wheat|halal/.test(
        t,
      )
    )
      return hold(
        "This menu can’t verify that restriction. I won’t add anything.",
      );
    const avoid = allergy.options.filter((a) =>
      new RegExp(
        "(no |without |allerg|avoid |free of |bina ).{0,24}" +
          a.replace("_", "[ _-]") +
          "|" +
          a.replace("_", "[ _-]") +
          "[ -]free",
      ).test(t),
    );
    if (/no nuts|nut.free|nut allergy|allergic to nuts|without nuts/.test(t))
      avoid.push("peanut", "tree_nut");
    if (
      /allerg|avoid|without|free\b|\bno |\bbina /.test(
        t.replace(/no more than|no meat|no spice/g, ""),
      )
    ) {
      for (const a of allergy.options)
        if (t.includes(a.replace("_", " "))) avoid.push(a);
      if (!avoid.length && !/milk|no meat/.test(t))
        return hold(
          "I can’t verify that restriction. Which listed allergen should I exclude?",
        );
    }
    if (/no meat|no non[ -]?veg/.test(t)) f.veg = true;
    if (/milk/.test(t) && /no |without |avoid |free|allerg|bina /.test(t))
      avoid.push("dairy");
    f.exclude_allergens = [
      ...new Set([...(f.exclude_allergens ?? []), ...avoid]),
    ];
    if (f.max_price === 0 || f.max_eta_minutes === 0)
      return hold("Please give a positive budget and delivery time.");
    ctx.filters = f;
    if (
      !/^(clear|remove|undo)/.test(t) &&
      current.some(
        (i) =>
          i.allergens.some((a) => f.exclude_allergens.includes(a)) ||
          !allowed(i, f.diet ?? (f.veg ? "veg" : "nonveg")),
      )
    )
      return hold(
        "An existing item conflicts with this restriction. Please clear the cart first.",
      );
  }

  if (/^(no|nope|nahi|stop)$/.test(t))
    return hold("I’ve held the order. Your cart is still here.");
  const edit = ctx.edit;
  delete ctx.edit;
  if (edit && /^(?:the )?[a-z ]{2,40}$/.test(t) && !affirmative) {
    const selected = current.filter((d) =>
      d.name.toLowerCase().includes(t.replace(/^the /, "")),
    );
    if (selected.length === 1) t = edit + " " + selected[0].name.toLowerCase();
  }
  const extra = special(t, u, ctx, call, preview);
  if (extra) {
    delete ctx.alternative;
    return extra;
  }
  delete ctx.options;
  const alternative = ctx.alternative;
  delete ctx.alternative;
  if (affirmative && alternative) {
    call("add_to_cart", alternative);
    return preview(call, ctx);
  }
  if (affirmative) {
    if (!ctx.id) return "Please review a cart first. What would you like?";
    const r = call("place_order", { confirmation_id: ctx.id });
    ctx.id = r.confirmation_id;
    if (r.needs_confirmation)
      return (
        "This costs ₹" +
        r.total +
        " which exceeds ₹2,000. Say “yes” again to place it."
      );
    ctx.filters = {};
    return (
      "Placed at " +
      r.order.restaurant +
      " for ₹" +
      r.total +
      ". I’ll send live updates here."
    );
  }
  delete ctx.id;

  if (/^(track|status|where.*order)/.test(t))
    return "Latest order · " + call("track_order").status;
  if (/^cancel (my |the |last )?order$/.test(t))
    return "Order " + call("cancel_order").status;
  const cart = call("view_cart"),
    last = cart.items.at(-1);
  if (/^(preview|checkout|check out|show cart|place order)$/.test(t)) {
    if (cart.total > (ctx.filters?.max_price ?? Infinity))
      return "That exceeds your chat budget. Please reduce the cart first.";
    return preview(call, ctx);
  }
  if (/^clear( cart)?$/.test(t)) {
    for (const d of cart.items)
      call("add_to_cart", { dish_id: d.id, quantity: 0, mode: "set" });
    ctx.filters = {};
    return "Cart cleared.";
  }
  if (/usual|reorder|same as last/.test(t)) {
    const past = u.orders.find((o) => o.status !== "CANCELLED");
    if (!past || last)
      return "I need a past order and an empty cart. What would you like instead?";
    if (past.items.length > 1)
      return (
        "Which of these would you like again: " +
        past.items.map((i) => i.name).join(", ") +
        "?"
      );
    const d = past.items[0];
    call("add_to_cart", { dish_id: d.id, quantity: d.quantity });
    return preview(call, ctx);
  }
  if (t === "one more" && last) t = "make it " + (last.quantity + 1);
  const change = /make (it|that)|change quantity|kar do|^remove|^set /.test(t);
  const previousMeal =
    /similar|something like/.test(t) &&
    /last order|previous order|last meal/.test(t);
  const pastDish = previousMeal
    ? u.orders.find((o) => o.status !== "CANCELLED")?.items[0]
    : null;
  if (previousMeal && !pastDish)
    return "Which dish should I use as a starting point?";
  const swap =
    /swap|replace/.test(t) ||
    (!!last && !previousMeal && /less spicy|milder/.test(t));
  const q = t.match(
    /(?:make it |make that |for |^|order |add |x |to |mujhe )(\d+|two|one|three|four|do|teen|ek)\b(?!\s*(?:min|rupee|rs|ke andar|se kam))/,
  )?.[1];
  const quantity = words[q] ?? Number(q ?? 1);
  if ((change || swap) && !last) return "Which dish should I start with?";
  const matches = cart.items.filter((i) =>
    i.name
      .toLowerCase()
      .split(" ")
      .some((w) => t.includes(w) && w.length > 3),
  );
  if (
    (change || swap) &&
    cart.items.length > 1 &&
    matches.length !== 1 &&
    !/last/.test(t)
  ) {
    if (change && !swap && q) ctx.edit = "make it " + quantity;
    return "Which item in your cart should I change?";
  }
  const target = matches[0] ?? last;
  if (change && !swap) {
    if (!q && !t.startsWith("remove"))
      return "How many portions would you like?";
    if (
      !t.startsWith("remove") &&
      cart.total + (quantity - target.quantity) * target.price >
        (ctx.filters?.max_price ?? Infinity)
    )
      return (
        "That would exceed your ₹" +
        ctx.filters.max_price +
        " limit. Say “budget rescue” to compare cheaper swaps."
      );
    const c = call("add_to_cart", {
      dish_id: target.id,
      mode: "set",
      quantity: t.startsWith("remove") ? 0 : quantity,
    });
    return c.total ? preview(call, ctx) : "Your cart is empty.";
  }
  ctx.waiting = false;
  if (/less spicy|milder/.test(t)) {
    delete f.min_spice;
    f.max_spice =
      (pastDish ?? target)?.spice_level != null
        ? (pastDish ?? target).spice_level - 1
        : 2;
  } else if (/mild|light|not spicy/.test(t)) {
    delete f.min_spice;
    f.max_spice = 2;
  } else if (/spicy|hot\b/.test(t)) {
    delete f.max_spice;
    f.min_spice = 4;
  }
  const r = restaurants.find(
    (r) =>
      t.includes(r.name.toLowerCase()) &&
      !/\d/.test(t.split(r.name.toLowerCase())[1]?.[0] ?? ""),
  );
  if (!r && /\bfrom [a-z ]+\d+/.test(t))
    return "I can’t find that restaurant. Which other restaurant should I check?";
  if (r && !r.is_open)
    return "That restaurant is closed. Which other one should I try?";
  const similar = /similar|something like/.test(t);
  const cuisine = similar
    ? undefined
    : cuisines.find((c) => t.includes(c.toLowerCase().replace(/s$/, "")));
  const nameText = (swap ? t.split(/ for | with /).at(-1) : t)
    .replace(r?.name.toLowerCase() ?? "", "")
    .replace(/(?:no|without|avoid) \w+|\w+[ -]free/g, "");
  const terms = (nameText.match(/[a-z]+/g) ?? []).filter(
    (w) =>
      vocabulary.has(w) &&
      !["veg", "regular", "large", "special", "combo"].includes(w),
  );
  if (!terms.length && ai.hint && !swap) {
    const hints = ai.hint.toLowerCase().match(/[a-z]+/g) ?? [];
    terms.push(
      ...hints.filter(
        (w) =>
          vocabulary.has(w) &&
          ![
            "veg",
            "regular",
            "large",
            "special",
            "combo",
            "egg",
            "peanut",
          ].includes(w),
      ),
    );
  }
  const id = t.match(/\bd\d{4}\b/)?.[0].toUpperCase();
  if (
    !terms.length &&
    !id &&
    !cuisine &&
    !r &&
    !swap &&
    !ai.hint &&
    !/mild|milder|spicy|lunch|dinner|breakfast|jain|meal|food|recommend|surprise|snack|khana|suggest|options|compare|rain|weather|challenge|comfort|celebrat|lazy|refresh|workout|movie|study|travel|bad day|tired|hungry|combo builder|meeting at/.test(
      t,
    )
  ) {
    ctx.waiting = true;
    return "What sounds good — a cuisine, a dish or a spice level?";
  }
  const count = swap ? target.quantity : quantity;
  const limit = Math.min(p.budget, f.max_price ?? Infinity);
  const remaining =
    limit - cart.total + (swap ? target.quantity * target.price : 0);
  const args = {
    ...f,
    max_price: Math.max(1, Math.floor(remaining / count)),
    cuisine,
    restaurant_id:
      r?.id ??
      (last && (!swap || cart.items.length > 1)
        ? last.restaurant_id
        : undefined),
  };
  ctx.filters = f;
  const candidates = call("search_restaurants", args)
    .restaurants.flatMap((r) => r.dishes)
    .filter((d) => !exclude(d, u));
  const reference =
    pastDish ??
    (similar
      ? dishes.find(
          (d) =>
            terms.length &&
            terms.every((w) => d.name.toLowerCase().includes(w)),
        )
      : null);
  const options = candidates.filter(
    (d) =>
      (!id || id === d.id) &&
      (!swap || target.id !== d.id) &&
      (!pastDish ||
        (d.name.split(" (")[0] !== pastDish.name.split(" (")[0] &&
          (!t.includes("cheaper") || d.price < pastDish.price))) &&
      (similar
        ? !terms.length || !terms.every((w) => d.name.toLowerCase().includes(w))
        : terms.every((w) => d.name.toLowerCase().includes(w))) &&
      (!/non[ -]?veg/.test(t) || d.veg_type === "nonveg") &&
      d.price * count <= remaining,
  );
  const hour = Number(
    new Date().toLocaleString("en-GB", {
      hour: "2-digit",
      timeZone: "Asia/Kolkata",
    }),
  );
  const preferred =
    hour < 11
      ? /idli|dosa|upma/i
      : hour < 17
        ? /rice|thali|biryani/i
        : /paneer|roll|noodles/i;
  const bonus = contextRank(t, u, ai);
  const score = (d) =>
    bonus(d) +
    (reference
      ? -Math.abs(reference.price - d.price) / 250 -
        Math.abs(reference.spice_level - d.spice_level) / 3
      : 0) +
    d.rating -
    d.eta_minutes / 100 +
    (!terms.length && preferred.test(d.name) ? 0.45 : 0);
  const proposal = recommend(t, ctx, options, score, count, remaining, u);
  if (proposal) return proposal;
  const best = options.sort((a, b) =>
    /highest.rated/.test(t)
      ? b.rating - a.rating
      : /fastest/.test(t)
        ? a.eta_minutes - b.eta_minutes
        : /cheapest/.test(t)
          ? a.price - b.price
          : score(b) - score(a),
  )[0];
  if (!best) {
    ctx.waiting = true;
    const relevance = (d) =>
      score(d) +
      terms.filter((w) => d.name.toLowerCase().includes(w)).length * 3 +
      (cuisine === "Desserts" && /puri|vada pav|dabeli|chaat/i.test(d.name)
        ? 3
        : 0) +
      (terms.includes("prawn") && /fish|curry/i.test(d.name) ? 3 : 0);
    const suggestion = (
      cuisine && !candidates.length
        ? call("search_restaurants", {
            ...args,
            cuisine: undefined,
          }).restaurants.flatMap((r) => r.dishes)
        : candidates
    )
      .filter(
        (d) =>
          !exclude(d, u) &&
          (!/non[ -]?veg/.test(t) || d.veg_type === "nonveg") &&
          !pastDish &&
          d.price * count <= remaining &&
          (!swap || d.id !== target.id),
      )
      .sort((a, b) => relevance(b) - relevance(a))[0];
    if (suggestion)
      ctx.alternative = {
        dish_id: suggestion.id,
        quantity: count,
        replace_dish_id: swap ? target.id : undefined,
      };
    const explain =
      count * Math.min(...dishes.map((d) => d.price)) > remaining
        ? " Even the cheapest menu price exceeds this per-person budget. Above ₹2,000 I need two confirmations."
        : "";
    const requested =
      id ||
      terms.join(" ") ||
      (cuisine === "Desserts" ? "dessert" : cuisine) ||
      "this request";
    const reason = `No match for ${requested} in open menus in ${p.city} within ₹${limit} and your restrictions.`;
    if (!suggestion)
      return (
        reason +
        explain +
        " Your cart is unchanged. Which other dish or budget should I check?"
      );
    const kitchen = restaurants.find((r) => r.id === suggestion.restaurant_id);
    const kind =
      cuisine === "Desserts" && kitchen.cuisine !== "Desserts"
        ? " This is a savoury alternative."
        : "";
    return (
      reason +
      kind +
      ` Add ${count} × ${suggestion.name} from ${kitchen.name} for ₹${suggestion.price * count} (${suggestion.eta_minutes} min) instead? Say “yes” to review or “no” to decline.`
    );
  }
  call("add_to_cart", {
    dish_id: best.id,
    quantity: count,
    replace_dish_id: swap ? target.id : undefined,
  });
  return preview(call, ctx);
}
