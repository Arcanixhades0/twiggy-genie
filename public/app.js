import {
  startDesign,
  preferences,
  itemImage,
  drawTracking,
  formatAnswer,
  disposeCards,
} from "../ui/experience.jsx";
import { speech } from "./speech.js";
import { setup } from "./studio.js";
let current = {};
const talking = speech({
  say,
  token: () => token,
  enabled: () => current.gnani,
  busy: () => busy,
  notice: (msg) => append(el("p", msg)),
});
const $ = (id) => document.getElementById(id);
const guest = {
  diet: "veg",
  allergens: ["peanut"],
  city: "Bengaluru",
  budget: 1000,
};
let token = sessionStorage.token,
  profile,
  busy = false,
  sound = false,
  latest;
function el(tag, text, cls = "") {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
}
function button(label, action, cls) {
  let b = el("button", label, cls);
  b.onclick = action;
  return b;
}
async function api(path, body, method = body ? "POST" : "GET") {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (r.status === 401) {
    sessionStorage.clear();
    throw Error("Session expired. Reload to start again.");
  }
  if (!r.ok) throw Error((await r.json()).error || "Please retry");
  return r.headers.get("content-type").includes("event-stream")
    ? r
    : await r.json();
}
async function stream(res, onData) {
  let buffer = "";
  for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buffer + part).split("\n\n");
    buffer = lines.pop();
    for (const line of lines)
      if (line.startsWith("data: ")) onData(JSON.parse(line.slice(6)));
  }
}
function append(n) {
  $("welcome").hidden = true;
  $("log").append(n);
  bottom();
}
function bottom() {
  $("scroll").scrollTop = $("scroll").scrollHeight;
}
function orders(list) {
  const o = list[0];
  if (!o) return;
  const label =
    o.status.replaceAll("_", " ") + " · " + o.restaurant + " · ₹" + o.total;
  drawTracking(o, say);
  if (latest && latest !== label) append(el("div", label, "live"));
  latest = label;
}
function render(cart) {
  const box = $("basket"),
    bill = $("bill");
  box.replaceChildren();
  bill.replaceChildren();
  $("count").textContent = cart.items.reduce((n, d) => n + d.quantity, 0);
  $("mobileCount").textContent = $("count").textContent;
  $("clear").hidden = !cart.total;
  if (!cart.total) {
    box.innerHTML =
      '<div class="empty"><img src="/tote.svg" alt=""><strong>Your cart is empty</strong><p>Add a dish from chat or the menu.</p><button type="button">Browse menu</button></div>';
    box.querySelector("button").onclick = () => $("browse").click();
    return;
  }
  box.append(el("strong", cart.restaurant));
  for (const d of cart.items) {
    const tile = el("div", "", "dish");
    const picture = el("img", "");
    picture.alt = "";
    picture.src = itemImage(d.name);
    tile.append(
      picture,
      el("strong", d.name),
      el("small", d.veg_type + " · spice " + d.spice_level + "/5"),
    );
    const row = el("div", "", "row");
    row.append(
      button("−", () => editItem(d, -1)),
      el("b", d.quantity),
      button("+", () => editItem(d, 1)),
      el("strong", "₹" + d.quantity * d.price),
    );
    box.append(
      tile,
      row,
      el("small", "Listed allergens · " + (d.allergens.join(", ") || "None")),
    );
  }
  bill.append(
    el("strong", "Total ₹" + cart.total + " · " + cart.eta_minutes + " min"),
    button("Review order", () => say("Preview"), "primary wide"),
  );
}
async function editItem(d, n) {
  if (busy) return;
  $("log")
    .querySelectorAll(".actions")
    .forEach((b) => b.remove());
  try {
    render(
      await api("tools/add_to_cart", {
        dish_id: d.id,
        mode: "set",
        quantity: d.quantity + n,
      }),
    );
    if (d.quantity + n) await say("Preview");
  } catch (e) {
    append(el("p", e.message));
  }
}
async function refresh() {
  const me = await api("me");
  current = me;
  profile = me.profile;
  $("cityName").textContent = profile.city;
  $("accountText").textContent = sessionStorage.member ? "Sign out" : "Sign in";
  preferences(profile);
  render(me.cart);
  if (me.cart.total) {
    $("bill").append(
      el(
        "div",
        "✓ " +
          {
            veg: "Vegetarian",
            eggetarian: "Eggetarian",
            jain: "Jain",
            nonveg: "Non-vegetarian",
          }[profile.diet] +
          " · Listed allergens checked · ₹" +
          (profile.budget - me.cart.total) +
          " left",
        "live",
      ),
    );
    if (me.expires) $("bill").append(el("small", "", "timer"));
  }
  orders(me.orders);
}
async function say(text) {
  if (busy || !text.trim()) return;
  talking.dismissFailure();
  busy = true;
  talking.silence();
  let translation = "",
    language = "en";
  lockConversation(true);
  $("log")
    .querySelectorAll(".actions")
    .forEach((b) => b.remove());
  $("chat").querySelector("input").value = "";
  append(el("div", text, "me"));
  document.querySelectorAll("#log .pick").forEach((b) => (b.disabled = true));
  const thinking = el("div", "Thinking…", "thinking");
  append(thinking);
  const activity = el("details", "", "activity"),
    status = el("summary", "Checking options…");
  activity.append(status);
  let steps = 0,
    engine = "",
    blocked = false;
  const answer = el("div", "", "reply");
  try {
    await stream(
      await api("chat", { text, language: $("language").value }),
      (event) => {
        if (event.engine) {
          language = event.lang;
          engine = event.engine;
        }
        if (event.blocked) blocked = true;
        if (event.translated) {
          translation = event.translated;
          append(el("div", translation, "reply"));
        }
        if (event.tool) {
          const trace = el("details", "", "trace");
          const labels = {
            view_cart: "Checked cart",
            search_restaurants: "Searched restaurants",
            get_menu: "Read menu",
            add_to_cart: "Updated cart",
            preview_order: "Prepared preview",
            place_order: "Processed confirmation",
            track_order: "Checked delivery",
            cancel_order: "Cancelled order",
          };
          trace.append(
            el(
              "summary",
              "✓ " + (labels[event.tool] ?? event.tool) + " · " + event.summary,
            ),
            el("div", event.tool + " " + JSON.stringify(event.args)),
          );
          if (!activity.isConnected) append(activity);
          activity.append(trace);
          steps++;
          status.textContent =
            steps +
            " tool " +
            (steps === 1 ? "call" : "calls") +
            " · " +
            engine;
          bottom();
        }
        if (event.chunk) {
          thinking.remove();
          if (!answer.isConnected) append(answer);
          answer.textContent += event.chunk;
          bottom();
        }
      },
    );
    talking.speak(
      translation || answer.textContent,
      translation ? language : "en",
    );
    await refresh();
    const plain = answer.textContent;
    formatAnswer(answer, plain, current, say);
    if (current.expires && plain.includes("“yes”")) {
      const yes = button(
        "Yes, confirm",
        () => {
          yes.remove();
          say("yes");
        },
        "primary",
      );
      const actions = el("div", "", "actions");
      actions.append(
        yes,
        button("Not yet", () => say("no")),
      );
      append(actions);
    }
  } catch (e) {
    append(el("p", e.message));
  } finally {
    thinking.remove();
    if (blocked)
      status.textContent = "Request blocked · " + steps + " completed steps";
    else if (steps)
      status.textContent =
        steps +
        " tool " +
        (steps === 1 ? "call" : "calls") +
        " · " +
        (engine === "Rules" ? "Built-in rules" : engine);
    busy = false;
    lockConversation(false);
    if ($("voiceStage").hidden)
      $("chat").querySelector("input").focus({ preventScroll: true });
  }
}
function lockConversation(value) {
  for (const n of document.querySelectorAll("#chat,#scroll,aside,.chatbar"))
    n.inert = value;
}
$("chat").onsubmit = (e) => {
  e.preventDefault();
  say(e.target.querySelector("input").value);
};
startDesign(say);
$("cartJump").onclick = () =>
  document.querySelector("aside").scrollIntoView({ block: "start" });
