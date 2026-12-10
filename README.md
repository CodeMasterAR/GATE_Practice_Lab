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

## Question bank

Put JSON batches in `test_app/database/bank/`, then tap **Reload bank**.
Format: `docs/QUESTION_FORMAT.md`. A database patch is applied from `database/`:

```
cd /storage/emulated/0/Download/test_app/database &&
git apply --check ../patches/NAME.patch &&
git apply ../patches/NAME.patch
```

## Check

- `python -m unittest discover -s tests` (server, bank files, catalog, demo data)
- http://127.0.0.1:8000/selftest.html (scoring, timer rules, bank rules, calculator)

## Layout

| Path | Purpose |
| --- | --- |
| `server.py` | local web server |
| `web/js/engine.js` | scoring and attempt rules (shared with Android) |
| `web/js/calculator.js` | calculator evaluator |
| `web/js/app.js` | screens and controls |
| `web/js/storage.js` | where the running attempt is saved |
| `web/js/bank.js` | bank checking, duplicates, counts (shared with Android) |
| `web/js/bank-source.js`, `bank-ui.js` | reading and showing the bank |
| `docs/QUESTION_FORMAT.md` | question bank format |
| `web/data/demo-questions.json` | six demo questions |
| `catalog/topics.json` | subjects, topics, stable IDs, exam mapping |
| `APP_SPEC.md`, `NEXT.md` | what to build, where we are |
