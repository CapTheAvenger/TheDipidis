# -*- coding: utf-8 -*-
"""Die Victory-Road-Scraper duerfen den Wochenlauf nicht mehr rot machen,
wenn NICHTS kaputt ist (Wochenlauf #178, 07.10.2026).

Zwei Ursachen, beide hier festgehalten:

1. Der Major-Scraper nahm als "zuletzt gelaufenes Turnier" die LADDER-Saison
   "Season M-6" (endete am 07.10.), die keine Platzierungen hat. Das trifft
   jedes Saisonende, nicht nur dieses.
2. Victory Road hat die Replika-Sammlung getauscht: 56 Eintraege mit Code,
   aber nur 4 mit vrpastes-Link (am 24.09.: 104 und 107). Die Schutzgrenze
   hat richtig verweigert — und den Lauf trotzdem rot gemacht.

Die Proben sind ECHT (verkleinert); keine Zusicherung nagelt einen
Wochenwert fest.
"""

import json
import os
import sys
from datetime import date, timedelta

import pytest

WURZEL = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(WURZEL, "backend", "scrapers"))
sys.path.insert(0, os.path.join(WURZEL, "backend", "core"))

pytest.importorskip("bs4")
vr = pytest.importorskip("victory_road_major_scraper")
vrr = pytest.importorskip("victory_road_replika_scraper")

PROBEN = os.path.join(WURZEL, "tests", "python", "fixtures")


def _lies(name):
    with open(os.path.join(PROBEN, name), encoding="utf-8") as f:
        return f.read()


@pytest.fixture(scope="module")
def replika_neu():
    return _lies("victoryroad_replika_2026-10-07.html")


@pytest.fixture(scope="module")
def turnier_html():
    return _lies("victoryroad_turnier.html")


@pytest.fixture(scope="module")
def paste_json():
    return json.loads(_lies("vrpastes_api_paste.json"))


def _kalender(zeilen):
    """Minimaler Kalender in der Struktur der Seite: Date | Event | Winner | Format."""
    kopf = "<tr><th>Date</th><th>Event</th><th>Winner</th><th>Format</th></tr>"
    z = "".join('<tr><td>%s</td><td><a href="%s">%s</a></td><td></td><td>M-C</td></tr>'
                % (d, u, n) for d, n, u in zeilen)
    return "<table>%s%s</table>" % (kopf, z)


# ── 1. Ladder-Saisons sind keine Turniere ────────────────────────────

