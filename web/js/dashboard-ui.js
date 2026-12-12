// The progress dashboard, kept simple: how am I doing, what should I do
// next, how is each topic going, and my past tests. Figures come from stats.js.
import { MIN_ANSWERED, REVISIT_DAYS, dashboard, filterRecords } from './stats.js';
import { formatMarks } from './engine.js';
import { $, el } from './dom.js';

const pct = (x) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);
const MODES = { offline: 'Practice', online: 'AI questions', mock: 'Full mock' };
const VERDICT = {
  strong: ['Strong', 'good'],
  average: ['Getting there', 'mid'],
  weak: ['Needs practice', 'bad'],
  'too little data': ['Not enough yet', 'none'],
};
let view = { exam: 'All', mode: 'All' };

function seg(label, value, options, onChange) {
  return el('div', { className: 'seg seg-small', role: 'radiogroup', 'aria-label': label },
    ...options.map(([v, text]) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), textContent: text });
      b.addEventListener('click', () => onChange(v));
      return b;
    }));
}

function topicInfo(catalog, topicId) {
  for (const s of catalog.subjects) {
    const t = s.topics.find((x) => x.id === topicId);
    if (t) return { subject: s.name, topic: t.name };
  }
  return { subject: '', topic: topicId };
}

const tile = (value, label) => el('div', { className: 'tile' }, el('strong', { textContent: value }), el('span', { textContent: label }));

function button(text, onClick, primary = false) {
  const b = el('button', { type: 'button', className: `btn small${primary ? ' primary' : ''}`, textContent: text });
  b.addEventListener('click', onClick);
  return b;
}

// One plain sentence about the trend between the last two weeks with tests.
function trendText(weekly) {
  const done = weekly.filter((w) => w.tests);
  if (done.length < 2) return '';
  const [before, last] = done.slice(-2).map((w) => w.scorePercent);
  const change = Math.round((last - before) * 100);
  if (change > 0) return `Up ${change} points from the week before. Keep going!`;
  if (change < 0) return `Down ${-change} points from the week before.`;
  return 'Same as the week before.';
}

