#!/usr/bin/env python3
"""Data guardian — checks the data pipeline's health and REPORTS. Never repairs.

Why report-only: this data drives prices and card identity. A silently "fixed"
mapping is worse than a reported hole — a wrong price looks correct, a missing
one is obviously missing. So every finding here becomes a human-readable report;
nothing is auto-corrected.

Why baseline-diff instead of absolute thresholds: measured against the live repo,
"every set below 90% mapped" flags 62 of 153 sets, and "recent expansion without
an expansion_code" flags 93 — nearly all of them long-standing, legitimately
unmappable (old promos, Japanese-only sets). Absolute thresholds here are pure
noise. What actually signals a problem is CHANGE:

  * a set that is NEW and doesn't map            <- the PBL failure of 2026-07
  * a set whose coverage DROPS                   <- scraper/mapper regression
  * a consumer file that suddenly SHRINKS        <- upstream fetch broke
  * a consumer file missing required columns     <- contract break for consumers
  * inputs that stopped refreshing               <- silent job failure

State lives in data/_guardian_baseline.json. The daily job commits the updated
baseline so "changed since yesterday" stays meaningful.

Exit code is always 0 unless --strict: findings are reported, not enforced, so a
data hole never blocks an unrelated pipeline.
"""
import argparse
import collections
import csv
import datetime as dt
import glob
import gzip
import importlib.util
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(ROOT, "data")
sys.path.insert(0, HERE)
import per_player_auszuege as ppa  # noqa: E402  (SC-45: Decklisten je Spieler als Auszuege)
BASELINE = os.path.join(DATA, "_guardian_baseline.json")

# Sets deliberately kept out of sets.json — mirrors SUPERSEDED_SETS in
# backend/core/prepare_card_data.py and INTENTIONALLY_UNORDERED_SETS in
# backend/core/update_sets.py. M3 is fully superseded by POR.
INTENTIONALLY_UNORDERED_SETS = {"M3"}

def _laufender_formatschluessel(daten=None):
    """<oldest_legal_set>-<current_set> aus data/format_window.json.

    SEIT 29.09.2026 (SC-7) steht hier kein Formatschluessel mehr von Hand.
    Bis dahin trugen die beiden <FORMAT>-Eintraege in CONSUMERS den
    Schluessel woertlich ("TEF-30C"), mit der Begruendung, nach einer
    Rotation solle jemand hinsehen, ob der neue Auszug entstanden ist.
    Gemessen mit scripts/simuliere_setwechsel.py: das Hinsehen bestand
    darin, dass drei Zusicherungen die Deploy-Kette anhielten, bis jemand
    zwei Zeichenketten austauschte. Hausi, 29.09.2026: "auf Dauer nichts
    mehr manuell".

    Das Hinsehen macht jetzt der Waechter selbst: der Schluessel folgt dem
    Formatfenster, und fehlt der Auszug des laufenden Formats, meldet
    check_schema() die Datei als fehlend — jeden Tag, ohne Codeaenderung.
    Leer, wenn das Fenster fehlt oder unlesbar ist (das meldet
    check_format_window() fuer sich)."""
    try:
        with open(os.path.join(daten or DATA, "format_window.json"), encoding="utf-8") as f:
            fw = json.load(f)
    except (OSError, ValueError):
        return ""
    alt = str(fw.get("oldest_legal_set") or "").strip()
    neu = str(fw.get("current_set") or "").strip()
    return f"{alt}-{neu}" if alt and neu else ""


_FS = _laufender_formatschluessel()

# ── Consumer contract ────────────────────────────────────────────────────────
# The files other projects (the tcg-exclusive-radar mirror + bot) read from this
# repo. Documented for humans in data/_consumers.md; this dict is the machine
# -readable source of truth the schema check runs against. Adding a column is
# safe; removing/renaming one breaks a consumer, so it is reported loudly.
CONSUMERS = {
    # ── Limitless-API-Auszuege ────────────────────────────────────────
    # BEFUND 09.09.2026: data/_consumers.md behauptet, der Spaltenvertrag
    # dieser Dateien werde taeglich durchgesetzt. Tatsaechlich stand hier
    # keine einzige von ihnen — `grep -c "online_api" scripts/data_guardian.py`
    # ergab 0. Sie sind nicht harmlos: online_api_cards_*.csv traegt ueber
    # backend/core/update_sets.py den Riegel, der data/format_window.json
    # und damit den Formatschluessel der GANZEN Seite bestimmt. Faellt die
    # Spalte `set` oder `number` weg, faellt der Riegel, und die naechste
    # Rotation kann die Seite auf ein Set schalten, fuer das es keine
    # Kartendaten gibt.
    #
    # ACHTUNG, gemessen beim Eintragen (09.09.2026): diese vier Dateien
    # sind SEMIKOLON-getrennt, der Spaltenpruefer dieses Waechters las
    # Komma. Mit einer required-Liste meldete er prompt "Pflichtspalten
    # in JEDER Zeile leer" — fuer Dateien, die vollstaendig gefuellt
    # sind. Sie standen deshalb ohne Spaltenvertrag da, mit dem Vermerk:
    # "Wer den Vertrag will, muss dem Pruefer erst das Trennzeichen
    # beibringen."
    #
    # NACHGEHOLT 12.09.2026. `consumer_sep()` liest das Trennzeichen
    # jetzt aus dem `sep`-Feld der Datei, `check_schema` und
    # `tote_spalten` benutzen es. Die Spaltenlisten unten sind KEINE
    # Wunschliste, sondern die Kopfzeile der echten Datei, am
    # 12.09.2026 abgelesen:
    #
    #   online_api_tournaments.csv        15 Spalten,    410 Zeilen
    #   online_api_archetypes.csv         16 Spalten, 17.980 Zeilen
    #   online_api_cards_TEF-PBL.csv      13 Spalten, 274.897 Zeilen
    #   online_api_matchups_TEF-PBL.csv   11 Spalten,  84.463 Zeilen
    #
    # ROTATION 16.09.2026 (Set 30C): die beiden <FORMAT>-Eintraege
    # stehen seit dem 20.09.2026 unter TEF-30C. Der Auszug ist wirklich
    # entstanden und traegt denselben Kopf — am 20.09. abgelesen:
    #
    #   online_api_cards_TEF-30C.csv      13 Spalten,  5.657 Zeilen
    #   online_api_matchups_TEF-30C.csv   11 Spalten,  1.497 Zeilen
    #
    # Genau dieses Hinsehen sollte der harte Schluessel erzwingen (siehe
    # den Absatz darunter). Die alten TEF-PBL-Dateien bleiben liegen;
    # bewacht wird das laufende Format.
    #
    # Eingetragen ist jeweils der SCHLUESSEL- und Nutzkern, nicht jede
    # Spalte: ein Vertrag, der auch die letzte Randspalte einschliesst,
    # wird beim ersten harmlosen Umbau abgeschaltet statt gelesen.
    "online_api_tournaments.csv": {
        "sep": ";",
        "required": ["tournament_id", "name", "date", "meta", "format",
                     "players", "swiss_rounds", "standings_rows", "scraped_at"],
        "purpose": ("Gedaechtnis des inkrementellen Scrapers "
                    "(bekannte_turniere) und Quelle der Turnier-Metadaten. "
                    "Semikolon-getrennt."),
    },
    "online_api_archetypes.csv": {
        "sep": ";",
        "required": ["tournament_id", "date", "meta", "archetype_id",
                     "archetype_name", "lists", "share", "wins", "losses",
                     "matches", "win_rate", "win_rate_convention"],
        "purpose": ("Feld-Siegquoten je Turnier und Archetyp; Grundlage von "
                    "scripts/build_meta_prognose.py. Semikolon-getrennt."),
    },
    # ── Champions-Nachtlaeufe ─────────────────────────────────────────
    # BEFUND 09.09.2026: diese Dateien stehen in data/_consumers.md als
    # oeffentliche Schnittstelle, standen aber in keinem Waechter. Wenn
    # ein Nachtlauf sie kaputtschreibt, merkt es nichts.
    "champions_editionen.json": {
        "required": [],
        "purpose": ("Welche Edition welches Pokemon fuehrt — Grundlage der "
                    "Herkunftszeile im Pokedex."),
    },
    "pokemon_go_shiny.json": {
        "required": [],
        "purpose": ("Veroeffentlichte Shinys in Pokemon GO (leekduck.com). "
                    "Belegt zugleich, dass es die Art in GO gibt."),
    },
    # NACHGETRAGEN 10.09.2026: opgg_champions_moves.json stand hier als
    # Aufgabe ("Eintragen, sobald sie da ist"). Sie ist da — gemessen:
    # data/opgg_champions_moves.json, 92.757 Bytes, Stand 10.09.2026
    # 04:10. Die selbstgestellte Bedingung war seit dem Morgen erfuellt,
    # der Eintrag fehlte trotzdem. Genau dafuer taugt eine Notiz im
    # Quelltext nicht: niemand liest sie zum richtigen Zeitpunkt.
    "opgg_champions_moves.json": {
        "required": [],
        "purpose": ("Attacken je Champion von op.gg — Grundlage der "
                    "Attackenzeilen im Champions-Bereich."),
    },
    # ── Die sieben Vertragsdateien, die der Waechter nicht kannte ─────
    #
    # BEFUND 10.09.2026. data/_consumers.md sagt woertlich: "scripts/
    # data_guardian.py verifies daily that EVERY file above exists and
    # still has its required columns." Gezaehlt: das Dokument beschreibt
    # 17 Dateien, CONSUMERS fuehrte 10. Sieben Zusicherungen gab es also
    # nur auf dem Papier — darunter die beiden online_api_*_<FORMAT>-
    # Dateien, obwohl der Kommentar oben in diesem Block selbst von
    # "diesen vier Dateien" spricht und nur zwei eingetragen wurden.
    #
    # Auch diese ohne Spaltenvertrag: die online_api_*-Dateien sind
    # semikolongetrennt (siehe Warnung oben), die JSON-Dateien haben
    # gar keine Kopfzeile. Geprueft werden Vorhandensein und
    # Nicht-Leere — genau das, was gefehlt hat.
    #
    # Die <FORMAT>-Dateien stehen unter dem LAUFENDEN Formatschluessel
    # aus data/format_window.json (_laufender_formatschluessel, seit
    # 29.09.2026). Rotiert das Format und der neue Auszug fehlt, meldet
    # der Waechter die Datei als fehlend — das ist das Hinsehen, ohne
    # dass jemand einen Schluessel im Code tauschen muss.
    f"online_api_cards_{_FS or 'FORMAT-UNBEKANNT'}.csv": {
        "sep": ";",
        # `set` und `number` sind der Riegel: backend/core/update_sets.py
        # liest sie, um zu pruefen, ob es fuer ein neues Set ueberhaupt
        # Kartenzeilen gibt, bevor data/format_window.json weitergestellt
        # wird. Fallen sie weg, faellt der Riegel.
        "required": ["tournament_id", "date", "meta", "archetype_id",
                     "set", "number", "card", "copies_total",
                     "lists_with_card", "lists_total", "inclusion_rate"],
        "purpose": ("Kartenzeilen je Online-Turnier. Traegt ueber "
                    "backend/core/update_sets.py den Riegel fuer "
                    "data/format_window.json. Semikolon-getrennt."),
    },
    f"online_api_matchups_{_FS or 'FORMAT-UNBEKANNT'}.csv": {
        "sep": ";",
        "required": ["tournament_id", "date", "meta", "archetype_id",
                     "opponent_id", "wins", "losses", "matches",
                     "win_rate", "win_rate_convention"],
        "purpose": ("Direktvergleiche je Online-Turnier. "
                    "Semikolon-getrennt."),
    },
    "cardmarket_mapping_verified.csv": {
        "required": [],
        "purpose": ("Von Hand bzw. am Fingerabdruck bestaetigte "
                    "Produktzuordnungen. Ein Beleg schlaegt jede "
                    "Heuristik — faellt die Datei weg, mischt der "
                    "naechste Lauf bestaetigte Zuordnungen neu."),
    },
    "archetype_aliases.json": {
        "required": [],
        "purpose": ("Namensbruecke Turnier <-> Ladder <-> Labs. Ohne sie "
                    "faellt der Verbund still auf 0 Treffer, und das "
                    "sieht aus wie 'diese Woche nichts gefunden'."),
    },
    "champions_type_chart.json": {
        "required": [],
        "purpose": "Typwirkungen im Champions-Bereich.",
    },
    "pokemon_go_liste.json": {
        "required": [],
        "purpose": ("Welche Arten es in Pokemon GO gibt — Gegenstueck zu "
                    "pokemon_go_shiny.json."),
    },
    "showdown_neue_karten.json": {
        "required": [],
        "purpose": ("Drucke, die der Kartenstamm im Showdown-Build noch nicht "
                    "kennt — Browser und Spielserver laden sie dazu (TS-01)."),
    },
    "champions_resources.json": {
        "required": [],
        "purpose": "Quellenverweise des Champions-Bereichs.",
    },
    "cardmarket_id_mapping.csv": {
        "required": ["set", "number", "cardmarket_product_id", "match_method", "base_name"],
        "purpose": "(set, number) -> Cardmarket idProduct. The join key for prices.",
    },
    "cm_expansions.csv": {
        "required": ["id_expansion", "expansion_code", "name", "release_date",
                     "code_source", "n_singles"],
        "purpose": "Cardmarket idExpansion -> expansion_code + set name (image paths, set catalogue).",
    },
    "cardmarket_card_images.csv": {
        "required": ["idProduct", "id_category", "expansion_code", "id_expansion",
                     "number", "name_en", "name_de", "image_url", "stamped_image_url"],
        "purpose": "Prize Pack singles -> Cardmarket S3 image + official CloudFront stamped image.",
    },
    "prizepack_official_images.csv": {
        "required": ["series", "gallery_number", "set_code", "set_number",
                     "name_de", "name_en", "image_url_de", "image_url_en"],
        "purpose": "Prize Pack card -> official play.pokemon.com image + its original print.",
    },
    "all_cards_database.csv": {
        "required": ["name_en", "name_de", "set", "number", "type",
                     "energy_type", "hp", "rarity", "image_url",
                     "international_prints", "jp_prints", "cardmarket_url",
                     "card_text", "card_text_de"],
        "purpose": "Die internationale Haelfte der Kartendatenbank — Grundlage "
                   "fuer all_cards_merged.json und die drei cards_chunk_*.json, "
                   "also fuer alles, was der Browser an Karten kennt. "
                   "NACHGETRAGEN 21.09.2026: sie stand in keinem Vertrag, "
                   "obwohl sechs Skripte und vier Ablaeufe sie lesen. Anlass "
                   "war die neue Spalte card_text_de; dabei fiel auf, dass "
                   "auch die dreizehn alten ungesichert waren. "
                   "card_text_de ist NICHT ueberall gefuellt und soll es nicht "
                   "sein: Limitless fuehrt Legacy nur zu 60,4 Prozent auf "
                   "Deutsch (gemessen 21.09.2026). Was geholt wurde, belegt "
                   "data/kartentext_stand.json.",
    },
    "japanese_cards_database.csv": {
        "required": ["name", "set", "number", "type", "rarity", "image_url"],
        "purpose": "Japanische Karten -> Deck Builder (ueber prepare_card_data). "
                   "Der Scraper holt je Lauf nur das NEUESTE JP-Set; alles "
                   "aeltere lebt allein davon, dass der Schreibweg zusammenlegt "
                   "statt zu ersetzen. Genau das hat im August 2026 nicht "
                   "gestimmt: M3, M4 und M5 waren weg, 772 Zeilen blieben. "
                   "Steht hier, damit die Veraenderungspruefung (check_shrink) "
                   "einen Wiederholungsfall sofort sieht.",
    },
    "price_data.csv": {
        "required": ["name", "set", "number", "eur_price", "eur_low",
                     "cardmarket_url", "last_updated", "price_status"],
        "purpose": "Per-print market prices consumed by the site and the bot. "
                   "price_status distinguishes ok / no_trend / stale / no_data — "
                   "eur_price alone cannot: Cardmarket publishes trend 0 to mean "
                   "'no trend computable', including on an 85 EUR card.",
    },
}

# Inputs whose staleness says something. Zwei Klassen, weil "die Datei hat sich
# nicht geändert" zwei völlig verschiedene Dinge bedeuten kann.
#
# Age is measured from the file's last GIT COMMIT, never its mtime: CI checks out
# with fetch-depth 1, which stamps every file with the clone time, so an
# mtime-based check reads 0 days for everything and can never fire. (That was a
# real dead check here — the detector for silent job death was itself silently
# dead.)
#
# REFRESH_DRIVEN: upstream publishes new values on every run, and the committing
# job writes them every time. Bleibt die Datei über ihr Fenster hinaus
# unverändert, ist der Job gestorben. Genau dafür gibt es diese Prüfung — das
# ist einen Fehler wert. Die Schwelle folgt der Kadenz des Jobs, DER SIE
# COMMITTET, nicht der des Jobs, der sie herunterlädt: price_guide_6.json wird
# täglich geladen, aber nur von weekly-full-update (Di+Fr, `git add -A`)
# committet — mit der alten 3-Tage-Schwelle hätte sie jeden Montag und Dienstag
# strukturell garantiert falsch gefeuert.
REFRESH_DRIVEN = {
    # Datei: (max_alter_in_tagen, wer committet)
    "cardmarket_id_mapping.csv":  (3,  "daily-price-refresh, jeden Lauf"),
    "price_data.csv":             (3,  "daily-price-refresh, jeden Lauf"),
    "price_guide_6.json":         (5,  "weekly-full-update Di+Fr -> max. Lücke 4 Tage"),
    "products_singles_6.json":    (10, "weekly-full-update Di+Fr"),
}

# CONTENT_DRIVEN: der Build ist ABSICHTLICH inkrementell. CLAUDE.md: "never
# re-fetch data you already have — that's why the Prize Pack build only fetches
# new series", und build_prizepack_official_images.py:356 sagt es noch einmal
# selbst: "A series' card list never changes once published ... so only fetch the
# PDFs for series we don't have yet."
#
# Diese Dateien bleiben wochenlang byte-identisch, WÄHREND ihr Job grün läuft —
# weil die Quelle nichts Neues hat. Ihr Alter sagt nichts über die Gesundheit des
# Jobs. Ein CRITICAL wäre hier reines Rauschen, und der Modulkommentar oben
# beschreibt, was Rauschen mit diesem Skript macht: es wird ignoriert.
#
# Gemessen am 18.08.2026: beide Dateien 34 bzw. 35 Tage alt, beide zugehörigen
# Wochenjobs zuletzt am 16.08. grün. Genau der Fall.
#
# Deshalb nur ein WARN nach großzügigem Horizont, und der Text sagt ausdrücklich,
# dass das Alter nichts beweist. Sauber lösen lässt sich das erst mit einem
# Heartbeat — jeder Job schreibt bei Erfolg einen Zeitstempel, unabhängig davon,
# ob sich Inhalt geändert hat. GENAU DAS STEHT INZWISCHEN UNTEN: HEARTBEAT_DATEI
# und check_heartbeat() setzen es um, aufgerufen im Hauptlauf. Der Satz "Siehe
# TODO unten" zeigte bis zum 10.09.2026 auf ein TODO, das es nicht mehr gab —
# eine Textleiche, die den Leser eine offene Aufgabe vermuten liess, wo eine
# fertige Loesung steht.
CONTENT_DRIVEN = {
    "cardmarket_card_images.csv":    60,
    "prizepack_official_images.csv": 60,
}

# Der Herzschlag, den das TODO an dieser Stelle bis zum 06.09.2026 nur
# beschrieben hat. data/_job_heartbeats.json existiert seit dem 04.09. und wird
# von den nicht blockierenden Schritten geschrieben — GELESEN hat sie bis heute
# niemand. Gefunden von Agententeam C am 06.09.2026, und der Befund war teuer:
# scrapers/champions_replica_scraper.py stand auf zuletzt_erfolgreich
# 2026-08-25, also ZWOELF TAGE, bei einem Job, der taeglich um 04:00 laeuft.
# Niemand hat das gemeldet.
#
# Warum das die einzige ehrliche Pruefung ist: das Alter einer Datei beantwortet
# die Frage "hat sich etwas geaendert", nicht die Frage "lief der Job". Fuer
# CONTENT_DRIVEN faellt beides auseinander (der Build ist absichtlich
# inkrementell), und fuer die Turnierdateien ebenfalls — zwischen zwei Turnieren
# aendert sich nichts, obwohl der Scraper sauber laeuft. Umgekehrt beweist ein
# ausbleibender Herzschlag den toten Job unabhaengig davon, ob die Quelle etwas
# Neues hatte.
#
# Die Schwelle folgt der Kadenz des Jobs, DER DEN HERZSCHLAG SCHREIBT — dieselbe
# Regel wie bei REFRESH_DRIVEN oben, aus demselben Grund: ein woechentlicher Job
# mit einer Tagesschwelle feuert strukturell garantiert falsch.
HEARTBEAT_DATEI = "_job_heartbeats.json"

