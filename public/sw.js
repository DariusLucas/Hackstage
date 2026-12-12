self.addEventListener("install", (event) => { event.waitUntil(self.skipWaiting()); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });

function showQuestion(message) {
  return self.registration.showNotification(message.title || "PULSE", {
    body: message.body || "Is there a queue here?",
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    tag: message.questionId || "pulse-question",
    renotify: true,
    requireInteraction: true,
    vibrate: [120, 60, 120],
    data: { questionId: message.questionId, facilityId: message.facilityId, deviceId: message.deviceId },
    actions: [
      { action: "S", title: message.levels?.S || "Mică" },
      { action: "M", title: message.levels?.M || "Medie" },
      { action: "L", title: message.levels?.L || "Mare" },
    ],
  });
}

// In-page trigger (app open in the foreground).
self.addEventListener("message", (event) => {
  if (event.data?.type !== "SHOW_PULSE_QUESTION") return;
  event.waitUntil(showQuestion(event.data));
});

// Web Push: arrives with the app closed and the phone locked.
self.addEventListener("push", (event) => {
  let message = null;
  try { message = event.data?.json(); } catch { message = null; }
  if (!message || message.type !== "question") return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    // The open app already shows the in-app question card; avoid a duplicate while it is on screen.
    if (clients.some((c) => c.visibilityState === "visible")) return;
    return showQuestion(message);
  }));
});

async function answerInBackground(data, level) {
  const res = await fetch("/api/push/answer", {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({ deviceId: data.deviceId, facilityId: data.facilityId, level, questionId: data.questionId }),
  });
  if (!res.ok) throw new Error("answer_failed");
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  clients.forEach((c) => c.postMessage({ type: "PULSE_ANSWERED", level, ...data }));
}

async function openApp(data, level) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const client = clients[0];
  if (client) { if (level) client.postMessage({ type: "PULSE_ANSWER", level, ...data }); return client.focus(); }
  const opened = await self.clients.openWindow("/p");
  if (opened && level) opened.postMessage({ type: "PULSE_ANSWER", level, ...data });
}

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  const level = event.action;
  notification.close();
  if (!["S", "M", "L"].includes(level)) { event.waitUntil(openApp(data)); return; }
  // Button tapped: answer straight from the notification without opening the app.
  event.waitUntil(data.deviceId ? answerInBackground(data, level).catch(() => openApp(data, level)) : openApp(data, level));
});
