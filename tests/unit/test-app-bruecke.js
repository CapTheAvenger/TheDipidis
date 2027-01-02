/* Apps (31.12.2026): die Bruecke tut im Browser nichts und nimmt in der App keine fremden Ziele an. Ablauf im echten Browser: scripts/app-bruecke-probe.cjs */
const { describe, it } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const W = path.join(__dirname, '../..'), lies = (f) => fs.readFileSync(path.join(W, f), 'utf8');
function lade(ua, pfad = '/showdown/') {
    const hoerer = {}, orte = [], loc = { origin: 'https://thedipidis.app', pathname: pfad, search: '', hash: '', reload() { orte.push('neu'); } };
    Object.defineProperty(loc, 'href', { get: () => 'https://thedipidis.app' + pfad, set: (v) => orte.push(v) });
    const speicher = new Map(), ls = { getItem: (k) => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, v), removeItem: (k) => speicher.delete(k) };
    class A {} A.prototype.click = function () {};
    const U = class extends URL {}; U.createObjectURL = () => 'blob:x';
    const w = { navigator: { userAgent: ua }, location: loc, localStorage: ls, sessionStorage: ls, history: { replaceState() {} }, URL: U, URLSearchParams, setTimeout, Event: class { constructor(n) { this.type = n; } }, Blob, TextDecoder, TextEncoder, atob, btoa, Uint8Array, HTMLAnchorElement: A, console,
        document: { createElement: () => ({}), head: { appendChild() {} }, documentElement: { lang: 'de', classList: { add() {} }, }, addEventListener() {}, readyState: 'complete', hidden: false }, open() {}, addEventListener() {},
        Capacitor: { Plugins: { App: { addListener: (n, f) => { hoerer[n] = f; }, getLaunchUrl: async () => null, minimizeApp: async () => {} } } } };
    w.CustomEvent = class { constructor(n) { this.type = n; } }; w.dispatchEvent = (e) => e.type !== 'dipidis-verlassen' || !w.__bleibt; w.window = w; vm.runInNewContext(lies('js/app-bruecke.js'), w);
    return { w, hoerer, orte, speicher };
}
describe('App-Bruecke', () => {
    it('im Browser wirkungslos, auch wenn jemand Capacitor vortaeuscht', () => {
        const a = lade('Mozilla/5.0 Safari'); const vorher = String(a.w.open);
        assert.equal(a.w.DipidisApp, undefined); assert.equal(String(a.w.open), vorher); assert.deepEqual(a.hoerer, {});
    });
    it('Links in die App bleiben auf thedipidis.app', () => {
        const a = lade('X DipidisApp/showdown'), auf = (p) => a.hoerer.appUrlOpen({ url: 'tcgshowdown://open?p=' + encodeURIComponent(p) });
        for (const p of ['https://boese.example/', '//boese.example/', 'javascript:alert(1)', '/\\boese.example/']) auf(p);
        a.hoerer.appUrlOpen({ url: 'https://boese.example/' }); a.hoerer.appUrlOpen({ url: 'thedipidis://open?p=%2F' });
        assert.deepEqual(a.orte, []);
        auf('/showdown/?ziel=online'); assert.deepEqual(a.orte, ['https://thedipidis.app/showdown/?ziel=online']);
    });
    it('sagt Showdown Nein (laufende Uebungspartie), bleibt alles, wie es ist', () => {
        const a = lade('X DipidisApp/showdown'); a.w.__bleibt = true; a.hoerer.appUrlOpen({ url: 'tcgshowdown://open?p=%2Fshowdown%2F%3Fziel%3Ddecks' }); assert.deepEqual(a.orte, []);
    });
    it('eine Uebergabe schreibt nur die beiden bekannten Schluessel', () => {
        const a = lade('X DipidisApp/showdown'), u = Buffer.from(JSON.stringify({ 'thedipidis-showdown-uebergabe': 'deck', 'firebase:authUser': 'x' })).toString('base64url');
        a.hoerer.appUrlOpen({ url: 'tcgshowdown://open?p=%2Fshowdown%2F&u=' + u }); assert.deepEqual([...a.speicher].filter(([k]) => k !== 'app-startlink'), [['thedipidis-showdown-uebergabe', 'deck']]);
    });
    it('eine Anmeldung, die niemand angefragt hat, wird verworfen', () => {
        const a = lade('X DipidisApp/showdown'); a.hoerer.appUrlOpen({ url: 'tcgshowdown://login?s=1&e=2&i=3&c=4' }); assert.deepEqual(a.orte, []);
    });
    it('UI-183: Showdown oeffnet die andere App, auch wenn die Vorabfrage Nein sagt; fehlt sie, geht es hier weiter', async () => {
        for (const da of [true, false]) {
            const a = lade('X DipidisApp/dipidis', '/'), auf = [];
            a.w.Capacitor.Plugins.AppLauncher = { canOpenUrl: async () => ({ value: false }), openUrl: async (x) => { auf.push(x.url); return { completed: da }; } };
            assert.equal(a.w.DipidisApp.oeffne('/showdown/'), true); await new Promise((r) => setTimeout(r, 5));
            assert.match(auf[0], /^tcgshowdown:\/\/open\?p=%2Fshowdown%2F/); assert.deepEqual(a.orte, da ? [] : ['https://thedipidis.app/showdown/']);
        }
    });
    it('UI-183: der Menuepunkt Showdown geht ueber die Bruecke', () => {
        const src = lies('js/ds-nav.js').replace(/\/\/[^\n]*/g, ''), i = src.indexOf('if (g.href)'), block = src.slice(i, src.indexOf('}', i) + 1);
        assert.ok(i > 0); const lauf = (app) => { const w = { location: { href: '' }, DipidisApp: app }; vm.runInNewContext('(function (window, g) {' + block + '})(w, { href: "/showdown/" })', { w }); return w.location.href; };
        assert.equal(lauf(undefined), '/showdown/'); assert.equal(lauf({ oeffne: () => true }), ''); assert.equal(lauf({ oeffne: () => false }), '/showdown/');
    });
    it('FE-157: nur scan=1 meldet den Scan an', () => {
        for (const [q, soll] of [['&scan=1', true], ['', false], ['&scan=0', false]]) { const a = lade('X DipidisApp/dipidis', '/'); a.hoerer.appUrlOpen({ url: 'thedipidis://open?p=%2F%23cards' + q }); assert.equal(a.speicher.has('karten-scan-start'), soll, q); }
    });
    it('eigene und fremde Adressen', () => {
        const z = lade('X DipidisApp/dipidis').w.DipidisApp.ziel;
        assert.equal(z('/showdown/#x'), 'showdown'); assert.equal(z('/#journal'), 'dipidis'); assert.equal(z('https://limitlesstcg.com/'), 'fremd'); assert.equal(z('mailto:a@b.c'), null);
    });
    it('Schluessel, Kennungen und Adressen passen zwischen App und Seite zusammen', () => {
        for (const app of ['dipidis', 'showdown']) { const c = JSON.parse(lies(`apps/${app}/capacitor.config.json`)); assert.equal(c.appId, 'app.thedipidis.' + app); assert.equal(c.appendUserAgent, 'DipidisApp/' + app); assert.ok(c.server.url.startsWith('https://thedipidis.app/')); }
        assert.match(lies('js/tcg-showdown-link.js'), /'thedipidis-showdown-uebergabe'/); assert.match(lies('js/battle-journal.js'), /'thedipidis-journal-uebergabe'/);
        assert.equal(JSON.parse(lies('.well-known/assetlinks.json'))[0].target.package_name, 'app.thedipidis.showdown');
        const d = lies('.github/workflows/deploy-pages.yml'); for (const f of ['app-login.html', 'apps.html', '.well-known']) assert.ok(d.includes(f), f);
    });
});
