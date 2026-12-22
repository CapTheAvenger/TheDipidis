"""SC-76: Paarungen je Spieler fuer Majors (backend/scrapers/labs_paarungen_scraper.py).

Gefahren wird der echte Scraper gegen nachgebaute Seiten in der Form, die
labs am 22.12.2026 lieferte (Las Vegas 0083, in Chrome gelesen)."""
import csv
import glob
import importlib.util
import json
import os

import pytest
from bs4 import BeautifulSoup

WURZEL = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture(scope="module")
def m():
    spec = importlib.util.spec_from_file_location(
        "labs_paarungen", os.path.join(WURZEL, "backend", "scrapers", "labs_paarungen_scraper.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _spieler(nr, name, deck, w, l, t, platz):
    return {"tp_id": nr, "player_id": 9000 + nr, "name": name, "deck_id": deck,
            "deck_name": deck.title(), "wins": w, "losses": l, "ties": t, "placement": platz}


SPIELER = [_spieler(1, "Anna", "slowking", 1, 0, 1, 1), _spieler(2, "Ben", "dhelmise", 0, 1, 1, 3),
           _spieler(3, "Cem", "dragapult", 1, 0, 1, 2), _spieler(4, "Dora", "crustle", 0, 2, 0, 4)]


def _standings(fertig=1, runden=2, spieler=SPIELER):
    def block(x):
        return ('<script type="application/json" data-sveltekit-fetched data-url="/x">%s</script>'
                % json.dumps({"status": 200, "body": json.dumps({"ok": True, "message": x})}))
    return block({"username": "x"}) + block({"completed": fertig, "round": runden}) + block(spieler)


def _zelle(nr, klasse=""):
    if nr is None:
        return '<td class="w-[45%]"></td>'
    return f'<td class="w-[45%] {klasse}"><a href="/0083/player/{nr:04d}">x</a></td>'


def _runde(*paare):
    kopf = "<tr><th>#</th><th>Player 1</th><th>Player 2</th></tr>"
    return "<table>" + kopf + "".join(
        f'<tr><td>{t}</td>{_zelle(*a)}{_zelle(*b)}</tr>' for t, a, b in paare) + "</table>"


# Runde 1: Anna schlaegt Ben; Cem hat ein Freilos, Dora kam zu spaet.
# Runde 2: Anna–Cem unentschieden; Ben–Dora ... Ben T passt nicht zu L, siehe unten.
RUNDEN = {
    1: _runde((401, (1, "winner"), (2, "")), ("", (3, "winner"), (None,)), ("", (4, ""), (None,))),
    2: _runde((401, (1, "tie"), (3, "tie")), (402, (2, ""), (4, ""))),
}


def _hole(standings, runden):
    def hole(url):
        if url.endswith("/standings"):
            return BeautifulSoup(standings, "lxml")
        html = runden.get(int(url.rsplit("=", 1)[1]))
        return BeautifulSoup(html, "lxml") if html else None
    return hole


def _passend():
    s = [dict(x) for x in SPIELER]
    s[1].update(losses=2, ties=0)   # Ben: zwei Niederlagen (Runde 2 ohne Sieger)
    return s


def test_ergebnisse_aus_beiden_sichten(m):
    z = m.hole_turnier("0083", "2026-12-04", "TEF-DLR", {"slowking": "Slowking"},
                       hole=_hole(_standings(spieler=_passend()), RUNDEN), pause=0)
    kurz = [(x["runde"], x["player_name"], x["ergebnis"], x["gegner_name"], x["gegner_deck_slug"]) for x in z]
    assert kurz == [
        (1, "Anna", "W", "Ben", "dhelmise"), (1, "Ben", "L", "Anna", "slowking"),
        (1, "Cem", "W", "", ""), (1, "Dora", "L", "", ""),
        (2, "Anna", "T", "Cem", "dragapult"), (2, "Cem", "T", "Anna", "slowking"),
        (2, "Ben", "L", "Dora", "crustle"), (2, "Dora", "L", "Ben", "dhelmise"),
    ]
    assert z[0]["deck_archetype"] == "Slowking" and z[0]["place"] == 1 and z[0]["player_id"] == "9001"


def test_passt_die_bilanz_nicht_wird_nichts_geschrieben(m):
    falsch = {1: RUNDEN[1].replace("winner", ""), 2: RUNDEN[2]}   # Klasse umbenannt
    with pytest.raises(m.BilanzPasstNicht, match="passt bei"):
        m.hole_turnier("0083", "", "TEF-DLR", {}, hole=_hole(_standings(spieler=_passend()), falsch), pause=0)


def test_fehlende_standings_sind_eine_abweichung(m):
    """Abnahme 22.12.: 1 von 4 Spielern in den Standings galt als „weicht bei 0 ab“."""
    halb = _passend()[:1]
    with pytest.raises(m.BilanzPasstNicht, match="passt bei 3 von 4"):
        m.hole_turnier("0083", "", "TEF-DLR", {}, hole=_hole(_standings(spieler=halb), RUNDEN), pause=0)
    with pytest.raises(m.NichtLesbar, match="nur 1 von 4"):
        m.hole_turnier("0083", "", "TEF-DLR", {}, hole=_hole(_standings(spieler=halb), RUNDEN), pause=0, erwartet=4)


def test_ein_einzelner_spieler_ohne_standings_bleibt_ohne_eigene_zeile(m, monkeypatch):
    monkeypatch.setattr(m, "ABWEICHUNG_MAX", 0.3)
    z = m.hole_turnier("0083", "", "TEF-DLR", {}, hole=_hole(_standings(spieler=_passend()[:3]), RUNDEN), pause=0)
    assert all(x["player_name"] for x in z)
    assert [x["gegner_name"] for x in z if x["player_name"] == "Ben"] == ["Anna", ""]


def test_ein_kopf_ohne_completed_ist_nicht_lesbar(m):
    ohne = _standings(spieler=_passend()).replace("completed", "fertig")
    with pytest.raises(m.NichtLesbar, match="Turnierkopf"):
        m.hole_turnier("0083", "", "TEF-DLR", {}, hole=_hole(ohne, RUNDEN), pause=0)


def test_ein_laufendes_turnier_wartet(m):
    assert m.hole_turnier("0083", "", "TEF-DLR", {},
                          hole=_hole(_standings(fertig=0, spieler=_passend()), RUNDEN), pause=0) is None


@pytest.mark.parametrize("standings, runden", [
    (_standings(spieler=_passend()), {1: RUNDEN[1]}),            # Runde 2 nicht lesbar
    ("<p>403</p>", RUNDEN),                                      # Teilnehmer nicht lesbar
])
def test_halbe_turniere_bleiben_draussen(m, standings, runden):
    with pytest.raises(m.NichtLesbar):
        m.hole_turnier("0083", "", "TEF-DLR", {}, hole=_hole(standings, runden), pause=0)


def test_nur_fehlende_majors_des_juengsten_formats(m, tmp_path):
    (tmp_path / "player_continuity.csv").write_text(
        "tournament_id,tournament_date,meta\n0079,2026-10-31,TEF-30C\n0081,2026-11-20,TEF-DLR\n0083,2026-12-04,TEF-DLR\n")
    assert [t[0] for t in m.turniere(None, None, str(tmp_path))] == ["0081", "0083"]
    assert [t[0] for t in m.turniere("TEF-30C", None, str(tmp_path))] == ["0079"]
    assert m.turniere(None, "0079", str(tmp_path)) == [("0079", "2026-10-31", "TEF-30C")]


def _bestand():
    return sorted(glob.glob(os.path.join(WURZEL, "data", "major_paarungen_*.csv")))


def test_der_bestand_ist_in_sich_stimmig():
    """Jedes Spiel mit zwei Spielern steht zweimal und spiegelbildlich da."""
    if not _bestand():
        pytest.skip("noch keine Paarungen im Bestand")
    spiegel = {"W": "L", "L": "W", "T": "T"}
    for pfad in _bestand():
        spiele, n = {}, 0
        with open(pfad, encoding="utf-8-sig", newline="") as f:
            for z in csv.DictReader(f):
                n += 1
                assert z["ergebnis"] in spiegel, z
                assert z["meta"] and pfad.endswith("_%s.csv" % z["meta"]), z
                if z["gegner_player_id"]:
                    spiele[(z["tournament_id"], z["runde"], z["player_id"])] = (z["gegner_player_id"], z["ergebnis"])
        assert n > 0, pfad
        falsch = [k for k, (g, e) in spiele.items()
                  if (k[0], k[1], g) not in spiele
                  or (spiele[(k[0], k[1], g)][1] != spiegel[e] and not e == spiele[(k[0], k[1], g)][1] == "L")]
        assert not falsch, (pfad, falsch[:3])


# ── Der Weg in die Ablaeufe (Abnahme 22.12.: entfernte Schritte blieben gruen) ──

def _schritte(datei, job):
    import yaml
    with open(os.path.join(WURZEL, ".github", "workflows", datei), encoding="utf-8") as f:
        return yaml.safe_load(f)["jobs"][job]["steps"]


def test_wochenlauf_holt_nach_dem_zurueckkopieren_und_vor_dem_commit():
    import yaml
    with open(os.path.join(WURZEL, ".github", "workflows", "weekly-full-update.yml"), encoding="utf-8") as f:
        jobs = yaml.safe_load(f)["jobs"]
    schritte = next(j["steps"] for j in jobs.values()
                    if any("labs_paarungen_scraper.py" in str(s.get("run")) for s in j["steps"]))
    laeufe = [str(s.get("run") or "") for s in schritte]
    hier = next(i for i, r in enumerate(laeufe) if "backend/scrapers/labs_paarungen_scraper.py" in r)
    kopie = next(i for i, r in enumerate(laeufe) if "player_continuity.csv; do" in r and 'cp "backend/core/data/$f" "data/$f"' in r)
    commit = max(i for i, r in enumerate(laeufe) if "git add -A" in r)
    assert kopie < hier < commit
    assert "rc_extra.txt" in laeufe[hier] and "OK   scrapers/labs_paarungen_scraper.py" in laeufe[hier]


def test_handlauf_pusht_die_paarungen_auf_den_gestarteten_zweig():
    s = _schritte("player-continuity-scrape.yml", "scrape")
    push = next(x["run"] for x in s if "push_nach_rebase.sh" in str(x.get("run")))
    zeilen = [z.strip() for z in push.splitlines() if not z.strip().startswith("#")]
    assert any("major_paarungen_*.csv" in z and "git add" in z for z in zeilen)
    assert zeilen.index('export ZWEIG="$GITHUB_REF_NAME"') < zeilen.index("bash scripts/push_nach_rebase.sh kern")
    letzter = s[-1]
    assert "steps.paarungen.outputs.rc" in letzter["if"] and "exit 1" in letzter["run"]


def test_unbekannte_auswahl_ist_ein_fehler(m, monkeypatch, capsys):
    monkeypatch.setattr(m.sys, "argv", ["x", "--turnier", "9999"])
    assert m.main() == 1
    assert "kein fertiges Major" in capsys.readouterr().out
