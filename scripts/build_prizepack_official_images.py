#!/usr/bin/env python3
"""Build data/prizepack_official_images.csv — official Play! Pokémon Prize Pack
Series card images (play.pokemon.com rewards gallery, hosted on CloudFront).

Why: pokemontcg.io lacks the Play!-stamped Prize Pack (PPS) variants. The Pokémon
Company's own rewards gallery serves them, publicly and WITHOUT hotlink
protection, at a constructible CloudFront URL. Each series' official PDF card
list gives — IN GALLERY ORDER — every card's German name and its ORIGINAL
international print (set code + collector number). The PDF line index equals the
gallery image number (verified: SE9 line 19 = Mega-Dragoran-ex = image _19).

So from the PDFs we can emit, per PPS card:
  series, gallery_number, set_code, set_number, name_de, name_en, image_url_de/en

The set_code+set_number is the join key to our own card database (that's how the
site identifies a print), so these official images can be offered as the PPS
"international print" of a card.

Source discovery (READ-ONLY, official public assets):
  https://play.pokemon.com/{de-de,en-us}/rewards/gallery/   (Next.js page)
    -> links per-series PDF card lists on CloudFront (P-number prefix varies, so
       we scrape the hrefs rather than guess)
  https://d1wx537rtdixyy.cloudfront.net/expansions/series{N}/{loc}/OP_Prize_SE{N}_{LANG}_{num}-2x.png

Politeness: CloudFront rate-limits bulk scraping from datacenter IPs, so requests
are spaced out. A single gentle pass (a couple of pages + a few PDFs) is fine.
"""
import argparse
import csv
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(os.path.dirname(HERE), "data")

