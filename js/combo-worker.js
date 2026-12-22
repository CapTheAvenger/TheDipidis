// Web Worker des Starthand-Simulators: rechnet abseits des Hauptthreads.
//
// DIESE DATEI GEHOERT NICHT IN EIN <script>-TAG. Sie lief bis zum
// 20.08.2026 zusaetzlich als normales Skript auf der Hauptseite — dort
// setzt `self.onmessage` einen Nachrichten-Empfaenger auf window, der
// jede fremde postMessage-Zustellung entgegennimmt. Geladen wird sie
// ausschliesslich ueber new Worker() in js/draw-simulator.js; deshalb steht
// hier auch nichts auf oberster Ebene ausser dem Kern und dem Handler.
//
// Gerechnet wird in js/starthand-kern.js — dieselbe Datei nimmt die Seite
// als Rueckfall ohne Worker. Der Versionsstempel der Worker-Adresse gilt
// auch fuer den Kern, sonst laeuft hier nach einem Deploy der alte.

self.importScripts('starthand-kern.js' + (self.location && self.location.search ? self.location.search : ''));

self.onmessage = function (e) {
    const payload = e && e.data ? e.data : {};
    const deck = Array.isArray(payload.deck) ? payload.deck : [];
    const ziele = Array.isArray(payload.targetCardNames) ? payload.targetCardNames : [];
    const iterationen = Number(payload.iterations) > 0 ? Math.floor(Number(payload.iterations)) : 10000;
    if (!deck.length || !ziele.length) {
        self.postMessage({ error: 'invalid-payload' });
        return;
    }
    self.postMessage(self.StarthandKern.tabelle(deck, ziele, iterationen));
};
