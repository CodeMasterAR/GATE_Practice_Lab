import {
  counts, createAttempt, defaultDurationMinutes, goTo, isOpen, isValidAttempt,
  parseNumber, setResponse, statusOf, submit, toggleMark, totalMarks, validateQuestion,
} from './engine.js';
import { clearAttempt, isAttemptKey, loadAttempt, saveAttempt } from './storage.js';
import { $, el, richText } from './dom.js';
import { setupCalculator } from './calculator-ui.js';
import { renderResults } from './results.js';
import { refreshBank } from './bank-ui.js';

const LEGEND = [
  ['not-visited', 'Not Visited'],
  ['not-answered', 'Not Answered'],
  ['answered', 'Answered'],
  ['marked', 'Marked for Review'],
  ['answered-marked', 'Answered & Marked for Review (counted)'],
];

let demoQuestions = [];
let attempt = null;
let tick = null;
const calculator = setupCalculator();

function warn(message) {
  $('warning').textContent = message;
  $('warning').hidden = !message;
}

function persist() {
  if (!saveAttempt(attempt)) {
    warn('This browser is not saving data. A reload will lose the test.');
  }
}

function show(view) {
  for (const id of ['setup', 'quiz', 'results']) $(id).hidden = id !== view;
  $('quiz-tools').hidden = view !== 'quiz';
}

function openPalette(open) {
  $('palette').classList.toggle('open', open);
  $('palette-toggle').setAttribute('aria-expanded', String(open));
}

// ---------- setup ----------

function showSetup() {
  clearInterval(tick);
  const marks = totalMarks(demoQuestions);
  $('setup-summary').textContent = `${demoQuestions.length} questions · ${marks} marks`;
  $('setup-list').replaceChildren(...demoQuestions.map((q) => el('li', {
    textContent: `${q.exams.join('/')} · ${q.type} · ${q.marks} mark${q.marks > 1 ? 's' : ''}`,
  })));
  $('duration').value = defaultDurationMinutes(marks);
  $('start-btn').disabled = !demoQuestions.length;
  show('setup');
  refreshBank();
}

function start() {
  const minutes = Number($('duration').value);
  if (!(minutes >= 1 && minutes <= 600)) {
    warn('Enter a duration from 1 to 600 minutes.');
    return;
  }
  warn('');
  attempt = createAttempt({ questions: demoQuestions, durationMinutes: minutes, now: Date.now() });
  persist();
  showQuiz();
}

// ---------- quiz ----------

function currentQuestion() {
  return attempt.questions[attempt.current];
}

// Applies a change, saves it, and submits instead if time has run out.
function change(action) {
  if (!isOpen(attempt, Date.now())) {
    finish();
    return false;
  }
  action(Date.now());
  persist();
  return true;
}

function renderPalette() {
  $('palette-grid').replaceChildren(...attempt.questions.map((q, i) => {
    const status = statusOf(attempt, q);
    const label = LEGEND.find(([key]) => key === status)[1];
    const button = el('button', {
      type: 'button',
      className: `dot ${status}`,
      textContent: String(i + 1),
      'aria-label': `Question ${i + 1}, ${label}`,
      'aria-current': String(i === attempt.current),
    });
    button.addEventListener('click', () => move(i));
    return button;
  }));
  $('mark-btn').setAttribute('aria-pressed', String(Boolean(attempt.marked[currentQuestion().id])));
  $('mark-btn').textContent = attempt.marked[currentQuestion().id] ? 'Unmark Review' : 'Mark for Review';
}

function choiceInputs(question) {
  const multiple = question.type === 'MSQ';
  const saved = new Set([].concat(attempt.responses[question.id] ?? []));
  const group = el('div', { className: 'options' }, ...question.options.map((option) => {
    const input = el('input', {
      type: multiple ? 'checkbox' : 'radio',
      name: 'answer',
      value: option.id,
      checked: saved.has(option.id),
    });
    input.addEventListener('change', () => {
      const chosen = [...group.querySelectorAll('input:checked')].map((i) => i.value);
      if (change((now) => setResponse(attempt, question.id, multiple ? chosen : chosen[0] ?? null, now))) {
        renderPalette();
      }
    });
    return el('label', { className: 'option' }, input, el('span', { textContent: `${option.id}. ${option.text}` }));
  }));
  return group;
}

function numberInput(question) {
  const input = el('input', {
    id: 'nat-input',
    type: 'text',
    inputMode: 'decimal',
    autocomplete: 'off',
    value: attempt.responses[question.id] ?? '',
    'aria-label': 'Numerical answer',
  });
  const hint = el('div', { className: 'muted' });
  const update = () => {
    if (!change((now) => setResponse(attempt, question.id, input.value.trim(), now))) return;
    const invalid = input.value.trim() && parseNumber(input.value) === null;
    hint.textContent = invalid ? 'Not a number yet. It will count as unanswered.' : '';
    renderPalette();
  };
  input.addEventListener('input', update);
  // Many phone number keyboards have no minus key.
  const sign = el('button', { type: 'button', className: 'btn', textContent: '±', 'aria-label': 'Change sign' });
  sign.addEventListener('click', () => {
    input.value = input.value.startsWith('-') ? input.value.slice(1) : `-${input.value}`;
    update();
  });
  return el('div', { className: 'nat' }, el('div', { className: 'nat-row' }, input, sign), hint);
}

