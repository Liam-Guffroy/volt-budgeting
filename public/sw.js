// Volt's service worker: lets the installed app open without a connection.
//
// - Pages (navigations): network first, keeping a copy of each page that
//   loaded; offline, the last copy of that page is shown, or a short
//   "you're offline" page for one never opened.
// - Build files (/_next/static, icons): cache first; their names change with
//   every build, so a cached copy is never stale.
// - Everything else, including every POST (server actions) and the data
//   requests of in-app navigation, goes straight to the network. When those
//   fail offline, Next falls back to a full page load, which lands above.
//
// - Reminders (src/lib/push.ts): shows what the server sends; a tap opens the
//   day in the agenda.
//
// Saved pages hold the account's figures, so the login page clears them
// (service-worker.tsx) — nothing stays behind after logging out.

const PAGES = "volt-pages-v1";
const STATIC = "volt-static-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== PAGES && key !== STATIC) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

const OFFLINE_PAGE = `<!doctype html><html lang="nl-BE"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — Volt</title>
<style>body{font-family:system-ui,sans-serif;background:#f3f4f1;color:#1a2420;display:grid;place-items:center;min-height:100vh;margin:0;padding:1.5rem;text-align:center}
h1{color:#1f5e45;font-size:1.5rem;margin:0 0 .5rem}p{color:#5b6560;max-width:22rem;line-height:1.5}a{color:#1f5e45}
@media (prefers-color-scheme:dark){body{background:#111315;color:#eceef0}h1,a{color:#7fc4a0}p{color:#a2a8ae}}</style></head>
<body><main><h1>Je bent offline</h1><p>Deze pagina was nog niet bewaard op dit toestel. Pagina’s die je al eens opende, werken wel zonder verbinding.</p>
<p><a href="/">Naar de planner</a></p></main></body></html>`;

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          // Only real pages; redirects (to /login) and errors aren't kept.
          if (response.ok && !response.redirected && url.pathname !== "/login") {
            const copy = response.clone();
            caches.open(PAGES).then((cache) => cache.put(request, copy));
          }
          return response;
        } catch {
          const cached = await caches.match(request, { cacheName: PAGES });
          return (
            cached ??
            new Response(OFFLINE_PAGE, {
              headers: { "Content-Type": "text/html; charset=utf-8" },
            })
          );
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request, { cacheName: STATIC });
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          const copy = response.clone();
          caches.open(STATIC).then((cache) => cache.put(request, copy));
        }
        return response;
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Something has to be shown for every push, even an unreadable one.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Volt", {
      body: message.body || "Er staat iets op je agenda.",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: message.tag,
      lang: "nl-BE",
      data: { url: message.url || "/agenda" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/agenda", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      return open.navigate(url.href);
    })(),
  );
});