// records: valid history records. errors: unreadable files. due, waiting: mistake counts.
// onMistakes(), onTopic(topicId), onReview(record), onBack().
export function showDashboard({ catalog, records, errors = [], due = 0, waiting = 0, onBack, onReview, onMistakes, onTopic }) {
  const shown = filterRecords(records, view);
  const d = dashboard(shown);
  const redraw = (change) => {
    view = { ...view, ...change };
    showDashboard({ catalog, records, errors, due, waiting, onBack, onReview, onMistakes, onTopic });
  };

  const head = el('section', { className: 'card' },
    el('div', { className: 'dash-head' },
      el('h1', { textContent: 'Your progress' }),
      button('Back', onBack)),
    el('div', { className: 'dash-filters' },
      seg('Exam', view.exam, [['All', 'All exams'], ['CS', 'CS'], ['DA', 'DA']], (v) => redraw({ exam: v })),
      seg('Test type', view.mode, [['All', 'All tests'], ['offline', 'Practice'], ['mock', 'Mock'], ['online', 'AI']], (v) => redraw({ mode: v }))),
    errors.length ? el('p', { className: 'bank-errors', textContent: `Could not read: ${errors.join(', ')}` }) : null);

  if (!shown.length) {
    $('dashboard').replaceChildren(head, el('section', { className: 'card empty' },
      el('h2', { textContent: records.length ? 'No tests of this kind yet' : 'No tests yet' }),
      el('p', { className: 'muted', textContent: records.length
        ? 'Choose "All exams" and "All tests" to see everything.'
        : 'Finish your first test and your progress will appear here.' })));
    return;
  }

  // 1. How am I doing?
  const o = d.overall;
  const last = d.history[0];
  const glance = el('section', { className: 'card' },
    el('h2', { textContent: 'How am I doing?' }),
    el('div', { className: 'hero' },
      tile(pct(o.scorePercent), 'average score'),
      tile(pct(o.accuracy), 'answers right'),
      tile(String(o.tests), o.tests === 1 ? 'test taken' : 'tests taken'),
      tile(String(o.answered), 'questions answered')),
    el('p', { className: 'plain', textContent: `Last test: ${formatMarks(last.scoreThirds)} out of ${last.maxMarks} on ${new Date(last.submittedAt).toLocaleDateString()}. ${trendText(d.weekly)}`.trim() }));

  // 2. What should I do next? (plain, one action each)
  const weakest = d.topics.filter((t) => t.verdict === 'weak' || t.verdict === 'average')
    .sort((a, b) => a.accuracy - b.accuracy).slice(0, 3);
  const tips = [];
  if (due) {
    tips.push(el('li', {}, el('span', { textContent: `Redo ${due} question${due === 1 ? '' : 's'} you got wrong earlier.` }), button('Practise', onMistakes, true)));
  } else if (waiting) {
    tips.push(el('li', {}, el('span', { textContent: `${waiting} question${waiting === 1 ? '' : 's'} you got wrong will come back in ${REVISIT_DAYS} days for another try.` })));
  }
  for (const t of weakest) {
    const info = topicInfo(catalog, t.topicId);
    tips.push(el('li', {}, el('span', { textContent: `Practise ${info.topic} (${info.subject}): ${t.correct} of ${t.answered} right so far.` }), button('Practise', () => onTopic(t.topicId))));
  }
  if (d.topics.length && d.topics.every((t) => t.verdict === 'too little data')) {
    tips.push(el('li', {}, el('span', { textContent: `Answer at least ${MIN_ANSWERED} questions in a topic to see whether it is strong or needs practice.` })));
  }
  if (o.lostThirds) {
    tips.push(el('li', {}, el('span', { textContent: `Wrong MCQ guesses cost you ${formatMarks(o.lostThirds)} marks. Skip an MCQ unless you can rule out two options.` })));
  }
  if (d.slow.length) {
    tips.push(el('li', {}, el('span', { textContent: `${d.slow.length} question${d.slow.length === 1 ? '' : 's'} took you much longer than the exam allows, and you still missed ${d.slow.length === 1 ? 'it' : 'them'}. Move on sooner, and come back if time is left.` })));
  }
  if (!tips.length) tips.push(el('li', {}, el('span', { textContent: 'Nothing urgent. Take a full mock or try new topics.' })));
  const next = el('section', { className: 'card' },
    el('h2', { textContent: 'What should I do next?' }),
    el('ul', { className: 'next-list' }, ...tips));

  // 3. Topics: one bar each, weakest first; topics with too little data last.
  const ordered = [...d.topics].sort((a, b) => {
    const known = (t) => (t.verdict === 'too little data' ? 1 : 0);
    return known(a) - known(b) || (a.accuracy ?? 0) - (b.accuracy ?? 0);
  });
  const topics = el('section', { className: 'card' },
    el('h2', { textContent: 'Topics' }),
    el('p', { className: 'muted small', textContent: `Share of answers right in each topic. A topic needs ${MIN_ANSWERED} answers before it gets a label.` }),
    el('ul', { className: 'topic-rows' }, ...ordered.map((t) => {
      const info = topicInfo(catalog, t.topicId);
      const [label, tone] = VERDICT[t.verdict];
      return el('li', {},
        el('div', { className: 'topic-line' },
          el('span', {}, el('strong', { textContent: info.topic }), el('span', { className: 'muted small', textContent: ` · ${info.subject}` })),
          el('span', { className: `verdict ${tone}`, textContent: label })),
        el('div', { className: 'bar' }, el('span', { className: tone, style: `width: ${Math.round((t.accuracy ?? 0) * 100)}%` })),
        el('span', { className: 'muted small', textContent: t.answered ? `${t.correct} of ${t.answered} right${t.unanswered ? ` · ${t.unanswered} skipped` : ''}` : `${t.unanswered} skipped, none answered` }));
    })));

  // 4. Weekly progress.
  const weekly = el('section', { className: 'card' },
    el('h2', { textContent: 'Score by week' }),
    el('ul', { className: 'week-list' }, ...d.weekly.map((w) => el('li', {},
      el('span', { className: 'week-label', textContent: new Date(w.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }),
      el('span', { className: 'week-bar' }, el('span', { style: `width: ${Math.max(0, Math.round((w.scorePercent ?? 0) * 100))}%` })),
      el('span', { className: 'week-value', textContent: w.tests ? pct(w.scorePercent) : 'no test' })))));

  // 5. Past tests.
  const history = el('section', { className: 'card' },
    el('h2', { textContent: 'Past tests' }),
    el('ul', { className: 'history-list' }, ...d.history.map((r) => el('li', {},
      el('div', {},
        el('strong', { textContent: `${formatMarks(r.scoreThirds)} / ${r.maxMarks}` }),
        el('span', { className: 'muted', textContent: ` · ${MODES[r.mode] ?? r.mode} · ${r.questionCount} questions` }),
        el('span', { className: 'tag', textContent: new Date(r.submittedAt).toLocaleString() })),
      r.attempt ? button('See answers', () => onReview(r)) : null))));

  $('dashboard').replaceChildren(head, glance, next, topics, weekly, history);
}
