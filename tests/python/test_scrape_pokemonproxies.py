"""Unit tests for the pure helpers in scripts/scrape_pokemonproxies_urls.py.

Network paths are NOT exercised here — that needs a live site visit
and the script is failsafe by design. What we lock down are the
asset-URL regex, the discovery-link extractor, and the map merge.
Together they cover every code path between "downloaded HTML" and
"written JSON map".
"""

import json
import os
import sys
import tempfile

import pytest

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "backend", "scrapers"))

from scrape_pokemonproxies_urls import (    # noqa: E402
    discover_bundle_urls,
    discover_internal_links,
    extract_urls,
    load_existing,
    merge_into_map,
    pruefe_bestand,
    write_map,
    BASE_URL,
    PREFIX_TO_SET,
)


# ── extract_urls ──────────────────────────────────────────────────

class TestExtractUrls:
    def test_matches_the_user_reported_m5_url(self):
        html = '<img src="/assets/5a-023-Manectric-UWQu1Mvp.png">'
        out = extract_urls(html)
        assert len(out) == 1
        prefix, num, name, hsh, full = out[0]
        assert prefix == "5a"
        assert num == "023"
        assert name == "Manectric"
        assert hsh == "UWQu1Mvp"
        assert full == "/assets/5a-023-Manectric-UWQu1Mvp.png"

    def test_pads_short_card_numbers_to_3_digits(self):
        # The CSV uses "1" but the asset filename has "001". The
        # extractor returns the on-disk form so the key stays canonical.
        html = '<img src="/assets/5a-001-Tropius-Aa1Bb2.png">'
        out = extract_urls(html)
        assert out[0][1] == "001"

    def test_unknown_prefix_is_ignored(self):
        """Ein Praefix, das die Karte nicht kennt, darf nicht durchrutschen.

        Hier stand bis zum 21.08.2026 '6a' als Beispiel fuer "unbekannt".
        Genau dieses Set (M6) erschien am 31.07.2026 — und weil die
        Praefix-Liste von Hand gepflegt wurde, blieb es unbekannt und der
        Scraper fand seine Karten nicht. Der Test hielt den Fehler fest,
        statt ihn zu zeigen.

        Das Beispiel wird jetzt aus der Karte ABGELEITET: es ist immer ein
        Praefix, das gerade nicht drinsteht. Damit kann es nicht wieder
        zufaellig zum laufenden Set werden.
        """
        import scrape_pokemonproxies_urls as modul
        vorhanden = {int(p[:-1]) for p in modul.PREFIX_TO_SET if p[:-1].isdigit()}
        unbekannt = f"{max(vorhanden) + 5}a"
        html = f'<img src="/assets/{unbekannt}-001-Future-XX.png">'
        assert extract_urls(html) == [], (
            f"{unbekannt} steht nicht in PREFIX_TO_SET, wurde aber getroffen"
        )

    def test_extracts_all_known_prefixes(self):
        html = """
            <img src="/assets/3a-005-Pikachu-ZZ.png">
            <img src="/assets/4a-099-Mewtwo-YY.png">
            <img src="/assets/5a-023-Manectric-XX.png">
        """
        prefixes = sorted(p for p, *_ in extract_urls(html))
        assert prefixes == ["3a", "4a", "5a"]

    def test_handles_empty_or_none_input(self):
        assert extract_urls("") == []
        assert extract_urls(None) == []

    def test_rejects_non_png_assets(self):
        # The site ships fonts / css from /assets/ too — only .png
        # may match.
        html = '<link href="/assets/5a-023-Manectric-UWQu1Mvp.css">'
        assert extract_urls(html) == []

    def test_deduplicates_via_merge_only(self):
        # extract_urls itself returns every match (preload + main); the
        # dedup is merge_into_map's job. Verify both sides of that
        # contract.
        html = """
            <link rel="preload" href="/assets/5a-023-Manectric-UWQu1Mvp.png">
            <img src="/assets/5a-023-Manectric-UWQu1Mvp.png">
        """
        assert len(extract_urls(html)) == 2


# ── merge_into_map ────────────────────────────────────────────────

