# GATE Practice Lab

Local practice tests for GATE CS and DA. Runs on your phone with Python only.

## First-time setup (Termux)

```
pkg update && pkg install python git
termux-setup-storage
mkdir -p /storage/emulated/0/Download/test_app/{source,database,patches}
git config --global --add safe.directory /storage/emulated/0/Download/test_app/source
```

## Run

```
cd /storage/emulated/0/Download/test_app/source
python server.py
```

Open http://127.0.0.1:8000 in your browser. Stop with Ctrl+C.
Use `python server.py --port 8001` if the port is busy. If Android stops the
server in the background, run `termux-wake-lock` first.

The running test is saved in that browser at that address, so keep the same
browser and port until you submit. Private mode will not keep it.

## Take a test

The home screen shows your bank size, tests taken, average score and mistakes
due. Choices are tap buttons; counts and durations have −/+ and quick picks.

- **Offline test**: choose exam (All, CS, DA), subjects, topics, number of
  questions and difficulty. The screen shows how many bank questions match;
  lower the count or widen the filters if there are too few. Each test prefers
  questions you have seen least. No internet needed.
- **Full mock**: the GATE pattern for CS or DA: 65 questions, 100 marks,
  180 minutes, General Aptitude first (5 one-mark, 5 two-mark), then 25
  one-mark and 30 two-mark subject questions, shown as sections in the
  palette. A table shows what your bank is missing; a switch starts a shorter
  mock with what is there.
- **Questions to use**: All, Not seen yet, or Mistakes due (a wrong or skipped
  question returns after 2 days until you answer it correctly).
- **Answer key**: questions with a disputed answer are never used; choose
  "Checked only" to skip unchecked ones too. In the review, **Report a problem**
  or **Answer is right** saves your verdict in `database/reviews/`.
- **Online (AI)**: same filters. Copy the prompt into Claude, ChatGPT or Gemini,
  paste the JSON reply (or upload it as a file) and tap Check reply. Progress
  shows as "18 of 20 ready"; the prompt then asks only for the missing ones,
  and the collected questions are kept if you close the page. When the set is
  complete, Save to bank writes it to `database/bank/` and the test starts from
  it. No API key needed. Tick the box to ask for previous-year questions; they
  keep their source reference, and any doubt the AI notes is listed to check.
  When the set is complete, an optional **cross-check** prompt goes to a
  different AI, which answers without seeing the key. Agreed answers count as
  checked; disagreements are saved as disputed (or replaced with one tap).
- **Performance**: every submitted Offline or Online test is saved in
  `database/history/`. The dashboard answers three questions in plain words: how am I doing (average
  score, answers right, tests, last test and the weekly trend), what should I
  do next (mistakes to redo, weakest topics, negative-marking and time tips,
  each with a Practise button), and how each topic is going (one bar per
  topic: Strong, Getting there, Needs practice, or Not enough yet below 5
  answers). Score by week and past tests follow; See answers reopens a test.

## Question bank

Put JSON batches in `test_app/database/bank/`, then tap **Reload bank** (it
shows "Reloaded at HH:MM:SS"). Figures go in `test_app/database/diagrams/`;
questions point to them with `"diagram": "diagrams/..."`.
Format: `docs/QUESTION_FORMAT.md`. A database patch is applied from `database/`:

```
cd /storage/emulated/0/Download/test_app/database &&
git apply --check ../patches/NAME.patch &&
git apply ../patches/NAME.patch
```

## Import a practice book

Needs Node.js once: `pkg install nodejs-lts`

1. Give Claude the question PDF (with its answer key) and the book name,
   subject and chapter. Claude writes the questions in the bank format
   (`docs/QUESTION_FORMAT.md`) into `test_app/database/imports/BOOKCODE/`,
   draws or names the figures in `test_app/database/diagrams/BOOKCODE/`, and
   lists anything unclear in a `review-notes.md` next to the JSON.
2. If a figure has to be cropped by hand, save it under the exact name given.
   If your crop saves as `.jpg`, change `.png` to `.jpg` in that question's
   `diagram` line.
3. From `source/`: `node tools/import_book.mjs BOOKCODE --check` to check only,
   then `node tools/import_book.mjs BOOKCODE` to write the patch.
4. Check the figures and flagged answers against the PDF, run the apply
   commands it prints, then Reload bank.

No patch is written while any question has a problem or a missing image.
Running it again adds only questions the bank does not have yet. To correct a
question already applied, edit its batch in `database/bank/` by hand.

## Check

- `python -m unittest discover -s tests` (server, diagrams, history, bank files,
  catalog, demo data, importer; with Node.js also the filter, dashboard and Online rules)
- http://127.0.0.1:8000/selftest.html (scoring, timer rules, bank rules, calculator)

## Layout

| Path | Purpose |
| --- | --- |
| `server.py` | local web server |
| `web/js/engine.js` | scoring and attempt rules (shared with Android) |
| `web/js/calculator.js` | calculator evaluator |
| `web/js/app.js` | screens and controls |
| `web/js/storage.js` | browser storage: running attempt, unfinished Online set, last filters |
| `web/js/selection.js` | filters, eligible questions, varied pick (shared with Android) |
| `web/js/quality.js` | answer status, your reviews, second-AI cross-check (shared with Android) |
| `web/js/stats.js` | history records and dashboard figures (shared with Android) |
| `web/js/online.js` | Online prompt, reply reading and checking (shared with Android) |
| `web/js/setup-ui.js`, `online-ui.js`, `dashboard-ui.js`, `results.js` | screens |
| `web/js/bank.js` | bank checking, duplicates, counts (shared with Android) |
| `web/js/bank-source.js` | all server access: bank, diagrams, saving batches and history (Android replaces it) |
| `web/js/bank-ui.js` | the bank panel |
| `docs/QUESTION_FORMAT.md` | question bank format |
| `tools/import_book.mjs` | bulk importer (Node.js) |
| `package.json` | lets Node read the app modules; nothing to install |
| `web/data/demo-questions.json` | six demo questions |
| `catalog/topics.json` | subjects, topics, stable IDs, exam mapping |
| `APP_SPEC.md`, `NEXT.md` | what to build, where we are |
