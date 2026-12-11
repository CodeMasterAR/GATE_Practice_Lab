// Quiz engine: state and scoring rules only. No DOM or storage access,
// so the web app and the Android app can share this file unchanged.

export const ATTEMPT_VERSION = 1;

// GATE gives 180 minutes for 100 marks.
export function defaultDurationMinutes(marks) {
  return Math.max(1, Math.ceil((marks * 180) / 100));
}

export function totalMarks(questions) {
  return questions.reduce((sum, q) => sum + q.marks, 0);
}

// Returns a finite number, or null if the text is not a plain decimal number.
export function parseNumber(text) {
  const s = String(text ?? '').trim();
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function hasResponse(question, response) {
  if (question.type === 'MSQ') return Array.isArray(response) && response.length > 0;
  if (question.type === 'NAT') return parseNumber(response) !== null;
  return typeof response === 'string' && response !== '';
}

export function validateQuestion(q) {
  const errors = [];
  if (!q || typeof q !== 'object') return ['question is not an object'];
  if (!q.id) errors.push('missing id');
  if (!q.prompt) errors.push('missing prompt');
  if (!['MCQ', 'MSQ', 'NAT'].includes(q.type)) errors.push('type must be MCQ, MSQ or NAT');
  if (![1, 2].includes(q.marks)) errors.push('marks must be 1 or 2');
  if (q.type === 'NAT') {
    const a = q.answer;
    if (!a || !Number.isFinite(a.min) || !Number.isFinite(a.max) || a.min > a.max) {
      errors.push('NAT answer needs numeric min <= max');
    }
  } else if (q.type === 'MCQ' || q.type === 'MSQ') {
    const ids = Array.isArray(q.options) ? q.options.map((o) => o.id) : [];
    if (ids.length < 2 || new Set(ids).size !== ids.length) {
      errors.push('needs at least two options with unique ids');
    }
    if (q.type === 'MCQ' && !ids.includes(q.answer)) errors.push('MCQ answer must be one option id');
    if (q.type === 'MSQ' && !(Array.isArray(q.answer) && q.answer.length > 0
        && new Set(q.answer).size === q.answer.length
        && q.answer.every((id) => ids.includes(id)))) {
      errors.push('MSQ answer must be a list of option ids');
    }
  }
  return errors;
}

// meta: optional details kept with the attempt (mode, filters) for history.
export function createAttempt({ questions, durationMinutes, now, id, meta = null }) {
  if (!questions.length) throw new Error('A test needs at least one question');
  if (!(durationMinutes > 0)) throw new Error('Duration must be positive');
  const attempt = {
    version: ATTEMPT_VERSION,
    id: id ?? `attempt-${now}`,
    startedAt: now,
    deadline: now + Math.round(durationMinutes * 60000),
    submittedAt: null,
    autoSubmitted: false,
    current: 0,
    // A snapshot, so later bank edits cannot change a past attempt.
    questions: JSON.parse(JSON.stringify(questions)),
    responses: {},
    visited: { [questions[0].id]: true },
    marked: {},
    timeOn: {}, // milliseconds spent on each question
    enteredAt: now, // when the current question was opened
    meta,
  };
  return attempt;
}

export function isOpen(attempt, now) {
  return attempt.submittedAt === null && now < attempt.deadline;
}

// Adds the time since the current question was opened to that question.
// Older saved attempts have no timeOn; they start counting from here.
function noteTime(attempt, now) {
  attempt.timeOn ??= {};
  const id = attempt.questions[attempt.current].id;
  const from = Math.max(attempt.enteredAt ?? now, attempt.startedAt);
  attempt.timeOn[id] = (attempt.timeOn[id] ?? 0) + Math.max(0, Math.min(now, attempt.deadline) - from);
  attempt.enteredAt = now;
}

export function goTo(attempt, index, now) {
  if (!isOpen(attempt, now)) return false;
  if (index < 0 || index >= attempt.questions.length) return false;
  noteTime(attempt, now);
  attempt.current = index;
  attempt.visited[attempt.questions[index].id] = true;
  return true;
}

// response: option id (MCQ), list of option ids (MSQ), typed text (NAT),
// or null to clear.
export function setResponse(attempt, questionId, response, now) {
  if (!isOpen(attempt, now)) return false;
  const empty = response === null || response === '' || (Array.isArray(response) && !response.length);
  if (empty) delete attempt.responses[questionId];
  else attempt.responses[questionId] = response;
  return true;
}

export function toggleMark(attempt, questionId, now) {
  if (!isOpen(attempt, now)) return false;
  if (attempt.marked[questionId]) delete attempt.marked[questionId];
  else attempt.marked[questionId] = true;
  return true;
}

export function statusOf(attempt, question) {
  const answered = hasResponse(question, attempt.responses[question.id]);
  if (attempt.marked[question.id]) return answered ? 'answered-marked' : 'marked';
  if (answered) return 'answered';
  return attempt.visited[question.id] ? 'not-answered' : 'not-visited';
}

export function counts(attempt) {
  const answered = attempt.questions
    .filter((q) => hasResponse(q, attempt.responses[q.id])).length;
  return {
    answered,
    unanswered: attempt.questions.length - answered,
    marked: Object.keys(attempt.marked).length,
  };
}

// Submitting after the deadline records the deadline as the submit time.
export function submit(attempt, now) {
  if (attempt.submittedAt !== null) return false;
  noteTime(attempt, now);
  attempt.autoSubmitted = now >= attempt.deadline;
  attempt.submittedAt = Math.min(now, attempt.deadline);
  return true;
}

// Marks are counted in thirds (integers) so that -1/3 never drifts.
export function scoreQuestion(question, response) {
  if (!hasResponse(question, response)) return { outcome: 'unanswered', thirds: 0 };
  let correct;
  if (question.type === 'MCQ') {
    correct = response === question.answer;
  } else if (question.type === 'MSQ') {
    const chosen = new Set(response);
    correct = chosen.size === question.answer.length
      && question.answer.every((id) => chosen.has(id));
  } else {
    const n = parseNumber(response);
    correct = n >= question.answer.min && n <= question.answer.max;
  }
  if (correct) return { outcome: 'correct', thirds: question.marks * 3 };
  return { outcome: 'incorrect', thirds: question.type === 'MCQ' ? -question.marks : 0 };
}

export function scoreAttempt(attempt) {
  const items = attempt.questions.map((q) => ({
    id: q.id,
    ...scoreQuestion(q, attempt.responses[q.id]),
    timeMs: attempt.timeOn?.[q.id] ?? 0,
  }));
  const count = (o) => items.filter((i) => i.outcome === o).length;
  const correct = count('correct');
  const incorrect = count('incorrect');
  return {
    items,
    scoreThirds: items.reduce((sum, i) => sum + i.thirds, 0),
    maxMarks: totalMarks(attempt.questions),
    correct,
    incorrect,
    unanswered: count('unanswered'),
    // Share of attempted questions that were correct.
    accuracy: correct + incorrect ? correct / (correct + incorrect) : null,
    timeSpentMs: (attempt.submittedAt ?? attempt.startedAt) - attempt.startedAt,
  };
}

export function formatMarks(thirds) {
  const value = thirds / 3;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

// Guards against damaged or outdated saved data.
export function isValidAttempt(a) {
  return Boolean(a && a.version === ATTEMPT_VERSION
    && Number.isFinite(a.startedAt) && Number.isFinite(a.deadline)
    && Array.isArray(a.questions) && a.questions.length
    && a.questions.every((q) => validateQuestion(q).length === 0)
    && a.responses && a.visited && a.marked
    && a.questions[a.current]);
}
