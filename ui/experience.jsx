import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "@fontsource-variable/plus-jakarta-sans/index.css";
import {
  MapPin,
  ChevronDown,
  UserRound,
  LayoutGrid,
  Sparkles,
  Volume2,
  VolumeX,
  SquarePen,
  ShoppingBag,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowUp,
  Utensils,
  Plug,
  ShieldCheck,
  Leaf,
  Wallet,
  Ban,
  Languages,
  Clock3,
  Check,
  PackageCheck,
  Bike,
  ChefHat,
  CircleCheck,
} from "lucide-react";
import FadeContent from "./FadeContent";
import ShinyText from "./ShinyText";
import SpotlightCard from "./SpotlightCard";
import Dither from "./Dither";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const roots = new Map();
const prompts = [
  [
    "hot_pepper",
    "Spicy under ₹300",
    "Something spicy under ₹300 in 30 minutes",
    "#fff0e9",
    "#ff8851",
  ],
  [
    "green_salad",
    "Something light",
    "Get me a light lunch",
    "#eaf8eb",
    "#74d994",
  ],
  ["ice_cream", "A sweet treat", "A dessert under ₹200", "#fff0f5", "#ff90c3"],
  [
    "magic_wand",
    "Surprise me",
    "Recommend a meal for me",
    "#f1ebff",
    "#9662ff",
  ],
];
const icons = {
  MapPin,
  ChevronDown,
  UserRound,
  LayoutGrid,
  Sparkles,
  Volume2,
  VolumeX,
  SquarePen,
  ShoppingBag,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowUp,
  Utensils,
  Plug,
  ShieldCheck,
  Languages,
  Clock3,
};
function mount(id, content) {
  const node = document.getElementById(id);
  if (!roots.has(id)) roots.set(id, createRoot(node));
  roots.get(id).render(content);
}
export function startDesign(say) {
  flushSync(() => {
    for (const node of document.querySelectorAll("[data-icon]")) {
      const Icon = icons[node.dataset.icon];
      createRoot(node).render(
        <Icon size={Number(node.dataset.size || 18)} strokeWidth={1.85} />,
      );
    }
    mount(
      "welcome",
      <>
        <div className="atmosphere" aria-hidden="true">
          {!reduce && (
            <Dither
              backgroundColor="#ffffff"
              waveColor="#ac84ff"
              colorNum={4}
              waveSpeed={0.028}
              pixelSize={2}
              dpr={1}
              mouseEffect="ripple"
              ditherMode="halftone"
              intro={false}
            />
          )}
        </div>
        <FadeContent
          trigger="mount"
          duration={reduce ? 0.01 : 0.62}
          initialOpacity={0.8}
          className="greeting"
        >
          <img src="/genie.svg" className="genie" alt="Genie waving hello" />
          <h1>
            What are you{" "}
            <ShinyText
              color="#7c40ee"
              shineColor="#b578ff"
              text="craving?"
              speed={2.6}
              delay={2.8}
              disabled={reduce}
            />
          </h1>
          <p>Tell me your tastes, budget and timing. I’ll find your match.</p>
        </FadeContent>
        <FadeContent
          trigger="mount"
          duration={reduce ? 0.01 : 0.65}
          initialOpacity={0.8}
          className="suggestions"
        >
          <div id="prompts">
            {prompts.map(([icon, label, text, bg, color]) => (
              <SpotlightCard
                theme="light"
                spotlightColor={color}
                intensity={0.75}
                key={icon}
                style={{ backgroundColor: bg }}
              >
                <button onClick={() => say(text)} data-text={text}>
                  <img src={"/" + icon + ".png"} alt="" />
                  <ArrowUpRight size={17} />
                  {label}
                </button>
              </SpotlightCard>
            ))}
          </div>
        </FadeContent>
      </>,
    );
  });
}
export function preferences(p) {
  const rows = [
    [
      Leaf,
      "Diet",
      {
        veg: "Vegetarian",
        nonveg: "Non-vegetarian",
        eggetarian: "Eggetarian",
        jain: "Jain",
      }[p.diet],
    ],
    [
      Ban,
      "Avoid",
      p.allergens.map((a) => a.replace("_", " ")).join(", ") || "None",
    ],
    [Wallet, "Budget", "₹" + p.budget],
    [MapPin, "Deliver to", p.address],
  ];
  mount(
    "details",
    <FadeContent
      trigger="scroll"
      duration={0.5}
      initialOpacity={0.85}
      stagger={0.055}
    >
      {rows.map(([Icon, label, value]) => (
        <div className="preference" key={label}>
          <Icon size={17} />
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </FadeContent>,
  );
}
export function itemImage(d) {
  const name = d.toLowerCase();
  return (
    "/" +
    (/prawn|crab|fish/.test(name)
      ? "shrimp"
      : /dessert|custard|brownie|chikki|jamun|rasmalai/.test(name)
        ? "shortcake"
        : /noodle|manchurian|chinese|kung pao/.test(name)
          ? "steaming_bowl"
          : /salad|sprout|healthy/.test(name)
            ? "green_salad"
            : /dosa|idli|sambar|upma|south indian/.test(name)
              ? "bowl_with_spoon"
              : /pav|puri|roll|street food/.test(name)
                ? "taco"
                : /biryani|rice/.test(name)
                  ? "curry_rice"
                  : /thali/.test(name)
                    ? "bento_box"
                    : /dal|curry/.test(name)
                      ? "pot_of_food"
                      : "shallow_pan_of_food") +
    ".png"
  );
}
export function drawTracking(o, say) {
  const states = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  const index = states.indexOf(o.status);
  mount(
    "tracking",
    <div className="order">
      <strong>Latest order</strong>
      <p>
        {o.restaurant} · ₹{o.total}
      </p>
      {index >= 0 && (
        <div className="steps">
          {[Check, PackageCheck, ChefHat, Bike, CircleCheck].map((Icon, i) => (
            <span
              title={states[i]}
              key={i}
              className={i <= index ? "done" : ""}
            >
              <Icon size={15} />
            </span>
          ))}
        </div>
      )}
      <div className="live">{o.status.toLowerCase().replaceAll("_", " ")}</div>
      <button onClick={() => say("My usual")}>Order again</button>
      {index >= 0 && index < 2 && (
        <button onClick={() => say("Cancel order")}>Cancel order</button>
      )}
    </div>,
  );
}

const cards = new Set();
export function disposeCards() {
  for (const root of cards) root.unmount();
  cards.clear();
}
export function formatAnswer(node, plain, me, say) {
  const { cart, expires } = me;
  let content;
  if (expires && plain.includes("Place this order?") && cart.total) {
    const notice = plain.split("\n").slice(0, -1).join("\n");
    content = (
      <>
        {notice && <p>{notice}</p>}
        <div className="receipt">
          <div className="receiptTop">
            <strong>{cart.restaurant}</strong>
            <span>
              <Clock3 size={15} />
              {cart.eta_minutes} min
            </span>
          </div>
          {cart.items.map((d) => (
            <div key={d.id} className="receiptItem">
              <img alt="" src={itemImage(d.name)} />
              <div>
                <strong>
                  {d.quantity} × {d.name}
                </strong>
                <small>
                  {d.veg_type} · Spice {d.spice_level}/5 · Listed allergens:{" "}
                  {d.allergens.join(", ") || "none"}
                </small>
              </div>
              <b>₹{d.quantity * d.price}</b>
            </div>
          ))}
          <div className="receiptEnd">
            <span>
              <MapPin size={15} />
              {cart.address}, {cart.city}
            </span>
            <strong>₹{cart.total}</strong>
          </div>
        </div>
        {cart.total > 2000 ? "Above ₹2,000. I’ll ask twice. " : ""}Place this
        order? Say “yes” to confirm.
      </>
    );
  } else {
    const lines = plain.split("\n");
    const first = lines.findIndex((l) => l.startsWith("1. Best match · "));
    if (first < 0) return;
    const choices = lines.slice(first, first + 3).map((l) => l.split(" · "));
    if (choices.length !== 3 || !choices.every((row) => row.length === 6))
      return;
    content = (
      <>
        {lines.slice(0, first).join("\n")}
        <div className="picks">
          {choices.map(([mode, name, price, eta, rating, kitchen], i) => (
            <button
              className="pick"
              key={mode}
              onClick={() => say(["First", "Second", "Third"][i])}
            >
              <span>
                {mode}
                <ArrowUpRight size={16} />
              </span>
              <img src={itemImage(name)} alt="" />
              <strong>{name}</strong>
              <small>{kitchen}</small>
              <b>
                {price} · {eta}
              </b>
              <small>{rating}</small>
            </button>
          ))}
        </div>
        {lines.slice(first + 3).join("\n")}
      </>
    );
  }
  node.classList.add("rich");
  const root = createRoot(node);
  cards.add(root);
  flushSync(() =>
    root.render(
      <FadeContent
        trigger="mount"
        initialOpacity={0.8}
        duration={reduce ? 0.01 : 0.36}
      >
        {content}
      </FadeContent>,
    ),
  );
}