PLAY = "https://play.pokemon.com"
CF = "https://d1wx537rtdixyy.cloudfront.net"
UA = {"User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                     "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")}
DELAY = 1.0  # spacing between CloudFront/gallery requests (stay under the WAF)

# "<name> <SETCODE> <NUM> <■ markers>"  — set code 2-4 uppercase letters, num digits.
LINE_RE = re.compile(r"^(?P<name>.+?)\s+(?P<set>[A-Z]{2,4})\s+(?P<num>\d{1,3})(?:\s*■)*\s*$")


def log(m):
    print(m, flush=True)


def http_get(url, retries=5):
    """GET with backoff on 403/429 — CloudFront rate-limits bursts of datacenter
    traffic, so a throttled request must be retried after a pause rather than
    treated as a hard failure."""
    backoff = [8, 20, 45, 90, 150]
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (403, 429) and attempt < retries - 1:
                wait = backoff[min(attempt, len(backoff) - 1)]
                log(f"    {e.code} on {url.rsplit('/', 1)[-1]} — backing off {wait}s "
                    f"(attempt {attempt + 1}/{retries})")
                time.sleep(wait)
                continue
            raise
        except urllib.error.URLError as e:
            last = e
            if attempt < retries - 1:
                time.sleep(backoff[min(attempt, len(backoff) - 1)])
                continue
            raise
    if last:
        raise last
    raise RuntimeError("unreachable")


def gallery_pdf_urls(locale):
    """Return {series_int: pdf_url} scraped from the locale's main gallery page.

    The single main gallery page already lists every currently-served series'
    card-list PDF, so we fetch just that one page per locale — hammering the
    per-series filter pages only re-triggers the CDN's rate limit for no gain.
    """
    urls = {}
    page = f"{PLAY}/{locale}/rewards/gallery/"
    try:
        html = http_get(page).decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        log(f"::warning::gallery fetch failed {page}: {e}")
        return urls
    for href in re.findall(r"https://[^\s\"']+?\.pdf", html):
        m = re.search(r"/series(\d+)/", href)
        if m and "Card_List" in href:
            urls.setdefault(int(m.group(1)), href)
    time.sleep(DELAY)
    return urls


def parse_pdf_cards(pdf_bytes):
    """Return ordered list of (gallery_number, name, set_code, set_number)."""
    import pypdf  # noqa: PLC0415
    reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
    text = "\n".join((p.extract_text() or "") for p in reader.pages)
    cards = []
    n = 0
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        m = LINE_RE.match(line)
        if not m:
            continue  # header/legend/footer line — skip, don't advance the counter
        n += 1
        cards.append((n, m.group("name").strip(), m.group("set"), m.group("num").lstrip("0") or "0"))
    return cards


def image_url(series, lang_loc, lang_code, gallery_number):
    return f"{CF}/expansions/series{series}/{lang_loc}/OP_Prize_SE{series}_{lang_code}_{gallery_number}-2x.png"


# ── Galerienummern, die NICHT der PDF-Zeile folgen (DA-1, 27.09.2026) ──
#
# Die Bildnummer stammt aus der Zeilennummer der offiziellen PDF-Liste.
# Fuer Serie 7 stimmt das nicht: die PDF fuehrt Leafeon ex (PRE 6) als
# Zeile 36, die Galerie zeigt es als Bild 58; die Zeilen 37–58 sind
# dort die Bilder 36–57. Gemessen per Sichtpruefung (Galeriebild neben
# Basisdruck, alle 96 Bilder der Serie). Kein Parserfehler — die PDF ist
# vollstaendig und richtig gelesen, nur die Reihenfolge der Galerie weicht
# ab. Deshalb steht die Abweichung BENANNT UND DATIERT in den Daten
# (data/prizepack_galerie_korrekturen.json), nicht im Code.
KORREKTUREN = os.path.join(DATA, "prizepack_galerie_korrekturen.json")


def lade_korrekturen(path=KORREKTUREN):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def galerie_korrigieren(rows, korrekturen=None):
    """Setzt benannte Karten an ihre gemessene Galerieposition und
    nummeriert die Serie danach fortlaufend neu. Idempotent: steht die
    Karte schon dort, aendert sich nichts. Bildadressen folgen der Nummer."""
    k = lade_korrekturen() if korrekturen is None else korrekturen
    rows = list(rows)
    for v in (k or {}).get("verschiebungen", []):
        serie = str(v["serie"])
        teil = [r for r in rows if str(r["series"]) == serie]
        if not teil:
            continue
        teil.sort(key=lambda r: int(r["gallery_number"]))
        wer = [r for r in teil if "%s-%s" % (str(r["set_code"]).upper(), r["set_number"]) == v["karte"]]
        if len(wer) != 1:
            log("::warning::Korrektur SE%s %s: Karte %d-mal gefunden — nicht angewandt"
                % (serie, v["karte"], len(wer)))
            continue
        teil.remove(wer[0])
        teil.insert(int(v["galerie"]) - 1, wer[0])
        for i, r in enumerate(teil, 1):
            neu = str(i) if isinstance(r["gallery_number"], str) else i
            r["gallery_number"] = neu
            r["image_url_de"] = image_url(serie, "de-de", "DE", i)
            r["image_url_en"] = image_url(serie, "en-us", "EN", i)
        rows = [r for r in rows if str(r["series"]) != serie] + teil
    rows.sort(key=lambda r: (int(r["series"]), int(r["gallery_number"])))
    return rows


def setcode_berichtigen(rows, korrekturen=None, db=None):
    """Setzt ein falsches Setkuerzel der offiziellen Liste auf das richtige —
    NUR wenn die Datenbank unter dem Ersatzkuerzel genau den Namen der Zeile
    fuehrt und unter dem gelieferten nicht.

    BEFUND (FE-96, 16.12.2026): die Serie-7-Liste fuehrt Shrouded Fable als
    „SHF“ (das ist Shining Fates). Alle sieben Zeilen (2, 19, 20, 38, 57,
    61, 63) tragen unter SFA exakt ihren Namen, unter SHF einen fremden;
    Beleg in der Hand: SFA 002/064 Voltula mit Play!-Stempel (Hausi).
    Die Ersatzkuerzel stehen BENANNT in data/prizepack_galerie_korrekturen.json
    (`setcode_ersatz`), nicht im Code.
    """
    k = lade_korrekturen() if korrekturen is None else korrekturen
    ersatz = {str(a).upper(): str(b).upper() for a, b in ((k or {}).get("setcode_ersatz") or {}).items()
              if not str(a).startswith("_")}
    if not ersatz:
        return rows, 0
    db = _kartendatenbank() if db is None else db
    n = 0
    for r in rows:
        alt = str(r.get("set_code") or "").upper()
        neu = ersatz.get(alt)
        if not neu:
            continue
        nr = str(r.get("set_number") or "").lstrip("0") or "0"
        name = _schluesselname(r.get("name_en"))
        if (_schluesselname(db.get((alt, nr))) != name
                and _schluesselname(db.get((neu, nr))) == name):
            log("Setkuerzel berichtigt: SE%s %s %s -> %s %s (%s)" % (r.get("series"), alt, nr, neu, nr, r.get("name_en")))
            r["set_code"] = neu
            n += 1
    return rows, n


def sichtpruefung(korrekturen=None):
    """{(serie, schluessel): galerienummer} — per Sichtpruefung bestaetigte
    Galeriebilder. Das Urteil gehoert zur NUMMER: traegt der Eintrag eine
    andere, gilt es nicht."""
    k = lade_korrekturen() if korrekturen is None else korrekturen
    s = (k or {}).get("sichtpruefung") or {}
    return ({(str(serie), key): int(nr) for serie, keys in (s.get("bestaetigt") or {}).items()
             for key, nr in keys.items()}, s.get("datum"))


def build_series(series, pdf_de_url, pdf_en_url):
    """Fetch + parse DE and EN PDFs, join by (set,num), emit rows."""
    log(f"  SE{series}: DE {pdf_de_url}")
    de = parse_pdf_cards(http_get(pdf_de_url)); time.sleep(DELAY)
    en_by_key = {}
    if pdf_en_url:
        log(f"  SE{series}: EN {pdf_en_url}")
        en = parse_pdf_cards(http_get(pdf_en_url)); time.sleep(DELAY)
        for gn, name, sc, num in en:
            en_by_key[(sc, num)] = (gn, name)
    rows = []
    for gn, name_de, sc, num in de:
        en_gn, name_en = en_by_key.get((sc, num), (None, ""))
        # gallery number should agree across locales; warn if not
        if en_gn is not None and en_gn != gn:
            log(f"::warning::SE{series} {sc} {num}: gallery # DE={gn} EN={en_gn}")
        rows.append({
            "series": series,
            "gallery_number": gn,
            "set_code": sc,
            "set_number": num,
            "name_de": name_de,
            "name_en": name_en,
            "image_url_de": image_url(series, "de-de", "DE", gn),
            "image_url_en": image_url(series, "en-us", "EN", en_gn or gn),
        })
    log(f"  SE{series}: {len(rows)} cards")
    return rows


VERIFY_MAGIC = b"\x89PNG\r\n\x1a\n"


def verify_images(rows, per_series=2):
    """GET the first bytes of a couple images per series to confirm they load."""
    by_series = {}
    for r in rows:
        by_series.setdefault(r["series"], []).append(r)
    checked = ok = 0
    for series, group in sorted(by_series.items()):
        for r in group[:per_series]:
            checked += 1
            try:
                req = urllib.request.Request(r["image_url_de"], headers=dict(UA, **{"Range": "bytes=0-7"}))
                with urllib.request.urlopen(req, timeout=30) as resp:
                    if resp.status in (200, 206) and resp.read(8).startswith(VERIFY_MAGIC):
                        ok += 1
                    else:
                        log(f"::warning::image not PNG: {r['image_url_de']} ({resp.status})")
            except Exception as e:  # noqa: BLE001
                log(f"::warning::image fetch failed: {r['image_url_de']} — {e}")
            time.sleep(DELAY)
    return checked, ok


def _norm_name(s):
    """Normalise a card name for the Cardmarket join: drop the '[Ability | Attack]'
    suffix Cardmarket appends, unify apostrophes, collapse whitespace."""
    s = (s or "").lower().split("[")[0]
    s = s.replace("’", "'").replace("‘", "'").replace("`", "'")
    return re.sub(r"\s+", " ", s).strip()


def load_pps_cardmarket_products():
    """{(series_int, norm_name): idProduct} from cardmarket_card_images.csv."""
    path = os.path.join(DATA, "cardmarket_card_images.csv")
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            code = (r.get("expansion_code") or "").strip()
            m = re.match(r"PPS(\d+)$", code)
            if not m:
                continue
            key = (int(m.group(1)), _norm_name(r.get("name_en")))
            out.setdefault(key, (r.get("idProduct") or "").strip())  # first wins
    return out


def load_price_guide():
    """{idProduct(str): {avg,low,trend}} from Cardmarket's daily price guide."""
    path = os.path.join(DATA, "price_guide_6.json")
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8") as f:
        doc = json.load(f)
    for g in doc.get("priceGuides", []):
        out[str(g.get("idProduct"))] = {
            "avg": g.get("avg"), "low": g.get("low"), "trend": g.get("trend"),
        }
    return out


def _pick_price(guide):
    """Prefer the average (matches the site's 'Ø' display), fall back to trend/low."""
    for k in ("avg", "trend", "low"):
        v = guide.get(k)
        if isinstance(v, (int, float)) and v > 0:
            return round(float(v), 2)
    return None


# Cardmarket URL slugs for the Play! Prize Pack expansions are the series number
# spelled out ("Play! Pokémon Prize Pack Series Eight" -> ...-Series-Eight).
_SERIES_WORD = {
    1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven",
    8: "Eight", 9: "Nine", 10: "Ten", 11: "Eleven", 12: "Twelve", 13: "Thirteen",
    14: "Fourteen", 15: "Fifteen", 16: "Sixteen", 17: "Seventeen", 18: "Eighteen",
    19: "Nineteen", 20: "Twenty",
}


def _cm_slug(s):
    """Cardmarket product/expansion slug: strip accents (é→e), drop apostrophes,
    turn every other non-alphanumeric run into a single hyphen. Verified against a
    real product URL (Team-Rockets-Mewtwo-ex)."""
    import unicodedata  # noqa: PLC0415
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode("ascii")
    s = s.replace("'", "")
    s = re.sub(r"[^A-Za-z0-9]+", "-", s)
    return re.sub(r"-+", "-", s).strip("-")


def product_url(series, name_en, orig_set, orig_num):
    """Exact Cardmarket product page for a stamped Prize Pack print, e.g.
    .../Singles/Play-Pokemon-Prize-Pack-Series-Eight/Team-Rockets-Mewtwo-ex-PPS8DRI-081
    Slug = <name>-PPS<series><origSet>-<origNumber padded to 3>."""
    try:
        n = str(orig_num or "")
        num3 = n.zfill(3) if n.isdigit() else n
        exp = "Play-Pokemon-Prize-Pack-Series-" + _SERIES_WORD.get(int(series), str(series))
        prod = f"{_cm_slug(name_en)}-PPS{series}{str(orig_set or '').upper()}-{num3}"
        return f"https://www.cardmarket.com/en/Pokemon/Products/Singles/{exp}/{prod}"
    except Exception:  # noqa: BLE001
        from urllib.parse import quote_plus  # noqa: PLC0415
        return ("https://www.cardmarket.com/en/Pokemon/Products/Search?searchString="
                + quote_plus((name_en or "").split("[")[0].strip()))


def _alte_urteile(path):
    """Die Bildurteile der bestehenden JSON, je Schluessel.

    Sie entstehen in scripts/pruefe_prizepack_galerie.py und kosten je
    Eintrag zwei Bilddownloads — sie duerfen deshalb NICHT verlorengehen,
    wenn der taegliche Preislauf die Datei neu schreibt. Die Datei ist
    ihr eigener Speicher: der Ablauf, der sie commitet, fasst nur die
    beiden prizepack-Dateien an, und seine Datei ist aus dieser Sitzung
    nicht aenderbar.
    """
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            alt = json.load(f)
    except Exception as e:  # noqa: BLE001
        log(f"::warning::{path} nicht lesbar ({e}) — die Bildurteile fangen neu an")
        return {}
    aus = {}
    for k, e in (alt or {}).items():
        if isinstance(e, dict) and "pruefung" in e:
            aus[k] = {f: e.get(f) for f in
                      ("geprueft", "pruefung", "pruefadresse", "pruefstand")}
    return aus


def write_json_index(rows, path):
    """Emit { "SET-NUMBER": {series, num, de, en, names, idProduct, price, market_url} }.

    Joins each Prize Pack card to its Cardmarket product (by series + name) and the
    current price guide, so the site can show a market price + a buy link and treat
    the stamped print like any other card.
    """
    products = load_pps_cardmarket_products()
    prices = load_price_guide()
    urteile = _alte_urteile(path)
    sicht, sicht_datum = sichtpruefung()
    matched = priced = 0

    index = {}
    for r in rows:
        key = f"{r['set_code'].upper()}-{r['set_number']}"
        entry = {  # later series overwrite -> newest stamped print wins
            "series": r["series"],
            "num": r["gallery_number"],
            "de": r["image_url_de"],
            "en": r["image_url_en"],
            "name_de": r["name_de"],
            "name_en": r["name_en"],
        }
        idp = products.get((int(r["series"]), _norm_name(r["name_en"])))
        if idp:
            matched += 1
            entry["idProduct"] = idp
            price = _pick_price(prices.get(idp, {}))
            if price is not None:
                priced += 1
                entry["price"] = price
            entry["market_url"] = product_url(
                r["series"], r["name_en"], r["set_code"], r["set_number"])
        # Sichtpruefung (DA-1/UI-2, 27.09.2026): benannt in den Daten.
        if sicht.get((str(r["series"]), key)) == int(r["gallery_number"]):
            entry.update({"geprueft": True, "pruefung": "sichtpruefung",
                          "pruefadresse": entry["en"], "pruefstand": sicht_datum})
        # Das Bildurteil gehoert dem Druck, nicht dem Preislauf.
        frueher = urteile.get(key)
        if frueher and frueher.get("pruefadresse") == entry["en"]:
            entry.update({k: v for k, v in frueher.items() if v is not None})
        index[key] = entry

    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    os.replace(tmp, path)
    mit = sum(1 for e in index.values() if e.get("geprueft") is True)
    log(f"Wrote {path} — {len(index)} keyed prints "
        f"({matched} matched to Cardmarket, {priced} with a price, "
        f"{mit} mit nachgemessenem Bild)")
    return index


def _kartendatenbank():
    """(SET, NUMMER) -> name_en aus den Karten-Chunks. Ohne Netz."""
    import glob  # noqa: PLC0415
    aus = {}
    for pfad in sorted(glob.glob(os.path.join(DATA, "cards_chunk_*.json"))):
        try:
            with open(pfad, encoding="utf-8") as f:
                karten = json.load(f)
        except Exception:  # noqa: BLE001
            continue
        for c in karten:
            s = str(c.get("set") or "").upper()
            n = str(c.get("number") or "").lstrip("0") or "0"
            if s and n:
                aus.setdefault((s, n), c.get("name_en") or "")
    return aus


def _schluesselname(s):
    """Namen vergleichbar machen: Akzente, Apostrophe und das fuehrende
    „Basic" der Energien weg. „Basic Metal Energy" und „Metal Energy"
    sind dieselbe Karte — das ist kein Befund."""
    import unicodedata  # noqa: PLC0415
    t = unicodedata.normalize("NFKD", (s or "").lower()).encode("ascii", "ignore").decode()
    t = re.sub(r"[^a-z0-9 ]", "", t).strip()
    if t.startswith("basic "):
        t = t[6:]
    return t.replace(" ", "")


def schluesselpruefung(index):
    """Zeigt der Eintrag auf die Karte, die er behauptet?

    BEFUND (25.09.2026, an den echten Daten gemessen): NEUN von 225
    Eintraegen zeigen auf einen anderen Druck, als ihr Name sagt —
    sieben mit dem Setcode SHF statt SFA (Shrouded Fable), zwei mit PLF:

        SHF-61  heisst hier „Night Stretcher", die Datenbank fuehrt
                dort „Rusted Shield"
        SHF-19  „Dusclops"  -> „Cinderace VMAX"
        PLF-85  „Battle Cage" -> „Latias-EX"

    Die Folge steht auf der Seite: das gestempelte Bild, der Preis und
    die Kaufadresse haengen an der FALSCHEN Karte. Das ist derselbe
    Schaden wie ein falsches Artwork im Druckschalter, nur an einer
    anderen Stelle — und im Gegensatz zur Galerienummer laesst es sich
    OHNE NETZ messen: die Kartendatenbank liegt im Baum.

    Geraten wird nichts: der Eintrag wird BENANNT, nicht berichtigt.
    Welcher Druck gemeint war, sagt nur die Quelle.
    """
    db = _kartendatenbank()
    if not db:
        log("::warning::keine Karten-Chunks im Baum — die Schluessel bleiben ungeprueft")
        return {"ohne_datenbank": len(index)}
    zahl = {"ok": 0, "falsch": 0, "unbekannt": 0}
    for k, e in index.items():
        teile = k.split("-", 1)
        if len(teile) != 2:
            continue
        name = db.get((teile[0].upper(), teile[1].lstrip("0") or "0"))
        if name is None:
            e["schluessel"] = "UNBEKANNT: dieser Druck steht nicht in der Kartendatenbank"
            zahl["unbekannt"] += 1
        elif _schluesselname(name) == _schluesselname(e.get("name_en")):
            e["schluessel"] = "OK"
            zahl["ok"] += 1
        else:
            e["schluessel"] = ("FALSCH: die Datenbank fuehrt hier \u201e%s\u201c" % name)
            zahl["falsch"] += 1
    if zahl["falsch"]:
        log("::warning::%d Prize-Pack-Eintraege zeigen auf eine andere Karte, als ihr "
            "Name sagt — die Oberflaeche fuehrt sie nicht; der Setcode muss an der "
            "Quelle nachgesehen werden" % zahl["falsch"])
        for k, e in sorted(index.items()):
            if str(e.get("schluessel", "")).startswith("FALSCH"):
                log("   %-10s %-28s %s" % (k, (e.get("name_en") or "")[:28],
                                           e["schluessel"]))
    return zahl


def bildpruefung(index, args):
    """Jedes gestempelte Bild gegen den Basisdruck derselben Karte halten.

    ANLASS (Betreiber, 25.09.2026): im Rarity Switcher von Metang stand
    unter „Prize-Pack-Serie 7 · TEF 114“ das Artwork von Munkidori. Die
    Galerienummer stammt aus der Zeilennummer der PDF-Liste; das war an
    einer einzigen Karte geprueft. Seitdem entscheidet eine MESSUNG, ob
    die Oberflaeche das Bild zeigt (js/app-core.js zeigt nur
    `geprueft: true`).

    Kostet nur beim ersten Mal etwas: ein Eintrag mit Urteil und
    unveraenderter Bildadresse wird nicht erneut geladen.
    """
    if args.ohne_bildpruefung:
        return "Bildpruefung: uebersprungen (--ohne-bildpruefung)"
    try:
        sys.path.insert(0, HERE)
        import pruefe_prizepack_galerie as pp  # noqa: PLC0415
    except Exception as e:  # noqa: BLE001
        return f"Bildpruefung: nicht moeglich ({type(e).__name__}: {e})"
    urteile = pp.pruefe(index, frist=time.time() + args.pruefsekunden, ausgabe=log)
    if not urteile:
        return "Bildpruefung: nichts geurteilt — %s" % pp.bilanz(index)
    pp.eintragen(index, urteile)
    tmp = args.json_out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    os.replace(tmp, args.json_out)
    b = pp.bilanz(index)
    if b["falsch"]:
        log("::warning::%d Prize-Pack-Bilder zeigen nachweislich eine andere Karte — "
            "die Oberflaeche zeigt sie nicht; die Galerienummer muss von Hand "
            "nachgesehen werden" % b["falsch"])
    return "Bildpruefung: %s" % b


def _rows_from_csv(path):
    with open(path, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-verify", action="store_true")
    ap.add_argument("--ohne-bildpruefung", action="store_true",
                    help="die Bildpruefung ueberspringen (sie laedt je offenem "
                         "Eintrag zwei Bilder)")
    ap.add_argument("--pruefsekunden", type=float, default=660.0,
                    help="Frist fuer die Bildpruefung; was sie nicht schafft, "
                         "bleibt offen und wird beim naechsten Lauf gemessen")
    ap.add_argument("--refresh-prices", action="store_true",
                    help="rebuild the JSON (prices) from the existing CSV only — no "
                         "gallery/CDN fetch. For the daily price job.")
    ap.add_argument("--out", default=os.path.join(DATA, "prizepack_official_images.csv"))
    ap.add_argument("--json-out", default=os.path.join(DATA, "prizepack_official_images.json"))
    args = ap.parse_args()

    # Cheap daily path: refresh prices in the JSON from the committed CSV + the
    # (daily-updated) price guide. No CloudFront, so it never hits the rate limit.
    if args.refresh_prices:
        if not os.path.exists(args.out):
            log(f"::error::{args.out} missing — run the full build first")
            return 1
        rows = _rows_from_csv(args.out)
        if not rows:
            log("::error::CSV empty — nothing to refresh")
            return 1
        rows = galerie_korrigieren(rows)
        rows, _ = setcode_berichtigen(rows)
        index = write_json_index(rows, args.json_out)
        # Die Schluesselpruefung braucht kein Netz und gehoert deshalb
        # auch in den taeglichen Weg — sonst stuende das Urteil erst nach
        # dem naechsten Wochenlauf in den Daten.
        zahl = schluesselpruefung(index)
        with open(args.json_out + ".tmp", "w", encoding="utf-8") as f:
            json.dump(index, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        os.replace(args.json_out + ".tmp", args.json_out)
        log("Schluessel: %s" % zahl)
        return 0

    log("Discovering per-series PDF card lists…")
    de_pdfs = gallery_pdf_urls("de-de")
    en_pdfs = gallery_pdf_urls("en-us")
    gallery_series = sorted(de_pdfs)
    log(f"Series in the gallery: {gallery_series}")

    existing = _rows_from_csv(args.out) if os.path.exists(args.out) else []
    have_series = {int(r["series"]) for r in existing if str(r.get("series", "")).isdigit()}

    if not gallery_series and not existing:
        log("::error::no PDF card lists discovered and no existing data")
        return 1

    # A series' card list never changes once published, and we already have it
    # committed — so only fetch the PDFs for series we don't have yet. This stops
    # the weekly job from re-hitting the CloudFront rate limit (403) for data that
    # can't have changed, which was making it fail every week.
    new_series = [s for s in gallery_series if s not in have_series]
    log(f"Have series: {sorted(have_series)} | new to fetch: {new_series}")

    rows = list(existing)
    fetched_new = 0
    for s in new_series:
        try:
            new_rows = build_series(s, de_pdfs[s], en_pdfs.get(s))
            for r in new_rows:  # match the string typing of CSV-loaded rows
                r["series"] = str(r["series"])
                r["gallery_number"] = str(r["gallery_number"])
            rows.extend(new_rows)
            fetched_new += 1
        except Exception as e:  # noqa: BLE001
            log(f"::warning::SE{s} (new) fetch failed — will retry a future run: "
                f"{type(e).__name__}: {e}")

    # We only ever fail when there's genuinely nothing to write; a throttled
    # fetch of an already-known series is a no-op, not an error.
    if not rows:
        log("::error::no rows and no existing data to fall back to")
        return 1

    rows = galerie_korrigieren(rows)
    rows, berichtigt = setcode_berichtigen(rows)
    if berichtigt:
        log(f"{berichtigt} Setkuerzel nach data/prizepack_galerie_korrekturen.json berichtigt")

    # sanity: SE9 #19 should be a Mega Dragonite/Dragoran
    for r in rows:
        if str(r["series"]) == "9" and str(r["gallery_number"]) == "19":
            log(f"sanity SE9 #19 -> {r['name_de']} / {r['name_en']} ({r['set_code']} {r['set_number']})")

    verified = "verification: skipped (no new series fetched)"
    if not args.no_verify and fetched_new:
        checked, ok = verify_images(rows)
        verified = f"verification: {ok}/{checked} sample images are PNG"
        log(verified)

    fields = ["series", "gallery_number", "set_code", "set_number",
              "name_de", "name_en", "image_url_de", "image_url_en"]
    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    os.replace(tmp, args.out)

    # Frontend index: keyed by "SET-NUMBER" (matching the site's card index) so
    # the SPA can offer the official Play!-stamped Prize Pack image as an
    # international print. Later series win on the rare set+number collision.
    index = write_json_index(rows, args.json_out)
    schluessel = schluesselpruefung(index)
    bild = bildpruefung(index, args)
    from collections import Counter
    per = Counter(int(r["series"]) for r in rows)
    log("Per-series counts: " + ", ".join(f"SE{s}={n}" for s, n in sorted(per.items())))
    log(f"Wrote {args.out} — {len(rows)} rows ({fetched_new} new series fetched). "
        f"{verified}. {bild}. Schluessel: {schluessel}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
