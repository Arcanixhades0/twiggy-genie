import { status, restaurants, allowed, allergy, check } from "./commerce.js";
import dishes from "./data/dishes.json" with { type: "json" };
export const ist = (ms) => new Date(ms + 19800000).toISOString();
export const kitchen = (id) => restaurants.find((r) => r.id === id);
export function history(u) {
  const orders = u.orders.filter((o) => status(o).status === "DELIVERED");
  const month = orders.filter(
    (o) => ist(o.created_at).slice(0, 7) === ist(Date.now()).slice(0, 7),
  );
  const spend = month.reduce((sum, o) => sum + o.total, 0);
  const taste = orders
    .filter((o) => o.created_at > (u.settings?.reset ?? 0))
    .flatMap((o) => o.items);
  const ranking = (values) => {
    const counts = new Map();
    for (const x of values) counts.set(x, (counts.get(x) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  };
  const portions = taste.flatMap((d) => Array(d.quantity).fill(d));
  return {
    spend,
    orders: month.length,
    average: Math.round(spend / (month.length || 1)),
    largest: Math.max(0, ...month.map((o) => o.total)),
    restaurants: ranking(month.map((o) => o.restaurant)),
    byDay: ranking(month.map((o) => ist(o.created_at).slice(0, 10))),
    hours: ranking(month.map((o) => ist(o.created_at).slice(11, 13) + "h IST")),
    cuisines: ranking(portions.map((d) => kitchen(d.restaurant_id).cuisine)),
    foods: ranking(portions.map((d) => d.name.split(" (")[0])),
    spicy: Math.round(
      (100 * portions.filter((d) => d.spice_level >= 4).length) /
        (portions.length || 1),
    ),
    portions: portions.length,
  };
}
export function exclude(d, u) {
  return u.settings?.avoid?.some((term) =>
    d.name.toLowerCase().includes(term.toLowerCase()),
  );
}
export function remember(u, term) {
  check(/^[\p{L} -]{2,40}$/u.test(term), "Choose a short food name");
  u.settings ??= {};
  u.settings.avoid = [...new Set([...(u.settings.avoid ?? []), term])].slice(
    -30,
  );
}
export function explain(t, u) {
  const p = u.profile;
  const id = t.match(/\bd\d{4}\b/i)?.[0].toUpperCase();
  const rid = t.match(/\br\d{3}\b/i)?.[0].toUpperCase();
  const a = allergy.options.find((x) => t.includes(x.replace("_", " ")));
  const rows = dishes.filter(
    (d) =>
      kitchen(d.restaurant_id).city === p.city &&
      (!rid || d.restaurant_id === rid) &&
      (!id || d.id === id),
  );
  if (!rows.length) return "No such menu in " + p.city + ".";
  if (a && !id) {
    const matches = rows.filter((d) => d.allergens.includes(a));
    return (
      matches.length +
      " items list " +
      a +
      ". " +
      matches
        .slice(0, 6)
        .map((d) => d.name + " (" + d.id + ")")
        .join(", ") +
      ". Check the restaurant for cross-contact."
    );
  }
  const reasons = (d) =>
    [
      !kitchen(d.restaurant_id).is_open && "closed",
      !allowed(d, p.diet) && "diet",
      d.allergens.some((a) => p.allergens.includes(a)) && "allergen",
      d.price > p.budget && "budget",
      exclude(d, u) && "saved dislike",
    ].filter(Boolean);
  if (id) {
    const d = rows[0];
    return (
      d.name +
      " · " +
      (reasons(d).join(", ") || "fits your saved profile") +
      ". Listed allergens: " +
      (d.allergens.join(", ") || "none") +
      "."
    );
  }
  const checks = rows.map(reasons);
  return (
    "Across " +
    rows.length +
    " dishes in " +
    p.city +
    " (counts can overlap): " +
    ["closed", "diet", "allergen", "budget", "saved dislike"]
      .map((k) => checks.filter((c) => c.includes(k)).length + " " + k)
      .join(", ") +
    ". " +
    checks.filter((c) => !c.length).length +
    " pass these profile checks."
  );
}
export function log(u, event, order) {
  u.audit = [
    { at: Date.now(), event, order: order?.order_id ?? null },
    ...(u.audit ?? []),
  ].slice(0, 150);
}
export function resetCartState(u) {
  u.context = {};
  u.preview = null;
  u.undo = [];
  u.redo = [];
}
