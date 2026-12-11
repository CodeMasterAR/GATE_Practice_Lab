// Test history and performance: what is saved after a test, the dashboard
// figures, your record per question, and mistakes due for revision.
// No DOM or storage access (shared with Android).
import { scoreAttempt } from './engine.js';

export const HISTORY_VERSION = 1;
export const MIN_ANSWERED = 5; // fewer answered questions than this: too little data
export const STRONG = 0.7;
export const WEAK = 0.5;
export const HALF_LIFE_DAYS = 30; // a result this old counts half as much as today's
export const REVISIT_DAYS = 2; // a mistake comes back after this many days
export const MINUTES_PER_MARK = 1.8; // GATE: 180 minutes for 100 marks
const DAY = 86400000;

// The record saved in database/history when a test is submitted.
export function summarizeAttempt(attempt) {
  const result = scoreAttempt(attempt);
  const topics = {};
  let lostThirds = 0;
  let wrongMcq = 0;
  attempt.questions.forEach((q, i) => {
    const item = result.items[i];
    const t = topics[q.topicId] ??= {
      subjectId: q.subjectId, correct: 0, incorrect: 0, unanswered: 0, scoreThirds: 0, maxMarks: 0, timeMs: 0,
    };
    t[item.outcome] += 1;
    t.scoreThirds += item.thirds;
    t.maxMarks += q.marks;
    t.timeMs += item.timeMs;
    if (item.thirds < 0) {
      lostThirds -= item.thirds;
      wrongMcq += 1;
    }
  });
  const meta = attempt.meta ?? {};
  return {
    version: HISTORY_VERSION,
    id: attempt.id,
    mode: meta.mode ?? 'offline',
    exam: meta.filters?.exam ?? 'All',
    filters: meta.filters ?? null,
    filterText: meta.filterText ?? '',
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    autoSubmitted: attempt.autoSubmitted,
    durationMinutes: Math.round((attempt.deadline - attempt.startedAt) / 60000),
    questionCount: attempt.questions.length,
    maxMarks: result.maxMarks,
    scoreThirds: result.scoreThirds,
    correct: result.correct,
    incorrect: result.incorrect,
    unanswered: result.unanswered,
    accuracy: result.accuracy,
    timeSpentMs: result.timeSpentMs,
    lostThirds, // marks lost to negative marking, in thirds
    wrongMcq,
    topics,
    attempt, // full copy, so the test can be reopened for review
  };
}

export function isValidRecord(r) {
  return Boolean(r && r.version === HISTORY_VERSION && typeof r.id === 'string'
    && Number.isFinite(r.submittedAt) && Number.isFinite(r.maxMarks) && r.maxMarks > 0
    && Number.isFinite(r.scoreThirds) && r.topics && typeof r.topics === 'object');
}

export function filterRecords(records, { exam = 'All', mode = 'All' } = {}) {
  return records.filter((r) => (exam === 'All' || r.exam === exam) && (mode === 'All' || r.mode === mode));
}

// Each question's outcomes in a record (from its saved attempt).
function outcomes(record) {
  const a = record.attempt;
  if (!a || !Array.isArray(a.questions)) return [];
  try {
    const { items } = scoreAttempt(a);
    return a.questions.map((q, i) => ({ q, ...items[i] }));
  } catch {
    return [];
  }
}

// How many times each question appeared in saved tests (for a varied pick).
export function seenCounts(records) {
  const seen = new Map();
  for (const r of records) {
    for (const q of r.attempt?.questions ?? []) seen.set(q.id, (seen.get(q.id) ?? 0) + 1);
  }
  return seen;
}

// Your record per question: Map id -> { seen, correct, incorrect, unanswered, last, lastSeen, timeMs }.
export function questionHistory(records) {
  const map = new Map();
  for (const r of [...records].sort((a, b) => a.submittedAt - b.submittedAt)) {
    for (const item of outcomes(r)) {
      const h = map.get(item.id) ?? { seen: 0, correct: 0, incorrect: 0, unanswered: 0, last: null, lastSeen: 0, timeMs: 0 };
      h.seen += 1;
      h[item.outcome] += 1;
      h.last = item.outcome;
      h.lastSeen = r.submittedAt;
      h.timeMs += item.timeMs ?? 0;
      map.set(item.id, h);
    }
  }
  return map;
}

// How hard a question has been for you, from your own results.
export function yourDifficulty(h) {
  if (!h || !h.seen) return null;
  if (h.correct === h.seen) return 'easy for you';
  if (h.correct === 0) return 'hard for you';
  return 'mixed for you';
}

