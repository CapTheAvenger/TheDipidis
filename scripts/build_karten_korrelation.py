"""
════════════════════════════════════════════════════════════════════════
KARTENKORRELATION FÜR DIE DECK-ANALYSE (FE-73 bis FE-75)
════════════════════════════════════════════════════════════════════════

BESTELLT (Hausi, 06.12.2026, Vergleichsseite „Vergleich Kartenkorrelation“,
Antwort „Sieht gut aus — bitte alles bauen“):

  FE-73  Usage-Band antippen → je Kopienzahl Listen, Anteil und WR, dazu
         „wird oft gespielt mit / statt“.
  FE-74  grüner/roter Rahmen für situative Karten (WR mit gegen ohne).
  FE-75  „Kombi prüfen“ im Deck Builder: wie viele Listen spielen 2–4
         gewählte Karten zusammen.

WARUM EINE ABGELEITETE DATEI
----------------------------
Die Quelle (data/tournament_decklists_per_player_<format>_<monat>.csv) ist
für das aktuelle Format rund 40 MB — am Telefon kein Ladebalken, sondern ein
Abbruch. Dieses Skript zieht heraus, was die drei Funktionen brauchen, und
entsteht wie data/post_decklists.json bei JEDEM Deploy aus dem Stand, der
gerade ausgeliefert wird (deploy-pages.yml). Es kann also nie älter oder
neuer sein als die Quelle daneben.

Zwei Dateien:
  karten_korrelation.json        Verteilungen, WR mit/ohne, Paare (sofort)
  karten_korrelation_listen.json Kurzform aller Listen je Archetyp, nur für
                                 „Kombi prüfen“ (wird erst beim Antippen
                                 geladen)

WAS GEZÄHLT WIRD
----------------
* Grundgesamtheit: alle Listen des aktuellen Formats (online und vor Ort),
  je (Turnier, Spieler) eine. Eine Liste, die nicht 60 Karten zählt, ist
  keine Deckliste und fällt heraus; die Zahl steht im Kopf.
* Karten werden über den NAMEN zusammengezählt, wie auf der Kachel
  („Ø 1,86x“ zählt Budew über alle Drucke). Das ist eine Zählung je
  Kartenname innerhalb einer Liste, kein Verbinden von Kartendaten.
* WR = Siege ÷ Spiele, S / (S + N + U) — dieselbe Formel, die
  js/win-rate-konvention.js als „Quote je Deck“ führt. Siege und Spiele
  stehen roh in der Datei; die Oberfläche teilt selbst und zeigt unter
  MIN_SPIELE keine Quote.
* Rahmen (FE-74): Anteil unter 90 %, mindestens 300 Spiele mit der Karte,
  und der Abstand „mit“ gegen „ohne“ ist mindestens zwei Standardfehler
  (z ≥ 2, Zwei-Stichproben-Test auf Anteile). Das Skript schreibt das
  Ergebnis als 'r' = +1 / −1 hinein, die Regel steht im Kopf.
* Paare (FE-73): φ-Koeffizient der Anwesenheit zweier Karten. Aufgenommen
  ab |φ| ≥ 0,3, wenn beide Karten in 8 % bis 92 % der Listen stehen.

AUFRUF
------
    python3 scripts/build_karten_korrelation.py [--aus <datei>] [--listen <datei>]

Fehlt die Quelle, schreibt das Skript gültige leere Dateien und endet mit 0:
der Deploy darf daran nicht hängen, die Oberfläche sagt dann ehrlich, dass
für dieses Deck keine Einzellisten vorliegen.
════════════════════════════════════════════════════════════════════════
"""
from __future__ import annotations

import argparse
import datetime
import json
import math
import os
import sys

WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(WURZEL, 'scripts'))
import per_player_auszuege as ppa  # noqa: E402

DATA = os.path.join(WURZEL, 'data')

