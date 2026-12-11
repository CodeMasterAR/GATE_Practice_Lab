// Online mode rules: the prompt to copy into an AI chat, reading its JSON
// reply, and checking each question until the requested set is complete.
// No DOM, network or storage access (shared with Android).
import { BANK_SCHEMA_VERSION, loadBank } from './bank.js';
import { allowedTopics, matchesFilters, topicsFor } from './selection.js';
import { withCrossCheck } from './quality.js';

const SHARED_GROUP = 'General Aptitude';
const isText = (value) => typeof value === 'string' && value.trim() !== '';

function examsOf(subject, topic, filters) {
  const allowed = subject.group === SHARED_GROUP ? subject.exams : topic.exams ?? subject.exams;
  return filters.exam === 'All' ? allowed : allowed.filter((e) => e === filters.exam);
}

// A compact prompt that works in any chat AI. `avoid`: prompts already accepted.
export function buildPrompt(catalog, filters, count, { previousYear = false, avoid = [] } = {}) {
  const topicIds = allowedTopics(catalog, filters);
  const topics = topicsFor(catalog, filters.exam, filters.subjects).filter((t) => topicIds.has(t.topic.id));
  const exam = filters.exam === 'All' ? 'CS and DA' : filters.exam;
  const sourceRule = previousYear
    ? '- Only real previous-year GATE questions, word for word. source: {"type": "previous_year", "reference": "GATE <year> <paper>, Q<number>", "url": "<link to the official paper or answer key>"}. If you are unsure of the source, year or answer, add "note" inside source saying so.'
    : '- source: {"type": "ai_generated"}. If you are unsure about an answer, add "note" inside source saying so.';
  const lines = [
    `Write exactly ${count} ${previousYear ? 'previous-year GATE' : 'new GATE-style'} practice questions for GATE ${exam}.`,
    'Reply with one JSON object only: no text before or after it.',
    '',
    'Use only these topics. Copy subjectId and topicId exactly; exams lists the allowed exams:',
    ...topics.map(({ subject, topic }) => `- subjectId "${subject.id}", topicId "${topic.id}" (${subject.name}: ${topic.name}), exams ${JSON.stringify(examsOf(subject, topic, filters))}`),
    topics.length > 1 ? 'Spread the questions over these topics.' : '',
    '',
    'Rules:',
    '- type: "MCQ" (exactly one correct option), "MSQ" (one or more correct options) or "NAT" (numerical answer). Mix the types as GATE does.',
    '- marks: 1 or 2. GATE scoring: a wrong MCQ loses 1/3 of its marks; MSQ needs exactly the correct set; NAT is correct inside the inclusive range answer.min to answer.max; MSQ and NAT have no negative marks.',
    '- MCQ and MSQ: four options with ids "A", "B", "C", "D" and different texts. MCQ answer: "B". MSQ answer: ["A", "C"]. NAT: no options; answer {"min": 2.5, "max": 2.5} (a small range if rounding is allowed).',
    `- difficulty: ${filters.difficulty ? `"${filters.difficulty}" for every question` : '"easy", "medium" or "hard"'}.`,
    '- Every question must be complete and self-contained, without figures (write any table as text). Solve each one yourself and check the answer before writing it.',
    '- explanation: a short worked solution. shortcut: a quicker method when there is one (otherwise leave it out).',
    '- Code goes between ``` lines inside prompt. Write maths as plain text, for example x^2, sqrt(3), 3/4.',
    sourceRule,
    ...(avoid.length ? ['', 'Do not repeat these questions:', ...avoid.slice(0, 40).map((p) => `- ${String(p).replace(/\s+/g, ' ').slice(0, 90)}`)] : []),
    '',
    'Format:',
    '{"schemaVersion": 1, "questions": [{"id": "q1", "exams": ["CS"], "subjectId": "...", "topicId": "...", "type": "MCQ", "marks": 1, "difficulty": "medium", "prompt": "...", "options": [{"id": "A", "text": "..."}, {"id": "B", "text": "..."}, {"id": "C", "text": "..."}, {"id": "D", "text": "..."}], "answer": "B", "explanation": "...", "shortcut": "...", "source": {"type": "ai_generated"}}]}',
  ];
  return lines.filter((line, i) => line !== '' || lines[i - 1] !== '').join('\n').trim();
}