# Woher die 5 Tage kommen — abgeleitet, nicht gesetzt: der einzige planmaessige
# Datenlauf ist .github/workflows/weekly-full-update.yml mit cron '0 6 * * 2,5',
# also Dienstag und Freitag 06:00 UTC. Die beiden Abstaende sind Di->Fr 3 Tage
# und Fr->Di 4 Tage; der groesste planmaessige Abstand ist damit 4 Tage. Die
# Schwelle liegt einen Tag darueber, damit ein Lauf, der sich um Stunden
# verspaetet, nicht strukturell garantiert falsch feuert.
WOCHENLAUF_MAX_LUECKE = 4                       # Di->Fr 3, Fr->Di 4
WOCHENLAUF_SCHWELLE = WOCHENLAUF_MAX_LUECKE + 1  # = 5
WOCHENLAUF_KADENZ = "weekly-full-update Di+Fr (cron '0 6 * * 2,5') -> max. Luecke 4 Tage"

HERZSCHLAG = {
    # Job-Schluessel in der Datei: (max_alter_in_tagen, Kadenz)
    "scrapers/champions_replica_scraper.py": (3,  "taeglich 04:00 -> 2 Tage Luft"),
    "scrapers/labs_tournament_scraper.py":   (5,  "weekly-full-update Di+Fr -> max. Luecke 4 Tage"),
    "scrapers/per_decklist_scraper.py":      (5,  "weekly-full-update Di+Fr + per-decklist-scrape Di"),
    "scrapers/player_continuity_scraper.py": (5,  "weekly-full-update Di+Fr"),
    "scrapers/labs_paarungen_scraper.py":    (5,  "weekly-full-update Di+Fr"),

    # NACHTRAG 07.09.2026 — die gesamte ONLINE-Seite der Datengrundlage stand
    # bis heute in keiner Bewachung. Vier Jobs, deren Ausgaben zusammen den
    # Meta Call, den Reiter "Current meta" und die Kartenanalyse tragen:
    #
    #   limitless_online_scraper.py       -> limitless_online_decks*.csv
    #   online_tournament_scraper.py      -> online_tournament_dated_cards.csv
    #   current_meta_analysis_scraper.py  -> current_meta_card_data.csv
    #   build_online_fenster.py           -> limitless_online_fenster.csv
    #
    # Die letzte traegt die aktuellste Zahl der ganzen Seite (den Anteil im
    # laufenden 14-Tage-Fenster) und speist laut der Schwellentabelle in
    # scripts/sanity_check_data.py 12-30 % des prognostizierten Anteils im
    # Meta Call. Sie hatte weder Herzschlag noch Stand noch Chip, und ihr
    # Schritt im Wochenlauf lief mit `continue-on-error` — ein Ausfall war
    # damit auf keinem Weg sichtbar.
    #
    # Alle vier laufen ausschliesslich im Wochenlauf, also dieselbe Schwelle
    # wie die drei Jobs darueber, aus derselben Rechnung.
    "scrapers/limitless_online_scraper.py":      (WOCHENLAUF_SCHWELLE, WOCHENLAUF_KADENZ),
    "scrapers/online_tournament_scraper.py":     (WOCHENLAUF_SCHWELLE, WOCHENLAUF_KADENZ),
    "scrapers/current_meta_analysis_scraper.py": (WOCHENLAUF_SCHWELLE, WOCHENLAUF_KADENZ),
    "scripts/build_online_fenster.py":           (WOCHENLAUF_SCHWELLE, WOCHENLAUF_KADENZ),
}


def check_heartbeat(findings):
    """Lief der Job — unabhaengig davon, ob sich seine Datei geaendert hat.

    Drei getrennte Befunde, weil sie drei verschiedene Dinge bedeuten:
      * Datei fehlt oder ist unlesbar -> WARN (die Pruefung selbst ist blind)
      * Eintrag fehlt                 -> WARN (Job schreibt keinen Herzschlag)
      * Herzschlag zu alt / Status
        nicht OK                      -> CRITICAL (der Job ist tot)
    """
    p = os.path.join(DATA, HEARTBEAT_DATEI)
    if not os.path.exists(p):
        findings.append(("WARN",
                         f"data/{HEARTBEAT_DATEI} fehlt — ob die Datenjobs ueberhaupt "
                         f"laufen, laesst sich damit nicht mehr feststellen"))
        return
    try:
        with open(p, encoding="utf-8") as f:
            schlaege = json.load(f)
    except (OSError, ValueError) as e:
        findings.append(("WARN",
                         f"data/{HEARTBEAT_DATEI} nicht lesbar ({e}) — die "
                         f"Herzschlagpruefung faellt aus"))
        return

    jetzt = dt.datetime.now(dt.timezone.utc)
    for job, (max_alter, kadenz) in sorted(HERZSCHLAG.items()):
        eintrag = schlaege.get(job)
        if not isinstance(eintrag, dict):
            findings.append(("WARN",
                             f"kein Herzschlag fuer {job} in data/{HEARTBEAT_DATEI} — "
                             f"der Job schreibt keinen, also sagt sein Schweigen nichts"))
            continue

        status = str(eintrag.get("status", "")).strip().upper()
        roh = str(eintrag.get("zuletzt_erfolgreich", "")).strip()
        try:
            stempel = dt.datetime.fromisoformat(roh.replace("Z", "+00:00"))
            if stempel.tzinfo is None:
                stempel = stempel.replace(tzinfo=dt.timezone.utc)
        except ValueError:
            findings.append(("WARN",
                             f"Herzschlag von {job} hat keinen lesbaren Zeitstempel "
                             f"({roh!r})"))
            continue

        alter = (jetzt - stempel).days
        if alter > max_alter:
            findings.append(("CRITICAL",
                             f"{job} war zuletzt vor {alter} Tagen erfolgreich "
                             f"(erlaubt sind {max_alter}, {kadenz}) — der Job ist "
                             f"gestorben, unabhaengig davon ob sich seine Datei "
                             f"geaendert hat"))
        elif status and status != "OK":
            findings.append(("CRITICAL",
                             f"{job} meldet Status {status!r} im Herzschlag "
                             f"(zuletzt erfolgreich vor {alter} Tagen)"))

COVERAGE_DROP_PP = 10.0   # percentage points a set may lose before we flag it
SHRINK_PCT = 10.0         # % of rows a consumer file may lose before we flag it
MIN_CARDS_FOR_COVERAGE = 5


def consumer_sep(fn):
    """Trennzeichen einer Vertragsdatei — Komma, wenn nichts anderes steht.

    NACHGETRAGEN 12.09.2026. Bis heute las JEDER Spaltenpruefer dieses
    Waechters mit Komma. Fuer die vier semikolongetrennten
    online_api_*-Dateien heisst das: `csv.DictReader.fieldnames` liefert
    EINEN Feldnamen ("tournament_id;name;date;..."), also gilt jede
    Pflichtspalte als fehlend und jede als leer. Genau deshalb standen
    diese vier Dateien seit dem 09.09.2026 mit `"required": []` da — ohne
    Spaltenvertrag, obwohl data/_consumers.md einen behauptet.

    Das Trennzeichen gehoert zum Vertrag, nicht in einen Kommentar: es
    steht jetzt als `sep` an der Datei.
    """
    spec = CONSUMERS.get(fn)
    if isinstance(spec, dict):
        return spec.get("sep", ",")
    return ","


def read_csv(path, sep=None):
    if sep is None:
        sep = consumer_sep(os.path.basename(path))
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter=sep))


def col(row, name):
    return (row.get(name) or "").strip()


def set_coverage():
    """{set_code: (mapped, total, pct)} — how much of each set has a Cardmarket id."""
    db = collections.Counter()
    for r in read_csv(os.path.join(DATA, "all_cards_database.csv")):
        s = col(r, "set").upper()
        if s:
            db[s] += 1
    mapped = collections.Counter()
    for r in read_csv(os.path.join(DATA, "cardmarket_id_mapping.csv")):
        s = col(r, "set").upper()
        if s:
            mapped[s] += 1
    out = {}
    for s, total in db.items():
        if total < MIN_CARDS_FOR_COVERAGE:
            continue
        m = mapped.get(s, 0)
        out[s] = (m, total, round(100.0 * m / total, 1))
    return out


def file_rows():
    """{filename: row_count} for the consumer files that exist."""
    out = {}
    for fn in CONSUMERS:
        p = os.path.join(DATA, fn)
        if os.path.exists(p):
            out[fn] = len(read_csv(p))
    return out


def check_schema(findings):
    for fn, spec in CONSUMERS.items():
        p = os.path.join(DATA, fn)
        if not os.path.exists(p):
            findings.append(("CRITICAL", f"consumer file missing: data/{fn}"))
            continue
        with open(p, encoding="utf-8-sig", newline="") as f:
            header = csv.DictReader(f, delimiter=consumer_sep(fn)).fieldnames or []
        missing = [c for c in spec["required"] if c not in header]
        if missing:
            findings.append(("CRITICAL",
                             f"data/{fn} lost required column(s) {missing} — this breaks consumers"))


def _last_commit_date(path):
    """Date of the file's most recent commit, or None if git can't tell us.

    Deliberately not os.path.getmtime — see the note on FRESHNESS.
    """
    import subprocess  # noqa: PLC0415
    try:
        out = subprocess.run(
            ["git", "log", "-1", "--format=%cI", "--", path],
            cwd=ROOT, capture_output=True, text=True, timeout=20)
        stamp = (out.stdout or "").strip()
        return dt.date.fromisoformat(stamp[:10]) if stamp else None
    except Exception:  # noqa: BLE001
        return None


def check_freshness(findings):
    """Alter der Eingabedateien — CRITICAL nur, wo es einen toten Job beweist."""
    today = dt.date.today()

    def age_of(fn):
        p = os.path.join(DATA, fn)
        if not os.path.exists(p):
            findings.append(("CRITICAL", f"input missing: data/{fn}"))
            return None
        committed = _last_commit_date(p)
        if committed is None:
            findings.append(("WARN",
                             f"could not read git history for data/{fn} — freshness "
                             f"unchecked (is this a shallow clone without history?)"))
            return None
        return (today - committed).days

    for fn, (max_age, who) in REFRESH_DRIVEN.items():
        age = age_of(fn)
        if age is not None and age > max_age:
            findings.append(("CRITICAL",
                             f"data/{fn} last changed {age} days ago (expected <= "
                             f"{max_age}, written by {who}) — that job died silently"))

    for fn, max_age in CONTENT_DRIVEN.items():
        age = age_of(fn)
        if age is not None and age > max_age:
            findings.append(("WARN",
                             f"data/{fn} last changed {age} days ago. Its build is "
                             f"incremental by design, so this does NOT prove the job "
                             f"failed — the source may simply have nothing new. Check "
                             f"the workflow run before treating it as a defect."))


# ── Stillstand: die Datei ist da, sie ist gross, sie ist byte-identisch ──────
#
# BEFUND 07.09.2026. Drei Tore stehen vor den Daten, und keines davon sieht
# Stillstand:
#
#   * scripts/sanity_check_data.py prueft Zeilenzahlen gegen einen Boden und
#     gegen HEAD. Eine Datei, die sich NICHT geaendert hat, hat exakt so viele
#     Zeilen wie vorher und passiert jede Schwelle. Das Tor kann Stillstand
#     grundsaetzlich nicht sehen: es vergleicht den Arbeitsbaum EINES Laufes
#     mit HEAD, nicht mehrere Laeufe miteinander. Und seine Antwort waere die
#     falsche — es setzt Dateien zurueck, waehrend bei Stillstand der Inhalt
#     in Ordnung und der Job kaputt ist.
#   * check_shrink sieht nur die sechs CONSUMERS und nur prozentualen Verlust.
#   * check_emptiness sieht nur den Sprung auf "nur Kopfzeile".
#
# Deshalb steht die Pruefung hier, im Waechter: er laeuft taeglich
# (.github/workflows/data-guardian.yml, cron '30 9 * * *') mit fetch-depth 0,
# also mit vollem Verlauf, und er meldet nur, er repariert nie.
#
# Warum das Commit-Datum die richtige Messung fuer Byte-Gleichheit ist: der
# Wochenlauf committet mit `git add -A` und bricht ab, wenn `git diff --cached
# --quiet` nichts findet. Eine Datei bekommt also GENAU DANN einen neuen
# Commit, wenn sich ihre Bytes geaendert haben. `git log -1 -- datei` misst
# damit unmittelbar "seit wann byte-identisch" — nicht "seit wann angefasst".
# (Deshalb auch nicht mtime: der Checkout stempelt alle Dateien auf die
# Klonzeit, die Pruefung waere strukturell tot.)
#
# WELCHE DATEIEN HIER HINEINGEHOEREN — gemessen am Verlauf, nicht geschaetzt.
# Aufgenommen wird nur, was sich bei JEDEM planmaessigen Lauf aendern MUSS:
#
#   current_meta_card_data.csv       Commit-Tage seit 30.06.2026 luecklos im
#   online_tournament_dated_cards.csv  Abstand 1-4 Tage (groesste Luecke
#                                    07.08.->11.08. = 4 Tage, gemessen mit
#                                    `git log --format=%cI -- data/<datei>`)
#   limitless_online_fenster.csv     ist die Differenz zweier GEMESSENER
#                                    Tagesstaende ueber ein gleitendes
#                                    14-Tage-Fenster; das Fenster wandert an
#                                    jedem Tag, die Datei kann gar nicht
#                                    gleich bleiben, wenn der Job laeuft.
#
# NICHT aufgenommen: labs_tournament_matchups.csv. Gemessen am selben Verlauf
# hat sie eine echte Luecke von 31.07. bis 01.09.2026 — zwischen zwei grossen
# Turnieren aendert sich an einer Matchup-Matrix nichts, obwohl der Scraper
# sauber laeuft. Ihr Waechter ist der Herzschlag von
# scrapers/labs_tournament_scraper.py, nicht das Alter ihrer Datei. Genau
# diese Unterscheidung trifft der Modulkommentar oben ueber CONTENT_DRIVEN.
STILLSTAND = {
    # Datei: (max_alter_in_tagen, Job-Schluessel im Herzschlag)
    "limitless_online_fenster.csv":     (WOCHENLAUF_SCHWELLE,
                                         "scripts/build_online_fenster.py"),
    "current_meta_card_data.csv":       (WOCHENLAUF_SCHWELLE,
                                         "scrapers/current_meta_analysis_scraper.py"),
    "online_tournament_dated_cards.csv": (WOCHENLAUF_SCHWELLE,
                                          "scrapers/online_tournament_scraper.py"),
}


def _herzschlag_lesen():
    """Die Herzschlagdatei als dict, oder {} wenn sie fehlt/kaputt ist."""
    try:
        with open(os.path.join(DATA, HEARTBEAT_DATEI), encoding="utf-8") as f:
            stand = json.load(f)
        return stand if isinstance(stand, dict) else {}
    except (OSError, ValueError):
        return {}


def check_stillstand(findings):
    """Eine Datei, die ueber mehrere planmaessige Laeufe hinweg byte-identisch
    bleibt, obwohl ihr Scraper laufen sollte.

    Die Meldung nennt immer beides — das Alter der Datei UND den Herzschlag des
    zustaendigen Jobs —, weil erst die Kombination sagt, wo man hinsehen muss:

        Datei still + Herzschlag still  -> der Job laeuft nicht mehr
        Datei still + Herzschlag frisch -> der Job laeuft und liefert nichts
                                           (Quelle geaendert, Filter leer,
                                           Anmeldung abgelaufen)

    AUSNAHME nach dem Vorbild der City-League-Dateien (siehe _leer_erlaubt):
    was das Sanity-Tor mit Schwelle 0 ausdruecklich als "darf leer sein"
    fuehrt, steht sachlich still — waehrend der japanischen Saisonpause ist
    Stillstand der richtige Zustand. Das bleibt sichtbar, aber als WARN mit
    Begruendung, nicht als Notfall. Ein Waechter, der viermal falschen Alarm
    schlaegt, wird beim fuenften Mal nicht gelesen.
    """
    heute = dt.date.today()
    schlaege = _herzschlag_lesen()
    erlaubt_still = _leer_erlaubt()

    for datei, (max_alter, job) in sorted(STILLSTAND.items()):
        pfad = os.path.join(DATA, datei)
        if not os.path.exists(pfad):
            findings.append(("CRITICAL",
                             f"data/{datei} fehlt — sie wird von {job} "
                             f"geschrieben und von der Seite gelesen"))
            continue
        committed = _last_commit_date(pfad)
        if committed is None:
            findings.append(("WARN",
                             f"Stillstand von data/{datei} nicht pruefbar: kein "
                             f"Git-Verlauf lesbar (flacher Klon?). Die Pruefung "
                             f"ist hier blind, nicht die Datei in Ordnung"))
            continue
        alter = (heute - committed).days
        if alter <= max_alter:
            continue

        # Wie steht der zugehoerige Job da?
        eintrag = schlaege.get(job)
        if not isinstance(eintrag, dict):
            herz = (f"Fuer {job} steht kein Herzschlag in "
                    f"data/{HEARTBEAT_DATEI} — ob der Job lief, ist damit "
                    f"nicht feststellbar.")
        else:
            status = str(eintrag.get("status", "")).strip() or "ohne Status"
            zuletzt = str(eintrag.get("zuletzt_erfolgreich", "")).strip() or "nie"
            herz = (f"Herzschlag von {job}: zuletzt erfolgreich {zuletzt}, "
                    f"Status {status}.")

        if datei in erlaubt_still:
            findings.append(("WARN",
                             f"data/{datei} ist seit {alter} Tagen byte-identisch "
                             f"(planmaessig hoechstens {max_alter}, {WOCHENLAUF_KADENZ}). "
                             f"Die Datei ist im Sanity-Tor mit Schwelle 0 als 'darf "
                             f"leer sein' gefuehrt (Saisonpause), Stillstand ist dort "
                             f"der richtige Zustand. {herz}"))
        else:
            findings.append(("CRITICAL",
                             f"data/{datei} ist seit {alter} Tagen byte-identisch, "
                             f"obwohl sie bei jedem planmaessigen Lauf neu geschrieben "
                             f"wird (erlaubt sind {max_alter}, {WOCHENLAUF_KADENZ}). "
                             f"Kein Zeilenverlust, keine leere Datei — deshalb sieht "
                             f"das Sanity-Tor nichts. {herz}"))


# ── format_window.json: entscheidet, welches Format gefiltert wird ──────────
#
# BEFUND 07.09.2026: die Datei war am 09.08.2026 zuletzt geschrieben, also seit
# 29 Tagen unveraendert, und sie stand in keiner Frischepruefung. Zwei ihrer
# Felder pflegt laut ihrem eigenen Kommentar ein Mensch von Hand:
#
#   "previous_format_key + set_addition_only are MANUAL fields the maintainer
#    sets at every rotation."
#
# Ein Alter ist hier KEIN Fehler: die Datei wird zweimal je Wochenlauf neu
# abgeleitet, aber nur geschrieben, wenn sich etwas geaendert hat — zwischen
# zwei Rotationen steht sie zu Recht still. Eine Tagesschwelle waere deshalb
# eine geratene Zahl, und geratene Zahlen sind in diesem Repo verboten.
#
# Gemeldet wird darum zweierlei:
#   1. das ALTER als Hinweis, immer, mit Datum — damit es sichtbar ist statt
#      nur wahr;
#   2. ein WARN, wenn das von Hand gepflegte previous_format_key den GEMESSENEN
#      Daten widerspricht. Das ist der Fehler, den die Handpflege macht: bei
#      der Rotation wird current_set automatisch nachgezogen und das Vorformat
#      vergessen. Messbar ist er, weil die Labs-Auszuege je Format ihre
#      Turnierdaten fuehren — das Vorformat ist der Auszug mit dem juengsten
#      Turnier VOR dem laufenden Format.
def _meta_zeitraeume():
    """{Metakuerzel: (erstes, letztes Turnierdatum)} aus den Labs-Auszuegen."""
    import csv as _csv  # noqa: PLC0415
    raus = {}
    for pfad in sorted(glob.glob(os.path.join(DATA, "labs_tournament_decks_*.csv"))):
        kuerzel = os.path.basename(pfad)[len("labs_tournament_decks_"):-len(".csv")]
        if kuerzel.startswith("_"):
            continue           # __unsorted ist kein Format
        tage = set()
        try:
            with open(pfad, encoding="utf-8-sig", newline="") as f:
                for r in _csv.DictReader(f):
                    v = (r.get("tournament_date") or "").strip()[:10]
                    if len(v) == 10 and v[4] == "-" and v[7] == "-":
                        tage.add(v)
        except (OSError, ValueError, UnicodeDecodeError):
            continue
        if tage:
            raus[kuerzel] = (min(tage), max(tage))
    return raus


