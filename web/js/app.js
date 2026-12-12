import {
  counts, createAttempt, defaultDurationMinutes, formatMarks, goTo, isOpen, isValidAttempt,
  parseNumber, setResponse, statusOf, submit, toggleMark, totalMarks, validateQuestion,
} from './engine.js';
import { clearAttempt, isAttemptKey, loadAttempt, loadFilters, saveAttempt, saveFilters } from './storage.js';
import { $, el, figure, richText } from './dom.js';
import { setupCalculator } from './calculator-ui.js';
import { renderResults } from './results.js';
import { refreshBank } from './bank-ui.js';
import { diagramUrl, readHistory, readReviews, saveHistory, saveReview } from './bank-source.js';
import { ALL, MOCK_MINUTES, describeFilters, eligibleQuestions, pickMock, pickQuestions } from './selection.js';
import { isValidRecord, mistakes, questionHistory, seenCounts, summarizeAttempt } from './stats.js';
import { answerStatus, latestReviews, makeReview } from './quality.js';
import { currentFilters, setContext, showFilters } from './setup-ui.js';
import { openOnline } from './online-ui.js';
import { showDashboard } from './dashboard-ui.js';

const LEGEND = [
  ['not-visited', 'Not Visited'],
  ['not-answered', 'Not Answered'],
  ['answered', 'Answered'],
  ['marked', 'Marked for Review'],
  ['answered-marked', 'Answered & Marked for Review (counted)'],
];
const VIEWS = ['setup', 'quiz', 'results', 'dashboard'];

let demoQuestions = [];
let bank = null; // { catalog, batches, diagrams, questions, reports }
let history = { records: [], errors: [] };
let reviews = new Map(); // question id -> your latest answer review
let record = new Map(); // question id -> your results in saved tests
let due = { due: new Set(), waiting: new Set() }; // mistakes to revisit
let prepared = null; // { questions, meta, note }
let savedFilters = loadFilters(); // last filters, applied on the first bank load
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
  for (const id of VIEWS) $(id).hidden = id !== view;
  $('quiz-tools').hidden = view !== 'quiz';
}

function openPalette(open) {
  $('palette').classList.toggle('open', open);
  $('palette-toggle').setAttribute('aria-expanded', String(open));
}

function showCard(card) {
  for (const id of ['filters-card', 'online-card', 'ready-card']) $(id).hidden = id !== card;
}

// ---------- data ----------

const status = (q) => answerStatus(q, reviews);

// What the filters need besides the bank: answer status and your history.
function context() {
  return { status, seen: seenCounts(history.records), due: due.due };
}

function updateHero() {
  const records = history.records;
  const marks = records.reduce((n, r) => n + r.maxMarks, 0);
  const thirds = records.reduce((n, r) => n + r.scoreThirds, 0);
  $('hero-bank').textContent = bank ? String(bank.questions.length) : '–';
  $('hero-tests').textContent = String(records.length);
  $('hero-score').textContent = marks ? `${Math.round((thirds / 3 / marks) * 100)}%` : '–';
  $('hero-due').textContent = String(due.due.size);
}

async function loadHistory() {
  try {
    const data = await readHistory();
    history = { records: data.records.filter(isValidRecord), errors: data.errors };
  } catch {
    history = { records: [], errors: [] };
  }
  record = questionHistory(history.records);
  due = mistakes(record, Date.now());
  const n = history.records.length;
  const last = [...history.records].sort((a, b) => b.submittedAt - a.submittedAt)[0];
  $('perf-summary').textContent = n
    ? `${n} test(s) saved. Last: ${formatMarks(last.scoreThirds)} / ${last.maxMarks} on ${new Date(last.submittedAt).toLocaleDateString()}.`
    : 'No saved tests yet. Tests are saved when you submit them.';
  setContext(context());
  updateHero();
}

async function loadReviews() {
  try {
    reviews = latestReviews((await readReviews()).records);
  } catch {
    reviews = new Map();
  }
  setContext(context());
}

async function reloadBank(announce = false) {
  const loaded = await refreshBank({ announce });
  if (loaded) {
    bank = loaded;
    showFilters(bank.catalog, bank.questions, savedFilters, saveFilters);
    savedFilters = null;
  }
  updateHero();
  return loaded;
}

// Saves your verdict on a question's answer key (from the results review).
async function report(question, verdict, note) {
  const review = makeReview({ questionId: question.id, status: verdict, note, now: Date.now() });
  try {
    await saveReview(review);
    reviews.set(question.id, review);
    setContext(context());
    return 'Saved to database/reviews.';
  } catch (error) {
    return `Not saved (${error.message}).`;
  }
}

const reviewContext = () => ({ status, record: (q) => record.get(q.id), onReport: report });

// ---------- setup ----------

function showSetup() {
  clearInterval(tick);
  show('setup');
  showCard('filters-card');
  reloadBank();
  loadHistory();
  loadReviews();
}

