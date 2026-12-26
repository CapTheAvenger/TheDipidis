#!/usr/bin/env python3
"""Paarungen je Spieler fuer Majors (SC-76, Hausi 21.12.2026).

Fuer jedes fertige Major eines Formats: wer hat in welcher Runde gegen wen
gespielt, womit, und wie ging es aus — fuer ALLE Spieler, auch Day 1.

Quelle: labs.limitlesstcg.com
  /<id>/standings            eingebettete Nutzlast: alle Teilnehmer mit
                             tp_id (Nummer IN diesem Turnier), player_id
                             (Nummer ueber alle Turniere), Platz, Deck, Bilanz
  /<id>/pairings?round=<n>   HTML-Tabelle: Tisch, zwei Spieler; `winner` bzw.
                             `tie` steht als Klasse an der Zelle

Das sind 1 + Rundenzahl Abrufe je Turnier (Las Vegas: 19). Der Weg ueber
/<id>/player/<n> braeuchte einen Abruf je Spieler (Las Vegas: 2.876) fuer
dieselben Angaben.

Ausgabe: data/major_paarungen_<FORMAT>.csv, je Spiel ZWEI Zeilen (eine aus
Sicht jedes Spielers). Verbindung zu den Listen ueber
(tournament_id, player_name, place) bzw. zu player_continuity.csv ueber
(tournament_id, player_id).

GEPRUEFT VOR DEM SCHREIBEN: die Siege, Niederlagen und Unentschieden aus den
Paarungen muessen je Spieler die Bilanz der Standings ergeben. Weicht mehr
als ABWEICHUNG_MAX der Spieler ab, wird das Turnier NICHT geschrieben und
gemeldet. Ein Turnier steht ganz in der Datei oder gar nicht.

Aufruf:
  python backend/scrapers/labs_paarungen_scraper.py                 # laufendes Format, nur Fehlendes
  python backend/scrapers/labs_paarungen_scraper.py --turnier 0083
  python backend/scrapers/labs_paarungen_scraper.py --meta TEF-30C
"""
import argparse
import csv
import glob
import json
import os
import re
import sys
import time
from typing import Dict, List, Optional, Tuple

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
for _p in (os.path.join(_SCRIPT_DIR, '..', 'core'), _SCRIPT_DIR):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from card_scraper_shared import (            # noqa: E402
    atomic_write_file, fetch_page_bs4, fix_mojibake, setup_console_encoding, setup_logging,
)

setup_console_encoding()
logger = setup_logging("labs_paarungen_scraper")

ROOT = os.path.abspath(os.path.join(_SCRIPT_DIR, '..', '..'))
# Direkt nach data/, nicht in den Saatordner backend/core/data (von dort
# kopiert der Wochenlauf nur eine von Hand gepflegte Liste zurueck).
DATA = os.path.join(ROOT, 'data')
BASE_URL = "https://labs.limitlesstcg.com"
PAUSE = 1.5
RUNDEN_MAX = 30
# Eine Abweichung je Spieler entsteht, wenn die Turnierleitung eine Bilanz
# nachtraeglich berichtigt; ein Fehler im Lesen trifft dagegen fast alle.
ABWEICHUNG_MAX = 0.02

FELDER = [
    'tournament_id', 'tournament_date', 'meta', 'runde', 'tisch',
    'player_id', 'player_name', 'place', 'deck_slug', 'deck_archetype', 'ergebnis',
    'gegner_player_id', 'gegner_name', 'gegner_place', 'gegner_deck_slug',
    'gegner_deck_archetype',
]


class NichtLesbar(Exception):
    """Die Quelle antwortet nicht oder anders als erwartet — das ist kein Urteil
    ueber das Turnier, der naechste Lauf versucht es wieder."""


def dateiname(meta: str) -> str:
    return 'major_paarungen_%s.csv' % meta


class BilanzPasstNicht(NichtLesbar):
    """Gelesen, aber die Gegenprobe gegen die Standings schlaegt fehl."""


