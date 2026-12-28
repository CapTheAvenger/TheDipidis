"""Ein kurzer Ausfall der Quelle macht den Usage-Lauf nicht rot (28.12.2026)."""
import importlib.util
import io
import pathlib
import urllib.error

import pytest

PFAD = pathlib.Path(__file__).resolve().parents[3] / "scripts" / "build_champions_resources.py"


@pytest.fixture
def modul(monkeypatch):
    spec = importlib.util.spec_from_file_location("bcr_503", PFAD)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    pausen = []
    monkeypatch.setattr(m.time, "sleep", pausen.append)
    m.pausen = pausen
    return m


def quelle(monkeypatch, m, antworten):
    folge = iter(antworten)
    aufrufe = []

    def urlopen(req, timeout=None):
        aufrufe.append(req.full_url)
        a = next(folge)
        if isinstance(a, int):
            raise urllib.error.HTTPError(req.full_url, a, "Fehler", {}, None)
        if isinstance(a, Exception):
            raise a
        return io.BytesIO(a)

    monkeypatch.setattr(m.urllib.request, "urlopen", urlopen)
    return aufrufe


def test_503_und_abbruch_werden_wiederholt(modul, monkeypatch):
    aufrufe = quelle(monkeypatch, modul, [503, urllib.error.URLError("reset"), b"id,name\n1,Beere\n"])
    assert modul.fetch_csv("item_names") == [{"id": "1", "name": "Beere"}]
    assert len(aufrufe) == 3 and len(modul.pausen) == 2


def test_json_geht_denselben_weg(modul, monkeypatch):
    quelle(monkeypatch, modul, [503, b"[1]"])
    assert modul.fetch_json("https://beispiel.test/x.json") == [1]


def test_404_wird_sofort_gemeldet(modul, monkeypatch):
    aufrufe = quelle(monkeypatch, modul, [404, b"id\n"])
    with pytest.raises(urllib.error.HTTPError):
        modul.fetch_csv("item_names")
    assert len(aufrufe) == 1 and modul.pausen == []


def test_dauerausfall_bleibt_rot(modul, monkeypatch):
    aufrufe = quelle(monkeypatch, modul, [503] * 20)
    with pytest.raises(urllib.error.HTTPError):
        modul.fetch_csv("item_names")
    assert len(aufrufe) == len(modul.WARTEZEITEN) + 1
