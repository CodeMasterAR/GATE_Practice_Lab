// The performance dashboard: overall results, weekly progress, topics with
// confidence ranges, slow mistakes, mistakes due, and the test history.
// Figures come from stats.js.
import {
  HALF_LIFE_DAYS, MIN_ANSWERED, REVISIT_DAYS, STRONG, WEAK, dashboard, filterRecords,
} from './stats.js';
import { formatMarks } from './engine.js';
import { $, el } from './dom.js';

const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
const MODES = { offline: 'Offline', online: 'Online', mock: 'Full mock' };
let view = { exam: 'All', mode: 'All' };

function seg(label, value, options, onChange) {
  const row = el('div', { className: 'seg', role: 'radiogroup', 'aria-label': label },
    ...options.map(([v, text]) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), textContent: text });
      b.addEventListener('click', () => onChange(v));
      return b;
    }));
  return el('div', {}, el('p', { className: 'label', textContent: label }), row);
}

function duration(ms) {
  const minutes = Math.round(ms / 60000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}

const seconds = (ms) => (ms === null ? '—' : ms >= 60000 ? `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s` : `${Math.round(ms / 1000)} s`);

function topicName(catalog, topicId) {
  for (const s of catalog.subjects) {
    const t = s.topics.find((x) => x.id === topicId);
    if (t) return `${s.name}: ${t.name}`;
  }
  return topicId;
}

// A small bar: the likely range of your real accuracy, with the estimate marked.
function range(t) {
  if (t.low === null) return null;
  return el('span', { className: 'range', 'aria-hidden': 'true' },
    el('span', { style: `left: ${t.low * 100}%; right: ${100 - t.high * 100}%` }),
    el('i', { style: `left: calc(${(t.accuracy ?? 0) * 100}% - 1px)` }));
}

function topicList(catalog, title, items, empty) {
  return el('div', { className: 'topic-block' },
    el('h3', { textContent: `${title} (${items.length})` }),
    items.length
      ? el('ul', {}, ...items.map((t) => el('li', {},
        el('strong', { textContent: topicName(catalog, t.topicId) }),
        el('br'),
        t.answered
          ? el('span', { className: 'muted' }, `${pct(t.accuracy)}`, range(t),
            `likely ${pct(t.low)}–${pct(t.high)} · ${t.answered} answered${t.unanswered ? ` · ${t.unanswered} skipped` : ''} · ${seconds(t.avgTimeMs)} per question`)
          : el('span', { className: 'muted', textContent: `nothing answered yet · ${t.unanswered} skipped` }))))
      : el('p', { className: 'muted', textContent: empty }));
}

// records: valid history records. errors: names of unreadable files.
// due, waiting: counts of mistakes due now and later.
export function showDashboard({ catalog, records, errors = [], due = 0, waiting = 0, onBack, onReview, onMistakes }) {
  const shown = filterRecords(records, view);
  const d = dashboard(shown);
  const back = el('button', { type: 'button', className: 'btn', textContent: 'Back to home' });
  back.addEventListener('click', onBack);
  const redraw = (change) => {
    view = { ...view, ...change };
    showDashboard({ catalog, records, errors, due, waiting, onBack, onReview, onMistakes });
  };

  const head = el('section', { className: 'card' },
    el('h1', { textContent: 'Performance' }),
    seg('Exam', view.exam, [['All', 'All'], ['CS', 'CS'], ['DA', 'DA']], (v) => redraw({ exam: v })),
    seg('Mode', view.mode, [['All', 'All'], ['offline', 'Offline'], ['online', 'Online'], ['mock', 'Mock']], (v) => redraw({ mode: v })),
    errors.length ? el('p', { className: 'bank-errors', textContent: `Could not read: ${errors.join(', ')}` }) : null,
    el('div', { className: 'action-bar' }, back));

  const practise = el('button', { type: 'button', className: 'btn primary', textContent: `Practise ${due} mistake${due === 1 ? '' : 's'} now`, disabled: !due });
  practise.addEventListener('click', onMistakes);
  const mistakeCard = el('section', { className: 'card link-card' },
    el('div', {},
      el('h2', { textContent: 'Mistakes to revisit' }),
      el('p', { className: 'muted', textContent: `${due} due now, ${waiting} coming back later. A wrong or skipped question returns after ${REVISIT_DAYS} days and leaves the list once you answer it correctly.` })),
    practise);

  if (!shown.length) {
    $('dashboard').replaceChildren(head, mistakeCard, el('section', { className: 'card' },
      el('p', { textContent: records.length ? 'No tests match these filters.' : 'No submitted tests yet. Finish a test and it appears here.' })));
    return;
  }

  const o = d.overall;
  const overall = el('section', { className: 'card' },
    el('h2', { textContent: 'Overall' }),
    el('div', { className: 'score', textContent: pct(o.scorePercent) }),
    el('div', { className: 'stats' },
      el('span', { textContent: `Tests: ${o.tests}` }),
      el('span', { textContent: `Marks: ${formatMarks(o.scoreThirds)} / ${o.maxMarks}` }),
      el('span', { textContent: `Accuracy: ${pct(o.accuracy)}` }),
      el('span', { textContent: `Answered: ${o.answered}` }),
      el('span', { textContent: `Time: ${duration(o.timeSpentMs)}` })),
    el('p', { className: o.lostThirds ? 'bank-errors' : 'muted',
      textContent: o.lostThirds
        ? `Negative marking cost you ${formatMarks(o.lostThirds)} marks over ${o.wrongMcq} wrong MCQ answer(s). Skip an MCQ unless you can rule out at least two options.`
        : 'No marks lost to negative marking.' }));

  const weekly = el('section', { className: 'card' },
    el('h2', { textContent: 'Weekly progress (score %)' }),
    el('ul', { className: 'week-list' }, ...d.weekly.map((w) => el('li', {},
      el('span', { className: 'week-label', textContent: new Date(w.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }),
      el('span', { className: 'week-bar' }, el('span', { style: `width: ${Math.max(0, Math.round((w.scorePercent ?? 0) * 100))}%` })),
      el('span', { className: 'week-value', textContent: w.tests ? `${pct(w.scorePercent)} · ${w.tests} test${w.tests > 1 ? 's' : ''}` : '—' })))));

  const by = (verdict) => d.topics.filter((t) => t.verdict === verdict);
  const topics = el('section', { className: 'card' },
    el('h2', { textContent: 'Topics' }),
    el('p', { className: 'muted', textContent: `Strong: ${pct(STRONG)} or more correct. Weak: under ${pct(WEAK)}. A topic needs ${MIN_ANSWERED} answered questions before it is judged. Recent results count more (a result ${HALF_LIFE_DAYS} days old counts half). The bar shows the likely range of your true accuracy; it narrows as you answer more.` }),
    topicList(catalog, 'Weak', by('weak'), 'None.'),
    topicList(catalog, 'In between', by('average'), 'None.'),
    topicList(catalog, 'Strong', by('strong'), 'None yet.'),
    topicList(catalog, 'Too little data', by('too little data'), 'None.'));

  const slow = el('section', { className: 'card' },
    el('h2', { textContent: 'Slow and not correct' }),
    el('p', { className: 'muted', textContent: 'Questions where you spent over 1.5 times the GATE pace (1.8 minutes per mark) and still missed them.' }),
    d.slow.length
      ? el('ul', { className: 'problems' }, ...d.slow.map((s) => el('li', {},
        `${topicName(catalog, s.topicId)}: ${seconds(s.timeMs)} (pace ${seconds(s.expectedMs)}), ${s.outcome}. `,
        el('span', { className: 'tag', textContent: s.prompt.replace(/\s+/g, ' ').slice(0, 110) }))))
      : el('p', { className: 'muted', textContent: 'None. Good pacing.' }));

  const history = el('section', { className: 'card' },
    el('h2', { textContent: 'History' }),
    el('ul', { className: 'history-list' }, ...d.history.map((r) => {
      const open = el('button', { type: 'button', className: 'btn small', textContent: 'Review' });
      open.addEventListener('click', () => onReview(r));
      return el('li', {},
        el('div', {},
          el('strong', { textContent: `${formatMarks(r.scoreThirds)} / ${r.maxMarks}` }),
          ` · ${MODES[r.mode] ?? r.mode} · ${r.exam} · ${r.questionCount} questions · accuracy ${pct(r.accuracy)}`,
          el('span', { className: 'tag', textContent: `${new Date(r.submittedAt).toLocaleString()}${r.filterText ? ` · ${r.filterText}` : ''}` })),
        r.attempt ? open : null);
    })));

  $('dashboard').replaceChildren(head, overall, mistakeCard, topics, slow, weekly, history);
}
