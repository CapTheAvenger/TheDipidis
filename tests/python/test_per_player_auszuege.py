"""SC-45 (04.11.2026): die Decklisten je Spieler liegen als Auszuege je Format
und Monat im Repo, der Monolith (99,5 MiB, mit Puebla/Danzig 106,5 MiB >
GitHubs 100-MiB-Grenze) nicht mehr.

Zusicherungen:
  1. Schluessel = Format + Monat des Turnierdatums; ohne Format `_unsorted`,
     ohne Datum `<META>_unbekannt`.
  2. aufteilen -> zusammensetzen ist verlustfrei (Zeilen als Menge gleich,
     Kopfzeile gleich), das Verzeichnis nennt jeden Auszug mit Zeilenzahl.
  3. Ein Schluessel, der im Monolithen nicht mehr vorkommt, verliert seinen
     Auszug (kein Geist, der beim naechsten Zusammensetzen zurueckkaeme).
  4. Schrumpf-Waechter: unter 0,5 der bisherigen Zeilen wird nichts
     geschrieben (rc 2), unter 0,75 gewarnt — Prague-Fall (halb gesaeter
     Arbeitsordner) ueberschreibt die Historie nicht.
  5. pfade(meta=...) liefert nur die Auszuege dieses Formats, in fester
     Reihenfolge, aus dem Verzeichnis.
  6. In data/ liegt kein Monolith, jeder Auszug steht im Verzeichnis, keiner
     ist ueber 100 MiB.
Verfaelschungsproben (gemessen 04.11.): Schluessel ohne Monat -> 1 und 2 rot;
Entfernen weg -> 3 rot; Waechter weg -> 4 rot.
"""
import csv
import importlib.util
import json
import os

import pytest

WURZEL = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SKRIPT = os.path.join(WURZEL, 'scripts', 'per_player_auszuege.py')
DATA = os.path.join(WURZEL, 'data')

KOPF = ['tournament_id', 'limitless_tournament_id', 'tournament_name', 'tournament_date',
        'meta', 'place', 'player_name', 'deck_archetype', 'deck_slug', 'wins', 'losses',
        'ties', 'card_name', 'card_identifier', 'set_code', 'set_number', 'count', 'type',
        'is_ace_spec', 'quelle', 'spielerzahl', 'druck_quelle', 'scraped_at']