def check_formatfenster_alter(findings):
    """Das Alter von format_window.json sichtbar machen — und die Handfelder pruefen."""
    pfad = os.path.join(DATA, "format_window.json")
    if not os.path.exists(pfad):
        findings.append(("CRITICAL",
                         "data/format_window.json fehlt — ohne sie ist nicht "
                         "bestimmt, welches Format die Seite ueberhaupt filtert"))
        return
    try:
        with open(pfad, encoding="utf-8") as f:
            fenster = json.load(f)
    except (OSError, ValueError) as e:
        findings.append(("CRITICAL",
                         f"data/format_window.json nicht lesbar ({e}) — das "
                         f"Formatfenster ist damit unbestimmt"))
        return

    committed = _last_commit_date(pfad)
    if committed is None:
        findings.append(("WARN",
                         "Alter von data/format_window.json nicht feststellbar "
                         "(kein Git-Verlauf lesbar). Zwei ihrer Felder pflegt ein "
                         "Mensch von Hand; ohne Alter ist nicht zu sehen, wann"))
    else:
        alter = (dt.date.today() - committed).days
        findings.append(("INFO",
                         f"data/format_window.json ist {alter} Tage alt "
                         f"(zuletzt geschrieben {committed.isoformat()}). Sie "
                         f"entscheidet, welches Format gefiltert wird "
                         f"(current_set={fenster.get('current_set')!r}, "
                         f"oldest_legal_set={fenster.get('oldest_legal_set')!r}). "
                         f"previous_format_key={fenster.get('previous_format_key')!r} "
                         f"und set_addition_only={fenster.get('set_addition_only')!r} "
                         f"pflegt laut _note_previous_format ein Mensch von Hand — "
                         f"kein Lauf zieht sie nach. Ein Alter allein ist hier kein "
                         f"Fehler: geschrieben wird die Datei nur bei einer Rotation"))

    # Widerspricht das Handfeld den gemessenen Turnierdaten?
    vorformat = str(fenster.get("previous_format_key") or "").strip()
    laufend = _aktuelles_meta()
    zeitraeume = _meta_zeitraeume()
    if not (vorformat and laufend and zeitraeume.get(laufend)):
        return                      # nicht messbar -> keine Aussage
    beginn_laufend = zeitraeume[laufend][0]
    frueher = {k: v for k, v in zeitraeume.items()
               if k != laufend and v[1] < beginn_laufend}
    if not frueher:
        return
    gemessen = max(frueher, key=lambda k: frueher[k][1])
    if vorformat != gemessen:
        findings.append(("WARN",
                         f"format_window.json fuehrt previous_format_key="
                         f"{vorformat!r}, die Turnierdaten nennen aber {gemessen!r} "
                         f"als Vorformat von {laufend} (juengstes Turnier dort "
                         f"{frueher[gemessen][1]}, {laufend} beginnt "
                         f"{beginn_laufend}). Das Feld wird von Hand gesetzt und "
                         f"gatet den Vorformat-Boden des Predictors"))


# ── Hat jede gefuehrte Datei ueberhaupt einen Stand? ────────────────────────
#
# scripts/build_data_stand.py fuehrt die Positivliste DATEIEN — nur was dort
# steht, bekommt in data/data_stand.json ein Datum, und nur was dort ein Datum
# hat, kann ein Frische-Chip anzeigen. Fehlt eine Datei in der Liste, zeigt die
# Seite fuer sie "unbekannt" statt eines falschen Datums (das ist richtig so),
# aber niemand erfaehrt, DASS dort nichts steht.
#
# Zwei Listen, eine Wahrheit: statt die Liste hier zu wiederholen, wird sie
# gelesen — dieselbe Loesung wie bei _leer_erlaubt() und dem Sanity-Tor.
def _gefuehrte_dateien():
    try:
        import sys as _sys  # noqa: PLC0415
        _sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from build_data_stand import DATEIEN as _D   # type: ignore  # noqa: PLC0415
        return list(_D)
    except Exception:  # noqa: BLE001
        return []


def check_datenstand(findings):
    """Jede gefuehrte Datei, die es gibt, braucht auch einen Stand."""
    gefuehrt = _gefuehrte_dateien()
    if not gefuehrt:
        findings.append(("WARN",
                         "scripts/build_data_stand.py nicht lesbar — ob die "
                         "Frische-Chips ueberhaupt eine Quelle haben, laesst sich "
                         "hier nicht pruefen"))
        return
    pfad = os.path.join(DATA, "data_stand.json")
    try:
        with open(pfad, encoding="utf-8") as f:
            stand = (json.load(f) or {}).get("dateien", {}) or {}
    except (OSError, ValueError):
        findings.append(("WARN",
                         "data/data_stand.json fehlt oder ist unlesbar — jeder "
                         "Frische-Chip der Seite steht damit auf 'unbekannt'"))
        return

    for datei in gefuehrt:
        if not os.path.exists(os.path.join(DATA, datei)):
            continue            # nicht vorhanden ist Sache anderer Pruefungen
        if stand.get(datei):
            continue
        if datei in STILLSTAND:
            findings.append(("WARN",
                             f"data/{datei} hat keinen Eintrag in "
                             f"data/data_stand.json, obwohl sie bei jedem "
                             f"planmaessigen Lauf neu geschrieben wird. Ein Chip "
                             f"auf diese Datei zeigte 'unbekannt'. Der Eintrag "
                             f"entsteht beim naechsten Lauf, der sie aendert"))
        else:
            findings.append(("INFO",
                             f"data/{datei} hat (noch) keinen Eintrag in "
                             f"data/data_stand.json — sie wird nur bei Aenderung "
                             f"fortgeschrieben und hat sich seit Aufnahme in die "
                             f"Liste nicht geaendert"))


def check_post_decklisten(findings):
    """Wie gross die abgeleitete Listendatei der Post-Seite WAERE.

    Sie liegt nicht im Repo: .github/workflows/deploy-pages.yml baut sie
    bei jedem Deploy nach _site/data/post_decklists.json (26.09.2026).
    Gemessen an diesem Tag nach der Top-8-Schwelle: 197 KB roh, 19 KB gzip.

    WARUM HIER UND NICHT ALS ZUSICHERUNG: die Groesse waechst mit der Zahl
    der Turniere im Fenster. Eine Obergrenze im Test haette den Deploy
    angehalten, sobald eine Woche mehr Turniere hat — ohne Defekt, genau
    die Sorte Stillstand vom 11. und 12.09.2026. Hier wird beobachtet und
    nichts angehalten; tests/python/test_post_decklisten.py sichert
    stattdessen die DECKEL zu, aus denen die Groesse folgt.
    """
    skript = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "build_post_decklists.py")
    if not os.path.exists(skript):
        findings.append(("WARN",
                         "scripts/build_post_decklists.py fehlt — die Post-Seite "
                         "bietet dann die zwei Listen-Filter "
                         "als leere Auswahl an"))
        return
    try:
        spec = importlib.util.spec_from_file_location("_bpd", skript)
        m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        daten, fehler = m.bauen()
    except Exception as e:                                        # noqa: BLE001
        findings.append(("WARN",
                         f"scripts/build_post_decklists.py laeuft nicht durch: "
                         f"{type(e).__name__}: {e}"))
        return
    if daten is None:
        findings.append(("WARN",
                         f"post_decklists laesst sich nicht bauen: {fehler} — "
                         f"die zwei Listen-Filter der Post-Seite bleiben leer"))
        return
    roh = json.dumps(daten, ensure_ascii=False, separators=(",", ":"))
    kb = len(roh.encode("utf-8")) / 1024.0
    klein = len(gzip.compress(roh.encode("utf-8"), 9)) / 1024.0
    listen = sum(len(v) for v in daten["sieben_tage"].values())
    major = len((daten.get("major") or {}).get("listen") or [])
    stufe = "WARN" if kb > 4096 else "INFO"
    findings.append((stufe,
                     f"post_decklists (Post-Seite, wird beim Deploy gebaut): "
                     f"{kb:.0f} KB roh, {klein:.0f} KB gzip \u2014 "
                     f"{len(daten['sieben_tage'])} Archetypen mit {listen} Listen "
                     f"im Fenster {daten['fenster']['von']}\u2013"
                     f"{daten['fenster']['bis']}, {major} Listen aus "
                     f"{(daten.get('major') or {}).get('name', '?')}, "
                     f"{daten['verworfen_unvollstaendig']} Listen ohne 60 Karten "
                     f"verworfen"))


# How long a CSV may sit header-only before we say the refill never happened.
# Deliberately generous: a JP set rotation legitimately empties the City League
# files for a few days. Three weeks is well past any real rotation gap.
EMPTY_STALE_DAYS = 21


def empty_data_files():
    """{filename: True} for every top-level data CSV that carries only a header.

    A header-only CSV is the signature of a scraper that ran, found nothing, and
    wrote the empty result anyway. It is not the same as a missing file and it is
    not caught by check_shrink (which only looks at CONSUMERS and only at
    percentage loss — 100 % loss on a non-consumer file was invisible).
    """
    out = {}
    for fn in sorted(os.listdir(DATA)):
        if not fn.endswith(".csv"):
            continue
        p = os.path.join(DATA, fn)
        if not os.path.isfile(p):
            continue
        try:
            with open(p, encoding="utf-8-sig", newline="") as f:
                # Two reads are enough to tell "header only" from "has data".
                first = f.readline()
                second = f.readline()
            if first.strip() and not second.strip():
                out[fn] = True
        except OSError:
            continue
    return out


def _leer_erlaubt() -> set:
    """Dateien, die laut Sanity-Tor leer sein DUERFEN.

    scripts/sanity_check_data.py fuehrt sie mit Schwelle 0 — woertlich
    "watched but allowed to be empty (Sommerpause + similar)". Diese
    Deklaration existiert bereits; der Waechter hat sie bis zum
    22.08.2026 nur nicht gelesen und die vier City-League-Dateien des
    LAUFENDEN japanischen Fensters nach 21 Tagen zu CRITICAL eskaliert.

    Gemessen an diesem Tag: vier von fuenf kritischen Befunden waren
    genau diese Meldung — waehrend die japanische City League
    nachweislich in der Saisonpause steht und leer der richtige Zustand
    ist. Ein Waechter, der viermal falschen Alarm schlaegt, wird beim
    fuenften Mal nicht mehr gelesen; der Modulkommentar oben sagt das
    selbst ueber absolute Schwellen.

    Zwei Listen, eine Wahrheit: statt hier eine zweite Ausnahmeliste zu
    pflegen, wird die vorhandene gelesen. Faellt der Import aus, bleibt
    das alte, strengere Verhalten.
    """
    try:
        import sys as _sys
        _sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from sanity_check_data import THRESHOLDS as _T   # type: ignore
        return {name for name, schwelle in _T.items() if schwelle == 0}
    except Exception:
        return set()


def _soll_leer() -> set:
    """SC-58 (10.11.2026): Dateien, deren NORMALZUSTAND leer ist
    (sanity_check_data.ANOMALY_WATCH, z. B. labs_tournament_decks__unsorted.csv:
    leer heisst „nichts unsortiert“). Fuer sie ist „seit N Tagen nur Kopfzeile“
    die gute Nachricht, kein Befund — der Waechter meldete es seit dem
    23.09. taeglich als failure. Zeilen DARIN meldet das Sanity-Tor."""
    try:
        import sys as _sys
        _sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from sanity_check_data import ANOMALY_WATCH as _A   # type: ignore
        return set(_A)
    except Exception:
        return set()


def check_emptiness(findings, empties, base_empties):
    """Flag the TRANSITION to header-only, plus refills that never arrived.

    Change-based on purpose (see the module note on absolute thresholds): the
    seven City League files have been header-only since the 2026-07-31 M6
    rotation, and shouting about that every single day would train everyone to
    ignore this script. What matters is (a) a file going empty that wasn't, and
    (b) a file that went empty and never came back.
    """
    today = dt.date.today()
    # base_empties is None when the baseline predates this check. Everything would
    # then look like a fresh transition and the first run after the merge would
    # open an issue with seven bogus "wrote an empty result over real data" lines.
    # Without a baseline we can still answer the second question honestly ("has it
    # been empty too long?"), so we do that and record the state for next time.
    known = base_empties is not None
    base_empties = base_empties or {}
    soll_leer = _soll_leer()
    for fn in sorted(empties):
        if fn in soll_leer:
            continue
        if known and not base_empties.get(fn):
            findings.append(("CRITICAL",
                             f"data/{fn} is now header-only — it had data at the last "
                             f"baseline. A scraper wrote an empty result over real data."))
            continue
        committed = _last_commit_date(os.path.join(DATA, fn))
        if committed is None:
            continue
        age = (today - committed).days
        if age > EMPTY_STALE_DAYS:
            if fn in _leer_erlaubt():
                # Ausdruecklich als "darf leer sein" gefuehrt. Sichtbar
                # bleibt es trotzdem — nur nicht als Notfall, und mit der
                # Angabe, was es zu einem machen wuerde.
                findings.append(("WARN",
                                 f"data/{fn} ist seit {age} Tagen leer. Das ist "
                                 f"so vorgesehen (Schwelle 0 im Sanity-Tor, "
                                 f"Saisonpause). Zum Befund wird es, wenn die "
                                 f"Quelle wieder Turniere fuehrt und die Datei "
                                 f"leer bleibt — oder wenn eine der Dateien "
                                 f"desselben Fensters Zeilen bekommt und diese "
                                 f"nicht (siehe Paar-Pruefung)."))
            else:
                findings.append(("CRITICAL",
                                 f"data/{fn} has been header-only for {age} days "
                                 f"(> {EMPTY_STALE_DAYS}) — the refill after the reset never "
                                 f"arrived, and the UI has been serving an empty view since."))

    # A file that refilled is worth one line of good news: it tells whoever reads
    # the log that the previous alarm was resolved rather than muted.
    healed = sorted(fn for fn in base_empties if fn not in empties) if known else []
    if healed:
        print(f"  Refilled since last baseline: {', '.join(healed)}")


# Paare, die nur gemeinsam etwas bedeuten.
#
# Jede Zeile: (Datei A, Datei B, was der Widerspruch heisst). Ist A leer und
# B nicht, beschreiben zwei Dateien dasselbe Fenster verschieden — und die
# Oberflaeche zeigt am Ende die leere.
#
# Gemessen am 20.08.2026: city_league_archetypes_past.csv hat nur die
# Kopfzeile, city_league_analysis_past.csv 315 Datenzeilen aus einem
# einzigen Turnier. Die Rotation auf M6 am 31.07. hat beide geleert
# (backend/core/update_sets.py), der Nachlauf hat nur eine wieder gefuellt.
# Das Auswahlmenue der Vergangenheits-Ansicht wird aus der leeren gebaut,
# also ist der Reiter tot — und meldet "Saisonpause", obwohl die
# Vergangenheit nicht pausiert. check_emptiness sieht das nicht: beide
# Dateien sind einzeln erklaerbar, der Widerspruch steht zwischen ihnen.
PAIRED_FILES = [
    ("city_league_archetypes_past.csv", "city_league_analysis_past.csv",
     "the past-rotation view builds its dropdown from the archetypes file; "
     "with only the analysis file filled, the tab renders empty"),
    ("city_league_archetypes.csv", "city_league_analysis.csv",
     "the current-rotation view builds its dropdown from the archetypes file"),
]


def check_paired_emptiness(findings, empties):
    """Flag pairs where one half is header-only and the other is not."""
    for a, b, folge in PAIRED_FILES:
        a_leer, b_leer = bool(empties.get(a)), bool(empties.get(b))
        if a_leer == b_leer:
            continue
        leer, voll = (a, b) if a_leer else (b, a)
        findings.append(("CRITICAL",
                         f"data/{leer} is header-only while data/{voll} has rows — "
                         f"two files describing the same window disagree. {folge}."))


def check_coverage(findings, cov, base_cov):
    for s, (m, total, pct) in sorted(cov.items()):
        prev = base_cov.get(s)
        if prev is None:
            # A set we've never seen before. Unmapped-on-arrival is exactly the
            # PBL case: the set exists in our card DB but never reached Cardmarket.
            if pct < 90.0:
                findings.append(("CRITICAL",
                                 f"NEW set {s} mapped only {m}/{total} ({pct}%) — "
                                 f"new sets normally reach >90%; check the mapper's "
                                 f"set->idExpansion step"))
            continue
        drop = prev[2] - pct
        if drop >= COVERAGE_DROP_PP:
            findings.append(("CRITICAL",
                             f"set {s} coverage dropped {prev[2]}% -> {pct}% "
                             f"({prev[0]}/{prev[1]} -> {m}/{total}) — likely a regression"))
    gone = [s for s in base_cov if s not in cov]
    if gone:
        findings.append(("WARN", f"set(s) disappeared from the card DB: {sorted(gone)}"))


def check_set_order(findings):
    """The current set must have an order number.

    sets.json / sets_metadata.json are generated by update_sets.py from two
    independent scrapes of limitlesstcg.com, and only one of them has to
    fail for a new set to vanish. That is what happened to PBL: the
    release-date scrape found it (format_window.json says current_set=PBL,
    released 2026-07-17) while the order scrape fell back to the hardcoded
    dict, so sets.json came out byte-identical to FALLBACK_SET_ORDER with
    no PBL entry. Order 0 means prepare_card_data bins every card of the
    set into the legacy chunk — invisible to the Deck Builder — and the
    frontend sorts it last.

    Nothing failed loudly, so this is a pure invariant check: whatever
    format_window.json calls the current set must exist in sets.json with
    an order at or above the standard-rotation boundary.
    """
    fw_path = os.path.join(DATA, "format_window.json")
    sets_path = os.path.join(DATA, "sets.json")
    if not (os.path.exists(fw_path) and os.path.exists(sets_path)):
        findings.append(("WARN", "format_window.json or sets.json missing — "
                                 "cannot verify the current set has an order"))
        return
    try:
        with open(fw_path, encoding="utf-8") as f:
            fw = json.load(f)
        with open(sets_path, encoding="utf-8") as f:
            order = json.load(f)
    except Exception as e:  # noqa: BLE001
        findings.append(("WARN", f"could not read set order files: {e}"))
        return

    # Not "is it the highest order": EN and JP share one order axis but rotate
    # independently, so the JP current set is legitimately below the newest EN
    # set. What must hold is that it is inside the standard window — below that
    # boundary prepare_card_data bins it out of the standard chunk.
    # Mirrors standard_anker() / STANDARD_MIN_ORDER in
    # backend/core/prepare_card_data.py: die Grenze haengt am aeltesten
    # legalen Set des Formatfensters (DA-10, 27.09.2026 — vorher PAR, das
    # war eine abgelesene Zahl, kein Formatbeginn), nicht an einer Zahl.
    anker = str(fw.get("oldest_legal_set") or "TEF").strip().upper()
    standard_min = order.get(anker) or 136
    # The card-database tab filters EVERYTHING through the hand-maintained
    # pokemon_sets_mapping.csv (js/app-cards-db.js englishCards filter): a
    # set missing there has ALL its cards silently removed before any
    # search or filter runs. That is exactly how all 120 PBL cards
    # vanished from the site 2026-07-17..08-01 while every other data
    # file was correct.
    mapping_codes = set()
    map_path = os.path.join(DATA, "pokemon_sets_mapping.csv")
    if os.path.exists(map_path):
        mapping_codes = {col(r, "set_code").upper()
                        for r in read_csv(map_path) if col(r, "set_code")}
    for field, region in (("current_set", "EN"), ("current_set_jp", "JP")):
        code = (fw.get(field) or "").strip().upper()
        if not code:
            continue
        if code in INTENTIONALLY_UNORDERED_SETS:
            continue
        if code not in order:
            findings.append(("CRITICAL",
                             f"{region} current set {code} has NO entry in sets.json — "
                             f"its cards land in the legacy chunk and the Deck Builder "
                             f"cannot see them; update_sets.py's order scrape fell back"))
        elif order[code] < standard_min:
            findings.append(("CRITICAL",
                             f"{region} current set {code} has order {order[code]}, below the "
                             f"standard boundary {standard_min} — its cards are binned out of "
                             f"the standard chunk the Deck Builder reads"))
        if region == "EN" and mapping_codes and code not in mapping_codes:
            findings.append(("CRITICAL",
                             f"EN current set {code} is missing from "
                             f"pokemon_sets_mapping.csv — the card database tab "
                             f"drops every card of the set before any filter runs"))


