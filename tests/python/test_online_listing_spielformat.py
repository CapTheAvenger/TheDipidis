"""Die Turnierliste des Online-Scrapers filtert nach dem SPIELFORMAT.

Gemessen 15.12.2026: /tournaments/completed?format=dlr liefert alle Formate
(Limitless kennt "dlr" als Spielformat nicht), ?format=STANDARD nur Standard.
Am 13.12.2026 kam so ein RMGP-Turnier (SVI-ASC, 383 Spieler) mit 17
Altformat-Decks in die Top-8-Datei. Das Set-Kuerzel ist nur das Etikett.
"""
import os
import sys

import pytest

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "backend", "scrapers"))
sys.path.insert(0, os.path.join(REPO_ROOT, "backend", "core"))

ots = pytest.importorskip("online_tournament_scraper")


def _abgefragte_urls(monkeypatch, format_filter, seiten):
    urls = []
    monkeypatch.setattr(ots, "fetch_page_bs4", lambda url, *a, **k: urls.append(url) or None)
    for s in seiten:
        ots._fetch_listing_page(format_filter, s)
    return urls


@pytest.mark.parametrize("etikett", ["DLR", "dlr", "30C", ""])
def test_liste_fragt_standard_nicht_das_set(monkeypatch, etikett):
    urls = _abgefragte_urls(monkeypatch, etikett, [1])
    assert len(urls) == 1
    assert "format=STANDARD" in urls[0]
    assert "format=" + etikett.lower() + "&" not in urls[0] + "&" or not etikett


def test_blaettern_behaelt_das_spielformat(monkeypatch):
    urls = _abgefragte_urls(monkeypatch, "DLR", [1, 2, 3])
    assert all("format=STANDARD" in u for u in urls)
    assert "page=2" in urls[1] and "page=3" in urls[2]
    assert "page=" not in urls[0]


def test_das_etikett_bleibt_das_set(monkeypatch):
    """source_format der Zeilen bleibt das Set-Kuerzel (DLR), nicht STANDARD."""
    quelle = open(os.path.join(REPO_ROOT, "backend", "scrapers", "online_tournament_scraper.py"), encoding="utf-8").read()
    assert '"source_format": (settings.get("format_filter") or _current_set_code()).upper()' in quelle
