// Checks for the DOM-free rules: selection.js, stats.js, online.js, and
// diagramUrl. Run by tests/test_rules.py, or directly: node tests/rules_check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAttempt, setResponse, submit } from '../web/js/engine.js';
import { formatBatch, loadBank } from '../web/js/bank.js';
import { diagramUrl } from '../web/js/bank-source.js';
import {
  ALL, describeFilters, eligibleQuestions, mockAvailability, normalizeFilters, pickMock, pickQuestions,
  subjectsFor, topicsFor,
} from '../web/js/selection.js';
import {
  MIN_ANSWERED, REVISIT_DAYS, dashboard, filterRecords, isValidRecord, mistakes, questionHistory,
  seenCounts, summarizeAttempt, weekStart, wilson, yourDifficulty,
} from '../web/js/stats.js';
import {
  addReply, buildPrompt, newQuestions, notesForReview, parseReply, questionsToSave, removeQuestions,
} from '../web/js/online.js';
import {
  answerStatus, buildCrossCheckPrompt, compareAnswers, countStatuses, defaultStatus, latestReviews,
  makeReview, parseCrossCheck,
} from '../web/js/quality.js';
import { goTo } from '../web/js/engine.js';

const catalog = JSON.parse(readFileSync(new URL('../catalog/topics.json', import.meta.url), 'utf8'));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function q(n, extra = {}) {
  return {
    id: `t-${n}`, exams: ['CS'], subjectId: 'ds', topicId: 'ds.tree', type: 'NAT', marks: 1,
    difficulty: 'easy', prompt: `Question number ${n}`, answer: { min: n, max: n }, explanation: '',
    source: { type: 'manual' }, ...extra,
  };
}
const batch = (name, questions) => ({ name, text: JSON.stringify({ schemaVersion: 1, questions }) });
const ga = (n) => q(n, { exams: ['CS', 'DA'], subjectId: 'ga-quant', topicId: 'ga-quant.clock' });
const bankOf = (...questions) => loadBank([batch('a.json', questions)], catalog, []).questions;

// ---------- selection ----------

test('subjects follow the exam and topics follow the subjects', () => {
  const cs = subjectsFor(catalog, 'CS').map((s) => s.id);
  const da = subjectsFor(catalog, 'DA').map((s) => s.id);
  assert.ok(cs.includes('os') && !cs.includes('ml'));
  assert.ok(da.includes('ml') && !da.includes('os'));
  assert.ok(cs.includes('ga-quant') && da.includes('ga-quant'));
  const topics = topicsFor(catalog, 'CS', ['ga-quant']);
  assert.ok(topics.length > 0 && topics.every((t) => t.subject.id === 'ga-quant'));
});

test('filters drop choices the exam no longer allows; empty means All', () => {
  const f = normalizeFilters(catalog, { exam: 'CS', subjects: ['ml', 'ds'], topics: ['ml.x', 'ds.tree'], count: '7' });
  assert.deepEqual(f, {
    mode: 'practice', exam: 'CS', subjects: ['ds'], topics: ['ds.tree'], difficulty: '', count: 7,
    pool: 'all', answers: 'any', allowShort: false,
  });
  assert.equal(normalizeFilters(catalog, { mode: 'mock', exam: 'All' }).exam, 'CS');
  const g = normalizeFilters(catalog, { exam: 'CS', subjects: ['ml'], topics: ['ml.x'], count: 0 });
  assert.equal(g.subjects, ALL);
  assert.equal(g.topics, ALL);
  assert.equal(g.count, 20);
  assert.equal(normalizeFilters(catalog, { exam: 'X', count: 999 }).count, 200);
});

