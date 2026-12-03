/* N3 Kanji site — 5-Day JLPT N3 Cram interactivity.
   Vanilla JS, zero dependencies. Works on pre-rendered static HTML (including
   offline / file://) and persists reading answers + mastered vocab locally. */

(function () {
    'use strict';

    var STORAGE_KEY = 'n3cram:v1';
    var FURIGANA_KEY = 'n3cram-furigana:v1';

    function loadFuriganaPref() {
        try {
            var v = localStorage.getItem(FURIGANA_KEY);
            return !(v === 'off' || v === 'false' || v === '0');
        } catch (e) {
            return true;
        }
    }

    function saveFuriganaPref(enabled) {
        try {
            localStorage.setItem(FURIGANA_KEY, enabled ? 'on' : 'off');
        } catch (e) {
            /* private browsing / storage unavailable */
        }
    }

    function loadState() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return { answers: {}, knownVocab: {} };
            var parsed = JSON.parse(raw);
            return {
                answers: (parsed && typeof parsed.answers === 'object' && parsed.answers) ? parsed.answers : {},
                knownVocab: (parsed && typeof parsed.knownVocab === 'object' && parsed.knownVocab) ? parsed.knownVocab : {}
            };
        } catch (e) {
            return { answers: {}, knownVocab: {} };
        }
    }

    function saveState(state) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) {
            /* private browsing / storage unavailable */
        }
    }

    function initCram() {
        var app = document.getElementById('cram-app');
        if (!app) return;

        var state = loadState();
        var subnav = document.getElementById('cram-subnav');

        /* ---------- 0. Furigana ON/OFF toggle ---------- */
        var furiganaBtn = document.getElementById('furigana-toggle');
        var furiganaOn = loadFuriganaPref();

        function applyFurigana(enabled) {
            document.documentElement.setAttribute('data-furigana', enabled ? 'on' : 'off');
            if (!furiganaBtn) return;
            furiganaBtn.classList.toggle('is-active', enabled);
            furiganaBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
            var stateEl = furiganaBtn.querySelector('[data-furigana-state]');
            if (stateEl) stateEl.textContent = enabled ? 'ON' : 'OFF';
        }

        applyFurigana(furiganaOn);
        if (furiganaBtn) {
            furiganaBtn.addEventListener('click', function () {
                furiganaOn = !furiganaOn;
                saveFuriganaPref(furiganaOn);
                applyFurigana(furiganaOn);
            });
        }

        /* ---------- 1. Section tabs ---------- */
        if (subnav) {
            subnav.addEventListener('click', function (e) {
                var tab = e.target.closest('.cram-tab');
                if (!tab) return;
                var target = tab.getAttribute('data-section');
                subnav.querySelectorAll('.cram-tab').forEach(function (btn) {
                    var active = btn === tab;
                    btn.classList.toggle('is-active', active);
                    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                app.querySelectorAll('[data-section-panel]').forEach(function (sec) {
                    var name = sec.getAttribute('data-section-panel');
                    sec.hidden = (target !== 'all' && name !== target);
                });
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        /* ---------- 2. Grammar filters & self-check ---------- */
        var gToolbar = document.getElementById('grammar-toolbar');
        var gGrid = document.getElementById('grammar-grid');
        var gHideBtn = document.getElementById('grammar-hide-toggle');

        if (gToolbar && gGrid) {
            gToolbar.addEventListener('click', function (e) {
                var pill = e.target.closest('[data-gfamily]');
                if (pill) {
                    var fam = pill.getAttribute('data-gfamily');
                    gToolbar.querySelectorAll('[data-gfamily]').forEach(function (b) {
                        var active = b === pill;
                        b.classList.toggle('is-active', active);
                        b.setAttribute('aria-pressed', active ? 'true' : 'false');
                    });
                    gGrid.querySelectorAll('.grammar-card').forEach(function (card) {
                        card.hidden = (fam !== 'all' && card.getAttribute('data-gfamily') !== fam);
                    });
                    return;
                }
                if (gHideBtn && e.target.closest('#grammar-hide-toggle')) {
                    var hiding = gGrid.classList.toggle('is-hidden-answers');
                    gHideBtn.classList.toggle('is-active', hiding);
                    gHideBtn.setAttribute('aria-pressed', hiding ? 'true' : 'false');
                    gHideBtn.textContent = hiding ? 'Show all meanings' : 'Hide meanings (self-check)';
                    if (hiding) {
                        gGrid.querySelectorAll('.grammar-card.is-revealed').forEach(function (c) {
                            c.classList.remove('is-revealed');
                        });
                    }
                }
            });

            function toggleGrammarPeek(card) {
                if (!card || !gGrid.classList.contains('is-hidden-answers')) return;
                card.classList.toggle('is-revealed');
            }
            gGrid.addEventListener('click', function (e) {
                toggleGrammarPeek(e.target.closest('.grammar-card'));
            });
            gGrid.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    var card = e.target.closest('.grammar-card');
                    if (card && gGrid.classList.contains('is-hidden-answers')) {
                        e.preventDefault();
                        toggleGrammarPeek(card);
                    }
                }
            });
        }

        /* ---------- 3. Vocab filters, self-check & mastered state ---------- */
        var vToolbar = document.getElementById('vocab-toolbar');
        var vGrid = document.getElementById('vocab-grid');
        var currentTier = 'all';
        var hideKnown = false;

        function applyVocabFilters() {
            if (!vGrid) return;
            var knownCount = 0;
            vGrid.querySelectorAll('.vocab-card').forEach(function (card) {
                var vid = card.getAttribute('data-vid');
                var isKnown = !!state.knownVocab[vid];
                if (isKnown) knownCount += 1;
                card.classList.toggle('is-known', isKnown);
                var btn = card.querySelector('.vc-know-btn');
                if (btn) {
                    btn.setAttribute('aria-pressed', isKnown ? 'true' : 'false');
                    btn.textContent = isKnown ? '✓ Mastered' : '✓ Know';
                }
                var tierMatch = (currentTier === 'all' || card.getAttribute('data-vtier') === currentTier);
                card.hidden = !tierMatch || (hideKnown && isKnown);
            });
            document.querySelectorAll('[data-vocab-known]').forEach(function (el) {
                el.textContent = String(knownCount);
            });
        }

        if (vToolbar && vGrid) {
            vToolbar.addEventListener('click', function (e) {
                var pill = e.target.closest('[data-vtier]');
                if (pill) {
                    currentTier = pill.getAttribute('data-vtier');
                    vToolbar.querySelectorAll('[data-vtier]').forEach(function (b) {
                        var active = b === pill;
                        b.classList.toggle('is-active', active);
                        b.setAttribute('aria-pressed', active ? 'true' : 'false');
                    });
                    applyVocabFilters();
                    return;
                }
                var hrBtn = e.target.closest('#vocab-hide-reading');
                if (hrBtn) {
                    var hr = vGrid.classList.toggle('hide-reading');
                    hrBtn.classList.toggle('is-active', hr);
                    hrBtn.setAttribute('aria-pressed', hr ? 'true' : 'false');
                    vGrid.querySelectorAll('.vocab-card.is-peeked').forEach(function (c) {
                        c.classList.remove('is-peeked');
                    });
                    return;
                }
                var hmBtn = e.target.closest('#vocab-hide-meaning');
                if (hmBtn) {
                    var hm = vGrid.classList.toggle('hide-meaning');
                    hmBtn.classList.toggle('is-active', hm);
                    hmBtn.setAttribute('aria-pressed', hm ? 'true' : 'false');
                    vGrid.querySelectorAll('.vocab-card.is-peeked').forEach(function (c) {
                        c.classList.remove('is-peeked');
                    });
                    return;
                }
                var hkBtn = e.target.closest('#vocab-hide-known');
                if (hkBtn) {
                    hideKnown = !hideKnown;
                    hkBtn.classList.toggle('is-active', hideKnown);
                    hkBtn.setAttribute('aria-pressed', hideKnown ? 'true' : 'false');
                    applyVocabFilters();
                }
            });

            vGrid.addEventListener('click', function (e) {
                var knowBtn = e.target.closest('[data-know-vid]');
                if (knowBtn) {
                    var vid = knowBtn.getAttribute('data-know-vid');
                    if (state.knownVocab[vid]) {
                        delete state.knownVocab[vid];
                    } else {
                        state.knownVocab[vid] = true;
                    }
                    saveState(state);
                    applyVocabFilters();
                    return;
                }
                if (e.target.closest('[data-vc-toggle]')) {
                    var card = e.target.closest('.vocab-card');
                    if (card && (vGrid.classList.contains('hide-reading') || vGrid.classList.contains('hide-meaning'))) {
                        card.classList.toggle('is-peeked');
                    }
                }
            });

            applyVocabFilters();
        }

        /* ---------- 4. Reading practice tap-to-answer & scoring ---------- */
        var rToolbar = document.getElementById('reading-toolbar');
        var rList = document.getElementById('reading-list');

        function renderQuestion(qEl, chosenIndex) {
            var answerIdx = parseInt(qEl.getAttribute('data-answer'), 10);
            var explainEl = qEl.querySelector('.cram-explain');
            var verdictEl = explainEl ? explainEl.querySelector('[data-verdict]') : null;
            var opts = qEl.querySelectorAll('.cram-opt');

            if (chosenIndex === undefined || chosenIndex === null) {
                opts.forEach(function (btn) {
                    btn.disabled = false;
                    btn.classList.remove('is-answer', 'is-wrong');
                });
                if (explainEl) {
                    explainEl.hidden = true;
                    explainEl.classList.remove('is-ok', 'is-bad');
                }
                return;
            }

            var ok = (chosenIndex === answerIdx);
            opts.forEach(function (btn) {
                var idx = parseInt(btn.getAttribute('data-opt'), 10);
                btn.disabled = true;
                btn.classList.toggle('is-answer', idx === answerIdx);
                btn.classList.toggle('is-wrong', !ok && idx === chosenIndex);
            });
            if (explainEl) {
                explainEl.hidden = false;
                explainEl.classList.toggle('is-ok', ok);
                explainEl.classList.toggle('is-bad', !ok);
                if (verdictEl) {
                    verdictEl.textContent = ok
                        ? '✓ Correct (Option ' + (answerIdx + 1) + ')'
                        : '✕ Incorrect — Correct answer: Option ' + (answerIdx + 1);
                }
            }
        }

        function updateReadingScores() {
            if (!rList) return;
            var totalCorrect = 0;
            var totalAnswered = 0;

            rList.querySelectorAll('.reading-card').forEach(function (card) {
                var pid = card.getAttribute('data-pid');
                var pQuestions = card.querySelectorAll('.cram-question');
                var pCorrect = 0;
                pQuestions.forEach(function (qEl) {
                    var qid = qEl.getAttribute('data-qid');
                    var ans = parseInt(qEl.getAttribute('data-answer'), 10);
                    if (Object.prototype.hasOwnProperty.call(state.answers, qid)) {
                        totalAnswered += 1;
                        if (state.answers[qid] === ans) {
                            totalCorrect += 1;
                            pCorrect += 1;
                        }
                    }
                });
                var scoreEl = card.querySelector('[data-pscore="' + pid + '"]');
                if (scoreEl) {
                    scoreEl.textContent = pCorrect + ' / ' + pQuestions.length;
                }
            });

            document.querySelectorAll('[data-reading-correct]').forEach(function (el) {
                el.textContent = String(totalCorrect);
            });
            document.querySelectorAll('[data-reading-answered]').forEach(function (el) {
                el.textContent = String(totalAnswered);
            });
        }

        if (rToolbar && rList) {
            /* Restore any previously answered reading questions */
            rList.querySelectorAll('.cram-question').forEach(function (qEl) {
                var qid = qEl.getAttribute('data-qid');
                if (Object.prototype.hasOwnProperty.call(state.answers, qid)) {
                    renderQuestion(qEl, state.answers[qid]);
                }
            });
            updateReadingScores();

            rToolbar.addEventListener('click', function (e) {
                var pill = e.target.closest('[data-rtype]');
                if (pill) {
                    var rtype = pill.getAttribute('data-rtype');
                    rToolbar.querySelectorAll('[data-rtype]').forEach(function (b) {
                        var active = b === pill;
                        b.classList.toggle('is-active', active);
                        b.setAttribute('aria-pressed', active ? 'true' : 'false');
                    });
                    rList.querySelectorAll('.reading-card').forEach(function (card) {
                        card.hidden = (rtype !== 'all' && card.getAttribute('data-rtype') !== rtype);
                    });
                    return;
                }
                if (e.target.closest('#reading-reset-all')) {
                    rList.querySelectorAll('.cram-question').forEach(function (qEl) {
                        delete state.answers[qEl.getAttribute('data-qid')];
                        renderQuestion(qEl, null);
                    });
                    saveState(state);
                    updateReadingScores();
                }
            });

            rList.addEventListener('click', function (e) {
                var optBtn = e.target.closest('.cram-opt');
                if (optBtn && !optBtn.disabled) {
                    var qEl = optBtn.closest('.cram-question');
                    if (!qEl) return;
                    var qid = qEl.getAttribute('data-qid');
                    var chosen = parseInt(optBtn.getAttribute('data-opt'), 10);
                    state.answers[qid] = chosen;
                    saveState(state);
                    renderQuestion(qEl, chosen);
                    updateReadingScores();
                    return;
                }
                var resetBtn = e.target.closest('[data-reset-pid]');
                if (resetBtn) {
                    var pid = resetBtn.getAttribute('data-reset-pid');
                    var card = rList.querySelector('.reading-card[data-pid="' + pid + '"]');
                    if (!card) return;
                    card.querySelectorAll('.cram-question').forEach(function (qEl) {
                        delete state.answers[qEl.getAttribute('data-qid')];
                        renderQuestion(qEl, null);
                    });
                    saveState(state);
                    updateReadingScores();
                }
            });
        }

        /* ---------- 5. Practice drills (50 Grammar + 120 Vocab) ---------- */
        var pToolbar = document.getElementById('practice-toolbar');
        var pList = document.getElementById('practice-list');
        var pFilter = 'all';
        var hideAnswered = false;

        function applyPracticeFilters() {
            if (!pList) return;
            pList.querySelectorAll('.practice-group-card').forEach(function (groupCard) {
                var visibleCount = 0;
                groupCard.querySelectorAll('.practice-qcard').forEach(function (qEl) {
                    var qid = qEl.getAttribute('data-qid');
                    var grp = qEl.getAttribute('data-pgroup');
                    var fmt = qEl.getAttribute('data-pformat');
                    var isAnswered = Object.prototype.hasOwnProperty.call(state.answers, qid);
                    var filterMatch = (
                        pFilter === 'all' ||
                        pFilter === grp ||
                        pFilter === fmt
                    );
                    var show = filterMatch && !(hideAnswered && isAnswered);
                    qEl.hidden = !show;
                    if (show) visibleCount += 1;
                });
                groupCard.hidden = (visibleCount === 0);
            });
        }

        function updatePracticeScores() {
            if (!pList) return;
            var totalCorrect = 0;
            var totalAnswered = 0;

            pList.querySelectorAll('.practice-group-card').forEach(function (groupCard) {
                var grp = groupCard.getAttribute('data-pgroup');
                var pQuestions = groupCard.querySelectorAll('.practice-qcard');
                var pCorrect = 0;
                pQuestions.forEach(function (qEl) {
                    var qid = qEl.getAttribute('data-qid');
                    var ans = parseInt(qEl.getAttribute('data-answer'), 10);
                    if (Object.prototype.hasOwnProperty.call(state.answers, qid)) {
                        totalAnswered += 1;
                        if (state.answers[qid] === ans) {
                            totalCorrect += 1;
                            pCorrect += 1;
                        }
                    }
                });
                var scoreEl = groupCard.querySelector('[data-pgscore="' + grp + '"]');
                if (scoreEl) {
                    scoreEl.textContent = pCorrect + ' / ' + pQuestions.length;
                }
            });

            document.querySelectorAll('[data-practice-correct]').forEach(function (el) {
                el.textContent = String(totalCorrect);
            });
            document.querySelectorAll('[data-practice-answered]').forEach(function (el) {
                el.textContent = String(totalAnswered);
            });
        }

        if (pToolbar && pList) {
            pList.querySelectorAll('.practice-qcard').forEach(function (qEl) {
                var qid = qEl.getAttribute('data-qid');
                if (Object.prototype.hasOwnProperty.call(state.answers, qid)) {
                    renderQuestion(qEl, state.answers[qid]);
                }
            });
            updatePracticeScores();
            applyPracticeFilters();

            pToolbar.addEventListener('click', function (e) {
                var pill = e.target.closest('[data-pfilter]');
                if (pill) {
                    pFilter = pill.getAttribute('data-pfilter');
                    pToolbar.querySelectorAll('[data-pfilter]').forEach(function (b) {
                        var active = b === pill;
                        b.classList.toggle('is-active', active);
                        b.setAttribute('aria-pressed', active ? 'true' : 'false');
                    });
                    applyPracticeFilters();
                    return;
                }
                var haBtn = e.target.closest('#practice-hide-answered');
                if (haBtn) {
                    hideAnswered = !hideAnswered;
                    haBtn.classList.toggle('is-active', hideAnswered);
                    haBtn.setAttribute('aria-pressed', hideAnswered ? 'true' : 'false');
                    applyPracticeFilters();
                    return;
                }
                if (e.target.closest('#practice-reset-all')) {
                    pList.querySelectorAll('.practice-qcard').forEach(function (qEl) {
                        delete state.answers[qEl.getAttribute('data-qid')];
                        renderQuestion(qEl, null);
                    });
                    saveState(state);
                    updatePracticeScores();
                    applyPracticeFilters();
                }
            });

            pList.addEventListener('click', function (e) {
                var optBtn = e.target.closest('.cram-opt');
                if (optBtn && !optBtn.disabled) {
                    var qEl = optBtn.closest('.practice-qcard');
                    if (!qEl) return;
                    var qid = qEl.getAttribute('data-qid');
                    var chosen = parseInt(optBtn.getAttribute('data-opt'), 10);
                    state.answers[qid] = chosen;
                    saveState(state);
                    renderQuestion(qEl, chosen);
                    updatePracticeScores();
                    return;
                }
                var resetBtn = e.target.closest('[data-reset-pgroup]');
                if (resetBtn) {
                    var grp = resetBtn.getAttribute('data-reset-pgroup');
                    var groupCard = pList.querySelector('.practice-group-card[data-pgroup="' + grp + '"]');
                    if (!groupCard) return;
                    groupCard.querySelectorAll('.practice-qcard').forEach(function (qEl) {
                        delete state.answers[qEl.getAttribute('data-qid')];
                        renderQuestion(qEl, null);
                    });
                    saveState(state);
                    updatePracticeScores();
                    applyPracticeFilters();
                }
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCram);
    } else {
        initCram();
    }
})();
