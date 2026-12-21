import {
  history,
  kitchen,
  exclude,
  remember,
  explain,
  ist,
} from "./personal.js";
import { check } from "./commerce.js";
const dessert = (d) => kitchen(d.restaurant_id).cuisine === "Desserts";
const label = (d) =>
  d.name + " · ₹" + d.price + " · " + d.eta_minutes + " min · ★ " + d.rating;
export function contextRank(t, u, ai) {
  const h = history(u),
    rain = ai.weather?.rain ?? /rain|baarish/.test(t),
    hot = ai.weather?.temperature >= 32;
  const occasion = t + " " + (ai.mood ?? "");
  const prefer = rain
    ? /vada|pav|masala|chilli/i
    : hot || /refresh|workout|healthy|light|travel/.test(occasion)
      ? /salad|fruit|sprout|bowl|idli/i
      : /comfort|tired|bad day|lazy|rough day|long day/.test(occasion)
        ? /rice|dal|khichdi|dosa/i
        : /celebrat|birthday|treat/.test(occasion)
          ? /brownie|jamun|rasmalai|custard/i
          : /movie|snack|study/.test(occasion)
            ? /roll|puri|pav|chaat/i
            : null;
  return (d) =>
    (prefer?.test(d.name) ? 1.4 : 0) +
    (h.foods[0]?.[0] === d.name.split(" (")[0] ? 0.5 : 0);
}