class TestMergeIntoMap:
    def test_collapses_duplicates_by_key(self):
        urls = {}
        found = [
            ("5a", "023", "Manectric", "UWQu1Mvp", "/assets/5a-023-Manectric-UWQu1Mvp.png"),
            ("5a", "023", "Manectric", "UWQu1Mvp", "/assets/5a-023-Manectric-UWQu1Mvp.png"),
        ]
        # First call: 1 change. Second call (already present, identical URL): 0.
        assert merge_into_map(urls, found[:1], BASE_URL) == 1
        assert merge_into_map(urls, found[1:], BASE_URL) == 0
        assert urls == {"M5_23": f"{BASE_URL}/assets/5a-023-Manectric-UWQu1Mvp.png"}

    def test_url_change_counts_as_changed(self):
        urls = {}
        merge_into_map(urls,
                       [("5a", "023", "Manectric", "AAA", "/assets/5a-023-Manectric-AAA.png")],
                       BASE_URL)
        changed = merge_into_map(urls,
                                 [("5a", "023", "Manectric", "BBB", "/assets/5a-023-Manectric-BBB.png")],
                                 BASE_URL)
        assert changed == 1
        assert "BBB" in urls["M5_23"]

    def test_strips_leading_zeros_from_key(self):
        urls = {}
        merge_into_map(urls,
                       [("5a", "001", "Tropius", "AA", "/assets/5a-001-Tropius-AA.png")],
                       BASE_URL)
        assert "M5_1" in urls
        assert "M5_001" not in urls

    def test_unknown_prefix_is_dropped(self):
        # PREFIX_TO_SET only knows about 3a/4a/5a today.
        urls = {}
        merge_into_map(urls,
                       [("9z", "001", "X", "YY", "/assets/9z-001-X-YY.png")],
                       BASE_URL)
        assert urls == {}


# ── discover_internal_links ──────────────────────────────────────

class TestDiscoverInternalLinks:
    def test_collects_internal_relative_paths(self):
        html = '<a href="/sets/m5">M5</a><a href="/cards">Cards</a>'
        links = discover_internal_links(html, BASE_URL)
        assert BASE_URL + "/sets/m5" in links
        assert BASE_URL + "/cards" in links

    def test_drops_external_hosts(self):
        html = '<a href="https://google.com/x">ext</a><a href="/internal">int</a>'
        links = discover_internal_links(html, BASE_URL)
        assert all("google.com" not in url for url in links)
        assert BASE_URL + "/internal" in links

    def test_drops_unsafe_schemes(self):
        html = (
            '<a href="mailto:foo@bar">mail</a>'
            '<a href="javascript:alert(1)">js</a>'
            '<a href="#section">anchor</a>'
            '<a href="/ok">ok</a>'
        )
        links = discover_internal_links(html, BASE_URL)
        assert links == [BASE_URL + "/ok"]

    def test_dedupes(self):
        html = '<a href="/a">x</a><a href="/a">y</a>'
        assert discover_internal_links(html, BASE_URL) == [BASE_URL + "/a"]


# ── discover_bundle_urls ─────────────────────────────────────────

