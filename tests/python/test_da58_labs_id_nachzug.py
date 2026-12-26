"""DA-58 (13.10.2026, gemessen 05.12.2026): elf Turniere der Uebersicht
(577-586, LAIC 574) hatten eine leere Spalte labs_tournament_id, weil der
JH-Scraper im Wochenlauf VOR dem Labs-Scraper laeuft. Der Wochenlauf zieht
die Spalte jetzt nach dem Labs-Schritt nach — nur leere Zellen."""
import io
import os
import re

WURZEL = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ABLAUF = os.path.join(WURZEL, '.github', 'workflows', 'weekly-full-update.yml')


def _text():
    roh = io.open(ABLAUF, encoding='utf-8').read()
    # Kommentarzeilen raus — sonst traegt der eigene Kommentar die Probe.
    return '\n'.join(z for z in roh.split('\n') if not z.lstrip().startswith('#'))


def test_der_nachzug_laeuft_nach_dem_labs_scraper_und_vor_dem_tor():
    t = _text()
    labs = t.find('scrapers/labs_tournament_scraper.py --matchups')
    sync = t.find('name: Sync labs output to data/')
    nachzug = t.find('backfill_labs_tournament_id.py --apply')
    tor = t.find('name: Zusicherungen gegen die frischen Daten')
    assert 0 < labs < sync < nachzug < tor, (labs, sync, nachzug, tor)


def test_der_nachzug_blockiert_den_lauf_nicht():
    t = _text()
    i = t.find('backfill_labs_tournament_id.py --apply')
    schritt = t[t.rfind('- name:', 0, i):t.find('- name:', i)]
    assert re.search(r'set \+e', schritt), 'ohne set +e stirbt die Shell am Fehlercode (SC-35)'
    assert 'exit 0' in schritt
    # DA-98: hinter dem Rueckweg nach data/ zaehlt nur noch data/ — ohne den
    # Schalter gewinnt backend/core/data, und die Uebersicht bleibt stehen.
    assert re.search(r'backfill_labs_tournament_id\.py --apply --data-dir data\b', schritt)


def test_die_uebersicht_hat_keine_aufloesbare_luecke_mehr():
    """Gegen die ausgelieferte Datei: der Nachzug im Bericht-Modus findet
    nichts mehr. Untergrenze: die Datei hat Zeilen mit Kennung."""
    import csv
    pfad = os.path.join(WURZEL, 'data', 'tournament_cards_data_overview.csv')
    with io.open(pfad, encoding='utf-8-sig', newline='') as f:
        zeilen = list(csv.DictReader(f, delimiter=';'))
    mit = [z for z in zeilen if (z.get('labs_tournament_id') or '').strip()]
    assert len(mit) >= 60, len(mit)
    for tid in ('577', '581', '586'):
        z = [r for r in zeilen if (r.get('tournament_id') or '').strip() == tid]
        assert z and z[0]['labs_tournament_id'].strip(), f'{tid} ohne Kennung'
