'use strict';
/* UI-181 (Hausi 25.12.2026): unten Meta · Deck-Analyse · Meta Call · Showdown ·
   Side Quest; Side Quest klappt Champions und Pocket auf. ds-nav.js wird ausgefuehrt. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const NAV = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'ds-nav.js'), 'utf8');

function seite() {
    const ding = () => ({ innerHTML: '', hidden: true, attr: {}, hoerer: [], addEventListener(t, f) { this.hoerer.push(f); },
        setAttribute(k, v) { this.attr[k] = v; }, removeAttribute(k) { delete this.attr[k]; } });
    const dinge = { dsNavHost: ding(), dsTabbarHost: ding(), dsSideQuestMenue: ding(), dsSideQuestBtn: ding() };
    const doc = { readyState: 'complete', hoerer: {}, getElementById: (id) => dinge[id] || null, querySelectorAll: () => [],
        querySelector: () => null, addEventListener(t, f) { (this.hoerer[t] = this.hoerer[t] || []).push(f); } };
    const ziele = [];
    const w = { document: doc, location: { set href(u) { ziele.push('->' + u); }, get href() { return ''; } },
        switchTab: (t) => { ziele.push(t); }, addEventListener() {}, setTimeout() {}, console };
    w.window = w;
    vm.runInNewContext(NAV, w);
    // Tipp auf ein Ziel (Gruppe) bzw. auf den Side-Quest-Knopf, danach erreicht er das Dokument.
    const tipp = (host, was) => {
        const e = { target: { closest: (sel) => was === 'sq' ? (/#dsSideQuestBtn/.test(sel) ? {} : null)
            : was && sel === '[data-ds-group]' ? { dataset: { dsGroup: was } } : null } };
        if (host) dinge[host].hoerer.forEach(f => f(e));
        (doc.hoerer.click || []).forEach(f => f(e));
    };
    return { w, dinge, ziele, tipp };
}

describe('UI-181: untere Leiste', () => {
    it('hat fuenf Plaetze, der vierte ist Showdown, Champions und Pocket liegen im Menue', () => {
        const html = seite().dinge.dsTabbarHost.innerHTML;
        const [leiste, menue] = html.split('<div id="dsSideQuestMenue"');
        const namen = (t) => [...t.matchAll(/<\/span>([^<]+)<\/button>/g)].map(m => m[1]);
        assert.deepEqual(namen(leiste), ['Meta', 'Deck-Analyse', 'Meta Call', 'Showdown', 'Side Quest']);
        assert.deepEqual(namen(menue), ['Champions', 'Pocket']);
    });
    it('Showdown fuehrt nach /showdown/, unten und oben', () => {
        const s = seite();
        s.tipp('dsTabbarHost', 'showdown'); s.tipp('dsNavHost', 'showdown');
        assert.deepEqual(s.ziele, ['->/showdown/', '->/showdown/']);
    });
    it('Side Quest klappt auf, waehlt und schliesst sich', () => {
        const s = seite(), m = s.dinge.dsSideQuestMenue;
        s.tipp('dsTabbarHost', 'sq');
        assert.equal(m.hidden, false);
        s.tipp('dsTabbarHost', 'pocket');
        assert.deepEqual(s.ziele, ['pocket']);
        assert.equal(m.hidden, true);
        assert.equal(s.dinge.dsSideQuestBtn.attr['aria-current'], 'page');
        s.tipp('dsTabbarHost', 'sq'); s.tipp(null, null);
        assert.equal(m.hidden, true, 'ein Tipp daneben schliesst');
    });
    it('ein Sprachwechsel verdoppelt die Klicks nicht', () => {
        const s = seite();
        s.w.DsNav.refresh();
        s.tipp('dsTabbarHost', 'sq');
        assert.equal(s.dinge.dsSideQuestMenue.hidden, false);
    });
});
