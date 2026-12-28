"""Das Sanity-Tor darf keine leiseren Faelle haben als "zu wenige Zeilen".

BEFUND (21.08.2026): scripts/sanity_check_data.py hatte zwei `continue`.
Eine ueberwachte Datei, die GAR NICHT MEHR da war, und eine, die sich
nicht lesen liess, gingen mit einer SKIP-Zeile durch — waehrend eine
Datei mit einer Zeile zu wenig zurueckgesetzt und gemeldet wurde. Das
Loch war leiser als die Delle.

Zusaetzlich prueft dieser Test die Glob-Regeln (S19): die Chunkdateien
heissen nach ihrem Format und kommen mit jeder Rotation dazu, eine feste
Schwellenliste veraltet dort zwangslaeufig. Sie werden deshalb gegen
ihren eigenen letzten committeten Stand gemessen.
"""

import os
import subprocess
import sys

import pytest

HIER = os.path.dirname(os.path.abspath(__file__))
WURZEL = os.path.normpath(os.path.join(HIER, "..", ".."))
sys.path.insert(0, os.path.join(WURZEL, "scripts"))

import sanity_check_data as tor  # noqa: E402


def _git(*args, cwd):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)


@pytest.fixture()
def repo(tmp_path):
    """Ein Wegwerf-Repo mit zwei ueberwachten Dateien."""
    ordner = tmp_path / "repo"
    (ordner / "data").mkdir(parents=True)
    _git("init", "-q", ".", cwd=ordner)
    _git("config", "user.email", "t@example.invalid", cwd=ordner)
    _git("config", "user.name", "Test", cwd=ordner)

    def schreibe(name, zeilen):
        (ordner / "data" / name).write_text(
            "a;b\n" + "".join(f"{i};x\n" for i in range(zeilen)), encoding="utf-8")

    # Alle ueberwachten Dateien anlegen, sonst meldet das Tor zu Recht
    # ein Dutzend fehlende Dateien und der Test misst das Falsche.
    for name, schwelle in tor.THRESHOLDS.items():
        schreibe(name, max(schwelle + 10, 1))
    for name in tor.ANOMALY_WATCH:
        schreibe(name, 0)
    schreibe("limitless_online_decks.csv", 120)
    schreibe("limitless_online_decks_comparison.csv", 120)
    schreibe("tournament_cards_data_cards_TEF-CRI.csv", 1000)
    _git("add", "-A", cwd=ordner)
    _git("commit", "-qm", "stand", cwd=ordner)
    return ordner


def _lauf(ordner, streng=True):
    argv = ["sanity_check_data.py", str(ordner / "data")] + (["--strict"] if streng else [])
    alt = os.getcwd()
    os.chdir(ordner)
    try:
        return tor.main(argv)
    finally:
        os.chdir(alt)


def test_fehlende_datei_wird_zurueckgeholt(repo, capsys):
    ziel = repo / "data" / "limitless_online_decks.csv"
    ziel.unlink()
    rc = _lauf(repo)
    ausgabe = capsys.readouterr().out
    assert "::error::" in ausgabe and "limitless_online_decks.csv" in ausgabe
    assert "SKIP" not in ausgabe.split("Summary")[0].replace("SKIP  city", "")
    assert ziel.exists(), "die fehlende Datei wurde nicht aus HEAD zurueckgeholt"
    assert rc == 1, "--strict muss bei einem Revert ungleich 0 enden"


def test_unlesbare_datei_wird_zurueckgesetzt(repo, capsys):
    ziel = repo / "data" / "limitless_online_decks_comparison.csv"
    ziel.write_bytes(b"a;b\n\xe9\xff\xfe;x\n")
    rc = _lauf(repo)
    ausgabe = capsys.readouterr().out
    assert "nicht lesbar" in ausgabe
    assert tor.count_csv_rows(str(ziel)) == 120, "der gute Stand ist nicht zurueck"
    assert rc == 1


def test_heiler_stand_meldet_nichts(repo, capsys):
    rc = _lauf(repo)
    ausgabe = capsys.readouterr().out
    assert "::error::" not in ausgabe
    assert rc == 0


def test_chunk_verliert_zeilen_und_wird_zurueckgesetzt(repo, capsys):
    ziel = repo / "data" / "tournament_cards_data_cards_TEF-CRI.csv"
    zeilen = ziel.read_text(encoding="utf-8").split("\n")
    ziel.write_text("\n".join(zeilen[:700]), encoding="utf-8")
    rc = _lauf(repo)
    ausgabe = capsys.readouterr().out
    assert "verliert" in ausgabe
    assert tor.count_csv_rows(str(ziel)) == 1000, "der Chunk wurde nicht zurueckgeholt"
    assert rc == 1


def test_chunk_darf_wachsen(repo, capsys):
    ziel = repo / "data" / "tournament_cards_data_cards_TEF-CRI.csv"
    with ziel.open("a", encoding="utf-8") as f:
        for i in range(1000, 1500):
            f.write(f"{i};x\n")
    rc = _lauf(repo)
    assert rc == 0
    assert tor.count_csv_rows(str(ziel)) == 1500, "Wachstum darf nicht zurueckgesetzt werden"


