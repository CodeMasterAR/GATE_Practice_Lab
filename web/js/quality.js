// Answer-key quality: whether each answer is checked, unchecked or disputed,
// your reviews, and the second-AI cross-check for Online sets.
// No DOM, network or storage access (shared with Android).
import { parseNumber } from './engine.js';

export const REVIEW_VERSION = 1;
export const STATUSES = ['checked', 'unchecked', 'disputed'];
export const STATUS_LABEL = { checked: 'Answer checked', unchecked: 'Answer not checked', disputed: 'Answer disputed' };

const isText = (value) => typeof value === 'string' && value.trim() !== '';

// Status from the question itself: book, previous-year and manual answers are
// trusted; AI answers only after a second AI agreed; any noted doubt is unchecked.
export function defaultStatus(question) {
  const s = question.source ?? {};
  if (s.crossCheck === 'disagree') return 'disputed';
  if (isText(s.note)) return 'unchecked';
  if (s.type === 'ai_generated' || s.via === 'ai') return s.crossCheck === 'agree' ? 'checked' : 'unchecked';
  return 'checked';
}

export function makeReview({ questionId, status, note = '', now }) {
  const random = Math.random().toString(36).slice(2, 8);
  return {
    version: REVIEW_VERSION,
    id: `review-${now}-${random}`,
    questionId,
    status,
    note: String(note).trim().slice(0, 1000),
    createdAt: now,
  };
}

export function isValidReview(r) {
  return Boolean(r && r.version === REVIEW_VERSION && isText(r.questionId)
    && STATUSES.includes(r.status) && Number.isFinite(r.createdAt));
}

// The latest review of each question: Map id -> review.
export function latestReviews(reviews) {
  const map = new Map();
  for (const r of reviews.filter(isValidReview).sort((a, b) => a.createdAt - b.createdAt)) map.set(r.questionId, r);
  return map;
}

// Your latest review wins over the default.
export function answerStatus(question, reviews) {
  return reviews?.get(question.id)?.status ?? defaultStatus(question);
}

export function countStatuses(questions, reviews) {
  const counts = { checked: 0, unchecked: 0, disputed: 0 };
  for (const q of questions) counts[answerStatus(q, reviews)] += 1;
  return counts;
}

// ---------- cross-check with a second AI ----------

// The questions without their answers, for a different AI to solve.
export function buildCrossCheckPrompt(questions) {
  const items = questions.map((q, i) => {
    const lines = [`Q${i + 1} (${q.type}${q.type === 'MSQ' ? ', one or more correct' : ''}): ${q.prompt}`];
    for (const o of q.options ?? []) lines.push(`  ${o.id}. ${o.text}`);
    return lines.join('\n');
  });
  return [
    `Solve these ${questions.length} GATE questions independently. Work each one out carefully.`,
    'MCQ: one option id. MSQ: a list of all correct option ids. NAT: a number.',
    'Reply with one JSON object only, no other text, in this form:',
    '{"answers": [{"n": 1, "answer": "B"}, {"n": 2, "answer": ["A", "C"]}, {"n": 3, "answer": 2.5}]}',
    '',
    ...items,
  ].join('\n');
}

// Reads {"answers": [{n, answer}]} (or a bare list) from a reply. Returns { answers } or { error }.
export function parseCrossCheck(text) {
  const source = String(text ?? '').trim();
  const tries = [source];
  for (const m of source.matchAll(/```[a-zA-Z]*\s*\n([\s\S]*?)```/g)) tries.push(m[1]);
  const first = source.search(/[[{]/);
  const last = Math.max(source.lastIndexOf('}'), source.lastIndexOf(']'));
  if (first >= 0 && last > first) tries.push(source.slice(first, last + 1));
  for (const candidate of tries) {
    try {
      const data = JSON.parse(candidate);
      const answers = Array.isArray(data) ? data : data?.answers;
      if (Array.isArray(answers)) return { answers };
    } catch {
      // try the next way of reading it
    }
  }
  return { error: 'No JSON with an "answers" list was found.' };
}

function sameAnswer(question, answer) {
  if (question.type === 'MCQ') return typeof answer === 'string' && answer.trim().toUpperCase() === question.answer;
  if (question.type === 'MSQ') {
    const list = [].concat(answer ?? []).map((x) => String(x).trim().toUpperCase());
    const set = new Set(list);
    return set.size === question.answer.length && question.answer.every((id) => set.has(id));
  }
  const n = typeof answer === 'number' ? answer : parseNumber(answer);
  if (n === null || !Number.isFinite(n)) return false;
  // Allow for rounding: a hair outside the range still agrees.
  const slack = Math.max(1e-9, Math.abs(question.answer.max) * 1e-6);
  return n >= question.answer.min - slack && n <= question.answer.max + slack;
}

const show = (answer) => (Array.isArray(answer) ? answer.join(', ') : String(answer));

// Compares the second AI's answers with the key: { [questionId]: { result, other } }
// where result is agree, disagree or missing.
export function compareAnswers(questions, answers) {
  const byNumber = new Map();
  for (const a of answers) {
    const n = Number(a?.n);
    if (Number.isInteger(n) && !byNumber.has(n)) byNumber.set(n, a.answer);
  }
  const results = {};
  questions.forEach((q, i) => {
    if (!byNumber.has(i + 1) || byNumber.get(i + 1) === null || byNumber.get(i + 1) === '') {
      results[q.id] = { result: 'missing', other: null };
    } else {
      const other = byNumber.get(i + 1);
      results[q.id] = { result: sameAnswer(q, other) ? 'agree' : 'disagree', other: show(other) };
    }
  });
  return results;
}

// The key of a question, written the way the cross-check shows it.
export function keyText(question) {
  if (question.type === 'NAT') {
    const { min, max } = question.answer;
    return min === max ? String(min) : `${min} to ${max}`;
  }
  return show(question.answer);
}

// Adds the cross-check result to a question's source before it is saved.
export function withCrossCheck(question, check) {
  if (!check || check.result === 'missing') return question;
  const source = { ...question.source, crossCheck: check.result };
  if (check.result === 'disagree') {
    const doubt = `Second AI answered ${check.other}; key says ${keyText(question)}.`;
    source.note = isText(source.note) ? `${source.note} ${doubt}` : doubt;
  }
  return { ...question, source };
}
