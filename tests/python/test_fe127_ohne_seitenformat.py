"""FE-127 (20.12.2026): ein Turnier ohne Format-Link und vor dem Vorformat
gehoert in kein Meta.

Beim Nachholen der alten Day-2-Listen landeten die Thailand Championships
2024 (Limitless 443) und die Japan Championships 2024 (444) — JP-Format-
Nationals, deren Seite keinen `?format=`-Link fuehrt — ueber die
Datums-Herleitung im Meta TEF-30C. `_derive_meta_from_date_JH` kennt nur
"laufend" und "previous_format_key"; fuer 2024 ist beides falsch.

Die Tests fuehren `meta_ohne_seitenformat` AUS, die Datums-Herleitung wird
ersetzt (lokal liest sie ein leeres backend/core/data).
"""

import importlib.util
import json
import os
import sys

import pytest

HIER = os.path.dirname(os.path.abspath(__file__))
WURZEL = os.path.normpath(os.path.join(HIER, "..", ".."))
QUELLE = os.path.join(WURZEL, "backend", "scrapers", "per_decklist_scraper.py")


@pytest.fixture(scope="module")
def modul():
    sys.path.insert(0, os.path.join(WURZEL, "backend", "core"))
    spec = importlib.util.spec_from_file_location("pds_fe127", QUELLE)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


@pytest.fixture
def fenster(tmp_path, monkeypatch, modul):
    (tmp_path / "format_window.json").write_text(json.dumps({
        "previous_format_key": "TEF-30C"}), encoding="utf-8")
    (tmp_path / "sets_metadata.json").write_text(json.dumps({
        "30C": {"release_date": "2026-09-12"}}), encoding="utf-8")
    # wie in CI: vor dem laufenden Format -> previous_format_key
    monkeypatch.setattr(modul, "_derive_meta_from_date_JH",
                        lambda d: "TEF-30C" if d else "")
    return str(tmp_path)


def test_seitenformat_gewinnt_immer(modul, fenster):
    assert modul.meta_ohne_seitenformat("SVI-ASC", "2024-05-11", fenster) == "SVI-ASC"


def test_jp_nationals_2024_ohne_format_werden_nicht_eingeordnet(modul, fenster):
    assert modul.meta_ohne_seitenformat("", "2024-05-11", fenster) is None
    assert modul.meta_ohne_seitenformat("", "1st June 2024", fenster) is None


def test_turnier_im_vorformat_ohne_format_wird_weiter_hergeleitet(modul, fenster):
    beginn, _ = modul._vorformat_fenster(fenster)
    assert beginn, "Fenster nicht bestimmbar — die Probe prueft nichts"
    assert modul.meta_ohne_seitenformat("", beginn, fenster) == "TEF-30C"
    assert modul.meta_ohne_seitenformat("", "2026-12-12", fenster) == "TEF-30C"


def test_ohne_bekannten_beginn_wird_nicht_geraten(modul, tmp_path, monkeypatch):
    monkeypatch.setattr(modul, "_derive_meta_from_date_JH", lambda d: "TEF-30C")
    assert modul.meta_ohne_seitenformat("", "2026-12-12", str(tmp_path)) is None


def test_der_bestand_traegt_keine_2024er_zeile_unter_tef_30c():
    """Gegen die Daten: kein Einzellisten-Auszug fuehrt ein Turnier unter
    einem Meta, das es zu seinem Datum nicht gab (Stichprobe: TEF-30C
    vor 2026)."""
    import csv
    import glob
    gefunden = []
    for p in glob.glob(os.path.join(WURZEL, "data",
                                    "tournament_decklists_per_player_TEF-30C_*.csv")):
        with open(p, encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if (r.get("tournament_date") or "")[:4] < "2026":
                    gefunden.append((os.path.basename(p), r.get("limitless_tournament_id")))
                    break
    assert not gefunden, f"TEF-30C-Zeilen aus der Zeit vor 2026: {gefunden}"
