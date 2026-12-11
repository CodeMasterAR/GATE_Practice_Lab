// The "New test" card: test type, exam, subjects, topics, count, difficulty,
// question pool and answer key, with live counts. Rules live in selection.js;
// this file only draws and reads.
import {
  ALL, eligibleQuestions, mockAvailability, normalizeFilters, passesPool, subjectsFor, topicsFor,
} from './selection.js';
import { $, el } from './dom.js';

let catalog = null;
let questions = [];
let ctx = {}; // { status(q), seen: Map, due: Set }
let filters = normalizeFilters({ subjects: [] }, {});
let changed = () => {};

const COUNT_CHOICES = [10, 20, 30, 65];

// A row of tap buttons where exactly one is chosen.
function segmented(container, choices, value, onPick) {
  $(container).replaceChildren(...choices.map(([v, label, sub, disabled]) => {
    const b = el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(v === value), disabled: Boolean(disabled),
    }, label, sub ? el('small', { textContent: sub }) : null);
    b.addEventListener('click', () => onPick(v));
    return b;
  }));
}

// Bank questions that pass exam, difficulty, pool and answer-key rules.
function usable() {
  return questions.filter((q) => (filters.exam === 'All' || q.exams.includes(filters.exam))
    && (!filters.difficulty || q.difficulty === filters.difficulty)
    && passesPool(q, filters, ctx));
}

function countBy(list, key) {
  const counts = {};
  for (const q of list) counts[q[key]] = (counts[q[key]] ?? 0) + 1;
  return counts;
}

function checkbox(label, checked, onToggle, { disabled = false, all = false } = {}) {
  const input = el('input', { type: 'checkbox', checked, disabled });
  input.addEventListener('change', () => onToggle(input.checked));
  return el('label', { className: `chip${all ? ' chip-all' : ''}${disabled ? ' disabled' : ''}` }, input, el('span', { textContent: label }));
}

// Toggling one item of an "All or some" choice.
function toggled(current, id, on, everything) {
  if (on) return current === ALL ? [id] : [...current, id];
  const rest = (current === ALL ? everything : current).filter((x) => x !== id);
  return rest.length ? rest : ALL;
}

function drawSubjects(list) {
  const counts = countBy(list, 'subjectId');
  const subjects = subjectsFor(catalog, filters.exam);
  const usableIds = subjects.filter((s) => s.topics.length).map((s) => s.id);
  $('f-subjects').replaceChildren(
    checkbox('All subjects', filters.subjects === ALL, (on) => { if (on) update({ subjects: ALL, topics: ALL }); else draw(); }, { all: true }),
    ...subjects.map((s) => checkbox(
      s.topics.length ? `${s.name} (${counts[s.id] ?? 0})` : `${s.name} (no topics yet)`,
      filters.subjects !== ALL && filters.subjects.includes(s.id),
      (on) => update({ subjects: toggled(filters.subjects, s.id, on, usableIds), topics: ALL }),
      { disabled: !s.topics.length },
    )),
  );
}

function drawTopics(list) {
  const counts = countBy(list, 'topicId');
  const topics = topicsFor(catalog, filters.exam, filters.subjects);
  const ids = topics.map((t) => t.topic.id);
  const groups = [];
  for (const { subject, topic } of topics) {
    let group = groups.find((g) => g.subject === subject);
    if (!group) groups.push(group = { subject, topics: [] });
    group.topics.push(topic);
  }
  const chosen = filters.topics === ALL ? `All ${ids.length} topics` : `${filters.topics.length} of ${ids.length} topics chosen`;
  const details = el('details', { open: filters.topics !== ALL || ids.length <= 16 },
    el('summary', { textContent: `${chosen} · tap to change` }),
    checkbox('All topics', filters.topics === ALL, (on) => { if (on) update({ topics: ALL }); else draw(); }, { all: true }),
    ...groups.map((g) => el('div', { className: 'topic-group' },
      el('p', { className: 'topic-subject', textContent: g.subject.name }),
      ...g.topics.map((t) => checkbox(
        `${t.name} (${counts[t.id] ?? 0})`,
        filters.topics !== ALL && filters.topics.includes(t.id),
        (on) => update({ topics: toggled(filters.topics, t.id, on, ids) }),
      )))));
  $('f-topics').replaceChildren(ids.length ? details : el('p', { className: 'muted', textContent: 'Choose a subject that has topics.' }));
}

function drawCount() {
  $('f-count').value = filters.count;
  $('f-count-quick').replaceChildren(...COUNT_CHOICES.map((n) => {
    const b = el('button', { type: 'button', textContent: String(n), 'aria-pressed': String(filters.count === n) });
    b.addEventListener('click', () => update({ count: n }));
    return b;
  }));
}