$("reset").onclick = async () => {
  if (busy) return;
  talking.stop();
  await api("reset", {});
  disposeCards();
  $("log").replaceChildren();
  $("welcome").hidden = false;
};
$("clear").onclick = () => say("clear cart");
function modal(id, title) {
  if (!$("voiceStage").hidden) talking.stop();
  $("modal").querySelector("h2").textContent = title;
  for (const n of ["auth", "prefs", "connect", "menus"]) $(n).hidden = n !== id;
  $("error").textContent = "";
  $("modal").showModal();
}
$("close").onclick = () => $("modal").close();
$("browse").onclick = async () => {
  modal("menus", "Open in " + profile.city);
  $("filter").value = "";
  $("results").textContent = "Checking menus…";
  try {
    const { restaurants } = await api("tools/search_restaurants", {});
    function list() {
      const query = $("filter").value.toLowerCase();
      $("results").replaceChildren();
      for (const r of restaurants) {
        const dishes = r.dishes.filter((d) =>
          [r.cuisine, r.name, d.name].join(" ").toLowerCase().includes(query),
        );
        if (!dishes.length) continue;
        const details = el("details", "");
        const image = el("img", "");
        image.src = itemImage(r.cuisine);
        image.alt = "";
        details.open = !!query;
        details.append(
          el("summary", r.name + " · ★ " + r.rating + " · " + r.cuisine),
        );
        details.firstChild.prepend(image);
        for (const d of dishes) {
          const line = el("div", "", "row");
          line.append(
            el(
              "span",
              d.name + " · ₹" + d.price + " · " + d.eta_minutes + " min",
            ),
            button("Add", () => {
              $("modal").close();
              say("Add " + d.id + " " + d.name);
            }),
          );
          details.append(
            line,
            el(
              "small",
              d.veg_type +
                " · spice " +
                d.spice_level +
                "/5 · allergens: " +
                (d.allergens.join(", ") || "none listed"),
            ),
          );
        }
        $("results").append(details);
      }
      if (!$("results").childElementCount)
        $("results").textContent = "No matching dishes.";
    }
    $("filter").oninput = list;
    list();
  } catch (e) {
    $("error").textContent = e.message;
  }
};
$("account").onclick = async () => {
  if (!sessionStorage.member) return modal("auth", "Your account");
  await api("logout", {});
  sessionStorage.clear();
  location.reload();
};
$("auth").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const result = await api(e.submitter.value, {
      ...Object.fromEntries(new FormData(e.target)),
      profile,
    });
    sessionStorage.token = result.token;
    sessionStorage.member = "1";
    location.reload();
  } catch (e) {
    $("error").textContent = e.message;
  }
};
const prefs = $("prefs");
for (const a of [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "soy",
  "shellfish",
  "gluten",
]) {
  const label = el("label", a.replace("_", " "));
  const cb = el("input", "");
  cb.type = "checkbox";
  cb.name = "allergens";
  cb.value = a;
  label.prepend(cb);
  prefs.querySelector("fieldset").append(label);
}
$("city").onclick = $("edit").onclick = () => {
  prefs.reset();
  for (const field of prefs.elements)
    if (field.type === "checkbox")
      field.checked = profile.allergens.includes(field.value);
    else if (field.name) field.value = profile[field.name] ?? "";
  modal("prefs", "Food preferences");
};
prefs.onsubmit = async (e) => {
  e.preventDefault();
  const data = new FormData(prefs),
    p = Object.fromEntries(data);
  p.allergens = data.getAll("allergens");
  for (const k of ["lat", "lng", "budget"])
    if (p[k]) p[k] = Number(p[k]);
    else delete p[k];
  try {
    await api("profile", p, "PUT");
    location.reload();
  } catch (e) {
    $("error").textContent = e.message;
  }
};
$("token").onclick = () => {
  modal("connect", "Connect MCP");
  $("connect").querySelector("code").textContent = location.origin + "/mcp";
};
$("connect").querySelector("button").onclick = async (e) => {
  await navigator.clipboard.writeText(token);
  e.target.textContent = "Copied";
};
setup({
  api,
  token: () => token,
  me: () => current,
  refresh,
  say,
  el,
  button,
  append,
  stop: talking.stop,
});
let reminded = "";
setInterval(() => {
  const time = document.querySelector(".timer");
  if (time && current.expires) {
    const left = Math.max(0, Math.ceil((current.expires - Date.now()) / 1000));
    time.textContent = left
      ? "Review expires in " +
        Math.floor(left / 60) +
        ":" +
        String(left % 60).padStart(2, "0")
      : "Expired · review again";
    if (!left)
      $("log")
        .querySelectorAll(".actions")
        .forEach((b) => b.remove());
  }
  const now = new Date(Date.now() + 19800000),
    stamp = now.toISOString().slice(0, 16);
  const s = current.settings;
  if (
    s?.reminder === stamp.slice(-5) &&
    reminded !== stamp &&
    (!s.weekdays || ![0, 6].includes(now.getUTCDay()))
  ) {
    reminded = stamp;
    append(
      el(
        "div",
        "Meal reminder · Ask for three options when you’re ready.",
        "live",
      ),
    );
    if (window.Notification?.permission === "granted")
      new Notification("Twiggy · Time to plan a meal");
  }
}, 1000);
async function start() {
  if (!token)
    sessionStorage.token = token = (await api("eval/token", guest)).token;
  await refresh();
  while (true) {
    try {
      await stream(await api("events"), (e) => orders(e.orders));
    } catch (e) {
      if (!sessionStorage.token) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
start().catch((e) => append(el("p", e.message)));
