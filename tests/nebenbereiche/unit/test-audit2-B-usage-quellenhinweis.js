/**
 * Audit 2, Gruppe B — F03: Die Nutzungszahlen (champions_usage.json) stehen seit
 * 2026-07-17 still, wurden aber als 'Saison: Current' ohne Frische-/Quellhinweis
 * gezeigt. champions_usage.json hat KEIN Datumsfeld, 'Current' suggeriert also
 * unbelegbare Frische. Fix (nur Frontend): Saison-/Nutzungsanzeige traegt jetzt
 * einen Quell-/Stand-Hinweis (Quelle championsbattledata.com · Stand unbekannt).
 *
 * Audit 3 hat nachgezogen: sobald champions_usage.json ein _meta.scraped_at
 * traegt, zeigt die Zeile das echte Datum. Dieser Test beschreibt weiterhin den
 * Zustand OHNE Datum — dann muss es ehrlich bei "Stand unbekannt" bleiben.
 *
 * Test: a) das ECHTE usageSeasonLbl (Pokédex-Overlay) wird ausgefuehrt und muss
 * Quelle + Stand-unbekannt tragen; b) die ECHTE render()-Kopfzeile des
 * Nutzung-Reiters wird mit einem DOM-Stub ausgefuehrt und muss den Quellhinweis
 * enthalten.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');
const POKEDEX = fs.readFileSync(path.join(ROOT, 'js', 'app-side-quest-pokedex.js'), 'utf8');
const USAGE = fs.readFileSync(path.join(ROOT, 'js', 'app-side-quest-usage.js'), 'utf8');

function cutBalanced(src, sig) {
  const a = src.indexOf(sig);
  assert.ok(a > -1, sig + ' nicht gefunden');
  const open = src.indexOf('{', a);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(a, i + 1); }
  }
  throw new Error('Ende ' + sig + ' nicht gefunden');
}

/* UI-173 (Hausi 04.12.2026): die Zeile „Saison · Quelle · Stand unbekannt“
   stand im Pokémon-Detail; sie gehoert nach Quellen & Methodik. Das Detail
   zeigt sie nicht mehr, die Quellenseite nennt Quelle UND fehlendes Datum. */
describe('F03 (Pokédex) — Quelle und Stand stehen unter Quellen & Methodik', () => {
  it('das Detail zeigt keine Saison-/Quellzeile mehr', () => {
    assert.doesNotMatch(POKEDEX, /usageSeasonLbl|sqp-d-season/);
  });
  it('Quellen & Methodik nennt die Quelle und dass sie kein Datum fuehrt (de+en)', () => {
    const Q = fs.readFileSync(path.join(ROOT, 'js', 'app-quellen.js'), 'utf8');
    assert.match(Q, /championsbattledata\.com, Saison „Current“\. Die Quelle nennt kein ' \+\s*'Datum/);
    assert.match(Q, /championsbattledata\.com, season "Current"\. The source gives no date/);
  });
});

// Den echten sourceNote-Text aus usage.js (de) ziehen.
function realSourceNote() {
  const m = USAGE.match(/sourceNote:\s*'([^']*championsbattledata[^']*)'/);
  assert.ok(m, 'sourceNote (de) nicht gefunden');
  return m[1];
}

describe('F03 (Nutzung-Reiter) — render() traegt den Quellhinweis in der Kopfzeile', () => {
  it('die gerenderte Kopfzeile enthaelt Quelle + Stand-unbekannt', () => {
    const renderSrc = cutBalanced(USAGE, 'function render(');
    let captured = '';
    const host = { get hidden() { return false; }, set innerHTML(v) { captured = v; } };
    const scope = {
      document: { getElementById: () => host },
      _teams: [{ name: 'A' }, { name: 'B' }],
      _format: 'doubles',
      esc: (s) => String(s),
      L: () => ({
        brand: 'Nutzung', pokemonCount: 'Pokémon', doubles: 'Doppel', singles: 'Einzel',
        sourceNote: realSourceNote(),
      }),
      filterHtml: () => '', listHtml: () => '', detailHtml: () => '', wire: () => {},
      // Seit Audit 3 baut render() die Zeile ueber quellHinweis(), damit ein
      // vorhandenes _meta.scraped_at als echtes Datum erscheint. Ohne Datum —
      // und genau das ist der Zustand, den dieser Test beschreibt — faellt die
      // Funktion auf sourceNote zurueck. Hier die ECHTE Funktion aus der
      // Quelle einsetzen statt eine Attrappe, sonst prueft der Test seinen
      // eigenen Nachbau.
      quellHinweis: (function () {
        const src = cutBalanced(USAGE, 'function quellHinweis(') + '\n; return quellHinweis;';
        // eslint-disable-next-line no-new-func
        return new Function('_usageMeta', 'L', 'getLang', src)(
          {}, () => ({ sourceNote: realSourceNote() }), () => 'de');
      }()),
    };
    const names = Object.keys(scope);
    // eslint-disable-next-line no-new-func
    const fn = new Function(...names, renderSrc + '\nreturn render();');
    fn(...names.map(k => scope[k]));
    assert.ok(captured.includes('championsbattledata.com'),
      'Kopfzeile nennt die Quelle nicht: ' + captured.slice(0, 400));
    assert.match(captured, /Stand unbekannt/, 'Kopfzeile ohne Stand-unbekannt-Hinweis');
  });
});