def lies_teilnehmer(soup) -> Tuple[Dict[str, Dict], Dict]:
    """({tp_id: Eintrag}, Turnierkopf) aus der Nutzlast der Standings-Seite."""
    spieler, kopf = {}, {}
    for s in soup.find_all('script', attrs={'data-sveltekit-fetched': True}):
        try:
            koerper = json.loads(s.get_text() or '').get('body')
            if isinstance(koerper, str):
                koerper = json.loads(koerper)
            inhalt = koerper.get('message')
        except (ValueError, AttributeError):
            continue
        if isinstance(inhalt, dict) and 'completed' in inhalt and 'round' in inhalt:
            kopf = inhalt
        elif isinstance(inhalt, list) and inhalt and 'tp_id' in (inhalt[0] or {}):
            for e in inhalt:
                nr = str(e.get('tp_id') or '').lstrip('0')
                if nr:
                    spieler[nr] = e
    return spieler, kopf


def lies_runde(soup) -> List[Dict]:
    """Die Paarungen einer Rundenseite.

    Je Eintrag {'tisch', 'seiten': [(tp_id, ergebnis), …]}. Eine Zeile mit
    nur einem Spieler ist ein Freilos (Zelle `winner`) oder ein verspaetet
    gemeldeter Spieler (ohne Klasse, zaehlt als Niederlage). Stehen zwei
    Spieler ohne `winner` und `tie` da, haben beide verloren (doppelte
    Niederlage) oder das Spiel ist nicht eingetragen — das entscheidet erst
    der Abgleich mit der Bilanz, hier bleibt das Ergebnis leer."""
    aus = []
    for zeile in soup.select('table tr'):
        zellen = zeile.find_all('td')
        if len(zellen) != 3:
            continue
        seiten = []
        for z in zellen[1:]:
            a = z.find('a', href=re.compile(r'/player/\d+'))
            if not a:
                continue
            nr = re.search(r'/player/(\d+)', a['href']).group(1).lstrip('0')
            klassen = z.get('class') or []
            seiten.append((nr, 'winner' in klassen, 'tie' in klassen))
        if not seiten:
            continue
        unentschieden = any(t for _, _, t in seiten)
        sieger = any(w for _, w, _ in seiten)
        fertig = []
        for nr, w, _ in seiten:
            if unentschieden:
                e = 'T'
            elif w:
                e = 'W'
            elif sieger or len(seiten) == 1:
                e = 'L'
            else:
                e = ''
            fertig.append((nr, e))
        aus.append({'tisch': zellen[0].get_text(strip=True), 'seiten': fertig})
    return aus


def vergleiche_bilanz(runden: Dict[int, List[Dict]], teilnehmer: Dict[str, Dict]) -> Tuple[int, int]:
    """(Spieler mit abweichender Bilanz, geprueft). Wer in den Paarungen steht und in
    den Standings fehlt, zaehlt als Abweichung — sonst ginge eine halb gelieferte
    Teilnehmerliste als „weicht bei 0 ab“ durch."""
    zaehler: Dict[str, Dict[str, int]] = {}
    for paare in runden.values():
        for p in paare:
            for nr, e in p['seiten']:
                z = zaehler.setdefault(nr, {'W': 0, 'L': 0, 'T': 0, '': 0})
                # Ohne Sieger und ohne Unentschieden: beide haben verloren.
                z[e or 'L'] += 1
    ab = 0
    for nr, t in teilnehmer.items():
        z = zaehler.get(nr, {'W': 0, 'L': 0, 'T': 0})
        soll = tuple(int(t.get(k) or 0) for k in ('wins', 'losses', 'ties'))
        if (z['W'], z['L'], z['T']) != soll:
            ab += 1
    fremd = len(set(zaehler) - set(teilnehmer))
    return ab + fremd, len(teilnehmer) + fremd


