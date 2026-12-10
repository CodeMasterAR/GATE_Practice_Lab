import { evaluate, formatResult } from './calculator.js';
import { $, el } from './dom.js';

// [label, text to insert] or [label, null, action]
const KEYS = [
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['(', '('], [')', ')'],
  ['sin⁻¹', 'asin('], ['cos⁻¹', 'acos('], ['tan⁻¹', 'atan('], ['C', null, 'clear'], ['⌫', null, 'back'],
  ['ln', 'ln('], ['log', 'log('], ['log₂', 'log2('], ['xʸ', '^'], ['n!', '!'],
  ['√', 'sqrt('], ['∛', 'cbrt('], ['x²', '^2'], ['ʸ√x', '^(1/'], ['÷', '÷'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['π', 'π'], ['×', '×'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['e', 'e'], ['−', '−'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['Ans', 'Ans'], ['+', '+'],
  ['0', '0'], ['.', '.'], ['=', null, 'equals'],
];

export function setupCalculator() {
  const panel = $('calculator');
  const input = $('calc-input');
  const output = $('calc-output');
  const toggle = $('calc-toggle');
  let degrees = true;
  let ans = 0;

  function show(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('calc-open', open);
  }

  function insert(text) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.setRangeText(text, start, end, 'end');
  }

  function equals() {
    if (!input.value.trim()) return;
    try {
      ans = evaluate(input.value, { degrees, ans });
      output.textContent = formatResult(ans);
    } catch (error) {
      output.textContent = error.message;
    }
  }

  const actions = {
    equals,
    clear() { input.value = ''; output.textContent = '0'; },
    back() {
      let start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      if (start === end) start = Math.max(0, start - 1);
      input.setRangeText('', start, end, 'end');
    },
  };

  for (const [label, text, action] of KEYS) {
    const key = el('button', { type: 'button', className: 'btn', textContent: label });
    if (action === 'equals') {
      key.classList.add('primary');
      key.style.gridColumn = 'span 3';
    }
    key.addEventListener('click', () => (action ? actions[action]() : insert(text)));
    $('calc-keys').append(key);
  }

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') equals();
    if (event.key === 'Escape') show(false);
  });
  $('angle-mode').addEventListener('click', (event) => {
    degrees = !degrees;
    event.target.textContent = degrees ? 'DEG' : 'RAD';
  });
  toggle.addEventListener('click', () => show(panel.hidden));
  $('calc-close').addEventListener('click', () => show(false));

  return { close: () => show(false) };
}
