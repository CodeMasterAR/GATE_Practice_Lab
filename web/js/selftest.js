// Rule checks for the engine and calculator. Open /selftest.html to run them.
import {
  counts, createAttempt, defaultDurationMinutes, formatMarks, goTo, isValidAttempt,
  scoreAttempt, scoreQuestion, setResponse, statusOf, submit, toggleMark, totalMarks,
  validateQuestion,
} from './engine.js';
import { evaluate, formatResult } from './calculator.js';
import { countBank, loadBank } from './bank.js';

const mcq = (marks) => ({
  id: `mcq${marks}`, type: 'MCQ', marks, prompt: 'p', answer: 'B',
  options: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }],
});
const msq = {
  id: 'msq', type: 'MSQ', marks: 2, prompt: 'p', answer: ['A', 'C'],
  options: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }, { id: 'C', text: 'c' }],
};
const nat = { id: 'nat', type: 'NAT', marks: 1, prompt: 'p', answer: { min: -1.5, max: 2 } };

function equal(actual, expected) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`expected ${b}, got ${a}`);
}

const calc = (text, options) => formatResult(evaluate(text, options));

function throws(fn) {
  try { fn(); } catch { return; }
  throw new Error('expected an error');
}

const fresh = () => createAttempt({ questions: [mcq(1), msq, nat], durationMinutes: 10, now: 1000 });

const catalog = {
  subjects: [
    { id: 's', name: 'S', exams: ['CS'], topics: [{ id: 's.t', name: 'T' }] },
    { id: 'g', name: 'G', group: 'General Aptitude', exams: ['CS', 'DA'], topics: [{ id: 'g.t', name: 'T' }] },
    { id: 'empty', name: 'E', exams: ['CS'], topics: [] },
  ],
};
const banked = (extra) => ({
  ...mcq(1), exams: ['CS'], subjectId: 's', topicId: 's.t', explanation: '',
  source: { type: 'manual' }, ...extra,
});
const batch = (name, ...questions) => ({ name, text: JSON.stringify({ schemaVersion: 1, questions }) });
const load = (...batches) => loadBank(batches, catalog);

