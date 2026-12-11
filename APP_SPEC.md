# GATE Practice Lab: specification

Personal practice app for GATE CS and GATE DA: a dark web app run in Termux, and
later a standalone Android APK with the same quiz interface and scoring rules.

## Folders (phone)

`/storage/emulated/0/Download/test_app/`
- `source/`: code, docs, tests, topic catalog. The only Git repository.
- `database/`: private question bank, practice-book imports, test history. Never in Git.
- `patches/`: downloaded code and database patches.

Code patches use paths relative to `source/`. Database patches use paths relative
to `database/`. The APK may use its own storage and the Android file picker.

## Quiz rules (Phase 1, done)

- Server binds to 127.0.0.1. Python standard library only. Plain HTML, CSS, JS.
- Controls: Previous, Save & Next, Clear Response, Mark for Review, Submit.
- Palette with legend: Not Visited, Not Answered, Answered, Marked for Review,
  Answered & Marked for Review. Marked answers are scored.
- Answers save as soon as they are chosen. (The real GATE screen saves only on
  Save & Next. Change this only if the owner asks.)
- Submit any time after a confirmation with answered and unanswered counts.
  Auto-submit at expiry. A reload keeps the attempt and its original deadline.
- Marks are 1 or 2. MCQ wrong: minus one third of the marks. MSQ: exact match.
  NAT: inclusive range. MSQ, NAT and unanswered: never negative.
- Total marks come from the selected questions. Default duration is
  marks x 180/100 minutes, rounded up, and can be changed before starting.
- Calculator: trigonometry, logs, powers, roots, brackets, DEG/RAD.
- Results: score, own answers, correct answers, explanation, shorter method.
- Six labelled original demo questions, kept apart from the private bank.

## Phase 2: filters, offline questions, performance

Progress: done, waiting for your browser checks.
- 2a: bank format, loading, counts.
- 2b-1: bulk practice-book importer with diagram file checks; `--check` validates only.
- 2b-2: diagrams served from `database/diagrams/` and shown in tests and review.
- 2b-3: filters and Offline mode (`web/js/selection.js`).
- 2c: history in `database/history/` and dashboard (`web/js/stats.js`).

Setup and bank
- Exam filter All/CS/DA. Subject and topic multi-select with All. Subjects follow
  the exam; topics follow subjects. Show the parent subject for repeated names.
- Question count, optional difficulty, and the number of eligible questions.
- Stable IDs and exact display names from `catalog/topics.json`. General Aptitude
  is shared; each question counts once. Exam mappings stay editable.
- One documented, versioned JSON bank format. Multiple batches under `database/`.
  Counts by exam, subject, topic and difficulty are derived and refresh on import.
- Detect duplicates and conflicting IDs. A failed import changes nothing.

Offline mode
- Filters, count, Offline: load matching local questions and start. Ask to lower
  the count or change filters if too few. Vary the selection. No internet needed.

Performance
- Save every submitted attempt: date, mode, filters, score, available marks,
  accuracy, time spent, per-topic results.
- Overall performance, weekly progress, history filtered by exam and mode.
- Strong and weak topics with question counts; flag too little data.
- Reopen a completed attempt to review answers and solutions.

Practice-book imports
- Bulk route: `tools/import_book.mjs` checks all JSON files of one book in
  `database/imports/BOOKCODE/` with `web/js/bank.js` and writes one database
  patch. Images are cropped and copied by hand to `database/diagrams/BOOKCODE/`.
- Convert supplied JSON to the bank format using existing IDs. Keep text, options,
  answers and book/chapter reference. Source `practice_book`. Flag missing
  answers, unclear topics and inconsistencies. Deliver one database patch,
  preferably adding a new uniquely named batch file.

## Phase 3: Online mode (manual AI copy and paste)

Progress: done, waiting for your browser checks (`web/js/online.js`).

- Filters, count, Online: copy a short self-contained prompt (exact count,
  filters, valid IDs, JSON format, answer and explanation rules, JSON only),
  paste or upload the reply, validate, save, start.
- Ask for complete, clear questions, checked answers, a concise worked solution
  and an easier method where possible. Origin `ai_generated`. Previous-year
  questions only on request, with source and verified answer-key reference.
- Validate schema, count, filter match, options, keys or ranges, duplicates. Do
  not start until the full count passes; show issues; keep progress across
  several replies.
- Save to the permanent bank before starting. Reimports reuse the stored record.
- No API key or AI subscription.

## Accuracy and practice improvements (done, waiting for your browser checks)

- Answer status checked/unchecked/disputed (`web/js/quality.js`); reviews in
  `database/reviews/`; disputed answers never used; "Checked only" option.
- Online cross-check with a second AI before saving.
- Catalog topics for DBMS, COA, TOC, CN, Compiler Design, Discrete Math (GATE syllabus).
- Full mock in the GATE pattern with sections.
- Analysis: recency-weighted accuracy with a confidence range, time per question,
  marks lost to negative marking, slow mistakes, your record per question.
- Mistakes test with spaced return (2 days).
- New UI: summary tiles, tap-button choices, steppers, switches, light theme.

## Phase 4: Android APK

- Same UI, engine, filters, scoring, calculator and dashboard. No Termux server.
  Offline practice without internet. Same manual Online flow.
- Import bank JSON batches with the Android file picker. JSON backup and restore
  of bank and history.
- Build instructions, manually triggered GitHub Actions build, install and release
  signing notes, no credentials in the repository.
- On-phone checklist: install, offline test, early submit, expiry, history,
  JSON import, backup and restore.

## Question format (version 1)

Documented in `docs/QUESTION_FORMAT.md`. Batches live in `database/bank/`,
diagrams in `database/diagrams/`; test history will use `database/history/`.
Checking and counting are in `web/js/bank.js` so Android can reuse them; the
server only hands over the raw files.

## Catalog mappings the owner should confirm

Subjects with `confirmMapping` in `catalog/topics.json` (Algorithms, Probability
and Statistics, Calculus and Optimization, Linear Algebra) are mapped to both
exams at subject level. A topic may later override with its own `exams` list.
DBMS is mapped to both. Topics still to be supplied: DBMS, COA, Theory of
Computation, Computer Networks, Compiler Design, Discrete Math.
