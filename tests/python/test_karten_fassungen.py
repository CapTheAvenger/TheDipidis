"""FE-141: Anteile je Fassung (scripts/build_karten_fassungen.py) und die Spalte `drucke` der City-League-Datei."""
import csv
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("build_karten_fassungen", ROOT / "scripts" / "build_karten_fassungen.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)

KARTEN = {("AAA", "1"): (True, "AAA-1,AAX-9"), ("AAX", "9"): (True, "AAA-1,AAX-9"), ("BBB", "2"): (True, "BBB-2"),
          ("CCC", "3"): (True, "CCC-3"), ("TTT", "4"): (False, "TTT-4"), ("TTT", "5"): (False, "TTT-5")}


def major(turnier, name, satz, nr, mit, gesamt=10):
    return {"tournament_id": turnier, "archetype": "N's Test", "card_name": name, "set_code": satz, "set_number": nr,
            "deck_inclusion_count": str(mit), "total_decks_in_archetype": str(gesamt)}


def test_je_karte_gezaehlt_drucke_derselben_karte_zusammen():
    online = [{"tournament_id": "1", "archetype_id": "ns-test", "card": "Riolu", "set": "BBB", "number": "2", "lists_with_card": "8", "lists_total": "10"}]
    aus = M.zaehle(online, [major("1", "Riolu", "AAA", "1", 7), major("1", "Riolu", "AAX", "9", 6), major("1", "Trainer", "TTT", "4", 5), major("1", "Trainer", "TTT", "5", 5)],
                   {"ns-test": "N’s Test"}, KARTEN)
    # 7 + 6 von 10 Listen: dieselbe Karte in zwei Drucken, hoechstens 10 — ueber 20 Listen 50 %
    assert aus == {"ns test": {"Riolu": [["AAA", "1", 50.0], ["BBB", "2", 40.0]]}}


def test_einzelfaelle_und_nur_eine_fassung_bleiben_weg():
    assert M.zaehle([], [major("1", "Riolu", "AAA", "1", 9), major("1", "Riolu", "BBB", "2", 2)], {}, KARTEN) == {}
    assert M.zaehle([], [major("1", "Riolu", "AAA", "1", 90, 100), major("1", "Riolu", "BBB", "2", 4, 100)], {}, KARTEN) == {}


def test_unter_zwanzig_listen_keine_prozente():
    assert M.zaehle([], [major("1", "Riolu", "AAA", "1", 9, 19), major("1", "Riolu", "BBB", "2", 9, 19)], {}, KARTEN) == {}


def test_city_league_zaehlt_nur_zeilen_mit_der_spalte():
    zeile = {"tournament_id": "5", "archetype": "Lucario", "card_name": "Riolu", "total_decks_in_archetype": "20"}
    aus = M.zaehle([], [], {}, KARTEN, [{**zeile, "drucke": "AAA 1:12|BBB 2:9"}, {**zeile, "tournament_id": "4"}])
    assert aus == {"lucario": {"Riolu": [["AAA", "1", 60.0], ["BBB", "2", 45.0]]}}


def test_der_sammler_schreibt_listen_je_druck_und_die_spalte_ueberlebt_das_anhaengen(tmp_path, monkeypatch):
    from backend.core import card_scraper_shared as S

    class Db:
        def __getattr__(self, _):
            return lambda *a, **k: None
    deck = lambda *k: {"archetype": "Lucario", "tournament_id": "7", "tournament_date": "18th December 2026",  # noqa: E731
                       "cards": [{"name": "Riolu", "count": n, "set_code": s, "set_number": nr} for s, nr, n in k]}
    zeilen = S.aggregate_card_data([deck(("AAA", "1", 2), ("BBB", "2", 1)), deck(("AAA", "1", 3))], Db(), group_by_tournament_date=True)
    assert [z["drucke"] for z in zeilen] == ["AAA 1:2|BBB 2:1"]
    monkeypatch.setattr(S, "get_data_dir", lambda: str(tmp_path))
    alt = {k: v for k, v in zeilen[0].items() if k != "drucke"}
    S.save_to_csv([{**alt, "tournament_id": "1"}], "c.csv")
    S.save_to_csv(zeilen, "c.csv", append_mode=True)
    with open(tmp_path / "c.csv", encoding="utf-8-sig") as f:
        assert [z["drucke"] for z in csv.DictReader(f, delimiter=";")] == ["", "AAA 1:2|BBB 2:1"]


def test_beide_laeufe_erzeugen_die_datei_vor_dem_datenstand():
    for datei in ("limitless-api-scrape.yml", "weekly-full-update.yml"):
        t = "\n".join(z for z in (ROOT / ".github/workflows" / datei).read_text(encoding="utf-8").split("\n") if not z.lstrip().startswith("#"))
        i = t.index("python3 scripts/build_karten_fassungen.py ||")
        assert "git checkout -- data/karten_fassungen.json" in t[i:i + 200]
        assert i < t.index("run: python3 scripts/build_data_stand.py")
    assert "data/karten_fassungen.json \\\n" in (ROOT / ".github/workflows/limitless-api-scrape.yml").read_text(encoding="utf-8")
