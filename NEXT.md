# Next

## Checkpoint (2026-12-11)
- Code: committed and pushed on `main` (4 commits). Tests pass (23).
  Browser checks are still to do.
- Database (not in Git): 2233 book questions (2238 with the AI set), all loading.
  (The diagram files vanished for a while on 2026-12-11: deleting them in the
  phone gallery deleted the real files. An empty `database/.nomedia` now hides
  them from gallery apps. Keep it there.)
  - Abhyas Quantitative Aptitude: `bank/2026-12-11-abhyas-quantitative-aptitude.json`
    (251 of 260), figures `diagrams/abhyas-qa/`. `imports/General_Aptitude/review-notes.md`:
    Q252–260 still need their charts, and 11 questions are flagged.
    Wrong book keys 23, 62, 155, 172 now store the worked answer.
  - Abhyas Analytical Aptitude: `bank/2026-12-11-abhyas-analytical-aptitude.json`
    (139 of 140), figures `diagrams/abhyas-aa/` (webp crops of the scan).
    `imports/abhyas-aa/review-notes.md`: wrong book keys 21, 25, 50, 51, 103
    store the worked answer; Q114–118 setting reconstructed; 9 carry a `source.note`.
  - Abhyas Linear Algebra (Engineering Mathematics): `bank/2026-12-11-abhyas-linear-algebra.json`
    (153 of 153; no figures). `imports/abhyas-la/review-notes.md`: wrong keys
    109, 126, 139, 140 corrected; texts of 5, 7, 16 fixed; 5 topics marked DA only.
  - Abhyas Spatial Aptitude: `bank/2026-12-11-abhyas-spatial-aptitude.json`
    (19 of 22), figures `diagrams/abhyas-sa/`. `imports/abhyas-sa/review-notes.md`:
    Q6 and Q16 have no printed figure, Q11 repeats Analytical Q43.
  - Abhyas Basic Calculus (Engineering Mathematics): `bank/2026-12-11-abhyas-basic-calculus.json`
    (172 of 172), figure `diagrams/abhyas-bc/q164.webp`. `imports/abhyas-bc/review-notes.md`:
    wrong keys 27, 64, 71, 106, 118, 123, 158 corrected; 9 carry a `source.note`.
  - Abhyas Probability and Statistics: `bank/2026-12-11-abhyas-probability-statistics.json`
    (176 of 177; Q166 cut off in the scan). `imports/abhyas-ps/review-notes.md`: the key
    prints (a) as (d) up to Q111, 22 answers corrected; Q161–177 DA only.
  - Abhyas C Programming (6 chapters): `bank/2026-12-11-abhyas-c-programming.json`
    (219 of 220; ids `abhyas-cp-c<chapter>-qNNN`, CS only). `imports/abhyas-cp/review-notes.md`:
    Ch 2 Q8 (a repeat) left out, 9 garbled questions rebuilt, 9 wrong keys corrected,
    37 carry a `source.note`.
  - Abhyas Data Structure (5 chapters): `bank/2026-12-11-abhyas-data-structure.json`
    (225; ids `abhyas-ds-c<chapter>-qNNN`, CS only), figures in `diagrams/abhyas-ds/`.
    `imports/abhyas-ds/review-notes.md`: the Arrays key is missing from the PDF (worked
    answers), Tree Q100 is missing, 9 wrong keys corrected, 37 carry a `source.note`.
  - Abhyas Algorithms (5 chapters): `bank/2026-12-11-abhyas-algorithms.json`
    (301; ids `abhyas-algo-c<chapter>-qNNN`; chapters 1, 2, 5 CS+DA, Greedy and DP CS
    only), 32 figures in `diagrams/abhyas-algo/`. `imports/abhyas-algo/review-notes.md`:
    3 duplicates and 3 questions missing from the PDF left out, 14 wrong keys corrected,
    59 carry a `source.note`.
  - Abhyas Operating System (4 chapters): `bank/2026-12-11-abhyas-operating-system.json`
    (322; ids `abhyas-os-c<chapter>-qNNN`, CS only; topic set per question where a
    chapter strays), 3 figures in `diagrams/abhyas-os/`. `imports/abhyas-os/review-notes.md`:
    nothing left out, 11 wrong keys corrected, 23 carry a `source.note`.
  - Abhyas Digital Logic (5 chapters): `bank/2026-12-11-abhyas-digital-logic.json`
    (256; ids `abhyas-dl-c<chapter>-qNNN`, CS only), 80 figures in `diagrams/abhyas-dl/`.
    `imports/abhyas-dl/review-notes.md`: 6 duplicates left out, 13 wrong keys corrected,
    40 carry a `source.note`; Ch5 Q19, Q20, Q58, Q68 follow the key (figures unclear).
- Quantitative Aptitude count: all 251 load; the app showed 241 because "Not seen yet"
  hides the 10 questions of the 2026-12-11 test. Only Q252–260 (charts) are missing.
- Catalog: "Snatial Antitude" renamed to "Spatial Aptitude" (id `ga-spatial` unchanged).
- Cleanup (2026-12-11, approved): deleted `database/imports/General_Aptitude/old/`,
  `database/diagrams/ga-all-b3/`, `source/tests/fixtures/`, and
  `patches/phase-1.patch` and `phase-2a.patch`. All database JSON was
  rewritten in the compact layout (34% smaller, data verified identical). New
  files use the same layout.
- The app writes new files only. It never overwrites or deletes:
  `database/history/` (tests), `database/reviews/` (answer verdicts),
  `database/bank/*-online.json` (AI sets).
