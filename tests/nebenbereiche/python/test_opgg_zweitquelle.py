"""op.gg als zweite Quelle fuer den Champions-Attackenpool.

BEFUND (09.09.2026): das Nachschlagewerk stuetzte sich auf genau eine
Quelle. Zwei Folgen:

  * Der Nachtrag aus den Nutzungsdaten hatte nur EINEN Beleg. Meldete
    scripts/scrape_champions_usage.py nach einem Layout-Wechsel einen
    falschen Attackennamen, waere er ungeprueft ins Nachschlagewerk
    gewandert.
  * 45 Attacken hatten keinen deutschen Beschreibungstext, weil PokéAPI
    fuer sie keinen fuehrt.

op.gg fuehrt eine eigene Champions-Attackenliste auf Deutsch. Im Browser
gegen die ausgelieferte Datei gemessen:

    op.gg fuehrt                        581 Attacken
    unsere Datei                        500
    davon bei op.gg nicht gefunden        0
    Staerke-Abweichungen                  0
    unsere ohne de_effect                45
    davon von op.gg abgedeckt            45

Diese Datei prueft den Parser gegen ein Fixture mit der echten
Seitenstruktur und den Bauer gegen seinen Quelltext. Die Abnahme gegen
die LEBENDE Seite leistet der CI-Lauf — aus dem Bausandkasten ist op.gg
nicht erreichbar (Proxy 403).
"""

import importlib.util
import json
import os

HIER = os.path.dirname(os.path.abspath(__file__))
WURZEL = os.path.normpath(os.path.join(HIER, "..", "..", ".."))
DATEN = os.path.join(WURZEL, "data")
SKRIPT = os.path.join(WURZEL, "scripts", "scrape_opgg_champions_moves.py")
FIXTURE = os.path.join(WURZEL, "tests", "python", "fixtures", "opgg_moves_ausschnitt.html")
BAUER = os.path.join(WURZEL, "scripts", "build_champions_resources.py")


def _lade_skript():
    spec = importlib.util.spec_from_file_location("opgg", SKRIPT)
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


def test_der_parser_liest_die_karten():
    modul = _lade_skript()
    html = open(FIXTURE, encoding="utf-8").read()
    aus = modul.parse(html)
    assert set(aus) == {"make-it-rain", "no-retreat", "thunderbolt"}, sorted(aus)

    mir = aus["make-it-rain"]
    assert mir["de"] == "Goldrausch"
    assert mir["power"] == 120
    assert mir["accuracy"] == 95
    assert mir["pp"] == 8
    assert "Münzen" in mir["text"]
    assert mir["ziel"] == "alle gegner"

    # Statusattacke: keine Staerke, keine Genauigkeit — aber AP.
    #
    # Seit dem 10.09.2026 schreibt der Parser ein fehlendes Feld GAR
    # NICHT, statt es auf null zu setzen. Grund: im ersten CI-Lauf
    # waren power/accuracy/pp in 581 von 581 Eintraegen null, weil
    # op.gg sie erst im Browser nachrendert. Ein Feld, das in jeder
    # Zeile leer ist, sieht aus wie ein Datenverlust; ein fehlendes
    # Feld ist ehrlich.
    nr = aus["no-retreat"]
    assert "power" not in nr and "accuracy" not in nr, (
        "leere Felder werden wieder als null geschrieben")
    assert nr["pp"] == 8


TABELLE = os.path.join(WURZEL, "tests", "python", "fixtures", "opgg_moves_tabelle.html")