test('eligible questions: exam, topic, difficulty; shared GA counts once', () => {
  const questions = bankOf(q(1), q(2, { difficulty: 'hard' }), ga(3));
  const all = normalizeFilters(catalog, { exam: 'All', subjects: ALL, topics: ALL, count: 5 });
  assert.equal(eligibleQuestions(questions, catalog, all).length, 3);
  const da = normalizeFilters(catalog, { exam: 'DA', subjects: ALL, topics: ALL, count: 5 });
  assert.deepEqual(eligibleQuestions(questions, catalog, da).map((x) => x.id), ['t-3']);
  const hard = normalizeFilters(catalog, { exam: 'CS', subjects: ['ds'], topics: ALL, difficulty: 'hard', count: 5 });
  assert.deepEqual(eligibleQuestions(questions, catalog, hard).map((x) => x.id), ['t-2']);
  assert.match(describeFilters(catalog, hard), /Exam CS · Data Structures? · hard|Exam CS · .* · hard/);
});

test('picks vary: least-seen questions first, no repeats inside a test', () => {
  const pool = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}` }));
  const first = pickQuestions(pool, 5);
  assert.equal(new Set(first.map((x) => x.id)).size, 5);
  const seen = new Map(first.map((x) => [x.id, 1]));
  const second = pickQuestions(pool, 5, seen);
  assert.equal(second.filter((x) => seen.has(x.id)).length, 0);
  assert.equal(pickQuestions(pool, 50).length, 10);
});

// ---------- history and dashboard ----------

function finishedAttempt(questions, answers, meta, now = Date.UTC(2026, 11, 9, 10)) {
  const a = createAttempt({ questions, durationMinutes: 30, now, id: `att-${now}`, meta });
  for (const [id, value] of Object.entries(answers)) setResponse(a, id, value, now + 1000);
  submit(a, now + 60000);
  return a;
}

test('a submitted attempt becomes a valid history record with per-topic results', () => {
  const questions = bankOf(q(1), q(2), ga(3));
  const meta = { mode: 'offline', filters: { exam: 'CS' }, filterText: 'Exam CS' };
  const record = summarizeAttempt(finishedAttempt(questions, { 't-1': '1', 't-2': '5' }, meta));
  assert.ok(isValidRecord(record));
  assert.equal(record.mode, 'offline');
  assert.equal(record.exam, 'CS');
  assert.deepEqual([record.correct, record.incorrect, record.unanswered, record.maxMarks], [1, 1, 1, 3]);
  assert.deepEqual(record.topics['ds.tree'], { subjectId: 'ds', correct: 1, incorrect: 1, unanswered: 0, scoreThirds: 3, maxMarks: 2, timeMs: 60000 });
  assert.equal(record.attempt.questions.length, 3); // kept for reopening
  const copy = JSON.parse(JSON.stringify(record));
  assert.ok(isValidRecord(copy));
  assert.equal(seenCounts([record, copy]).get('t-1'), 2);
});

test('dashboard: overall, weeks, filters, strong/weak and too little data', () => {
  const many = Array.from({ length: MIN_ANSWERED }, (_, i) => q(i + 1));
  const now = Date.UTC(2026, 11, 10, 12);
  const good = summarizeAttempt(finishedAttempt(many, Object.fromEntries(many.map((x) => [x.id, String(x.answer.min)])),
    { mode: 'offline', filters: { exam: 'CS' } }, now - 3600000));
  const bad = summarizeAttempt(finishedAttempt([ga(1)], { 't-1': '9' }, { mode: 'online', filters: { exam: 'DA' } }, now - 8 * 86400000));
  const d = dashboard([good, bad], { now, weeks: 4 });
  assert.equal(d.overall.tests, 2);
  assert.equal(d.overall.answered, MIN_ANSWERED + 1);
  assert.equal(d.weekly.length, 4);
  assert.equal(d.weekly[3].tests, 1);
  assert.equal(d.weekly[2].tests, 1);
  assert.equal(d.weekly[3].start, weekStart(now));
  const verdicts = Object.fromEntries(d.topics.map((t) => [t.topicId, t.verdict]));
  assert.deepEqual(verdicts, { 'ds.tree': 'strong', 'ga-quant.clock': 'too little data' });
  assert.equal(d.history[0].id, good.id);
  assert.equal(filterRecords([good, bad], { mode: 'online' }).length, 1);
  assert.equal(filterRecords([good, bad], { exam: 'CS' })[0].id, good.id);
  assert.equal(dashboard([]).overall.accuracy, null);
});

// ---------- Online ----------

const onlineFilters = normalizeFilters(catalog, { exam: 'CS', subjects: ['ds'], topics: ['ds.tree'], count: 3 });
const fresh = (count = 3, previousYear = false) => ({ filters: onlineFilters, count, stamp: 'ai-x', next: 1, previousYear, accepted: [] });
const reply = (n, extra = {}) => {
  const { id, source, ...rest } = q(100 + n, extra);
  return rest;
};

test('the prompt lists only allowed catalog ids, the count and GATE rules', () => {
  const prompt = buildPrompt(catalog, onlineFilters, 3, { avoid: ['Earlier question'] });
  assert.match(prompt, /exactly 3 new GATE-style/);
  assert.match(prompt, /topicId "ds\.tree"/);
  assert.doesNotMatch(prompt, /topicId "ds\.(?!tree)/);
  assert.match(prompt, /1\/3/);
  assert.match(prompt, /Earlier question/);
  assert.match(buildPrompt(catalog, onlineFilters, 2, { previousYear: true }), /previous_year/);
});

test('replies are read from plain JSON, fences, lists and chatty text', () => {
  const body = { schemaVersion: 1, questions: [reply(1)] };
  assert.equal(parseReply(JSON.stringify(body)).questions.length, 1);
  assert.equal(parseReply(`Here you go:\n\`\`\`json\n${JSON.stringify(body)}\n\`\`\`\nGood luck!`).questions.length, 1);
  assert.equal(parseReply(JSON.stringify([reply(1), reply(2)])).questions.length, 2);
  assert.ok(parseReply('sorry, no').error);
  assert.ok(parseReply('').error);
});

