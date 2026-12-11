"use strict";

const form = document.querySelector("#settings");
const fields = document.querySelector("#fields");
const website = document.querySelector("#website");
const first = document.querySelector("#first");
const second = document.querySelector("#second");
const end = document.querySelector("#end");
const paused = document.querySelector("#paused");
const greetings = document.querySelector("#greetings");
const days = [...document.querySelectorAll('input[name="day"]')];
const previewButton = document.querySelector("#preview");
const statusLine = document.querySelector("#status");

function status(text, error = false) {
  statusLine.textContent = text;
  statusLine.dataset.error = String(error);
}

function readForm() {
  let origin = "";
  if (website.value.trim()) {
    const address = new URL(website.value.trim());
    if (!["http:", "https:"].includes(address.protocol) || address.username || address.password) {
      throw new Error("Gib eine HTTP- oder HTTPS-Adresse ohne Zugangsdaten ein.");
    }
    origin = address.origin;
  }

  const workdays = days.filter((day) => day.checked).map((day) => Number(day.value));
  if (!workdays.length) throw new Error("Wähle mindestens einen Arbeitstag.");
  if (!(first.value < second.value && second.value < end.value)) {
    throw new Error("Die erste Runde muss vor der zweiten liegen. Beide Runden müssen vor Feierabend liegen.");
  }

  const texts = greetings.value.split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
  if (!texts.length) throw new Error("Schreib mindestens einen Gruß.");

  return {
    origin,
    days: workdays,
    times: [first.value, second.value],
    end: end.value,
    paused: paused.checked,
    greetings: texts
  };
}

form.addEventListener("input", () => {
  previewButton.disabled = true;
  status("");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  fields.disabled = true;
  try {
    const settings = readForm();
    // Request immediately during the user's click or submit gesture.
    if (settings.origin && !await browser.permissions.request({
      origins: [permissionFor(settings.origin)]
    })) {
      throw new Error("Zum Speichern dieser Website braucht Spazierpause die Firefox-Freigabe.");
    }

    await browser.runtime.sendMessage({ type: "save-settings", settings });
    website.value = settings.origin;
    previewButton.disabled = !settings.origin;
    status(settings.origin ? "Einstellungen gespeichert." : "Gespeichert. Ohne Website erscheinen keine Hinweise.");
  } catch (error) {
    status(error.message, true);
  } finally {
    fields.disabled = false;
  }
});

previewButton.addEventListener("click", async () => {
  previewButton.disabled = true;
  try {
    const result = await browser.runtime.sendMessage({ type: "preview" });
    if (result?.error) throw new Error(result.error);
    status("Vorschau im Tab der Websoftware geöffnet.");
  } catch (error) {
    status(error.message, true);
  } finally {
    previewButton.disabled = false;
  }
});

async function load() {
  const { settings = DEFAULT_SETTINGS } = await browser.storage.local.get("settings");
  website.value = settings.origin;
  days.forEach((day) => { day.checked = settings.days.includes(Number(day.value)); });
  [first.value, second.value] = settings.times;
  end.value = settings.end;
  paused.checked = settings.paused;
  greetings.value = settings.greetings.join("\n");
  previewButton.disabled = !settings.origin;
  fields.disabled = false;
}

load().catch(() => status("Die Einstellungen konnten nicht geladen werden. Öffne diese Seite erneut.", true));
