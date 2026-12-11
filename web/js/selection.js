// Test setup rules: which subjects and topics a filter allows, which bank
// questions match, a varied pick, and full mocks in the GATE pattern.
// No DOM or storage access (shared with Android).
const SHARED_GROUP = 'General Aptitude';
export const ALL = 'all';
export const MODES = ['practice', 'mock'];
export const POOLS = ['all', 'new', 'mistakes'];
export const ANSWER_FILTERS = ['any', 'checked'];

// GATE paper: 65 questions, 100 marks, 180 minutes. GA: Q1-5 one mark,
// Q6-10 two marks. Subject: 25 one-mark, then 30 two-mark questions.
export const MOCK_MINUTES = 180;
export const MOCK_PATTERN = [
  { key: 'ga', name: 'General Aptitude', counts: { 1: 5, 2: 5 } },
  { key: 'subject', name: 'Subject', counts: { 1: 25, 2: 30 } },
];

const topicExams = (subject, topic) => (
  subject.group === SHARED_GROUP ? subject.exams : topic.exams ?? subject.exams);

// Subjects offered for an exam ('All', 'CS' or 'DA'), in catalog order.
export function subjectsFor(catalog, exam) {
  return catalog.subjects.filter((s) => exam === 'All' || s.exams.includes(exam));
}

// Topics offered for the exam and chosen subjects: [{ subject, topic }].
export function topicsFor(catalog, exam, subjectIds) {
  const chosen = subjectIds === ALL ? null : new Set(subjectIds);
  return subjectsFor(catalog, exam)
    .filter((s) => !chosen || chosen.has(s.id))
    .flatMap((subject) => subject.topics
      .filter((topic) => exam === 'All' || topicExams(subject, topic).includes(exam))
      .map((topic) => ({ subject, topic })));
}

const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);

// Drops choices that the exam or subjects no longer allow.
export function normalizeFilters(catalog, filters) {
  const mode = oneOf(filters.mode, MODES, 'practice');
  let exam = oneOf(filters.exam, ['All', 'CS', 'DA'], 'All');
  if (mode === 'mock' && exam === 'All') exam = 'CS'; // a mock is for one paper
  const subjectIds = new Set(subjectsFor(catalog, exam).filter((s) => s.topics.length).map((s) => s.id));
  // An empty choice means "All", so a filter never selects nothing.
  const some = (list) => (list.length ? list : ALL);
  const subjects = filters.subjects === ALL || filters.subjects === undefined ? ALL
    : some([].concat(filters.subjects ?? []).filter((id) => subjectIds.has(id)));
  const topicIds = new Set(topicsFor(catalog, exam, subjects).map((t) => t.topic.id));
  const topics = filters.topics === ALL || filters.topics === undefined ? ALL
    : some([].concat(filters.topics ?? []).filter((id) => topicIds.has(id)));
  const difficulty = ['easy', 'medium', 'hard'].includes(filters.difficulty) ? filters.difficulty : '';
  const count = Math.max(1, Math.min(200, Math.floor(Number(filters.count)) || 20));
  return {
    mode, exam, subjects, topics, difficulty, count,
    pool: oneOf(filters.pool, POOLS, 'all'),
    answers: oneOf(filters.answers, ANSWER_FILTERS, 'any'),
    allowShort: Boolean(filters.allowShort),
  };
}

// The topic ids a (normalized) filter covers.
export function allowedTopics(catalog, filters) {
  const all = topicsFor(catalog, filters.exam, filters.subjects).map((t) => t.topic.id);
  return new Set(filters.topics === ALL ? all : all.filter((id) => filters.topics.includes(id)));
}

export function matchesFilters(question, filters, topicIds) {
  return topicIds.has(question.topicId)
    && (filters.exam === 'All' || question.exams.includes(filters.exam))
    && (!filters.difficulty || question.difficulty === filters.difficulty);
}

// Answer-key and pool rules shared by practice tests and mocks.
// ctx: { status(q) -> checked|unchecked|disputed, seen: Map id -> times, due: Set of ids }
export function passesPool(question, filters, ctx = {}) {
  const status = ctx.status ? ctx.status(question) : 'checked';
  if (status === 'disputed') return false; // never test with a doubtful key
  if (filters.answers === 'checked' && status !== 'checked') return false;
  if (filters.pool === 'new' && (ctx.seen?.get(question.id) ?? 0) > 0) return false;
  if (filters.pool === 'mistakes' && !ctx.due?.has(question.id)) return false;
  return true;
}

