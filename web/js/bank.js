// Question bank rules: check batches, merge them, count questions.
// No DOM, network or storage access, so the Android app can reuse this file.
// The format is documented in docs/QUESTION_FORMAT.md.
import { validateQuestion } from './engine.js';

export const BANK_SCHEMA_VERSION = 1;
export const EXAMS = ['CS', 'DA'];
export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const SOURCE_TYPES = ['practice_book', 'ai_generated', 'previous_year', 'manual'];
const SHARED_GROUP = 'General Aptitude';

// Space-saving file layout for a batch: one compact question per line, so a
// file stays readable and editable per question. Same as to_json in server.py.
export function formatBatch(questions) {
  return `{"schemaVersion":${BANK_SCHEMA_VERSION},"questions":[\n${questions.map((q) => JSON.stringify(q)).join(',\n')}\n]}\n`;
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';

// Ignores spacing differences, but keeps code blocks exact (Python indentation matters).
function normalizeText(text) {
  return String(text).normalize('NFC').replace(/\r/g, '').split('```')
    .map((part, i) => (i % 2
      ? part.replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '')
      : part.replace(/\s+/g, ' ').trim()))
    .join('```');
}

// What makes two questions "the same question", whatever their ids.
function fingerprint(q) {
  const options = (q.options ?? []).map((o) => normalizeText(o.text)).sort();
  return JSON.stringify([q.type, normalizeText(q.prompt), options, q.diagram ?? '']);
}

// The correct answer by option text, so reordered options still compare equal.
function answerKey(q) {
  if (q.type === 'NAT') return JSON.stringify([q.answer.min, q.answer.max]);
  const texts = [].concat(q.answer)
    .map((id) => normalizeText(q.options.find((o) => o.id === id).text));
  return JSON.stringify(texts.sort());
}

// JSON with sorted keys, to tell whether two records are identical.
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function indexCatalog(catalog) {
  return new Map(catalog.subjects.map((subject) => [subject.id, {
    subject,
    topics: new Map(subject.topics.map((t) => [t.id, t])),
  }]));
}

function checkQuestion(q, subjects, diagrams) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return ['is not an object'];
  const errors = [];
  if (!(isText(q.id) && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q.id))) {
    errors.push('id must use letters, digits, dot, dash or underscore');
  }
  if (!isText(q.prompt)) errors.push('missing prompt');

  const choice = q.type === 'MCQ' || q.type === 'MSQ';
  const optionsOk = Array.isArray(q.options)
    && q.options.every((o) => o && isText(o.id) && isText(o.text));
  if (choice && !optionsOk) errors.push('every option needs a text id and text');
  if (choice && optionsOk
      && new Set(q.options.map((o) => normalizeText(o.text))).size !== q.options.length) {
    errors.push('two options have the same text');
  }
  if (q.type === 'NAT' && q.options?.length) errors.push('NAT must not have options');
  errors.push(...validateQuestion(choice && !optionsOk ? { ...q, options: [] } : q)
    .filter((e) => !['missing id', 'missing prompt'].includes(e)));

  if (typeof q.explanation !== 'string') errors.push('explanation must be text (may be empty)');
  if (q.shortcut !== undefined && typeof q.shortcut !== 'string') errors.push('shortcut must be text');

  const examsOk = Array.isArray(q.exams) && q.exams.length > 0
    && new Set(q.exams).size === q.exams.length && q.exams.every((e) => EXAMS.includes(e));
  if (!examsOk) errors.push('exams must list CS, DA or both');

  const entry = subjects.get(q.subjectId);
  const topic = entry?.topics.get(q.topicId);
  if (!entry) errors.push(`unknown subjectId "${q.subjectId}"`);
  else if (!entry.topics.size) errors.push(`${entry.subject.name} has no topics in the catalog yet`);
  else if (!topic) errors.push(`topicId "${q.topicId}" is not a topic of ${entry.subject.name}`);
  else if (examsOk && entry.subject.group !== SHARED_GROUP) {
    const allowed = topic.exams ?? entry.subject.exams;
    const extra = q.exams.filter((e) => !allowed.includes(e));
    if (extra.length) errors.push(`catalog does not map this topic to ${extra.join(', ')}`);
  }

  if (!SOURCE_TYPES.includes(q.source?.type)) {
    errors.push(`source.type must be one of ${SOURCE_TYPES.join(', ')}`);
  }
  if (q.difficulty !== undefined && !DIFFICULTIES.includes(q.difficulty)) {
    errors.push('difficulty must be easy, medium or hard, or left out');
  }
  if (q.diagram !== undefined && !diagrams.has(q.diagram)) {
    errors.push(`diagram file "${q.diagram}" was not found under diagrams/`);
  }
  return errors;
}