// Questions whose latest result was wrong or skipped. Due after REVISIT_DAYS;
// they leave the list once answered correctly.
export function mistakes(history, now = Date.now()) {
  const due = new Set();
  const waiting = new Set();
  for (const [id, h] of history) {
    if (h.last === 'correct') continue;
    (now - h.lastSeen >= REVISIT_DAYS * DAY ? due : waiting).add(id);
  }
  return { due, waiting };
}

// Monday 00:00 local time of the week containing `time`.
export function weekStart(time) {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

// 95% Wilson interval for a success rate p seen over n tries.
export function wilson(p, n, z = 1.96) {
  if (!n) return { low: null, high: null };
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

const percent = (thirds, marks) => (marks ? thirds / 3 / marks : null);

// Everything the dashboard shows, for already filtered records.
export function dashboard(records, { now = Date.now(), weeks = 8 } = {}) {
  const sum = (key) => records.reduce((s, r) => s + (r[key] ?? 0), 0);
  const correct = sum('correct');
  const incorrect = sum('incorrect');
  const overall = {
    tests: records.length,
    scoreThirds: sum('scoreThirds'),
    maxMarks: sum('maxMarks'),
    scorePercent: percent(sum('scoreThirds'), sum('maxMarks')),
    answered: correct + incorrect,
    correct,
    accuracy: correct + incorrect ? correct / (correct + incorrect) : null,
    timeSpentMs: sum('timeSpentMs'),
    lostThirds: 0,
    wrongMcq: 0,
  };

  const thisWeek = weekStart(now);
  const weekly = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    // Step back in days, then snap, so clock changes cannot skip a week.
    const start = weekStart(thisWeek - i * 7 * DAY + DAY / 2);
    const end = weekStart(start + 7 * DAY + DAY / 2);
    const inWeek = records.filter((r) => r.submittedAt >= start && r.submittedAt < end);
    const marks = inWeek.reduce((s, r) => s + r.maxMarks, 0);
    weekly.push({
      start,
      tests: inWeek.length,
      scorePercent: percent(inWeek.reduce((s, r) => s + r.scoreThirds, 0), marks),
    });
  }

  // Per topic: raw counts, and counts weighted so recent results matter more.
  const byTopic = new Map();
  const slow = [];
  for (const r of records) {
    const weight = 0.5 ** (Math.max(0, now - r.submittedAt) / DAY / HALF_LIFE_DAYS);
    for (const item of outcomes(r)) {
      const { q } = item;
      const t = byTopic.get(q.topicId) ?? {
        topicId: q.topicId, subjectId: q.subjectId, correct: 0, incorrect: 0, unanswered: 0,
        wCorrect: 0, wAnswered: 0, timeMs: 0, timed: 0,
      };
      t[item.outcome] += 1;
      if (item.outcome !== 'unanswered') {
        t.wAnswered += weight;
        if (item.outcome === 'correct') t.wCorrect += weight;
      }
      if (item.timeMs > 0) {
        t.timeMs += item.timeMs;
        t.timed += 1;
      }
      byTopic.set(q.topicId, t);
      if (item.thirds < 0) {
        overall.lostThirds -= item.thirds;
        overall.wrongMcq += 1;
      }
      const expected = q.marks * MINUTES_PER_MARK * 60000;
      if (item.outcome !== 'correct' && item.timeMs > 1.5 * expected) {
        slow.push({ id: q.id, topicId: q.topicId, prompt: q.prompt, timeMs: item.timeMs, expectedMs: expected, outcome: item.outcome, when: r.submittedAt });
      }
    }
  }
  const topics = [...byTopic.values()].map((t) => {
    const answered = t.correct + t.incorrect;
    const accuracy = t.wAnswered ? t.wCorrect / t.wAnswered : null; // recency-weighted
    const range = wilson(accuracy ?? 0, answered);
    let verdict = 'too little data';
    if (answered >= MIN_ANSWERED) verdict = accuracy >= STRONG ? 'strong' : accuracy < WEAK ? 'weak' : 'average';
    return {
      topicId: t.topicId, subjectId: t.subjectId, correct: t.correct, incorrect: t.incorrect,
      unanswered: t.unanswered, answered, accuracy, low: range.low, high: range.high, verdict,
      avgTimeMs: t.timed ? t.timeMs / t.timed : null,
    };
  }).sort((a, b) => (b.low ?? -1) - (a.low ?? -1) || b.answered - a.answered);

  slow.sort((a, b) => b.when - a.when);
  const history = [...records].sort((a, b) => b.submittedAt - a.submittedAt);
  return { overall, weekly, topics, slow: slow.slice(0, 10), history };
}
