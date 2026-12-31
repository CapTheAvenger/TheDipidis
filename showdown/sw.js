/*
 * Üben ohne Netz in den Apps (client/src/huelle.ts meldet ihn nur dort an). Mit Netz gilt immer der neueste Stand,
 * das Aufgehobene kommt nur dran, wenn nichts antwortet. Kartenbilder ändern sich nicht: einmal geladen reicht.
 */
const STAND = 'showdown-app-1', BILDER = 'showdown-bilder-1', BILDER_MAX = 900;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const istBild = (u) => /\.(png|jpe?g|webp|avif)$/i.test(u.pathname);
const istAsset = (u) => u.origin === self.location.origin && u.pathname.startsWith('/showdown/assets/');
async function legAb(req, antwort) {
  if (!antwort || !(antwort.ok || antwort.type === 'opaque')) return;
  const u = new URL(req.url), c = await caches.open(istBild(u) ? BILDER : STAND);
  await c.put(req, antwort);
  if (istBild(u) && Math.random() < 0.05) { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - BILDER_MAX)).map((x) => c.delete(x))); }
}
/** Ein neuer Stand hat neue Dateinamen: was die Seite nicht mehr nennt, kommt weg. */
async function raeumeAuf(html) {
  const c = await caches.open(STAND);
  for (const k of await c.keys()) { const u = new URL(k.url); if (istAsset(u) && /index-[^/]*\.(js|css)$/.test(u.pathname) && !html.includes(u.pathname)) await c.delete(k); }
}
async function antworte(e) {
  const req = e.request, u = new URL(req.url);
  if (istAsset(u) || istBild(u)) {
    const da = await caches.match(req, { ignoreVary: true });
    if (da) return da;
    const a = await fetch(req); e.waitUntil(legAb(req, a.clone())); return a;
  }
  const seite = req.mode === 'navigate';
  try {
    const a = await fetch(req);
    if (a.ok) {
      const k = a.clone();
      // Die Seite liegt nur einmal da, egal mit welcher Einladung oder welchem Ziel sie aufgerufen wurde
      if (seite) e.waitUntil((async () => { const html = await k.clone().text(); await (await caches.open(STAND)).put('/showdown/', k); await raeumeAuf(html); })());
      else e.waitUntil(legAb(req, k));
    }
    return a;
  } catch (f) {
    const da = await caches.match(seite ? '/showdown/' : req, { ignoreSearch: true, ignoreVary: true });
    if (da) return da;
    throw f;
  }
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !/^https?:$/.test(u.protocol)) return;
  if (u.origin !== self.location.origin && !istBild(u)) return; // Spielserver, Firebase, Google: nie anfassen
  if (u.pathname === '/version.json') return;
  e.respondWith(antworte(e));
});
self.addEventListener('message', (e) => {
  if (e.data?.art !== 'merken') return;
  e.waitUntil(Promise.allSettled((e.data.adressen || []).map(async (a) => {
    const u = new URL(a, self.location.origin);
    if (u.origin !== self.location.origin && !istBild(u)) return;
    if (await caches.match(u.href, { ignoreVary: true })) return;
    const req = new Request(u.href, u.origin === self.location.origin ? {} : { mode: 'no-cors' });
    await legAb(req, await fetch(req));
  })));
});