function topicNames(questions) {
  const names = new Map(bank?.catalog.subjects.flatMap((s) => s.topics.map((t) => [t.id, t.name])) ?? []);
  const tally = new Map();
  for (const q of questions) tally.set(q.topicId, (tally.get(q.topicId) ?? 0) + 1);
  return [...tally].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${names.get(id) ?? id}: ${n}`);
}

const TITLES = { demo: 'Demo test', offline: 'Offline test ready', online: 'Test from AI ready', mock: 'Full mock ready' };

function drawDuration(minutes, suggested) {
  $('duration').value = minutes;
  const choices = [...new Set([suggested, 30, 60, 90, 180])].sort((a, b) => a - b);
  $('dur-quick').replaceChildren(...choices.map((n) => {
    const b = el('button', { type: 'button', textContent: n === suggested ? `${n} (GATE pace)` : String(n), 'aria-pressed': String(n === minutes) });
    b.addEventListener('click', () => drawDuration(n, suggested));
    return b;
  }));
}

function prepare(questions, meta, note = '', minutes = null) {
  prepared = { questions, meta, note };
  const marks = totalMarks(questions);
  $('ready-title').textContent = TITLES[meta.mode] ?? 'Your test is ready';
  $('ready-summary').textContent = [`${questions.length} questions · ${marks} marks`, meta.filterText, note].filter(Boolean).join(' · ');
  $('ready-topics').replaceChildren(...(meta.mode === 'demo'
    ? questions.map((q) => `${q.exams.join('/')} · ${q.type} · ${q.marks} mark${q.marks > 1 ? 's' : ''}`)
    : topicNames(questions)).map((text) => el('li', { textContent: text })));
  const suggested = minutes ?? defaultDurationMinutes(marks);
  drawDuration(suggested, suggested);
  $('repick-btn').hidden = !['offline', 'mock'].includes(meta.mode);
  showCard('ready-card');
  window.scrollTo(0, 0);
}

function prepareMock(filters) {
  const mock = pickMock(bank.questions, bank.catalog, filters, context());
  if (!mock.questions.length || (mock.short.length && !filters.allowShort)) return;
  const note = mock.short.length ? `Shorter mock: ${mock.questions.length} of 65 questions` : '';
  prepare(mock.questions, {
    mode: 'mock', filters, filterText: describeFilters(bank.catalog, filters), sections: mock.sections,
  }, note, mock.short.length ? defaultDurationMinutes(mock.marks) : MOCK_MINUTES);
}

function prepareOffline() {
  if (!bank) return;
  const filters = currentFilters();
  if (filters.mode === 'mock') {
    prepareMock(filters);
    return;
  }
  const ctx = context();
  const eligible = eligibleQuestions(bank.questions, bank.catalog, filters, ctx);
  if (eligible.length < filters.count) return;
  const questions = pickQuestions(eligible, filters.count, ctx.seen);
  prepare(questions, { mode: 'offline', filters, filterText: describeFilters(bank.catalog, filters) });
}

// From the dashboard: a practice test of the mistakes due now.
function practiseMistakes() {
  savedFilters = {
    ...currentFilters(), mode: 'practice', exam: 'All', subjects: ALL, topics: ALL, difficulty: '',
    pool: 'mistakes', count: Math.min(Math.max(due.due.size, 1), 30),
  };
  showSetup();
  window.scrollTo(0, 0);
}

// From the dashboard: a practice test of one topic (up to 10 questions).
function practiseTopic(topicId) {
  const subject = bank?.catalog.subjects.find((s) => s.topics.some((t) => t.id === topicId));
  if (!subject) return;
  const filters = {
    ...currentFilters(), mode: 'practice', exam: 'All', subjects: [subject.id], topics: [topicId],
    difficulty: '', pool: 'all',
  };
  const available = eligibleQuestions(bank.questions, bank.catalog, { ...filters, count: 1 }, context()).length;
  savedFilters = { ...filters, count: Math.max(1, Math.min(10, available)) };
  showSetup();
  window.scrollTo(0, 0);
}

function startOnline() {
  if (!bank) return;
  showCard('online-card');
  openOnline(currentFilters(), {
    getBank: () => bank,
    refresh: () => reloadBank(),
    onReady: (questions, filters, note) => prepare(questions,
      { mode: 'online', filters, filterText: describeFilters(bank.catalog, filters) }, note),
    onClose: () => showCard('filters-card'),
  });
  window.scrollTo(0, 0);
}

function start() {
  const minutes = Number($('duration').value);
  if (!(minutes >= 1 && minutes <= 600)) {
    warn('Enter a duration from 1 to 600 minutes.');
    return;
  }
  warn('');
  attempt = createAttempt({ questions: prepared.questions, durationMinutes: minutes, now: Date.now(), meta: prepared.meta });
  prepared = null;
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

// The section (General Aptitude, subjects) a question belongs to in a mock.
function sectionOf(index) {
  return (attempt.meta?.sections ?? []).find((s) => index >= s.start && index < s.end) ?? null;
}

function renderPalette() {
  const starts = new Map((attempt.meta?.sections ?? []).map((s) => [s.start, s.name]));
  $('palette-grid').replaceChildren(...attempt.questions.flatMap((q, i) => {
    const state = statusOf(attempt, q);
    const label = LEGEND.find(([key]) => key === state)[1];
    const button = el('button', {
      type: 'button',
      className: `dot ${state}`,
      textContent: String(i + 1),
      'aria-label': `Question ${i + 1}, ${label}`,
      'aria-current': String(i === attempt.current),
    });
    button.addEventListener('click', () => move(i));
    return starts.has(i) ? [el('p', { className: 'palette-section', textContent: starts.get(i) }), button] : [button];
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
    return el('label', { className: `option${multiple ? ' multi' : ''}` }, input,
      el('span', { className: 'opt-key', textContent: option.id, 'aria-hidden': 'true' }),
      el('span', { className: 'opt-text', textContent: option.text }));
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
  const number = attempt.current + 1;
  const hints = { MCQ: 'Choose one option.', MSQ: 'Choose all correct options.', NAT: 'Type a number.' };
  $('question').replaceChildren(
    el('div', { className: 'q-head' },
      el('h2', { textContent: `Question ${number} of ${attempt.questions.length}` }),
      sectionOf(attempt.current) ? el('span', { className: 'badge section', textContent: sectionOf(attempt.current).name }) : null),
    el('span', { className: 'badge', textContent: question.type }),
    el('span', { className: 'badge', textContent: `${question.marks} mark${question.marks > 1 ? 's' : ''}` }),
    question.source?.type === 'demo' ? el('span', { className: 'badge demo', textContent: 'Demo' }) : null,
    richText(question.prompt),
    question.diagram ? figure(diagramUrl(question.diagram), `Figure for question ${number}`, question.diagram) : null,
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

// ---------- submit, results and history ----------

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

const saves = (a) => ['offline', 'online', 'mock'].includes(a.meta?.mode);

// Saves a submitted test to database/history once. Retried on the next visit if it fails.
async function saveToHistory(current) {
  try {
    await saveHistory(summarizeAttempt(current));
    current.historySaved = true;
    if (attempt === current) persist();
    loadHistory(); // updates your record and the mistakes due
    return 'Saved to your history.';
  } catch (error) {
    return `Not saved to history yet (${error.message}). Reload this page to try again before starting a new test.`;
  }
}

function showResults() {
  clearInterval(tick);
  if ($('confirm').open) $('confirm').close();
  calculator.close();
  openPalette(false);
  const current = attempt;
  const pendingSave = saves(current) && !current.historySaved;
  const render = (note) => renderResults($('results'), current, {
    note,
    ctx: reviewContext(),
    onDone: () => {
      clearAttempt();
      attempt = null;
      showSetup();
      window.scrollTo(0, 0);
    },
  });
  render(pendingSave ? 'Saving to your history…' : saves(current) ? 'Saved to your history.' : '');
  if (pendingSave) saveToHistory(current).then((note) => { if (attempt === current) render(note); });
  show('results');
  window.scrollTo(0, 0);
}

async function openDashboard() {
  clearInterval(tick);
  await loadHistory();
  if (!bank) await reloadBank();
  showDashboard({
    catalog: bank?.catalog ?? { subjects: [] },
    records: history.records,
    errors: history.errors,
    due: due.due.size,
    waiting: due.waiting.size,
    onMistakes: practiseMistakes,
    onTopic: practiseTopic,
    onBack: () => { showSetup(); window.scrollTo(0, 0); },
    onReview: (saved) => {
      renderResults($('results'), saved.attempt, { onDone: openDashboard, doneLabel: 'Back to dashboard', ctx: reviewContext() });
      show('results');
      window.scrollTo(0, 0);
    },
  });
  show('dashboard');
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
$('offline-btn').addEventListener('click', prepareOffline);
$('online-btn').addEventListener('click', startOnline);
$('demo-btn').addEventListener('click', () => {
  if (demoQuestions.length) prepare(demoQuestions, { mode: 'demo', filterText: 'Demo questions' });
});
$('repick-btn').addEventListener('click', prepareOffline);
$('ready-back').addEventListener('click', () => showCard('filters-card'));
$('start-btn').addEventListener('click', start);
const nudge = (by) => {
  const minutes = Math.max(1, Math.min(600, (Number($('duration').value) || 0) + by));
  $('duration').value = minutes;
  for (const b of $('dur-quick').children) b.setAttribute('aria-pressed', 'false');
};
$('dur-down').addEventListener('click', () => nudge(-5));
$('dur-up').addEventListener('click', () => nudge(5));
$('bank-reload').addEventListener('click', () => reloadBank(true));
$('dashboard-btn').addEventListener('click', openDashboard);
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