def test_kleiner_verlust_bleibt_erlaubt(repo):
    """5 % weniger ist normale Bewegung, keine Meldung wert."""
    ziel = repo / "data" / "tournament_cards_data_cards_TEF-CRI.csv"
    zeilen = ziel.read_text(encoding="utf-8").rstrip("\n").split("\n")
    ziel.write_text("\n".join(zeilen[:951]) + "\n", encoding="utf-8")
    rc = _lauf(repo)
    assert rc == 0
    assert tor.count_csv_rows(str(ziel)) == 950


def test_alle_ueberwachten_dateien_existieren_im_repo():
    """Sonst meldet das schaerfere Tor ab sofort taeglich Fehlalarm."""
    fehlend = [
        name for name in list(tor.THRESHOLDS) + list(tor.ANOMALY_WATCH)
        if not os.path.isfile(os.path.join(WURZEL, "data", name))
    ]
    assert not fehlend, f"ueberwacht, aber nicht im Repo: {fehlend}"


# ── Das vergangene japanische Fenster ──────────────────────────────────
#
# Die drei Past-Archetypdateien standen mit Schwelle 0 in der Liste, mit
# einem ausdruecklichen Versprechen im Kommentar: "sie steigt auf einen
# echten Wert, sobald der Lauf die Zeilen zurueckbringt (S9)". Der
# Wochenlauf vom 22.08.2026 hat sie zurueckgebracht (26 / 11 / 11 aus
# Turnier 568). Ein Versprechen im Kommentar wird ohne Test wieder
# vergessen — deshalb steht es hier.
#
# Die Schwelle 0 hat eine zweite, nicht offensichtliche Wirkung:
# data_guardian._leer_erlaubt() liest genau diese Liste und stuft eine
# leere Datei mit Schwelle 0 von CRITICAL auf WARN herab. Solange die
# drei Past-Dateien dort standen, waere ihr erneutes Leerlaufen still
# durchgegangen.

PAST_ARCHETYPEN = (
    "city_league_archetypes_past.csv",
    "city_league_archetypes_past_comparison.csv",
    "city_league_archetypes_past_deck_stats.csv",
)

# Diese vier duerfen leer sein: das laufende japanische Fenster steht in
# der Saisonpause. Das ist der richtige Zustand, nicht ein Defekt.
LAUFENDES_JP_FENSTER = (
    "city_league_analysis.csv",
    "city_league_archetypes.csv",
    "city_league_archetypes_comparison.csv",
    "city_league_archetypes_deck_stats.csv",
)


@pytest.mark.parametrize("name", PAST_ARCHETYPEN)
def test_past_dateien_haben_eine_echte_schwelle(name):
    schwelle = tor.THRESHOLDS[name]
    assert schwelle > 0, (
        f"{name} steht wieder auf Schwelle 0. Damit faellt sie zurueck auf "
        f"'darf leer sein' — und ein erneuter Leerlauf des Past-Scrapers "
        f"waere weder ein Revert noch ein CRITICAL.")


@pytest.mark.parametrize("name", PAST_ARCHETYPEN)
def test_past_dateien_erfuellen_ihre_schwelle(name):
    """Die Schwelle muss zum echten Datenstand passen, sonst setzt der
    naechste Lauf eine korrekte Datei zurueck."""
    pfad = os.path.join(WURZEL, "data", name)
    zeilen = tor.count_csv_rows(pfad)
    schwelle = tor.THRESHOLDS[name]
    assert zeilen >= schwelle, (
        f"{name} hat {zeilen} Zeilen, die Schwelle steht auf {schwelle} — "
        f"das Tor wuerde den aktuellen Stand zurueckwerfen.")


@pytest.mark.parametrize("name", LAUFENDES_JP_FENSTER)
def test_laufendes_jp_fenster_darf_leer_bleiben(name):
    """Gegenprobe: die Saisonpause bleibt erlaubt. Ohne diese Haelfte
    waere der Test oben eine Einladung, einfach alles hochzusetzen."""
    assert tor.THRESHOLDS[name] == 0, (
        f"{name} gehoert zum laufenden Fenster in der Saisonpause und "
        f"darf leer sein — eine Schwelle > 0 erzeugt hier taeglich "
        f"Fehlalarm.")


def test_waechter_liest_dieselbe_liste():
    """data_guardian._leer_erlaubt() darf nicht auseinanderlaufen: genau
    das laufende Fenster (plus per-decklist) darf leer sein, die drei
    Past-Dateien nicht mehr."""
    sys.path.insert(0, os.path.join(WURZEL, "scripts"))
    import data_guardian  # noqa: E402

    erlaubt = data_guardian._leer_erlaubt()
    assert erlaubt, "Import der Schwellenliste ist ausgefallen"
    for name in LAUFENDES_JP_FENSTER:
        assert name in erlaubt, f"{name} muesste leer sein duerfen"
    for name in PAST_ARCHETYPEN:
        assert name not in erlaubt, (
            f"{name} wird vom Waechter noch als 'darf leer sein' gefuehrt")


