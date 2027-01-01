/*
 * Brücke zwischen Seite und den Apps „The Dipidis“ und „TCG Showdown“ (31.12.2026, FE-153, TS-51).
 *
 * Die Apps (apps/) sind schlanke Hüllen: Sie laden thedipidis.app bzw. thedipidis.app/showdown/ und sind damit immer auf
 * dem Stand der Seite. Diese Datei gleicht aus, was in einer App-Hülle anders ist als im Browser, und schaltet frei, was
 * nur eine App kann: Vibration am iPhone, Teilen-Menü für jede Datei, Drucken, Mitteilungen, Bildschirm bleibt an,
 * Wechsel zwischen den beiden Apps, Anmeldung mit Google über den Browser.
 *
 * Im Browser tut sie nichts: ohne Hülle endet sie nach der ersten Zeile und window.DipidisApp bleibt leer.
 */
(function () {
    'use strict';
    const kennung = /DipidisApp\/(dipidis|showdown)/.exec(navigator.userAgent || '');
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (!kennung || !P || window.DipidisApp) return;

    const APP = kennung[1];
    const SCHEMA = { dipidis: 'thedipidis', showdown: 'tcgshowdown' };
    // Was zwischen Seite und Showdown über localStorage übergeben wird. Zwei Apps haben zwei Speicher, also reist es im Link mit.
    const UEBERGABEN = ['thedipidis-showdown-uebergabe', 'thedipidis-journal-uebergabe'];
    const leise = (p) => Promise.resolve(p).catch(() => {});
    const b64 = (bytes) => btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const vonB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const meldung = (de, en) => {
        const text = (document.documentElement.lang || 'de').startsWith('en') ? en : de;
        if (typeof window.showNotification === 'function') window.showNotification(text, 'error'); else alert(text);
    };
    document.documentElement.classList.add('in-app', 'in-app-' + APP);
    const stil = document.createElement('style');
    // Kein heller Streifen über dem Kopf, kein Bildmenü beim Halten einer Karte, kein Gummiband am Seitenrand
    stil.textContent = 'html.in-app-dipidis body{padding-top:0}html.in-app{overscroll-behavior:none}html.in-app img{-webkit-touch-callout:none}';
    (document.head || document.documentElement).appendChild(stil);

    /* ---------- Vibration: Safari kennt sie nicht, die App schon ---------- */
    const vibriere = (muster) => {
        const summe = [].concat(muster || 0).reduce((a, b) => a + b, 0);
        if (!summe || !P.Haptics) return true;
        leise(summe > 100 ? P.Haptics.notification({ type: 'SUCCESS' }) : P.Haptics.impact({ style: 'LIGHT' }));
        return true;
    };
    try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibriere }); } catch (_) { /* bleibt */ }

    /* ---------- Dateien: Teilen-Menü statt Download, den es in der Hülle nicht gibt ---------- */
    const alsBase64 = (blob) => new Promise((ok, nein) => {
        const l = new FileReader();
        l.onload = () => ok(String(l.result).split(',')[1] || ''); l.onerror = () => nein(l.error);
        l.readAsDataURL(blob);
    });
    async function teileDateien(dateien, rest) {
        const files = [];
        for (const f of dateien) {
            const name = (f.name || 'datei').replace(/[^\p{L}\p{N} ._-]+/gu, '-');
            files.push((await P.Filesystem.writeFile({ path: 'teilen/' + name, data: await alsBase64(f), directory: 'CACHE', recursive: true })).uri);
        }
        try { await P.Share.share(Object.assign({}, rest, files.length ? { files } : {})); }
        catch (e) {
            if (/cancel/i.test(String(e && e.message))) throw new DOMException('abgebrochen', 'AbortError');
            throw e;
        }
    }
    const teilen = (d) => teileDateien((d && d.files) || [], { title: d && d.title, text: d && d.text, url: d && d.url });
    try {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: teilen });
    } catch (_) { /* bleibt */ }
    // blob:-Adressen darf die Seite wegen ihrer Sicherheitsregel (CSP) nicht abrufen: die letzten Dateien hier merken.
    const erzeugt = new Map(), erzeuge = URL.createObjectURL;
    URL.createObjectURL = function (o) {
        const u = erzeuge.call(URL, o);
        if (o instanceof Blob) { erzeugt.set(u, o); if (erzeugt.size > 12) erzeugt.delete(erzeugt.keys().next().value); }
        return u;
    };
    async function holeDatei(adresse) {
        if (erzeugt.has(adresse)) return erzeugt.get(adresse);
        const d = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(adresse);
        if (d) return new Blob([d[2] ? Uint8Array.from(atob(d[3]), (c) => c.charCodeAt(0)) : decodeURIComponent(d[3])], { type: d[1] });
        return (await fetch(adresse)).blob();
    }
    async function lade(a) {
        try {
            const blob = await holeDatei(a.href);
            await teileDateien([new File([blob], a.download || 'datei', { type: blob.type })], {});
        } catch (e) { if (e.name !== 'AbortError') meldung('Die Datei ließ sich nicht teilen.', 'The file could not be shared.'); }
    }

    /* ---------- Wohin führt ein Link? ---------- */
    /** 'dipidis' oder 'showdown' für eigene Adressen, 'fremd' für alles andere im Netz, null für den Rest (blob:, mailto:, #). */
    function ziel(adresse) {
        let u;
        try { u = new URL(adresse, location.href); } catch (_) { return null; }
        if (!/^https?:$/.test(u.protocol)) return null;
        if (u.origin !== location.origin) return 'fremd';
        if (/\.(png|jpe?g|webp|pdf|csv|json|txt)$/i.test(u.pathname)) return 'fremd';
        return u.pathname.startsWith('/showdown') ? 'showdown' : 'dipidis';
    }
    /** Wechselt in die andere App. Ist sie nicht installiert, geht es hier weiter — beide Hüllen können beide Seiten zeigen. */
    async function wechsle(wohin, adresse) {
        const u = new URL(adresse, location.href), mit = {};
        for (const k of UEBERGABEN) { try { const v = localStorage.getItem(k); if (v) mit[k] = v; } catch (_) { /* ohne Speicher */ } }
        const q = new URLSearchParams({ p: u.pathname + u.search + u.hash });
        if (Object.keys(mit).length) q.set('u', b64(new TextEncoder().encode(JSON.stringify(mit))));
        const link = SCHEMA[wohin] + '://open?' + q;
        let offen = false;
        // Gleich öffnen statt erst fragen: fehlt die andere App, meldet openUrl das selbst (completed: false), die Vorabfrage
        // (canOpenUrl) verneint auf dem iPhone auch bei installierter App, wenn das Schema dort nicht eingetragen ist (UI-183)
        try { offen = (await P.AppLauncher.openUrl({ url: link })).completed === true; } catch (_) { offen = false; }
        if (offen) { for (const k of Object.keys(mit)) localStorage.removeItem(k); } else location.href = u.href;
    }
    /** true: die Brücke übernimmt den Aufruf. */
    function oeffne(adresse, neuesFenster) {
        const z = ziel(adresse);
        if (z === 'fremd') { leise(P.Browser.open({ url: new URL(adresse, location.href).href })); return true; }
        const hier = location.pathname.startsWith('/showdown') ? 'showdown' : 'dipidis';
        if (z && z !== hier) {
            if (z === APP) location.href = adresse; else wechsle(z, adresse);
            return true;
        }
        if (z && neuesFenster) { location.href = adresse; return true; }
        return false;
    }

    document.addEventListener('click', (e) => {
        if (e.defaultPrevented) return;
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a) return;
        if (a.hasAttribute('download')) { e.preventDefault(); lade(a); return; }
        if (oeffne(a.getAttribute('href'), a.target === '_blank')) e.preventDefault();
    });
    // Links, die nie im Dokument hängen („a.click()“ nach createElement), kommen am Zuhörer oben nicht vorbei.
    const klick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        if (this.isConnected) return klick.call(this);
        if (this.hasAttribute('download')) return void lade(this);
        if (!oeffne(this.getAttribute('href') || '', this.target === '_blank')) klick.call(this);
    };

    /* ---------- window.open: Druckfenster und Adressen ---------- */
    function druckfenster() {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0';
        document.body.appendChild(f);
        const w = f.contentWindow, weg = () => f.remove();
        // document.open() räumt eigene Felder ab; ein Stellvertreter behält print() und close().
        return new Proxy({}, {
            get(_, k) {
                if (k === 'print') return () => {
                    const html = '<!DOCTYPE html>' + f.contentDocument.documentElement.outerHTML;
                    const p = P.Drucken ? P.Drucken.drucken({ html, name: f.contentDocument.title || 'The Dipidis' }) : Promise.reject(new Error('ohne Drucker'));
                    p.catch(() => meldung('Drucken geht in dieser App nicht. Öffne die Seite dafür im Browser.', 'Printing does not work in this app. Open the site in your browser.')).then(weg);
                };
                if (k === 'close') return weg;
                if (k === 'closed') return !f.isConnected;
                if (k === 'focus') return () => {};
                const v = w[k];
                return typeof v === 'function' ? v.bind(w) : v;
            },
            set(_, k, v) { w[k] = v; return true; },
        });
    }
    window.open = function (adresse) {
        if (!adresse || adresse === 'about:blank') return druckfenster();
        const z = ziel(adresse);
        if (z === null) { location.href = adresse; return window; }
        oeffne(adresse, true);
        // Aufrufer prüfen auf null („Fenster blockiert“) und setzen opener.
        return { closed: false, opener: null, close() {}, focus() {} };
    };

    /* ---------- Anmeldung mit Google: Google sperrt sie in App-Fenstern, also über den Browser ---------- */
    let anmeldung = null;
    async function googleAnmelden() {
        const paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
        const pk = b64(new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey)));
        const s = b64(crypto.getRandomValues(new Uint8Array(16)));
        anmeldung = { schluessel: paar.privateKey, s };
        await P.AppLauncher.openUrl({ url: location.origin + '/app-login.html?' + new URLSearchParams({ app: APP, pk, s }) });
    }
    async function anmeldungFertig(q) {
        const a = anmeldung;
        if (!a || q.get('s') !== a.s) return; // nicht von uns angefragt
        anmeldung = null;
        try {
            const pub = await crypto.subtle.importKey('raw', vonB64(q.get('e')), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
            const aes = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, a.schluessel, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
            const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: vonB64(q.get('i')) }, aes, vonB64(q.get('c')));
            const cred = window.firebase.auth.GoogleAuthProvider.credential(null, new TextDecoder().decode(klar));
            await window.firebase.auth().signInWithCredential(cred);
            window.dispatchEvent(new Event('dipidis-angemeldet'));
        } catch (e) { console.error('[App] Anmeldung', e); meldung('Die Anmeldung hat nicht geklappt. Versuch es noch einmal.', 'Sign-in failed. Please try again.'); }
    }

    /* ---------- Links in die App: Wechsel, Anmeldung, Einladung, Kurzbefehl auf dem Symbol ---------- */
    function kommtAn(url) {
        try { sessionStorage.setItem('app-startlink', url); } catch (_) { /* siehe getLaunchUrl unten */ }
        // Von Hand zerlegt: ältere Android-Fassungen kennen bei eigenen Schemata keinen Host (new URL liefert ihn leer)
        const m = /^([a-z]+):\/\/([^/?#]*)[^?#]*(?:\?([^#]*))?/i.exec(String(url));
        if (!m) return;
        if (/^https:/i.test(url) && new URL(url).origin === location.origin) { gehe(new URL(url), false); return; } // Android: geprüfter Link
        if (m[1].toLowerCase() !== SCHEMA[APP]) return;
        const q = new URLSearchParams(m[3] || '');
        if (m[2] === 'login') { anmeldungFertig(q); return; }
        if (m[2] !== 'open') return;
        const p = q.get('p') || '/';
        let neu;
        try { neu = new URL(p, location.origin); } catch (_) { return; }
        if (!p.startsWith('/') || neu.origin !== location.origin) return; // nie auf eine fremde Seite
        // Widget „Karte scannen“ (FE-157): js/karten-scan.js holt sich den Merker, sobald es geladen ist
        if (q.get('scan') === '1') { try { sessionStorage.setItem('karten-scan-start', String(Date.now())); } catch (_) { /* ohne Speicher */ } setTimeout(() => window.dispatchEvent(new Event('dipidis-scan')), 0); }
        const mit = {};
        try {
            const d = JSON.parse(new TextDecoder().decode(vonB64(q.get('u') || '')) || '{}');
            for (const k of UEBERGABEN) if (typeof d[k] === 'string') mit[k] = d[k];
        } catch (_) { /* ohne Übergabe */ }
        gehe(neu, mit);
    }
    function gehe(neu, mit) {
        const etwas = mit && Object.keys(mit).length > 0;
        const gleich = neu.pathname + neu.search === location.pathname + location.search;
        if (gleich && !etwas) { if (neu.hash) location.hash = neu.hash; return; }
        // Showdown fragt nach, wenn dadurch eine Übungspartie verloren ginge, und bricht bei „Nein“ ab
        if (!window.dispatchEvent(new CustomEvent('dipidis-verlassen', { cancelable: true }))) return;
        for (const k of Object.keys(mit || {})) localStorage.setItem(k, mit[k]);
        if (gleich) { history.replaceState(null, '', neu.href); location.reload(); } else location.href = neu.href;
    }
    if (P.App) {
        P.App.addListener('appUrlOpen', (d) => kommtAn(d.url));
        P.App.addListener('backButton', (d) => {
            // Ein laufendes Match verlässt man nie über die Zurück-Taste (Festlegung 26.12.).
            if (location.pathname.startsWith('/showdown') || !d.canGoBack) leise(P.App.minimizeApp()); else history.back();
        });
        // Kaltstart über einen Link. Das iPhone nennt hier den ZULETZT geöffneten, also auch schon erledigte: die merkt sich kommtAn.
        leise(P.App.getLaunchUrl().then((d) => {
            if (!d || !d.url || sessionStorage.getItem('app-startlink') === d.url) return;
            kommtAn(d.url);
        }));
    }

    /* ---------- Mitteilungen und Bildschirm ---------- */
    let darf = null;
    const erlaubnis = () => (darf ??= P.LocalNotifications ? P.LocalNotifications.requestPermissions().then((r) => r.display === 'granted', () => false) : Promise.resolve(false));
    async function melde(titel, text) {
        if (!document.hidden || !(await erlaubnis())) return;
        leise(P.LocalNotifications.schedule({ notifications: [{ id: 1, title: titel, body: text }] }));
    }
    const wach = (an) => { if (P.KeepAwake) leise(an ? P.KeepAwake.keepAwake() : P.KeepAwake.allowSleep()); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && P.LocalNotifications) leise(P.LocalNotifications.removeAllDeliveredNotifications()); });

    window.DipidisApp = { app: APP, ziel, oeffne: (adresse) => oeffne(adresse, false), wechsle, googleAnmelden, erlaubnis, melde, wach, kommtAn };
    const da = () => { if (P.SplashScreen) leise(P.SplashScreen.hide()); };
    if (document.readyState === 'complete') da(); else window.addEventListener('load', da);
})();