def _modul():
    spec = importlib.util.spec_from_file_location('per_player_auszuege', SKRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _zeile(tid, datum, meta, name='Dreepy', quelle='papier'):
    z = {k: '' for k in KOPF}
    z.update(tournament_id=tid, tournament_date=datum, meta=meta, place='1',
             player_name='P ' + tid, deck_archetype='Dragapult', card_name=name,
             set_code='TWM', set_number='128', count='4', quelle=quelle)
    return z


def _schreibe_monolith(ordner, zeilen):
    os.makedirs(ordner, exist_ok=True)
    with open(os.path.join(ordner, 'tournament_decklists_per_player.csv'), 'w',
              newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=KOPF)
        w.writeheader()
        w.writerows(zeilen)


BEISPIEL = [
    _zeile('0078', '2026-10-25', 'TEF-30C'),
    _zeile('0078', '2026-10-25', 'TEF-30C', name='Drakloak'),
    _zeile('0079', '2026-11-01', 'TEF-30C'),
    _zeile('', '2026-10-09', 'TEF-30C', quelle='online'),
    _zeile('0071', '2026-08-28', 'TEF-PBL'),
    _zeile('0099', '', 'TEF-30C'),          # ohne Datum
    _zeile('0100', '2026-10-10', ''),        # ohne Format
]


def test_schluessel_ist_format_und_monat():
    m = _modul()
    assert m.schluessel(_zeile('0078', '2026-10-25', 'TEF-30C')) == 'TEF-30C_2026-10'
    assert m.schluessel(_zeile('0079', '2026-11-01', 'TEF-30C')) == 'TEF-30C_2026-11'
    assert m.schluessel(_zeile('0099', '', 'TEF-30C')) == 'TEF-30C_unbekannt'
    assert m.schluessel(_zeile('0100', '2026-10-10', '')) == '_unsorted'
    assert m.meta_aus_schluessel('TEF-30C_2026-10') == 'TEF-30C'
    assert m.monat_aus_schluessel('TEF-30C_2026-10') == '2026-10'
    assert m.meta_aus_schluessel('_unsorted') == ''
    assert m.dateiname('TEF-30C_2026-10') == 'tournament_decklists_per_player_TEF-30C_2026-10.txt'


def test_aufteilen_und_zusammensetzen_sind_verlustfrei(tmp_path):
    m = _modul()
    ordner = str(tmp_path / 'arbeit')
    _schreibe_monolith(ordner, BEISPIEL)
    assert m.aufteilen(ordner) == 0
    dateien = sorted(os.path.basename(p) for p in m.pfade(ordner))
    assert dateien == [
        'tournament_decklists_per_player_TEF-30C_2026-10.txt',
        'tournament_decklists_per_player_TEF-30C_2026-11.txt',
        'tournament_decklists_per_player_TEF-30C_unbekannt.txt',
        'tournament_decklists_per_player_TEF-PBL_2026-08.txt',
        'tournament_decklists_per_player__unsorted.txt',
    ]
    vz = json.load(open(os.path.join(ordner, m.VERZEICHNIS), encoding='utf-8'))
    assert vz['zeilen'] == len(BEISPIEL)
    assert vz['meta_keys'] == ['TEF-30C', 'TEF-PBL']
    assert {a['schluessel']: a['zeilen'] for a in vz['auszuege']} == {
        'TEF-30C_2026-10': 3, 'TEF-30C_2026-11': 1, 'TEF-30C_unbekannt': 1,
        'TEF-PBL_2026-08': 1, '_unsorted': 1}
    # Jeder Auszug traegt dieselbe Kopfzeile
    for p in m.pfade(ordner):
        assert m.spalten_von(p) == KOPF
    ziel = str(tmp_path / 'mono.csv')
    os.remove(os.path.join(ordner, m.MONOLITH))
    assert m.zusammensetzen(ordner, ziel) == len(BEISPIEL)
    with open(ziel, newline='', encoding='utf-8') as f:
        zurueck = list(csv.DictReader(f))
    assert sorted(map(sorted, (z.items() for z in zurueck))) == \
        sorted(map(sorted, (z.items() for z in BEISPIEL)))
    # zeilen() und text() liefern dasselbe wie der Monolith
    assert sorted(z['card_name'] + z['tournament_id'] for z in m.zeilen(ordner)) == \
        sorted(z['card_name'] + z['tournament_id'] for z in BEISPIEL)
    assert m.text(ordner).count('\n') == len(BEISPIEL) + 1
    assert m.anzahl_zeilen(ordner) == len(BEISPIEL)


def test_verschwundener_schluessel_verliert_seinen_auszug(tmp_path):
    m = _modul()
    ordner = str(tmp_path / 'arbeit')
    _schreibe_monolith(ordner, BEISPIEL)
    assert m.aufteilen(ordner) == 0
    assert os.path.exists(os.path.join(ordner, m.dateiname('TEF-PBL_2026-08')))
    ohne_pbl = [z for z in BEISPIEL if z['meta'] != 'TEF-PBL']
    _schreibe_monolith(ordner, ohne_pbl)
    assert m.aufteilen(ordner) == 0
    assert not os.path.exists(os.path.join(ordner, m.dateiname('TEF-PBL_2026-08')))
    vz = json.load(open(os.path.join(ordner, m.VERZEICHNIS), encoding='utf-8'))
    assert 'TEF-PBL' not in vz['meta_keys']
    assert m.anzahl_zeilen(ordner) == len(ohne_pbl)


def test_schrumpf_waechter_stoppt_unter_der_haelfte(tmp_path, capsys):
    m = _modul()
    ordner = str(tmp_path / 'arbeit')
    _schreibe_monolith(ordner, BEISPIEL * 10)              # 70 Zeilen
    assert m.aufteilen(ordner) == 0
    vorher = sorted(os.listdir(ordner))
    _schreibe_monolith(ordner, BEISPIEL[:3])                 # 3 Zeilen: Prague-Fall
    assert m.aufteilen(ordner) == 2
    assert 'Schrumpf-Waechter STOPP' in capsys.readouterr().out
    assert sorted(os.listdir(ordner)) == vorher
    assert m.anzahl_zeilen(ordner) == 70
    # unter 0,75 wird gewarnt, aber geschrieben
    _schreibe_monolith(ordner, BEISPIEL * 7)                 # 49 von 70 = 0,70
    assert m.aufteilen(ordner) == 0
    assert '::warning::per_player_auszuege' in capsys.readouterr().out
    assert m.anzahl_zeilen(ordner) == 49
    # mit --schrumpfen-erlauben geht auch der Stopp-Fall
    _schreibe_monolith(ordner, BEISPIEL[:3])
    assert m.aufteilen(ordner, schrumpfen_erlauben=True) == 0
    assert m.anzahl_zeilen(ordner) == 3


def test_pfade_je_format_aus_dem_verzeichnis(tmp_path):
    m = _modul()
    ordner = str(tmp_path / 'arbeit')
    _schreibe_monolith(ordner, BEISPIEL)
    assert m.aufteilen(ordner) == 0
    nur_30c = [os.path.basename(p) for p in m.pfade(ordner, meta='TEF-30C')]
    assert nur_30c == ['tournament_decklists_per_player_TEF-30C_2026-10.txt',
                       'tournament_decklists_per_player_TEF-30C_2026-11.txt',
                       'tournament_decklists_per_player_TEF-30C_unbekannt.txt']
    assert [z['tournament_id'] for z in m.zeilen(ordner, meta='TEF-PBL')] == ['0071']
    assert m.metas(ordner) == ['TEF-30C', 'TEF-PBL']
    # Eine Datei, die neben dem Verzeichnis liegt, aber nicht drinsteht, zaehlt nicht
    fremd = os.path.join(ordner, m.dateiname('TEF-30C_2026-12'))
    with open(fremd, 'w', encoding='utf-8') as f:
        f.write(m.KENNUNG + '\nS\t' + '\t'.join(KOPF) + '\n')
    assert fremd not in m.pfade(ordner)


def test_in_data_liegt_kein_monolith_und_jeder_auszug_steht_im_verzeichnis():
    m = _modul()
    assert not os.path.exists(os.path.join(DATA, m.MONOLITH)), \
        'data/tournament_decklists_per_player.csv darf nicht mehr im Repo liegen (SC-45)'
    vz = m.verzeichnis_lesen(DATA)
    assert vz and vz.get('auszuege'), 'Verzeichnis fehlt'
    im_vz = {a['datei'] for a in vz['auszuege']}
    auf_platte = {n for n in os.listdir(DATA) if m._ist_auszug(n)}
    assert auf_platte == im_vz, f'nur auf der Platte: {auf_platte - im_vz}; nur im Verzeichnis: {im_vz - auf_platte}'
    grenze = 100 * 1024 * 1024
    for name in auf_platte:
        groesse = os.path.getsize(os.path.join(DATA, name))
        assert groesse < grenze, f'{name} ist {groesse / 2**20:.1f} MiB — ueber GitHubs Grenze'
    assert m.anzahl_zeilen(DATA) == vz['zeilen']


# ---------------------------------------------------------------------------
# Die Ablaeufe: Auszuege saeen, zusammensetzen, nach den Scrapern aufteilen
# ---------------------------------------------------------------------------
ABLAEUFE = os.path.join(WURZEL, '.github', 'workflows')


def _schritte(name):
    import yaml
    with open(os.path.join(ABLAEUFE, name), encoding='utf-8') as f:
        y = yaml.safe_load(f)
    return [s for j in y['jobs'].values() for s in j.get('steps', [])]


def _ohne_kommentare(text):
    return '\n'.join(z for z in str(text).splitlines() if not z.lstrip().startswith('#'))


def _index(schritte, muster):
    for i, s in enumerate(schritte):
        if muster in _ohne_kommentare(s.get('run', '')):
            return i
    return -1


@pytest.mark.parametrize('ablauf,scraper', [
    ('weekly-full-update.yml', 'per_decklist_scraper.py --resume'),
    ('per-decklist-scrape.yml', 'per_decklist_scraper.py $ARGS'),
    ('online-decklists.yml', 'limitless_online_decklist_scraper.py $args'),
])
def test_der_ablauf_setzt_vor_dem_scraper_zusammen_und_teilt_danach_auf(ablauf, scraper):
    schritte = _schritte(ablauf)
    zusammen = _index(schritte, 'per_player_auszuege.py zusammensetzen backend/core/data')
    lauf = _index(schritte, scraper)
    teilen = _index(schritte, 'per_player_auszuege.py aufteilen backend/core/data --ziel data')
    assert 0 <= zusammen < lauf < teilen, (ablauf, zusammen, lauf, teilen)
    alles = _ohne_kommentare('\n'.join(str(s.get('run', '')) for s in schritte))
    assert 'cp "data/$f" "backend/core/data/$f"' in alles or 'cp "$f" "backend/core/data/$(basename "$f")"' in alles
    assert 'data/tournament_decklists_per_player_*.txt' in alles, 'die Auszuege werden nicht gesaet'
    # Der Monolith darf nie nach data/ kopiert werden
    for zeile in alles.splitlines():
        if 'tournament_decklists_per_player.csv' in zeile and 'data/tournament_decklists_per_player.csv' in zeile:
            assert 'backend/core/data' in zeile.split('data/tournament_decklists_per_player.csv')[0] or 'cp' not in zeile, zeile
    tor = _index(schritte, 'tor_vor_dem_push.sh')
    if tor >= 0:
        assert teilen < tor, 'aufgeteilt wird VOR dem Tor, sonst prueft es den alten Stand'


def test_prepare_card_data_synct_den_monolithen_nicht_mehr():
    quelle = open(os.path.join(WURZEL, 'backend', 'core', 'prepare_card_data.py'), encoding='utf-8').read()
    import re
    muster = [z for z in quelle.splitlines() if re.match(r'\s*"tournament_decklists_per_player\.csv",', z)]
    assert muster == [], 'der Monolith stuende wieder in SYNC_PATTERNS und landete in data/'


def test_gitignore_sperrt_den_monolithen():
    text = open(os.path.join(WURZEL, '.gitignore'), encoding='utf-8').read().splitlines()
    assert 'data/tournament_decklists_per_player.csv' in text


# ---------------------------------------------------------------------------
# SC-78 (24.12.2026): kompakt statt CSV
# ---------------------------------------------------------------------------
KNIFFLIG = [
    {**_zeile('0078', '2026-10-25', 'TEF-30C'), 'player_name': 'Müller, "Tab\tMax"'},
    {**_zeile('0078', '2026-10-25', 'TEF-30C', name='Pfad\\n kein Umbruch'), 'player_name': 'Müller, "Tab\tMax"'},
    {**_zeile('0078', '2026-10-25', 'TEF-30C', name='zwei\r\nZeilen'), 'count': ''},
    _zeile('0078', '2026-10-25', 'TEF-30C'),
    {**_zeile('0078', '2026-10-25', 'TEF-30C'), 'place': '2'},
    _zeile('0078', '2026-10-25', 'TEF-30C'),   # dasselbe Deck noch einmal, spaeter
]


def test_kompakt_gibt_jede_zeile_in_derselben_reihenfolge_zurueck(tmp_path):
    m = _modul()
    p = str(tmp_path / m.dateiname('TEF-30C_2026-10'))
    assert m.datei_schreiben(p, KOPF, KNIFFLIG) == len(KNIFFLIG)
    assert m.spalten_von(p) == KOPF
    assert list(m.zeilen_aus_datei(p)) == KNIFFLIG
    assert m.zeilen_in_datei(p) == len(KNIFFLIG)
    assert m.deckwerte(p, 'place') == {'1', '2'}


def test_kompakt_verschluckt_keine_zu_lange_zeile(tmp_path):
    m = _modul()
    with pytest.raises(ValueError):
        m.kompakt_schreiben(str(tmp_path / 'x.txt'), KOPF, [['a'] * (len(KOPF) + 1)])


def test_eine_unbekannte_spalte_geht_nicht_verloren(tmp_path):
    m = _modul()
    kopf = KOPF + ['neu']
    zeilen = [{**z, 'neu': str(i)} for i, z in enumerate(BEISPIEL)]
    p = str(tmp_path / 'x.txt')
    m.datei_schreiben(p, kopf, zeilen)
    assert list(m.zeilen_aus_datei(p)) == zeilen


def test_node_liest_dasselbe_wie_python(tmp_path):
    import subprocess
    m = _modul()
    m.datei_schreiben(str(tmp_path / m.dateiname('TEF-30C_2026-10')), KOPF, KNIFFLIG)
    aus = subprocess.run(
        ['node', '-e', "const p=require('./scripts/per-player-auszuege.js');"
         "const d=process.argv[1];const f=p.pfade(d);"
         "console.log(JSON.stringify({z:[...p.zeilen(d," + json.dumps(KOPF) + ")],n:p.anzahlZeilen(d),csv:p.csvText(f[0])}))",
         str(tmp_path)], cwd=WURZEL, capture_output=True, text=True, check=True)
    r = json.loads(aus.stdout)
    assert r['z'] == KNIFFLIG and r['n'] == len(KNIFFLIG)
    import io
    assert list(csv.DictReader(io.StringIO(r['csv'], newline=''))) == KNIFFLIG


def test_umstellen_ersetzt_die_csv_und_zieht_das_verzeichnis_nach(tmp_path):
    m = _modul()
    ordner = str(tmp_path)
    alt = os.path.join(ordner, 'tournament_decklists_per_player_TEF-30C_2026-10.csv')
    m.datei_schreiben(alt, KOPF, KNIFFLIG)
    with open(os.path.join(ordner, m.VERZEICHNIS), 'w', encoding='utf-8') as f:
        json.dump({'auszuege': [{'schluessel': 'TEF-30C_2026-10', 'meta': 'TEF-30C',
                                 'datei': os.path.basename(alt), 'zeilen': 6, 'bytes': 1}]}, f)
    assert m.umstellen(ordner) == 0
    assert not os.path.exists(alt)
    a = m.verzeichnis_lesen(ordner)['auszuege'][0]
    neu = os.path.join(ordner, a['datei'])
    assert a['datei'].endswith('.txt') and a['bytes'] == os.path.getsize(neu)
    assert list(m.zeilen(ordner)) == KNIFFLIG
    m.entpacken(ordner, str(tmp_path / 'csv'))
    with open(tmp_path / 'csv' / os.path.basename(alt), newline='', encoding='utf-8') as f:
        assert list(csv.DictReader(f)) == KNIFFLIG


def test_aufteilen_raeumt_die_alte_csv_weg(tmp_path):
    m = _modul()
    ordner = str(tmp_path)
    m.datei_schreiben(os.path.join(ordner, 'tournament_decklists_per_player_TEF-PBL_2026-08.csv'), KOPF, BEISPIEL[4:5])
    _schreibe_monolith(ordner, BEISPIEL)
    assert m.aufteilen(ordner) == 0
    assert not [n for n in os.listdir(ordner) if n.startswith(m.PRAEFIX + '_') and n.endswith('.csv')]


def test_im_repo_liest_niemand_einen_auszug_als_csv():
    """Wer `tournament_decklists_per_player_*.csv` sucht, findet seit SC-78 still nichts."""
    import re
    muster = re.compile(r"tournament_decklists_per_player_[^\s'\"`]*\.csv")
    treffer = []
    for ordner in ('scripts', 'backend', 'js', '.github/workflows'):
        for wurzel, _, namen in os.walk(os.path.join(WURZEL, ordner)):
            for n in namen:
                if n.endswith(('.py', '.js', '.yml')):
                    p = os.path.join(wurzel, n)
                    for nr, z in enumerate(open(p, encoding='utf-8', errors='replace'), 1):
                        if muster.search(z) and not z.lstrip().startswith(('#', '//', '*', '/*')):
                            treffer.append(f'{os.path.relpath(p, WURZEL)}:{nr}')
    assert treffer == [], treffer


def _kompakt(tmp_path, m):
    p = str(tmp_path / m.dateiname('TEF-30C_2026-10'))
    m.datei_schreiben(p, KOPF, KNIFFLIG)
    return p, open(p, encoding='utf-8', newline='').read()


def test_jeder_schnitt_und_jede_fremde_datei_faellt_auf(tmp_path):
    m = _modul()
    p, ganz = _kompakt(tmp_path, m)
    z = ganz.split('\n')
    faelle = ['\n'.join(z[:i]) + '\n' for i in range(1, len(z) - 1)]
    faelle += ['', '<html></html>\n', ganz.replace(m.KENNUNG, m.KENNUNG[:-1] + '2'), ganz + 'x\ty\n',
               '\n'.join(x for x in z if not x.startswith('K\t')),
               '\n'.join(x for x in z if not x.startswith('D\t'))]
    for i, text in enumerate(faelle):
        with open(p, 'w', encoding='utf-8', newline='') as f:
            f.write(text)
        with pytest.raises(ValueError):
            list(m.zeilen_aus_datei(p))
            pytest.fail(f'Fall {i} liest sich durch')
    for text in faelle[:-3]:
        with pytest.raises(ValueError):
            m.anzahl_in_text(text)


def test_schreiben_verlangt_eine_anzahl_ohne_leerraum(tmp_path):
    m = _modul()
    with pytest.raises(ValueError):
        m.kompakt_schreiben(str(tmp_path / 'x.txt'), ['card_name'], [['Dreepy']])
    with pytest.raises(ValueError):
        m.kompakt_schreiben(str(tmp_path / 'x.txt'), ['card_name', 'count'], [['Dreepy', '4 0:1']])


def test_umstellen_behaelt_die_csv_wenn_der_rueckweg_abweicht(tmp_path, monkeypatch):
    m = _modul()
    alt = str(tmp_path / 'tournament_decklists_per_player_TEF-30C_2026-10.csv')
    m.datei_schreiben(alt, KOPF, KNIFFLIG)
    echt = m.kompakt_schreiben
    monkeypatch.setattr(m, 'kompakt_schreiben', lambda p, k, z: echt(p, k, list(z)[:-1]))
    with pytest.raises(SystemExit):
        m.umstellen(str(tmp_path))
    assert os.path.exists(alt) and not os.path.exists(alt[:-4] + '.txt')


def test_das_sanity_tor_setzt_halbe_und_kaputte_auszuege_zurueck(tmp_path):
    """Ausgefuehrt in einem Wegwerf-Repo: 10 Zeilen in HEAD, danach 5 bzw. Muell."""
    import subprocess
    import sys
    m = _modul()
    data = tmp_path / 'data'
    data.mkdir()
    p = str(data / m.dateiname('TEF-30C_2026-10'))
    voll = [dict(BEISPIEL[0], place=str(i)) for i in range(10)]
    m.datei_schreiben(p, KOPF, voll)
    git = lambda *a: subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a],
                                    cwd=tmp_path, check=True, capture_output=True)
    git('init', '-q')
    git('add', '-A')
    git('commit', '-qm', 'x')
    vorher = open(p, encoding='utf-8').read()

    def lauf():
        return subprocess.run([sys.executable, os.path.join(WURZEL, 'scripts', 'sanity_check_data.py'), str(data)],
                              cwd=tmp_path, capture_output=True, text=True).stdout
    aus = lauf()
    assert '10 rows  (HEAD 10)' in aus, aus
    m.datei_schreiben(p, KOPF, voll[:5])
    assert 'verliert 5 von 10 Zeilen' in lauf()
    assert open(p, encoding='utf-8').read() == vorher
    with open(p, 'w', encoding='utf-8') as f:
        f.write('<html>')
    assert 'ist nicht lesbar' in lauf()
    assert open(p, encoding='utf-8').read() == vorher


