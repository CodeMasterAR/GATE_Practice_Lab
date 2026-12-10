// The "Your question bank" panel on the setup screen.
import { countBank, loadBank } from './bank.js';
import { readBankFiles } from './bank-source.js';
import { $, el } from './dom.js';

const MAX_LINES = 20;
let latest = 0;

function lines(items, className) {
  const shown = items.slice(0, MAX_LINES);
  if (items.length > MAX_LINES) shown.push(`… and ${items.length - MAX_LINES} more`);
  return el('ul', { className }, ...shown.map((text) => el('li', { textContent: text })));
}

function batchRow(report) {
  const status = report.errors.length
    ? 'NOT loaded'
    : `added ${report.added}, skipped ${report.duplicates.length} duplicate(s)`;
  return el('li', {},
    el('strong', { textContent: report.name }), `: ${status}`,
    report.errors.length ? lines(report.errors, 'bank-errors') : null,
    !report.errors.length && report.duplicates.length ? lines(report.duplicates, 'muted') : null);
}

function subjectTree(catalog, counts) {
  const used = catalog.subjects.filter((s) => counts.bySubject[s.id]);
  return el('ul', {}, ...used.map((subject) => el('li', {},
    `${subject.name}: ${counts.bySubject[subject.id]}`,
    el('ul', {}, ...subject.topics.filter((t) => counts.byTopic[t.id])
      .map((t) => el('li', { textContent: `${t.name}: ${counts.byTopic[t.id]}` }))))));
}

function render({ catalog, exists, batches, diagrams, ignored }) {
  const { questions, reports } = loadBank(batches, catalog, diagrams);
  const counts = countBank(questions);
  const d = counts.byDifficulty;
  const rejected = reports.filter((r) => r.errors.length).length;
  const nodes = [
    el('p', { id: 'bank-total', textContent: `${counts.total} questions · CS ${counts.byExam.CS} · DA ${counts.byExam.DA}` }),
    el('p', { id: 'bank-difficulty', className: 'muted', textContent: `Easy ${d.easy} · Medium ${d.medium} · Hard ${d.hard} · Unrated ${d.unrated}` }),
    el('p', { className: 'muted', textContent: 'General Aptitude counts under CS and DA, and once in the total.' }),
  ];
  if (!exists) nodes.push(el('p', { textContent: 'No database/bank folder yet. Create it and put JSON batches inside.' }));
  if (rejected) nodes.push(el('p', { className: 'bank-errors', textContent: `${rejected} batch(es) not loaded. Details under Batch files.` }));
  if (ignored.length) {
    nodes.push(el('p', { className: 'muted', textContent: `Ignored (batches must be .json files in database/bank): ${ignored.join(', ')}` }));
  }
  if (counts.total) {
    nodes.push(el('details', {}, el('summary', { textContent: 'By subject and topic' }), subjectTree(catalog, counts)));
  }
  if (reports.length) {
    nodes.push(el('details', { open: rejected > 0 },
      el('summary', { textContent: `Batch files (${reports.length})` }),
      el('ul', {}, ...reports.map(batchRow))));
  }
  return nodes;
}

// Rereads database/ so newly added batches show up.
export async function refreshBank() {
  const request = ++latest;
  let nodes;
  try {
    nodes = render(await readBankFiles());
  } catch (error) {
    nodes = [el('p', { className: 'bank-errors', textContent: `Could not read the bank (${error.message}). Is the updated server running?` })];
  }
  if (request === latest) $('bank-body').replaceChildren(...nodes);
}
