// Small DOM helpers. Text always goes in as text, never as HTML,
// so imported question content cannot run scripts.
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key.startsWith('data-') || key === 'role' || key === 'style') node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

// A question figure that fits the screen width. A missing file shows a short note.
export function figure(src, alt, path) {
  const img = el('img', { src, alt, loading: 'lazy', decoding: 'async' });
  const box = el('figure', { className: 'diagram' }, img);
  img.addEventListener('error', () => {
    box.replaceChildren(el('p', { className: 'diagram-missing', textContent: `Figure not available: ${path}` }));
  });
  return box;
}

// Plain text with optional ``` fenced code blocks.
export function richText(text) {
  const box = el('div', { className: 'prompt' });
  String(text).split('```').forEach((part, i) => {
    if (i % 2) box.append(el('pre', { textContent: part.replace(/^\n|\n$/g, '') }));
    else if (part.trim()) box.append(part.replace(/^\n|\n$/g, ''));
  });
  return box;
}