MIN_LISTEN_DECK = 10      # darunter kein Eintrag für den Archetyp
MIN_LISTEN_KARTE = 2      # Karte in nur einer Liste: Einzelfall, kein Eintrag
RAHMEN_MAX_ANTEIL = 90.0  # Prozent
RAHMEN_MIN_SPIELE = 300
RAHMEN_MIN_Z = 2.0
PAAR_MIN_PHI = 0.3
PAAR_ANTEIL = (8.0, 92.0)
PAARE_JE_KARTE = 6        # die Oberfläche zeigt höchstens drei je Richtung
TAUSCH_MIN_GRUPPE = 10    # Kopienzahl-Gruppe braucht so viele Listen
TAUSCH_MIN_LISTEN = 5     # Tauschkarte: in mindestens so vielen Listen der Gruppe
TAUSCH_MIN_DELTA = 0.1    # Unterschied im Ø der Kopien gegen die übliche Gruppe
TAUSCH_JE_GRUPPE = 3


def _zahl(x, vorgabe=0):
    try:
        return int(float(str(x).strip().replace(',', '.')))
    except (TypeError, ValueError):
        return vorgabe


def formatschluessel(ordner=DATA):
    """Der aktuelle Format-Schlüssel, z. B. 'TEF-DLR'. Kommt aus
    data/format_window.json; steht er nicht unter den Auszügen, der
    jüngste vorhandene (alphabetisch nach Monat sortierte Auszüge)."""
    vorhanden = ppa.metas(ordner)
    try:
        with open(os.path.join(ordner, 'format_window.json'), encoding='utf-8') as f:
            fw = json.load(f)
        k = f"{fw.get('oldest_legal_set', '')}-{fw.get('current_set', '')}"
        if k in vorhanden:
            return k
    except (OSError, ValueError):
        pass
    if not vorhanden:
        return None
    juengster = None
    for p in ppa.pfade(ordner):
        key = ppa.schluessel_aus_dateiname(os.path.basename(p))
        if key and (juengster is None or ppa.monat_aus_schluessel(key) > ppa.monat_aus_schluessel(juengster)):
            juengster = key
    return ppa.meta_aus_schluessel(juengster) if juengster else None


def listen_lesen(ordner, meta):
    listen = {}
    for r in ppa.quelle_zeilen(ordner, meta=meta):
        tid = ((r.get('tournament_id') or '').strip()
               or (r.get('limitless_tournament_id') or '').strip())
        spieler = (r.get('player_name') or '').strip()
        if not tid or not spieler:
            continue
        k = (tid, spieler)
        e = listen.get(k)
        if e is None:
            e = listen[k] = {
                'archetyp': (r.get('deck_archetype') or '').strip(),
                's': _zahl(r.get('wins')),
                'sp': _zahl(r.get('wins')) + _zahl(r.get('losses')) + _zahl(r.get('ties')),
                'karten': {},
                'gesamt': 0,
            }
        n = _zahl(r.get('count'))
        name = (r.get('card_name') or '').strip()
        if n <= 0 or not name:
            continue
        e['karten'][name] = e['karten'].get(name, 0) + n
        e['gesamt'] += n
    return list(listen.values())


def z_wert(s1, n1, s2, n2):
    if n1 <= 0 or n2 <= 0:
        return 0.0
    p = (s1 + s2) / (n1 + n2)
    se = math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
    return 0.0 if se == 0 else (s1 / n1 - s2 / n2) / se


def phi(n, n11, na, nb):
    den = math.sqrt(na * (n - na) * nb * (n - nb))
    return 0.0 if den == 0 else (n * n11 - na * nb) / den


