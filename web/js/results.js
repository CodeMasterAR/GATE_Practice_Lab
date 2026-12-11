import { formatMarks, scoreAttempt } from './engine.js';
import { el, figure, richText } from './dom.js';
import { diagramUrl } from './bank-source.js';
import { STATUS_LABEL } from './quality.js';
import { yourDifficulty } from './stats.js';

const OUTCOMES = { correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Unanswered' };

function formatSpent(ms) {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

// The footer of a reviewed question: answer status, your record, time, and a
// small form to report a wrong answer or confirm a checked one.
function reviewFoot(question, item, ctx) {
  const foot = el('div', { className: 'review-foot' });
  const draw = () => {
    const status = ctx.status?.(question);
    const record = ctx.record?.(question);
    const parts = [];
    if (item.timeMs) parts.push(`Time on it: ${formatSpent(item.timeMs)}`);
    if (record?.seen) parts.push(`Your record in saved tests: ${record.correct} of ${record.seen} correct (${yourDifficulty(record)})`);
    const children = [
      status ? el('span', { className: `badge status-${status}`, textContent: STATUS_LABEL[status] }) : null,
      parts.length ? el('span', { className: 'muted', textContent: parts.join(' · ') }) : null,
    ];
    if (ctx.onReport && question.source?.type !== 'demo') {
      const report = el('button', { type: 'button', className: 'btn small', textContent: 'Report a problem' });
      const confirm = el('button', { type: 'button', className: 'btn small', textContent: 'Answer is right' });
      report.addEventListener('click', () => form());
      confirm.addEventListener('click', () => send('checked', 'Confirmed in review.'));
      children.push(report, status !== 'checked' ? confirm : null);
    }
    foot.replaceChildren(...children);
  };
  const send = async (status, note) => {
    foot.replaceChildren(el('span', { className: 'muted', textContent: 'Saving…' }));
    const message = await ctx.onReport(question, status, note);
    draw();
    if (message) foot.append(el('span', { className: 'muted', textContent: message }));
  };
  const form = () => {
    const status = el('select', {},
      el('option', { value: 'disputed', textContent: 'The answer key is wrong or doubtful' }),
      el('option', { value: 'unchecked', textContent: 'Not sure: check it later' }),
      el('option', { value: 'checked', textContent: 'The answer key is right' }));
    const note = el('textarea', { placeholder: 'What is wrong? For example: answer should be C because…', maxLength: 1000 });
    const save = el('button', { type: 'button', className: 'btn small primary', textContent: 'Save report' });
    const cancel = el('button', { type: 'button', className: 'btn small', textContent: 'Cancel' });
    save.addEventListener('click', () => send(status.value, note.value));
    cancel.addEventListener('click', draw);
    foot.replaceChildren(el('div', { className: 'report' }, status, note, el('div', { className: 'button-row' }, save, cancel)));
    status.focus();
  };
  draw();
  return foot;
}

function answerText(question, value) {
  if (value === undefined || value === null || value === '') return 'No answer';
  return Array.isArray(value) ? [...value].sort().join(', ') : String(value);
}

function correctText(question) {
  if (question.type !== 'NAT') return answerText(question, question.answer);
  const { min, max } = question.answer;
  return min === max ? String(min) : `${min} to ${max} (both included)`;
}

function optionList(question, response) {
  const chosen = new Set([].concat(response ?? []));
  const right = new Set([].concat(question.answer));
  return el('ul', { className: 'review-options' }, ...question.options.map((option) => {
    const notes = [];
    if (right.has(option.id)) notes.push('Correct answer');
    if (chosen.has(option.id)) notes.push('Your choice');
    const state = right.has(option.id) ? 'right' : chosen.has(option.id) ? 'wrong' : '';
    return el('li', { className: state },
      `${option.id}. ${option.text}`,
      notes.length ? el('span', { className: 'tag', textContent: notes.join(' · ') }) : null);
  }));
}

// Where the question came from, plus any doubt noted with it.
function sourceLine(question) {
  const s = question.source ?? {};
  if (s.type === 'demo') return null;
  const parts = [s.book, s.chapter, s.question ? `Q${s.question}` : null, s.reference, s.url].filter(Boolean);
  const kind = { practice_book: 'Practice book', ai_generated: 'AI generated', previous_year: 'Previous year', manual: 'Manual' }[s.type] ?? s.type;
  return el('p', { className: 'muted source-line' },
    `Source: ${[kind, ...parts].join(' · ')}`,
    s.note ? el('span', { className: 'tag', textContent: `Note: ${s.note}` }) : null);
}

// options: { onDone, doneLabel, note, ctx }. note: a line such as the history
// save status. ctx: { status(q), record(q), onReport(q, status, note) -> message }.
export function renderResults(container, attempt, { onDone, doneLabel = 'New test', note = '', ctx = {} } = {}) {
  const result = scoreAttempt(attempt);
  const accuracy = result.accuracy === null ? '—' : `${Math.round(result.accuracy * 100)}%`;
  const again = el('button', { type: 'button', className: 'btn primary wide', textContent: doneLabel });
  again.addEventListener('click', onDone);
  const lost = result.items.reduce((n, i) => n + Math.max(0, -i.thirds), 0);
  const sections = attempt.meta?.sections ?? [];
  const when = new Date(attempt.submittedAt ?? attempt.startedAt).toLocaleString();

  const summary = el('section', { className: 'card' },
    el('h1', { textContent: attempt.autoSubmitted ? 'Time is up. Test submitted.' : 'Test submitted' }),
    el('div', { className: 'score', id: 'score', textContent: `${formatMarks(result.scoreThirds)} / ${result.maxMarks}` }),
    el('div', { className: 'stats' },
      el('span', { textContent: `Correct: ${result.correct}` }),
      el('span', { textContent: `Incorrect: ${result.incorrect}` }),
      el('span', { textContent: `Unanswered: ${result.unanswered}` }),
      el('span', { textContent: `Accuracy: ${accuracy}` }),
      el('span', { textContent: `Time spent: ${formatSpent(result.timeSpentMs)}` }),
      lost ? el('span', { textContent: `Lost to negative marking: ${formatMarks(lost)}` }) : null),
    el('p', { className: 'muted', textContent: [when, attempt.meta?.filterText].filter(Boolean).join(' · ') }),
    note ? el('p', { id: 'history-note', className: 'muted', textContent: note }) : null,
    again);

  const reviews = attempt.questions.map((question, index) => {
    const item = result.items[index];
    const response = attempt.responses[question.id];
    const sign = item.thirds > 0 ? '+' : '';
    return el('article', { className: `card review-item ${item.outcome}` },
      el('h2', { textContent: `Question ${index + 1}: ${OUTCOMES[item.outcome]} (${sign}${formatMarks(item.thirds)} of ${question.marks})` }),
      el('span', { className: 'badge', textContent: question.type }),
      sections.length ? el('span', { className: 'badge section', textContent: sections.find((s) => index >= s.start && index < s.end)?.name ?? '' }) : null,
      question.source?.type === 'demo' ? el('span', { className: 'badge demo', textContent: 'Demo' }) : null,
      richText(question.prompt),
      question.diagram ? figure(diagramUrl(question.diagram), `Figure for question ${index + 1}`, question.diagram) : null,
      question.options ? optionList(question, response) : null,
      el('p', {}, el('strong', { textContent: 'Your answer: ' }), answerText(question, response)),
      el('p', {}, el('strong', { textContent: 'Correct answer: ' }), correctText(question)),
      el('p', {}, el('strong', { textContent: 'Explanation: ' }), question.explanation || 'Not supplied.'),
      question.shortcut ? el('p', {}, el('strong', { textContent: 'Shorter method: ' }), question.shortcut) : null,
      sourceLine(question),
      reviewFoot(question, item, ctx));
  });

  container.replaceChildren(summary, ...reviews);
}