class TestLadderSaison:

    def test_season_m6_wird_als_ladder_erkannt_ein_turnier_nicht(self):
        assert vr.ist_ladder_saison("Season M-6")
        assert vr.ist_ladder_saison("Season M-12 ")
        assert not vr.ist_ladder_saison("Baltimore Regional Championships")
        assert not vr.ist_ladder_saison("Seasonal Cup")

    def test_das_letzte_wochenende_nimmt_keine_ladder_saison(self):
        eintraege = vr.lies_kalender(_kalender([
            ("19–20 Sep 2026", "Baltimore Regional Championships", "/baltimore/"),
            ("9 Sep–7 Oct 2026", "Season M-6", "/season-m-6/"),
        ]))
        majors = vr.letztes_wochenende(eintraege, heute=date(2026, 10, 7))
        assert [m["name"] for m in majors] == ["Baltimore Regional Championships"]

    def test_geht_auf_das_davor_wenn_das_juengste_wochenende_nichts_hergibt(
            self, turnier_html, paste_json):
        kal = _kalender([
            ("26–27 Sep 2026", "Frankfurt Regional Championships", "/frankfurt/"),
            ("19–20 Sep 2026", "Baltimore Regional Championships", "/baltimore/"),
            ("9 Sep–7 Oct 2026", "Season M-6", "/season-m-6/"),
            ("5–6 Sep 2026", "Fueller A", "/a/"),
            ("1–2 Aug 2026", "Fueller B", "/b/"),
        ])   # mindestens 5 Zeilen, sonst gilt die Seite als umgebaut
        seiten = {
            vr.KALENDER_URL: kal,
            "/frankfurt/": "<html><body>noch keine Standings</body></html>",
            "/baltimore/": turnier_html,
        }
        d = vr.baue(heute=date(2026, 10, 7), hole_html=lambda u: seiten[u],
                    hole_paste_fn=lambda pid: paste_json)
        assert d["teams"], "es muss auf Baltimore zurueckgegangen werden"
        assert {t["turnier"] for t in d["teams"]} == {"Baltimore Regional Championships"}
        namen = [t["name"] for t in d["_meta"]["turniere"]]
        assert "Season M-6" not in namen

    def _grosses_und_kleines(self, turnier_html, plaetze_klein):
        from bs4 import BeautifulSoup
        suppe = BeautifulSoup(turnier_html, "html.parser")
        for i, tab in enumerate(suppe.find_all("table")):
            for zeile in tab.find_all("tr")[plaetze_klein + 1:]:
                zeile.decompose()
            if i and vr.lies_platzierungen(str(suppe.find_all("table")[0])):
                tab.decompose()
        klein = str(suppe)
        kal = _kalender([
            ("12 Dec 2026", "Kleine Liga", "/klein/"),
            ("5–6 Dec 2026", "Grosses Regional", "/gross/"),
            ("1–2 Nov 2026", "Aelteres Regional", "/alt/"),
            ("5–6 Sep 2026", "Fueller A", "/a/"),
            ("1–2 Aug 2026", "Fueller B", "/b/"),
        ])
        return {vr.KALENDER_URL: kal, "/klein/": klein, "/gross/": turnier_html, "/alt/": turnier_html}

    def test_sc77_ein_kleines_turnier_verdraengt_das_grosse_nicht(self, turnier_html, paste_json, monkeypatch):
        monkeypatch.setattr(vr, "MINDEST_TEAMS", 15)   # die Probe-Seite traegt 12 Platzierungen
        seiten = self._grosses_und_kleines(turnier_html, 10)
        d = vr.baue(heute=date(2026, 12, 15), hole_html=lambda u: seiten[u],
                    hole_paste_fn=lambda pid: paste_json)
        assert {t["turnier"] for t in d["teams"]} == {"Kleine Liga", "Grosses Regional"}
        assert len(d["teams"]) >= vr.MINDEST_TEAMS

    def test_sc77_leerer_kalender_wird_noch_einmal_geholt(self, turnier_html, paste_json):
        seiten = self._grosses_und_kleines(turnier_html, 10)
        abrufe = []

        def hole(u):
            abrufe.append(u)
            if u == vr.KALENDER_URL and abrufe.count(u) == 1:
                return "<html><body>gerade nichts</body></html>"
            return seiten[u]
        d = vr.baue(heute=date(2026, 12, 15), hole_html=hole, hole_paste_fn=lambda pid: paste_json, pause=0)
        assert d["teams"] and abrufe.count(vr.KALENDER_URL) == 2


# ── 2. Bestand behalten statt rot ────────────────────────────────────

class TestBestandBehalten:

    def _bestand(self, tmp_path):
        ziel = tmp_path / "x.json"
        ziel.write_text(json.dumps({"_meta": {"erzeugt_am": "2026-10-02", "team_count": 1},
                                    "teams": [{"replica_code": "AAAAA"}]}), encoding="utf-8")
        return str(ziel)

    def test_bestand_bleibt_hinweis_ist_datiert_erzeugt_am_unveraendert(self, tmp_path, capsys):
        ziel = self._bestand(tmp_path)
        assert vr.behalte_bestand(ziel, "Seite umgebaut") == 0
        d = json.loads(open(ziel, encoding="utf-8").read())
        assert d["teams"] == [{"replica_code": "AAAAA"}]
        assert d["_meta"]["erzeugt_am"] == "2026-10-02", \
            "der Stempel darf NICHT neu gesetzt werden, sonst sieht die Frischepruefung nichts"
        assert d["_meta"]["quellenhinweis"] == {"datum": date.today().isoformat(),
                                                "grund": "Seite umgebaut"}
        assert "::warning::" in capsys.readouterr().out

    def test_ohne_bestand_bleibt_es_ein_fehler(self, tmp_path):
        assert vr.behalte_bestand(str(tmp_path / "gibtsnicht.json"), "x") == 1

    def test_trockenlauf_schreibt_nichts(self, tmp_path):
        ziel = self._bestand(tmp_path)
        vor = open(ziel, encoding="utf-8").read()
        assert vr.behalte_bestand(ziel, "x", trocken=True) == 0
        assert open(ziel, encoding="utf-8").read() == vor


# ── 3. Replika: Seite ohne Paste-Links ist nicht kaputt ──────────────