function renderQuestion() {
  const question = currentQuestion();
  const hints = { MCQ: 'Choose one option.', MSQ: 'Choose all correct options.', NAT: 'Type a number.' };
  $('question').replaceChildren(
    el('h2', { textContent: `Question ${attempt.current + 1} of ${attempt.questions.length}` }),
    el('span', { className: 'badge', textContent: question.type }),
    el('span', { className: 'badge', textContent: `${question.marks} mark${question.marks > 1 ? 's' : ''}` }),
    question.source?.type === 'demo' ? el('span', { className: 'badge demo', textContent: 'Demo' }) : null,
    richText(question.prompt),
    el('p', { className: 'muted', textContent: hints[question.type] }),
    question.type === 'NAT' ? numberInput(question) : choiceInputs(question),
  );
  $('prev-btn').disabled = attempt.current === 0;
  renderPalette();
}

function move(index) {
  if (!change((now) => goTo(attempt, index, now))) return;
  openPalette(false);
  renderQuestion();
  window.scrollTo(0, 0);
}

function updateTimer() {
  const left = Math.max(0, attempt.deadline - Date.now());
  if (left === 0) {
    finish();
    return;
  }
  const total = Math.ceil(left / 1000);
  const h = Math.floor(total / 3600);
  const m = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  $('timer').textContent = h ? `${h}:${m}:${s}` : `${m}:${s}`;
  $('timer').classList.toggle('low', total <= 60);
}

function showQuiz() {
  show('quiz');
  openPalette(false);
  renderQuestion();
  clearInterval(tick);
  tick = setInterval(updateTimer, 250);
  updateTimer();
}

// ---------- submit and results ----------

function askSubmit() {
  if (!isOpen(attempt, Date.now())) {
    finish();
    return;
  }
  const c = counts(attempt);
  $('confirm-text').textContent = `Answered: ${c.answered}. Unanswered: ${c.unanswered}. Marked for review: ${c.marked}.`;
  $('confirm').showModal();
}

function finish() {
  if (submit(attempt, Date.now())) persist();
  showResults();
}

function showResults() {
  clearInterval(tick);
  if ($('confirm').open) $('confirm').close();
  calculator.close();
  openPalette(false);
  renderResults($('results'), attempt, () => {
    clearAttempt();
    attempt = null;
    showSetup();
    window.scrollTo(0, 0);
  });
  show('results');
  window.scrollTo(0, 0);
}

// ---------- start up ----------

// Shows whatever is saved: a running test, its results, or the setup screen.
function resume() {
  const saved = loadAttempt();
  if (!isValidAttempt(saved)) {
    attempt = null;
    showSetup();
    return;
  }
  attempt = saved;
  if (isOpen(attempt, Date.now())) showQuiz();
  else finish(); // already submitted, or expired while the page was closed
}

async function loadDemo() {
  const response = await fetch('data/demo-questions.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { questions } = await response.json();
  return questions.filter((q) => validateQuestion(q).length === 0);
}

$('legend').append(...LEGEND.map(([key, label]) => el('li', {},
  el('span', { className: `dot ${key}`, 'aria-hidden': 'true' }), label)));
$('start-btn').addEventListener('click', start);
$('bank-reload').addEventListener('click', refreshBank);
$('prev-btn').addEventListener('click', () => move(attempt.current - 1));
$('next-btn').addEventListener('click', () => {
  // Answers are saved as they are chosen. On the last question, show the palette.
  if (attempt.current < attempt.questions.length - 1) move(attempt.current + 1);
  else if (change(() => {})) openPalette(true);
});
$('clear-btn').addEventListener('click', () => {
  if (change((now) => setResponse(attempt, currentQuestion().id, null, now))) renderQuestion();
});
$('mark-btn').addEventListener('click', () => {
  if (change((now) => toggleMark(attempt, currentQuestion().id, now))) renderPalette();
});
$('palette-toggle').addEventListener('click', () => openPalette(!$('palette').classList.contains('open')));
$('palette-close').addEventListener('click', () => openPalette(false));
$('submit-btn').addEventListener('click', askSubmit);
$('confirm-cancel').addEventListener('click', () => $('confirm').close());
$('confirm-ok').addEventListener('click', finish);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && attempt && !$('quiz').hidden) updateTimer();
});
// Another tab changed the attempt: show the newest saved state.
window.addEventListener('storage', (event) => {
  if (isAttemptKey(event.key)) resume();
});

try {
  demoQuestions = await loadDemo();
} catch (error) {
  warn(`Could not load the demo questions (${error.message}). Is the server running?`);
}
resume();
