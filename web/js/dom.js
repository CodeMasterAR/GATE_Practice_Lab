// Small DOM helpers. Text always goes in as text, never as HTML,
// so imported question content cannot run scripts.
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key.startsWith('data-')) node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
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
