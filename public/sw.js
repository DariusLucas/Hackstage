self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  const message = event.data;
  if (message?.type !== "SHOW_PULSE_QUESTION") return;
  event.waitUntil(self.registration.showNotification(message.title || "PULSE", {
    body: message.body || "Is there a queue here?",
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    tag: message.questionId || "pulse-question",
    renotify: false,
    data: { questionId: message.questionId, facilityId: message.facilityId },
    actions: [
      { action: "S", title: message.levels?.S || "Mică" },
      { action: "M", title: message.levels?.M || "Medie" },
      { action: "L", title: message.levels?.L || "Mare" },
    ],
  }));
});

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const level = event.action;
  notification.close();
  if (!["S", "M", "L"].includes(level)) return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    const client = clients[0];
    if (client) {
      client.postMessage({ type: "PULSE_ANSWER", level, ...notification.data });
      return client.focus();
    }
    return self.clients.openWindow("/p").then((opened) => {
      if (opened) opened.postMessage({ type: "PULSE_ANSWER", level, ...notification.data });
    });
  }));
});
