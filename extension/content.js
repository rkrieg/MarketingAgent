// Puts Maestro's calls on the matching rows in Meta Ads Manager. Read-only: it only reads the page and draws on top of it.
//
// How rows are found: every campaign and ad set row carries its Meta ID in Meta's own attributes, e.g.
// data-non-int-surface=".../table_row:120252483740590396unit/table_cell:forObjectType(toggle,CAMPAIGN)/...".
// (Meta calls campaigns CAMPAIGN_GROUP and ad sets CAMPAIGN inside the page.) Maestro's calls carry the same IDs.
// The table only draws the rows on screen, so the page is checked again whenever it changes.
(() => {
  if (globalThis.__maestroTags) return;
  globalThis.__maestroTags = true;

  const { el, short, level, money, outcome, day, rating } = globalThis.MaestroShared;
  const ID_ATTRS = ["data-non-int-surface", "data-surface"];

  const state = {
    data: null,
    error: null,
    byId: new Map(),
    rows: new Map(), // id -> row element
    marks: new Map(), // id -> { pill, stripe }
    card: null, // { id, pinned }
    hideTimer: 0,
  };

  // Everything Maestro draws sits in one shadow root, so Ads Manager's styles and ours never mix.
  const host = el("div", { id: "maestro-ext-root" });
  host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000;";
  const root = host.attachShadow({ mode: "open" });
  root.append(el("style", {}, CSS()));
  const layer = el("div", { class: "layer" });
  root.append(layer);
  document.documentElement.append(host);

  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          void chrome.runtime.lastError;
          resolve(response || { error: "Maestro didn't answer. Reload the page." });
        });
      } catch {
        resolve({ error: "The Maestro extension was updated. Reload the page." });
      }
    });
  }

  async function load(force) {
    const data = await send({ type: "today", force });
    state.error = data.error || null;
    state.data = data.error ? null : data;
    state.byId = new Map((state.data?.calls || []).map((call) => [call.id, call]));
    dropMarks();
    scan();
    if (state.card) showCard(state.card.id, state.card.pinned);
  }

  // The row around an ID: the widest box that is still one row tall, inside the frozen left part of the table.
  function rowBox(node) {
    const boxes = [];
    for (let n = node; n && n !== document.body; n = n.parentElement) {
      const r = n.getBoundingClientRect();
      if (r.height > 90) break;
      if (r.height >= 28 && r.width >= 200) boxes.push({ n, w: r.width });
    }
    const inFrozenPart = boxes.filter((b) => b.w <= 900);
    return (inFrozenPart.at(-1) || boxes[0])?.n || null;
  }

  function scan() {
    const found = new Map();
    if (state.byId.size) {
      for (const attr of ID_ATTRS) {
        for (const node of document.querySelectorAll(`[${attr}*="table_row:"]`)) {
          const id = /table_row:(\d{6,25})/.exec(node.getAttribute(attr))?.[1];
          if (!id || found.has(id) || !state.byId.has(id)) continue;
          const row = rowBox(node);
          if (row) found.set(id, row);
        }
      }
    }
    state.rows = found;

    dropMarks([...state.marks.keys()].filter((id) => !found.has(id)));
    for (const id of found.keys()) if (!state.marks.has(id)) state.marks.set(id, makeMark(id));
    place();
  }

  function makeMark(id) {
    const call = state.byId.get(id);
    const pill = el(
      "button",
      {
        class: `pill ${call.action}`,
        title: "Maestro's call. Hover for why.",
        onmouseenter: () => showCard(id, false),
        onmouseleave: hideSoon,
        onclick: (event) => {
          event.preventDefault();
          event.stopPropagation();
          showCard(id, true);
        },
      },
      el("span", { class: "m" }, "M"),
      short(call),
      call.mine ? el("span", { class: "mine" }, rating(call.mine.rating)) : null,
    );
    const stripe = el("div", { class: `stripe ${call.action}` });
    layer.append(stripe, pill);
    return { pill, stripe };
  }

  function dropMarks(ids = [...state.marks.keys()]) {
    for (const id of ids) {
      const mark = state.marks.get(id);
      mark?.pill.remove();
      mark?.stripe.remove();
      state.marks.delete(id);
    }
  }

  // A row counts as on screen when the page at its left edge is that row, and not a header or a scrolled-away part.
  function visible(row, r) {
    if (r.bottom < 0 || r.top > innerHeight || r.width === 0) return false;
    const hit = document.elementFromPoint(Math.max(r.left + 24, 0), r.top + r.height / 2);
    return !!hit && (hit === host || row.contains(hit) || hit.contains(row));
  }

  function place() {
    for (const [id, row] of state.rows) {
      const mark = state.marks.get(id);
      if (!mark) continue;
      const r = row.getBoundingClientRect();
      const show = visible(row, r);
      mark.pill.style.display = mark.stripe.style.display = show ? "" : "none";
      if (!show) continue;
      const right = Math.min(r.right, innerWidth);
      // Meta puts the name in the top half of a row, so the tag sits in the empty bottom half and never covers it.
      // Rows too short for that get the tag in the middle.
      const h = mark.pill.offsetHeight || 18;
      mark.pill.style.top = `${r.height >= 40 ? r.bottom - h - 3 : r.top + (r.height - h) / 2}px`;
      mark.pill.style.left = `${Math.max(r.left, right - mark.pill.offsetWidth - 8)}px`;
      mark.stripe.style.top = `${r.top + 4}px`;
      mark.stripe.style.height = `${r.height - 8}px`;
      mark.stripe.style.left = `${r.left}px`;
    }
    placeCard();
  }

  // ---- The card on hover ----

  function showCard(id, pinned) {
    const call = state.byId.get(id);
    if (!call) return closeCard();
    clearTimeout(state.hideTimer);
    const keepPinned = pinned || (state.card?.id === id && state.card.pinned);
    layer.querySelector(".card")?.remove();
    const card = buildCard(call);
    layer.append(card);
    state.card = { id, pinned: keepPinned, node: card };
    placeCard();
  }

  function hideSoon() {
    clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => {
      const card = state.card;
      if (!card || card.pinned || card.node.matches(":hover") || card.node.contains(root.activeElement)) return;
      closeCard();
    }, 250);
  }

  function closeCard() {
    clearTimeout(state.hideTimer);
    state.card?.node.remove();
    state.card = null;
  }

  function placeCard() {
    const card = state.card;
    if (!card) return;
    const pill = state.marks.get(card.id)?.pill;
    if (!pill || pill.style.display === "none") {
      if (!card.pinned) closeCard();
      return;
    }
    const p = pill.getBoundingClientRect();
    const c = card.node.getBoundingClientRect();
    const below = p.bottom + 8 + c.height < innerHeight;
    card.node.style.top = `${below ? p.bottom + 8 : Math.max(8, p.top - 8 - c.height)}px`;
    card.node.style.left = `${Math.min(Math.max(8, p.left + p.width / 2 - c.width / 2), innerWidth - c.width - 8)}px`;
  }

  function buildCard(call) {
    const data = state.data;
    const status = el("div", { class: "status" });
    const note = el("textarea", {
      rows: 2,
      maxlength: 2000,
      placeholder: "What's wrong? (optional, it helps Maestro learn)",
      value: call.mine?.note || "",
    });
    const noteRow = el(
      "div",
      { class: "note", hidden: call.mine?.rating !== "down" },
      note,
      el("button", { class: "small", onclick: () => rate("down", note.value) }, "Save note"),
    );

    async function rate(value, text) {
      status.textContent = "Saving…";
      const result = await send({ type: "rate", briefId: data.briefId, targetId: call.id, rating: value, note: text ?? null });
      if (result.error) {
        status.textContent = result.error;
        return;
      }
      call.mine = value ? { rating: value, note: value === "down" ? text ?? call.mine?.note ?? null : null } : null;
      status.textContent = value ? "Saved. Maestro learns from it in about a minute." : "Taken back.";
      dropMarks([call.id]);
      scan();
      if (state.card) showCard(call.id, true);
      const fresh = layer.querySelector(".card .status");
      if (fresh) fresh.textContent = status.textContent;
    }

    const vote = (value, label) =>
      el(
        "button",
        {
          class: `vote${call.mine?.rating === value ? " on" : ""}`,
          title: label,
          onclick: () => {
            if (call.mine?.rating === value) return rate(null);
            if (value === "down") noteRow.hidden = false;
            return rate(value, value === "down" ? note.value : null);
          },
        },
        rating(value),
      );

    const others = call.others?.length
      ? el("div", { class: "others" }, call.others.map((o) => `${o.by} ${rating(o.rating)}${o.note ? `: “${o.note}”` : ""}`).join(" · "))
      : null;

    const card = el(
      "div",
      {
        class: "card",
        onmouseenter: () => clearTimeout(state.hideTimer),
        onmouseleave: hideSoon,
      },
      el(
        "div",
        { class: "top" },
        el("span", { class: "chip" }, level(call)),
        el("span", { class: "from" }, `Maestro · ${day(data.day)}`),
        el("button", { class: "x", title: "Close", onclick: closeCard }, "×"),
      ),
      el("div", { class: `line ${call.action}` }, call.line),
      call.budgetFrom != null && call.action !== "kill"
        ? el("div", { class: "budget" }, `Budget ${money(call.budgetFrom)} → ${money(call.budgetTo)} a day`)
        : null,
      el("div", { class: "label" }, "Why"),
      el("p", {}, call.why),
      call.expect ? el("div", { class: "label" }, "What should happen") : null,
      call.expect ? el("p", {}, call.expect) : null,
      call.firstDay ? el("p", { class: "repeat" }, `First called on ${day(call.firstDay)}, still not done.`) : null,
      outcome[call.wasItDone] ? el("p", { class: "repeat" }, `So far: ${outcome[call.wasItDone]}`) : null,
      el("div", { class: "votes" }, el("span", {}, "Right call?"), vote("up", "Good call"), vote("down", "Wrong call")),
      noteRow,
      others,
      status,
      el(
        "div",
        { class: "foot" },
        el(
          "button",
          {
            class: "small",
            onclick: async () => {
              const result = await send({ type: "open", id: call.id });
              if (!result.ok) status.textContent = "Click the Maestro icon in Chrome's toolbar to open the side panel.";
            },
          },
          "Talk to Maestro",
        ),
        data.link ? el("a", { href: data.link, target: "_blank", rel: "noopener" }, "Open the brief") : null,
      ),
      el("div", { class: "fine" }, "Read-only. Maestro never changes anything in Meta."),
    );
    // Keys typed in the card stay in the card, so Ads Manager's shortcuts don't fire.
    for (const type of ["keydown", "keyup", "keypress"]) {
      card.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type === "keydown" && event.key === "Escape") closeCard();
      });
    }
    return card;
  }

  // ---- Keeping up with the page ----

  let scanQueued = false;
  const queueScan = () => {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(() => {
      scanQueued = false;
      scan();
    }, 300);
  };
  let placeQueued = false;
  const queuePlace = () => {
    if (placeQueued) return;
    placeQueued = true;
    requestAnimationFrame(() => {
      placeQueued = false;
      place();
    });
  };

  new MutationObserver((records) => {
    if (records.every((r) => host.contains(r.target) || r.target === host)) return;
    queueScan();
  }).observe(document.body, { childList: true, subtree: true });
  addEventListener("scroll", queuePlace, { capture: true, passive: true });
  addEventListener("resize", queuePlace);
  setInterval(queuePlace, 1000);
  addEventListener("mousedown", (event) => {
    if (state.card?.pinned && !event.composedPath().includes(state.card.node)) closeCard();
  });

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.type === "changed") load(true);
    if (message.type === "whatsFound") {
      reply({
        onAdsManager: true,
        error: state.error,
        day: state.data?.day || null,
        total: state.byId.size,
        found: [...state.rows.keys()],
      });
    }
  });

  load(false);

  function CSS() {
    return `
      :host { all: initial; }
      .layer { font: 13px/1.4 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #12131c; }
      .pill, .stripe, .card { position: fixed; pointer-events: auto; }
      .stripe { width: 3px; border-radius: 3px; pointer-events: none; }
      .pill {
        display: inline-flex; align-items: center; gap: 5px; height: 18px; padding: 0 7px 0 2px;
        border-radius: 9px; border: 1px solid; font-family: inherit; font-size: 11px; font-weight: 600; line-height: 1;
        cursor: pointer; white-space: nowrap; box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
      }
      .pill .m {
        display: inline-grid; place-items: center; width: 14px; height: 14px; border-radius: 7px;
        background: #12131c; color: #fff; font-size: 9px; font-weight: 700;
      }
      .pill .mine { font-size: 11px; }
      .raise { color: #04603f; } .trim { color: #863c05; } .kill { color: #a51717; }
      .pill.raise { background: #ecfdf5; border-color: rgb(5 150 105 / 0.35); }
      .pill.trim { background: #fffbeb; border-color: rgb(217 119 6 / 0.4); }
      .pill.kill { background: #fef2f2; border-color: rgb(220 38 38 / 0.35); }
      .stripe.raise { background: #10b981; } .stripe.trim { background: #f59e0b; } .stripe.kill { background: #ef4444; }
      .card {
        width: 340px; max-height: 70vh; overflow: auto; padding: 12px 14px; border-radius: 12px;
        background: #fff; border: 1px solid rgb(18 19 28 / 0.12); box-shadow: 0 12px 32px rgb(18 19 28 / 0.18);
      }
      .top { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
      .chip { padding: 2px 8px; border-radius: 8px; background: rgb(139 92 246 / 0.13); color: #5b21b6; font-size: 11px; font-weight: 600; }
      .from { color: #8a8d9c; font-size: 12px; flex: 1; }
      .x { border: 0; background: none; font-size: 18px; line-height: 1; color: #8a8d9c; cursor: pointer; padding: 0 2px; }
      .line { font-weight: 700; font-size: 14px; margin-bottom: 2px; }
      .budget { color: #474a59; font-size: 12px; margin-bottom: 4px; }
      .label { margin-top: 8px; color: #8a8d9c; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
      p { margin: 2px 0 0; color: #2e303c; }
      .repeat { color: #474a59; font-size: 12px; margin-top: 6px; }
      .votes { display: flex; align-items: center; gap: 8px; margin-top: 12px; color: #474a59; }
      .votes span { flex: 1; }
      .vote {
        width: 36px; height: 30px; border-radius: 8px; border: 1px solid rgb(18 19 28 / 0.14);
        background: #fff; font-size: 15px; cursor: pointer;
      }
      .vote.on { background: rgb(139 92 246 / 0.13); border-color: #5b21b6; }
      .note { display: flex; gap: 8px; align-items: flex-end; margin-top: 8px; }
      .note[hidden] { display: none; }
      textarea {
        flex: 1; resize: vertical; font: inherit; padding: 6px 8px; border-radius: 8px;
        border: 1px solid rgb(18 19 28 / 0.18); color: #12131c; background: #fff;
      }
      .small {
        border: 1px solid rgb(18 19 28 / 0.16); background: #fff; color: #12131c; border-radius: 8px;
        padding: 5px 10px; font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1.2; cursor: pointer; white-space: nowrap;
      }
      .small:hover, .vote:hover { background: #f4f4f7; }
      .others { margin-top: 8px; color: #474a59; font-size: 12px; }
      .status { margin-top: 6px; color: #5b21b6; font-size: 12px; min-height: 0; }
      .status:empty { display: none; }
      .foot { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; }
      a { color: #5b21b6; font-size: 12px; font-weight: 600; text-decoration: none; }
      a:hover { text-decoration: underline; }
      .fine { margin-top: 8px; color: #8a8d9c; font-size: 11px; }
    `;
  }
})();