- Next action: browser checks below; then the next book PDF, or Phase 4 (APK).
- Resume check, from `source/`: `git log --oneline -3; git status --short`,
  then `python3 -m unittest discover -s tests`.

## Done
- Phase 1: web test, scoring, calculator, demo questions, catalog.
- Phase 2a: bank format, loading, duplicates and conflicts, counts.
- Phase 2b-1: bulk book importer. `--check` validates without writing a patch.
- Phase 2b-2: `/diagrams/...` is served only from `database/diagrams/`, with no
  path escape and the local host check. SVGs get a sandbox CSP. Figures are shown
  in the test and in the review, and a missing file shows a note. Reload bank
  shows the time.
- Phase 2b-3: filters (exam, subjects, topics with their parent subject, count,
  difficulty), the eligible count, a varied pick (least seen first), and Offline start.
- Phase 2c: history (`POST/GET /api/history`) and the dashboard (overall,
  weekly, strong/weak/too little data, history filtered by exam and mode,
  reopen for review).
- Phase 3: Online prompt, paste or upload, checking, "N of M ready" across
  replies (kept in the browser), reuse of matching bank questions, save to the
  bank (`POST /api/bank/batch`), then start. Previous-year option. AI doubts listed.

- Accuracy round: answer status and reviews (`web/js/quality.js`,
  `GET/POST /api/reviews`), Online cross-check, catalog topics for the 6 empty
  subjects (153 topics now), full mock with sections, time per question
  (engine `timeOn`), recency-weighted topics with a confidence range, marks lost
  to negative marking, slow mistakes, mistakes test, new UI and input fields.

## Checks run (by Claude)
- Accuracy round: 22 tests OK. `tests/rules_check.mjs` has 20 checks,
  including answer status, disputed questions excluded, cross-check matching,
  an AI cannot mark itself checked, the mock pattern of 65/100 with sections,
  time per question, the mistakes cycle, Wilson range, recency weighting and
  negative marks. A live server served every new module and `/api/reviews`.
- `python3 -m unittest discover -s tests`: 21 tests, OK. These cover diagram types,
  traversal, symlink and Host checks, history saved once, foreign writes refused,
  Online batch files, `--check`, and the Node rule checks in `tests/rules_check.mjs`
  (filters, shared GA, varied pick, records, weekly/verdicts, prompt, reply
  parsing, multi-reply sets, reuse, previous-year).
- A live server on the real database: 1 batch, 27 diagrams, SVG headers checked,
  traversal returns 404.

## Checks for you: accuracy round (browser)
A. Home: four summary tiles. Practice/Full mock and the exam are tap buttons;
   the count stepper and its quick picks work. Light mode on the phone gives a light theme.
B. Full mock, CS: the table shows what the bank is missing (only GA exists
   now). Turn on the switch, start: the palette shows section headings.
C. In a review, tap Report a problem, choose "wrong", and save. A file appears in
   `database/reviews/`. Back on home, that question is not used (the counts drop by 1).
D. Questions to use → Mistakes due: after a test, wrong answers show up here 2 days later.
E. Online: complete a set. Step 3 shows the cross-check prompt. Paste the second
   AI's reply: you see agree and disagree lines. "Replace the questions that
   disagree" asks for new ones.
F. Dashboard (simplified): "How am I doing?" tiles, "What should I do next?"
   with Practise buttons (a topic's Practise opens New test with that topic
   chosen), one bar per topic, score by week, past tests with See answers.
G. Options are shown as letter circles (square for MSQ); the NAT box is large.

## Checks for you (browser, http://127.0.0.1:8000)
1. /selftest.html is all green.
2. Bank card: Reload bank shows "Reloaded at HH:MM:SS".
3. Filters: Exam DA hides CS-only subjects. Pick Quantitative Aptitude, then
   only Clock: the match count changes. Set the count above the matches: the
   warning appears and Offline is disabled.
4. Offline test of 15 Quantitative Aptitude questions: questions with figures
   (Q221–251) show the image fitted to the screen. Submit early. The review
   shows the figures, and "Saved to your history." appears. Check that
   `database/history/` has a new file.
5. Reload during a test: it resumes. Let a 1-minute test expire: it submits itself.
6. A second Offline test mostly uses different questions.
7. Dashboard: overall, weeks, topics ("too little data" at first), history,
   exam/mode filters, and Review reopens the test.
8. Online: pick a subject with topics (for example DataStructure, 3
   questions), copy the prompt into an AI chat, and paste the reply. You should
   see "N of 3 ready" and any problems. Paste a second reply if needed. Then
   save to the bank: a new `database/bank/...-online.json` appears, and the
   test starts.
9. Phone width: the filter chips wrap and the figures do not overflow.

## To confirm
- Mark the 11 flagged Abhyas questions as disputed? That would mean writing 11
  files to `database/reviews/`. It needs your OK.
- Check the new topic names for DBMS, COA, TOC, CN, Compiler Design and
  Discrete Math in `catalog/topics.json`. They follow the GATE syllabus, and
  you can rename them before any question uses them.
- Exam mappings listed at the end of APP_SPEC.md.
- Answers are saved on selection (not only on Save & Next). OK?
- Add Machine Learning topics for clustering and PCA (in the DA syllabus)?
- Repo name: CLAUDE.md says CodeMasterAR/GATE_Practice_Lab, but the brief says
  CodeMaster448/GATE-Practice-Lab.
- `.gitignore`: should `database/` stay outside `source/` (as now)? Then nothing
  private can be committed.
