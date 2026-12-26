"""SC-63: Datendatei im PR geaendert, data_stand.json vergessen -> rot vor dem Merge."""
import json
import subprocess
import sys
from pathlib import Path

W = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(W / "scripts"))
import pruefe_data_stand_pr as p  # noqa: E402


def test_nur_gefuehrte_dateien_mit_altem_stempel():
    alt = {"a.csv": "1", "b.csv": "1"}
    neu = {"a.csv": "1", "b.csv": "2"}
    assert p.fehlende({"a.csv", "b.csv", "fremd.json"}, {"a.csv", "b.csv"}, alt, neu) == ["a.csv"]
    assert p.fehlende(set(), {"a.csv"}, alt, neu) == []
    assert p.fehlende({"neu.csv"}, {"neu.csv"}, alt, neu) == ["neu.csv"], "neue Datei ganz ohne Stempel"


def test_gegen_ein_echtes_repo(tmp_path):
    def git(*a):
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=tmp_path, check=True, capture_output=True)
    (tmp_path / "data").mkdir()
    name = sorted(p.gefuehrte_dateien())[0]
    stand = tmp_path / "data" / "data_stand.json"
    stand.write_text(json.dumps({"dateien": {name: "alt"}}))
    (tmp_path / "data" / name).write_text("x\n")
    git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-qm", "a")
    git("checkout", "-qb", "zweig")
    (tmp_path / "data" / name).write_text("y\n"); git("commit", "-qam", "b")

    def lauf():
        return subprocess.run([sys.executable, str(W / "scripts" / "pruefe_data_stand_pr.py"), "main"],
                              cwd=tmp_path, capture_output=True, text=True)
    r = lauf()
    assert r.returncode == 1 and name in r.stdout, r.stdout + r.stderr
    stand.write_text(json.dumps({"dateien": {name: "neu"}})); git("commit", "-qam", "c")
    assert lauf().returncode == 0


def test_wz71_umbenannt_mit_altem_stempel(tmp_path):
    """SC-78: Datei umbenannt, der neue Name traegt den alten Stand -> rot."""
    def git(*a):
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=tmp_path, check=True, capture_output=True)
    (tmp_path / "data").mkdir()
    alt, neu = sorted(p.gefuehrte_dateien())[:2]
    stand = tmp_path / "data" / "data_stand.json"
    stand.write_text(json.dumps({"dateien": {alt: "2020-01-01T00:00:00+00:00"}}))
    (tmp_path / "data" / alt).write_text("inhalt der bleibt\n" * 20)
    git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-qm", "a")
    git("checkout", "-qb", "zweig")
    git("mv", "data/" + alt, "data/" + neu)
    stand.write_text(json.dumps({"dateien": {neu: "2020-01-01T00:00:00+00:00"}}))
    git("commit", "-qam", "b")

    def lauf():
        return subprocess.run([sys.executable, str(W / "scripts" / "pruefe_data_stand_pr.py"), "main"],
                              cwd=tmp_path, capture_output=True, text=True)
    r = lauf()
    assert r.returncode == 1 and neu in r.stdout, r.stdout + r.stderr
    stand.write_text(json.dumps({"dateien": {neu: "2999-01-01T00:00:00+00:00"}})); git("commit", "-qam", "c")
    assert lauf().returncode == 0


def test_steht_im_pr_ablauf_mit_ganzer_historie():
    import yaml
    y = yaml.safe_load((W / ".github/workflows/data-consistency.yml").read_text(encoding="utf-8"))
    s = y["jobs"]["cross-surface"]["steps"]
    lauf = [x for x in s if str(x.get("run", "")).startswith("python3 scripts/pruefe_data_stand_pr.py")]
    assert len(lauf) == 1 and "pull_request" in lauf[0]["if"]
    assert _tiefe(s[0]["with"]["fetch-depth"], "pull_request") == 0
    assert _tiefe(s[0]["with"]["fetch-depth"], "push") == 1


def _tiefe(ausdruck, ereignis):
    """Wertet „a (==|!=) 'x' && w || s“ wie GitHub aus: 0 gilt als falsch."""
    import re
    m = re.fullmatch(r"\$\{\{ github\.event_name (==|!=) '(\w+)' && (\d+) \|\| (\d+) \}\}", ausdruck)
    assert m, ausdruck
    trifft = (ereignis == m[2]) == (m[1] == "==")
    return (trifft and int(m[3])) or int(m[4])


def test_die_auswertung_kennt_die_null_falle():
    assert _tiefe("${{ github.event_name == 'pull_request' && 0 || 1 }}", "pull_request") == 1