class TestDiscoverBundleUrls:
    """Vite SPAs serve <div id="app"> + script bundle; the actual
    asset URLs only live as string literals inside those JS files.
    The bundle discovery step picks up <script src> and
    <link rel=modulepreload> so phase 3 of the scraper can grep
    them. Real bug: the 2026-06-14 weekly run found 0 URLs because
    phases 1+2 only saw the bootstrap HTML."""

    def test_picks_up_script_src_bundles(self):
        html = '<script type="module" src="/assets/index-AbCd123.js"></script>'
        out = discover_bundle_urls(html, BASE_URL)
        assert out == [BASE_URL + "/assets/index-AbCd123.js"]

    def test_picks_up_modulepreload_chunks(self):
        html = '<link rel="modulepreload" href="/assets/CardGrid-XYz789.js">'
        out = discover_bundle_urls(html, BASE_URL)
        assert out == [BASE_URL + "/assets/CardGrid-XYz789.js"]

    def test_picks_up_both_kinds_combined(self):
        html = """
            <link rel="modulepreload" href="/assets/Chunk-AAA.js">
            <script type="module" src="/assets/index-BBB.js"></script>
            <link rel="modulepreload" href="/assets/Chunk-CCC.js">
        """
        urls = discover_bundle_urls(html, BASE_URL)
        assert set(urls) == {
            BASE_URL + "/assets/Chunk-AAA.js",
            BASE_URL + "/assets/index-BBB.js",
            BASE_URL + "/assets/Chunk-CCC.js",
        }

    def test_dedupes_repeated_references(self):
        html = (
            '<script src="/assets/index.js"></script>'
            '<script src="/assets/index.js"></script>'
        )
        assert discover_bundle_urls(html, BASE_URL) == [BASE_URL + "/assets/index.js"]

    def test_drops_external_script_hosts(self):
        # A CDN-hosted analytics blob is none of our business.
        html = (
            '<script src="https://cdn.example.com/analytics.js"></script>'
            '<script src="/assets/index.js"></script>'
        )
        urls = discover_bundle_urls(html, BASE_URL)
        assert urls == [BASE_URL + "/assets/index.js"]

    def test_ignores_non_js_links(self):
        # Stylesheet / preconnect / icon links should not be confused
        # with module bundles.
        html = (
            '<link rel="stylesheet" href="/assets/style.css">'
            '<link rel="icon" href="/favicon.png">'
            '<link rel="modulepreload" href="/assets/Chunk-X.js">'
        )
        urls = discover_bundle_urls(html, BASE_URL)
        assert urls == [BASE_URL + "/assets/Chunk-X.js"]

    def test_handles_empty_html(self):
        assert discover_bundle_urls("", BASE_URL) == []
        assert discover_bundle_urls(None, BASE_URL) == []


# ── io round-trip ────────────────────────────────────────────────

