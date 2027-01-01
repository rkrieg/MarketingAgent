// The side panel: today's calls with 👍 / 👎, and a box to tell Maestro things in your own words.
const { el, short, level, money, outcome, day, rating } = globalThis.MaestroShared;
const $ = (id) => document.getElementById(id);

const state = { data: null, focus: null };

const send = (message) => chrome.runtime.sendMessage(message).catch(() => ({ error: "Maestro didn't answer. Close and open the panel again." }));

function show(view) {
  $("setup").hidden = view !== "setup";
  $("main").hidden = view !== "main";
}

async function openSetup(canCancel) {
  const saved = await chrome.storage.local.get(["key", "url"]);
  $("key").value = saved.key || "";
  $("url").value = saved.url || "";
  $("cancel").hidden = !canCancel;
  $("setup-status").textContent = "";
  show("setup");
}

async function load(force) {
  $("error").hidden = true;
  const data = await send({ type: "today", force });
  if (data.needsKey) return openSetup(false);
  if (data.error) {
    $("error").textContent = data.error;
    $("error").hidden = false;
    return;
  }
  state.data = data;
  render();
  show("main");
  checkPage();
}

// What the Ads Manager tab in front shows: how many of today's calls are on its rows right now.
async function checkPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const note = $("onpage");
  const found = tab ? await chrome.tabs.sendMessage(tab.id, { type: "whatsFound" }).catch(() => null) : null;
  state.found = new Set(found?.found || []);
  if (!found?.onAdsManager) note.textContent = "Open Meta Ads Manager to see these calls on their rows.";
  else if (found.error) note.textContent = `On this page: ${found.error}`;
  else if (!state.data.calls.length) note.textContent = "";
  else
    note.textContent = state.found.size
      ? `On this page: ${state.found.size} of ${state.data.calls.length} calls. Scroll or switch between Campaigns and Ad sets to see the rest.`
      : "None of today's calls are on this page. Try the Campaigns or Ad sets tab.";
  for (const card of document.querySelectorAll(".call")) card.classList.toggle("here", state.found.has(card.dataset.id));
}

function render() {
  const data = state.data;
  $("title").textContent = `Today's calls · ${day(data.day)}${data.status !== "ok" ? ` · ${data.status} run` : ""}`;
  const link = $("brief-link");
  if (data.link) link.href = data.link;
  link.hidden = !data.link;

  const list = $("calls");
  list.replaceChildren();
  if (!data.calls.length) {
    list.append(el("p", { class: "empty" }, "No budget calls today. Nothing to change."));
    return;
  }
  for (const call of data.calls) list.append(callCard(call));
  if (state.focus) focusCall(state.focus);
}

function callCard(call) {
  const status = el("p", { class: "status" });
  const note = el("textarea", { rows: 2, maxlength: 2000, placeholder: "What's wrong? (optional)", value: call.mine?.note || "" });
  const noteRow = el("div", { class: "note", hidden: call.mine?.rating !== "down" }, note, el("button", { class: "ghost", onclick: () => rate("down", note.value) }, "Save note"));

  async function rate(value, text) {
    status.textContent = "Saving…";
    const result = await send({ type: "rate", briefId: state.data.briefId, targetId: call.id, rating: value, note: text ?? null });
    if (result.error) status.textContent = result.error;
    // On success the background tells every view to load again.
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

  return el(
    "article",
    { class: `call ${call.action}`, "data-id": call.id },
    el("div", { class: "top" }, el("span", { class: "chip" }, level(call)), el("span", { class: `tag ${call.action}` }, short(call))),
    el("h3", {}, call.line),
    call.budgetFrom != null && call.action !== "kill" ? el("p", { class: "budget" }, `Budget ${money(call.budgetFrom)} → ${money(call.budgetTo)} a day`) : null,
    el("p", { class: "label" }, "Why"),
    el("p", {}, call.why),
    call.expect ? el("p", { class: "label" }, "What should happen") : null,
    call.expect ? el("p", {}, call.expect) : null,
    call.firstDay ? el("p", { class: "muted" }, `First called on ${day(call.firstDay)}, still not done.`) : null,
    outcome[call.wasItDone] ? el("p", { class: "muted" }, `So far: ${outcome[call.wasItDone]}`) : null,
    el("div", { class: "votes" }, el("span", {}, "Right call?"), vote("up", "Good call"), vote("down", "Wrong call")),
    noteRow,
    call.others?.length
      ? el("p", { class: "muted" }, call.others.map((o) => `${o.by} ${rating(o.rating)}${o.note ? `: “${o.note}”` : ""}`).join(" · "))
      : null,
    status,
  );
}

function focusCall(id) {
  state.focus = id;
  const card = document.querySelector(`.call[data-id="${CSS.escape(id)}"]`);
  if (!card) return;
  document.querySelectorAll(".call.focus").forEach((c) => c.classList.remove("focus"));
  card.classList.add("focus");
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  $("words").placeholder = `What do you think of "${state.data.calls.find((c) => c.id === id)?.line}"?`;
}

$("send").addEventListener("click", async () => {
  const words = $("words").value.trim();
  if (!words) return;
  $("send").disabled = true;
  $("send").textContent = "Maestro is reading…";
  $("reply").textContent = "";
  const result = await send({ type: "tell", words, briefId: state.data?.briefId });
  $("send").disabled = false;
  $("send").textContent = "Send to Maestro";
  if (result.error) {
    $("reply").textContent = result.error;
    return;
  }
  $("words").value = "";
  const extra = [];
  if (result.clashes?.length) extra.push(`It clashes with something Maestro already learned: ${result.clashes.join(" ")} Pick one on the Lessons page.`);
  if (result.ruleBlocks?.length) extra.push(`A budget rule is in the way: ${result.ruleBlocks.join(" ")}`);
  $("reply").textContent = [result.reply || "Got it. Saved.", ...extra].join("\n\n");
});

$("save").addEventListener("click", async () => {
  const key = $("key").value.trim();
  const url = $("url").value.trim();
  if (!key.startsWith("maestro_")) {
    $("setup-status").textContent = "That doesn't look like a Maestro key. It starts with maestro_.";
    return;
  }
  if (url && !/^https?:\/\/[^/]+/.test(url)) {
    $("setup-status").textContent = "The address should start with https://";
    return;
  }
  $("setup-status").textContent = "Checking…";
  await chrome.storage.local.set({ key, url: url.replace(/\/+$/, "") });
  const data = await send({ type: "today", force: true });
  if (data.error) {
    $("setup-status").textContent = data.error;
    return;
  }
  load(false);
});

$("cancel").addEventListener("click", () => show("main"));
$("gear").addEventListener("click", () => openSetup(!!state.data));
$("refresh").addEventListener("click", () => load(true));

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "changed") load(false);
  if (message.type === "focus") focusCall(message.id);
});
chrome.tabs.onActivated.addListener(() => state.data && checkPage());
chrome.tabs.onUpdated.addListener((_id, info) => info.status === "complete" && state.data && checkPage());
setInterval(() => state.data && !document.hidden && checkPage(), 3000);

(async () => {
  const { focus } = await chrome.storage.session.get("focus");
  if (focus && Date.now() - focus.at < 15_000) state.focus = focus.id;
  load(false);
})();