export function eligibleQuestions(questions, catalog, filters, ctx = {}) {
  const topicIds = allowedTopics(catalog, filters);
  return questions.filter((q) => matchesFilters(q, filters, topicIds) && passesPool(q, filters, ctx));
}

export function shuffle(list, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Least-seen first, random among equals.
function leastSeen(list, count, seen, random) {
  const times = (id) => (seen instanceof Map ? seen.get(id) : seen[id]) ?? 0;
  return list
    .map((q) => ({ q, times: times(q.id), key: random() }))
    .sort((a, b) => a.times - b.times || a.key - b.key)
    .slice(0, count)
    .map((entry) => entry.q);
}

// Varied pick: questions you have seen least often come first, random among equals.
// seen: Map or object of question id -> times it appeared in earlier tests.
export function pickQuestions(eligible, count, seen = {}, random = Math.random) {
  return shuffle(leastSeen(eligible, count, seen, random), random);
}

// ---------- full mock ----------

function mockSlots(questions, catalog, filters, ctx) {
  const ga = new Set(catalog.subjects.filter((s) => s.group === SHARED_GROUP).map((s) => s.id));
  const known = new Set(catalog.subjects.flatMap((s) => s.topics.map((t) => t.id)));
  const pool = questions.filter((q) => q.exams.includes(filters.exam) && known.has(q.topicId)
    && passesPool(q, filters, ctx));
  return MOCK_PATTERN.map((section) => {
    const inSection = pool.filter((q) => ga.has(q.subjectId) === (section.key === 'ga'));
    return {
      name: section.key === 'ga' ? section.name : `${filters.exam} subjects`,
      slots: [1, 2].map((marks) => ({
        marks, need: section.counts[marks], have: inSection.filter((q) => q.marks === marks),
      })),
    };
  });
}

// How many questions each part of a mock needs and has.
export function mockAvailability(questions, catalog, filters, ctx = {}) {
  const parts = mockSlots(questions, catalog, filters, ctx).flatMap((s) => s.slots.map((slot) => ({
    section: s.name, marks: slot.marks, need: slot.need, have: slot.have.length,
  })));
  return {
    parts,
    complete: parts.every((p) => p.have >= p.need),
    total: parts.reduce((n, p) => n + Math.min(p.need, p.have), 0),
  };
}

// Builds the mock: GA first, one-mark before two-mark questions, as in GATE.
// Returns { questions, sections: [{ name, start, end }], short: [parts], marks }.
export function pickMock(questions, catalog, filters, ctx = {}, random = Math.random) {
  const picked = [];
  const sections = [];
  const short = [];
  for (const section of mockSlots(questions, catalog, filters, ctx)) {
    const start = picked.length;
    for (const slot of section.slots) {
      const chosen = shuffle(leastSeen(slot.have, slot.need, ctx.seen ?? {}, random), random);
      if (chosen.length < slot.need) {
        short.push({ section: section.name, marks: slot.marks, need: slot.need, have: chosen.length });
      }
      picked.push(...chosen);
    }
    if (picked.length > start) sections.push({ name: section.name, start, end: picked.length });
  }
  return { questions: picked, sections, short, marks: picked.reduce((n, q) => n + q.marks, 0) };
}

// A short readable description, kept with each attempt in the history.
export function describeFilters(catalog, filters) {
  const pool = { new: 'not seen before', mistakes: 'mistakes due' }[filters.pool];
  const key = filters.answers === 'checked' ? 'checked answers only' : null;
  if (filters.mode === 'mock') return [`Full mock ${filters.exam}`, pool, key].filter(Boolean).join(' · ');
  const subjects = new Map(catalog.subjects.map((s) => [s.id, s]));
  const topicNames = new Map(catalog.subjects.flatMap((s) => s.topics.map((t) => [t.id, `${s.name}: ${t.name}`])));
  const parts = [`Exam ${filters.exam}`];
  parts.push(filters.subjects === ALL ? 'all subjects'
    : filters.subjects.map((id) => subjects.get(id)?.name ?? id).join(', '));
  if (filters.topics !== ALL) parts.push(filters.topics.map((id) => topicNames.get(id) ?? id).join(', '));
  if (filters.difficulty) parts.push(filters.difficulty);
  if (pool) parts.push(pool);
  if (key) parts.push(key);
  return parts.join(' · ');
}