class TestRoundTrip:
    def test_load_missing_file_returns_empty(self):
        assert load_existing("/no/such/file.json") == {}

    def test_load_bad_json_returns_empty(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            f.write("not json at all")
            path = f.name
        try:
            assert load_existing(path) == {}
        finally:
            os.remove(path)

    def test_write_then_load_round_trips(self):
        urls = {
            "M5_23": "https://www.pokemonproxies.com/assets/5a-023-Manectric-X.png",
            "M5_1":  "https://www.pokemonproxies.com/assets/5a-001-Tropius-Y.png",
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            path = f.name
        try:
            write_map(path, urls)
            with open(path) as f:
                payload = json.load(f)
            # Top-level shape
            assert set(payload.keys()) == {"_meta", "urls"}
            assert payload["_meta"]["entry_count"] == 2
            assert payload["_meta"]["set_breakdown"] == {"M5": 2}
            # Order — keys sorted by (set, numeric number)
            assert list(payload["urls"].keys()) == ["M5_1", "M5_23"]
            # load_existing returns the urls dict only
            assert load_existing(path) == urls
        finally:
            os.remove(path)


# ── set-prefix mapping sanity ────────────────────────────────────

class TestPrefixMap:
    def test_known_prefixes_present(self):
        # If we drop one from PREFIX_TO_SET, every test above that uses
        # it will fail. This is a lightweight tripwire so we catch the
        # bare config change in isolation.
        assert PREFIX_TO_SET["5a"] == "M5"
        assert "3a" in PREFIX_TO_SET
        assert "4a" in PREFIX_TO_SET


# ── Bestandspruefung (Befund 03.09.2026) ─────────────────────────

class _FakeResp:
    def __init__(self, status_code):
        self.status_code = status_code

    def close(self):
        pass


class _FakeSession:
    """Antwortet je URL mit einem vorgegebenen Status; ``None`` als
    Status wirft, um Timeout/Verbindungsfehler nachzustellen."""

    def __init__(self, plan):
        self.plan = plan
        self.head_calls = []
        self.get_calls = []

    def head(self, url, timeout=None, allow_redirects=None):
        self.head_calls.append(url)
        code = self.plan[url]
        if code is None:
            raise OSError("boom")
        return _FakeResp(code)

    def get(self, url, timeout=None, stream=None):
        self.get_calls.append(url)
        return _FakeResp(self.plan.get(url + "#get", 200))


class TestPruefeBestand:
    """Der Kern des Befunds: ein Eintrag faellt NUR, wenn die
    Fremdseite ihn nachweislich nicht mehr kennt."""

    def test_200_bleibt_404_faellt_fehler_bleibt(self):
        kandidaten = {
            "M6_1": "https://x/a.png",     # lebt
            "M5_1": "https://x/b.png",     # weg
            "M5_2": "https://x/c.png",     # unklar
        }
        sess = _FakeSession({
            "https://x/a.png": 200,
            "https://x/b.png": 404,
            "https://x/c.png": None,
        })
        behalten, entfernt, unklar = pruefe_bestand(sess, kandidaten)
        assert set(behalten) == {"M6_1"}
        assert set(entfernt) == {"M5_1"}
        assert set(unklar) == {"M5_2"}

    def test_410_zaehlt_wie_404(self):
        sess = _FakeSession({"https://x/g.png": 410})
        behalten, entfernt, unklar = pruefe_bestand(sess, {"M5_9": "https://x/g.png"})
        assert set(entfernt) == {"M5_9"}
        assert not behalten and not unklar

    def test_500_loescht_nicht(self):
        # Ein Serverfehler ist keine Auskunft ueber den Bestand.
        sess = _FakeSession({"https://x/h.png": 500})
        behalten, entfernt, unklar = pruefe_bestand(sess, {"M5_9": "https://x/h.png"})
        assert not entfernt
        assert set(unklar) == {"M5_9"}

    def test_405_faellt_auf_get_zurueck(self):
        # Manche CDNs beantworten HEAD nicht; dann muss GET entscheiden.
        sess = _FakeSession({"https://x/i.png": 405, "https://x/i.png#get": 404})
        behalten, entfernt, unklar = pruefe_bestand(sess, {"M5_9": "https://x/i.png"})
        assert sess.get_calls == ["https://x/i.png"]
        assert set(entfernt) == {"M5_9"}

    def test_leere_kandidaten(self):
        sess = _FakeSession({})
        assert pruefe_bestand(sess, {}) == ({}, {}, {})


# ── Befunde 24.12.2026 (Showdown zeigte japanische Scans) ─────────

def test_name_mit_apostroph_wird_gefunden_und_kodiert(monkeypatch):
    """„Korrina's Determination“ (M7 75) fehlte: das Muster kannte im Namen keinen Apostroph."""
    import scrape_pokemonproxies_urls as m
    praefix = next(iter(m.PREFIX_TO_SET))
    fund = extract_urls(f"\"/assets/{praefix}-075-Korrina's_Seriousness-CnK9ngBB.png\"")
    assert len(fund) == 1
    karte = {}
    merge_into_map(karte, fund, BASE_URL)
    (adresse,) = karte.values()
    assert "'" not in adresse and "Korrina%27s" in adresse


def test_startseite_statt_bild_heisst_weg():
    """Die Quelle antwortet auf tote Adressen mit 200 und ihrer Startseite — 73 M6-Adressen galten so als lebendig."""
    class Antwort:
        status_code = 200
        def __init__(self, art): self.headers = {"content-type": art}
        def close(self): pass
    class Sitzung:
        def head(self, url, **_): return Antwort("text/html; charset=utf-8" if "tot" in url else "image/png")
        get = head
    behalten, entfernt, unklar = pruefe_bestand(Sitzung(), {"M6_1": "https://x/tot.png", "M7_1": "https://x/da.png"})
    assert (set(behalten), set(entfernt), unklar) == ({"M7_1"}, {"M6_1"}, {})


def test_zweite_bildtabelle_kennt_ex_karten():
    """City League liest pokemonproxies_index.json; ohne „_“ im Muster fehlte dort jede „… ex“."""
    sys.path.insert(0, os.path.join(REPO_ROOT, "scripts"))
    import scrape_pokemonproxies as idx
    js = "x\"/assets/7a-057-Mega_Lucario_Z_ex-9Llh4gNo.png\" \"/assets/7a-003-Victreebel-2lfzyO_n.png\" \"7a-071-Kecleon.png\""
    assert idx.ASSET_RE.findall(js) == ["7a-057-Mega_Lucario_Z_ex-9Llh4gNo.png", "7a-003-Victreebel-2lfzyO_n.png"]
