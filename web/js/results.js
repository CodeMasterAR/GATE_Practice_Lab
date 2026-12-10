import { formatMarks, scoreAttempt } from './engine.js';
import { el, richText } from './dom.js';

const OUTCOMES = { correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Unanswered' };

function formatSpent(ms) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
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

export function renderResults(container, attempt, onNewTest) {
  const result = scoreAttempt(attempt);
  const accuracy = result.accuracy === null ? '—' : `${Math.round(result.accuracy * 100)}%`;
  const again = el('button', { type: 'button', className: 'btn primary wide', textContent: 'New test' });
  again.addEventListener('click', onNewTest);

  const summary = el('section', { className: 'card' },
    el('h1', { textContent: attempt.autoSubmitted ? 'Time is up. Test submitted.' : 'Test submitted' }),
    el('div', { className: 'score', id: 'score', textContent: `${formatMarks(result.scoreThirds)} / ${result.maxMarks}` }),
    el('div', { className: 'stats' },
      el('span', { textContent: `Correct: ${result.correct}` }),
      el('span', { textContent: `Incorrect: ${result.incorrect}` }),
      el('span', { textContent: `Unanswered: ${result.unanswered}` }),
      el('span', { textContent: `Accuracy: ${accuracy}` }),
      el('span', { textContent: `Time spent: ${formatSpent(result.timeSpentMs)}` })),
    again);

  const reviews = attempt.questions.map((question, index) => {
    const item = result.items[index];
    const response = attempt.responses[question.id];
    const sign = item.thirds > 0 ? '+' : '';
    return el('article', { className: `card review-item ${item.outcome}` },
      el('h2', { textContent: `Question ${index + 1}: ${OUTCOMES[item.outcome]} (${sign}${formatMarks(item.thirds)} of ${question.marks})` }),
      el('span', { className: 'badge', textContent: question.type }),
      question.source?.type === 'demo' ? el('span', { className: 'badge demo', textContent: 'Demo' }) : null,
      richText(question.prompt),
      question.options ? optionList(question, response) : null,
      el('p', {}, el('strong', { textContent: 'Your answer: ' }), answerText(question, response)),
      el('p', {}, el('strong', { textContent: 'Correct answer: ' }), correctText(question)),
      el('p', {}, el('strong', { textContent: 'Explanation: ' }), question.explanation || 'Not supplied.'),
      question.shortcut ? el('p', {}, el('strong', { textContent: 'Shorter method: ' }), question.shortcut) : null);
  });

  container.replaceChildren(summary, ...reviews);
}