export function special(t, u, ctx, call, preview) {
  if (
    !/^(undo|redo|remind me|double|remove (the )?(cheapest|most expensive))|reduce|cheaper|save ₹|everything less spicy|budget rescue|suggest|dislike|never recommend|spending|spent|contain|allergen check|reject|exclude|blocked|check d\d|can i eat|filter report/.test(
      t,
    ) &&
    !ctx.pending &&
    !ctx.options
  )
    return;
  const cart = call("view_cart"),
    lines = cart.items;
  const pending = ctx.pending;
  delete ctx.pending;
  if (/^(yes|haan|confirm|yes please)$/.test(t) && pending) {
    if (pending.avoid) {
      remember(u, pending.avoid);
      return "Saved. Edit this preference in My Genie.";
    }
    check(
      JSON.stringify(u.cart) === pending.before,
      "Your cart changed. Please ask again.",
    );
    for (const item of pending.actions) call("add_to_cart", item);
    return preview(call, ctx);
  }
  const avoid = t.match(
    /(?:don.t suggest|stop suggesting|i dislike|never recommend|remember i dislike) (.+?)(?: anymore| again)?$/,
  );
  if (avoid) {
    ctx.pending = { avoid: avoid[1] };
    return "Remember “" + avoid[1] + "” as a dislike for future suggestions?";
  }
  if (/spending|how much.*spent|spent this month/.test(t)) {
    const h = history(u);
    return (
      "This month you spent ₹" +
      h.spend +
      " across " +
      h.orders +
      " delivered orders. Average ₹" +
      h.average +
      "."
    );
  }
  if (
    /which.*(contain|allergen)|allergen check|why.*(reject|exclude|blocked)|check d\d|can i eat|filter report/.test(
      t,
    )
  )
    return explain(t, u);
  if (/^remind me/.test(t)) {
    const time = t.match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)/);
    check(
      time && +time[1] <= 12 && +time[1] && +(time[2] || 0) < 60,
      "Please include a time like 1 PM.",
    );
    u.settings ??= {};
    u.settings.reminder =
      String((+time[1] % 12) + (time[3] === "pm" ? 12 : 0)).padStart(2, "0") +
      ":" +
      (time[2] || "00");
    u.settings.weekdays = t.includes("weekday");
    return (
      "Reminder set for " +
      u.settings.reminder +
      " IST " +
      (u.settings.weekdays ? "on weekdays" : "daily") +
      " while this page is open."
    );
  }
  if (/^(undo|redo)\b/.test(t)) {
    const from = t.startsWith("undo") ? "undo" : "redo",
      to = from === "undo" ? "redo" : "undo";
    const entry = u[from]?.pop();
    check(entry, "Nothing to " + from);
    u[to] ??= [];
    u[to].push({ cart: u.cart, filters: ctx.filters });
    u.cart = entry.cart;
    ctx.filters = entry.filters;
    u.preview = null;
    u.restored = true;
    return call("view_cart").total
      ? preview(call, ctx)
      : "Restored an empty cart.";
  }
  const pick = t.match(
    /^(?:go with |choose |take |add |i want )?(?:the )?(first|second|third|1|2|3|fastest|cheapest|best match)(?: one| option)?$/,
  );
  if (pick && ctx.options) {
    const entry =
      ctx.options[
        {
          first: 0,
          second: 1,
          third: 2,
          fastest: 1,
          cheapest: 2,
          "best match": 0,
        }[pick[1]] ?? Number(pick[1]) - 1
      ];
    check(entry, "Choose one of the listed options");
    call("add_to_cart", entry);
    delete ctx.options;
    return preview(call, ctx);
  }
  if (/^double|^remove (the )?(cheapest|most expensive)/.test(t)) {
    check(lines.length, "Your cart is empty");
    if (t.startsWith("double")) {
      for (const d of lines)
        if (!(/except.*dessert/.test(t) && dessert(d)))
          call("add_to_cart", { dish_id: d.id, quantity: d.quantity });
    } else {
      const d = lines
        .sort((a, b) => a.price - b.price)
        .at(t.includes("cheapest") ? 0 : -1);
      call("add_to_cart", { dish_id: d.id, quantity: 0, mode: "set" });
    }
    return call("view_cart").total ? preview(call, ctx) : "Cart cleared.";
  }
  if (
    lines.length &&
    /reduce|budget rescue|cheaper|save ₹|everything less spicy/.test(t)
  ) {
    const mild = t.includes("less spicy");
    const target = Number(
      t.match(/(?:under|to|only have) ₹?(\d+)/)?.[1] ??
        cart.total -
          Number(t.match(/(?:by|save) ₹?(\d+)/)?.[1] ?? (mild ? 0 : 1)),
    );
    const choices = call("search_restaurants", {
      ...ctx.filters,
      restaurant_id: lines[0].restaurant_id,
    })
      .restaurants.flatMap((r) => r.dishes)
      .filter((d) => !exclude(d, u));
    let total = cart.total;
    const actions = [],
      changes = [];
    for (const old of lines.sort((a, b) => b.price - a.price)) {
      if (!mild && total <= target) break;
      const replacement = choices
        .filter(
          (d) =>
            !u.cart[d.id] &&
            (mild ? d.spice_level < old.spice_level : d.price < old.price),
        )
        .sort((a, b) => a.price - b.price || b.rating - a.rating)[0];
      if (!replacement) continue;
      total += (replacement.price - old.price) * old.quantity;
      changes.push(old.name + " → " + replacement.name + " × " + old.quantity);
      actions.push({
        replace_dish_id: old.id,
        dish_id: replacement.id,
        quantity: old.quantity,
      });
      if (!t.includes("everything") && t.includes("most expensive")) break;
    }
    if (
      !actions.length ||
      total > target ||
      (mild && actions.length !== lines.length)
    )
      return "I couldn’t find a suitable swap at this restaurant. Would you like to try a different kitchen?";
    ctx.pending = { actions, before: JSON.stringify(u.cart) };
    return (
      changes.join("\n") +
      "\nNew total ₹" +
      total +
      " · Save ₹" +
      (cart.total - total) +
      ". Apply these swaps?"
    );
  }
}
export function recommend(t, ctx, options, score, count, remaining, u) {
  const sorted = options.sort((a, b) => score(b) - score(a));
  if (
    /complete (meal|dinner|lunch)|combo builder|build.*combo|two.dish/.test(t)
  ) {
    let best;
    for (const a of sorted)
      for (const b of sorted) {
        if (
          a.restaurant_id !== b.restaurant_id ||
          a.name.split(" (")[0] === b.name.split(" (")[0] ||
          a.price + b.price > remaining
        )
          continue;
        const value = score(a) + score(b);
        if (!best || value > best.value) best = { a, b, value };
      }
    if (!best)
      return "No two different dishes fit this budget at one kitchen. Try a single dish?";
    ctx.pending = {
      actions: [best.a, best.b].map((d) => ({ dish_id: d.id })),
      before: JSON.stringify(u.cart),
    };
    return (
      [best.a, best.b].map(label).join("\n") +
      "\n" +
      kitchen(best.a.restaurant_id).name +
      " · ₹" +
      (best.a.price + best.b.price) +
      " together. Add both?"
    );
  }
  if (
    !options.length ||
    !/options|compare|choices|similar|trade.off|challenge|show me|suggest|recommend|weather|rain|compare/.test(
      t,
    )
  )
    return;
  const picks = [];
  for (const order of [
    sorted,
    [...sorted].sort((a, b) => a.eta_minutes - b.eta_minutes),
    [...sorted].sort((a, b) => a.price - b.price),
  ]) {
    const d = order[0];
    picks.push(d);
  }
  ctx.options = picks.map((d) => ({ dish_id: d.id, quantity: count }));
  const delta = picks[1].price - picks[2].price;
  return (
    picks
      .map(
        (d, i) =>
          i +
          1 +
          ". " +
          ["Best match", "Fastest", "Cheapest"][i] +
          " · " +
          label(d) +
          " · " +
          kitchen(d.restaurant_id).name,
      )
      .join("\n") +
    "\n" +
    (delta
      ? "Fastest costs ₹" +
        delta +
        " more per serving and saves " +
        (picks[2].eta_minutes - picks[1].eta_minutes) +
        " min. "
      : "") +
    "Which one should I add" +
    (count > 1 ? " × " + count : "") +
    "?"
  );
}
export function deadline(t, f) {
  const m = t.match(/(?:before|by|meeting at) (\d{1,2})(?::(\d\d))?\s*(am|pm)/);
  if (!m) return;
  const now = ist(Date.now());
  const left =
    ((+m[1] % 12) + (m[3] === "pm" ? 12 : 0)) * 60 +
    Number(m[2] || 0) -
    Number(now.slice(11, 13)) * 60 -
    Number(now.slice(14, 16)) -
    1;
  check(
    left > 0 && +m[1] <= 12 && +m[1] > 0 && +(m[2] || 0) < 60,
    "Please choose a later time today in IST.",
  );
  f.max_eta_minutes = Math.min(left, f.max_eta_minutes ?? Infinity);
}