def deck_auswerten(liste):
    n = len(liste)
    s_ges = sum(d['s'] for d in liste)
    sp_ges = sum(d['sp'] for d in liste)
    zaehl = {}
    for d in liste:
        for name in d['karten']:
            zaehl[name] = zaehl.get(name, 0) + 1
    karten = {}
    for name, anz in zaehl.items():
        if anz < MIN_LISTEN_KARTE:
            continue
        vert = {}
        for d in liste:
            k = d['karten'].get(name, 0)
            v = vert.setdefault(k, [k, 0, 0, 0])
            v[1] += 1
            v[2] += d['s']
            v[3] += d['sp']
        s_mit = sum(v[2] for k, v in vert.items() if k > 0)
        sp_mit = sum(v[3] for k, v in vert.items() if k > 0)
        s_ohne = vert.get(0, [0, 0, 0, 0])[2]
        sp_ohne = vert.get(0, [0, 0, 0, 0])[3]
        anteil = anz / n * 100
        r = 0
        if anteil < RAHMEN_MAX_ANTEIL and sp_mit >= RAHMEN_MIN_SPIELE and sp_ohne > 0:
            z = z_wert(s_mit, sp_mit, s_ohne, sp_ohne)
            if z >= RAHMEN_MIN_Z:
                r = 1
            elif z <= -RAHMEN_MIN_Z:
                r = -1
        karten[name] = {
            'v': [vert[k] for k in sorted(vert)],
            'm': [s_mit, sp_mit],
            'o': [s_ohne, sp_ohne],
            'r': r,
        }
    # Tauschkarten (FE-76, Hausi 06.12.2026, 02:43): „die nur 1 Knospi
    # gespielt haben, gegen was haben sie das zweite getauscht — und je
    # Karte die WR". Verglichen wird jede Kopienzahl-Gruppe mit der
    # üblichen (der häufigsten). Spielt die Gruppe WENIGER Kopien, zählen
    # Karten, von denen sie im Schnitt mehr spielt; spielt sie MEHR,
    # Karten, von denen sie weniger spielt. WR = die Listen der Gruppe, die
    # diese Karte über (bzw. unter) der üblichen Zahl spielen.
    for name, e in karten.items():
        gruppen = {}
        for d in liste:
            gruppen.setdefault(d['karten'].get(name, 0), []).append(d)
        if len(gruppen) < 2:
            continue
        modus = max(gruppen, key=lambda k: (len(gruppen[k]), -k))
        M = gruppen[modus]
        tausch = {}
        for k, G in gruppen.items():
            if k == modus or len(G) < TAUSCH_MIN_GRUPPE:
                continue
            weniger = k < modus
            andere = set().union(*[set(d['karten']) for d in G], *[set(d['karten']) for d in M]) - {name}
            res = []
            for x in andere:
                ak = sum(d['karten'].get(x, 0) for d in G) / len(G)
                am = sum(d['karten'].get(x, 0) for d in M) / len(M)
                delta = (ak - am) if weniger else (am - ak)
                if delta < TAUSCH_MIN_DELTA:
                    continue
                ueblich = round(am)
                betr = [d for d in G if (d['karten'].get(x, 0) > ueblich if weniger
                                         else d['karten'].get(x, 0) < ueblich)]
                if len(betr) < TAUSCH_MIN_LISTEN:
                    continue
                res.append([x, round(delta, 2), len(betr),
                            sum(d['s'] for d in betr), sum(d['sp'] for d in betr)])
            res.sort(key=lambda r: (-r[2], -r[1], r[0]))
            if res:
                tausch[str(k)] = res[:TAUSCH_JE_GRUPPE]
        if tausch:
            e['t'] = {'modus': modus, 'g': tausch}
    # Paare
    sit = [k for k, a in zaehl.items()
           if PAAR_ANTEIL[0] <= a / n * 100 <= PAAR_ANTEIL[1]]
    sit.sort()
    anwesend = {k: [k in d['karten'] for d in liste] for k in sit}
    paare = {}
    for i, a in enumerate(sit):
        for b in sit[i + 1:]:
            n11 = sum(1 for x, y in zip(anwesend[a], anwesend[b]) if x and y)
            f = phi(n, n11, zaehl[a], zaehl[b])
            if abs(f) >= PAAR_MIN_PHI:
                paare.setdefault(a, []).append([b, round(f, 2), n11])
                paare.setdefault(b, []).append([a, round(f, 2), n11])
    for name, ps in paare.items():
        ps.sort(key=lambda p: -abs(p[1]))
        if name in karten:
            karten[name]['p'] = ps[:PAARE_JE_KARTE]
    return {'n': n, 's': s_ges, 'sp': sp_ges, 'k': karten}


