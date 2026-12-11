"use strict";

const CHECK_ALARM = "check-spazierpause";
const OPTIONS_URL = browser.runtime.getURL("options.html");

let pending = Promise.resolve();
function enqueue(task) {
  const operation = pending.then(task);
  pending = operation.catch((error) => console.error("Spazierpause:", error));
  return operation;
}

async function readState() {
  const { settings, day } = await browser.storage.local.get(["settings", "day"]);
  return { settings: settings ?? DEFAULT_SETTINGS, day };
}

async function clearTab(tab, includePreview = false) {
  // A tab may have navigated or may not have a banner yet.
  await browser.tabs.sendMessage(tab.id, { type: "clear-banner", includePreview }).catch(() => {});
}

async function showInTab(tab, origin, reminder) {
  // Navigation or a revoked site permission can race with tab discovery.
  const result = await browser.scripting.executeScript({
    target: { tabId: tab.id },
    func: renderBanner,
    args: [origin, reminder]
  }).catch(() => []);
  return result[0]?.result === true;
}

async function refresh() {
  const { settings, day } = await readState();
  if (!settings.origin) return;

  const reminder = getReminder(settings, day, new Date());
  const tabs = await browser.tabs.query({ active: true });
  await Promise.all(tabs.filter((tab) => matchesOrigin(tab.url, settings.origin)).map(
    (tab) => reminder ? showInTab(tab, settings.origin, reminder) : clearTab(tab)
  ));
}

async function start() {
  if (!await browser.alarms.get(CHECK_ALARM)) {
    await browser.alarms.create(CHECK_ALARM, { periodInMinutes: 1 });
  }
  await refresh();
}

async function saveSettings(settings) {
  const { settings: previous } = await readState();
  if (settings.origin && !await browser.permissions.contains({
    origins: [permissionFor(settings.origin)]
  })) {
    throw new Error("Firefox hat den Zugriff auf diese Website noch nicht freigegeben.");
  }
  await browser.storage.local.set({ settings });
  if (previous.origin && previous.origin !== settings.origin) {
    const tabs = await browser.tabs.query({});
    await Promise.all(tabs.filter((tab) => matchesOrigin(tab.url, previous.origin)).map((tab) => clearTab(tab, true)));

    const oldPermission = permissionFor(previous.origin);
    if (!settings.origin || oldPermission !== permissionFor(settings.origin)) {
      await browser.permissions.remove({ origins: [oldPermission] });
    }
  }
  await refresh();
}

async function preview() {
  const { settings } = await readState();
  const tabs = await browser.tabs.query({ currentWindow: true });
  const tab = tabs.filter((item) => matchesOrigin(item.url, settings.origin))
    .sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
  if (!tab) {
    return { error: "Öffne die gespeicherte Website in einem Tab im selben Firefox-Fenster." };
  }

  await browser.tabs.update(tab.id, { active: true });
  const shown = await showInTab(tab, settings.origin, {
    id: "preview",
    text: settings.greetings[0],
    preview: true,
    canSnooze: false
  });
  return shown ? {} : { error: "Die Vorschau konnte auf dieser Seite nicht angezeigt werden." };
}

async function applyReminderAction(message, sender) {
  const { settings, day } = await readState();
  if (!matchesOrigin(sender.url, settings.origin)) return {};

  const now = new Date();
  const reminder = getReminder(settings, day, now);
  if (!reminder || reminder.id !== message.id) return {};

  const date = getDayKey(now);
  const slots = day?.date === date ? day.slots : {};
  if (message.action === "done") {
    slots[reminder.index] = { done: true };
  } else if (message.action === "snooze" && reminder.canSnooze) {
    slots[reminder.index] = { resumeAt: now.getTime() + 600000 };
  } else {
    await refresh();
    return { error: "Diese Aktion ist inzwischen nicht mehr verfügbar." };
  }

  await browser.storage.local.set({ day: { date, slots } });
  await refresh();
  return {};
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.url === OPTIONS_URL) {
    if (message.type === "save-settings") return enqueue(() => saveSettings(message.settings));
    if (message.type === "preview") return enqueue(preview);
  }
  if (message.type === "reminder-action" && sender.frameId === 0) {
    return enqueue(() => applyReminderAction(message, sender));
  }
  return undefined;
});

browser.action.onClicked.addListener(() => browser.runtime.openOptionsPage());
browser.runtime.onInstalled.addListener(() => enqueue(start));
browser.runtime.onStartup.addListener(() => enqueue(start));
browser.alarms.onAlarm.addListener(({ name }) => {
  if (name === CHECK_ALARM) return enqueue(refresh);
});
browser.tabs.onActivated.addListener(() => enqueue(refresh));
browser.tabs.onUpdated.addListener((_, change, tab) => {
  if (tab.active && change.status === "complete") return enqueue(refresh);
}, { properties: ["status"] });
browser.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== browser.windows.WINDOW_ID_NONE) return enqueue(refresh);
});
browser.permissions.onRemoved.addListener(({ origins }) => {
  if (origins?.length) {
    return enqueue(async () => {
      const tabs = await browser.tabs.query({ active: true });
      await Promise.all(tabs.map((tab) => clearTab(tab, true)));
      await refresh();
    });
  }
});