def baue_zeilen(tid: str, datum: str, meta: str, runden: Dict[int, List[Dict]],
                teilnehmer: Dict[str, Dict], decknamen: Dict[str, str]) -> List[Dict]:
    def seite(nr):
        t = teilnehmer.get(nr) or {}
        pid = str(t.get('player_id') or '')
        slug = str(t.get('deck_id') or '')
        return (pid, fix_mojibake(str(t.get('name') or '').strip()),
                '' if t.get('placement') is None else t.get('placement'), slug,
                decknamen.get(slug) or str(t.get('deck_name') or '').strip())
    aus = []
    for runde in sorted(runden):
        for p in runden[runde]:
            for i, (nr, e) in enumerate(p['seiten']):
                if nr not in teilnehmer:
                    continue   # z. B. disqualifiziert: ohne Namen keine eigene Zeile
                gegner = seite(p['seiten'][1 - i][0]) if len(p['seiten']) == 2 else ('',) * 5
                ich = seite(nr)
                aus.append(dict(zip(FELDER, (
                    tid, datum, meta, runde, p['tisch'], *ich, e or 'L', *gegner))))
    return aus


def hole_turnier(tid: str, datum: str, meta: str, decknamen: Dict[str, str],
                 hole=fetch_page_bs4, pause: float = PAUSE, erwartet: int = 0) -> Optional[List[Dict]]:
    """Alle Zeilen eines Turniers; None, wenn es noch laeuft;
    NichtLesbar, wenn eine Seite fehlt oder die Bilanz nicht passt."""
    s = hole("%s/%s/standings" % (BASE_URL, tid))
    teilnehmer, kopf = lies_teilnehmer(s) if s else ({}, {})
    if not teilnehmer:
        raise NichtLesbar("%s — Teilnehmerliste nicht lesbar" % tid)
    if 'completed' not in kopf:
        raise NichtLesbar("%s — Turnierkopf nicht lesbar" % tid)
    if len(teilnehmer) < erwartet * (1 - ABWEICHUNG_MAX):
        raise NichtLesbar("%s — nur %d von %d Spielern in den Standings" % (tid, len(teilnehmer), erwartet))
    if not int(kopf['completed'] or 0):
        print("::notice::labs_paarungen: %s laeuft noch — kommt im naechsten Lauf" % tid)
        return None
    letzte = int(kopf.get('round') or 0)
    if not 1 <= letzte <= RUNDEN_MAX:
        raise NichtLesbar("%s — Rundenzahl %r unbrauchbar" % (tid, kopf.get('round')))
    runden: Dict[int, List[Dict]] = {}
    for n in range(1, letzte + 1):
        time.sleep(pause)
        s = hole("%s/%s/pairings?round=%d" % (BASE_URL, tid, n))
        paare = lies_runde(s) if s else []
        if not paare:
            raise NichtLesbar("%s Runde %d nicht lesbar" % (tid, n))
        runden[n] = paare
    ab, n = vergleiche_bilanz(runden, teilnehmer)
    logger.info("%s: %d Runden, %d Spiele, Bilanz weicht bei %d von %d Spielern ab",
                tid, letzte, sum(len(p) for p in runden.values()), ab, n)
    if ab > n * ABWEICHUNG_MAX:
        raise BilanzPasstNicht("%s — Bilanz passt bei %d von %d Spielern nicht" % (tid, ab, n))
    return baue_zeilen(tid, datum, meta, runden, teilnehmer, decknamen)


