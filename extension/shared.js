// Small helpers shared by the Ads Manager tags (content.js) and the side panel.
(() => {
  const money = (n) =>
    n == null ? "?" : "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });

  /** Builds an element. Text always goes in as text, never as HTML. */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "value") node.value = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }

  const short = (call) => (call.action === "kill" ? "Turn off" : `${call.action === "raise" ? "Raise" : "Trim"} to ${money(call.budgetTo)}`);
  const level = (call) => (call.level === "campaign" ? "Campaign" : "Ad set");
  const outcome = { done: "Done", not_done: "Not done yet", changed: "Changed to a different budget", off: "Turned off", waiting: "" };
  const day = (d) =>
    d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) : "";
  const rating = (r) => (r === "up" ? "👍" : r === "down" ? "👎" : "");

  globalThis.MaestroShared = { money, el, short, level, outcome, day, rating };
})();