def test_der_parser_liest_die_tabelle():
    """WZ-55 (04.12.2026): op.gg rendert seit Herbst 2026 eine Tabelle; der
    Kartenleser fand darin 0 Attacken, die Datei stand seit 18.09.2026 still
    und neue Champions-Attacken fehlten der Zweitquelle."""
    modul = _lade_skript()
    aus = modul.parse(open(TABELLE, encoding="utf-8").read())
    assert set(aus) == {"magma-storm", "doodle", "fake-out"}, sorted(aus)
    lava = aus["magma-storm"]
    assert lava["de"] == "Lavasturm" and "Feuerwirbel" in lava["text"]
    assert (lava["power"], lava["accuracy"], lava["pp"], lava["prio"]) == (100, 75, 8, 0)
    assert lava["typ"] == "Feuer" and lava["kategorie"] == "Spezial"
    assert lava["ziel"] == "Ausgewähltes Pokémon"
    # Statusattacke: '-' bei der Staerke wird nicht geschrieben, nicht null.
    assert "power" not in aus["doodle"] and aus["doodle"]["pp"] == 12
    assert aus["fake-out"]["prio"] == 3


def test_die_tabelle_wird_ueber_die_kopfzeile_gelesen():
    """Getauschte Spalten duerfen keine falschen Werte liefern."""
    modul = _lade_skript()
    html = open(TABELLE, encoding="utf-8").read()
    html = html.replace("<th>Stärke</th><th>Gen</th>", "<th>Gen</th><th>Stärke</th>")
    aus = modul.parse(html)
    assert aus["magma-storm"]["power"] == 75 and aus["magma-storm"]["accuracy"] == 100


def test_der_parser_ignoriert_links_ohne_karte():
    """Das Fixture enthaelt einen Navigationslink auf dieselbe Strecke.

    Ohne die h3-Bedingung im Parser wuerde er als Attacke ohne Namen
    mitgezaehlt — und die Mindestzahl unten waere damit wertlos.
    """
    modul = _lade_skript()
    html = open(FIXTURE, encoding="utf-8").read()
    # Zwei Sorten Beifang stehen im Fixture: ein Link ohne Slug
    # ("Zurück zu Attacken") und einer MIT Slug, aber ohne <h3> — so
    # sehen die Querverweise auf verwandte Attacken aus. Nur der zweite
    # prueft die h3-Bedingung wirklich; der erste faellt schon durch den
    # Selektor. Gemerkt beim Mutationstest am 09.09.2026, als das
    # Entfernen der Bedingung gruen blieb.
    assert "Zurück zu Attacken" in html, "Fixture ohne Navigationslink"
    assert "moves/spirit-break" in html, "Fixture ohne Querverweis-Link"
    aus = modul.parse(html)
    assert "spirit-break" not in aus, (
        "ein Link ohne <h3> wurde als Attacke gelesen")
    assert len(aus) == 3


def test_fehlende_kampfwerte_werden_benannt():
    """Wenn KEIN Eintrag Zahlen traegt, muss die Datei das sagen.

    Sonst liest sich eine Datei mit 581 vollstaendig aussehenden
    Eintraegen so, als haette sie alles — und niemand merkt, dass drei
    Felder fehlen.
    """
    quelle = open(SKRIPT, encoding="utf-8").read()
    assert "warnung_kampfwerte" in quelle, (
        "die Datei benennt fehlende Kampfwerte nicht")
    assert "mit_kampfwerten" in quelle, (
        "die Zahl der Eintraege mit Kampfwerten wird nicht gefuehrt")

    pfad = os.path.join(DATEN, "opgg_champions_moves.json")
    if not os.path.exists(pfad):
        return
    d = json.load(open(pfad, encoding="utf-8"))
    mt = d.get("_meta", {})
    mit = sum(1 for v in (d.get("attacken") or {}).values()
              if "power" in v or "pp" in v)
    if mit == 0:
        assert (mt.get("warnung_kampfwerte") or "").strip(), (
            "kein Eintrag traegt Kampfwerte, und die Datei sagt nichts "
            "dazu")


def test_eine_halb_geladene_seite_schreibt_nichts():
    modul = _lade_skript()
    assert modul.MINDEST_ATTACKEN >= 300, (
        "die Mindestzahl ist zu niedrig, um eine halb geladene Seite zu "
        "fangen")
    # Der Wert muss unter der gemessenen Zahl liegen, sonst faellt jeder
    # Lauf um; und deutlich darueber liegen als das Fixture.
    assert modul.MINDEST_ATTACKEN < 581


