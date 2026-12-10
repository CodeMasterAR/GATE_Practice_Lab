import { runTests } from './selftest.js';
import { $, el } from './dom.js';

const results = runTests();
const passed = results.filter((r) => r.ok).length;
$('summary').textContent = `${passed} of ${results.length} checks passed`;
$('list').append(...results.map((r) => el('li', {
  textContent: `${r.ok ? '✅' : '❌'} ${r.name}${r.ok ? '' : `: ${r.detail}`}`,
})));