def turniere(meta: Optional[str], nur: Optional[str], data: str = DATA) -> List[Tuple[str, str, str]]:
    """[(tid, datum, meta)] der fertigen Majors — massgeblich ist player_continuity.csv
    (fuehrt nur Turniere mit Top-Cut) samt dem dort zugeordneten Format."""
    gesehen: Dict[str, Tuple[str, str]] = {}
    with open(os.path.join(data, 'player_continuity.csv'), encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            gesehen.setdefault(r['tournament_id'], (r['tournament_date'], r['meta']))
    if nur:
        return [(t, d, m) for t, (d, m) in gesehen.items() if t == nur and m]
    if not meta:
        meta = max(gesehen.values())[1] if gesehen else ''
    return sorted((t, d, m) for t, (d, m) in gesehen.items() if m and m == meta)


def lade_decknamen(data: str = DATA) -> Dict[str, str]:
    aus: Dict[str, str] = {}
    with open(os.path.join(data, 'player_continuity.csv'), encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            if r.get('deck_slug') and r.get('deck_archetype'):
                aus[r['deck_slug']] = r['deck_archetype']
    return aus


def lade_spielerzahl(data: str = DATA) -> Dict[str, int]:
    """Spieler je Turnier laut player_continuity.csv (fuehrt auch Day 1)."""
    aus: Dict[str, int] = {}
    with open(os.path.join(data, 'player_continuity.csv'), encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            aus[r['tournament_id']] = aus.get(r['tournament_id'], 0) + 1
    return aus


def lade_datei(pfad: str) -> List[Dict]:
    if not os.path.exists(pfad):
        return []
    with open(pfad, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def schreibe_datei(pfad: str, zeilen: List[Dict]) -> None:
    def tu(f):
        w = csv.DictWriter(f, fieldnames=FELDER, extrasaction='ignore', lineterminator='\n')
        w.writeheader()
        w.writerows(zeilen)
    atomic_write_file(pfad, tu)


def namen_angleichen(zeilen: List[Dict], decknamen: Dict[str, str]) -> int:
    """Geschriebene Turniere auf den heutigen Decknamen bringen (DA-95): sie werden
    nie neu geholt und truegen sonst den Namen vom Tag des Abrufs."""
    n = 0
    for z in zeilen:
        for slug, name in (('deck_slug', 'deck_archetype'), ('gegner_deck_slug', 'gegner_deck_archetype')):
            ziel = decknamen.get(z.get(slug) or '')
            if ziel and z.get(name) != ziel:
                z[name] = ziel
                n += 1
    return n


def alle_dateien_angleichen(ordner: str, decknamen) -> int:
    """Jede Paarungsdatei auf den heutigen Decknamen bringen, auch die alter
    Formate (DA-95): Labs benennt einen Slug fuer alle Turniere um."""
    summe = 0
    for pfad in sorted(glob.glob(os.path.join(ordner, 'major_paarungen_*.csv'))):
        bestand = lade_datei(pfad)
        umbenannt = namen_angleichen(bestand, decknamen)
        if umbenannt:
            schreibe_datei(pfad, bestand)
            logger.info("%s: %d Decknamen auf den heutigen Stand gebracht",
                        os.path.basename(pfad), umbenannt)
            summe += umbenannt
    return summe


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--turnier', default='', help='nur diese Labs-Nummer (z. B. 0083), auch wenn schon da')
    p.add_argument('--meta', default='', help='Format (Vorgabe: das des juengsten Majors)')
    p.add_argument('--pause', type=float, default=PAUSE)
    args = p.parse_args()

    decknamen = lade_decknamen()
    spielerzahl = lade_spielerzahl()
    gescheitert = 0
    wahl = turniere(args.meta or None, args.turnier or None)
    if not wahl:
        print("::error::labs_paarungen: kein fertiges Major zu %r in player_continuity.csv"
              % (args.turnier or args.meta or 'juengstes Format'))
        return 1
    alle_dateien_angleichen(DATA, decknamen)
    for tid, datum, meta in wahl:
        pfad = os.path.join(DATA, dateiname(meta))
        bestand = lade_datei(pfad)
        if not args.turnier and any(z['tournament_id'] == tid for z in bestand):
            continue
        try:
            neu = hole_turnier(tid, datum, meta, decknamen, pause=args.pause, erwartet=spielerzahl.get(tid, 0))
        except NichtLesbar as e:
            print("::warning::labs_paarungen: %s — Turnier nicht geschrieben" % e)
            gescheitert += 1
            continue
        if not neu:
            continue
        rest = [z for z in bestand if z['tournament_id'] != tid]
        zeilen = sorted(rest + neu, key=lambda z: (z['tournament_id'], int(z['runde'])))
        schreibe_datei(pfad, zeilen)
        logger.info("%s -> %s (%d Zeilen, gesamt %d)", tid, os.path.basename(pfad), len(neu), len(zeilen))
        time.sleep(args.pause)
    return 1 if gescheitert else 0


if __name__ == '__main__':
    sys.exit(main())