def listen_kurzform(liste):
    """Je Liste [Siege, Spiele, 'i.j.k'] mit den Indizes der Karten, die
    NICHT in jeder Liste stehen. Karten in allen Listen stehen in 'immer'
    — sie verändern keine Kombination und blähten die Datei auf."""
    n = len(liste)
    zaehl = {}
    for d in liste:
        for name in d['karten']:
            zaehl[name] = zaehl.get(name, 0) + 1
    immer = sorted(k for k, a in zaehl.items() if a == n)
    rest = sorted(k for k, a in zaehl.items() if a < n)
    idx = {k: i for i, k in enumerate(rest)}
    zeilen = []
    for d in liste:
        ids = sorted(idx[k] for k in d['karten'] if k in idx)
        zeilen.append([d['s'], d['sp'], '.'.join(map(str, ids))])
    return {'immer': immer, 'karten': rest, 'l': zeilen}


def bauen(ordner=DATA):
    meta = formatschluessel(ordner)
    kopf = {
        'quelle': 'tournament_decklists_per_player_<format>_<monat>.csv',
        'format': meta,
        'erzeugt_am': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
        'wr_formel': 'S / (S + N + U)',
        'regel_rahmen': {
            'max_anteil_pct': RAHMEN_MAX_ANTEIL,
            'min_spiele_mit': RAHMEN_MIN_SPIELE,
            'min_z': RAHMEN_MIN_Z,
        },
        'regel_paare': {'min_phi': PAAR_MIN_PHI, 'anteil_pct': list(PAAR_ANTEIL)},
    }
    if not meta:
        return leer(kopf, 'keine Einzellisten vorhanden')
    alle = listen_lesen(ordner, meta)
    gueltig = [d for d in alle if d['gesamt'] == 60 and d['archetyp']]
    kopf['listen_gelesen'] = len(alle)
    kopf['listen_verworfen'] = len(alle) - len(gueltig)
    je_deck = {}
    for d in gueltig:
        je_deck.setdefault(d['archetyp'], []).append(d)
    decks, kurz = {}, {}
    for arch in sorted(je_deck):
        liste = je_deck[arch]
        if len(liste) < MIN_LISTEN_DECK:
            continue
        decks[arch] = deck_auswerten(liste)
        kurz[arch] = listen_kurzform(liste)
    kopf['listen'] = sum(v['n'] for v in decks.values())
    kopf['decks'] = len(decks)
    return {'_meta': kopf, 'decks': decks}, {'_meta': kopf, 'decks': kurz}


def leer(kopf, grund):
    kopf = dict(kopf, grund=grund, listen=0, decks=0)
    return {'_meta': kopf, 'decks': {}}, {'_meta': kopf, 'decks': {}}


def schreiben(pfad, obj):
    os.makedirs(os.path.dirname(os.path.abspath(pfad)), exist_ok=True)
    with open(pfad, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--aus', default=os.path.join(DATA, 'karten_korrelation.json'))
    ap.add_argument('--listen', default=None)
    ap.add_argument('--quelle', default=DATA)
    a = ap.parse_args(argv)
    listen_pfad = a.listen or os.path.join(os.path.dirname(os.path.abspath(a.aus)),
                                           'karten_korrelation_listen.json')
    try:
        agg, kurz = bauen(a.quelle)
    except Exception as e:  # der Deploy darf daran nicht hängen
        print(f'::warning::Kartenkorrelation nicht gebaut: {e}')
        agg, kurz = leer({'format': None}, f'Fehler: {e}')
    schreiben(a.aus, agg)
    schreiben(listen_pfad, kurz)
    m = agg['_meta']
    print(f"Kartenkorrelation {m.get('format')}: {m.get('decks')} Decks, "
          f"{m.get('listen')} Listen, verworfen {m.get('listen_verworfen', 0)}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
