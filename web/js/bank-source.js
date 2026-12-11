// Where the catalog, bank, diagrams and test history come from and go to.
// The web app talks to server.py; the Android app replaces this module.
async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

export async function readBankFiles() {
  const [catalog, files] = await Promise.all([getJson('catalog/topics.json'), getJson('api/bank')]);
  return { catalog, ...files };
}

// A question's "diagram" value (diagrams/book/q1.png) as an address the page can load.
export function diagramUrl(path) {
  return String(path).split('/').map(encodeURIComponent).join('/');
}

// Saves a checked batch as a new file in database/bank. Returns its file name.
export async function saveBatch(batch) {
  return (await postJson('api/bank/batch', batch)).name;
}

export async function readHistory() {
  return getJson('api/history');
}

export async function saveHistory(record) {
  return postJson('api/history', record);
}

// Answer reviews: "this answer is checked / disputed", one file each in database/reviews.
export async function readReviews() {
  return getJson('api/reviews');
}

export async function saveReview(review) {
  return postJson('api/reviews', review);
}
