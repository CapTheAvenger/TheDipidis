/*
 * Ueben ohne Netz in der App: neue Fassung halb geladen, Netz haengt, Netz weg. node scripts/showdown-ohne-netz-probe.cjs
 * (lokal PLAYWRIGHT_MODUL=$(npm root -g)/playwright). Ein kleiner Server spielt „alte Fassung“, „neue Fassung“ und Funkloch.
 */
const { chromium } = require(process.env.PLAYWRIGHT_MODUL || 'playwright'), http = require('http'), fs = require('fs'), path = require('path');
const W = path.join(__dirname, '..'), PORT = 8941, B = `http://localhost:${PORT}`;
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let art = 'alt';
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (art === 'haengt') return; // Funkloch: verbunden, aber es kommt nichts
  const neu = art !== 'alt';
  // Die neue Fassung heisst nur anders: Dateien tragen -NEU im Namen
  let f = path.join(W, p.replace('-NEU.js', '.js'));
  if (art === 'reisst' && /\/assets\/|dateien\.json/.test(p)) { q.socket.destroy(); return; }
  if (!f.startsWith(W) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  let t = fs.readFileSync(f);
  if (neu && /showdown\/(index\.html|dateien\.json|assets\/.*\.js)$/.test(p)) t = String(t).replace(new RegExp(/assets\/(index-[^"']+)\.js/.exec(fs.readFileSync(path.join(W, 'showdown/index.html'), 'utf8'))[1], 'g'), (x) => x + '-NEU');
  r.writeHead(200, { 'content-type': TYP[path.extname(f)] || 'application/octet-stream' }); r.end(t);
});
let fehler = 0; const pruefe = (n, ok, was = '') => { console.log(ok ? 'ok ' : 'ROT', n, was); if (!ok) fehler++; };
(async () => {
  await new Promise((r) => srv.listen(PORT, r)); const br = await chromium.launch();
  const c = await br.newContext({ userAgent: 'Test DipidisApp/showdown', viewport: { width: 390, height: 780 } }); const p = await c.newPage();
  const da = async (ms = 20000) => { const t = Date.now(); await p.goto(B + '/showdown/', { waitUntil: 'commit' }).catch(() => {}); const ok = await p.waitForSelector('[data-bereich="practice"]', { timeout: ms }).catch(() => null); return ok ? Date.now() - t : null; };
  const fassung = () => p.evaluate(() => (document.querySelector('script[type=module]')?.src.includes('-NEU') ? 'neu' : 'alt'));
  await da(); for (let i = 0; i < 40 && !(await p.evaluate(async () => { const k = await caches.open('showdown-app-2'); return !!(await k.match(location.origin + '/showdown/')) && !!(await k.match(location.origin + '/data/cpu_wissen.json')); })); i++) await p.waitForTimeout(500);
  art = 'reisst'; pruefe('Netz reisst beim Laden der neuen Fassung ab: alte startet', (await da()) !== null && await fassung() === 'alt');
  await c.setOffline(true); pruefe('danach ohne Netz', (await da()) !== null && await fassung() === 'alt');
  await c.setOffline(false); art = 'haengt'; const t = await da(); pruefe('Netz verbunden, nichts antwortet: Start in unter 15 s', t !== null && t < 15000, `${t} ms`);
  srv.closeAllConnections(); art = 'neu'; await da(); await p.waitForTimeout(500); pruefe('Netz wieder da: neue Fassung beim naechsten Start', (await da()) !== null && await fassung() === 'neu');
  await c.setOffline(true); pruefe('und startet auch ohne Netz', (await da()) !== null && await fassung() === 'neu');
  pruefe('von der alten Fassung bleibt nichts liegen', await p.evaluate(async () => { const k = (await (await caches.open('showdown-app-2')).keys()).map((x) => x.url).filter((u) => /assets\/index-/.test(u)); return k.filter((u) => /-NEU/.test(u)).length === 1; }));
  // Eine Partie ohne Netz, gegen sich selbst und gegen die CPU
  for (const [knopf, name] of [['Beide Seiten|Both sides', 'gegen sich selbst'], ['Gegen CPU|Vs CPU|Against', 'gegen die CPU']]) {
    await da(); await p.click('[data-bereich="practice"]'); await p.waitForTimeout(1200);
    await p.evaluate((k) => [...document.querySelectorAll('button')].find((b) => new RegExp('^(' + k + ')', 'i').test(b.innerText.trim()))?.click(), knopf); await p.waitForTimeout(400);
    for (const n of [0, 1]) { await p.evaluate((k) => [...document.querySelectorAll('button,[role=button]')].filter((b) => /Tier 1/.test(b.innerText))[k]?.click(), n); await p.waitForTimeout(400); }
    await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^(Partie starten|Start)/.test(b.innerText.trim()) && !b.disabled && !b.dataset.bereich)?.click()); await p.waitForTimeout(2500);
    pruefe(`Partie ohne Netz ${name}`, await p.evaluate(() => document.documentElement.hasAttribute('data-uebung-laeuft')));
  }
  await br.close(); srv.closeAllConnections(); srv.close(); console.log(fehler ? `${fehler} ROT` : 'alles gut'); process.exit(fehler ? 1 : 0);
})();
