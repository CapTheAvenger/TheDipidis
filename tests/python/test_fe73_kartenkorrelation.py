"""FE-73 bis FE-75 (Hausi 06.12.2026): scripts/build_karten_korrelation.py
wird an einem künstlichen Bestand AUSGEFÜHRT — jede Zahl unten ist von Hand
nachgezählt, nicht aus dem Skript abgeschrieben.

Bestand: zwölf 60-Karten-Listen „Testdeck“ (je 50 Spiele), eine Liste mit 59
Karten (fällt heraus) und drei Listen „Kleindeck“ (unter der Mindestzahl).
"""
import csv
import json
import os
import sys

import pytest

WURZEL = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(WURZEL, 'scripts'))
import build_karten_korrelation as bkk  # noqa: E402

KOPF = ['tournament_id', 'limitless_tournament_id', 'tournament_name', 'tournament_date', 'meta', 'place',
        'player_name', 'deck_archetype', 'deck_slug', 'wins', 'losses', 'ties', 'card_name', 'card_identifier',
        'set_code', 'set_number', 'count', 'type', 'is_ace_spec', 'quelle', 'spielerzahl', 'druck_quelle', 'scraped_at']


def _liste(nr, arch, karten, s, n, gesamt=60):
    """karten: {name: anzahl}; Füllkarte 'Basic Energy' bis `gesamt`."""
    k = dict(karten)
    k['Basic Energy'] = gesamt - sum(k.values())
    zeilen = []
    for name, anz in k.items():
        zeilen.append({'tournament_id': '', 'limitless_tournament_id': f't{nr}', 'tournament_name': 'T',
                       'tournament_date': '2026-12-01', 'meta': 'AAA-BBB', 'place': '1',
                       'player_name': f'Spieler {nr}', 'deck_archetype': arch, 'deck_slug': '',
                       'wins': str(s), 'losses': str(n), 'ties': '0', 'card_name': name,
                       'card_identifier': 'X 1', 'set_code': 'X', 'set_number': '1', 'count': str(anz),
                       'type': '', 'is_ace_spec': 'No', 'quelle': 'online', 'spielerzahl': '50',
                       'druck_quelle': '', 'scraped_at': ''})
    return zeilen


@pytest.fixture()
def bestand(tmp_path):
    zeilen = []
    for i in range(12):
        karten = {'Kern': 4, 'Budew': 1 if i < 3 else 2}
        # C und D schließen sich aus: C in Listen 0–5, D in 6–11
        karten['Cee' if i < 6 else 'Dee'] = 1
        # Eee in den Listen 0–5, und genau die gewinnen 40 von 50
        if i < 6:
            karten['Eee'] = 1
        s = 40 if i < 6 else 20
        zeilen += _liste(i, 'Testdeck', karten, s, 50 - s)
    zeilen += _liste(99, 'Testdeck', {'Kern': 4}, 25, 25, gesamt=59)
    for i in range(3):
        zeilen += _liste(200 + i, 'Kleindeck', {'Kern': 4}, 1, 1)
    with open(tmp_path / 'tournament_decklists_per_player_AAA-BBB_2026-12.csv', 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=KOPF)
        w.writeheader()
        w.writerows(zeilen)
    (tmp_path / 'format_window.json').write_text(json.dumps({'oldest_legal_set': 'AAA', 'current_set': 'BBB'}))
    return tmp_path


def test_kopf_zaehlt_und_verwirft(bestand):
    agg, kurz = bkk.bauen(str(bestand))
    m = agg['_meta']
    assert m['format'] == 'AAA-BBB'
    assert m['listen_gelesen'] == 16
    assert m['listen_verworfen'] == 1          # die 59-Karten-Liste
    assert list(agg['decks']) == ['Testdeck']  # Kleindeck hat nur drei Listen
    assert m['listen'] == 12


def test_verteilung_je_kopienzahl_mit_siegen_und_spielen(bestand):
    d = bkk.bauen(str(bestand))[0]['decks']['Testdeck']
    assert (d['n'], d['s'], d['sp']) == (12, 6 * 40 + 6 * 20, 600)
    # Budew: 1× in den Listen 0–2 (alle 40 Siege), 2× in 3–11 (3×40 + 6×20)
    assert d['k']['Budew']['v'] == [[1, 3, 120, 150], [2, 9, 240, 450]]
    assert d['k']['Budew']['o'] == [0, 0]


def test_rahmen_nach_der_regel(bestand):
    d = bkk.bauen(str(bestand))[0]['decks']['Testdeck']['k']
    # Eee: Anteil 50 %, 300 Spiele mit, 240/300 gegen 120/300 → z weit über 2
    assert d['Eee']['m'] == [240, 300] and d['Eee']['o'] == [120, 300]
    assert d['Eee']['r'] == 1
    # Dee: dieselbe Lage gespiegelt
    assert d['Dee']['r'] == -1
    # Kern steht in jeder Liste (Anteil 100 % ≥ 90 %): nie ein Rahmen
    assert d['Kern']['r'] == 0


