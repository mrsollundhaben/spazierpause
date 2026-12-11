"use strict";

function renderBanner(origin, reminder) {
  if (location.origin !== origin || window.top !== window) return false;

  const previous = globalThis.spazierpauseBanner;
  if (previous?.host.isConnected && !reminder?.preview && (
    previous.reminder.preview ||
    (previous.reminder.id === reminder?.id &&
      previous.reminder.text === reminder.text && previous.reminder.canSnooze === reminder.canSnooze)
  )) return true;
  previous?.remove();
  if (!reminder || document.hidden) return false;

  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host {
      all: initial !important;
      position: fixed !important;
      bottom: 20px !important;
      right: 20px !important;
      z-index: 2147483647 !important;
      width: min(390px, calc(100vw - 40px)) !important;
    }
    section {
      box-sizing: border-box;
      background: #f5faf3;
      color: #172e24;
      border: 1px solid #a2b9a1;
      border-radius: 16px;
      padding: 18px;
      box-shadow: 0 8px 26px #172e2433;
      font: 16px/1.45 system-ui, sans-serif;
      overflow-wrap: anywhere;
      max-height: calc(100dvh - 40px);
      overflow: auto;
    }
    strong { display: block; font-size: 19px; }
    p { margin: 8px 0 14px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button {
      background: #24523b;
      border: 1px solid #24523b;
      border-radius: 8px;
      color: white;
      cursor: pointer;
      font: inherit;
      padding: 7px 12px;
    }
    button + button { background: transparent; color: #24523b; }
    button:focus-visible { outline: 2px solid #24523b; outline-offset: 3px; }
    button:disabled { opacity: .6; cursor: default; }
    small { display: block; margin-top: 8px; }
  `);
  shadow.adoptedStyleSheets = [sheet];

  const card = document.createElement("section");
  const copy = document.createElement("div");
  copy.setAttribute("role", "status");
  const title = document.createElement("strong");
  title.textContent = "Zeit für deine Spazierpause 🌿";
  const message = document.createElement("p");
  message.textContent = reminder.text;
  copy.append(title, message);
  const actions = document.createElement("div");
  actions.className = "actions";
  const status = document.createElement("small");
  status.setAttribute("role", "status");

  const remove = () => {
    host.remove();
    document.removeEventListener("visibilitychange", hideWhenInactive);
    window.removeEventListener("pagehide", remove);
    browser.runtime.onMessage.removeListener(handleMessage);
    delete globalThis.spazierpauseBanner;
  };
  const hideWhenInactive = () => {
    if (document.hidden) remove();
  };
  const handleMessage = (message) => {
    if (message.type === "clear-banner" && (!reminder.preview || message.includePreview)) remove();
  };

  function addButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", async (event) => {
      if (!event.isTrusted) return;
      const buttons = [...actions.querySelectorAll("button")];
      buttons.forEach((item) => { item.disabled = true; });
      try {
        if (!reminder.preview) {
          const result = await browser.runtime.sendMessage({
            type: "reminder-action",
            id: reminder.id,
            action
          });
          if (result?.error) throw new Error(result.error);
        }
        // A refresh may already have replaced this card with the next reminder.
        if (globalThis.spazierpauseBanner?.host === host) remove();
      } catch {
        status.textContent = "Das hat gerade nicht geklappt. Versuch es bitte noch einmal.";
        buttons.forEach((item) => { item.disabled = false; });
      }
    });
    actions.append(button);
  }

  addButton(reminder.preview ? "Vorschau schließen" : "Ich geh los", "done");
  if (reminder.canSnooze) addButton("In 10 Minuten", "snooze");
  card.append(copy, actions, status);
  shadow.append(card);
  globalThis.spazierpauseBanner = { host, reminder, remove };
  document.addEventListener("visibilitychange", hideWhenInactive);
  window.addEventListener("pagehide", remove);
  browser.runtime.onMessage.addListener(handleMessage);
  document.documentElement.append(host);
  return true;
}
