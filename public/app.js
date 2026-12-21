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
  $("tracking").replaceChildren(
    el("strong", "Latest order"),
    el("div", label, "live"),
    button("Order again", () => say("My usual")),
  );
  if (["PLACED", "ACCEPTED"].includes(o.status))
    $("tracking").append(button("Cancel order", () => say("Cancel order")));
  if (latest && latest !== label) append(el("div", label, "live"));
  latest = label;
}
function render(cart) {
  const box = $("basket"),
    bill = $("bill");
  box.replaceChildren();
  bill.replaceChildren();
  $("count").textContent = cart.items.reduce((n, d) => n + d.quantity, 0);
  $("clear").hidden = !cart.total;
  if (!cart.total) {
    box.innerHTML =
      '<div class="empty"><svg viewBox="0 0 40 40" fill="none" stroke="#ec562b" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13h28l-2 22H8zM14 16V9a6 6 0 0112 0v7M15 23q5 7 10 0"/></svg><strong>Nothing in the bag yet</strong><p>Ask Genie to add a dish.</p></div>';
    return;
  }
  box.append(el("strong", cart.restaurant));
  for (const d of cart.items) {
    const row = el("div", "", "row");
    row.append(
      button("−", () => editItem(d, -1)),
      el("b", d.quantity),
      button("+", () => editItem(d, 1)),
      el("strong", "₹" + d.quantity * d.price),
    );
    box.append(
      el("p", d.name + " · " + d.veg_type + " · spice " + d.spice_level + "/5"),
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
    .querySelectorAll(".primary")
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
  profile = me.profile;
  $("city").textContent = profile.city + " ▾";
  $("account").textContent = sessionStorage.member ? "Sign out" : "Sign in";
  $("details").replaceChildren(
    ...[
      profile.diet === "veg" ? "🟢 Vegetarian" : profile.diet,
      ...profile.allergens.map((a) => "No " + a.replace("_", " ")),
      "₹" + profile.budget + " limit",
      profile.address,
    ].map((x) => el("span", x)),
  );
  render(me.cart);
  orders(me.orders);
}
async function say(text) {
  if (busy || !text.trim()) return;
  busy = true;
  document.querySelector("main").inert = true;
  $("log")
    .querySelectorAll(".primary")
    .forEach((b) => b.remove());
  $("chat").querySelector("input").value = "";
  append(el("div", text, "me"));
  const answer = el("div", "", "reply");
  try {
    await stream(await api("chat", { text }), (event) => {
      if (event.tool) {
        const trace = el("details", "", "trace");
        trace.append(
          el("summary", "✓ " + event.tool + " · " + event.summary),
          el("div", JSON.stringify(event.args)),
        );
        append(trace);
      }
      if (event.chunk) {
        if (!answer.isConnected) append(answer);
        answer.textContent += event.chunk;
        bottom();
      }
    });
    if (sound)
      speechSynthesis.speak(new SpeechSynthesisUtterance(answer.textContent));
    if (answer.textContent.includes("“yes”")) {
      const yes = button(
        "Yes, confirm",
        () => {
          yes.remove();
          say("yes");
        },
        "primary",
      );
      append(yes);
    }
    await refresh();
  } catch (e) {
    append(el("p", e.message));
  } finally {
    busy = false;
    document.querySelector("main").inert = false;
    $("chat").querySelector("input").focus();
  }
}
$("chat").onsubmit = (e) => {
  e.preventDefault();
  say(e.target.querySelector("input").value);
};
for (const b of document.querySelectorAll("[data-text]"))
  b.onclick = () => say(b.dataset.text);
$("reset").onclick = async () => {
  if (busy) return;
  await api("reset", {});
  $("log").replaceChildren();
  $("welcome").hidden = false;
};
$("clear").onclick = () => say("clear cart");
function modal(id, title) {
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
        details.open = !!query;
        details.append(
          el("summary", r.name + " · ★ " + r.rating + " · " + r.cuisine),
        );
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
$("voice").onclick = () => {
  sound = !sound;
  $("voice").textContent = sound ? "Sound on" : "Sound off";
  if (!sound) speechSynthesis.cancel();
};
$("mic").onclick = () => {
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition)
    return append(el("p", "Dictation unavailable in this browser."));
  const r = new Recognition();
  r.lang = "en-IN";
  r.onresult = (e) => {
    $("chat").querySelector("input").value = e.results[0][0].transcript;
  };
  r.onerror = () =>
    append(el("p", "Dictation stopped. Check microphone access."));
  r.start();
};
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