def test_rahmen_braucht_300_spiele(bestand, monkeypatch):
    monkeypatch.setattr(bkk, 'RAHMEN_MIN_SPIELE', 301)
    d = bkk.bauen(str(bestand))[0]['decks']['Testdeck']['k']
    assert d['Eee']['r'] == 0


def test_paare_finden_den_gegensatz(bestand):
    d = bkk.bauen(str(bestand))[0]['decks']['Testdeck']['k']
    paar = {p[0]: p for p in d['Cee'].get('p', [])}
    assert paar['Dee'][1] == -1.0 and paar['Dee'][2] == 0
    assert paar['Eee'][1] == 1.0 and paar['Eee'][2] == 6


def test_kurzform_traegt_jede_liste(bestand):
    k = bkk.bauen(str(bestand))[1]['decks']['Testdeck']
    assert 'Kern' in k['immer'] and 'Basic Energy' in k['immer']
    assert len(k['l']) == 12
    idx = {n: str(i) for i, n in enumerate(k['karten'])}
    mit_cee = [z for z in k['l'] if idx['Cee'] in z[2].split('.')]
    assert len(mit_cee) == 6 and all(z[:2] == [40, 50] for z in mit_cee)


def test_ohne_quelle_leere_gueltige_dateien(tmp_path):
    aus = tmp_path / 'out' / 'kk.json'
    assert bkk.main(['--quelle', str(tmp_path), '--aus', str(aus)]) == 0
    j = json.loads(aus.read_text())
    assert j['decks'] == {} and j['_meta']['listen'] == 0
    assert json.loads((tmp_path / 'out' / 'karten_korrelation_listen.json').read_text())['decks'] == {}


def test_deploy_baut_die_dateien():
    yml = open(os.path.join(WURZEL, '.github', 'workflows', 'deploy-pages.yml'), encoding='utf-8').read()
    zeilen = [z for z in yml.splitlines() if not z.strip().startswith('#')]
    assert any('scripts/build_karten_korrelation.py' in z and '_site/data/karten_korrelation.json' in z
               and '_site/data/karten_korrelation_listen.json' in z for z in zeilen)


def test_tauschkarten_der_selteneren_kopienzahl(bestand, monkeypatch):
    """FE-76 (Hausi 06.12.2026, 02:43): wogegen tauschen die 1×-Listen die
    zweite Budew? Kunstbestand: Listen 0–2 spielen 1× Budew (eine Energie
    mehr, dazu Cee und Eee), die übliche Gruppe 2× sind die Listen 3–11
    (Cee in 3 von 9, Eee in 3 von 9)."""
    monkeypatch.setattr(bkk, 'TAUSCH_MIN_GRUPPE', 3)
    monkeypatch.setattr(bkk, 'TAUSCH_MIN_LISTEN', 3)
    t = bkk.bauen(str(bestand))[0]['decks']['Testdeck']['k']['Budew']['t']
    assert t['modus'] == 2
    # Cee/Eee: 1 je 1×-Liste gegen 3/9 = 0,33 → Δ 0,67; alle drei Listen
    # spielen sie öfter als üblich (round(0,33) = 0), je 40 von 50.
    # Die Energie zählt NICHT: 1×-Listen 53, übliche Gruppe (3·52 + 6·53)/9
    # = 52,67 → Δ 0,33, aber keine Liste spielt mehr als üblich (53).
    assert t['g']['1'] == [['Cee', 0.67, 3, 120, 150],
                           ['Eee', 0.67, 3, 120, 150]]


def test_tauschkarten_brauchen_eine_grosse_gruppe(bestand, monkeypatch):
    """Mit der echten Gruppenschwelle (10 Listen) hat die 1×-Gruppe aus drei
    Listen keine Tauschkarten — drei Listen sind kein Muster."""
    monkeypatch.setattr(bkk, 'TAUSCH_MIN_LISTEN', 3)
    assert 't' not in bkk.bauen(str(bestand))[0]['decks']['Testdeck']['k']['Budew']


def test_tauschkarte_zaehlt_nur_die_listen_die_sie_spielen(monkeypatch):
    """Vier 1×-Listen, nur EINE spielt dafür Ypsi (10 aus 10); die drei
    anderen 5 aus 10. Sechs 2×-Listen ohne Ypsi. Die WR der Tauschkarte ist
    die der einen Liste, nicht die der Gruppe."""
    monkeypatch.setattr(bkk, 'TAUSCH_MIN_GRUPPE', 3)
    monkeypatch.setattr(bkk, 'TAUSCH_MIN_LISTEN', 1)
    liste = [{'karten': {'X': 1, 'Ypsi': 1}, 's': 10, 'sp': 10}]
    liste += [{'karten': {'X': 1}, 's': 5, 'sp': 10} for _ in range(3)]
    liste += [{'karten': {'X': 2}, 's': 5, 'sp': 10} for _ in range(6)]
    t = bkk.deck_auswerten(liste)['k']['X']['t']
    assert t['modus'] == 2
    assert t['g']['1'] == [['Ypsi', 0.25, 1, 10, 10]]
