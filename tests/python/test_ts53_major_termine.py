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
    for antwort in (weg, lambda *a, **k: io.BytesIO(b"<html>umgebaut</html>")):
        monkeypatch.setattr(m.urllib.request, "urlopen", antwort)
        assert m.main() == 0 and ziel.read_text() == "alt"
    monkeypatch.setattr(m.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(ZEILE.format("2030-01-01", "Regional X", "standard").encode()))
    assert m.main() == 0 and json.loads(ziel.read_text())["termine"][0]["ort"] == "X"


def test_das_widget_liest_felder_die_es_gibt():
    swift = (ROOT / "apps/nativ/Widget.swift").read_text(encoding="utf-8")
    prognose = json.loads((ROOT / "data/meta_prognose.json").read_text(encoding="utf-8"))
    termine = json.loads((ROOT / "data/major_termine.json").read_text(encoding="utf-8"))
    for feld in re.findall(r'\$0\["(\w+)"\]', swift):
        assert feld in termine["termine"][0] or feld in prognose["prognose"][0], feld
    assert 'json("meta_prognose")' in swift and 'json("major_termine")' in swift
