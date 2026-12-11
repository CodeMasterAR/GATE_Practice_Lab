// The Online card: copy a prompt, paste or upload the AI reply, collect a
// complete checked set, cross-check it with a second AI, save it to the bank,
// then hand it to the test.
import {
  addReply, buildPrompt, newQuestions, notesForReview, parseReply, questionsToSave, removeQuestions,
} from './online.js';
import { buildCrossCheckPrompt, compareAnswers, keyText, parseCrossCheck } from './quality.js';
import { describeFilters } from './selection.js';
import { BANK_SCHEMA_VERSION } from './bank.js';
import { saveBatch } from './bank-source.js';
import { clearOnline, loadOnline, saveOnline } from './storage.js';
import { $, el } from './dom.js';

let pending = null;
let ctx = null; // { getBank, refresh, onReady, onClose }

const two = (n) => String(n).padStart(2, '0');
function stampNow() {
  const t = new Date();
  return `ai-${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}`;
}

const requestKey = (f) => JSON.stringify([f.exam, f.subjects, f.topics, f.difficulty, f.count]);

function fresh(filters) {
  return { filters, count: filters.count, stamp: stampNow(), next: 1, previousYear: false, accepted: [], crossCheck: null, rejected: [] };
}

function persist() {
  if (!saveOnline(pending)) $('online-progress').textContent = 'This browser is not saving data: keep this page open until the set is complete.';
}

const item = (text, kind = '') => el('li', { className: kind, textContent: text });

function drawCrossCheck() {
  const toCheck = newQuestions(pending);
  const complete = pending.accepted.length >= pending.count;
  $('cc-section').hidden = !(complete && toCheck.length);
  if ($('cc-section').hidden) return;
  $('cc-prompt').value = buildCrossCheckPrompt(toCheck);
  const results = pending.crossCheck ?? {};
  const rows = toCheck.map((q, i) => {
    const r = results[q.id];
    if (!r) return null;
    if (r.result === 'agree') return item(`Q${i + 1}: both AIs agree (${keyText(q)}).`, 'good');
    if (r.result === 'missing') return item(`Q${i + 1}: the second AI gave no answer.`);
    return item(`Q${i + 1}: key says ${keyText(q)}, second AI says ${r.other}. It will be saved as disputed and not used in tests until you review it.`, 'bad');
  }).filter(Boolean);
  $('cc-results').replaceChildren(...rows);
  const counts = Object.values(results).reduce((c, r) => ({ ...c, [r.result]: (c[r.result] ?? 0) + 1 }), {});
  $('cc-status').textContent = pending.crossCheck
    ? `Agree: ${counts.agree ?? 0} · Disagree: ${counts.disagree ?? 0} · No answer: ${counts.missing ?? 0}`
    : 'Not cross-checked yet. You can save without it; the AI answers then stay "not checked".';
  $('cc-status').classList.toggle('short', Boolean(counts.disagree));
  $('cc-drop').hidden = !counts.disagree;
}

function draw(problems = []) {
  const { catalog } = ctx.getBank();
  const ready = pending.accepted.length;
  const missing = pending.count - ready;
  $('online-summary').textContent = `${pending.count} questions · ${describeFilters(catalog, pending.filters)}`;
  $('online-pyq').checked = pending.previousYear;
  $('online-pyq').disabled = ready > 0;
  $('online-prompt').value = missing > 0
    ? buildPrompt(catalog, pending.filters, missing, {
      previousYear: pending.previousYear,
      avoid: [...pending.accepted.map((a) => a.question.prompt), ...(pending.rejected ?? [])],
    })
    : 'The set is complete.';
  $('online-copy').disabled = missing <= 0;
  $('online-bar').style.width = `${Math.round((ready / pending.count) * 100)}%`;
  const reused = pending.accepted.filter((a) => a.existingId).length;
  $('online-progress').textContent = `${ready} of ${pending.count} ready${reused ? ` (${reused} already in your bank)` : ''}.${missing > 0 && ready ? ` Copy the prompt again for the missing ${missing}.` : ''}`;
  $('online-progress').classList.toggle('short', missing > 0);
  const notes = notesForReview(pending).map((n) => `Check ${n.id}: ${n.note}`);
  $('online-problems').replaceChildren(
    ...problems.slice(0, 40).map(([text, kind]) => item(text, kind)),
    ...notes.slice(0, 20).map((text) => item(text)));
  $('online-save').disabled = missing > 0;
  drawCrossCheck();
}