class TestReplikaOhnePaste:

    def test_die_probe_hat_sechs_codes_aber_nur_zwei_links(self, replika_neu):
        assert len(vrr.lies_sammlung(replika_neu, nur_mit_paste=False)) == 6
        assert len(vrr.lies_sammlung(replika_neu)) == 2

    def test_eine_seite_ohne_links_loest_keinen_aufbau_alarm_aus(self, replika_neu, paste_json):
        d = vrr.baue(hole_html=lambda u: replika_neu, hole_paste_fn=lambda pid: paste_json,
                     mindest=5, heute=date(2026, 10, 7))
        m = d["_meta"]
        assert m["eintraege_mit_code"] == 6
        assert m["ohne_paste"] == 4 and len(m["ohne_paste_codes"]) == 4
        assert m["ohne_paste_stand"] == "2026-10-07"
        assert len(d["teams"]) == 2

    def test_die_untergrenze_zaehlt_den_code_nicht_den_link(self, replika_neu, paste_json):
        with pytest.raises(RuntimeError, match="Aufbau"):
            vrr.baue(hole_html=lambda u: replika_neu, hole_paste_fn=lambda pid: paste_json,
                     mindest=7)

    def test_ein_bekanntes_team_ohne_link_behaelt_seine_teamliste(self, replika_neu, paste_json):
        code = "9NNN3N8A4G"   # Eric Rios, in der Probe OHNE Link
        bestand = {"_meta": {"erzeugt_am": "2026-10-02"},
                   "teams": [{"replica_code": code, "pokemon": [{"name": "Garchomp"}],
                              "zuletzt_gesehen": "2026-10-02"}]}
        d = vrr.baue(hole_html=lambda u: replika_neu, hole_paste_fn=lambda pid: paste_json,
                     mindest=5, bestand=bestand, heute=date(2026, 10, 7))
        t = [x for x in d["teams"] if x["replica_code"] == code]
        assert len(t) == 1 and t[0]["pokemon"] == [{"name": "Garchomp"}]
        assert t[0]["zuletzt_gesehen"] == "2026-10-07"
        assert code not in d["_meta"]["ohne_paste_codes"]
        assert d["_meta"]["ohne_paste"] == 3

    def _lauf(self, html, paste_json, teams, meta=None, zweite="M-D"):
        bestand = {"_meta": {"erzeugt_am": "2026-10-02", **(meta or {})}, "teams": teams}
        return vrr.baue(hole_html=lambda u: html, hole_paste_fn=lambda pid: paste_json,
                        mindest=5, bestand=bestand, heute=date(2026, 12, 22),
                        zweite_quelle=lambda: zweite)

    def test_verschwundene_teams_bleiben_bis_zum_formatwechsel(self, replika_neu, paste_json):
        """SC-26 (Hausi 09.10.2026): das Alter zaehlt nicht, nur der Regelsatz."""
        html = "<h2>Regulation Set M-C</h2>" + replika_neu
        d = self._lauf(html, paste_json, [
            {"replica_code": "ALT01", "pokemon": [{"name": "A"}], "zuletzt_gesehen": "2026-08-01"},
            {"replica_code": "ALT02", "pokemon": [{"name": "B"}], "zuletzt_gesehen": "2026-12-18",
             "regelsatz": "M-B"},
            {"replica_code": "ALT03", "pokemon": [{"name": "C"}], "regelsatz": "M-C"},
        ])
        codes = {t["replica_code"]: t for t in d["teams"]}
        assert codes["ALT01"]["nicht_mehr_auf_quelle"] is True
        assert codes["ALT01"]["zuletzt_gesehen"] == "2026-08-01"
        assert "ALT03" in codes and "ALT02" not in codes
        assert d["_meta"]["regelsatz"] == "M-C"
        assert d["_meta"]["entfallen_formatwechsel"] == 1
        assert d["_meta"]["behalten_vom_bestand"] == 2
        assert [t["rank"] for t in d["teams"]] == list(range(1, len(d["teams"]) + 1))
        # Teams, die auf der Seite stehen, kommen VOR denen aus dem Bestand.
        live = [t for t in d["teams"] if not t.get("nicht_mehr_auf_quelle")]
        assert d["teams"][:len(live)] == live
        assert {t["regelsatz"] for t in d["teams"]} == {"M-C"}

    def test_beim_formatwechsel_faellt_der_alte_regelsatz_weg(self, replika_neu, paste_json):
        html = "<h2>Regulation Set M-D</h2><h2>Regulation Set M-C</h2>" + replika_neu
        d = self._lauf(html, paste_json, [{"replica_code": "ALT01", "pokemon": [{"name": "A"}]}],
                       meta={"regelsatz": "M-C"})
        assert d["_meta"]["regelsatz"] == "M-D"
        assert "ALT01" not in {t["replica_code"] for t in d["teams"]}

    def test_eine_ueberschrift_allein_loescht_nichts(self, replika_neu, paste_json):
        """Abnahme 22.12.: Vorschau auf M-D ueber der laufenden M-C-Liste, und Ruecksprung."""
        alt = [{"replica_code": "ALT01", "pokemon": [{"name": "A"}], "regelsatz": "M-C"}]
        for html, zweite in (("<h2>Regulation Set M-D: what we know</h2>", "M-C"),
                             ("<h2>Regulation Set M-D</h2>", ""),
                             ("<h2>Regulation Set M-B</h2>", "M-C")):
            d = self._lauf(html + replika_neu, paste_json, alt, meta={"regelsatz": "M-C"}, zweite=zweite)
            assert d["_meta"]["regelsatz"] == "M-C", html
            assert "ALT01" in {t["replica_code"] for t in d["teams"]}, html
            assert d["_meta"]["entfallen_formatwechsel"] == 0

    def test_die_zweite_quelle_steht_im_bestand(self):
        assert vrr.REGELSATZ.search("Regulation Set " + vrr.zweite_quelle_regelsatz())

    def test_ohne_lesbaren_regelsatz_faellt_nichts_weg(self, replika_neu, paste_json):
        d = self._lauf(replika_neu, paste_json, [{"replica_code": "ALT01", "pokemon": [{"name": "A"}]}],
                       meta={"regelsatz": "M-C"})
        assert "ALT01" in {t["replica_code"] for t in d["teams"]}