test('a set fills across several replies and stops at the requested count', () => {
  const ctx = { catalog, batches: [], diagrams: [] };
  let r = addReply(fresh(), [reply(1), reply(2, { topicId: 'ds.stack' }), reply(3, { type: 'BAD' })], ctx);
  assert.equal(r.added, 1);
  assert.equal(r.problems.length, 2);
  assert.ok(r.problems.every((p) => p.startsWith('Reply question')));
  assert.equal(r.pending.accepted.length, 1);
  r = addReply(r.pending, [reply(1), reply(4)], ctx); // a repeat, and a good one
  assert.equal(r.added, 1);
  assert.match(r.problems[0], /repeats a question already in this set/);
  r = addReply(r.pending, [reply(5), reply(6), reply(7)], ctx);
  assert.equal(r.pending.accepted.length, 3);
  assert.match(r.problems.at(-1), /2 extra/);
  const saved = newQuestions(r.pending);
  assert.deepEqual(saved.map((x) => x.id), ['ai-x-001', 'ai-x-002', 'ai-x-003']);
  assert.ok(saved.every((x) => x.source.type === 'ai_generated'));
  // The saved batch loads cleanly into the bank.
  assert.equal(loadBank([batch('online.json', saved)], catalog, []).questions.length, 3);
});

test('a reply matching a bank question reuses it instead of adding a copy', () => {
  const stored = q(101, { source: { type: 'practice_book', book: 'B' } });
  const ctx = { catalog, batches: [batch('bank.json', [stored])], diagrams: [] };
  const r = addReply(fresh(1), [reply(1)], ctx);
  assert.deepEqual([r.added, r.reused], [0, 1]);
  assert.equal(r.pending.accepted[0].existingId, 't-101');
  assert.equal(newQuestions(r.pending).length, 0);
  const elsewhere = { catalog, batches: [batch('bank.json', [{ ...stored, difficulty: 'hard' }])], diagrams: [] };
  const hard = normalizeFilters(catalog, { ...onlineFilters, difficulty: 'easy' });
  const r2 = addReply({ ...fresh(1), filters: hard }, [reply(1)], elsewhere);
  assert.equal(r2.added + r2.reused, 0);
});

