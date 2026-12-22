// GitHub Pages cannot set the isolation headers required by threaded WebAssembly, and it expires files after ten minutes.
// The page names one "paint-<release>" cache before it starts the game, so files from two releases never mix.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

async function isolated(request) {
  const response = await fetch(request);
  if (!response.ok) return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const pending = new Map();

async function cached(event) {
  const { request } = event;
  let cache;
  try {
    const name = (await caches.keys()).find(key => key.startsWith("paint-"));
    if (!name) return fetch(request);
    cache = await caches.open(name);
    const hit = await cache.match(request.url);
    if (hit) return hit;
  } catch {
    return fetch(request);
  }
  // The page's head start and the game often ask for one file at the same moment. Download it once.
  let download = pending.get(request.url);
  if (!download) {
    download = fetch(request);
    pending.set(request.url, download);
    const stored = download.then(response => response.status === 200 && cache.put(request.url, response.clone()));
    // A full or blocked cache only costs the next visit its head start.
    event.waitUntil(stored.catch(() => {}).finally(() => pending.delete(request.url)));
  }
  return (await download).clone();
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (!request.url.startsWith(self.registration.scope)) return;
  if (request.mode === "navigate" || request.destination === "worker") return event.respondWith(isolated(request));
  const path = request.url.slice(self.registration.scope.length);
  if (request.method === "GET" && !request.headers.has("range") && /^(cooked\/|(mt|st)\/game\.wasm)/.test(path)) {
    event.respondWith(cached(event));
  }
});
