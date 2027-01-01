// Talks to Maestro for the content script and the side panel. Only Maestro's own API is called: nothing here touches Meta.

const DEFAULT_URL = "https://agent.infinitymediala.com";
// Maestro's address before it moved to Renny's domain. Saved copies of it now go to the new one.
const OLD_URL = "https://marketingagent-production-14548650.up.railway.app";
const ADS_MANAGER = ["https://adsmanager.facebook.com/*", "https://business.facebook.com/adsmanager/*"];
const FRESH_FOR = 5 * 60_000;

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

async function settings() {
  const saved = await chrome.storage.local.get(["key", "url"]);
  const url = (saved.url || DEFAULT_URL).replace(/\/+$/, "");
  return { key: saved.key || "", url: url === OLD_URL ? DEFAULT_URL : url };
}

async function api(path, init = {}) {
  const { key, url } = await settings();
  if (!key) return { error: "Add your Maestro key in the side panel.", needsKey: true };
  let response;
  try {
    response = await fetch(url + path, {
      ...init,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Maestro-Extension": chrome.runtime.getManifest().version },
    });
  } catch {
    return { error: "Can't reach Maestro. Check your connection." };
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) return { error: body?.error || `Maestro answered ${response.status}.`, needsKey: response.status === 401 };
  return body;
}

let cache = null;

async function today(force) {
  if (!force && cache && Date.now() - cache.at < FRESH_FOR) return cache.data;
  const data = await api("/api/ext/today");
  cache = data.error ? null : { at: Date.now(), data };
  return data;
}

// Something changed (a rating, new words, a new key): every Ads Manager tab and the side panel load again.
async function changed() {
  cache = null;
  chrome.runtime.sendMessage({ type: "changed" }).catch(() => {});
  const tabs = await chrome.tabs.query({ url: ADS_MANAGER });
  for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: "changed" }).catch(() => {});
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.key || changes.url)) changed();
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type === "open") {
    // Must run straight from the click, before anything is awaited, or Chrome refuses to open the panel.
    const opening = sender.tab ? chrome.sidePanel.open({ tabId: sender.tab.id }) : Promise.resolve();
    chrome.storage.session.set({ focus: { id: message.id, at: Date.now() } });
    opening
      .then(() => {
        chrome.runtime.sendMessage({ type: "focus", id: message.id }).catch(() => {});
        reply({ ok: true });
      })
      .catch(() => reply({ ok: false }));
    return true;
  }

  const work = {
    today: () => today(message.force),
    rate: async () => {
      const result = await api("/api/ext/rate", {
        method: "POST",
        body: JSON.stringify({ briefId: message.briefId, targetId: message.targetId, rating: message.rating, note: message.note ?? null }),
      });
      if (!result.error) changed();
      return result;
    },
    tell: async () => {
      const result = await api("/api/ext/tell", {
        method: "POST",
        body: JSON.stringify({ words: message.words, briefId: message.briefId }),
      });
      if (!result.error) changed();
      return result;
    },
  }[message.type];
  if (!work) return false;
  work().then(reply, (error) => reply({ error: String(error) }));
  return true;
});