test('previous-year questions need a reference; doubts are flagged', () => {
  const ctx = { catalog, batches: [], diagrams: [] };
  const missing = addReply(fresh(2, true), [reply(1)], ctx);
  assert.equal(missing.added, 0);
  const good = addReply(fresh(2, true), [
    { ...reply(1), source: { type: 'previous_year', reference: 'GATE 2020 CS, Q12', url: 'https://example.org/key' } },
    { ...reply(2), source: { type: 'previous_year', reference: 'GATE 2019 CS, Q3', note: 'answer key unclear' } },
  ], ctx);
  assert.equal(good.added, 2);
  assert.equal(newQuestions(good.pending)[0].source.url, 'https://example.org/key');
  assert.deepEqual(notesForReview(good.pending), [{ id: 'ai-x-002', note: 'answer key unclear' }]);
});

// ---------- answer quality ----------

test('answer status: defaults by source, your latest review wins', () => {
  assert.equal(defaultStatus(q(1)), 'checked');
  assert.equal(defaultStatus(q(1, { source: { type: 'ai_generated' } })), 'unchecked');
  assert.equal(defaultStatus(q(1, { source: { type: 'ai_generated', crossCheck: 'agree' } })), 'checked');
  assert.equal(defaultStatus(q(1, { source: { type: 'previous_year', reference: 'x', via: 'ai' } })), 'unchecked');
  assert.equal(defaultStatus(q(1, { source: { type: 'ai_generated', crossCheck: 'disagree' } })), 'disputed');
  assert.equal(defaultStatus(q(1, { source: { type: 'practice_book', note: 'doubt' } })), 'unchecked');
  const older = makeReview({ questionId: 't-1', status: 'disputed', note: 'wrong', now: 10 });
  const newer = makeReview({ questionId: 't-1', status: 'checked', now: 20 });
  const reviews = latestReviews([newer, older, { junk: true }]);
  assert.equal(answerStatus(q(1), reviews), 'checked');
  assert.equal(answerStatus(q(1), latestReviews([older])), 'disputed');
  assert.deepEqual(countStatuses([q(1), q(2)], latestReviews([older])), { checked: 1, unchecked: 0, disputed: 1 });
  assert.match(older.id, /^review-10-[a-z0-9]+$/);
});

test('disputed answers never reach a test; checked-only filter works', () => {
  const questions = bankOf(q(1), q(2, { source: { type: 'ai_generated' } }), q(3));
  const reviews = latestReviews([makeReview({ questionId: 't-3', status: 'disputed', now: 1 })]);
  const ctx = { status: (x) => answerStatus(x, reviews) };
  const any = normalizeFilters(catalog, { exam: 'CS', subjects: ['ds'], count: 1 });
  assert.deepEqual(eligibleQuestions(questions, catalog, any, ctx).map((x) => x.id), ['t-1', 't-2']);
  const checked = { ...any, answers: 'checked' };
  assert.deepEqual(eligibleQuestions(questions, catalog, checked, ctx).map((x) => x.id), ['t-1']);
});

test('cross-check: prompt hides answers; agreement, disagreement and gaps', () => {
  const set = [
    q(1, { type: 'MCQ', options: [{ id: 'A', text: 'x' }, { id: 'B', text: 'y' }], answer: 'B' }),
    q(2, { type: 'MSQ', options: [{ id: 'A', text: 'x' }, { id: 'B', text: 'y' }, { id: 'C', text: 'z' }], answer: ['A', 'C'] }),
    q(3, { answer: { min: 2.49, max: 2.51 } }),
    q(4),
  ];
  const prompt = buildCrossCheckPrompt(set);
  assert.doesNotMatch(prompt, /"answer": "B"\}\]/);
  assert.match(prompt, /Q2 \(MSQ, one or more correct\)/);
  const reply = parseCrossCheck('```json\n{"answers":[{"n":1,"answer":"b"},{"n":2,"answer":["C","A"]},{"n":3,"answer":"2.5"}]}\n```');
  const r = compareAnswers(set, reply.answers);
  assert.deepEqual(Object.values(r).map((x) => x.result), ['agree', 'agree', 'agree', 'missing']);
  const wrong = compareAnswers(set, [{ n: 1, answer: 'A' }, { n: 2, answer: ['A'] }, { n: 3, answer: 3 }, { n: 4, answer: 4 }]);
  assert.deepEqual(Object.values(wrong).map((x) => x.result), ['disagree', 'disagree', 'disagree', 'agree']);
  assert.ok(parseCrossCheck('nothing').error);
});

