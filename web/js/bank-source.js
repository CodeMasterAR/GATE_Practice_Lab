// Where the catalog and bank files come from. The Android app replaces this module.
async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

export async function readBankFiles() {
  const [catalog, files] = await Promise.all([getJson('catalog/topics.json'), getJson('api/bank')]);
  return { catalog, ...files };
}