// Opens the card for these filters, resuming an unfinished set when it matches.
export function openOnline(filters, context) {
  ctx = context;
  const saved = loadOnline();
  if (saved && Array.isArray(saved.accepted) && requestKey(saved.filters ?? {}) === requestKey(filters)) {
    pending = { crossCheck: null, rejected: [], ...saved };
  } else if (saved?.accepted?.length && !window.confirm(`Discard the unfinished AI set (${saved.accepted.length} of ${saved.count} ready)?`)) {
    pending = { crossCheck: null, rejected: [], ...saved };
  } else {
    pending = fresh(filters);
    persist();
  }
  $('online-reply').value = '';
  $('cc-reply').value = '';
  draw();
}

function check(text) {
  const parsed = parseReply(text);
  if (parsed.error) {
    draw([[parsed.error, 'bad']]);
    return;
  }
  const { batches, catalog, diagrams } = ctx.getBank();
  const result = addReply(pending, parsed.questions, { catalog, batches, diagrams });
  pending = { ...result.pending, crossCheck: null }; // the set changed: check again
  persist();
  if (result.added || result.reused) $('online-reply').value = '';
  const unused = parsed.questions.length - result.added - result.reused;
  draw([
    [`Read ${parsed.questions.length} question(s): ${result.added} new, ${result.reused} already in your bank, ${unused} not used.`, unused ? '' : 'good'],
    ...result.problems.map((p) => [p, 'bad']),
  ]);
}

function compare(text) {
  const parsed = parseCrossCheck(text);
  if (parsed.error) {
    $('cc-status').textContent = parsed.error;
    $('cc-status').classList.add('short');
    return;
  }
  pending.crossCheck = compareAnswers(newQuestions(pending), parsed.answers);
  persist();
  $('cc-reply').value = '';
  draw();
}

async function copyFrom(box, button, label) {
  try {
    await navigator.clipboard.writeText(box.value);
    button.textContent = 'Copied';
  } catch {
    box.select();
    document.execCommand('copy');
    button.textContent = 'Selected: copy it now';
  }
  setTimeout(() => { button.textContent = label; }, 2500);
}

async function save() {
  $('online-save').disabled = true;
  try {
    const toSave = questionsToSave(pending);
    let name = null;
    if (toSave.length) name = await saveBatch({ schemaVersion: BANK_SCHEMA_VERSION, questions: toSave });
    const bank = await ctx.refresh();
    if (!bank) throw new Error('the bank could not be reread');
    const byId = new Map(bank.questions.map((q) => [q.id, q]));
    const questions = pending.accepted.map((a) => byId.get(a.existingId ?? a.question.id));
    if (questions.some((q) => !q)) {
      const report = bank.reports.find((r) => r.name === name);
      throw new Error(`the saved batch ${name} did not load${report?.errors.length ? `: ${report.errors[0]}` : ''}`);
    }
    const disputed = toSave.filter((q) => q.source.crossCheck === 'disagree').length;
    const { filters } = pending;
    clearOnline();
    pending = null;
    const saved = toSave.length ? `Saved ${toSave.length} new question(s) to bank/${name}.` : 'All questions were already in your bank.';
    ctx.onReady(questions, filters, disputed
      ? `${saved} ${disputed} disputed question(s) are in this test once; review them afterwards.`
      : saved);
  } catch (error) {
    draw([[`Not saved: ${error.message}. Your set is kept; try again.`, 'bad']]);
  }
}

$('online-check').addEventListener('click', () => check($('online-reply').value));
$('online-file').addEventListener('change', async () => {
  const file = $('online-file').files[0];
  if (!file) return;
  const text = await file.text();
  $('online-file').value = '';
  $('online-reply').value = text;
  check(text);
});
$('online-copy').addEventListener('click', () => copyFrom($('online-prompt'), $('online-copy'), 'Copy prompt'));
$('cc-copy').addEventListener('click', () => copyFrom($('cc-prompt'), $('cc-copy'), 'Copy check prompt'));
$('cc-check').addEventListener('click', () => compare($('cc-reply').value));
$('cc-drop').addEventListener('click', () => {
  const ids = Object.entries(pending.crossCheck ?? {}).filter(([, r]) => r.result === 'disagree').map(([id]) => id);
  pending = removeQuestions(pending, ids);
  persist();
  draw([[`Removed ${ids.length} question(s). Copy the prompt again to replace them.`, '']]);
  window.scrollTo(0, $('online-card').offsetTop);
});
$('online-pyq').addEventListener('change', () => {
  pending.previousYear = $('online-pyq').checked;
  persist();
  draw();
});
$('online-save').addEventListener('click', save);
$('online-reset').addEventListener('click', () => {
  if (pending.accepted.length && !window.confirm('Remove the questions collected so far and start again?')) return;
  pending = fresh(pending.filters);
  persist();
  draw();
});
$('online-close').addEventListener('click', () => ctx.onClose());
