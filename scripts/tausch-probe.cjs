/*
 * Tausch abschließen im echten Browser (FE-161, FE-162): Seite aus dem Repo, Konto als Attrappe im Speicher. Prüft Buchen,
 * Abbruch durch den Server, Doppelklick, Rückgängig (auch wenn das Laden scheitert) und dass Übersicht und Ergebnis gleich sind.
 *   node scripts/tausch-probe.cjs [Breite] [Höhe] [Ordner für Bilder]
 */
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const R = process.env.R || path.join(__dirname, '..'), BILDER = process.argv[4], assert = require('assert');
const b0 = fs.readFileSync(path.join(R, 'images/binder/leder.webp'));
const typ = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((q, a) => { let p = path.join(R, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { a.writeHead(404); a.end(); return; } a.writeHead(200, { 'content-type': typ[path.extname(p)] || 'application/octet-stream' }); a.end(fs.readFileSync(p)); }).listen(8126);
(async () => {
  const br = await chromium.launch(Object.assign({ args: ['--use-gl=swiftshader'] }, process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}));
  const [w, h] = [+(process.argv[2] || 390), +(process.argv[3] || 844)], n = w;
  const p = await (await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 700, isMobile: w < 700, serviceWorkers: 'block', locale: 'de-DE' })).newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (c) => process.env.LAUT && console.log(c.text()));
  await p.route((u) => u.hostname !== 'localhost', (r) => (r.request().resourceType() === 'image' ? r.fulfill({ body: b0, headers: { 'content-type': 'image/webp', 'access-control-allow-origin': '*' } }) : r.abort()));
  await p.goto('http://localhost:8126/'); await p.waitForFunction(() => window.allCardsDatabase && window.allCardsDatabase.length > 15000 && window.Tausch && window.Binder, null, { timeout: 90000 });
  await p.evaluate(async () => {
    const SP = new Map(); window.__SP = SP; window.__U = []; const kopie = (d) => JSON.parse(JSON.stringify(d));
    const doc = (q) => ({ id: q.split('/').pop(), path: q, collection: (c) => col(q + '/' + c), set: async (d) => { SP.set(q, kopie(d)); }, update: async (...a) => { window.__U.push(a.length); }, delete: async () => { SP.delete(q); }, get: async () => ({ exists: SP.has(q), data: () => SP.get(q) }) });
    const col = (q) => ({ doc: (i) => doc(q + '/' + (i || Math.random())), get: async (o) => { await new Promise((r) => setTimeout(r, 200)); if (window.__blind && (!window.__nur || q.endsWith(window.__nur))) { if (o && o.source === 'server') throw new Error('blind'); return { docs: [], empty: true, metadata: { fromCache: true } }; } return { docs: [...SP].filter(([k]) => k.startsWith(q + '/')).map(([k, v]) => ({ id: k.split('/').pop(), data: () => kopie(v) })) }; } });
    const auth1 = { currentUser: { uid: 'u1' }, onAuthStateChanged() {} }, db1 = { collection: col, batch: () => { const l = [], n = []; return { set: (r, d) => n.push([r, d]), update: (r, ...a) => l.push(a), delete() {}, commit: async () => { await new Promise((r) => setTimeout(r, 150)); if (window.__kaputt) throw new Error('offline'); for (const [r, d] of n) SP.set(r.path, kopie(d)); window.__U.push(l.length + n.length); } }; } };
    window.auth = auth1; window.db = db1; try { auth = auth1; db = db1; } catch (_) {}
    const dr = (n, v) => [{ id: 'TWM-22', set: 'TWM', number: '22', n, v }];
    SP.set('users/u1/archetypBoxen/b1', { archetyp: 'Ogerpon', name: 'Ogerpon', karten: [{ id: 'TWM-22', set: 'TWM', number: '22', name: 'Sinistcha', typ: 'Pokemon', gefordert: 4, status: 'original', drucke: dr(2) }] });
    SP.set('users/u1/binder/x1', { name: 'ZZ-TEST', c: 3, r: 3, farbe: 'Beere', karten: [{ id: 'Sinistcha|TWM|22', n: 2 }, { id: "N's Zorua|PPS9JTG|97", n: 2 }], plan: [] });
    window.userTradelist = new Set(['Sinistcha|TWM|22', 'Sinistcha|TWM|22|stempel-trick-or-trade-2024', "N's Zorua|JTG|97|stempel-play-pokemon", 'Pikachu|30C|24']); window.userTradelistCounts = new Map([['Sinistcha|TWM|22', 3], ["N's Zorua|JTG|97|stempel-play-pokemon", 2]]);
    window.userWishlist = new Set(['Charmander|OBF|26', 'Arcanine ex|OBF|32', 'Meganium|MEP|1']); window.userWishlistCounts = new Map([['Charmander|OBF|26', 2]]);
    window.userCollection = new Set(['Sinistcha|TWM|22']); window.userCollectionCounts = new Map([['Sinistcha|TWM|22', 3], ["N's Zorua|PPS9JTG|97", 2]]); window.userCollectionReverseCounts = new Map(); window.userCollectionVariantCounts = new Map([['Sinistcha|TWM|22', { 'stempel-trick-or-trade-2024': 1 }]]);
    document.querySelectorAll('#profile-content, .profile-logged-in, #user-profile').forEach((e) => { e.style.display = 'block'; e.classList.remove('d-none'); });
    window.switchTabAndUpdateMenu('profile'); switchProfileTab('tradelist'); updateTradelistUI(); updateWishlistUI();
    let e = document.getElementById('tradelist-grid'); while (e && e !== document.body) { if (getComputedStyle(e).display === 'none') { e.classList.remove('d-none', 'display-none'); e.style.display = 'block'; } e = e.parentElement; } document.getElementById('tradelist-grid').style.display = 'grid';
  });
  await p.waitForTimeout(2500); const T = (t) => p.waitForTimeout(t), foto = (x) => (BILDER ? p.screenshot({ path: `${BILDER}/z-${n}-${x}.png` }) : null);
  const stand = () => p.evaluate(() => JSON.stringify({ tausch: [...userTradelist].map((i) => i.split('|').slice(1).join('|') + ':' + (userTradelistCounts.get(i) || 1)), samml: [...userCollectionCounts], rev: [...userCollectionReverseCounts], v: [...userCollectionVariantCounts], wunsch: [...userWishlist].map((i) => i + ':' + (userWishlistCounts.get(i) || 1)), box: __SP.get('users/u1/archetypBoxen/b1').karten[0].drucke, binder: __SP.get('users/u1/binder/x1').karten }));
  const sortiert = (x) => { const o = JSON.parse(x); for (const k of Object.keys(o)) if (Array.isArray(o[k])) o[k] = o[k].map((y) => JSON.stringify(y)).sort(); return o; };
  const vorher = await stand(), gleich = async (text) => { assert.deepEqual(sortiert(await stand()), sortiert(vorher), text); console.log('ok  ' + text); };
  const an = (id) => p.evaluate((i) => [...document.querySelectorAll('[data-tz]')].find((z) => z.dataset.tzId === i && z.offsetParent !== undefined).querySelector('[data-tz-tat="1"]').click(), id).then(() => T(60));
  await p.evaluate(() => document.getElementById('tradelist-grid').scrollIntoView());
  for (const i of ['Sinistcha|TWM|22', 'Sinistcha|TWM|22', "N's Zorua|JTG|97|stempel-play-pokemon", 'Charmander|OBF|26', 'Charmander|OBF|26', 'Meganium|MEP|1']) await an(i);
  await T(200); await foto('1'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  const fertig = p.locator('#tz-leiste-raus [data-tz-leiste=fertig]');
  for (const nur of ['', 'archetypBoxen', 'binder']) { await p.evaluate((x) => { window.__blind = true; window.__nur = x; }, nur); await fertig.click(); await T(900); assert.equal(await p.locator('#tzDialog').count(), 0); await gleich('keine Antwort vom Server (' + (nur || 'alles') + '): es wird nicht gebucht'); await p.evaluate(() => { window.__blind = false; window.__nur = ''; }); }
  await fertig.dblclick(); await p.waitForSelector('#tzDialog li'); await T(600); assert.equal(await p.locator('#tzDialog').count(), 1); console.log('ok  Doppelklick öffnet ein Fenster');
  await p.selectOption('#tzDialog select', 'r'); await T(300); await foto('2');
  const zeilen = await p.evaluate(() => [...document.querySelectorAll('#tzDialog li')].map((l) => l.querySelector('b').innerText + ' :: ' + l.querySelector('small').innerText)); console.log('    ' + zeilen.join('\n    '));
  assert.match(zeilen[0], /Tauschliste 3 → 1 · Sammlung 3 → 1 · Ogerpon −1 · Sammelbinder „ZZ-TEST“ −2/); assert.match(zeilen[1], /Sammlung 2 → 1 · Sammelbinder „ZZ-TEST“ −1/); const gewaehlt = await p.evaluate(() => [...document.querySelectorAll('#tzDialog li')][3].querySelector('select').value); assert.notEqual(gewaehlt, 'n');
  await p.evaluate(() => { window.__kaputt = true; }); await p.click('[data-tz-los]'); await T(600); await gleich('lehnt der Server ab, ändert sich nichts'); await p.evaluate(() => { window.__kaputt = false; });
  await p.dblclick('[data-tz-los]'); await T(3000); await foto('3');
  const e = JSON.parse(await stand());
  assert.ok(e.tausch.includes('TWM|22:1') && e.tausch.includes('JTG|97|stempel-play-pokemon:1'), 'Tauschliste wie angezeigt, auch nach dem Abgleich der Boxen: ' + e.tausch);
  assert.deepEqual(new Map(e.samml).get('Sinistcha|TWM|22'), 1); assert.deepEqual(e.rev, [['Charmander|OBF|26', 2]]); assert.deepEqual(e.wunsch, ['Arcanine ex|OBF|32:1']); assert.equal(e.box[0].n, 1); assert.deepEqual(e.binder, [{ id: "N's Zorua|PPS9JTG|97", n: 1 }]);
  assert.ok(!new Map(e.samml).has('Meganium|MEP|1') && (new Map(e.v).get('Meganium|MEP|1') || {})[gewaehlt] === 1, 'gebucht wird die angezeigte Fassung'); console.log('ok  gebucht wie angezeigt, einmal');
  const undo = p.locator('#tz-leiste-raus [data-tz-leiste=undo]'), nachher = await stand();
  await p.evaluate(() => { window.__blind = true; }); for (let i = 0; i < 3; i++) { await undo.click(); await T(500); } assert.equal(await stand(), nachher); console.log('ok  Rückgängig ohne Netz ändert nichts'); await p.evaluate(() => { window.__blind = false; });
  await undo.dblclick().catch(() => {}); await T(3000); await gleich('Rückgängig stellt alles her, auch die Tauschliste');
  await br.close(); srv.close();
})().catch((e) => { console.error(e.stack.slice(0, 900)); process.exit(1); });