# ── SC-10 (30.09.2026): wachsende Dateien und JSON ──────────────────────
#
# Ausgefuehrt im Wegwerf-Repo der Fixture (TESTDATEN).

def test_wachsende_datei_verliert_zeilen_und_wird_zurueckgesetzt(repo, capsys):
    ziel = repo / "data" / "player_continuity.csv"
    ziel.write_text("a;b\n" + "".join(f"{i};x\n" for i in range(5000)), encoding="utf-8")
    _git("add", "-A", cwd=repo)
    _git("commit", "-qm", "gewachsen", cwd=repo)
    vorher = tor.count_csv_rows(str(ziel))
    assert vorher == 5000
    zeilen = ziel.read_text(encoding="utf-8").split("\n")
    # Weiter UEBER der festen Schwelle (2.000), aber ein Drittel weniger:
    # genau der Fall, den die feste Zahl nicht faengt.
    behalten = max(tor.THRESHOLDS["player_continuity.csv"] + 1, int(vorher * 0.6))
    ziel.write_text("\n".join(zeilen[:behalten + 1]) + "\n", encoding="utf-8")
    assert tor.count_csv_rows(str(ziel)) >= tor.THRESHOLDS["player_continuity.csv"]
    rc = _lauf(repo)
    ausgabe = capsys.readouterr().out
    assert "waechst sonst nur" in ausgabe
    assert tor.count_csv_rows(str(ziel)) == vorher, "der gute Stand ist nicht zurueck"
    assert rc == 1


def test_eine_rotationsdatei_darf_schrumpfen(repo):
    """current_meta_card_data.csv wird bei einem Setwechsel geleert —
    solange sie ueber ihrer festen Schwelle bleibt, kein Revert."""
    ziel = repo / "data" / "current_meta_card_data.csv"
    schwelle = tor.THRESHOLDS["current_meta_card_data.csv"]
    ziel.write_text("a;b\n" + "".join(f"{i};x\n" for i in range(schwelle)), encoding="utf-8")
    rc = _lauf(repo)
    assert rc == 0
    assert tor.count_csv_rows(str(ziel)) == schwelle


def test_kaputte_json_wird_zurueckgesetzt(repo, capsys):
    ziel = repo / "data" / "irgendwas.json"
    ziel.write_text('{"a": 1}', encoding="utf-8")
    _git("add", "-A", cwd=repo)
    _git("commit", "-qm", "json", cwd=repo)
    ziel.write_text('{"a": 1', encoding="utf-8")        # abgeschnitten
    rc = _lauf(repo)
    ausgabe = capsys.readouterr().out
    assert "kein gueltiges JSON" in ausgabe
    assert ziel.read_text(encoding="utf-8") == '{"a": 1}'
    assert rc == 1


def test_gueltige_geaenderte_json_bleibt(repo):
    ziel = repo / "data" / "irgendwas.json"
    ziel.write_text('{"a": 1}', encoding="utf-8")
    _git("add", "-A", cwd=repo)
    _git("commit", "-qm", "json", cwd=repo)
    ziel.write_text('{"a": 2}', encoding="utf-8")
    assert _lauf(repo) == 0
    assert ziel.read_text(encoding="utf-8") == '{"a": 2}'


# ── SC-81 (28.12.2026): „REVERTED“ nur, wenn danach etwas Lesbares daliegt ──
def _kaputt_in_head(repo, name, inhalt):
    (repo / "data" / name).write_bytes(inhalt)
    _git("add", "-A", cwd=repo)
    _git("commit", "-qm", "kaputt ausgeliefert", cwd=repo)
    (repo / "data" / name).write_bytes(inhalt + b"x")


@pytest.mark.parametrize("name,inhalt", [
    ("limitless_online_decks_comparison.csv", b"a;b\n\xe9\xff\xfe;x\n"),
    ("tournament_cards_data_cards_TEF-CRI.csv", b"a;b\n\xe9\xff\xfe;x\n"),
    ("irgendwas.json", b"{halb"),
])
def test_kaputter_stand_in_head_heisst_nicht_reverted(repo, capsys, name, inhalt):
    _kaputt_in_head(repo, name, inhalt)
    rc = _lauf(repo, streng=False)
    ausgabe = capsys.readouterr().out
    assert "HEAD-AUCH-KAPUTT" in ausgabe
    assert "::error::Data sanity: " + name + " ist auch in HEAD" in ausgabe
    assert not [z for z in ausgabe.split("\n") if name in z and "REVERTED" in z]
    assert rc == 0, "ein Abbruch verwuerfe die guten Daten desselben Laufs"


def test_heiler_stand_in_head_heisst_weiter_reverted(repo, capsys):
    (repo / "data" / "limitless_online_decks_comparison.csv").write_bytes(b"a;b\n\xe9\xff\xfe;x\n")
    _lauf(repo, streng=False)
    ausgabe = capsys.readouterr().out
    assert "REVERTED" in ausgabe and "HEAD-AUCH-KAPUTT" not in ausgabe