def test_der_bauer_nutzt_die_zweitquelle():
    quelle = open(BAUER, encoding="utf-8").read()
    assert 'os.path.join(DATA, "opgg_champions_moves.json")' in quelle, (
        "der Bauer oeffnet die op.gg-Datei nicht")
    assert 'de_quelle = "opgg"' in quelle, (
        "der Bauer traegt die deutschen Texte von op.gg nicht nach")
    assert "if opgg and key not in opgg:" in quelle, (
        "der Nachtrag prueft den zweiten Beleg nicht — er haengt dann "
        "weiter an einem einzigen Scraper. (Auf den Ausdruck pruefen, "
        "nicht auf den Variablennamen: beim Mutationstest am 09.09.2026 "
        "blieb der Name stehen, waehrend der Zweig tot war.)")
    assert "ohne_zweitbeleg.append" in quelle, (
        "abgelehnte Nachtraege werden nicht gemeldet")
    assert "opgg_konflikte" in quelle, (
        "der Bauer meldet Abweichungen zwischen den Quellen nicht")


def test_die_zweitquelle_ueberschreibt_keine_gepruefte_angabe():
    """op.gg steht in der Kette HINTEN. Das ist die ganze Vorsicht.

    Ein Text von op.gg darf nur einspringen, wo weder die
    hand-gepruefte Datei noch PokéAPI etwas haben. Steht die Zuweisung
    davor, ersetzt die juengste und am wenigsten gepruefte Quelle die
    aelteste und best gepruefte.
    """
    quelle = open(BAUER, encoding="utf-8").read()
    i_kette = quelle.index('de_eff = (v or {}).get("effect") or pk.get("de_eff") or ""')
    i_opgg = quelle.index('de_eff = op["text"]')
    assert i_kette < i_opgg, (
        "op.gg wird zugewiesen, BEVOR die gepruefte Kette laeuft")
    zwischen = quelle[i_kette:i_opgg]
    assert "if not de_eff.strip()" in zwischen, (
        "op.gg springt nicht nur bei leerem Text ein")


def test_die_ausgelieferte_datei_passt_zur_zweitquelle():
    """Nur wenn die Datei schon da ist — sie entsteht im CI-Lauf."""
    pfad = os.path.join(DATEN, "opgg_champions_moves.json")
    if not os.path.exists(pfad):
        return
    d = json.load(open(pfad, encoding="utf-8"))
    attacken = d.get("attacken") or {}
    assert len(attacken) >= 400, f"nur {len(attacken)} Attacken"
    assert d["_meta"]["attacken"] == len(attacken)

    res = json.load(open(os.path.join(DATEN, "champions_resources.json"),
                        encoding="utf-8"))
    import re
    def norm(s):
        return re.sub(r"[^a-z0-9]", "", str(s or "").lower())
    op = {norm(k) for k in attacken}
    # WZ-57: eine Attacke, die laut Nutzungsdaten eingesetzt wird, ist im
    # Spiel, auch wenn op.gg sie nicht fuehrt (dieselbe Regel wie im Bauer).
    genutzt = _genutzt(norm)
    unsere = [e for e in res["entries"] if e.get("cat") == "move"]
    fehlend = [e["en"] for e in unsere
               if norm(e["en"]) not in op and norm(e["en"]) not in genutzt]
    assert not fehlend, (
        "diese Attacken stehen in unserer Datei, aber nicht bei op.gg — "
        "entweder ist der Pool falsch oder die Zweitquelle unvollstaendig: "
        + ", ".join(sorted(fehlend)[:10]))


def _genutzt(norm):
    nutzung = json.load(open(os.path.join(DATEN, "champions_usage.json"),
                             encoding="utf-8"))
    genutzt = set()
    for p in (nutzung.get("pokemon") or {}).values():
        for modus in ("doubles", "singles"):
            for m in ((p or {}).get(modus) or {}).get("move") or []:
                genutzt.add(norm(m.get("name")))
    return genutzt


