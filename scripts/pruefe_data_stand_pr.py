#!/usr/bin/env python3
"""SC-63: Wer in einem PR eine gefuehrte Datendatei von Hand aendert, muss
data/data_stand.json mitziehen (python3 scripts/build_data_stand.py, VOR dem Commit: das Skript stempelt, was
`git status` als geaendert zeigt).

Ohne das zeigt die Seite ein Datum, das nicht zu den Zahlen gehoert, und der
Data Guardian wird erst nach dem Merge rot.

    python3 scripts/pruefe_data_stand_pr.py <basis-ref>

Verglichen wird der Zweig mit seiner Abzweigung von <basis-ref>. Rueckgabe 1,
wenn der Stempel einer geaenderten Datei gleich geblieben ist.
"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_data_stand import gefuehrte_dateien  # noqa: E402


def fehlende(geaendert, gefuehrt, alt, neu):
    """Gefuehrte Dateien, die sich geaendert haben, deren Stempel aber gleich blieb."""
    return sorted(f for f in geaendert if f in gefuehrt and neu.get(f) == alt.get(f))


def git(*a):
    return subprocess.run(["git", *a], check=True, capture_output=True, text=True).stdout


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    basis = git("merge-base", sys.argv[1], "HEAD").strip()
    geaendert = {os.path.basename(z) for z in
                 git("diff", "--name-only", "--diff-filter=AM", basis, "HEAD", "--", "data/").splitlines()}
    alt = json.loads(git("show", basis + ":data/data_stand.json"))["dateien"]
    neu = json.loads(git("show", "HEAD:data/data_stand.json"))["dateien"]
    fehlt = fehlende(geaendert, set(gefuehrte_dateien()), alt, neu)
    for f in fehlt:
        print("::error file=data/%s::Geaendert, aber data_stand.json traegt noch den alten Stand (%s). "
              "Beheben: git reset --soft HEAD~1, python3 scripts/build_data_stand.py, neu committen" % (f, alt.get(f)))
    if not fehlt:
        print("Datenstand stimmt (%d Dateien unter data/ geaendert)." % len(geaendert))
    return 1 if fehlt else 0


if __name__ == "__main__":
    sys.exit(main())
