#!/usr/bin/env python3
"""Integrity checker for the 5-Day JLPT N3 Cram page (data + built HTML).

Verifies:
  1. data/cram_content.json schema, counts, unique IDs, valid 4-option answers.
  2. dist/cram.html and root cram.html render all sections, cards, passages,
     questions, options, explanations, site-wide lock, and dark-mode bootstrap.
  3. Navbar link to cram.html exists across all built pages, and home entry
     cards exist on both /en/ and /ja/ index pages.
"""

import html as html_lib
import json
import subprocess
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_FILE = BASE_DIR / "data" / "cram_content.json"
DIST = BASE_DIR / "dist"


def main():
    failures = []
    checks = 0

    def check(cond, msg):
        nonlocal checks
        checks += 1
        if not cond:
            failures.append(msg)

    check(DATA_FILE.exists(), f"Missing {DATA_FILE}")
    cram = json.loads(DATA_FILE.read_text(encoding="utf-8"))

    # 1. Schema & content checks
    for k in ("meta", "tactics", "grammar", "vocab", "reading"):
        check(k in cram and bool(cram[k]), f"Missing top-level section: {k}")

    grammar = cram["grammar"]
    vocab = cram["vocab"]
    reading = cram["reading"]
    all_qs = [q for p in reading for q in p["questions"]]

    check(40 <= len(grammar) <= 60, f"Grammar count out of 40..60: {len(grammar)}")
    check(100 <= len(vocab) <= 150, f"Vocab count out of 100..150: {len(vocab)}")
    check(8 <= len(reading) <= 10, f"Reading passage count out of 8..10: {len(reading)}")
    check(len(all_qs) >= 16, f"Too few reading questions: {len(all_qs)}")

    check(len({g["id"] for g in grammar}) == len(grammar), "Duplicate grammar IDs")
    check(len({v["id"] for v in vocab}) == len(vocab), "Duplicate vocab IDs")
    check(len({v["word"] for v in vocab}) == len(vocab), "Duplicate vocab words")
    check(len({p["id"] for p in reading}) == len(reading), "Duplicate reading passage IDs")
    check(len({q["id"] for q in all_qs}) == len(all_qs), "Duplicate question IDs")

    for g in grammar:
        for field in ("pattern", "formation", "family", "meaning", "example_jp", "example_en"):
            check(bool(g.get(field)), f"Grammar {g.get('id')} missing {field}")

    for v in vocab:
        for field in ("word", "reading", "meaning", "tier", "pos"):
            check(bool(v.get(field)), f"Vocab {v.get('id')} missing {field}")

    r_types = {p["type"] for p in reading}
    for required_type in ("short", "medium", "long", "info"):
        check(required_type in r_types, f"Missing reading passage type: {required_type}")

    for p in reading:
        check(bool(p.get("paragraphs")), f"Passage {p['id']} has empty paragraphs")
        check(bool(p.get("questions")), f"Passage {p['id']} has no questions")
        for q in p["questions"]:
            opts = q.get("options", [])
            check(len(opts) == 4, f"Question {q['id']} does not have 4 options")
            check(len(set(opts)) == 4, f"Question {q['id']} has duplicate options")
            check(q.get("answer") in (0, 1, 2, 3), f"Question {q['id']} bad answer index")
            check(len(q.get("explanation", "")) >= 15, f"Question {q['id']} explanation too short")

    # 2. Check built HTML in both dist/ and repo root
    for label, html_path in (("dist/cram.html", DIST / "cram.html"), ("cram.html", BASE_DIR / "cram.html")):
        check(html_path.exists(), f"Missing built HTML: {label}")
        if not html_path.exists():
            continue
        raw = html_path.read_text(encoding="utf-8")
        unesc = html_lib.unescape(raw)
        check('id="lock-screen"' in raw and "n3lock:v1" in raw, f"{label} missing site password lock")
        check('id="theme-toggle"' in raw and "n3theme:v1" in raw, f"{label} missing dark-mode toggle")
        check("/n3-kanji-flash/static/cram.css" in raw, f"{label} missing cram.css")
        check("/n3-kanji-flash/static/cram.js" in raw, f"{label} missing cram.js")
        for sec in ("tactics", "grammar", "vocab", "reading"):
            check(f'id="sec-{sec}"' in raw, f"{label} missing section {sec}")
        check(raw.count('class="grammar-card"') == len(grammar), f"{label} grammar card count mismatch")
        check(raw.count('class="vocab-card"') == len(vocab), f"{label} vocab card count mismatch")
        check(raw.count('class="reading-card"') == len(reading), f"{label} reading card count mismatch")
        check(raw.count('class="cram-question"') == len(all_qs), f"{label} question count mismatch")
        check(raw.count('class="cram-opt"') == len(all_qs) * 4, f"{label} option button count mismatch")
        for g in grammar:
            check(g["pattern"] in unesc, f"{label} missing grammar pattern {g['id']}")
        for v in vocab:
            check(v["word"] in unesc, f"{label} missing vocab word {v['id']}")
        for p in reading:
            check(p["title"] in unesc, f"{label} missing passage {p['id']}")
            for q in p["questions"]:
                check(q["stem"] in unesc, f"{label} missing stem {q['id']}")
                check(q["explanation"] in unesc, f"{label} missing explanation {q['id']}")

    # 3. Check navbar + home links in built pages
    check((DIST / "data" / "cram_content.json").exists(), "Missing dist/data/cram_content.json")
    for lang in ("en", "ja"):
        for root_dir in (DIST, BASE_DIR):
            idx = root_dir / lang / "index.html"
            check(idx.exists(), f"Missing {idx}")
            if idx.exists():
                txt = idx.read_text(encoding="utf-8")
                check('href="/n3-kanji-flash/cram.html"' in txt, f"{idx} missing cram.html link")
                check("cram-entry-card" in txt, f"{idx} missing home cram-entry-card")

    # 4. Syntax check static/cram.js via node
    res = subprocess.run(["node", "--check", str(BASE_DIR / "static" / "cram.js")],
                         capture_output=True, text=True)
    check(res.returncode == 0, f"cram.js syntax error: {res.stderr}")

    print(f"cram counts: {len(grammar)} grammar, {len(vocab)} vocab, {len(reading)} passages, {len(all_qs)} questions")
    print(f"checks: {checks}; failures: {len(failures)}")
    for f in failures[:20]:
        print("  FAIL:", f)
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