test('Online: AI cannot mark itself checked; cross-check result is saved; disputed ones can be replaced', () => {
  const ctxBank = { catalog, batches: [], diagrams: [] };
  const faked = { ...reply(1), source: { type: 'ai_generated', crossCheck: 'agree' } };
  let r = addReply(fresh(2), [faked, reply(2)], ctxBank);
  assert.equal(newQuestions(r.pending)[0].source.crossCheck, undefined);
  const ids = newQuestions(r.pending).map((x) => x.id);
  let pending = { ...r.pending, crossCheck: { [ids[0]]: { result: 'agree', other: '101' }, [ids[1]]: { result: 'disagree', other: '7' } } };
  const saved = questionsToSave(pending);
  assert.equal(defaultStatus(saved[0]), 'checked');
  assert.equal(defaultStatus(saved[1]), 'disputed');
  assert.match(saved[1].source.note, /Second AI answered 7; key says 102/);
  pending = removeQuestions(pending, [ids[1]]);
  assert.equal(pending.accepted.length, 1);
  assert.deepEqual(Object.keys(pending.crossCheck), [ids[0]]);
  assert.equal(pending.rejected.length, 1);
  r = addReply(pending, [reply(3)], ctxBank);
  assert.equal(r.pending.accepted.length, 2);
  assert.equal(new Set(newQuestions(r.pending).map((x) => x.id)).size, 2); // ids never reused
});

// ---------- mock, mistakes, analysis ----------

test('full mock follows the GATE pattern, GA first, one-mark before two-mark', () => {
  const many = [];
  for (let i = 0; i < 6; i += 1) many.push(ga(i), q(1000 + i, { ...ga(0), id: `g2-${i}`, prompt: `GA two ${i}`, marks: 2 }));
  for (let i = 0; i < 26; i += 1) many.push(q(2000 + i));
  for (let i = 0; i < 31; i += 1) many.push(q(3000 + i, { marks: 2 }));
  const questions = bankOf(...many);
  const filters = normalizeFilters(catalog, { mode: 'mock', exam: 'CS' });
  assert.equal(mockAvailability(questions, catalog, filters).complete, true);
  const mock = pickMock(questions, catalog, filters);
  assert.equal(mock.questions.length, 65);
  assert.equal(mock.marks, 100);
  assert.deepEqual(mock.sections, [{ name: 'General Aptitude', start: 0, end: 10 }, { name: 'CS subjects', start: 10, end: 65 }]);
  assert.deepEqual(mock.questions.map((x) => x.marks).join(''), '1'.repeat(5) + '2'.repeat(5) + '1'.repeat(25) + '2'.repeat(30));
  assert.equal(new Set(mock.questions.map((x) => x.id)).size, 65);
  const small = pickMock(bankOf(ga(1), q(2)), catalog, filters);
  assert.equal(small.questions.length, 2);
  assert.equal(small.short.length, 4);
  assert.equal(mockAvailability(bankOf(ga(1)), catalog, filters).total, 1);
});

test('time per question is recorded and saved', () => {
  const questions = bankOf(q(1), q(2));
  const a = createAttempt({ questions, durationMinutes: 10, now: 0, id: 'x' });
  goTo(a, 1, 30000);
  goTo(a, 0, 50000);
  submit(a, 60000);
  assert.deepEqual(a.timeOn, { 't-1': 40000, 't-2': 20000 });
  const late = createAttempt({ questions, durationMinutes: 1, now: 0, id: 'y' });
  submit(late, 999999);
  assert.equal(late.timeOn['t-1'], 60000); // never more than the test lasted
  assert.equal(summarizeAttempt(a).topics['ds.tree'].timeMs, 60000);
});

