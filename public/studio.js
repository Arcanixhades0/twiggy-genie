export function setup({ api, token, me, refresh, say, el, button, stop }) {
  const $ = (id) => document.getElementById(id),
    dialog = $("studio"),
    panel = $("panel");
  const warn = (e) => ($("warning").textContent = e.message);
  function action(title, fn, cls = "") {
    return button(
      title,
      async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        $("warning").textContent = "";
        try {
          await fn();
        } catch (e) {
          warn(e);
        } finally {
          b.disabled = false;
        }
      },
      cls,
    );
  }
  function field(label, value, type = "text") {
    const input = el("input", "");
    input.type = type;
    input.value = value ?? "";
    const wrapper = el("label", label);
    wrapper.append(input);
    panel.append(wrapper);
    return input;
  }
  const heading = (t) => panel.append(el("h3", t));
  const note = (t) => panel.append(el("p", t));
  const save = async (changes) => {
    await api("settings", changes);
    await refresh();
    $("warning").textContent = "Saved";
  };
  function ask(prompt) {
    dialog.close();
    say(prompt);
  }
  function discover() {
    heading("Try a request");
    for (const t of [
      "Compare three options under ₹300",
      "Build a complete dinner under ₹500",
      "Weather suggestions",
      "Find the highest rated dosa",
      "Something similar to dosa",
      "A meal for movie night",
      "Budget rescue",
      "Undo",
      "Redo",
      "Filter report",
      "Which dishes contain dairy at R001?",
      "How much have I spent this month?",
    ])
      panel.append(action(t, () => ask(t), "chip"));
    heading("Conversation");
    note(
      (me().gemini
        ? "Gemini available for complex requests"
        : "Rule-based mode") +
        " · " +
        (me().gnani ? "Gnani voice configured" : "Browser speech fallback") +
        ". Tap the mic to start continuous ordering and tap again to stop. Use headphones. Voice requests can change your simulated cart and a spoken yes can place an order. Auto uses English for microphone input and detects the language of your message. Select a language for regional speech.",
    );
    note(
      "Complex prompts and translations can be sent to Gemini. With voice enabled, audio and replies can be sent to Gnani. Weather uses city coordinates from Open-Meteo. Use sample addresses.",
    );
    const a = el("a", "Weather data by Open-Meteo");
    a.href = "https://open-meteo.com/";
    a.target = "_blank";
    panel.append(a);
  }
  function memory() {
    const { settings: s, insights: h } = me();
    heading("Taste DNA");
    note(
      h.portions
        ? h.portions +
            " portions · " +
            h.spicy +
            "% spicy. Top foods and cuisines by portions."
        : "Insights appear after simulated delivery.",
    );
    for (const [name, n] of [...h.foods, ...h.cuisines]) {
      const meter = el("progress", "");
      meter.max = h.portions;
      meter.value = n;
      const row = el("div", name + " · " + n, "row");
      row.append(meter);
      panel.append(row);
    }
    const dislikes = field(
      "Dislikes, separated by commas",
      (s.avoid ?? []).join(", "),
    );
    panel.append(
      action(
        "Save dislikes",
        () =>
          save({
            avoid: dislikes.value
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean),
          }),
        "primary",
      ),
      action("Forget tastes and dislikes", async () => {
        await save({ forget: true });
        open("Memory");
      }),
    );
    heading("Spending this month");
    note(
      "₹" +
        h.spend +
        " · " +
        h.orders +
        " delivered orders · ₹" +
        h.average +
        " average · ₹" +
        h.largest +
        " largest" +
        (s.monthly ? " · ₹" + (s.monthly - h.spend) + " remaining" : ""),
    );
    for (const [title, data] of [
      ["Restaurants", h.restaurants],
      ["Busiest dates", h.byDay],
      ["Order times", h.hours],
    ])
      if (data.length)
        note(title + " · " + data.map(([x, n]) => x + " × " + n).join(", "));
    const monthly = field(
      "Monthly target in ₹ (0 disables)",
      s.monthly ?? 0,
      "number",
    );
    panel.append(
      action("Save target", async () => {
        await save({ monthly: Number(monthly.value) });
        open("Memory");
      }),
    );
  }
  function places() {
    const { settings: s, profile: p } = me();
    heading("Delivery location");
    note(
      p.address +
        ", " +
        p.city +
        " · " +
        (p.lat != null ? "Coordinates set" : "Using city centre") +
        ". Switching locations clears your cart.",
    );
    panel.append(
      action("Use my GPS location", async () => {
        const pos = await new Promise((ok, no) =>
          navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000 }),
        );
        await api(
          "profile",
          { ...p, lat: pos.coords.latitude, lng: pos.coords.longitude },
          "PUT",
        );
        location.reload();
      }),
    );
    for (const label of ["Home", "Office"]) {
      const places = s.places ?? [],
        place = places.find((x) => x.label === label);
      heading(label);
      if (place) {
        const { city, address, lat, lng } = place.profile;
        note(address + ", " + city);
        panel.append(
          action("Deliver here", async () => {
            await api("profile", { ...p, city, address, lat, lng }, "PUT");
            location.reload();
          }),
        );
      }
      panel.append(
        action("Save current as " + label, async () => {
          await save({
            places: [
              ...places.filter((x) => x.label !== label),
              { label, profile: p },
            ],
          });
          open("Places");
        }),
      );
    }
    heading("Meal reminder");
    note(
      "Runs while this tab is open. Use IST. Clear the time to turn it off.",
    );
    const time = field("Time", s.reminder, "time"),
      days = field("Weekdays only ", null, "checkbox");
    days.checked = s.weekdays;
    panel.append(
      action(
        "Save reminder",
        async () => {
          await save({ reminder: time.value, weekdays: days.checked });
          if (time.value && window.Notification?.permission === "default")
            await Notification.requestPermission();
        },
        "primary",
      ),
    );
  }
  function audit() {
    heading("Recent activity");
    note("Last 150 operations. Times shown on your device.");
    for (const row of me().audit)
      panel.append(
        el(
          "div",
          new Date(row.at).toLocaleString() +
            " · " +
            row.event +
            (row.order ? " · " + row.order.slice(0, 8) : ""),
          "entry",
        ),
      );
  }
  function lab() {
    heading("Test your own scenario");
    const input = field("Request", "Order something spicy under ₹300");
    const data = el("textarea", "");
    data.value = JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
    });
    const result = el("pre", "");
    result.hidden = true;
    panel.append(
      data,
      action("Test once", async () => {
        const out = await api("scenario", {
          text: input.value,
          profile: JSON.parse(data.value),
        });
        result.hidden = false;
        result.textContent = JSON.stringify(out, null, 2);
      }),
      result,
    );
    heading("Run all 40 sample requests");
    note(
      "Uses isolated test accounts and the deterministic engine with no provider charges. Your cart stays unchanged.",
    );
    panel.append(
      action(
        "Run evaluation",
        async () => {
          const out = el("div", "Running…");
          panel.append(out);
          const { summary: s, rows } = await api("lab", {});
          out.replaceChildren(
            el(
              "strong",
              `Original score ${s.success}/${s.total} · Availability-aware ${s.handled}/${s.total}`,
            ),
            el(
              "p",
              `${s.violations} first-turn violations · ${s.averageCalls} calls per request · ${s.meanMs} ms · $0`,
            ),
            el(
              "p",
              `${s.followups - s.followupFailures}/${s.followups} substitute previews verified. The second score credits a correct response when no eligible match exists. It does not count a substitute as the requested dish.`,
            ),
          );
          for (const r of rows) {
            const d = el("details", "", "entry");
            d.append(
              el(
                "summary",
                r.id +
                  " · " +
                  r.outcome +
                  " · " +
                  (r.audit.accepted ? "Handled" : "Check") +
                  " · " +
                  r.text,
              ),
              el("p", r.audit.reason),
              el(
                "small",
                r.audit.matches === undefined
                  ? "Clarification"
                  : r.audit.matches +
                      " exact matches · " +
                      r.audit.eligible +
                      " eligible menu items",
              ),
              el("p", r.answer),
              el("small", r.ms + " ms · " + r.tools.join(" → ")),
              ...(r.audit.followupTools
                ? [el("p", "After yes · " + r.audit.followupTools.join(" → "))]
                : []),
            );
            out.append(d);
          }
        },
        "primary",
      ),
    );
  }
  let testToken,
    seq = 0;
  async function rpc(method, params = {}) {
    const res = await fetch("/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + testToken,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }),
    });
    if (!res.ok) throw Error("MCP returned " + res.status);
    const payload = await res.json();
    if (payload.error) throw Error(payload.error.message);
    return payload.result;
  }
  function playground() {
    heading("MCP playground");
    note(
      "Create an isolated test profile. Choose a tool, edit its arguments and send a real JSON-RPC request to /mcp. Treat copied configuration as private.",
    );
    const profile = el("textarea", "");
    profile.value = JSON.stringify({
      city: "Bengaluru",
      diet: "veg",
      budget: 500,
      allergens: ["peanut"],
    });
    panel.append(profile);
    const area = el("div", "");
    panel.append(
      action(
        "New test session",
        async () => {
          testToken = (await api("eval/token", JSON.parse(profile.value)))
            .token;
          await rpc("initialize", {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "twiggy-playground", version: "1" },
          });
          const { tools } = await rpc("tools/list");
          const choose = el("select", ""),
            args = el("textarea", ""),
            desc = el("p", ""),
            out = el("pre", "");
          for (const t of tools) choose.append(new Option(t.name, t.name));
          const examples = {
            add_to_cart: { dish_id: "D0001", quantity: 1 },
            get_menu: { restaurant_id: "R001" },
            place_order: { confirmation_id: "copy from preview" },
            search_restaurants: { cuisine: "South Indian", max_price: 350 },
          };
          choose.onchange = () => {
            args.value = JSON.stringify(examples[choose.value] ?? {});
            desc.textContent = tools.find(
              (t) => t.name === choose.value,
            ).description;
          };
          choose.onchange();
          area.replaceChildren(
            choose,
            desc,
            args,
            action(
              "Call tool",
              async () => {
                const r = await rpc("tools/call", {
                  name: choose.value,
                  arguments: JSON.parse(args.value),
                });
                out.textContent = JSON.stringify(
                  r.structuredContent ?? r.content,
                  null,
                  2,
                );
                if (r.structuredContent?.confirmation_id)
                  examples.place_order.confirmation_id =
                    r.structuredContent.confirmation_id;
              },
              "primary",
            ),
            action("Copy private client config", () =>
              navigator.clipboard.writeText(
                JSON.stringify({
                  mcpServers: {
                    twiggy: {
                      type: "http",
                      url: location.origin + "/mcp",
                      headers: { Authorization: "Bearer " + testToken },
                    },
                  },
                }),
              ),
            ),
            out,
          );
        },
        "primary",
      ),
      area,
    );
  }
  const views = {
    Discover: discover,
    Memory: memory,
    Places: places,
    History: audit,
    Evaluations: lab,
    MCP: playground,
  };
  function open(name) {
    panel.replaceChildren();
    $("warning").textContent = "";
    for (const b of $("tabs").children)
      b.classList.toggle("primary", b.textContent === name);
    views[name]();
  }
  for (const name in views) $("tabs").append(action(name, () => open(name)));
  $("hub").onclick = async () => {
    stop();
    await refresh();
    open("Discover");
    dialog.showModal();
  };
  $("dismiss").onclick = () => dialog.close();
}
