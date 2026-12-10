# Next

## Done
- Phase 1: web test, scoring, calculator, demo questions, catalog.
- Phase 2a: bank format (`docs/QUESTION_FORMAT.md`), loading from
  `database/bank/`, checks, duplicate and ID conflict handling, counts on the
  setup screen.

## Checks for you
Restart the server after applying. From `test_app/`:

1. `source/`: `python -m unittest discover -s tests` ends with `OK`.
2. `/selftest.html`: 17 of 17 passed.
3. `mkdir -p database/bank && cp source/tests/fixtures/sample-batch.json database/bank/zz-sample-1.json`
   then Reload bank: **3 questions, CS 2, DA 2**; Easy 1, Medium 1, Unrated 1.
4. `cp source/tests/fixtures/sample-conflict.json database/bank/zz-sample-2.json`
   then Reload bank: still 3 questions; `zz-sample-2.json` is NOT loaded.
5. `rm database/bank/zz-sample-1.json database/bank/zz-sample-2.json`
6. The demo test still starts and scores as before.

## To confirm
- Exam mappings listed at the end of APP_SPEC.md.
- Answers save on selection (not only on Save & Next). OK?
- Add Machine Learning topics for clustering and PCA (in the DA syllabus)?

## Next small task: Phase 2b (filters and Offline mode)
Exam, subject, topic, count and difficulty filters with the eligible count;
pick varied questions from the bank; show diagrams; start the test.
Then 2c: history and dashboard.

Files for 2b: `server.py`, `web/index.html`, `web/styles.css`, `web/js/app.js`,
`web/js/bank.js`, `web/js/bank-ui.js`, `web/js/engine.js`, APP_SPEC.md, this file.