// Reads a pasted reply or file. Accepts the object, a bare list, or either inside ``` fences.
export function parseReply(text) {
  const source = String(text ?? '').replace(/^﻿/, '').trim();
  if (!source) return { error: 'The reply is empty.' };
  const tries = [source];
  for (const match of source.matchAll(/```[a-zA-Z]*\s*\n([\s\S]*?)```/g)) tries.push(match[1]);
  const first = source.search(/[[{]/);
  const last = Math.max(source.lastIndexOf('}'), source.lastIndexOf(']'));
  if (first >= 0 && last > first) tries.push(source.slice(first, last + 1));
  for (const candidate of tries) {
    try {
      const data = JSON.parse(candidate);
      const questions = Array.isArray(data) ? data : data?.questions;
      if (Array.isArray(questions)) return { questions };
    } catch {
      // try the next way of reading it
    }
  }
  return { error: 'No JSON with a "questions" list was found. Ask the AI to reply with the JSON object only.' };
}

// Checks reply questions one by one against the bank and the filters, and adds
// the good ones to `pending` until it holds `pending.count` questions.
// pending: { filters, count, stamp, next, previousYear, accepted: [{ question, existingId }] }
// Returns { pending (updated copy), problems: [text], added, reused }.
export function addReply(pending, questions, { catalog, batches, diagrams }) {
  const next = { ...pending, accepted: [...pending.accepted] };
  const problems = [];
  let added = 0;
  let reused = 0;
  let extra = 0;
  const topicIds = allowedTopics(catalog, next.filters);
  const topicInfo = new Map(catalog.subjects.flatMap((s) => s.topics.map((t) => [t.id, { subject: s, topic: t }])));
  const used = new Set(next.accepted.map((a) => a.existingId ?? a.question.id));

  questions.forEach((raw, i) => {
    const label = `Reply question ${i + 1}`;
    if (next.accepted.length >= next.count) {
      extra += 1;
      return;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      problems.push(`${label}: not a question object`);
      return;
    }
    const q = { ...raw, id: `${next.stamp}-${String(next.next).padStart(3, '0')}` };
    if (q.diagram !== undefined) {
      problems.push(`${label}: figures are not supported in Online mode; ask for questions without figures`);
      return;
    }
    const src = raw.source && typeof raw.source === 'object' ? raw.source : {};
    if (next.previousYear) {
      if (src.type !== 'previous_year' || !isText(src.reference)) {
        problems.push(`${label}: previous-year questions need source.type "previous_year" and a source.reference`);
        return;
      }
      // Supplied by an AI, so not trusted until a second AI agrees.
      q.source = { ...src, via: 'ai' };
    } else {
      q.source = { ...src, type: 'ai_generated' };
    }
    delete q.source.crossCheck; // only the app's own cross-check may set this
    const info = topicInfo.get(q.topicId);
    if (!Array.isArray(q.exams) && info) q.exams = examsOf(info.subject, info.topic, next.filters);

    const newOnes = next.accepted.filter((a) => !a.existingId).map((a) => a.question);
    const trial = [...batches];
    if (newOnes.length) trial.push({ name: '￿1-accepted', text: JSON.stringify({ schemaVersion: BANK_SCHEMA_VERSION, questions: newOnes }) });
    trial.push({ name: '￿2-candidate', text: JSON.stringify({ schemaVersion: BANK_SCHEMA_VERSION, questions: [q] }) });
    const { questions: loaded, reports } = loadBank(trial, catalog, diagrams);
    const report = reports.at(-1);
    if (report.errors.length) {
      problems.push(...report.errors.map((e) => `${label}: ${e.replace(/^Question 1( \([^)]*\))?: /, '')}`));
      return;
    }
    if (report.matches.length) {
      const match = report.matches[0];
      if (used.has(match)) {
        problems.push(`${label}: repeats a question already in this set`);
        return;
      }
      const stored = loaded.find((x) => x.id === match);
      if (!matchesFilters(stored, next.filters, topicIds)) {
        problems.push(`${label}: matches bank question ${match}, which is outside the chosen filters`);
        return;
      }
      used.add(match);
      next.accepted.push({ question: stored, existingId: match });
      reused += 1;
      return;
    }
    const stored = loaded.find((x) => x.id === q.id);
    if (!matchesFilters(stored, next.filters, topicIds)) {
      const why = next.filters.difficulty && stored.difficulty !== next.filters.difficulty
        ? `difficulty must be "${next.filters.difficulty}"` : 'its exam or topic is outside the chosen filters';
      problems.push(`${label}: ${why}`);
      return;
    }
    used.add(q.id);
    next.accepted.push({ question: q, existingId: null });
    next.next += 1;
    added += 1;
  });
  if (extra) problems.push(`${extra} extra question(s) were not needed and were left out.`);
  return { pending: next, problems, added, reused };
}

// Questions in the set that still need saving to the bank.
export function newQuestions(pending) {
  return pending.accepted.filter((a) => !a.existingId).map((a) => a.question);
}

// The new questions as they will be saved, with any cross-check result.
export function questionsToSave(pending) {
  return newQuestions(pending).map((q) => withCrossCheck(q, pending.crossCheck?.[q.id]));
}

// Takes questions out of the set (for example ones the cross-check disputed).
export function removeQuestions(pending, ids) {
  const drop = new Set(ids);
  const crossCheck = { ...(pending.crossCheck ?? {}) };
  for (const id of drop) delete crossCheck[id];
  const gone = pending.accepted.filter((a) => drop.has(a.existingId ?? a.question.id)).map((a) => a.question.prompt);
  return {
    ...pending,
    crossCheck,
    rejected: [...(pending.rejected ?? []), ...gone], // asked not to come back
    accepted: pending.accepted.filter((a) => !drop.has(a.existingId ?? a.question.id)),
  };
}

// Questions in the set that carry a doubt from the AI (source.note).
export function notesForReview(pending) {
  return pending.accepted
    .filter((a) => isText(a.question.source?.note))
    .map((a) => ({ id: a.existingId ?? a.question.id, note: a.question.source.note }));
}