const TESTS = {
  'Bank: counts, with General Aptitude shared and counted once': () => {
    const ga = banked({ id: 'ga', prompt: 'other', subjectId: 'g', topicId: 'g.t', difficulty: 'easy' });
    const c = countBank(load(batch('a.json', banked(), ga)).questions);
    equal([c.total, c.byExam, c.byDifficulty.easy, c.byDifficulty.unrated, c.byTopic['g.t']],
      [2, { CS: 2, DA: 1 }, 1, 1, 1]);
  },
  'Bank: repeats are stored once': () => {
    const reordered = banked({ id: 'copy', prompt: ' p ', answer: 'A', options: [{ id: 'A', text: 'b' }, { id: 'B', text: 'a' }] });
    const r = load(batch('a.json', banked()), batch('b.json', banked(), reordered));
    equal([r.questions.length, r.reports[1].added, r.reports[1].duplicates.length, r.reports[1].errors], [1, 0, 2, []]);
  },
  'Bank: a conflicting batch adds nothing and keeps older data': () => {
    const fresh2 = banked({ id: 'new', prompt: 'new one' });
    for (const clash of [banked({ prompt: 'changed' }), banked({ id: 'x', answer: 'A' })]) {
      const r = load(batch('b.json', fresh2, clash), batch('a.json', banked()));
      equal([r.questions.map((q) => q.id), r.reports[1].added, r.reports[1].errors.length], [['mcq1'], 0, 1]);
    }
  },
  'Bank: bad files and fields are reported': () => {
    const bad = [
      banked({ topicId: 'nope' }), banked({ exams: ['DA'] }), banked({ subjectId: 'empty' }),
      banked({ source: { type: 'demo' } }), banked({ difficulty: 'x' }), banked({ options: [null, null] }),
      banked({ diagram: 'diagrams/missing.png' }), banked({ answer: 'Z' }), null,
    ];
    for (const q of bad) equal(load(batch('a.json', q)).reports[0].errors.length, 1);
    equal(load({ name: 'a.json', text: '{oops' }).reports[0].errors.length, 1);
    equal(load({ name: 'a.json', text: '{"schemaVersion":2}' }).reports[0].errors.length, 1);
  },
  'Bank: code indentation makes questions different': () => {
    const one = banked({ id: 'i1', prompt: 'Run:\n```\nif x:\n    a()\n    b()\n```' });
    const two = banked({ id: 'i2', prompt: 'Run:\n```\nif x:\n    a()\nb()\n```' });
    equal(load(batch('a.json', one, two)).questions.length, 2);
  },
  'MCQ: full marks, one-third penalty, zero if blank': () => {
    equal(scoreQuestion(mcq(1), 'B').thirds, 3);
    equal(scoreQuestion(mcq(1), 'A').thirds, -1);
    equal(scoreQuestion(mcq(2), 'A').thirds, -2);
    equal(scoreQuestion(mcq(2), undefined).thirds, 0);
    equal([formatMarks(-1), formatMarks(-2), formatMarks(4), formatMarks(6)], ['-0.33', '-0.67', '1.33', '2']);
  },
  'MSQ: exact match only, no negative marks': () => {
    equal(scoreQuestion(msq, ['C', 'A']).thirds, 6);
    equal(scoreQuestion(msq, ['A']).thirds, 0);
    equal(scoreQuestion(msq, ['A', 'B', 'C']).thirds, 0);
    equal(scoreQuestion(msq, []).outcome, 'unanswered');
  },
  'NAT: both ends of the range are accepted, no negative marks': () => {
    for (const ok of ['-1.5', '2', '2.0', '0', '.5']) equal(scoreQuestion(nat, ok).thirds, 3);
    for (const no of ['-1.51', '2.01']) equal(scoreQuestion(nat, no), { outcome: 'incorrect', thirds: 0 });
    for (const blank of ['', '-', 'abc', '1,5']) equal(scoreQuestion(nat, blank).outcome, 'unanswered');
  },
  'Totals and default duration': () => {
    equal(totalMarks([mcq(1), msq, nat]), 4);
    equal([defaultDurationMinutes(100), defaultDurationMinutes(9), defaultDurationMinutes(1)], [180, 17, 2]);
  },
  'Palette states and counts': () => {
    const a = fresh();
    equal(a.questions.map((q) => statusOf(a, q)), ['not-answered', 'not-visited', 'not-visited']);
    setResponse(a, 'mcq1', 'B', 2000);
    goTo(a, 1, 2000);
    toggleMark(a, 'msq', 2000);
    goTo(a, 2, 2000);
    setResponse(a, 'nat', '1', 2000);
    toggleMark(a, 'nat', 2000);
    equal(a.questions.map((q) => statusOf(a, q)), ['answered', 'marked', 'answered-marked']);
    equal(counts(a), { answered: 2, unanswered: 1, marked: 2 });
    setResponse(a, 'mcq1', null, 2000);
    equal(statusOf(a, a.questions[0]), 'not-answered');
  },
  'Early submit records the time spent': () => {
    const a = fresh();
    setResponse(a, 'mcq1', 'A', 2000);
    submit(a, 31000);
    const r = scoreAttempt(a);
    equal([a.autoSubmitted, r.timeSpentMs, r.scoreThirds, r.maxMarks, r.accuracy], [false, 30000, -1, 4, 0]);
  },
  'Deadline: no late changes, auto-submit at the deadline': () => {
    const a = fresh();
    equal(a.deadline, 601000);
    equal(setResponse(a, 'mcq1', 'B', 601000), false);
    submit(a, 999999);
    equal([a.autoSubmitted, a.submittedAt, submit(a, 999999)], [true, 601000, false]);
  },
  'Saved attempt survives a JSON round trip': () => {
    const a = fresh();
    setResponse(a, 'mcq1', 'B', 2000);
    const copy = JSON.parse(JSON.stringify(a));
    equal([isValidAttempt(copy), copy.deadline, copy.responses.mcq1], [true, 601000, 'B']);
    equal(isValidAttempt({ version: 1 }), false);
  },
  'Bad questions are rejected': () => {
    equal(validateQuestion(msq), []);
    equal(validateQuestion({ ...mcq(1), answer: 'Z' }).length, 1);
    equal(validateQuestion({ ...mcq(1), marks: 3 }).length, 1);
    equal(validateQuestion({ ...nat, answer: { min: 3, max: 2 } }).length, 1);
  },
  'Calculator: precedence, powers, roots, brackets': () => {
    equal([calc('2+3×4'), calc('(2+3)×4'), calc('-2^2'), calc('2^3^2'), calc('2^-1')], ['14', '20', '-4', '512', '0.5']);
    equal([calc('sqrt(16)+cbrt(27)'), calc('32^(1/5'), calc('5!'), calc('2π'), calc('Ans+1', { ans: 4 })],
      ['7', '2', '120', '6.28318530718', '5']);
  },
  'Calculator: trigonometry and logarithms': () => {
    equal([calc('sin(30)'), calc('cos(90)'), calc('sin(180)'), calc('asin(1)')], ['0.5', '0', '0', '90']);
    equal([calc('sin(π÷2)', { degrees: false }), calc('atan(1)×4', { degrees: false })], ['1', '3.14159265359']);
    equal([calc('log(1000)'), calc('ln(e^2)'), calc('log2(8)')], ['3', '2', '3']);
  },
  'Calculator: errors instead of wrong answers': () => {
    for (const bad of ['1÷0', 'tan(90)', 'sqrt(-1)', '2+', 'abc', '2 3', 'ln(0)']) throws(() => evaluate(bad));
  },
};

export function runTests() {
  return Object.entries(TESTS).map(([name, test]) => {
    try {
      test();
      return { name, ok: true };
    } catch (error) {
      return { name, ok: false, detail: error.message };
    }
  });
}
