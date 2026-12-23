import { z } from "zod";
import raw from "./data/restaurants.json" with { type: "json" };
import dishes from "./data/dishes.json" with { type: "json" };
export const restaurants = raw.map(({ description, ...r }) => r);
export const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Pune: [18.5204, 73.8567],
  Chennai: [13.0827, 80.2707],
};
const str = z.string().trim().min(1).max(120),
  num = z.number(),
  positive = z.int().positive(),
  diet = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export const allergy = z.enum([
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "soy",
  "shellfish",
  "gluten",
]);
export function normalize(s) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[ -]/g, "_")
    .replace(/s$/, "")
    .replace(/^milk$/, "dairy")
    .replace(/^groundnut$/, "peanut");
}
const allergies = z
  .array(z.string().transform(normalize))
  .max(20)
  .transform((list) => [
    ...new Set(
      list.flatMap((a) => (a === "nut" ? ["peanut", "tree_nut"] : [a])),
    ),
  ])
  .pipe(z.array(allergy));
export const profile = z
  .object({
    city: z.enum(Object.keys(centers)),
    diet,
    allergens: allergies.default([]),
    budget: positive.max(100000).default(1000),
    address: str.default("City centre"),
    lat: num.min(-90).max(90).optional(),
    lng: num.min(-180).max(180).optional(),
  })
  .refine((p) => (p.lat == null) === (p.lng == null));
const rid = z.string().regex(/^R\d{3}$/),
  did = z.string().regex(/^D\d{4}$/);