function setEligible(text, short) {
  $('f-eligible').textContent = text;
  $('f-eligible').classList.toggle('short', short);
}

function drawPractice() {
  const eligible = eligibleQuestions(questions, catalog, filters, ctx).length;
  if (!eligible) setEligible('No bank questions match. Change the filters, or get new questions from AI.', true);
  else if (eligible < filters.count) setEligible(`Only ${eligible} question(s) match. Lower the count to ${eligible} or widen the filters.`, true);
  else setEligible(`${eligible} question(s) match. Your test will use ${filters.count}.`, false);
  $('offline-btn').disabled = eligible < filters.count;
  $('offline-btn').textContent = 'Start offline test';
}

function drawMock() {
  const a = mockAvailability(questions, catalog, filters, ctx);
  $('mock-table').replaceChildren(
    el('tr', {}, el('th', { textContent: 'Section' }), el('th', { textContent: 'Marks' }), el('th', { textContent: 'Need' }), el('th', { textContent: 'In bank' })),
    ...a.parts.map((p) => el('tr', { className: p.have < p.need ? 'short' : '' },
      el('td', { textContent: p.section }), el('td', { textContent: `${p.marks} mark` }),
      el('td', { className: 'num', textContent: String(p.need) }), el('td', { className: 'num', textContent: String(p.have) }))));
  $('f-allow-short').checked = filters.allowShort;
  if (a.complete) setEligible('Your bank has enough questions for a full mock.', false);
  else setEligible(`The bank has ${a.total} of the 65 questions this mock needs.${filters.allowShort ? ' The mock will use those.' : ' Turn on the switch to start a shorter mock.'}`, true);
  $('offline-btn').disabled = !(a.complete || (filters.allowShort && a.total > 0));
  $('offline-btn').textContent = 'Start full mock';
}

function draw() {
  if (!catalog) return;
  const mock = filters.mode === 'mock';
  segmented('f-mode', [['practice', 'Practice', 'choose topics'], ['mock', 'Full mock', 'GATE pattern']], filters.mode, (v) => update({ mode: v }));
  segmented('f-exam', [['All', 'All', 'CS + DA', mock], ['CS', 'CS'], ['DA', 'DA']], filters.exam, (v) => update({ exam: v }));
  segmented('f-difficulty', [['', 'Any'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], filters.difficulty, (v) => update({ difficulty: v }));
  const base = { ...filters, pool: 'all' };
  const inExam = questions.filter((q) => filters.exam === 'All' || q.exams.includes(filters.exam));
  const count = (f) => inExam.filter((q) => passesPool(q, f, ctx)).length;
  segmented('f-pool', [
    ['all', 'All'],
    ['new', 'Not seen yet', String(count({ ...base, pool: 'new' }))],
    ['mistakes', 'Mistakes due', String(count({ ...base, pool: 'mistakes' }))],
  ], filters.pool, (v) => update({ pool: v }));
  segmented('f-answers', [
    ['any', 'Checked + unchecked', String(count({ ...filters, answers: 'any' }))],
    ['checked', 'Checked only', String(count({ ...filters, answers: 'checked' }))],
  ], filters.answers, (v) => update({ answers: v }));

  $('practice-fields').hidden = mock;
  $('mock-fields').hidden = !mock;
  $('online-btn').hidden = mock;
  if (mock) {
    drawMock();
  } else {
    const list = usable();
    drawSubjects(list);
    drawTopics(list);
    drawCount();
    drawPractice();
  }
}

function update(change) {
  if (!catalog) return;
  filters = normalizeFilters(catalog, { ...filters, ...change });
  draw();
  changed(filters);
}

// Draws the filters for the given catalog and bank questions.
export function showFilters(newCatalog, bankQuestions, saved, onChange) {
  catalog = newCatalog;
  questions = bankQuestions;
  if (saved) filters = saved;
  changed = onChange ?? changed;
  filters = normalizeFilters(catalog, filters);
  draw();
}

// Answer statuses and your history, for the pool and answer-key choices.
export function setContext(newCtx) {
  ctx = newCtx;
  draw();
}

export const currentFilters = () => filters;

const step = (by) => update({ count: (Number($('f-count').value) || filters.count) + by });
$('f-count').addEventListener('change', () => update({ count: $('f-count').value }));
$('f-count-down').addEventListener('click', () => step(-1));
$('f-count-up').addEventListener('click', () => step(1));
$('f-allow-short').addEventListener('change', () => update({ allowShort: $('f-allow-short').checked }));