def _nicht_im_spiel():
    res = json.load(open(os.path.join(DATEN, "champions_resources.json"),
                         encoding="utf-8"))
    return res, res["_meta"].get("nicht_im_spiel", [])


def test_nicht_im_spiel_ist_benannt_und_datiert():
    """WZ-57 (Entscheidung Hausi 04.12.2026): ausgeblendete Attacken stehen
    mit Datum in den Daten und NICHT mehr im Nachschlagewerk."""
    import re
    res, liste = _nicht_im_spiel()
    angezeigt = {e["en"] for e in res["entries"] if e.get("cat") == "move"}
    for z in liste:
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", z.get("seit", "")), z
        assert z["en"] not in angezeigt, (
            f"{z['en']} steht in nicht_im_spiel UND im Nachschlagewerk")


def test_nicht_im_spiel_kommt_zurueck_sobald_belegt():
    """Gegenrichtung: fuehrt op.gg eine ausgeblendete Attacke wieder oder
    setzt sie ein Pokémon ein, gehoert sie zurueck — die Liste ist kein
    Friedhof."""
    import re
    def norm(s):
        return re.sub(r"[^a-z0-9]", "", str(s or "").lower())
    _, liste = _nicht_im_spiel()
    op = {norm(k) for k in (json.load(open(os.path.join(
        DATEN, "opgg_champions_moves.json"), encoding="utf-8")).get("attacken") or {})}
    genutzt = _genutzt(norm)
    zurueck = [z["en"] for z in liste if norm(z["en"]) in op | genutzt]
    assert not zurueck, (
        "wieder belegt, gehoert zurueck ins Nachschlagewerk "
        "(build_champions_resources.py neu laufen lassen): " + ", ".join(zurueck))


def _bauer():
    spec = importlib.util.spec_from_file_location("bauer_res", BAUER)
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


def test_die_regel_im_bauer_wird_ausgefuehrt():
    """WZ-57: die Entscheidung selbst, nicht nur ihr Ergebnis in den Daten."""
    b = _bauer()
    voll = {f"m{i}": {} for i in range(500)}
    alt = {"spore": {"en": "Spore", "seit": "2026-12-04", "grund": "x"}}
    # fehlt bei op.gg, nicht genutzt -> ausblenden, altes Datum bleibt
    e = b.nicht_im_spiel_eintrag("spore", "Spore", voll, set(), alt, "2027-01-01", 400)
    assert e and e["seit"] == "2026-12-04", e
    # neu ausgeblendet -> heutiges Datum
    e = b.nicht_im_spiel_eintrag("softboiled", "Soft-Boiled", voll, set(), {}, "2027-01-01", 400)
    assert e and e["seit"] == "2027-01-01", e
    # genutzt -> im Spiel, auch ohne op.gg
    assert b.nicht_im_spiel_eintrag("spore", "Spore", voll, {"spore"}, alt, "2027-01-01", 400) is None
    # bei op.gg gefuehrt -> zurueck
    voll2 = dict(voll, spore={})
    assert b.nicht_im_spiel_eintrag("spore", "Spore", voll2, set(), alt, "2027-01-01", 400) is None
    # op.gg nicht verwendbar -> bisheriger Stand bleibt, nichts Neues
    kurz = {f"m{i}": {} for i in range(10)}
    e = b.nicht_im_spiel_eintrag("spore", "Spore", kurz, set(), alt, "2027-01-01", 400)
    assert e and e["seit"] == "2026-12-04", e
    assert b.nicht_im_spiel_eintrag("powershift", "Power Shift", kurz, set(), {}, "2027-01-01", 400) is None


def test_die_mindestzahl_kommt_aus_dem_scraper():
    assert _bauer().opgg_mindestzahl() == _lade_skript().MINDEST_ATTACKEN