def ace_guard_prints():
    """{card name: ["SET NUM", ...]} — prints in all_cards_database.csv whose
    name is on the canonical ACE SPEC list (data/ace_specs.json) AND whose
    rarity passes the frontend's collision guard (rarity not exactly
    common/uncommon/rare — meta-binder.js isAceSpecRow).

    Why this exists: the binder's ACE detection is a NAME lookup guarded by
    rarity, verified to have 0 false positives today (old Master Ball prints
    are Uncommon, old Computer Search prints are Rare — both excluded). That
    guarantee silently breaks the day a set prints a non-ACE Ultra Rare
    with an ACE name. Baseline-diff per project rule: report the change,
    don't judge it."""
    ace_path = os.path.join(DATA, "ace_specs.json")
    if not os.path.exists(ace_path):
        return None
    try:
        with open(ace_path, encoding="utf-8") as f:
            names = {str(n).strip().lower() for n in json.load(f).get("ace_specs", []) if str(n).strip()}
    except Exception:  # noqa: BLE001
        return None
    if not names:
        return None
    guard = {"common", "uncommon", "rare"}
    out = {}
    for r in read_csv(os.path.join(DATA, "all_cards_database.csv")):
        name = (col(r, "name_en") or col(r, "name")).lower()
        if name not in names:
            continue
        if col(r, "rarity").lower() in guard:
            continue
        out.setdefault(name, []).append(f"{col(r, 'set')} {col(r, 'number')}".strip())
    return {k: sorted(v) for k, v in sorted(out.items())}


def check_ace_guard(findings, cur, base):
    if cur is None or base is None:
        return
    for name in sorted(set(cur) | set(base)):
        added = sorted(set(cur.get(name, [])) - set(base.get(name, [])))
        removed = sorted(set(base.get(name, [])) - set(cur.get(name, [])))
        if added:
            findings.append(("WARN",
                             f"ACE-name '{name}' has new guard-passing print(s) {added} — "
                             f"verify they really are ACE SPECs (a non-ACE Ultra Rare "
                             f"reprint would now wrongly bypass the binder threshold)"))
        if removed:
            findings.append(("WARN",
                             f"ACE-name '{name}' lost guard-passing print(s) {removed} — "
                             f"card DB or ace_specs.json changed"))


def price_integrity():
    """Signals that would have caught the 2026-06-04 price swap regression
    (OBF 223 <-> 228: two idProducts exchanged INSIDE a set — row counts and
    set coverage never moved, so no existing check could see it).

    Returns {nonempty_eur_price, match_methods: {method_family: n},
             duplicate_idproducts}. All diffed against the baseline — a
    changed number is REPORTED, never repaired."""
    out = {'nonempty_eur_price': 0, 'match_methods': {}, 'duplicate_idproducts': 0,
           'verified_collisions': [], 'verified_collision_owners': {}}
    price_path = os.path.join(DATA, "price_data.csv")
    if os.path.exists(price_path):
        out['nonempty_eur_price'] = sum(
            1 for r in read_csv(price_path) if col(r, 'eur_price'))
    map_path = os.path.join(DATA, "cardmarket_id_mapping.csv")
    if os.path.exists(map_path):
        methods = collections.Counter()
        ids = collections.Counter()
        nach_id = collections.defaultdict(list)
        for r in read_csv(map_path):
            m = col(r, 'match_method')
            # Family only: 'priced-by-date(4<->5)' fluctuates per run.
            methods[m.split('(')[0]] += 1
            pid = col(r, 'cardmarket_product_id')
            if pid:
                ids[pid] += 1
                nach_id[pid].append((f"{col(r, 'set')} {col(r, 'number')}".strip(), m))
        out['match_methods'] = dict(methods)
        out['duplicate_idproducts'] = sum(1 for n in ids.values() if n > 1)
        # Zwei Karten, eine Nummer, BEIDE als live-verified ausgewiesen.
        #
        # Das ist kein Drift, sondern ein Widerspruch in sich: dieselbe
        # Produktnummer kann nicht zwei Identitaeten belegen. Deshalb steht
        # er ausserhalb der Grundlinien-Logik — er wird gemeldet, solange es
        # ihn gibt, nicht erst wenn die Zahl steigt.
        out['verified_collisions'] = sorted(
            pid for pid, eintraege in nach_id.items()
            if len(eintraege) > 1 and all(m == 'live-verified' for _, m in eintraege))
        # Wer die ID beansprucht. check_verified_collisions braucht das,
        # um zu erkennen, ob ein Handpin die Kollision bereits
        # entschieden hat — die Pins wirken erst beim naechsten
        # Mapperlauf, stehen aber schon fest.
        out['verified_collision_owners'] = {
            pid: sorted((k.split(' ', 1)[0].strip().upper(),
                         k.split(' ', 1)[1].strip() if ' ' in k else '')
                        for k, _ in nach_id[pid])
            for pid in out['verified_collisions']}
    return out


def _gepinnte_karten() -> set:
    """(set, number) aus data/cardmarket_mapping_manual.csv.

    apply_manual_overrides setzt diese Pins NACH der Live-Pruefung und
    schlaegt sie damit. Eine Kollision, deren beide Karten gepinnt sind,
    ist beim naechsten Mapperlauf weg — sie steht nur noch in der
    ausgelieferten Datei.
    """
    pfad = os.path.join(DATA, "cardmarket_mapping_manual.csv")
    if not os.path.isfile(pfad):
        return set()
    try:
        with open(pfad, encoding="utf-8-sig", newline="") as f:
            return {((r.get("set") or "").strip().upper(),
                     (r.get("number") or "").strip())
                    for r in csv.DictReader(f)
                    if (r.get("cardmarket_product_id") or "").strip().isdigit()}
    except (OSError, csv.Error):
        return set()


def check_verified_collisions(findings, cur):
    """Zwei Karten auf einer Produkt-ID — und was die Handpins davon
    schon erledigt haben.

    Die Trennung ist wichtig: die Pins wirken erst, wenn der Mapper das
    naechste Mal laeuft. Bis dahin steht die Doppelbelegung weiter in
    cardmarket_id_mapping.csv. Sie deshalb zu verschweigen waere falsch,
    sie unveraendert als CRITICAL zu melden aber auch — der Befund ist
    dann bereits beantwortet und wartet nur auf den Lauf.
    """
    kol = cur.get('verified_collisions') or []
    if not kol:
        return
    gepinnt = _gepinnte_karten()
    besitzer = cur.get('verified_collision_owners') or {}
    erledigt, offen = [], []
    for pid in kol:
        karten = [tuple(k) if isinstance(k, (list, tuple)) else k
                  for k in (besitzer.get(pid) or [])]
        if karten and all(tuple(k) in gepinnt for k in karten):
            erledigt.append(pid)
        else:
            offen.append(pid)
    if offen:
        findings.append(("CRITICAL",
                         f"{len(offen)} Cardmarket product id(s) are 'live-verified' for TWO "
                         f"different cards at once: {', '.join(offen[:12])}"
                         f"{' …' if len(offen) > 12 else ''} — a verification that returns two "
                         f"answers for one product is not a verification. See "
                         f"data/_consumers.md on match_method."))
    if erledigt:
        findings.append((
            "WARN",
            f"{len(erledigt)} Doppelbelegung(en) stehen noch in "
            f"cardmarket_id_mapping.csv, sind aber in "
            f"cardmarket_mapping_manual.csv bereits von Hand entschieden "
            f"({', '.join(erledigt[:12])}"
            f"{' …' if len(erledigt) > 12 else ''}). Die Pins wirken beim "
            f"naechsten Lauf von cardmarket_id_mapper.py; verschwindet die "
            f"Meldung danach nicht, greift der Pin nicht."))


