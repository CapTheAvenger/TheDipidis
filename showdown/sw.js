/*
 * Üben ohne Netz in den Apps (client/src/huelle.ts meldet ihn nur dort an).
 *
 * Eine Fassung liegt immer GANZ auf dem Handy oder gar nicht: Erscheint eine neue, werden erst alle ihre Dateien geladen
 * (dateien.json, beim Bau erzeugt), dann erst wird umgeschaltet. Reißt das Netz dabei ab, startet die alte weiter.
 * Mit Netz gilt der neueste Stand; antwortet es nicht rasch (Funkloch, Bord-WLAN), kommt das Aufgehobene dran.
 */
const STAND = 'showdown-app-2', BILDER = 'showdown-bilder-1', BILDER_MAX = 900, GEDULD = 3500;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { await caches.delete('showdown-app-1'); await self.clients.claim(); })()));

const HIER = self.location.origin, SEITE = HIER + '/showdown/';
const istBild = (u) => /\.(png|jpe?g|webp|avif)$/i.test(u.pathname);
const istAsset = (u) => u.origin === HIER && u.pathname.startsWith('/showdown/assets/');
const zuLange = (p, ms) => Promise.race([p, new Promise((_, nein) => setTimeout(() => { traegeBis = Date.now() + 30000; nein(new Error('zu lange')); }, ms))]);
/** Hat das Netz eben nicht geantwortet, wird eine halbe Minute lang nicht bei jeder Datei neu gewartet. */
let traegeBis = 0;
const ohneWarten = () => !self.navigator.onLine || Date.now() < traegeBis;
const holFrisch = (url) => fetch(url, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r; });

/** Lädt eine Fassung vollständig und schaltet erst dann um. Wirft, wenn etwas fehlt; dann bleibt alles, wie es war. */
async function uebernimm(html) {
  const c = await caches.open(STAND);
  const { dateien } = await (await holFrisch(SEITE + 'dateien.json')).json();
  const urls = dateien.map((d) => SEITE + d);
  // Seite und Liste können beim Ausliefern kurz aus zwei Fassungen stammen
  const genannt = [...html.matchAll(/\/showdown\/(assets\/[^"']+)/g)].map((m) => m[1]);
  if (!genannt.length || genannt.some((g) => !dateien.includes(g))) throw new Error('zwei Fassungen');
  await Promise.all(urls.map(async (u) => { if (!(await c.match(u))) await c.put(u, await holFrisch(u)); }));
  await c.put(SEITE, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  const soll = new Set(urls);
  for (const k of await c.keys()) if (istAsset(new URL(k.url)) && !soll.has(k.url)) await c.delete(k);
}
let laeuft = null; // nie zwei Wechsel gleichzeitig
const wechsle = (html) => (laeuft ??= uebernimm(html).finally(() => { laeuft = null; }));

async function seite(e) {
  const c = await caches.open(STAND), alt = await c.match(SEITE);
  if (alt && ohneWarten()) { if (self.navigator.onLine) e.waitUntil(holFrisch(SEITE).then(() => { traegeBis = 0; }).catch(() => {})); return alt; }
  const neu = fetch(e.request).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); });
  neu.catch(() => {});
  try {
    const html = await (alt ? zuLange(neu, GEDULD) : neu);
    const antwort = () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (!alt) { e.waitUntil(wechsle(html).catch(() => {})); return antwort(); }
    if (html === await alt.clone().text()) return alt;
    await zuLange(wechsle(html), 12000);
    return antwort();
  } catch (f) {
    if (alt) return alt;
    throw f;
  }
}
async function legAb(req, antwort) {
  if (!(antwort.ok || antwort.type === 'opaque')) return;
  const bild = istBild(new URL(req.url)), c = await caches.open(bild ? BILDER : STAND);
  await c.put(req, antwort);
  if (bild && Math.random() < 0.05) { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - BILDER_MAX)).map((x) => c.delete(x))); }
}
async function datei(e) {
  const req = e.request, u = new URL(req.url), da = await caches.match(req, { ignoreVary: true, ignoreSearch: !istBild(u) });
  if (da && (istAsset(u) || istBild(u) || ohneWarten())) return da;
  const neu = fetch(req);
  e.waitUntil(neu.then((a) => (istAsset(u) ? null : legAb(req, a.clone()))).catch(() => {}));
  if (!da) return neu.then((a) => a.clone());
  return zuLange(neu, GEDULD).then((a) => (a.ok ? a.clone() : da), () => da);
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !/^https?:$/.test(u.protocol)) return;
  if (u.origin !== HIER && !istBild(u)) return; // Spielserver, Firebase, Google: nie anfassen
  if (u.pathname === '/version.json') return;
  if (e.request.mode === 'navigate') { if (u.pathname === '/showdown/') e.respondWith(seite(e)); return; }
  e.respondWith(datei(e));
});
self.addEventListener('message', (e) => {
  if (e.data?.art !== 'merken') return;
  e.waitUntil((async () => {
    const c = await caches.open(STAND);
    if (!(await c.match(SEITE))) await wechsle(await (await holFrisch(SEITE)).text()).catch(() => {});
    await Promise.allSettled((e.data.adressen || []).map(async (a) => {
      const u = new URL(a, HIER);
      if (istAsset(u) || u.href === SEITE || (u.origin !== HIER && !istBild(u)) || await caches.match(u.href, { ignoreVary: true })) return;
      const req = new Request(u.href, u.origin === HIER ? {} : { mode: 'no-cors' });
      await legAb(req, await fetch(req));
    }));
    e.source?.postMessage({ art: 'gemerkt', ganz: !!(await c.match(SEITE)) });
  })());
});