def test_der_datenstand_liest_das_datum_aus_dem_kompakten_auszug(tmp_path, monkeypatch):
    import sys
    sys.path.insert(0, os.path.join(WURZEL, 'scripts'))
    import build_data_stand as bds
    m = _modul()
    (tmp_path / 'data').mkdir()
    name = m.dateiname('TEF-30C_2026-10')
    p = str(tmp_path / 'data' / name)
    monkeypatch.setattr(bds, 'WURZEL', str(tmp_path))
    m.datei_schreiben(p, KOPF, [_zeile('1', '2026-10-09', 'TEF-30C'), _zeile('2', '2026-10-25', 'TEF-30C')])
    assert bds.inhalt_bis(name, 'tournament_date') == '2026-10-25'
    assert bds.unlesbare_inhaltsspalten({name: 'tournament_date'}) == []
    m.datei_schreiben(p, KOPF, [_zeile('1', 'irgendwann', 'TEF-30C')])
    assert bds.inhalt_bis(name, 'tournament_date') is None
    assert bds.unlesbare_inhaltsspalten({name: 'tournament_date'}) == [(name, 'tournament_date', 'irgendwann')]


def test_die_ace_spec_regel_und_ihre_reparatur_sehen_die_kompakten_listen(tmp_path):
    """Abnahme SC-78: `glob('*.csv')` fand sie still nicht mehr, 358 Belege fehlten."""
    import sys
    if WURZEL not in sys.path:
        sys.path.insert(0, WURZEL)
    from backend.core import ace_spec_regel as regel
    from scripts import repariere_ace_spec as rep
    m = _modul()
    p = str(tmp_path / m.dateiname('TEF-30C_2026-10'))
    m.datei_schreiben(p, KOPF, [dict(z, is_ace_spec='No', type='Basic') for z in KNIFFLIG])
    mehrfach, typen = regel.belege_aus_bestand(str(tmp_path))
    assert 'dreepy' in mehrfach and typen['dreepy'] == {'Basic'}
    assert rep.dateien_mit_spalte(str(tmp_path)) == [p]
    vorher = open(p, encoding='utf-8', newline='').read()
    _, _, namen, zeilen = rep.lies(p)
    assert namen == KOPF
    rep.schreibe(p, ''.join(zeilen))
    assert open(p, encoding='utf-8', newline='').read() == vorher
    rep.schreibe(p, ''.join(zeilen).replace(',No,', ',Yes,'))
    assert {z['is_ace_spec'] for z in m.zeilen_aus_datei(p)} == {'Yes'}
    im_repo = {os.path.basename(x) for x in rep.dateien_mit_spalte(DATA)}
    assert {os.path.basename(x) for x in m.pfade(DATA)} <= im_repo