const dish = z.object({
  id: did,
  restaurant_id: rid,
  name: str,
  veg_type: str,
  jain_friendly: z.boolean(),
  spice_level: num,
  allergens: z.array(allergy),
  price: num,
  prep_minutes: num,
  rating: num,
  eta_minutes: num,
});
const line = dish.extend({ quantity: positive });
const cart = z.object({
  items: z.array(line),
  total: num,
  budget: num,
  eta_minutes: num,
  restaurant: z.string(),
  address: str,
  city: str,
});
const order = cart.extend({
  order_id: str,
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  created_at: num,
});
const restaurant = z.object({
  id: rid,
  name: str,
  city: str,
  cuisine: str,
  rating: num,
  is_open: z.boolean(),
  price_band: num,
  open_hours: str,
  distance_km: num,
  eta_minutes: num,
  dishes: z.array(dish),
});
const filters = {
  query: str.optional(),
  cuisine: str.optional(),
  veg: z.boolean().optional(),
  diet: diet.optional(),
  exclude_allergens: z.array(allergy).optional(),
  max_price: positive.optional(),
  min_rating: num.min(0).max(5).optional(),
  max_eta_minutes: positive.optional(),
  min_spice: num.optional(),
  max_spice: num.optional(),
  restaurant_id: rid.optional(),
};
export function check(ok, msg) {
  if (!ok) throw new Error(msg);
}
export function allowed(d, t) {
  return (
    t === "nonveg" ||
    (t === "eggetarian"
      ? d.veg_type !== "nonveg"
      : d.veg_type === "veg" && (t !== "jain" || d.jain_friendly))
  );
}
function fits(d, p) {
  return (
    allowed(d, p.diet) && !d.allergens.some((a) => p.allergens.includes(a))
  );
}
function km(r, p) {
  const [lat, lng] = p.lat == null ? centers[p.city] : [p.lat, p.lng],
    rad = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((lat - r.lat) * rad) / 2) ** 2 +
          Math.cos(lat * rad) *
            Math.cos(r.lat * rad) *
            Math.sin(((lng - r.lng) * rad) / 2) ** 2,
      ),
    )
  );
}
function timed(d, r, p) {
  return { ...d, eta_minutes: d.prep_minutes + Math.ceil(km(r, p) * 2.5) };
}
function menu(p, r, f) {
  check(r && r.city === p.city, "Restaurant outside delivery area");
  const list = dishes
    .filter(
      (d) =>
        d.restaurant_id === r.id &&
        fits(d, p) &&
        d.price <= Math.min(p.budget, f.max_price ?? Infinity) &&
        (!f.veg || d.veg_type === "veg") &&
        allowed(d, f.diet ?? "nonveg") &&
        !d.allergens.some((a) => f.exclude_allergens?.includes(a)) &&
        d.spice_level >= (f.min_spice ?? 0) &&
        d.spice_level <= (f.max_spice ?? 5) &&
        [r.name, r.cuisine, d.name].some((s) =>
          s.toLowerCase().includes(f.query?.toLowerCase() ?? ""),
        ),
    )
    .map((d) => timed(d, r, p))
    .filter((d) => d.eta_minutes <= (f.max_eta_minutes ?? Infinity))
    .sort((a, b) => b.rating - a.rating || a.price - b.price);
  return {
    ...r,
    distance_km: +km(r, p).toFixed(2),
    eta_minutes: list.length ? Math.min(...list.map((d) => d.eta_minutes)) : 0,
    dishes: list,
  };
}
function basket(u) {
  const p = u.profile,
    items = [],
    ids = new Set();
  for (const [id, quantity] of Object.entries(u.cart)) {
    const d = dishes.find((d) => d.id === id);
    check(d, "Unknown dish");
    const r = restaurants.find((r) => r.id === d.restaurant_id);
    check(r.city === p.city, "Outside delivery area");
    check(r.is_open, "Restaurant closed");
    check(allowed(d, p.diet), "Diet conflict");
    check(fits(d, p), "Allergen conflict");
    ids.add(r.name);
    check(ids.size === 1, "Choose one restaurant per cart");
    items.push({ ...timed(d, r, p), quantity });
  }
  const total = items.reduce((s, d) => s + d.price * d.quantity, 0);
  check(
    total <= p.budget,
    "Above your budget of ₹" +
      p.budget +
      (total > 2000
        ? " and ₹2,000. Review your budget before double confirmation."
        : ""),
  );
  return {
    items,
    total,
    restaurant: [...ids][0] ?? "",
    budget: p.budget,
    eta_minutes: Math.max(0, ...items.map((d) => d.eta_minutes)),
    address: p.address,
    city: p.city,
  };
}
export function status(o, now = Date.now()) {
  return {
    ...o,
    status:
      o.status === "CANCELLED"
        ? o.status
        : ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"][
            Math.min(4, Math.max(0, Math.floor((now - o.created_at) / 30000)))
          ],
  };
}
function find(u, a) {
  const o = a.order_id
    ? u.orders.find((o) => o.order_id === a.order_id)
    : u.orders[0];
  check(o, "Order not found");
  return o;
}
function tool(description, input, output, run) {
  return {
    description,
    inputSchema: z.strictObject(input),
    outputSchema: output,
    run,
  };
}
export const registry = {
  search_restaurants: tool(
    "Open restaurants in profile city. Filters intersect with profile. Price per dish in INR. Rating is restaurant rating. Spice bounds are inclusive, from 0 (no spice) to 5.",
    filters,
    z.object({ restaurants: z.array(restaurant) }),
    (u, a) => ({
      restaurants: restaurants
        .filter(
          (r) =>
            r.city === u.profile.city &&
            r.is_open &&
            (!a.restaurant_id || a.restaurant_id === r.id) &&
            r.rating >= (a.min_rating ?? 0) &&
            r.cuisine.toLowerCase().includes(a.cuisine?.toLowerCase() ?? ""),
        )
        .map((r) => menu(u.profile, r, a))
        .filter((r) => r.dishes.length)
        .sort((a, b) => b.rating - a.rating),
    }),
  ),
  get_menu: tool(
    "Profile-compatible menu. Check is_open.",
    { restaurant_id: rid },
    restaurant,
    (u, a) =>
      menu(
        u.profile,
        restaurants.find((r) => r.id === a.restaurant_id),
        {},
      ),
  ),
  view_cart: tool("Current basket and total in rupees", {}, cart, basket),
  add_to_cart: tool(
    "Add quantity. Use mode set and quantity 0 to remove an existing line. For an atomic swap supply replace_dish_id and a positive quantity.",
    {
      dish_id: did,
      quantity: z.int().min(0).max(50).default(1),
      mode: z.enum(["add", "set"]).default("add"),
      replace_dish_id: did.optional(),
    },
    cart,
    (u, a) => {
      // A removal targets only dish_id. Validate both operations before mutating.
      if (a.quantity === 0) {
        check(
          a.mode === "set" && !a.replace_dish_id,
          "A swap requires a positive quantity. Use set with no replacement to remove.",
        );
        check(u.cart[a.dish_id], "Missing cart item");
      }
      if (a.replace_dish_id) {
        check(u.cart[a.replace_dish_id], "Missing swap item");
        delete u.cart[a.replace_dish_id];
      }
      const n = (a.mode === "set" ? 0 : (u.cart[a.dish_id] ?? 0)) + a.quantity;
      check(n <= 50, "Invalid quantity");
      if (n) u.cart[a.dish_id] = n;
      else delete u.cart[a.dish_id];
      u.preview = null;
      return basket(u);
    },
  ),
  preview_order: tool(
    "Show user the returned cart. Ask for explicit yes. Expires in 5 minutes.",
    {},
    cart.extend({
      confirmation_id: str,
      expires_at: num,
      requires_second_confirmation: z.boolean(),
    }),
    (u) => {
      let c = basket(u);
      check(c.total, "Cart empty");
      u.preview = {
        confirmation_id: crypto.randomUUID(),
        expires_at: Date.now() + 300000,
        requires_second_confirmation: c.total > 2000,
      };
      return { ...c, ...u.preview };
    },
  ),
  place_order: tool(
    "Only after yes. If needs_confirmation, ask again and use rotated confirmation_id.",
    { confirmation_id: str },
    z.object({
      needs_confirmation: z.boolean(),
      confirmation_id: str.optional(),
      order: order.optional(),
      total: num,
    }),
    (u, a) => {
      const p = u.preview;
      check(
        p &&
          p.confirmation_id === a.confirmation_id &&
          p.expires_at > Date.now(),
        "Preview invalid or expired",
      );
      const c = basket(u);
      if (p.requires_second_confirmation) {
        p.requires_second_confirmation = false;
        p.confirmation_id = crypto.randomUUID();
        return {
          needs_confirmation: true,
          total: c.total,
          confirmation_id: p.confirmation_id,
        };
      }
      const o = {
        ...c,
        order_id: crypto.randomUUID(),
        status: "PLACED",
        created_at: Date.now(),
      };
      u.orders.unshift(o);
      u.cart = {};
      u.preview = null;
      return { needs_confirmation: false, order: o, total: c.total };
    },
  ),
  track_order: tool(
    "Track by id or latest order",
    { order_id: str.optional() },
    order,
    (u, a) => status(find(u, a)),
  ),
  cancel_order: tool(
    "Cancel before preparation",
    { order_id: str.optional() },
    order,
    (u, a) => {
      const o = find(u, a);
      check(
        ["PLACED", "ACCEPTED"].includes(status(o).status),
        "Cancellation window closed",
      );
      o.status = "CANCELLED";
      return o;
    },
  ),
};
