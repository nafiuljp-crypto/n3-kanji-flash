"""Optional Flask dev server for the N3 kanji study site.

The public site is the static build (build.py → GitHub Pages). This server
renders the same templates from the same data so you can iterate locally.

Every page is available both bare (/week/1/) and under a language prefix
(/ja/week/1/, /en/week/1/) — the templates always emit the prefixed form, so
the prefixed routes are the ones the site actually browses.

    python3 app.py            # http://127.0.0.1:8080 (or TAILSCALE_IP)
"""

import json
import os
import re
import secrets
from pathlib import Path

from flask import Flask, abort, g, jsonify, redirect, render_template, request, session

from build import (bn_pool_for, lesson_items, load_cram_furigana,
                   load_meaning_bn, render_ruby, test_items, ui_strings,
                   week_summary)
from i18n import format_string, get_translations

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

HOST = os.environ.get("TAILSCALE_IP", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8080"))
DEFAULT_LANG = os.environ.get("DEFAULT_LANG", "ja")
LANGS = ("en", "ja")
TYPES = ("radicals", "kanji", "vocab")

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", secrets.token_hex(32))

CRAM_FURIGANA = load_cram_furigana()
app.jinja_env.filters["ruby"] = lambda s: render_ruby(s, CRAM_FURIGANA, allow_u=False)
app.jinja_env.filters["ruby_u"] = lambda s: render_ruby(s, CRAM_FURIGANA, allow_u=True)


def load_curriculum():
    path = DATA_DIR / "curriculum.json"
    if not path.exists():
        raise SystemExit("data/curriculum.json missing — run `python3 curriculum.py` first.")
    return json.loads(path.read_text(encoding="utf-8"))


CURRICULUM = load_curriculum()
WEEKS = CURRICULUM["weeks"]
BY_WEEK = {w["week"]: w for w in WEEKS}
MEANINGS_BN = load_meaning_bn()


def lang_route(rule):
    """Register a view both bare and with the /<lang> prefix the links use."""
    def decorate(view):
        app.add_url_rule(rule, view.__name__ + "_bare", view, defaults={"lang": None})
        app.add_url_rule("/<lang>" + rule, view.__name__ + "_lang", view)
        return view
    return decorate


@app.before_request
def resolve_lang():
    match = re.match(r"^/(en|ja)(?:/|$)", request.path)
    lang = match.group(1) if match else None
    lang = lang or request.args.get("lang") or session.get("lang") or DEFAULT_LANG
    if lang not in LANGS:
        lang = DEFAULT_LANG
    session["lang"] = lang
    g.lang = lang
    g.T = get_translations(lang)


@app.context_processor
def inject_globals():
    return {
        "lang": getattr(g, "lang", DEFAULT_LANG),
        "T": getattr(g, "T", get_translations(DEFAULT_LANG)),
        "supported_langs": ("en", "ja"),
        # Absolute links: the templates are shared with the static build, and
        # relative ones break on nested pages (/ja/week/1/ → ja/week/1/ja/…).
        "base": "/",
        "default_lang": DEFAULT_LANG,
    }


@app.route("/lang/<code>")
def set_lang(code):
    if code not in LANGS:
        abort(404)
    session["lang"] = code
    return redirect(request.referrer or f"/{code}/")


@lang_route("/")
def home(lang=None):
    summaries = [week_summary(w) for w in WEEKS]
    totals = {t: sum(len(w[t]) for w in WEEKS) for t in TYPES}
    cram_path = DATA_DIR / "cram_content.json"
    cram_counts = {"grammar": 50, "vocab": 120, "passages": 10, "questions": 22}
    if cram_path.exists():
        cd = json.loads(cram_path.read_text(encoding="utf-8"))
        cram_counts = {
            "grammar": len(cd.get("grammar", [])),
            "vocab": len(cd.get("vocab", [])),
            "passages": len(cd.get("reading", [])),
            "questions": sum(len(p.get("questions", [])) for p in cd.get("reading", [])),
        }
    practice_path = DATA_DIR / "vocab_practice_2025_12.json"
    practice_count = len(json.loads(practice_path.read_text(encoding="utf-8"))) if practice_path.exists() else 243
    return render_template("home.html", weeks=summaries, totals=totals,
                           practice_count=practice_count, cram_counts=cram_counts)


@app.route("/cram.html")
def cram_page():
    cram_path = DATA_DIR / "cram_content.json"
    practice_path = DATA_DIR / "cram_practice.json"
    if not cram_path.exists() or not practice_path.exists():
        abort(404)
    cram_data = json.loads(cram_path.read_text(encoding="utf-8"))
    cram_practice = json.loads(practice_path.read_text(encoding="utf-8"))
    cram_counts = {
        "grammar": len(cram_data.get("grammar", [])),
        "vocab": len(cram_data.get("vocab", [])),
        "passages": len(cram_data.get("reading", [])),
        "questions": sum(len(p.get("questions", [])) for p in cram_data.get("reading", [])),
        "practice_grammar": len(cram_practice.get("grammar", [])),
        "practice_vocab": len(cram_practice.get("vocab", [])),
        "practice_vocab_context": sum(1 for q in cram_practice.get("vocab", []) if q.get("format") == "context"),
        "practice_vocab_synonym": sum(1 for q in cram_practice.get("vocab", []) if q.get("format") == "synonym"),
        "practice": len(cram_practice.get("grammar", [])) + len(cram_practice.get("vocab", [])),
    }
    return render_template("cram.html", cram=cram_data, cram_practice=cram_practice,
                           cram_counts=cram_counts)


@lang_route("/week/<int:week>/")
def week(week, lang=None):
    data = BY_WEEK.get(week)
    if not data:
        abort(404)
    return render_template("week.html", week={**week_summary(data), "theme": data["theme"]})


@lang_route("/week/<int:week>/learn/<type_>/")
def lesson(week, type_, lang=None):
    data = BY_WEEK.get(week)
    if not data or type_ not in TYPES:
        abort(404)
    T = g.T
    return render_template(
        "lesson.html",
        week=week,
        title=T["learn_" + type_],
        subtitle=T["learn_" + type_ + "_sub"],
        theme=data["theme"],
        page_data={
            "type": type_,
            "week": week,
            "items": lesson_items(data, type_),
            "test_url": f"/{g.lang}/week/{week}/test/{type_}/",
        },
        ui_strings=ui_strings(g.lang),
    )


@lang_route("/test/")
def tests(lang=None):
    return render_template("test_overview.html", weeks=[week_summary(w) for w in WEEKS])


def render_test(type_, weeks, scope, scope_label, back_path, back_label):
    T = g.T
    items = test_items(weeks, type_, MEANINGS_BN)
    bn_pool = bn_pool_for(items)
    return render_template(
        "test.html",
        title=T["test_" + type_],
        scope_label=scope_label,
        back_path=back_path,
        back_label=back_label,
        page_data={
            "type": type_,
            "scope": scope,
            "items": items,
            "bn_pool": bn_pool,
        },
        ui_strings=ui_strings(g.lang),
    )


@lang_route("/week/<int:week>/test/<type_>/")
def week_test(week, type_, lang=None):
    data = BY_WEEK.get(week)
    if not data or type_ not in TYPES:
        abort(404)
    return render_test(type_, [data], f"week{week}",
                       format_string(g.T["week_n"], week=week),
                       f"{g.lang}/week/{week}/",
                       format_string(g.T["back_to_week"], week=week))


@lang_route("/test/<type_>/")
def all_test(type_, lang=None):
    if type_ not in TYPES:
        abort(404)
    return render_test(type_, WEEKS, "all", g.T["all_weeks"],
                       f"{g.lang}/test/", g.T["nav_tests"])


@app.route("/healthz")
def healthz():
    return jsonify({"status": "ok"})


@app.errorhandler(404)
def not_found(e):
    return render_template("404.html"), 404


if __name__ == "__main__":
    print(f"N3 kanji study site on http://{HOST}:{PORT}")
    app.run(host=HOST, port=PORT, debug=False)