test('mistakes come back after a few days and leave once answered right', () => {
  const day = 86400000;
  const questions = bankOf(q(1), q(2), q(3));
  const first = summarizeAttempt(finishedAttempt(questions, { 't-1': '1', 't-2': '9' }, { mode: 'offline' }, 0));
  let h = questionHistory([first]);
  assert.deepEqual([...mistakes(h, day).waiting].sort(), ['t-2', 't-3']);
  assert.deepEqual([...mistakes(h, REVISIT_DAYS * day + 60000).due].sort(), ['t-2', 't-3']);
  assert.equal(yourDifficulty(h.get('t-1')), 'easy for you');
  assert.equal(yourDifficulty(h.get('t-2')), 'hard for you');
  const second = summarizeAttempt(finishedAttempt([questions[1]], { 't-2': '2' }, { mode: 'offline' }, 5 * day));
  h = questionHistory([second, first]);
  assert.deepEqual([...mistakes(h, 10 * day).due], ['t-3']);
  assert.equal(yourDifficulty(h.get('t-2')), 'mixed for you');
  const pool = normalizeFilters(catalog, { exam: 'CS', subjects: ['ds'], pool: 'mistakes', count: 1 });
  assert.deepEqual(eligibleQuestions(questions, catalog, pool, { due: mistakes(h, 10 * day).due }).map((x) => x.id), ['t-3']);
  const fresh2 = normalizeFilters(catalog, { exam: 'CS', subjects: ['ds'], pool: 'new', count: 1 });
  assert.deepEqual(eligibleQuestions(bankOf(q(1), q(9)), catalog, fresh2, { seen: seenCounts([first]) }).map((x) => x.id), ['t-9']);
});

test('analysis: confidence range, recency weight, negative marks, slow mistakes', () => {
  const w = wilson(1, 3);
  assert.ok(w.low > 0.3 && w.low < 0.5 && w.high === 1);
  assert.ok(wilson(0.9, 50).low > w.low);
  const mcq = (n) => q(n, { type: 'MCQ', marks: 2, options: [{ id: 'A', text: 'x' }, { id: 'B', text: 'y' }], answer: 'A' });
  const set = bankOf(mcq(1), mcq(2));
  const now = Date.UTC(2026, 11, 10);
  const a = createAttempt({ questions: set, durationMinutes: 30, now: now - 3600000, id: 'm1' });
  setResponse(a, 't-1', 'B', now - 3500000);
  setResponse(a, 't-2', 'A', now - 3500000);
  goTo(a, 1, now - 3600000 + 10 * 60000); // 10 minutes on a 2-mark question, then wrong
  submit(a, now - 3600000 + 11 * 60000);
  const rec = summarizeAttempt(a);
  assert.equal(rec.lostThirds, 2);
  const d = dashboard([rec], { now });
  assert.equal(d.overall.lostThirds, 2);
  assert.equal(d.overall.wrongMcq, 1);
  assert.equal(d.slow.length, 1);
  assert.equal(d.slow[0].id, 't-1');
  // An old wrong answer weighs less than a recent right one.
  const old = summarizeAttempt(finishedAttempt([q(1)], { 't-1': '5' }, {}, now - 90 * 86400000));
  const recent = summarizeAttempt(finishedAttempt([q(1)], { 't-1': '1' }, {}, now - 1000));
  const t = dashboard([old, recent], { now }).topics[0];
  assert.ok(t.accuracy > 0.85, String(t.accuracy));
});

test('batch files: one compact question per line, same as server.py', () => {
  const text = formatBatch([{ id: 'a', prompt: 'Δ x²' }, { id: 'b' }]);
  assert.equal(text, '{"schemaVersion":1,"questions":[\n{"id":"a","prompt":"Δ x²"},\n{"id":"b"}\n]}\n');
  assert.equal(JSON.parse(text).questions.length, 2);
});

test('diagram paths become safe page addresses', () => {
  assert.equal(diagramUrl('diagrams/my book/q#1.png'), 'diagrams/my%20book/q%231.png');
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.message.split('\n').join('\n     ')}`);
  }
}
console.log(`${tests.length - failed} of ${tests.length} passed`);
process.exit(failed ? 1 : 0);
