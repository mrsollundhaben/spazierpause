"use strict";

const DEFAULT_SETTINGS = {
  origin: "",
  days: [1, 2, 3, 4, 5],
  times: ["10:30", "14:30"],
  end: "17:00",
  paused: false,
  greetings: [
    "Zeit für deine Runde. Wir halten hier die Stellung. Liebe Grüße vom Team!",
    "Das hier wartet auf dich. Genieß eine kleine Runde draußen!",
    "Ein kurzer Spaziergruß von uns. Viel Freude an der frischen Luft!"
  ]
};

function getDayKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
}

function timeOnDay(date, time) {
  const [hours, minutes] = time.split(":").map(Number);
  const localTime = new Date(date);
  return localTime.setHours(hours, minutes, 0, 0);
}

function getReminder(settings, day, now) {
  if (
    !settings.origin ||
    settings.paused ||
    !settings.days.includes(now.getDay()) ||
    now >= timeOnDay(now, settings.end)
  ) {
    return null;
  }

  const date = getDayKey(now);
  const slots = day?.date === date ? day.slots : {};
  for (const [index, time] of settings.times.entries()) {
    const slot = slots[index];
    if (slot?.done || now < Math.max(timeOnDay(now, time), slot?.resumeAt ?? 0)) {
      continue;
    }

    // Rotate by calendar day and slot, independent of the browser session.
    const calendarDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
    const greeting = (calendarDay * settings.times.length + index) % settings.greetings.length;
    return {
      id: [date, index, time].join("/"),
      index,
      text: settings.greetings[greeting],
      canSnooze: !slot?.resumeAt && now.getTime() + 600000 < timeOnDay(now, settings.end)
    };
  }
  return null;
}

function permissionFor(origin) {
  const url = new URL(origin);
  return url.protocol + "//" + url.hostname + "/*";
}

function matchesOrigin(address, origin) {
  try {
    return Boolean(origin) && new URL(address).origin === origin;
  } catch {
    return false;
  }
}
