import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "@fontsource-variable/geist/index.css";
import Orb from "./Orb";
import Magnet from "./Magnet";
import BorderGlow from "./BorderGlow";
import ElectricLogo from "./ElectricLogo";
import CrystalizedBall from "./CrystalizedBall";
import TextType from "./TextType";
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
  X,
  Flame,
  Salad,
  IceCreamBowl,
  Dices,
} from "lucide-react";
import FadeContent from "./FadeContent";
import ShinyText from "./ShinyText";
import SpotlightCard from "./SpotlightCard";
import Heatwave from "./Heatwave";
export const voiceEnergy = { current: 0 };
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const webgl = !!document.createElement("canvas").getContext("webgl2");
function Aura({ voice = false }) {
  return (
    <div className={"aura" + (voice ? " activeAura" : "")}>
      {!webgl || reduce ? (
        <div className="stillOrb" />
      ) : voice ? (
        <CrystalizedBall
          preset="nebula"
          color="#72baff"
          size={0.65}
          particleCount={9500}
          strands={6}
          fill={0.61}
          crackle={0.28}
          flares={0.34}
          glow={0.94}
          speed={0.62}
          intro={false}
          interactive={false}
          energy={voiceEnergy}
        />
      ) : (
        <Orb
          colors={["#9980ff", "#67dbff", "#3552f7"]}
          backgroundColor="#090b10"
          dpr={1.1}
          size={1.02}
          wobble={1.8}
          glow={1.28}
          intro={false}
          speed={0.6}
        />
      )}
    </div>
  );
}
export function voiceMode(open) {
  const stage = document.getElementById("voiceStage");
  stage.hidden = !open;
  document.querySelector("section").classList.toggle("inVoice", open);
  mount("voiceOrb", open ? <Aura voice /> : null);
}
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
  X,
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
    mount(
      "metalMark",
      webgl && !reduce ? (
        <ElectricLogo
          src="/mark.svg"
          color="#eefaff"
          glowColor="#86aaff"
          scale={0.66}
          intensity={1.15}
          glow={1.15}
          thickness={1.1}
          speed={1.35}
          strands={3}
          fill={0.88}
          crackle={0.73}
          arcs={0.7}
          flicker={0.25}
        />
      ) : (
        <img src="/mark.svg" alt="" />
      ),
    );
    for (const node of document.querySelectorAll("[data-icon]")) {
      const Icon = icons[node.dataset.icon];
      createRoot(node).render(
        <Icon size={Number(node.dataset.size || 18)} strokeWidth={1.85} />,
      );
    }
    if (webgl && !reduce)
      mount(
        "heatwave",
        <Heatwave
          colors={["#181539", "#4437ac", "#4581f0", "#8cdfff", "#9963ff"]}
          backgroundColor="#0d1017"
          speed={0.48}
          grain={0.08}
          heat={1.2}
          tilt={-12}
          haze={0.28}
          fill={0.48}
          dpr={1}
          intro={false}
          mouseInteraction={false}
          clickWave={false}
        />,
      );
    mount(
      "welcome",
      <>
        <FadeContent
          trigger="mount"
          duration={reduce ? 0.01 : 0.62}
          initialOpacity={0.8}
          className="greeting"
        >
          <div className="heroOrb" aria-hidden="true">
            <Aura />
          </div>
          <h1>
            What are you{" "}
            <ShinyText
              color="#a4bcff"
              shineColor="#f0e7ff"
              text="craving?"
              speed={2.6}
              delay={2.8}
              disabled={reduce}
            />
          </h1>
          <p>
            {reduce ? (
              "Tell me your tastes, budget and timing."
            ) : (
              <TextType
                text={[
                  "Tell me your tastes, budget and timing.",
                  "Try “Something spicy under ₹300 in 30 minutes.”",
                  "Try “Find a light dinner with no peanuts.”",
                ]}
                pauseDuration={6200}
                typingSpeed={34}
                deletingSpeed={14}
                showCursor={false}
              />
            )}
          </p>
        </FadeContent>
        <FadeContent
          trigger="mount"
          duration={reduce ? 0.01 : 0.65}
          initialOpacity={0.8}
          className="suggestions"
        >
          <div id="prompts">
            {prompts.map(([icon, label, text, bg, color], idx) => {
              const Glyph = [Flame, Salad, IceCreamBowl, Dices][idx];
              return (
                <SpotlightCard
                  theme="dark"
                  spotlightColor={color}
                  intensity={0.18}
                  key={icon}
                  style={{ backgroundColor: "#16181e" }}
                >
                  <button onClick={() => say(text)} data-text={text}>
                    <Magnet
                      padding={30}
                      magnetStrength={5}
                      maxOffset={5}
                      disabled={reduce}
                    >
                      <Glyph color={color} size={25} strokeWidth={1.7} />
                    </Magnet>
                    <ArrowUpRight size={17} />
                    {label}
                  </button>
                </SpotlightCard>
              );
            })}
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
        <BorderGlow
          className="receipt"
          borderRadius={17}
          glowIntensity={0.45}
          glowColor="222 84 70"
          backgroundColor="#151920"
          colors={["#749cff", "#74dadf", "#bb9cff"]}
          fillOpacity={0.12}
        >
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
        </BorderGlow>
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