// batches: [{ name, text }] or [{ name, error }].
// Files are read in name order, and each one is all or nothing: a batch with
// any error adds no questions and leaves earlier batches untouched.
export function loadBank(batches, catalog, diagramFiles = []) {
  const subjects = indexCatalog(catalog);
  const diagrams = new Set(diagramFiles);
  const byId = new Map();
  const byContent = new Map();
  const questions = [];
  const reports = [];
  const sorted = [...batches].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const batch of sorted) {
    const report = { name: batch.name, added: 0, duplicates: [], matches: [], errors: [] };
    reports.push(report);
    let data;
    try {
      if (batch.error) throw new Error(batch.error);
      data = JSON.parse(batch.text);
    } catch (error) {
      report.errors.push(`Not readable JSON: ${error.message}`);
      continue;
    }
    if (data?.schemaVersion !== BANK_SCHEMA_VERSION) {
      report.errors.push(`schemaVersion must be ${BANK_SCHEMA_VERSION}`);
      continue;
    }
    if (!Array.isArray(data.questions) || !data.questions.length) {
      report.errors.push('"questions" must be a non-empty list');
      continue;
    }

    // Held back until the whole batch has passed.
    const newIds = new Map();
    const newContent = new Map();
    data.questions.forEach((q, i) => {
      const label = `Question ${i + 1}${isText(q?.id) ? ` (${q.id})` : ''}`;
      const problems = checkQuestion(q, subjects, diagrams);
      if (problems.length) {
        report.errors.push(`${label}: ${problems.join('; ')}`);
        return;
      }
      const record = {
        id: q.id, batch: batch.name, full: canonical(q), answer: answerKey(q), question: q,
      };
      const sameId = newIds.get(q.id) ?? byId.get(q.id);
      if (sameId) {
        if (sameId.full === record.full) {
          report.duplicates.push(`${label}: already in ${sameId.batch}`);
          report.matches.push(sameId.id);
        }
        else report.errors.push(`${label}: this id belongs to a different record in ${sameId.batch}`);
        return;
      }
      const key = fingerprint(q);
      const same = newContent.get(key) ?? byContent.get(key);
      if (same) {
        const where = `same question as ${same.id} in ${same.batch}`;
        if (same.answer === record.answer) {
          report.duplicates.push(`${label}: ${where}`);
          report.matches.push(same.id);
        }
        else report.errors.push(`${label}: ${where}, but the answer differs`);
        return;
      }
      newIds.set(q.id, record);
      newContent.set(key, record);
    });

    if (report.errors.length) continue;
    for (const [id, record] of newIds) byId.set(id, record);
    for (const [key, record] of newContent) byContent.set(key, record);
    for (const { question } of newIds.values()) {
      const { subject } = subjects.get(question.subjectId);
      // General Aptitude is shared by both exams, however a batch tags it.
      questions.push(subject.group === SHARED_GROUP
        ? { ...question, exams: [...subject.exams] } : question);
    }
    report.added = newIds.size;
  }
  return { questions, reports };
}

export function countBank(questions) {
  const counts = {
    total: questions.length,
    byExam: { CS: 0, DA: 0 },
    byDifficulty: { easy: 0, medium: 0, hard: 0, unrated: 0 },
    bySubject: {},
    byTopic: {},
  };
  for (const q of questions) {
    for (const exam of q.exams) counts.byExam[exam] += 1;
    counts.byDifficulty[q.difficulty ?? 'unrated'] += 1;
    counts.bySubject[q.subjectId] = (counts.bySubject[q.subjectId] ?? 0) + 1;
    counts.byTopic[q.topicId] = (counts.byTopic[q.topicId] ?? 0) + 1;
  }
  return counts;
}