# ── 4. main(): rot nur, wenn es wirklich nichts zu behalten gibt ─────

class TestMain:

    def _main(self, monkeypatch, tmp_path, html, paste_json, bestand=None):
        monkeypatch.setattr(vrr, "AUSGABE_DIR", str(tmp_path))
        monkeypatch.setattr(sys, "argv", ["x"])
        ziel = tmp_path / "victory_road_replika_teams.json"
        if bestand is not None:
            ziel.write_text(json.dumps(bestand), encoding="utf-8")
        echt = vrr.baue
        monkeypatch.setattr(vrr, "baue", lambda grenze=None, bestand=None: echt(
            hole_html=lambda u: html, hole_paste_fn=lambda pid: paste_json,
            bestand=bestand, heute=date(2026, 10, 7), mindest=5))
        return vrr.main(), ziel

    def test_seite_ohne_paste_links_ist_exit_0_mit_warnung(
            self, monkeypatch, tmp_path, capsys, replika_neu, paste_json):
        rc, ziel = self._main(monkeypatch, tmp_path, replika_neu, paste_json)
        assert rc == 0
        d = json.loads(ziel.read_text(encoding="utf-8"))
        assert d["_meta"]["ohne_paste"] == 4
        assert "::warning::" in capsys.readouterr().out

    def test_umgebaute_seite_mit_bestand_ist_exit_0_und_bestand_bleibt(
            self, monkeypatch, tmp_path, paste_json):
        bestand = {"_meta": {"erzeugt_am": "2026-10-02"}, "teams": [{"replica_code": "AAAAA"}]}
        rc, ziel = self._main(monkeypatch, tmp_path, "<html><body>neu</body></html>",
                              paste_json, bestand=bestand)
        assert rc == 0
        d = json.loads(ziel.read_text(encoding="utf-8"))
        assert d["teams"] == [{"replica_code": "AAAAA"}]
        assert "Aufbau" in d["_meta"]["quellenhinweis"]["grund"]

    def test_umgebaute_seite_ohne_bestand_bleibt_ein_fehler(
            self, monkeypatch, tmp_path, paste_json):
        rc, _ = self._main(monkeypatch, tmp_path, "<html></html>", paste_json)
        assert rc == 1


def test_juengstes_turnier_zuerst_nicht_das_erste_im_alphabet():
    """SC-80: bis zu drei Wochenenden kommen zusammen (SC-77)."""
    from backend.scrapers import victory_road_major_scraper as m
    t = [{"name": "Aachen", "ende": "2026-12-01", "platzierungen_gesamt": 500}, {"name": "Zagreb", "ende": "2026-12-15", "platzierungen_gesamt": 40}, {"name": "Las Vegas", "ende": "2026-12-15", "platzierungen_gesamt": 900}]
    teams = [{"turnier": n, "platz": p} for n in ("Aachen", "Zagreb", "Las Vegas") for p in (2, 1)]
    teams.sort(key=m.reihenfolge(t))
    assert [(x["turnier"], x["platz"]) for x in teams] == [("Las Vegas", 1), ("Las Vegas", 2), ("Zagreb", 1), ("Zagreb", 2), ("Aachen", 1), ("Aachen", 2)]
