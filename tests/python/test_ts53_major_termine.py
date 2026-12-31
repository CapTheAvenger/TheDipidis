"""TS-53: kommende Majors fuer das Widget; eine umgebaute Quelle laesst den Bestand stehen."""
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import major_termine as m  # noqa: E402

ZEILE = '<tr data-date="{}" data-country="US" data-name="{}" data-format="{}"> <td>x</td></tr>'


def test_liest_art_und_ort_und_laesst_japan_weg():
    s = (ZEILE.format("2030-02-02", "EUIC 2030, London", "standard") + ZEILE.format("2030-01-01", "Regional S&#227;o Paulo", "standard")
         + ZEILE.format("2030-01-05", "Special Event Lima, PE", "standard") + ZEILE.format("2030-01-03", "Champions League Osaka", "standard-jp")
         + ZEILE.format("bald", "Regional Nirgends", "standard"))
    assert [(t["datum"], t["art"], t["ort"]) for t in m.lies(s)] == [("2030-01-01", "Regional", "São Paulo"), ("2030-01-05", "Special Event", "Lima"), ("2030-02-02", "EUIC", "London")]


def test_ohne_antwort_oder_ohne_zeilen_bleibt_der_bestand(tmp_path, monkeypatch):
    ziel = tmp_path / "t.json"
    ziel.write_text("alt")
    monkeypatch.setattr(m, "ZIEL", ziel)

    def weg(*a, **k):
        raise OSError("weg")
    def abgerissen(*a, **k):
        raise m.http.client.IncompleteRead(b"")
    for antwort in (weg, abgerissen, lambda *a, **k: io.BytesIO(b"<html>umgebaut</html>")):
        monkeypatch.setattr(m.urllib.request, "urlopen", antwort)
        assert m.main() == 0 and ziel.read_text() == "alt"
    monkeypatch.setattr(m.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(ZEILE.format("2030-01-01", "Regional X", "standard").encode()))
    assert m.main() == 0 and json.loads(ziel.read_text())["termine"][0]["ort"] == "X"


def test_halb_umgebaute_quelle_und_laufendes_major(tmp_path, monkeypatch):
    ziel = tmp_path / "t.json"
    monkeypatch.setattr(m, "ZIEL", ziel)
    heute = m.datetime.date.today()
    laeuft = {"datum": heute.isoformat(), "bis": heute.isoformat(), "ort": "Hier", "name": "Regional Hier"}
    m.schreibe([laeuft] + [{"datum": f"2090-01-0{i}", "bis": "2090-01-09", "ort": str(i), "name": f"Regional {i}"} for i in range(1, 7)])
    vorher = ziel.read_text()
    monkeypatch.setattr(m.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(ZEILE.format("2090-01-01", "Regional 1", "standard").encode()))
    assert m.main() == 0 and ziel.read_text() == vorher
    vier = "".join(ZEILE.format(f"2090-01-0{i}", f"Regional {i}", "standard") for i in range(1, 5))
    monkeypatch.setattr(m.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(vier.encode()))
    assert m.main() == 0 and [t["ort"] for t in json.loads(ziel.read_text())["termine"]] == ["Hier", "1", "2", "3", "4"]


def test_ein_major_gilt_bis_zum_sonntag():
    assert [m.sonntag(d) for d in ("2027-01-16", "2027-02-19", "2027-02-21")] == ["2027-01-17", "2027-02-21", "2027-02-21"]


def test_das_widget_liest_felder_die_es_gibt():
    swift = (ROOT / "apps/nativ/Widget.swift").read_text(encoding="utf-8")
    prognose = json.loads((ROOT / "data/meta_prognose.json").read_text(encoding="utf-8"))
    termine = json.loads((ROOT / "data/major_termine.json").read_text(encoding="utf-8"))
    for feld in re.findall(r'\$0\["(\w+)"\]', swift):
        assert feld in termine["termine"][0] or feld in prognose["prognose"][0], feld
    assert 'json("meta_prognose")' in swift and 'json("major_termine")' in swift
