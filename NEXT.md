# Next

## Done: Phase 1 (working web test)
Local server, quiz UI with palette, timer with reload-safe deadline, scoring,
calculator, results with solutions, six demo questions, topic catalog with IDs,
self-test page and Python tests.

## Checks for you
1. `python -m unittest discover -s tests` ends with `OK`.
2. `/selftest.html` shows all checks passed.
3. Start the demo test (9 marks, 17 minutes). Answer only: Q1 = B, Q2 = A and B,
   Q3 = -20, Q5 = A. Mark Q4 for review.
4. Reload the page: answers, mark and the running timer are unchanged.
5. Submit. Confirmation says answered 4, unanswered 2. Score is **1.33 / 9**.
6. New test with 1 minute, wait: it submits by itself.
7. Calculator: `sin(30)` is 0.5 in DEG. Check it fits your screen.

## To confirm
- Exam mappings listed at the end of APP_SPEC.md.
- Answers save on selection (not only on Save & Next). OK?

## Next small task: Phase 2a (question bank)
Document the bank format, read JSON batches from `database/`, validate, detect
duplicates and ID conflicts, show counts. Then 2b: filters and Offline mode.
Then 2c: history and dashboard (history is stored under `database/`).

Files Claude needs if starting a fresh chat: `server.py`, `web/js/app.js`,
`web/js/engine.js`, `web/index.html`, APP_SPEC.md, this file.
