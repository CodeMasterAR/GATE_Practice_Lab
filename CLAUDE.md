# Notes for Claude (paste into a fresh chat)

GATE Practice Lab: personal GATE CS/DA practice web app (Termux) and later an
Android APK. Read APP_SPEC.md and NEXT.md if shared.

- I work on my phone. Public repo, branch main:
  https://github.com/CodeMasterAR/GATE_Practice_Lab
  Read it if you can and say which files you opened; otherwise ask for them.
- Root `/storage/emulated/0/Download/test_app/`: `source/` (code, Git),
  `database/` (private data, no Git), `patches/`.
- Deliver one `.patch` (unified diff, paths relative to `source/`; database
  patches relative to `database/`), plus `git apply --check`, apply, run and
  verify commands with the folder for each.
- Before each task give a checkpoint: base commit, last patch, next action.
- One complete patch at a time. A cut-off patch is incomplete: check what is
  applied, then regenerate only that one.
- Update NEXT.md. Keep README.md usable and this file short.
- Say which checks you ran and which I must run. One small step, then wait.
- Stack: Python standard library server on 127.0.0.1, plain JS modules, no build
  step. Node.js only for tools/ (the book importer). Rules stay in `web/js/engine.js` (no DOM) for reuse on Android.
- Keep subject/topic IDs and exact display names (including spellings).
- Render question text as text, never as HTML.
