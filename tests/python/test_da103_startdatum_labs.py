"""DA-103 (26.12.2026): ein Turnier hat EINEN Starttag — den von Labs.

Orlando, Los Angeles, Indianapolis und Las Vegas standen in
`labs_tournament_decks` und den Decklisten einen Tag anders als in
`labs_tournaments.json` und `major_paarungen_*`. Der Namensabgleich hatte
das Datum von limitlesstcg.com in die Deckzeilen geschrieben.
"""
import csv
import json
import os
import sys

WURZEL = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(WURZEL, "backend", "core"))
sys.path.insert(0, os.path.join(WURZEL, "backend", "scrapers"))
import labs_tournament_scraper as labs  # noqa: E402


def _z(tid, datum):
    return {"tournament_id": tid, "tournament_date": datum}


def test_die_deckzeile_nimmt_den_starttag_von_labs():
    zeilen = [_z("0001", "2026-12-03"), _z("0001", "2026-12-03"), _z("0002", "2026-05-09")]
    bericht = labs._labs_datum_hat_vorrang(
        zeilen, [_z("0001", "2026-12-04"), _z("0002", "2026-05-08")])
    assert [z["tournament_date"] for z in zeilen] == ["2026-12-04", "2026-12-04", "2026-05-08"]
    assert bericht["0001"] == ("2026-12-03", "2026-12-04")


def test_ein_grosser_abstand_ist_ein_anderes_turnier():
    """Mehr als ein Wochenende auseinander heisst verwechselt, nicht verschoben."""
    zeilen = [_z("0001", "2025-12-03"), _z("0009", "2026-01-01"), _z("0001", "")]
    assert labs._labs_datum_hat_vorrang(zeilen, [_z("0001", "2026-12-04")]) == {}
    assert [z["tournament_date"] for z in zeilen] == ["2025-12-03", "2026-01-01", ""]


def test_der_scraper_ruft_es_vor_dem_letzten_wort_der_korrektur_auf():
    text = open(labs.__file__, encoding="utf-8").read()
    ohne = "\n".join(z for z in text.split("\n") if not z.lstrip().startswith("#"))
    ruf = ohne.find("    _labs_datum_hat_vorrang(merged_deck_rows, tournaments_meta)")
    assert ohne.rfind("row['tournament_date'] = new_date") < ruf
    assert 0 < ruf < ohne.find("_neu = _datum_mit_override(_tid, _alt)")


def test_deckzeilen_und_verzeichnis_nennen_denselben_starttag():
    daten = os.path.join(WURZEL, "data")
    index = {t["tournament_id"]: t["tournament_date"] for t in
             json.load(open(os.path.join(daten, "labs_tournaments.json"), encoding="utf-8"))
             if t.get("tournament_date")}
    with open(os.path.join(daten, "labs_tournament_decks.csv"), encoding="utf-8-sig") as f:
        decks = {}
        for r in csv.DictReader(f):
            if r["tournament_date"]:
                decks.setdefault(r["tournament_id"], set()).add(r["tournament_date"])
    korrektur = labs._labs_datum_overrides()
    gemeinsam = [t for t in index if decks.get(t)]
    assert gemeinsam
    ungleich = {t: (index[t], sorted(decks[t])) for t in gemeinsam
                if decks[t] != {index[t]} and t not in korrektur}
    assert not ungleich, f"zwei Starttage fuer dasselbe Turnier: {ungleich}"
