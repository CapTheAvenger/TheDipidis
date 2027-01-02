/*
 * Geteilter Binder (FE-159): binder.html?b=<Link>. Liest genau ein öffentliches Dokument und zeigt es; es gibt keinen Weg zum Schreiben.
 * „Auswahl zurückschicken“ ist derselbe Link mit &w=<Nummern der Karten>: wer ihn öffnet, sieht je Karte Seite und Fach.
 */
(async function () {
    'use strict';
    const q = new URLSearchParams(location.search), id = q.get('b') || '', de = /^de/i.test(navigator.language || 'de'), L = (d, e) => (de ? d : e), m = document.getElementById('meldung');
    document.documentElement.lang = de ? 'de' : 'en';
    const sage = (t) => { m.textContent = t; m.hidden = false; };
    if (!/^[A-Za-z0-9]{6,24}$/.test(id)) { sage(L('Dieser Link ist unvollständig.', 'This link is incomplete.')); return; }
    sage(L('Der Binder wird geholt …', 'Fetching the binder …'));
    let b = null, weg = false;
    try {
        const c = window.FIREBASE_CREDS || {}, r = await fetch('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(c.projectId) + '/databases/(default)/documents/shared_decks/' + id + '?key=' + encodeURIComponent(c.apiKey), { cache: 'no-store' });
        weg = r.status === 404;
        if (r.ok) { const f = (await r.json()).fields || {}; if (f.source && f.source.stringValue === 'binder') b = window.BinderDaten.entpacke(f.order && f.order.stringValue); else weg = true; }
    } catch (e) { console.error('[Binder]', e); }
    if (!b) { sage(weg ? L('Diesen Binder gibt es nicht mehr.', 'This binder no longer exists.') : L('Der Binder ließ sich nicht laden. Versuch es gleich noch einmal.', 'The binder could not be loaded. Please try again.')); return; }
    m.hidden = true; document.title = b.name + ' · The Dipidis';
    const auswahl = (q.get('w') || '').split('.').filter((x) => /^\d{1,5}$/.test(x)).map(Number);
    window.BinderBuch.oeffne({ wurzel: document.body, name: b.name, karten: b.karten, binder: b.binder, gast: true, sprache: de ? 'de' : 'en', stand: b.stand.split('-').reverse().join('.'), auswahl,
        auswahlTeilen: async (l, text, melde) => {
            const url = location.origin + '/binder.html?b=' + id + '&w=' + l.join('.');
            try { if (navigator.share) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(text + '\n' + url); melde(L('Kopiert, jetzt einfügen', 'Copied, now paste it')); } } catch (e) { if (e.name !== 'AbortError') melde(L('Teilen ging nicht', 'Sharing failed')); }
        } });
})();