def check_meta_preiszuordnung(findings):
    """Preiszuordnungen der Karten, die im aktuellen Meta WIRKLICH gespielt
    werden.

    Die Gesamtzahl der unbestaetigten Zuordnungen ist als Kennzahl fast
    wertlos: am 22.08.2026 waren es 1.244 von 20.419 Preiszeilen — aber nur
    **28** davon standen in einer Deckliste des laufenden Formats. Die
    anderen 1.216 sind alte Karten, die niemand mehr spielt. Eine Meldung
    ueber 1.244 Zeilen laesst den Leser die falsche Groesse sehen und wird
    nach dem dritten Mal ueberblaettert.

    Diese Pruefung zaehlt deshalb nur, was zaehlt: Karten aus
    current_meta_card_data.csv, deren Zuordnung nicht bestaetigt ist.

    Die acht MEE-Grundenergien sind ein bekannter, gesondert dokumentierter
    Fall (Cardmarket fuehrt fuer MEE keine eigene Expansion, die Zuordnung
    faellt auf die SVE-Energien zurueck). Sie stehen getrennt in der
    Meldung — sonst verdecken sie den Fall, der neu waere.
    """
    meta_pfad = os.path.join(DATA, "current_meta_card_data.csv")
    preis_pfad = os.path.join(DATA, "price_data.csv")
    if not (os.path.isfile(meta_pfad) and os.path.isfile(preis_pfad)):
        return
    try:
        gespielt = set()
        with open(meta_pfad, encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f, delimiter=";"):
                sc = (r.get("set_code") or "").strip().upper()
                nr = (r.get("set_number") or "").strip()
                if sc and nr:
                    gespielt.add((sc, nr))
        offen, energien = [], []
        with open(preis_pfad, encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                k = ((r.get("set") or "").strip().upper(),
                     (r.get("number") or "").strip())
                if k not in gespielt:
                    continue
                if (r.get("mapping_status") or "").strip() in ("ok", ""):
                    continue
                (energien if k[0] == "MEE" else offen).append(f"{k[0]} {k[1]}")
    except (OSError, csv.Error) as e:
        findings.append(("WARN", f"Meta-Preiszuordnung nicht pruefbar: {e}"))
        return
    if not gespielt:
        findings.append(("WARN",
                         "current_meta_card_data.csv nennt keine Karten — "
                         "die Meta-Preispruefung laeuft ins Leere"))
        return
    if offen:
        findings.append((
            "WARN",
            f"{len(offen)} von {len(gespielt)} im aktuellen Meta gespielten "
            f"Karten haben keine bestaetigte Produktzuordnung: "
            f"{', '.join(sorted(offen)[:15])}"
            f"{' …' if len(offen) > 15 else ''}. Belegbare Faelle gehoeren "
            f"nach data/cardmarket_mapping_manual.csv — tcggo.com nennt auf "
            f"jeder Kartenseite die Cardmarket-ID."))
    if energien:
        findings.append((
            "INFO",
            f"{len(energien)} MEE-Grundenergie(n) im Meta ohne bestaetigte "
            f"Zuordnung — bekannter Fall: Cardmarket fuehrt fuer MEE keine "
            f"eigene Expansion, die Zuordnung faellt auf die SVE-Energien "
            f"zurueck. Betrag je Karte im Centbereich."))


# ── Die Praemissen der Cent-Pins (WZ-22, 30.09.2026) ─────────────────────
#
# Die Pins PRE 96-99 (Betreiberregel "wenn nur Cent Betraege dann den
# guenstigeren"), MEP 83 und das bewusst offene MEP 4 ruhen auf Aussagen
# ueber den TAGESPREIS: Spanne im Centbereich, ein Produkt mit Markt statt
# Einzelangebot, zwei Kandidaten weit auseinander. Bis 30.09.2026 standen
# diese Aussagen als Zusicherungen in tests/python/test_cent_regel_zuordnung.py
# — und hielten damit JEDEN Datenlauf an, sobald ein einzelner Verkauf sie
# verschob (10.09.: MEP 4, 22.09.: MEP 83). Die Daten waren dabei richtig;
# was sich aendert, ist eine Entscheidungsgrundlage. Die gehoert gemeldet,
# nicht ans Tor. Geschrieben wird hier nichts.
PIN_PRE_NUMMERN = ("96", "97", "98", "99")
PIN_EXP_MEP = 6232
PIN_CENT = 0.10
PIN_KENNZAHLEN = ("trend", "avg", "avg7", "avg30")


def _pin_preis(eintrag):
    for feld in ("trend", "avg30", "avg"):
        wert = (eintrag or {}).get(feld)
        if wert:
            return float(wert)
    return None


def _pin_hat_handelsgeschichte(eintrag):
    """Markt statt Einzelangebot: `low` gesetzt und Durchschnitte, die sich
    ueber die Zeitraeume unterscheiden."""
    if not eintrag or eintrag.get("low") in (None, ""):
        return False
    reihe = [eintrag.get(f) for f in ("avg", "avg1", "avg7", "avg30")]
    if any(w in (None, "") for w in reihe):
        return False
    return len({round(float(w), 2) for w in reihe}) > 1


def check_pin_praemissen(findings, pins=None, produkte=None, preise=None):
    if pins is None or produkte is None or preise is None:
        try:
            with open(os.path.join(DATA, "cardmarket_mapping_manual.csv"),
                      encoding="utf-8-sig", newline="") as f:
                pins = {((r.get("set") or "").strip().upper(),
                         (r.get("number") or "").strip()): r
                        for r in csv.DictReader(f)}
            with open(os.path.join(DATA, "products_singles_6.json"), encoding="utf-8") as f:
                produkte = {p["idProduct"]: p for p in json.load(f)["products"]}
            with open(os.path.join(DATA, "price_guide_6.json"), encoding="utf-8") as f:
                preise = {g["idProduct"]: g for g in json.load(f)["priceGuides"]}
        except (OSError, ValueError, KeyError) as e:
            findings.append(("WARN", f"Praemissen der Cent-Pins nicht pruefbar: {e}"))
            return
    # PRE 96-99: die vier Kandidaten liegen im Centbereich.
    werte = {}
    for n in PIN_PRE_NUMMERN:
        pin = pins.get(("PRE", n))
        if not pin:
            continue
        werte[n] = _pin_preis(preise.get(int(pin["cardmarket_product_id"])))
    if werte:
        fehlend = sorted(n for n, v in werte.items() if v is None)
        bekannt = [v for v in werte.values() if v is not None]
        if fehlend:
            findings.append(("WARN", f"Cent-Pin PRE {', '.join(fehlend)}: kein Preis im "
                             f"Preisfuehrer — die Spanne der vier Kandidaten ist nicht belegbar"))
        elif max(bekannt) - min(bekannt) > PIN_CENT:
            findings.append((
                "WARN",
                f"Cent-Pins PRE 96-99: die vier Kandidaten liegen "
                f"{max(bekannt) - min(bekannt):.2f} EUR auseinander ({werte}). Die "
                f"Betreiberregel 'wenn nur Cent Betraege dann den guenstigeren' traegt "
                f"diese Zuordnung nicht mehr — neu entscheiden. Geschrieben wird hier nichts."))
    # MEP 83: der Pin zeigt auf das Produkt mit Markt, nicht auf das Einzelangebot.
    if not _pin_hat_handelsgeschichte(preise.get(894262)):
        findings.append((
            "WARN",
            "Pin MEP 83 (894262): traegt heute keine belastbare Preisgrundlage "
            "(kein low oder gleiche Durchschnitte) — die Begruendung des Pins neu pruefen."))
    if _pin_hat_handelsgeschichte(preise.get(903006)):
        findings.append((
            "WARN",
            "MEP 83: 903006 hat inzwischen eine echte Handelsgeschichte. Damit gibt es "
            "zwei belastbare Slowbro-Produkte in Erweiterung 6232 — die Wahl gehoert neu "
            "entschieden."))
    # MEP 4: bleibt offen, solange die beiden Kandidaten nicht UEBER MEHRERE
    # Kennzahlen im Centbereich liegen (eine Kennzahl allein war am 10.09.2026
    # eine Tageslaune).
    kandidaten = sorted(pid for pid, p in produkte.items()
                        if p.get("idExpansion") == PIN_EXP_MEP
                        and str(p.get("name", "")).startswith("Lunatone"))
    if len(kandidaten) == 2 and ("MEP", "4") not in pins:
        spannen = {}
        for feld in PIN_KENNZAHLEN:
            w = [(preise.get(pid) or {}).get(feld) for pid in kandidaten]
            if all(x not in (None, "") for x in w):
                spannen[feld] = abs(float(w[0]) - float(w[1]))
        if len(spannen) >= 2 and all(v <= PIN_CENT for v in spannen.values()):
            guenstiger = min(kandidaten, key=lambda k: _pin_preis(preise.get(k)) or 0)
            findings.append((
                "WARN",
                f"MEP 4: beide Lunatone-Kandidaten liegen ueber alle Kennzahlen im "
                f"Centbereich ({spannen}). Damit greift die Betreiberregel — Vorschlag "
                f"fuer data/cardmarket_mapping_manual.csv: MEP,4,{guenstiger},"
                f"betreiber-regel-cent. Geschrieben wird hier nichts."))
    elif ("MEP", "4") not in pins:
        findings.append(("WARN", f"MEP 4: in Erweiterung {PIN_EXP_MEP} stehen "
                         f"{len(kandidaten)} Lunatone-Produkte statt zwei — die Lage hat sich geaendert"))


def check_geteilte_produkt_ids(findings):
    """Zwei Karten auf einer Produkt-ID, obwohl Cardmarket beide fuehrt.

    check_verified_collisions() daneben faengt nur den Fall, dass BEIDE
    Zeilen 'live-verified' sind. Der haeufigere Fall ist ein anderer und
    rutschte bis zum 03.09.2026 durch: eine bestaetigte Zeile
    ('live-verified' oder 'manual-pin') und eine erratene
    ('priced-by-date', 'priced-by-all') teilen sich eine ID. Gemessen an
    diesem Tag: 93 Produkt-IDs an 186 Karten, davon 82 nach genau diesem
    Muster.

    NICHT JEDE TEILUNG IST EIN FEHLER. Fuer Paldean Tauros (SSP 18/39),
    Chikorita (MEP 46/69) und Deoxys (CRI 32/34) fuehrt Cardmarket in der
    Erweiterung nur EIN Produkt fuer beide Nummern — dann ist die
    gemeinsame ID richtig und wir haben nichts Besseres anzubieten.

    Trennbar ist eine Teilung erst, wenn Cardmarket unter derselben
    Metacard mindestens so viele Produkte fuehrt wie wir Kartennummern
    haben. Genau das wird hier geprueft, und nur das wird gemeldet.

    DER FALL, DER DIESE PRUEFUNG AUSGELOEST HAT: CRI 116 (Special Art
    Rare) und CRI 122 (Secret Rare) trugen beide 886515 und zeigten beide
    135,45 EUR. Cardmarket fuehrt fuer Mega Greninja ex in CRI vier
    Produkte; drei waren bestaetigt, 886509 (169,10 EUR) lag unbenutzt
    herum. Der Fehler war also nicht nur eine doppelte ID, sondern eine
    um 34 EUR falsche Zahl auf einer teuren Karte.
    """
    map_pfad = os.path.join(DATA, "cardmarket_id_mapping.csv")
    prod_pfad = os.path.join(DATA, "products_singles_6.json")
    if not (os.path.isfile(map_pfad) and os.path.isfile(prod_pfad)):
        return
    BESTAETIGT = ("live-verified", "card-text", "manual-pin")
    try:
        with open(prod_pfad, encoding="utf-8") as f:
            roh = json.load(f)
        produkte = roh.get("products") if isinstance(roh, dict) else roh
        nach_meta, pid_meta = {}, {}
        for p in (produkte or []):
            schluessel = (p.get("idExpansion"), p.get("idMetacard"))
            nach_meta.setdefault(schluessel, []).append(p)
            pid_meta[p.get("idProduct")] = schluessel

        preise = {}
        guide_pfad = os.path.join(DATA, "price_guide_6.json")
        if os.path.isfile(guide_pfad):
            with open(guide_pfad, encoding="utf-8") as f:
                for r in (json.load(f) or {}).get("priceGuides") or []:
                    preise[r.get("idProduct")] = r.get("trend")

        gruppen = {}
        with open(map_pfad, encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                pid = (r.get("cardmarket_product_id") or "").strip()
                if not pid.isdigit():
                    continue
                gruppen.setdefault(int(pid), []).append(r)
    except (OSError, ValueError, csv.Error) as e:
        findings.append(("WARN", f"Geteilte Produkt-IDs nicht pruefbar: {e}"))
        return

    # Formatgrenze wie in report_unverified_prices — nur legale Sets
    # rechtfertigen eine harte Meldung.
    ordnung, aeltestes = {}, ""
    try:
        with open(os.path.join(DATA, "sets.json"), encoding="utf-8") as f:
            ordnung = json.load(f) or {}
        with open(os.path.join(DATA, "format_window.json"), encoding="utf-8") as f:
            aeltestes = ((json.load(f) or {}).get("oldest_legal_set") or "").upper()
    except (OSError, ValueError):
        pass
    grenze = ordnung.get(aeltestes)

    def legal(zeile):
        if not grenze:
            return True
        return (ordnung.get((zeile.get("set") or "").strip().upper()) or 0) >= grenze

    # Ein Pin wirkt erst beim naechsten Lauf von cardmarket_id_mapper.py.
    # Bis dahin steht die Doppelbelegung weiter in der ausgelieferten
    # Datei. Sie deshalb zu verschweigen waere falsch, sie unveraendert
    # als CRITICAL zu melden aber auch — genauso trennt es
    # check_verified_collisions() daneben schon.
    gepinnt = _gepinnte_karten()
    # Ab welchem Betrag eine Doppelbelegung laut wird. Darunter ist sie
    # richtig gemeldet, aber nicht dringend: PRE 97/99 unterscheiden sich
    # um 0,03 EUR, CRI 116/122 um 34 EUR.
    SPUERBAR = 1.0
    # DIE CENT-REGEL DES BETREIBERS, ANGEWENDET STATT ABGEWARTET
    # (10.09.2026).
    #
    # Am 03.09.2026 hat der Betreiber entschieden: "wenn nur Cent
    # Betraege dann den guenstigeren". Diese Regel lag seither in
    # tests/python/test_cent_regel_zuordnung.py fest, aber sie wurde
    # jedes Mal VON HAND auf einen gemeldeten Fall angewandt. Der
    # naechste Fall waertete wieder darauf, dass jemand hinsieht.
    #
    # Jetzt sagt die Meldung selbst, ob die Regel greift, und nennt die
    # fertige Zeile fuer data/cardmarket_mapping_manual.csv. Sie
    # SCHREIBT nichts (CLAUDE.md: "Report, don't silently repair") —
    # eine Betreiberentscheidung gehoert in die Handdatei, nicht in
    # eine gebaute Zuordnung.
    #
    # "Nur Cent Betraege" heisst: JEDER Kandidat, der belegte wie die
    # freien, liegt unter einem Euro. Steht auch nur einer darueber,
    # ist der moegliche Fehler kein Centbetrag mehr und die Regel
    # schweigt — so wie bei MEP 4 (Lunastein), wo die beiden Kandidaten
    # rund 1,40 EUR auseinanderliegen.
    #
    # NACHGEMESSEN AM 10.09.2026, ueber alle 28 trennbaren
    # Doppelbelegungen des Bestands: KEINE EINZIGE liegt im
    # Centbereich. Die kleinste Spanne ist 0,65 EUR (SP 3/SP 73), die
    # zweitkleinste 1,64 EUR. Die Regel entscheidet heute also nichts
    # mehr — die vier Faelle, die sie entscheiden konnte, sind am
    # 03.09. entschieden worden. Sie steht hier fuer den naechsten Fall,
    # nicht fuer einen bestehenden.
    CENT_GRENZE = 1.0
    cent_entschieden = []
    trennbar_legal, trennbar_alt, trennbar_klein = [], [], []
    unteilbar, erledigt = 0, []
    for pid, zeilen in gruppen.items():
        if len(zeilen) < 2:
            continue
        schluessel = pid_meta.get(pid)
        if not schluessel:
            continue
        # Wie viele Kartennummern haengen insgesamt an dieser Metacard?
        nummern = {(z.get("set"), z.get("number")) for z in zeilen}
        verwandt = {p.get("idProduct") for p in nach_meta.get(schluessel, [])}
        if len(verwandt) < len(nummern):
            unteilbar += 1
            continue
        methoden = {(z.get("match_method") or "").split("(")[0] for z in zeilen}
        if not (methoden & set(BESTAETIGT)):
            continue          # zwei Ratewerte: das faengt report_unverified_prices
        frei = sorted(verwandt - {int((z.get("cardmarket_product_id") or 0)) for z in zeilen})
        spanne, groesste = "", 0.0
        werte = [preise.get(x) for x in frei if isinstance(preise.get(x), (int, float))]
        jetzt = preise.get(pid)
        if werte and isinstance(jetzt, (int, float)) and jetzt:
            groesste = max(abs(w - jetzt) for w in werte)
            spanne = f", unbenutzt daneben bis {groesste:.2f} EUR daneben"
        text = ("/".join(f"{z.get('set')} {z.get('number')}" for z in zeilen)
                + f" auf {pid}" + (f" (frei: {', '.join(str(x) for x in frei)}{spanne})" if frei else ""))
        # Genuegt EIN Pin: er nimmt der geratenen Zeile die fremde ID weg,
        # und damit ist die Teilung aufgeloest.
        if any(((z.get("set") or "").strip().upper(),
                (z.get("number") or "").strip()) in gepinnt
               and (z.get("match_method") or "").split("(")[0] not in BESTAETIGT
               for z in zeilen):
            erledigt.append(text)
            continue
        # Greift die Cent-Regel? Dafuer muessen ALLE Kandidaten unter
        # einem Euro liegen — der belegte Preis und jeder freie.
        #
        # JEDER Kandidat muss einen BEKANNTEN Preis haben. Ohne diese
        # Bedingung feuerte die Regel am 10.09.2026 auf UL 56/UL 57:
        # der belegte Preis lag im Centbereich, fuer die freie 902393
        # kannte die Preisdatei GAR KEINEN Wert — "nur Cent Betraege"
        # waere dort eine Behauptung ueber eine Zahl gewesen, die
        # niemand gesehen hat. Ein unbekannter Preis ist kein kleiner.
        alle_preise = [jetzt] + werte
        if (frei and werte and len(werte) == len(frei)
                and all(isinstance(w, (int, float)) for w in alle_preise)
                and all(abs(w) < CENT_GRENZE for w in alle_preise)):
            # Der guenstigere gewinnt: unter den freien IDs die mit dem
            # kleinsten Preis. Genannt wird die fertige Pin-Zeile.
            billigste = min(frei, key=lambda x: preise.get(x, float("inf")))
            offen = [z for z in zeilen
                     if (z.get("match_method") or "").split("(")[0] not in BESTAETIGT]
            wandert = offen[0] if offen else zeilen[-1]
            cent_entschieden.append(
                f"{text} -> Cent-Regel: "
                f"{wandert.get('set')},{wandert.get('number')},{billigste},"
                f"betreiber-regel-cent")
            continue
        if not any(legal(z) for z in zeilen):
            trennbar_alt.append(text)
        elif groesste >= SPUERBAR:
            trennbar_legal.append(text)
        else:
            # Dieselbe Doppelbelegung, aber im Centbereich. Als CRITICAL
            # gemeldet wuerde sie neben einem 34-EUR-Fehler stehen und
            # dessen Dringlichkeit verwaessern — die Hausregel gegen
            # absolute Schwellen gilt auch fuer die eigene Lautstaerke.
            trennbar_klein.append(text)

    if trennbar_legal:
        findings.append((
            "CRITICAL",
            f"{len(trennbar_legal)} Produkt-ID(s) sind an mehrere Karten aus "
            f"AKTUELL LEGALEN Sets vergeben, obwohl Cardmarket unter derselben "
            f"Metacard genug eigene Produkte fuehrt, um sie zu trennen: "
            + "; ".join(sorted(trennbar_legal)[:8])
            + (" …" if len(trennbar_legal) > 8 else "")
            + ". Beide Karten zeigen denselben Preis, und mindestens einer ist "
              "falsch. Die freie Produkt-ID daneben ist der Kandidat; belegbare "
              "Faelle gehoeren nach data/cardmarket_mapping_manual.csv."))
    if cent_entschieden:
        findings.append((
            "WARN",
            f"{len(cent_entschieden)} trennbare Doppelbelegung(en) liegen "
            f"VOLLSTAENDIG im Centbereich — dort entscheidet die Betreiberregel "
            f'vom 03.09.2026 ("wenn nur Cent Betraege dann den guenstigeren"). '
            f"Die fertigen Zeilen fuer data/cardmarket_mapping_manual.csv: "
            + "; ".join(sorted(cent_entschieden)[:8])
            + (" …" if len(cent_entschieden) > 8 else "")
            + ". Geschrieben wird hier nichts: eine Betreiberentscheidung "
              "gehoert in die Handdatei, nicht in eine gebaute Zuordnung."))
    if trennbar_klein:
        findings.append((
            "WARN",
            f"{len(trennbar_klein)} trennbare Doppelbelegung(en) in legalen Sets "
            f"bewegen weniger als {SPUERBAR:.2f} EUR: "
            + "; ".join(sorted(trennbar_klein)[:5])
            + (" …" if len(trennbar_klein) > 5 else "")
            + ". Richtig ist es trotzdem nicht — nur nicht dringend."))
    if trennbar_alt:
        findings.append((
            "WARN",
            f"{len(trennbar_alt)} weitere trennbare Doppelbelegung(en) betreffen "
            f"nur rotierte Sets: " + "; ".join(sorted(trennbar_alt)[:5])
            + (" …" if len(trennbar_alt) > 5 else "")
            + ". Nicht mehr legal, deshalb keine harte Meldung."))
    if erledigt:
        findings.append((
            "WARN",
            f"{len(erledigt)} trennbare Doppelbelegung(en) sind in "
            f"cardmarket_mapping_manual.csv bereits von Hand entschieden "
            f"({'; '.join(sorted(erledigt)[:5])}"
            f"{' …' if len(erledigt) > 5 else ''}). Der Pin wirkt beim naechsten "
            f"Lauf von cardmarket_id_mapper.py; verschwindet die Meldung danach "
            f"nicht, greift er nicht."))
    if unteilbar:
        findings.append((
            "INFO",
            f"{unteilbar} Doppelbelegung(en) sind KEIN Fehler: Cardmarket fuehrt "
            f"dort unter der Metacard weniger Produkte als wir Kartennummern "
            f"haben (z. B. Paldean Tauros SSP 18/39). Die gemeinsame ID ist dann "
            f"die richtige Antwort, nicht die bequeme."))


def check_kartentext_bericht(findings):
    """data/card_text_resolution.csv gegen die Menge, die sie beschreibt.

    Der Bericht listet je eine Zeile fuer jede Karte, deren
    mapping_status in price_data.csv 'unverified' ist — die entschiedenen
    UND die abgelehnten, weil die Abstentionen die Arbeitsliste des
    Live-Pruefers sind.

    Gemessen am 22.08.2026: der Bericht fuehrte 1314 Zeilen, die
    Grundmenge nur noch 1244. Die Differenz war KEIN Defekt — 91 Karten
    sind seit der letzten Erzeugung von 'unverified' auf 'collision'
    gewandert, 21 kamen dazu. Aber sie war auch nicht sichtbar: kein Lauf
    erzeugt diese Datei, sie wird von Hand angestossen und committet.
    Zwischen zwei Anstoessen driftet sie stumm von den Daten weg, die sie
    beschreibt, und wer sie liest, arbeitet eine veraltete Liste ab.

    Deshalb WARN und nicht CRITICAL: ein veralteter Bericht ist kein
    Datenverlust. Er ist nur eine Landkarte von gestern.
    """
    bericht = os.path.join(DATA, "card_text_resolution.csv")
    preise = os.path.join(DATA, "price_data.csv")
    if not os.path.isfile(bericht) or not os.path.isfile(preise):
        return
    try:
        with open(bericht, encoding="utf-8-sig") as f:
            zeilen = sum(1 for _ in csv.DictReader(f))
        with open(preise, encoding="utf-8-sig") as f:
            grundmenge = sum(
                1 for r in csv.DictReader(f)
                if (r.get("mapping_status") or "").strip() == "unverified")
    except (OSError, csv.Error) as e:
        findings.append(("WARN", f"card_text_resolution.csv ist unlesbar: {e}"))
        return
    if zeilen == grundmenge:
        return
    findings.append((
        "WARN",
        f"card_text_resolution.csv fuehrt {zeilen} Zeilen, price_data.csv "
        f"aber {grundmenge} Karten mit mapping_status 'unverified' "
        f"(Differenz {zeilen - grundmenge:+d}). Den Bericht erzeugt kein "
        f"Lauf — er wird von Hand angestossen. Neu erzeugen mit "
        f"'python3 scripts/resolve_by_card_text.py' (schreibt nur den "
        f"Bericht, aendert keine Zuordnung)."))


def kartentext_de_gefuellt():
    """Wie viele Zeilen in all_cards_database.csv deutschen Kartentext tragen.

    WARUM DIESE PRUEFUNG EXISTIERT
    ------------------------------
    Am 21.09.2026 wurde die Spalte `card_text_de` angelegt. Beim Audit der
    Wochenlauf-Kette kamen noch am selben Tag zwei Loecher ans Licht, die
    sie beim naechsten Dienstagslauf fuer ALLE 20.580 Zeilen geleert
    haetten: eine Feld-Weissliste in all_cards_scraper.load_existing_cards,
    die den neuen Namen nicht kannte, und ein Scraper, der nur an einen der
    beiden Datenorte schrieb. Beide sind behoben.

    Gegen einen VOLLSTAENDIGEN Verlust haette `tote_spalten()` angeschlagen
    — eine Spalte, die in jeder Zeile leer ist, ist dort ein CRITICAL.
    Gegen einen TEILVERLUST schlaegt nichts an: faellt kuenftig ein Set,
    eine Aera oder ein Abrufblock aus, sinkt die Zahl, und jede einzelne
    Datei bleibt formal gueltig. Genau so sahen auch die beiden Loecher von
    heute aus — kein Schritt meldete einen Fehler.

    `data/kartentext_stand.json` beantwortet die Frage nicht: der Lauf, der
    die Spalte leert, schreibt im selben Zug auch den Bericht neu. Ein
    Beleg, der sich mit dem Schaden mitbewegt, ist keiner.

    Die Richtung ist die Aussage: **verloren ist ein Fehler, Zuwachs
    nicht** (CLAUDE.md, 12.09.2026). Limitless uebersetzt laufend nach, die
    Zahl soll also steigen duerfen, ohne jemanden zu wecken.

    `None` heisst „keine Aussage moeglich" — Datei fehlt, Spalte fehlt oder
    unlesbar. Die fehlende Spalte meldet `check_schema` ueber den
    Consumer-Vertrag, der sie seit dem 21.09.2026 fuehrt.
    """
    pfad = os.path.join(DATA, "all_cards_database.csv")
    if not os.path.isfile(pfad):
        return None
    try:
        with open(pfad, encoding="utf-8-sig") as f:
            leser = csv.DictReader(f)
            if "card_text_de" not in (leser.fieldnames or []):
                return None
            return sum(1 for r in leser
                       if (r.get("card_text_de") or "").strip())
    except (OSError, csv.Error, ValueError):
        return None


def check_kartentext_de_verlust(findings, cur, base):
    """Grundlinienvergleich, kein absoluter Schwellwert.

    Eine feste Untergrenze waere hier dieselbe falsche Form wie `== 299`
    bei den Kaderlisten: sie muesste bei jedem Nachuebersetzen von Hand
    hochgezogen werden und stuende nach der dritten Woche auf einer Zahl,
    die niemand mehr begruendet.
    """
    if cur is None or base is None:
        return
    if cur < base:
        findings.append((
            "CRITICAL",
            f"all_cards_database.csv: deutscher Kartentext von {base} auf "
            f"{cur} Zeilen gefallen ({cur - base:+d}). Ein Verlust ist hier "
            f"immer ein Fehler — die Quelle uebersetzt nach, sie nimmt "
            f"nichts zurueck. Erster Verdacht: eine Feld-Weissliste oder "
            f"eine fieldnames-Liste, die 'card_text_de' nicht fuehrt "
            f"(backend/scrapers/all_cards_scraper.py), oder ein Lauf, der "
            f"nur an einen der beiden Datenorte geschrieben hat."))
    elif cur > base:
        findings.append((
            "INFO",
            f"all_cards_database.csv: deutscher Kartentext von {base} auf "
            f"{cur} Zeilen gewachsen ({cur - base:+d}) — kein Befund, "
            f"Zuwachs ist der Zielzustand."))


def check_champions_usage(findings, vorher=None):
    """Anteilslisten, die sich nicht auf 100 % addieren koennen.

    Ein Pokemon traegt genau EIN Item und hat genau EIN Wesen; die
    Anteile dieser Listen muessen sich auf rund 100 % summieren. Am
    20.08.2026 taten das acht Item-Listen nicht — sie kamen auf bis zu
    139,1 %, und in jeder stand an Position 6 exakt 53,9 % bei fuenf
    verschiedenen Items. Dazu sechs Wesens-Listen mit einer doppelten
    Zeile.

    Der Scraper faengt das inzwischen ab (scripts/scrape_champions_usage.py,
    pruefe_plausibel) und setzt den unmoeglichen Wert auf unbekannt. Diese
    Pruefung ist das Netz darunter: sie schlaegt an, wenn eine Liste die
    Grenze reisst, OHNE dass der Scraper sie markiert hat — dann hat sich
    die Quelle auf eine Art veraendert, die die Erkennung nicht kennt.
    """
    path = os.path.join(DATA, "champions_usage.json")
    if not os.path.exists(path):
        return
    try:
        with open(path, encoding="utf-8") as f:
            daten = json.load(f)
    except Exception as e:                                  # noqa: BLE001
        findings.append(("CRITICAL", f"champions_usage.json is unreadable: {e}"))
        return

    GRENZE = 105.0
    # Statuswertpunkte: 66 im Ganzen, 32 je Wert — dieselben Zahlen wie im
    # Rechner (js/app-side-quest-matchups.js: SP_BUDGET, SP_MAX) und im
    # Scraper. Sie kommen aus dem Spiel, nicht aus einer Schaetzung.
    SP_BUDGET, SP_MAX = 66, 32
    unmarkiert, trotz_marke, doppelt, spreads, markiert = [], [], [], [], 0
    for name, eintrag in (daten.get("pokemon") or {}).items():
        for fmt in ("doubles", "singles"):
            block = eintrag.get(fmt)
            if not isinstance(block, dict):
                continue
            if block.get("_warnungen"):
                markiert += 1
            for kat in ("held_item", "nature", "ability"):
                liste = block.get(kat) or []
                if not liste:
                    continue
                summe = sum(e.get("pct") or 0 for e in liste)
                if summe > GRENZE:
                    # Die Unterscheidung traegt die Stufe: OHNE Markierung
                    # hat die Erkennung des Scrapers die Form nicht erkannt
                    # (die Quelle hat sich veraendert) — das ist kritisch.
                    # MIT Markierung wusste er Bescheid und hat den einen
                    # Ausreisser genullt; wenn die Liste dann IMMER NOCH zu
                    # hoch ist, war es nicht ein Ausreisser, sondern die
                    # ganze Liste. Gemeldet, aber kein Notfall.
                    hat_genullt = any(e.get("pct") is None for e in liste)
                    (unmarkiert if not block.get("_warnungen")
                     else trotz_marke).append(
                        f"{name}/{fmt}/{kat} = {summe:.1f} %"
                        + (" (genullt)" if hat_genullt else ""))
                namen = [(e.get("name") or "").strip() for e in liste]
                if len(namen) != len(set(namen)):
                    doppelt.append(f"{name}/{fmt}/{kat}")
            # Doppelte Zeilen gibt es auch in Attacken- und
            # Mitstreiterlisten (25.08.2026: florges-red-flower und
            # musharna, beide doubles/move). Die Summe darf dort ueber
            # 100 % liegen, dieselbe Zeile zweimal nicht.
            for kat in ("move", "teammate"):
                namen = [(e.get("name") or "").strip() for e in (block.get(kat) or [])]
                if namen and len(namen) != len(set(namen)):
                    doppelt.append(f"{name}/{fmt}/{kat}")
            for sp in (block.get("stat_points") or []):
                werte = [w for w in (sp.get("points") or {}).values()
                         if isinstance(w, (int, float))]
                if werte and (sum(werte) > SP_BUDGET or any(w > SP_MAX for w in werte)):
                    spreads.append(f"{name}/{fmt}: {sp.get('evs')}")

    if unmarkiert:
        findings.append(("CRITICAL",
                         f"{len(unmarkiert)} champions usage list(s) sum to more than "
                         f"{GRENZE:.0f} % WITHOUT the scraper flagging them: "
                         f"{', '.join(unmarkiert[:8])}"
                         f"{' …' if len(unmarkiert) > 8 else ''} — a Pokémon holds one "
                         f"item and has one nature, so these shares cannot both be right. "
                         f"pruefe_plausibel() in scrape_champions_usage.py did not catch "
                         f"this shape; the source has changed."))
    if doppelt:
        findings.append(("WARN",
                         f"{len(doppelt)} champions usage list(s) carry the same row twice: "
                         f"{', '.join(doppelt[:8])}{' …' if len(doppelt) > 8 else ''}"))
    if trotz_marke:
        # KORRIGIERT 03.09.2026 (zweimal am selben Tag, beide Male aus
        # demselben Grund: die Meldung sagte nicht, was der Fall ist).
        #
        # Erstens stand hier "AFTER the scraper nulled its outlier" — das
        # beschrieb den falschen Zweig. pruefe_plausibel() nullt NUR, wenn
        # genau EIN Wert ausser der Reihe steht und sein Wegfall die Summe
        # rettet; sonst laesst es die Liste bewusst unveraendert. Von den
        # 22 gemeldeten Listen trug keine einen genullten Wert.
        #
        # Zweitens, und wichtiger: die Meldung nannte eine ABSOLUTE Zahl.
        # Der Fehler sitzt an der Quelle (vom Betreiber gegen weitere
        # Quellen gegengeprueft, 03.09.2026) und ist von hier aus nicht
        # heilbar. Eine Warnung, die jeden Tag dieselben 22 meldet, ohne
        # dass jemand etwas tun kann, ist genau die Sorte Dauerrauschen,
        # die dieses Repo an anderer Stelle schon abgeschafft hat
        # (CLAUDE.md: "Absolute quality thresholds produce noise here.
        # Detect *change* against a baseline instead.").
        #
        # Also: WARN nur, wenn die Zahl WAECHST — dann ist eine Liste neu
        # kaputtgegangen und die Quelle hat sich weiter verschlechtert.
        # Bleibt sie gleich oder faellt sie, ist das eine Beobachtung,
        # kein Handlungsbedarf: INFO mit Richtungsangabe, damit sichtbar
        # bleibt, ob sich die Fehler wieder legen.
        genullt = sum(1 for e in trotz_marke if "(genullt)" in e)
        jetzt = len(trotz_marke)
        frueher = (vorher or {}).get("champions_ueber_grenze")
        rumpf = (f"{jetzt} champions usage list(s) sum above {GRENZE:.0f} % and the "
                 f"scraper could NOT pin a single culprit (davon {genullt} mit bereits "
                 f"genulltem Wert). Entweder steht kein Wert ausser der Reihe, oder es "
                 f"kaemen zwei gleich gut in Frage; Raten waere schlimmer als die "
                 f"gemeldete Luecke. Die fuehrende Zeile — und damit Buildvorschlag und "
                 f"Schadensrechnung — bleibt korrekt, der Ueberschuss sitzt im "
                 f"Auslaeufer der Liste.")
        if frueher is None:
            findings.append(("INFO", rumpf + " Erste Messung; ab jetzt wird die "
                                             "Veraenderung beobachtet."))
        elif jetzt > frueher:
            findings.append((
                "WARN",
                f"{rumpf} NEU: zuletzt waren es {frueher}, jetzt {jetzt} "
                f"(+{jetzt - frueher}) — die Quelle hat sich weiter verschlechtert. "
                f"Betroffen: {', '.join(trotz_marke[:8])}"
                f"{' …' if len(trotz_marke) > 8 else ''}"))
        else:
            richtung = (f"unveraendert bei {jetzt}" if jetzt == frueher
                        else f"zurueck von {frueher} auf {jetzt} (-{frueher - jetzt})")
            findings.append(("INFO", f"{rumpf} Beobachtung: {richtung}."))

    if spreads:
        findings.append(("WARN",
                         f"{len(spreads)} champions stat spread(s) outside {SP_BUDGET} points "
                         f"total / {SP_MAX} per stat: {', '.join(spreads[:8])}"
                         f"{' …' if len(spreads) > 8 else ''} — the game does not allow these. "
                         f"Measured 25.08.2026: araquanid/doubles carried 173 attack points."))
    if markiert:
        findings.append(("INFO",
                         f"{markiert} champions usage block(s) carry a plausibility warning "
                         f"from the scraper. Wo ein einzelner Ausreisser eindeutig war, "
                         f"steht er auf unbekannt statt auf einer geratenen Zahl; wo nicht, "
                         f"ist die Liste unveraendert und nur vermerkt. Beides braucht zum "
                         f"Beheben die Quelle, nicht dieses Repo."))

    # Fuer die Baseline: nur diese eine Zahl, damit der naechste Lauf die
    # RICHTUNG kennt statt wieder nur den Stand.
    return len(trotz_marke)


def check_champions_namen(findings):
    """Loest jeder Nutzungs-Slug eine Spezies auf?

    js/champions-names.js uebersetzt den Nutzungs-Slug ("hisuian-zoroark")
    in den Showdown-Namen ("Zoroark-Hisui"). Das ist die Bruecke, ueber die
    ein selbstgebautes Team in die Speed-Leiter kommt: findet sie nichts,
    faellt das Pokémon dort STILL heraus (app-side-quest-play.js prueft
    `!spec || !spec.baseStats` und ueberspringt).

    Diese Pruefung stand bis zum 26.08.2026 in tests/unit/test-champions-
    names.js und damit im Deploy-Gate — als "alle 353 Slugs loesen auf".
    Am 26.08. um 14:12 UTC schrieb der Scraper 238 Eintraege (die Quelle hat
    rund 115 Zierformen zurueckgezogen), und die Auslieferung stand still,
    obwohl an der Aufloesung nichts kaputt war. Genau der Fehler, den PR
    #516 einen Tag vorher fuer die Plausibilitaetspruefungen behoben hat.

    Die Pruefung ist trotzdem gut: derselbe Lauf brachte 'fan-rotom' neu
    mit, und das loeste tatsaechlich nicht auf. Sie gehoert nur hierher —
    melden, nicht sperren.

    Ausgefuehrt wird die JS-Regel selbst, nicht eine Kopie davon in Python:
    zwei Implementierungen derselben Namensregeln waeren zwei Wahrheiten.
    Fehlt node, meldet die Pruefung das ehrlich, statt stumm zu bestehen.
    """
    import subprocess  # noqa: PLC0415

    usage = os.path.join(DATA, "champions_usage.json")
    dex = os.path.join(DATA, "pokemon_battle_data.json")
    modul = os.path.join(ROOT, "js", "champions-names.js")
    for pfad in (usage, dex, modul):
        if not os.path.exists(pfad):
            findings.append(("WARN",
                             f"champions name check skipped: {os.path.relpath(pfad, ROOT)} fehlt"))
            return

    skript = r"""
const fs = require('fs'), vm = require('vm');
const sb = { window: {} };
vm.createContext(sb);
vm.runInContext(fs.readFileSync(process.argv[1], 'utf8'), sb);
const CN = sb.window.ChampionsNames;
const DEX = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const slugs = Object.keys(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).pokemon || {});
const offen = slugs.filter(s => {
    const n = CN.zuShowdown(s, DEX);
    return !n || !DEX[n] || !DEX[n].baseStats;
});
console.log(JSON.stringify({ gesamt: slugs.length, offen: offen }));
"""
    try:
        out = subprocess.run(["node", "-e", skript, "--", modul, dex, usage],
                             cwd=ROOT, capture_output=True, text=True, timeout=60)
    except FileNotFoundError:
        findings.append(("WARN",
                         "champions name check skipped: node ist hier nicht verfuegbar"))
        return
    except Exception as e:                                  # noqa: BLE001
        findings.append(("WARN", f"champions name check failed to run: {e}"))
        return

    if out.returncode != 0:
        findings.append(("WARN",
                         "champions name check failed: "
                         + (out.stderr or "").strip().splitlines()[-1:][0][:200]))
        return

    try:
        res = json.loads((out.stdout or "").strip().splitlines()[-1])
    except Exception as e:                                  # noqa: BLE001
        findings.append(("WARN", f"champions name check gave no readable answer: {e}"))
        return

    offen = res.get("offen") or []
    gesamt = res.get("gesamt") or 0
    if not gesamt:
        findings.append(("WARN", "champions_usage.json fuehrt kein einziges Pokémon"))
        return
    if offen:
        findings.append(("WARN",
                         f"{len(offen)} of {gesamt} champions usage slug(s) resolve to no "
                         f"species with base stats — a team built from them loses those "
                         f"Pokémon from the speed ladder without saying so: "
                         + ", ".join(offen[:12])
                         + (" …" if len(offen) > 12 else "")))


def check_champions_freshness(findings):
    """Der stille Stillstand der In-Game-Nutzung.

    champions_usage.json wird von champions-usage-refresh.yml geschrieben.
    Gemessen am 21.08.2026 stand die Datei seit dem 17.07.2026 unveraendert —
    championsbattledata.com drosselt den Bulk-Scrape aus CI-IPs — waehrend das
    Side-Quest-Panel die Zahlen weiter als "Saison: Current" zeigte. 35 Tage
    alt, als aktuell beschriftet.

    Der Workflow-Kommentar versprach "data_guardian escalates once it passes
    its freshness budget". Dieses Budget gab es nicht: champions_usage.json
    stand in keiner der beiden Frische-Listen. Hier ist es.

    Warum nicht ueber das Git-Datum wie check_freshness(): die Datei wird auch
    von Aenderungen angefasst, die nichts mit dem Scrape zu tun haben (am
    21.08. etwa von der Plausibilitaetskorrektur aus Gruppe 3). Danach sieht
    sie frisch aus, obwohl der Scrape steht. Nur der Scraper selbst weiss, wann
    er zuletzt wirklich Daten geholt hat — deshalb _meta.scraped_at.

    WARN statt CRITICAL: der Job stirbt nicht, er committet nur nichts, und
    eine gedrosselte Fremdquelle ist ein Datenlauf-Thema, kein Repo-Fehler.
    Sichtbar altern soll sie trotzdem.
    """
    path = os.path.join(DATA, "champions_usage.json")
    if not os.path.exists(path):
        return
    try:
        with open(path, encoding="utf-8") as f:
            meta = (json.load(f) or {}).get("_meta") or {}
    except Exception as e:                                  # noqa: BLE001
        findings.append(("CRITICAL", f"champions_usage.json is unreadable: {e}"))
        return

    roh = meta.get("scraped_at")
    if not roh:
        findings.append(("INFO",
                         "champions_usage.json traegt noch kein _meta.scraped_at — "
                         "das Feld entsteht erst beim naechsten ERFOLGREICHEN Lauf von "
                         "scrape_champions_usage.py. Bis dahin laesst sich die Frische "
                         "nicht pruefen, und die Seite schreibt ehrlich 'Stand unbekannt'."))
        return

    try:
        stand = dt.datetime.fromisoformat(roh)
    except ValueError:
        findings.append(("WARN",
                         f"champions_usage.json: _meta.scraped_at ist kein lesbares "
                         f"Datum ({roh!r})"))
        return
    if stand.tzinfo is None:
        stand = stand.replace(tzinfo=dt.timezone.utc)
    alter = (dt.datetime.now(dt.timezone.utc) - stand).days

    MAX_ALTER = 7  # der Job laeuft taeglich; eine Woche ist grosszuegig
    if alter > MAX_ALTER:
        findings.append(("WARN",
                         f"champions_usage.json wurde zuletzt vor {alter} Tagen wirklich "
                         f"gescrapt (erwartet <= {MAX_ALTER}, Job champions-usage-refresh.yml "
                         f"laeuft taeglich). Der Scrape-Step wird bei Drosselung zwar rot, "
                         f"committet aber nichts — die Zahlen altern still weiter. Das "
                         f"Side-Quest-Panel weist den Stand aus, die Quelle braucht "
                         f"trotzdem einen Blick."))


def report_unverified_prices(findings):
    """Standing worklist: which unverified mappings actually matter.

    Not a threshold check — a progress report. Prices whose product
    identity is unproven are flagged in the UI, and this names the ones
    where a wrong product costs real money, so they can be pinned by hand
    (data/cardmarket_mapping_manual.csv) instead of waiting for the
    fingerprint to become decidable."""
    path = os.path.join(DATA, "price_data.csv")
    if not os.path.exists(path):
        return
    rows = read_csv(path)
    unver = [r for r in rows if col(r, "mapping_status") == "unverified"]
    if not rows or not unver:
        return

    def eur(v):
        v = (v or "").replace("€", "").replace(".", "").replace(",", ".").strip()
        try:
            return float(v)
        except ValueError:
            return 0.0

    # Nach Format trennen (Regel des Betreibers, 03.09.2026): eine
    # unbestaetigte Zuordnung an einer ROTIERTEN Karte kostet niemanden
    # etwas — die Karte ist nicht mehr legal, den Preis sieht kaum
    # jemand. Die Gesamtzahl vermischte beides und war deshalb als
    # Kennzahl unbrauchbar: am 03.09.2026 waren es 1213 Zeilen, davon
    # 1108 (91 %) in rotierten Sets. Eine Meldung, deren Zahl zu 91 %
    # aus Irrelevantem besteht, wird ueberblaettert — zu Recht.
    #
    # Die Grenze kommt aus format_window.json, nicht aus einer Liste
    # hier: sonst zeigt sie nach der naechsten Rotation auf das
    # vorletzte Format.
    ordnung, aeltestes = {}, ""
    try:
        with open(os.path.join(DATA, "sets.json"), encoding="utf-8") as f:
            ordnung = json.load(f) or {}
        with open(os.path.join(DATA, "format_window.json"), encoding="utf-8") as f:
            aeltestes = ((json.load(f) or {}).get("oldest_legal_set") or "").upper()
    except (OSError, ValueError):
        pass
    grenze = ordnung.get(aeltestes)

    def legal(r):
        # Ohne brauchbare Grenze lieber alles melden als still nichts.
        if not grenze:
            return True
        return (ordnung.get((col(r, "set") or "").strip().upper()) or 0) >= grenze

    im_format = [r for r in unver if legal(r)]
    rotiert = len(unver) - len(im_format)

    pricey = sorted(im_format, key=lambda r: -eur(col(r, "eur_price")))
    over5 = [r for r in pricey if eur(col(r, "eur_price")) > 5]
    if im_format:
        umfang = (f"in AKTUELL LEGALEN Sets (>= {aeltestes})" if grenze
                  else "mit unbestaetigter Zuordnung (Formatgrenze nicht lesbar, "
                       "deshalb ungefiltert)")
        findings.append(("WARN",
                         f"{len(im_format)} Preiszeilen {umfang} haben eine "
                         f"unbestaetigte Produktzuordnung, {len(over5)} davon "
                         f"ueber 5 EUR. Top: "
                         + ", ".join(f"{col(r, 'set')} {col(r, 'number')} "
                                     f"{col(r, 'eur_price')}" for r in pricey[:5])))
    if rotiert:
        findings.append(("INFO",
                         f"{rotiert} weitere unbestaetigte Zuordnungen betreffen "
                         f"rotierte Sets ({len(unver)}/{len(rows)} Zeilen insgesamt). "
                         f"Nicht mehr legal, deshalb keine Warnung — die Zahl steht "
                         f"hier nur, damit sie nicht als Zuwachs missverstanden wird."))


def check_price_integrity(findings, cur, base):
    if not base:
        return
    prev_prices = base.get('nonempty_eur_price', 0)
    if prev_prices and cur['nonempty_eur_price'] < prev_prices * 0.98:
        findings.append(("CRITICAL",
                         f"filled eur_price values dropped {prev_prices} -> "
                         f"{cur['nonempty_eur_price']} — a merge/mapping change is "
                         f"silently blanking prices"))
    base_methods = base.get('match_methods', {})
    for fam in set(cur['match_methods']) | set(base_methods):
        a, b = base_methods.get(fam, 0), cur['match_methods'].get(fam, 0)
        if a and abs(b - a) > max(50, a * 0.05):
            findings.append(("WARN",
                             f"mapping method '{fam}' count moved {a} -> {b} — "
                             f"verify the mapper change is intentional"))
    prev_dupes = base.get('duplicate_idproducts')
    if prev_dupes is not None and cur['duplicate_idproducts'] > prev_dupes:
        findings.append(("WARN",
                         f"idProduct assigned to multiple prints: "
                         f"{prev_dupes} -> {cur['duplicate_idproducts']} rows — "
                         f"two of our cards now claim the same product"))


def check_shrink(findings, rows, base_rows):
    for fn, n in sorted(rows.items()):
        prev = base_rows.get(fn)
        if not prev:
            continue
        if n < prev * (1 - SHRINK_PCT / 100.0):
            findings.append(("CRITICAL",
                             f"data/{fn} shrank {prev} -> {n} rows "
                             f"({100.0*(prev-n)/prev:.0f}% fewer) — upstream fetch likely failed"))


def check_champions_teams(findings, vorher):
    """Der Bestand an Champions-Replica-Teams darf nicht wegbroeckeln.

    data/champions_replica_teams.json entsteht taeglich aus
    champions-replica-scrape.yml. Die Zahl schwankt von Natur aus — die
    Quelle ist ein Fremdserver, und der Scraper ist ausdruecklich fail-soft.
    Sie darf aber nicht ueber Tage in eine Richtung laufen:

        19.08.  96 Teams
        20.08.  73
        21.08.  66
        22.08.  62
        25.08.  60  (Scrape 04:15 UTC)
        25.08.  46  (Weekly Full Update 06:22 UTC)

    Zwei getrennte Beobachtungen stecken darin. Erstens der Trend nach
    unten — das sieht nach Drosselung aus, so wie CLAUDE.md sie fuer
    play.pokemon.com beschreibt. Zweitens schreibt der WOECHENTLICHE Lauf
    regelmaessig eine duennere Datei als der taegliche Scrape wenige
    Stunden davor (46 gegen 60 am 25.08., 48 gegen 62 am 22.08., 53 gegen
    66 am 21.08.) und ueberschreibt damit den besseren Stand.

    Diese Pruefung stand vorher als feste Untergrenze (`> 50`) in
    tests/unit/test-side-quest-usage.js. Dort war sie am falschen Platz: der
    Test haengt im Deploy-Gate, also hat ein Datenrueckgang der Fremdquelle
    die gesamte Auslieferung angehalten — inklusive der Preisdaten, die
    voellig in Ordnung waren. Melden ja, blockieren nein.

    Gegen die Grundlinie, nicht gegen eine feste Zahl: wie viele Teams es
    gibt, entscheidet die Quelle, nicht dieses Skript.
    """
    pfad = os.path.join(DATA, "champions_replica_teams.json")
    if not os.path.isfile(pfad):
        return None
    try:
        with open(pfad, encoding="utf-8") as f:
            jetzt = len((json.load(f) or {}).get("teams") or [])
    except Exception as e:                                  # noqa: BLE001
        findings.append(("CRITICAL", f"champions_replica_teams.json nicht lesbar: {e}"))
        return None

    if jetzt == 0:
        findings.append(("CRITICAL",
                         "champions_replica_teams.json enthaelt 0 Teams — der Scrape hat "
                         "nichts geliefert und der fail-soft-Rueckfall hat nicht gegriffen."))
        return jetzt

    if not vorher:
        return jetzt

    if jetzt < vorher * 0.80:
        findings.append(("WARN",
                         f"champions_replica_teams.json: {vorher} -> {jetzt} Teams "
                         f"({100.0*(vorher-jetzt)/vorher:.0f} % weniger). Der Scraper ist "
                         f"fail-soft, ein Rueckgang ist also kein Absturz, sondern meist "
                         f"eine gedrosselte Quelle. Faellt die Zahl mehrere Laeufe "
                         f"hintereinander, holt der Scrape die Teams nicht mehr — dann "
                         f"hilft kein Neustart, sondern langsamer abrufen."))
    return jetzt


def check_jp_setbestand(findings):
    """Ein Set-Code darf aus der japanischen Datenbank nicht verschwinden.

    Die Zeilenzahl allein reicht nicht: ein Lauf, der M5 verliert und
    dafuer 90 neue Promos bringt, sieht in der Summe gesund aus. Der
    Bestand ist aber je Set zu betrachten — ein verschwundener Set-Code
    heisst, dass der Schreibweg wieder ersetzt statt zusammengelegt hat.

    Gegen die Grundlinie, nicht gegen eine feste Liste: welche Sets es
    gibt, entscheidet die Rotation, nicht dieses Skript.
    """
    pfad = os.path.join(DATA, "japanese_cards_database.csv")
    if not os.path.isfile(pfad):
        findings.append(("CRITICAL", "japanese_cards_database.csv fehlt."))
        return {}
    try:
        zeilen = read_csv(pfad)
    except Exception as e:  # noqa: BLE001
        findings.append(("CRITICAL", f"japanese_cards_database.csv nicht lesbar: {e}"))
        return {}
    je_set = collections.Counter(col(z, "set") for z in zeilen if col(z, "set"))
    return dict(je_set)


def check_jp_setbestand_vergleich(findings, jetzt, vorher):
    if not vorher:
        return
    verschwunden = sorted(set(vorher) - set(jetzt))
    if verschwunden:
        findings.append((
            "CRITICAL",
            "japanese_cards_database.csv hat Set-Code(s) verloren: "
            + ", ".join(f"{s} ({vorher[s]} Zeilen)" for s in verschwunden)
            + ". Der Scraper holt je Lauf nur das neueste Set — verschwindet "
              "ein aelteres, hat der Schreibweg ersetzt statt zusammengelegt."))
    geschrumpft = [
        f"{s}: {vorher[s]} → {jetzt[s]}"
        for s in sorted(set(vorher) & set(jetzt))
        if jetzt[s] < vorher[s] * 0.9
    ]
    if geschrumpft:
        findings.append((
            "WARN",
            "japanische Sets mit deutlich weniger Karten als zuvor: "
            + "; ".join(geschrumpft)))


def check_proxy_frische(findings):
    """S17 — die Proxy-URL-Karte altert unsichtbar.

    data/pokemonproxies_url_map.json ist die einzige Moeglichkeit, an
    die Bilder der japanischen Karten zu kommen: die CDN-URLs tragen
    einen Vite-Hash, der sich bei jedem Deploy der Fremdseite aendert.
    Wird die Karte nicht nachgezogen, zeigen die Kartenbilder ins
    Leere — sichtbar erst im Browser, nicht in der Datei.

    Wie bei champions_usage.json ueber `_meta.scraped_at` und nicht
    ueber das Git-Datum: die Datei wird auch von Aenderungen angefasst,
    die nichts mit dem Scrape zu tun haben, und sieht danach frisch aus.
    """
    path = os.path.join(DATA, "pokemonproxies_url_map.json")
    if not os.path.exists(path):
        return
    try:
        with open(path, encoding="utf-8") as f:
            daten = json.load(f) or {}
    except Exception as e:                                  # noqa: BLE001
        findings.append(("CRITICAL", f"pokemonproxies_url_map.json ist nicht lesbar: {e}"))
        return
    meta = daten.get("_meta") or {}
    roh = meta.get("scraped_at")
    if not roh:
        findings.append(("WARN",
                         "pokemonproxies_url_map.json traegt kein _meta.scraped_at — "
                         "die Frische der Kartenbild-URLs laesst sich nicht pruefen."))
        return
    try:
        stand = dt.datetime.fromisoformat(roh.replace("Z", "+00:00"))
    except ValueError:
        findings.append(("WARN",
                         f"pokemonproxies_url_map.json: _meta.scraped_at ist kein "
                         f"lesbares Datum ({roh!r})"))
        return
    if stand.tzinfo is None:
        stand = stand.replace(tzinfo=dt.timezone.utc)
    alter = (dt.datetime.now(dt.timezone.utc) - stand).days

    MAX_ALTER = 10   # der Scraper laeuft im Wochenlauf; zehn Tage decken
                     # einen ausgefallenen Lauf ab, zwei nicht mehr.
    if alter > MAX_ALTER:
        findings.append((
            "WARN",
            f"pokemonproxies_url_map.json wurde zuletzt vor {alter} Tagen "
            f"gescrapt (erwartet <= {MAX_ALTER}). Die URLs tragen einen "
            f"Inhalts-Hash der Fremdseite: veraltet heisst hier nicht "
            f"'aelter', sondern 'zeigt ins Leere'. "
            f"{meta.get('entry_count', '?')} Eintraege, Sets: "
            f"{', '.join(sorted((meta.get('set_breakdown') or {}).keys())) or '—'}."))


def check_pocket_frische(findings):
    """S-POCKET — der Pocket-Bereich altert, und niemand sagt es vorher.

    BEFUND 22.09.2026: data/pocket_tierlist.json stand in keiner
    automatischen Frischepruefung; der einzige Alarm war ein Banner im
    Browser. Damals kam die Datei von Game8 und wurde von Hand geerntet.

    SEIT 29.09.2026 kommt sie taeglich aus Limitless
    (scripts/scrape_pocket_limitless.py, pocket-tierlist.yml). Ist sie
    drei Tage alt, ist der Lauf zweimal ausgefallen. Rot faerbt den
    Ablauf die Laufkontrolle in data-guardian.yml; dieser Waechter sagt,
    was das fuer die DATEN heisst — dieselbe Schwelle wie im Browser.

    Gemeldet wird, nicht gesperrt.
    """
    path = os.path.join(DATA, "pocket_tierlist.json")
    if not os.path.exists(path):
        return
    try:
        with open(path, encoding="utf-8") as f:
            daten = json.load(f) or {}
    except Exception as e:                                  # noqa: BLE001
        findings.append(("CRITICAL", f"pocket_tierlist.json ist nicht lesbar: {e}"))
        return
    roh = (daten.get("_meta") or {}).get("abgerufen")
    if not roh:
        findings.append(("WARN",
                         "pocket_tierlist.json traegt kein _meta.abgerufen — "
                         "dann laesst sich ihr Alter nirgends pruefen, auch "
                         "nicht im Browser."))
        return
    try:
        stand = dt.datetime.fromisoformat(str(roh).replace("Z", "+00:00"))
    except ValueError:
        findings.append(("WARN",
                         f"pocket_tierlist.json: _meta.abgerufen ist kein "
                         f"lesbares Datum ({roh!r})"))
        return
    if stand.tzinfo is None:
        stand = stand.replace(tzinfo=dt.timezone.utc)
    alter = (dt.datetime.now(dt.timezone.utc) - stand).days

    # Dieselbe Schwelle UND derselbe Vergleich, die js/ds-pocket.js dem
    # Besucher anzeigt: dort steht `tage >= PLAUSIBEL_TAGE`.
    #
    # ABNAHMEBEFUND 22.09.2026: hier stand `>`. Genau einen Tag lang —
    # bei exakt 28 — sah der Besucher die Warnung und der Waechter
    # schwieg. Das ist das Gegenteil dessen, was die Meldung darunter
    # verspricht.
    PLAUSIBEL_TAGE = 3
    if alter >= PLAUSIBEL_TAGE:
        findings.append((
            "WARN",
            f"pocket_tierlist.json ist {alter} Tage alt (Schwelle "
            f"{PLAUSIBEL_TAGE}, dieselbe wie das Banner im Browser). Der "
            f"Lauf pocket-tierlist.yml ist taeglich — die Datei so alt heisst, "
            f"er ist mehrfach ausgefallen oder hat nicht gepusht. Ab hier "
            f"sieht der Besucher die Warnung; besser ist, sie vorher hier "
            f"zu lesen."))


def check_proxy_karte_gegen_bestand(findings):
    """S17b — zeigen die Kartendateien auf Proxy-URLs, die die Karte
    gar nicht mehr kennt?

    Befund 03.09.2026. pokemonproxies.com hatte das Set M5 komplett
    abgeraeumt. Die URL-Karte trug die 79 alten Adressen weiter, und
    all_cards_merged.{json,csv} sowie cards_chunk_standard.json trugen
    sie mit — auf der Seite standen 79 kaputte Kartenbilder. Auffallen
    konnte das nur im Browser: die Dateien selbst waren in sich
    schluessig.

    Diese Pruefung braucht kein Netz. Sie haelt die ausgelieferten
    Kartendateien gegen die Karte, aus der ihre Proxy-URLs stammen:

      * URL in der Kartendatei, aber nicht in der Karte  -> die Karte
        wurde nachgezogen, prepare_card_data.py aber nicht. Genau die
        Luecke, durch die tote Bilder ueberleben.

    Umgekehrt ist harmlos: die Karte darf mehr kennen, als gerade
    gebraucht wird.
    """
    kartenpfad = os.path.join(DATA, "pokemonproxies_url_map.json")
    if not os.path.exists(kartenpfad):
        return
    try:
        with open(kartenpfad, encoding="utf-8") as f:
            bekannt = set(((json.load(f) or {}).get("urls") or {}).values())
    except Exception:                                       # noqa: BLE001
        return          # Lesbarkeit meldet bereits check_proxy_frische

    muster = re.compile(r"https?://[^\s\"',]*pokemonproxies\.com/[^\s\"',]+")
    for name in ("all_cards_merged.json", "all_cards_merged.csv",
                 "cards_chunk_standard.json"):
        pfad = os.path.join(DATA, name)
        if not os.path.exists(pfad):
            continue
        try:
            with open(pfad, encoding="utf-8") as f:
                inhalt = f.read()
        except Exception:                                   # noqa: BLE001
            continue
        verwaist = {u for u in muster.findall(inhalt) if u not in bekannt}
        if verwaist:
            beispiel = sorted(verwaist)[:3]
            findings.append((
                "CRITICAL",
                f"{name}: {len(verwaist)} Proxy-Bild-URLs stehen nicht "
                f"(mehr) in pokemonproxies_url_map.json. Die Karte wurde "
                f"nachgezogen, die Kartendatei nicht — diese Bilder zeigen "
                f"ins Leere. Abhilfe: backend/core/prepare_card_data.py "
                f"laufen lassen. Beispiele: {', '.join(beispiel)}"))


def check_uebersicht_gegen_chunks(findings):
    """S20 — die Turnieruebersicht gegen die Chunkdateien halten.

    data/tournament_cards_data_overview.csv fuehrt je Turnier eine
    Zeile mit `total_cards`. Die eigentlichen Kartenzeilen liegen in
    tournament_cards_data_cards_<FORMAT>.csv. Bis 21.08.2026 hat
    niemand die beiden gegeneinander gehalten — und genau dort standen
    drei Abweichungen: zwei Turniere ohne Format (540, 518) und eine
    Dublette (539) mit einem `total_cards`, das in keiner Datei
    vorkam.

    Bewusst nur melden, nie korrigieren: welche der beiden Seiten recht
    hat, entscheidet die Quelle, nicht dieses Skript (CLAUDE.md,
    "Report, don't silently repair").
    """
    pfad = os.path.join(DATA, "tournament_cards_data_overview.csv")
    if not os.path.isfile(pfad):
        return
    try:
        with open(pfad, encoding="utf-8-sig", newline="") as f:
            zeilen = list(csv.DictReader(f, delimiter=";"))
    except Exception as e:  # noqa: BLE001
        findings.append(("WARN", f"tournament_cards_data_overview.csv nicht lesbar: {e}"))
        return

    # (a) Eindeutigkeit der tournament_id
    gesehen = {}
    for z in zeilen:
        tid = col(z, "tournament_id")
        if not tid:
            continue
        gesehen.setdefault(tid, []).append(z)
    doppelt = {t: v for t, v in gesehen.items() if len(v) > 1}
    if doppelt:
        findings.append((
            "CRITICAL",
            "tournament_cards_data_overview.csv fuehrt "
            f"{len(doppelt)} Turnier-ID(s) mehrfach: "
            + ", ".join(sorted(doppelt)[:8])
            + ". Eine ID steht fuer genau ein Turnier — welche der Zeilen "
              "stimmt, muss ein Mensch entscheiden."))

    # (b) total_cards gegen die tatsaechlichen Chunkzeilen
    chunk_zaehler = {}
    for datei in sorted(glob.glob(os.path.join(DATA, "tournament_cards_data_cards_*.csv"))):
        meta = os.path.basename(datei)[len("tournament_cards_data_cards_"):-len(".csv")]
        try:
            with open(datei, encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f, delimiter=";"):
                    tid = (row.get("tournament_id") or "").strip()
                    if tid:
                        chunk_zaehler[(meta, tid)] = chunk_zaehler.get((meta, tid), 0) + 1
        except Exception:  # noqa: BLE001
            continue
    je_turnier = {}
    for (meta, tid), n in chunk_zaehler.items():
        je_turnier.setdefault(tid, {})[meta] = n

    abweichungen = []
    ohne_chunk = []
    for tid, gruppe in sorted(gesehen.items()):
        z = gruppe[0]
        if col(z, "status") and col(z, "status") != "success":
            continue
        gemeldet_roh = col(z, "total_cards")
        try:
            gemeldet = int(float(gemeldet_roh.replace(",", ".")))
        except (ValueError, AttributeError):
            continue
        treffer = je_turnier.get(tid) or {}
        tatsaechlich = sum(treffer.values())
        if not treffer:
            if gemeldet > 0:
                # Das Datum mitschreiben: 443 und 444 sind die Thailand-
                # und die Japan-Championships von MAI 2024, gepruefen am
                # 22.08.2026 an der Quelle. Ihre Kartendaten stammen aus
                # der Zeit vor der Chunk-Aufteilung und liegen in keiner
                # der heutigen Dateien. Ohne das Datum in der Meldung
                # wird dieser Befund alle paar Wochen neu untersucht.
                datum = col(z, "tournament_date") or "?"
                ohne_chunk.append(f"{tid} vom {datum} (Uebersicht: {gemeldet})")
            continue
        if tatsaechlich != gemeldet:
            abweichungen.append(
                f"{tid}: Uebersicht {gemeldet}, Chunk "
                f"{tatsaechlich} ({'+'.join(sorted(treffer))})")

    if abweichungen:
        findings.append((
            "WARN",
            f"{len(abweichungen)} Turnier(e) mit abweichender Kartenzahl "
            f"zwischen Uebersicht und Chunkdatei: "
            + "; ".join(abweichungen[:6])
            + ("; …" if len(abweichungen) > 6 else "")))
    if ohne_chunk:
        findings.append((
            "WARN",
            f"{len(ohne_chunk)} Turnier(e) stehen in der Uebersicht, aber in "
            f"keiner Chunkdatei (bei Turnieren von vor der Chunk-Aufteilung "
            f"ist das erwartbar, nicht reparierbar und kein Datenverlust): " + ", ".join(ohne_chunk[:8])
            + ("; …" if len(ohne_chunk) > 8 else "")))


# Dateien, die KEINE Consumer sind, aber vom Frontend namentlich gelesen werden.
# Damit greift die Tote-Spalten-Pruefung auch dort.
#
# BEFUND (Agententeam C, 06.09.2026): `tote_spalten()` schleifte nur ueber
# CONSUMERS — sechs Dateien. Gemessen an diesem Tag, alles unsichtbar fuer den
# Waechter:
#
#   tournament_decklists_per_player.csv  `type`      30.459 / 30.459 leer (100 %)
#   labs_tournament_matchups.csv         `vs_wins`   46.120 / 47.896 leer (96,3 %)
#
# Die `type`-Luecke ist im Frontend schon verbandet
# (js/deck-builder-consistency.js:1490 beschreibt sie im Klartext: alle 60 Karten
# als Pokemon eingestuft), die Quelle ist es nicht.
FRONTEND_PFLICHTSPALTEN = {
    "tournament_decklists_per_player.csv": [
        "tournament_name", "player_name", "place", "card_name", "count", "type",
    ],
    "labs_tournament_matchups.csv": [
        "my_deck_name", "opponent_deck_name", "vs_win_pct",
    ],
    "player_continuity.csv": [
        "tournament_id", "place", "player_name", "deck_archetype",
    ],
}

# Spalten, von denen wir WISSEN, dass sie leer sind, samt Grund und Messung.
# Sie werden nicht stillschweigend in die Grundlinie geschrieben — dann waeren
# sie vergessen — sondern bei JEDEM Lauf als WARN gemeldet. Erst wenn eine NEUE
# Spalte leerlaeuft, wird daraus ein CRITICAL.
#
# Dieselbe Bauart wie bei den vier leeren City-League-Dateien: bekannter Zustand,
# trotzdem sichtbar, aber nicht als Alarm.
BEKANNT_LEER = {
    # Leer, und das ist der Zielzustand.
    #
    # Bis zum 06.09.2026 stand hier `tournament_decklists_per_player.csv:
    # type` — 30.459 von 30.459 Zeilen ohne Kartentyp, weil der Extraktor
    # das Feld nie zurueckgab. Behoben in zwei Schritten: der Extraktor
    # liefert den Typ jetzt ueber (set, number), und
    # scripts/fuelle_kartentyp.py hat den Bestand nachgezogen.
    #
    # Der Eintrag wurde entfernt, nicht umformuliert. Eine als "bekannt
    # leer" gefuehrte Spalte, die wieder Werte traegt, ist eine Luege im
    # Waechter — tests/python/test_herzschlag.py haelt das fest. Und
    # solange hier nichts steht, wird JEDE leerlaufende Spalte wieder zum
    # CRITICAL, was der richtige Grundzustand ist.
}


def tote_spalten():
    """{Datei: [Spalte, ...]} — Pflichtspalten der Consumer- UND Frontenddateien,
    in denen KEINE einzige Zeile einen Wert traegt.

    Warum das fehlte: check_schema prueft nur, dass der Spaltenname im Kopf
    steht. Eine Spalte darf danach zu 100 % leer sein und gilt trotzdem als
    vorhanden. GEMESSEN am 29.08.2026: cardmarket_card_images.csv fuehrt
    `number` und `name_de` im Kopf, beide sind in allen 1295 Zeilen leer —
    und `number` ist eine der beiden Spalten, ueber die die Hausregel das
    Verknuepfen ueberhaupt erlaubt.

    Frueher stand hier auch: top8/top16/top32_conv_rate seien in allen 14
    labs_tournament_decks*.csv durchgehend 0. Das gilt seit dem
    09.09.2026 nicht mehr — scripts/fuelle_conv_rate.py rechnet sie aus
    den Platzierungen in player_continuity.csv (812 der 4.713 Zeilen) und
    laesst leer, wo es keine gibt. Eine leere Zelle ist hier die ehrliche
    Kodierung; die alte 0.0 war es nicht.

    Grundlinien-Vergleich, nicht absolute Schwelle: eine Spalte, die seit
    jeher leer ist, ist ein bekannter Zustand. Neu leer geworden ist ein
    Ereignis."""
    out = {}
    quellen = dict(CONSUMERS)
    for datei, spalten in FRONTEND_PFLICHTSPALTEN.items():
        quellen.setdefault(datei, {"required": spalten})
    for datei, eintrag in quellen.items():
        # CONSUMERS ist {Datei: {"required": [...], "purpose": "..."}} —
        # die Pflichtspalten stehen eine Ebene tiefer. Die erste Fassung
        # iterierte ueber die Schluessel des inneren Wortverzeichnisses und
        # meldete brav "purpose und required sind leer" fuer jede Datei.
        spalten = eintrag.get("required", []) if isinstance(eintrag, dict) else eintrag
        if datei == ppa.MONOLITH:
            # SC-45: liegt als Auszuege je Format und Monat; der Monolith
            # selbst darf nicht mehr in data/ sein. Geprueft wird das
            # laufende Format (die aelteren Auszuege aendern sich nicht).
            zeilen = list(ppa.zeilen(DATA, meta=_aktuelles_meta())) or list(ppa.zeilen(DATA))
        else:
            pfad = os.path.join(DATA, datei)
            if not os.path.exists(pfad):
                continue
            zeilen = list(read_csv(pfad))
        if not zeilen:
            continue
        leer = []
        for sp in spalten:
            if all(not (col(r, sp) or "").strip() for r in zeilen):
                leer.append(sp)
        if leer:
            out[datei] = sorted(leer)
    return out


# Die drei Bilanzspalten, die js/app-meta-call.js:7519 und js/app-current-meta.js:115
# namentlich lesen.
MATCHUP_BILANZ = ("vs_wins", "vs_losses", "vs_ties")


def _aktuelles_meta():
    """Das Format, das die Seite gerade zeigt — aus data/format_window.json."""
    p = os.path.join(DATA, "format_window.json")
    try:
        with open(p, encoding="utf-8") as f:
            w = json.load(f)
    except (OSError, ValueError):
        return None
    # Das Metakuerzel ist nirgends als eigenes Feld gefuehrt — es entsteht aus
    # den beiden Enden des Fensters, genau wie in den Dateinamen der Auszuege:
    # TEF (aeltestes legales Set) + PBL (aktuelles) = TEF-PBL.
    aeltestes = str(w.get("oldest_legal_set") or "").strip()
    aktuelles = str(w.get("current_set") or "").strip()
    if aeltestes and aktuelles:
        return f"{aeltestes}-{aktuelles}"
    return None


# Wie nah die Zeilenzahl je Turnier am gemeldeten Feld liegen muss.
# Bewusst grosszuegig: labs zaehlt im Seitenkopf gelegentlich ein paar
# Spieler mehr, als in den Standings stehen.
KONTINUITAET_VOLLSTAENDIG_AB = 0.90


def check_druck_herkunft(findings):
    """Stammt der Druck (set, number) von der Quelle oder aus einem Namen?

    BEFUND (Agententeam DATEN, 06.09.2026). `extract_cards_from_decklist_soup`
    las den Druck nur fuer Pokemon von der Decklistenseite. Trainer und
    Energie wurden ueber den Kartennamen aufgeloest — genau das, was
    CLAUDE.md unter "Data rules" verbietet.

    An zehn Listen von limitlesstcg.com nachgemessen, 232 Kartenzeilen:
    85 von 85 Pokemon richtig, 70 von 147 Trainer-/Energiezeilen FALSCH.
    Boming Wangs Mega-Excadrill-Liste trug acht von elf Trainer-Zeilen
    auf dem falschen Druck; die Seite lieferte den richtigen die ganze
    Zeit als `data-set` mit.

    Der Extraktor ist behoben. Der BESTAND bleibt falsch, bis
    per_decklist_scraper.py die Zeilen neu schreibt — und anders als
    beim Kartentyp laesst sich das NICHT lokal nachziehen: welchen
    Druck ein Spieler gespielt hat, steht nur auf der Quellseite.

    Diese Pruefung zaehlt, wie viele Zeilen ihre Herkunft nicht
    ausweisen. Sie meldet WARN, nicht CRITICAL: die Zeilen sind nicht
    kaputt, sie sind ungeprueft — und der Unterschied gehoert in die
    Meldung, sonst gewoehnt man sich an einen roten Waechter.
    """
    # Auszuege in DATA (Repo); eine einzelne Datei nur noch in gesetzten Faellen
    quelle = DATA if ppa.pfade(DATA) else os.path.join(DATA, ppa.MONOLITH)
    if not ppa.quelle_vorhanden(quelle):
        return
    gesamt = 0
    ohne = 0
    ueber_namen = 0
    for r in ppa.quelle_zeilen(quelle):
        gesamt += 1
        q = (col(r, "druck_quelle") or "").strip().lower()
        if not q:
            ohne += 1
        elif q == "name":
            ueber_namen += 1
    if gesamt <= 0:
        return
    if ohne:
        findings.append((
            "WARN",
            f"tournament_decklists_per_player.csv: {ohne} von {gesamt} Zeilen "
            f"weisen nicht aus, woher ihr Druck stammt. Sie stammen aus der "
            f"Zeit vor dem 06.09.2026, als Trainer und Energie ueber den "
            f"KARTENNAMEN aufgeloest wurden — in der Stichprobe waren davon "
            f"70 von 147 falsch. Behebt sich erst durch einen vollen Lauf von "
            f"per_decklist_scraper.py; lokal nachziehen geht hier nicht, der "
            f"gespielte Druck steht nur auf der Quellseite"))
    if ueber_namen:
        findings.append((
            "WARN",
            f"tournament_decklists_per_player.csv: {ueber_namen} von {gesamt} "
            f"Zeilen haben ihren Druck ueber den Kartennamen bekommen, weil "
            f"die Quellseite keinen auswies. Das ist der erlaubte Rueckfall, "
            f"aber CLAUDE.md nennt ihn zu Recht gefaehrlich — die Zahl gehoert "
            f"beobachtet"))


def check_kontinuitaet_vollstaendig(findings):
    """Fuehrt player_continuity.csv jedes Turnier GANZ?

    BEFUND (06.09.2026): elf der zwoelf Turniere standen mit exakt 512
    Zeilen in der Datei, das zwoelfte mit 499 — weil es nur 499
    Teilnehmer hatte. 512 ist keine Eigenschaft eines Turniers, sondern
    die Deckelung der HTML-Ansicht auf labs ("top 512 filter ON").
    Gegen die gemeldeten Teilnehmerzahlen aus labs_tournaments.json
    fehlten 15.075 Spieler.

    Warum das keine absolute Schwelle ist (Modulkommentar: absolute
    Schwellen erzeugen hier Rauschen): geprueft wird nicht "genug
    Zeilen", sondern der Abgleich JE TURNIER gegen die Zahl, die die
    Quelle selbst nennt. Ein kleines Turnier mit 300 Zeilen ist
    vollstaendig; ein grosses mit 512 ist es nicht.

    Zweite Pruefung, gleiche Ursache: Zeilen ohne `player_id` stammen
    aus dem HTML-Rueckfallweg. Sie sind fachlich aermer (die Bilanz
    fehlt dort oft und wurde als 0-0-0 geschrieben) und lassen sich
    ueber Turniergrenzen nur ueber den Namen verknuepfen — genau das,
    was CLAUDE.md unter "Data rules" verbietet."""
    pfad = os.path.join(DATA, "player_continuity.csv")
    index = os.path.join(DATA, "labs_tournaments.json")
    if not os.path.exists(pfad) or not os.path.exists(index):
        return
    try:
        with open(index, encoding="utf-8") as f:
            turniere = json.load(f)
    except Exception as e:
        findings.append(("WARN",
                         f"labs_tournaments.json nicht lesbar ({e}) — die "
                         f"Vollstaendigkeit von player_continuity.csv ist "
                         f"nicht pruefbar"))
        return

    feld = {}
    for t in turniere if isinstance(turniere, list) else []:
        tid = str(t.get("tournament_id") or "").strip()
        try:
            feld[tid] = int(t.get("total_players") or 0)
        except (TypeError, ValueError):
            feld[tid] = 0

    je_tid = {}
    ohne_id = 0
    gesamt = 0
    for r in read_csv(pfad):
        tid = (col(r, "tournament_id") or "").strip()
        if not tid:
            continue
        je_tid[tid] = je_tid.get(tid, 0) + 1
        gesamt += 1
        if not (col(r, "player_id") or "").strip():
            ohne_id += 1

    if not je_tid:
        return

    kurz = []
    fehlend = 0
    for tid, n in sorted(je_tid.items()):
        soll = feld.get(tid, 0)
        if soll <= 0:
            continue
        if n < soll * KONTINUITAET_VOLLSTAENDIG_AB:
            kurz.append(f"{tid}: {n}/{soll}")
            fehlend += soll - n

    if kurz:
        findings.append((
            "CRITICAL",
            f"player_continuity.csv unvollstaendig — {len(kurz)} von "
            f"{len(je_tid)} Turnieren unter "
            f"{int(KONTINUITAET_VOLLSTAENDIG_AB * 100)} % des gemeldeten "
            f"Feldes, zusammen {fehlend} fehlende Spieler "
            f"({', '.join(kurz[:6])}{' …' if len(kurz) > 6 else ''})"))

    if ohne_id:
        findings.append((
            "WARN",
            f"player_continuity.csv: {ohne_id} von {gesamt} Zeilen ohne "
            f"player_id — sie stammen aus dem HTML-Rueckfallweg und lassen "
            f"sich nur ueber den Namen verknuepfen"))


def check_matchup_bilanzen(findings):
    """Traegt der Auszug des AKTUELLEN Formats seine Matchup-Bilanzen?

    BEFUND (Agententeam C, 06.09.2026): 46.120 von 47.896 Zeilen in
    labs_tournament_matchups.csv haben keine Bilanzspalten. Aufgeschluesselt je
    Meta-Auszug ist das Bild eindeutig:

        labs_tournament_matchups_TEF-PBL.csv   1.776 Zeilen,   0 leer
        die zwoelf aelteren Auszuege          46.120 Zeilen, 46.120 leer

    Das ist mit hoher Wahrscheinlichkeit KEIN Ausfall, sondern Geschichte: der
    Scraper holt die Bilanzen erst seit kurzem und traegt sie nicht nach. Ein
    Alarm ueber zwoelf historische Dateien waere genau das Rauschen, vor dem der
    Modulkommentar warnt — und der naechste echte Befund ginge darin unter.

    Was zaehlt, ist der Auszug des Formats, das die Seite ZEIGT. Verliert der
    seine Bilanzen, laufen die Kacheln im Meta Call leer, ohne dass etwas kaputt
    aussieht. Genau das wird hier geprueft; der historische Rest steht als eine
    einzige Zeile daneben, damit er nicht vergessen wird.
    """
    meta = _aktuelles_meta()
    dateien = sorted(glob.glob(os.path.join(DATA, "labs_tournament_matchups_*.csv")))
    if not dateien:
        return

    leere, gefuellte = [], []
    for pfad in dateien:
        zeilen = list(read_csv(pfad))
        if not zeilen:
            continue
        ohne = all(
            not any((col(r, sp) or "").strip() for sp in MATCHUP_BILANZ)
            for r in zeilen
        )
        (leere if ohne else gefuellte).append(os.path.basename(pfad))

    if meta:
        aktuell = f"labs_tournament_matchups_{meta}.csv"
        if aktuell in leere:
            findings.append(("CRITICAL",
                             f"data/{aktuell} traegt in KEINER Zeile "
                             f"{list(MATCHUP_BILANZ)} — das ist der Auszug des "
                             f"laufenden Formats {meta}, und app-meta-call.js liest "
                             f"diese Spalten namentlich. Die Kacheln laufen leer, "
                             f"ohne dass etwas kaputt aussieht"))
        elif aktuell not in gefuellte:
            findings.append(("WARN",
                             f"kein Matchup-Auszug fuer das laufende Format {meta} "
                             f"(erwartet data/{aktuell})"))
    else:
        findings.append(("WARN",
                         "data/format_window.json nennt kein laufendes Format — "
                         "die Bilanzpruefung der Matchup-Auszuege faellt aus"))

    if leere:
        findings.append(("INFO",
                         f"{len(leere)} von {len(leere) + len(gefuellte)} "
                         f"Matchup-Auszuegen fuehren keine Bilanzspalten "
                         f"{list(MATCHUP_BILANZ)}: {', '.join(sorted(leere))}. "
                         f"Historischer Bestand — der Scraper holt sie erst seit "
                         f"kurzem und traegt nichts nach. Kein Befund, solange das "
                         f"laufende Format sie hat"))


def check_tote_spalten(findings, cur, base):
    if cur is None or base is None:
        return
    for datei in sorted(set(cur) | set(base)):
        bekannt = BEKANNT_LEER.get(datei, {})
        neu_leer = sorted(set(cur.get(datei, [])) - set(base.get(datei, [])))
        wieder_da = sorted(set(base.get(datei, [])) - set(cur.get(datei, [])))

        # Bekannte Leerstaende sind kein Alarm, aber sie duerfen auch nicht
        # verschwinden — sonst waeren sie in einem halben Jahr vergessen.
        unerwartet = [sp for sp in neu_leer if sp not in bekannt]
        erwartet   = [sp for sp in cur.get(datei, []) if sp in bekannt]

        if unerwartet:
            findings.append(("CRITICAL",
                             f"{datei}: Pflichtspalte(n) {unerwartet} sind jetzt in JEDER "
                             f"Zeile leer — der Header steht noch, der Inhalt ist weg"))
        for sp in sorted(erwartet):
            findings.append(("WARN",
                             f"{datei}: Spalte '{sp}' ist in jeder Zeile leer. "
                             f"Bekannter Fall: {bekannt[sp]}"))
        if wieder_da:
            findings.append(("INFO",
                             f"{datei}: {wieder_da} traegt/tragen wieder Werte"))


def inhalt_gegen_datei():
    """{Datei: (juengstes Datum im Inhalt, Commitdatum)} fuer die Dateien, die
    ein eigenes Datum fuehren.

    Warum: GEMESSEN am 29.08.2026 wurde labs_tournament_decks.csv am 25.08.
    committet, das juengste Turnier darin war vom 12.06. — 74 Tage Abstand.
    Der angezeigte Datenstand war damit zwei Monate optimistischer als die
    Daten. Das war KEIN Ausfall (der Betreiber hat Sommerpause bestaetigt),
    aber es war auch nicht sichtbar. Beides gehoert gemeldet: ein wachsender
    Abstand kann Sommerpause heissen oder einen stillen Scraper-Ausfall —
    unterscheiden kann das nur ein Mensch, und dafuer muss er es sehen."""
    felder = {
        "labs_tournament_decks.csv": "tournament_date",
    }
    out = {}
    for datei, spalte in felder.items():
        pfad = os.path.join(DATA, datei)
        if not os.path.exists(pfad):
            continue
        werte = set()
        for r in read_csv(pfad):
            v = (col(r, spalte) or "").strip()[:10]
            if len(v) == 10 and v[4] == "-" and v[7] == "-":
                werte.add(v)
        if not werte:
            continue
        # _last_commit_date liefert ein date-Objekt, kein ISO-Wort.
        c = _last_commit_date(os.path.join("data", datei))
        out[datei] = [max(werte), c.isoformat() if c else ""]
    return out


def check_inhalt_gegen_datei(findings, cur):
    """Braucht keine Grundlinie: der Abstand ist auch beim ersten Lauf eine
    Aussage ueber den Zustand."""
    if not cur:
        return
    for datei, (inhalt, commit) in sorted(cur.items()):
        if not commit:
            continue
        try:
            di = dt.datetime.strptime(inhalt, "%Y-%m-%d")
            dc = dt.datetime.strptime(commit, "%Y-%m-%d")
        except ValueError:
            continue
        abstand = (dc - di).days
        if abstand >= 30:
            findings.append(("WARN",
                             f"{datei}: zuletzt geschrieben am {commit}, juengster "
                             f"Eintrag aber vom {inhalt} — {abstand} Tage Abstand. "
                             f"Entweder Turnierpause oder ein Scraper, der still "
                             f"nichts Neues findet; das entscheidet nur ein Blick "
                             f"auf die Quelle"))


def check_ace_liste(findings):
    """data/ace_specs.json ist von Hand gepflegt. Geprueft wird, was sich im
    Repo pruefen LAESST: innere Stimmigkeit und Alter. NICHT geprueft werden
    kann die Vollstaendigkeit — all_cards_merged.csv kennt keine Raritaet
    'ACE SPEC', es gibt also keine unabhaengige Referenz."""
    pfad = os.path.join(DATA, "ace_specs.json")
    if not os.path.exists(pfad):
        return
    try:
        with open(pfad, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        return
    namen = [str(n).strip().lower() for n in d.get("ace_specs", []) if str(n).strip()]
    eindeutig = set(namen)
    if len(namen) != len(eindeutig):
        doppelt = sorted({n for n in namen if namen.count(n) > 1})
        findings.append(("WARN",
                         f"ace_specs.json: {len(namen) - len(eindeutig)} doppelte "
                         f"Eintraege ({doppelt}) — fuer die Anwendung folgenlos, aber "
                         f"total_count zaehlt sie mit"))
    if d.get("total_count") != len(eindeutig):
        findings.append(("WARN",
                         f"ace_specs.json: total_count sagt {d.get('total_count')}, "
                         f"es sind {len(eindeutig)} eindeutige Namen"))
    ts = str(d.get("timestamp") or "")[:10]
    if ts:
        try:
            alter = (dt.datetime.now() - dt.datetime.strptime(ts, "%Y-%m-%d")).days
            if alter > 120:
                findings.append(("INFO",
                                 f"ace_specs.json ist {alter} Tage alt (Stand {ts}) und "
                                 f"wird von Hand gepflegt. Ob seither Ace Specs "
                                 f"dazugekommen sind, laesst sich hier nicht feststellen"))
        except ValueError:
            pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--update-baseline", action="store_true",
                    help="write the current state to the baseline after reporting")
    ap.add_argument("--strict", action="store_true",
                    help="exit 1 if any CRITICAL finding (default: always exit 0)")
    args = ap.parse_args()

    baseline = {}
    if os.path.exists(BASELINE):
        try:
            with open(BASELINE, encoding="utf-8") as f:
                baseline = json.load(f)
        except Exception as e:  # noqa: BLE001
            print(f"::warning::could not read baseline ({e}) — treating as first run")

    base_cov = {k: tuple(v) for k, v in baseline.get("set_coverage", {}).items()}
    base_rows = baseline.get("file_rows", {})
    first_run = not baseline

    cov = set_coverage()
    rows = file_rows()
    ace = ace_guard_prints()
    tot = tote_spalten()
    inhalt_alter = inhalt_gegen_datei()
    price = price_integrity()
    empties = empty_data_files()
    kartentext_de = kartentext_de_gefuellt()
    jp_sets = None

    findings = []
    check_schema(findings)
    check_freshness(findings)
    check_heartbeat(findings)
    check_stillstand(findings)
    check_formatfenster_alter(findings)
    check_datenstand(findings)
    check_post_decklisten(findings)
    check_matchup_bilanzen(findings)
    check_kontinuitaet_vollstaendig(findings)
    check_druck_herkunft(findings)
    check_set_order(findings)
    check_shrink(findings, rows, base_rows)
    report_unverified_prices(findings)
    if first_run:
        print("First run — recording baseline; change-based checks start next run.")
    else:
        check_coverage(findings, cov, base_cov)
        check_ace_guard(findings, ace, baseline.get("ace_guard_prints"))
        check_price_integrity(findings, price, baseline.get("price_integrity"))
        check_emptiness(findings, empties, baseline.get("empty_files"))
        check_tote_spalten(findings, tot, baseline.get("tote_spalten"))
        check_kartentext_de_verlust(
            findings, kartentext_de, baseline.get("kartentext_de_gefuellt"))
    # Der Paar-Widerspruch braucht keine Grundlinie: er ist auch beim ersten
    # Lauf eine Aussage ueber den Zustand, nicht ueber eine Veraenderung.
    check_paired_emptiness(findings, empties)
    # Widersprueche brauchen keine Grundlinie.
    check_verified_collisions(findings, price)
    check_inhalt_gegen_datei(findings, inhalt_alter)
    check_ace_liste(findings)
    check_kartentext_bericht(findings)
    check_meta_preiszuordnung(findings)
    check_geteilte_produkt_ids(findings)
    check_pin_praemissen(findings)
    champions_ueber_grenze = check_champions_usage(findings, baseline)
    check_champions_namen(findings)
    check_champions_freshness(findings)
    champions_teams = check_champions_teams(findings, baseline.get("champions_teams"))
    check_uebersicht_gegen_chunks(findings)
    check_proxy_frische(findings)
    check_pocket_frische(findings)
    check_proxy_karte_gegen_bestand(findings)
    jp_sets = check_jp_setbestand(findings)
    if not first_run:
        check_jp_setbestand_vergleich(findings, jp_sets, baseline.get("jp_set_rows"))

    crit = [f for lvl, f in findings if lvl == "CRITICAL"]
    warn = [f for lvl, f in findings if lvl == "WARN"]
    # INFO wurde gesammelt und nie ausgegeben (20.08.2026). Zwei Pruefungen
    # melden auf dieser Stufe — report_unverified_prices und die neue
    # Champions-Pruefung —, und beide waren damit stumm. Eine Meldung, die
    # niemand sieht, ist keine Meldung.
    info = [f for lvl, f in findings if lvl == "INFO"]

    print(f"\nData guardian — {len(cov)} sets, {len(rows)} consumer files checked")
    print(f"  CRITICAL: {len(crit)} | WARN: {len(warn)} | INFO: {len(info)}")
    for f in crit:
        print(f"::error::{f}")
    for f in warn:
        print(f"::warning::{f}")
    for f in info:
        print(f"::notice::{f}")
    if not findings:
        print("  All checks passed — no action needed.")

    # Report only. Nothing above ever edits the data it inspects.
    if args.update_baseline:
        with open(BASELINE, "w", encoding="utf-8") as f:
            json.dump({
                "generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
                "set_coverage": {k: list(v) for k, v in sorted(cov.items())},
                "file_rows": rows,
                "ace_guard_prints": ace,
                "price_integrity": price,
                "empty_files": empties,
                "tote_spalten": tot,
                "kartentext_de_gefuellt": kartentext_de,
                "jp_set_rows": jp_sets or {},
                "champions_teams": champions_teams,
                "champions_ueber_grenze": champions_ueber_grenze,
            }, f, ensure_ascii=False, indent=1, sort_keys=True)
        print(f"  Baseline updated -> {BASELINE}")

    return 1 if (args.strict and crit) else 0


if __name__ == "__main__":
    sys.exit(main())
