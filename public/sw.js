/* Only public icons and an empty offline screen are cached. Business data,
   Supabase APIs, auth responses, documents and private files stay on network. */
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const CACHE = "classflow-static-v3:" + BASE;
const ASSETS = [
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
].map((path) => BASE + path);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        ASSETS.map(async (asset) => {
          const response = await fetch(
            new Request(asset, { cache: "reload", credentials: "same-origin" }),
          );
          const finalURL = new URL(response.url);
          // Static hosts may canonicalize /offline.html to /offline. Only these
          // known same-origin aliases are trusted; auth/other redirects fail.
          const allowedPaths =
            asset === BASE + "/offline.html"
              ? [BASE + "/offline.html", BASE + "/offline", BASE + "/offline/"]
              : [asset];
          if (
            !response.ok ||
            finalURL.origin !== self.location.origin ||
            !allowedPaths.includes(finalURL.pathname) ||
            finalURL.search
          )
            throw new Error("Public PWA asset unavailable");
          // A fresh response removes the redirect URL list, which navigation
          // requests cannot use as an offline fallback on some browsers.
          await cache.put(
            asset,
            new Response(await response.arrayBuffer(), {
              status: 200,
              headers: {
                "Content-Type":
                  response.headers.get("Content-Type") ??
                  (asset.endsWith(".png")
                    ? "image/png"
                    : "text/html; charset=utf-8"),
              },
            }),
          );
        }),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(
            (name) => name.startsWith("classflow-static-") && name !== CACHE,
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(BASE + "/") ||
    request.headers.has("authorization")
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await (await caches.open(CACHE)).match(BASE + "/offline.html")) ??
          new Response("目前沒有網路，請連線後重新開啟 ClassFlow。", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
      ),
    );
    return;
  }
  if (!url.search && ASSETS.includes(url.pathname))
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(request);
        return cached ?? fetch(request);
      })(),
    );
});
