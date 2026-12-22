"""MC-02: duenne Decks verdraengen keine belegten aus der Anzeigeliste."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import build_deckempfehlung as b  # noqa: E402


def test_anzeige_kommt_aus_der_ganzen_rangfolge():
    duenn = {f"d{i:02}": 90.0 - i / 10 for i in range(24)}
    belegt = {f"b{i:02}": 30.0 - i for i in range(12)}
    score = {**duenn, **belegt}
    d1 = {k: (3 if k in duenn else b.MIN_ANZEIGE) for k in score}
    voll, zeigen = b.ranglisten(score, {"namen": {}, "d1": d1, "roh": score})
    assert len(voll) == 25
    assert [e["schluessel"] for e in zeigen] == [f"b{i:02}" for i in range(10)]
    assert all(e["ankerspieler"] >= b.MIN_ANZEIGE for e in zeigen)