def test_der_offline_vorrat_fuehrt_die_kompakten_listen():
    spec = importlib.util.spec_from_file_location(
        'gom', os.path.join(WURZEL, 'scripts', 'generate-offline-manifest.py'))
    g = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(g)
    m = _modul()
    vorrat = {f['path'] for f in g.build_data_manifest(DATA, 'x')['files']}
    assert {os.path.basename(p) for p in m.pfade(DATA)} <= vorrat


def test_die_nummernreparatur_schreibt_einen_kompakten_auszug_kompakt(tmp_path, monkeypatch):
    """Abnahme SC-78, Runde 2: sie schrieb CSV-Text in die .txt."""
    import sys
    if WURZEL not in sys.path:
        sys.path.insert(0, WURZEL)
    from scripts import repariere_set_nummern as rsn
    m = _modul()
    p = str(tmp_path / m.dateiname('TEF-30C_2026-10'))
    m.datei_schreiben(p, KOPF, [dict(z, set_number='128?x=1') for z in KNIFFLIG])
    monkeypatch.setattr(rsn, 'dateien_mit_spalte', lambda *a, **k: [p])
    monkeypatch.setattr(sys, 'argv', ['x', '--schreiben'])
    rsn.main()
    zeilen = list(m.zeilen_aus_datei(p))
    assert len(zeilen) == len(KNIFFLIG)
    assert {z['set_number'] for z in zeilen} == {'128'}
