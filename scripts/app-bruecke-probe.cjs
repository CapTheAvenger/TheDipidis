/*
 * Probe der App-Bruecke im echten Browser mit nachgebauter Huelle: node scripts/app-bruecke-probe.cjs
 * (lokal PLAYWRIGHT_MODUL=$(npm root -g)/playwright). Zwei „Apps“ sind zwei Browser mit getrenntem Speicher.
 */
const { chromium } = require(process.env.PLAYWRIGHT_MODUL || 'playwright'), http = require('http'), fs = require('fs'), path = require('path');
const W = path.join(__dirname, '..'), PORT = 8931, B = `http://localhost:${PORT}`;
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(W, p); if (!f.startsWith(W) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYP[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const HUELLE = (installiert) => `window.__r=[];const m=(p,n,w)=>(a)=>{__r.push([p+'.'+n,a]);return Promise.resolve(w)};window.__h={};
window.Capacitor={Plugins:{Haptics:{notification:m('Haptics','notification'),impact:m('Haptics','impact')},Filesystem:{writeFile:m('Filesystem','writeFile',{uri:'file:///x'})},Share:{share:m('Share','share')},
AppLauncher:{canOpenUrl:m('AppLauncher','canOpenUrl',{value:${installiert}}),openUrl:m('AppLauncher','openUrl',{completed:true})},Browser:{open:m('Browser','open')},Drucken:{drucken:m('Drucken','drucken')},
App:{addListener:(n,f)=>{__h[n]=f},getLaunchUrl:m('App','getLaunchUrl',null),minimizeApp:m('App','minimizeApp')},LocalNotifications:{requestPermissions:m('LN','requestPermissions',{display:'granted'}),schedule:m('LN','schedule'),removeAllDeliveredNotifications:m('LN','weg')},KeepAwake:{keepAwake:m('KeepAwake','an'),allowSleep:m('KeepAwake','aus')},SplashScreen:{hide:m('Splash','hide')}}};`;
let fehler = 0; const pruefe = (n, ok, was) => { console.log(ok ? 'ok ' : 'ROT', n, ok ? '' : JSON.stringify(was)); if (!ok) fehler++; };
(async () => {
  await new Promise((r) => srv.listen(PORT, r));
  const br = await chromium.launch();
  const app = async (name, installiert, pfad) => { const c = await br.newContext({ userAgent: `Test DipidisApp/${name}`, viewport: { width: 390, height: 780 }, serviceWorkers: 'allow' }); await c.addInitScript(HUELLE(installiert)); const p = await c.newPage(); await p.goto(B + pfad); await p.waitForFunction(() => window.DipidisApp); return p; };
  const rufe = (p, n) => p.evaluate((x) => __r.filter((r) => r[0] === x).map((r) => r[1]), n);

  const n = await (await br.newContext()).newPage(); await n.goto(B + '/app-login.html'); await n.waitForTimeout(400);
  pruefe('im Browser wirkungslos', await n.evaluate(() => !window.DipidisApp && !document.documentElement.classList.contains('in-app') && /native code/.test(window.open.toString())));
  await n.goto(B + '/showdown/'); await n.waitForTimeout(1500);
  pruefe('im Browser kein eigener Service Worker fuer Showdown', await n.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length === 0));

  const d = await app('dipidis', true, '/app-login.html');
  await d.evaluate(() => { navigator.vibrate([140, 70, 140]); navigator.vibrate(20); });
  pruefe('Vibration', (await rufe(d, 'Haptics.notification')).length === 1 && (await rufe(d, 'Haptics.impact')).length === 1);
  await d.evaluate(async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['hallo'])); a.download = 'Deck & Bild.png'; a.click(); await new Promise((r) => setTimeout(r, 400)); });
  const w = (await rufe(d, 'Filesystem.writeFile'))[0];
  pruefe('Download wird Teilen', w && w.data === 'aGFsbG8=' && w.path === 'teilen/Deck - Bild.png' && (await rufe(d, 'Share.share'))[0].files[0] === 'file:///x', w);
  await d.evaluate(async () => { const a = document.createElement('a'); a.href = 'data:text/plain;base64,aGFsbG8='; a.download = 'x.txt'; document.body.append(a); a.click(); await new Promise((r) => setTimeout(r, 300)); });
  pruefe('auch data:-Adressen und Links im Dokument', (await rufe(d, 'Filesystem.writeFile'))[1]?.data === 'aGFsbG8=');
  await d.evaluate(async () => { const f = window.open('', '_blank'); f.document.write('<title>Proxys</title><p>Karte</p>'); f.document.close(); f.focus(); f.print(); await new Promise((r) => setTimeout(r, 200)); });
  const dr = (await rufe(d, 'Drucken.drucken'))[0]; pruefe('Drucken', dr && /Karte/.test(dr.html) && dr.name === 'Proxys' && await d.evaluate(() => !document.querySelector('iframe')), dr);
  await d.evaluate(() => window.open('https://limitlesstcg.com/x', '_blank', 'noopener')); pruefe('Fremdes im Browser-Fenster', (await rufe(d, 'Browser.open'))[0]?.url === 'https://limitlesstcg.com/x');
  await d.evaluate(async () => { localStorage.setItem('thedipidis-showdown-uebergabe', JSON.stringify({ name: 'ZZ-TEST Bär', text: '4 Dreepy TWM 128\n56 Basic Fire Energy SVE 2', ts: Date.now() })); window.open('/showdown/', '_blank'); await new Promise((r) => setTimeout(r, 200)); });
  const link = (await rufe(d, 'AppLauncher.openUrl'))[0]?.url || '';
  pruefe('Wechsel zu Showdown, Deck reist mit', link.startsWith('tcgshowdown://open?') && await d.evaluate(() => !localStorage.getItem('thedipidis-showdown-uebergabe') && location.pathname === '/app-login.html'), link);

  const s = await app('showdown', false, '/showdown/');
  await s.waitForSelector('[data-bereich="decks"]', { timeout: 30000 });
  pruefe('Showdown meldet sich als App', await s.evaluate(() => matchMedia && document.documentElement.classList.contains('in-app-showdown')));
  await s.evaluate((l) => __h.appUrlOpen({ url: 'tcgshowdown://open?p=' + encodeURIComponent('https://boese.example/') }), link); await s.evaluate(() => __h.appUrlOpen({ url: 'tcgshowdown://open?p=//boese.example/' }));
  await s.waitForTimeout(300); pruefe('Link auf fremde Seite wird abgewiesen', s.url().startsWith(B + '/showdown/'), s.url());
  await s.evaluate(() => __h.appUrlOpen({ url: 'tcgshowdown://open?p=%2Fshowdown%2F%3Fziel%3Ddecks' })); await s.waitForSelector('[data-bereich="decks"][aria-current="page"]', { timeout: 20000 }).catch(() => {});
  pruefe('Kurzbefehl oeffnet den Bereich', await s.evaluate(() => document.querySelector('[data-bereich="decks"]')?.getAttribute('aria-current') === 'page'));
  await s.evaluate(() => __h.backButton({ canGoBack: true })); pruefe('Zurueck-Taste verlaesst Showdown nicht', (await rufe(s, 'App.minimizeApp')).length === 1);
  await Promise.all([s.waitForNavigation(), s.evaluate((l) => __h.appUrlOpen({ url: l }), link)]); await s.waitForSelector('[data-bereich]', { timeout: 30000 });
  pruefe('Deck aus der anderen App kommt an', /ZZ-TEST Bär/.test(await s.evaluate(() => (document.querySelector('[data-bereich="practice"]').click(), new Promise((r) => setTimeout(() => r(document.body.innerText), 1500))))));
  await s.waitForTimeout(7000);
  await s.context().setOffline(true); await new Promise((r) => { srv.close(r); srv.closeAllConnections(); });
  await s.reload().catch(() => {}); const da = await s.waitForSelector('[data-bereich="practice"]', { timeout: 20000 }).catch(() => null);
  pruefe('Showdown startet ohne Netz', !!da);
  if (da) { await da.click(); await s.waitForTimeout(1500); pruefe('Vorlagen ohne Netz da', /Tier 1/.test(await s.evaluate(() => document.body.innerText))); }
  await br.close(); srv.close(); console.log(fehler ? `${fehler} ROT` : 'alles gut'); process.exit(fehler ? 1 : 0);
})();
