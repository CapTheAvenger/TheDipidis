/*
 * Anmeldeseite der Apps (app-login.html, 31.12.2026).
 *
 * Zwei Fälle: IN der App (TCG Showdown hat keine eigene Anmeldung) mit E-Mail oder Google, und IM BROWSER, wenn eine App
 * die Google-Anmeldung hierher schickt (?app=…&pk=…&s=…). Dann geht der Google-Zugang mit dem Schlüssel der App
 * verschlüsselt zurück; nur die App, die gefragt hat, kann ihn lesen. Gespeichert wird hier nichts.
 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const q = new URLSearchParams(location.search);
    const SCHEMA = { dipidis: 'thedipidis', showdown: 'tcgshowdown' }, NAME = { dipidis: 'The Dipidis', showdown: 'TCG Showdown' };
    const app = SCHEMA[q.get('app')] ? q.get('app') : null, pk = q.get('pk'), s = q.get('s');
    const b64 = (b) => btoa(String.fromCharCode.apply(null, new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const vonB64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const sage = (t) => { $('meldung').textContent = t || ''; };

    if (app && pk && s) {
        $('titel').textContent = 'Bei ' + NAME[app] + ' anmelden';
        $('text').textContent = 'Du meldest die App ' + NAME[app] + ' auf diesem Handy mit deinem Google-Konto an. Hast du das nicht gerade in der App angetippt, schließ diese Seite.';
        $('mail').hidden = true; $('abbruch').hidden = true;
        $('google').className = '';
        $('google').addEventListener('click', () => {
            sage('');
            if (!window.google || !google.accounts || !google.accounts.oauth2) { sage('Google ist gerade nicht erreichbar. Lade die Seite neu.'); return; }
            google.accounts.oauth2.initTokenClient({
                client_id: window.GOOGLE_CLIENT_ID, scope: 'email profile',
                error_callback: () => sage('Das Google-Fenster wurde geschlossen oder blockiert.'),
                callback: async (r) => {
                    if (r.error || !r.access_token) { sage('Google hat die Anmeldung abgelehnt.'); return; }
                    try {
                        const paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
                        const ihrer = await crypto.subtle.importKey('raw', vonB64(pk), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
                        const aes = await crypto.subtle.deriveKey({ name: 'ECDH', public: ihrer }, paar.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
                        const iv = crypto.getRandomValues(new Uint8Array(12));
                        const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(r.access_token));
                        const link = SCHEMA[app] + '://login?' + new URLSearchParams({ s, e: b64(await crypto.subtle.exportKey('raw', paar.publicKey)), i: b64(iv), c: b64(c) });
                        $('google').hidden = true; $('zurueck-app').hidden = false; $('zurueck-app').href = link;
                        $('titel').textContent = 'Fast geschafft'; $('text').textContent = 'Tippe unten, um die Anmeldung in der App abzuschließen.';
                        location.href = link;
                    } catch (_) { sage('Das hat nicht geklappt. Geh zurück in die App und starte die Anmeldung noch einmal.'); }
                },
            }).requestAccessToken({ prompt: 'select_account' });
        });
        return;
    }

    if (!window.firebase || !window.FIREBASE_CREDS) { sage('Die Anmeldung ist gerade nicht erreichbar.'); return; }
    if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CREDS);
    $('text').textContent = 'Mit deinem Konto von thedipidis.app stehen deine Decks auch in TCG Showdown.';
    const weiter = () => { location.href = '/showdown/'; };
    window.addEventListener('dipidis-angemeldet', weiter);
    if (window.DipidisApp) $('google').addEventListener('click', () => { sage(''); window.DipidisApp.googleAnmelden().catch(() => sage('Der Browser ließ sich nicht öffnen.')); });
    else $('google').hidden = true; // im Browser meldet man sich auf der Seite selbst an
    $('mail').addEventListener('submit', async (e) => {
        e.preventDefault(); sage('');
        try { await firebase.auth().signInWithEmailAndPassword($('email').value.trim(), $('passwort').value); weiter(); }
        catch (f) { sage(/network/.test(f.code) ? 'Keine Verbindung.' : 'E-Mail oder Passwort stimmt nicht.'); }
    });
})();
