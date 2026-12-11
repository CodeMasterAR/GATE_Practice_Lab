// Bulk practice-book importer: checks every JSON file of one book with the app's
// own bank validator, then writes one database patch that adds a single batch.
// Usage (from source/): node tools/import_book.mjs BOOKCODE [--check]
// --check: validate only; never writes a patch.
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatBatch, loadBank } from '../web/js/bank.js';

const SOURCE = resolve(fileURLToPath(new URL('..', import.meta.url)));
const IMAGE_TYPES = ['.png', '.jpg', '.jpeg', '.webp', '.svg']; // same as server.py
const NEW = '￿'; // makes new files sort after everything already in the bank

function stop(message) {
  console.error(message);
  process.exit(1);
}

function parseArgs(args) {
  const options = { database: join(SOURCE, '..', 'database'), patches: join(SOURCE, '..', 'patches'), check: false };
  let book;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--database') options.database = args[++i];
    else if (args[i] === '--patches') options.patches = args[++i];
    else if (args[i] === '--check') options.check = true;
    else book = args[i];
  }
  if (!book || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(book)) {
    stop('Usage: node tools/import_book.mjs BOOKCODE [--check]\nBOOKCODE: letters, digits, dot, dash, underscore.');
  }
  return { book, database: resolve(options.database), patches: resolve(options.patches), checkOnly: options.check };
}

function entries(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

function readBatches(folder) {
  return entries(folder)
    .filter((e) => e.isFile() && extname(e.name).toLowerCase() === '.json')
    .map((e) => {
      try {
        const bytes = readFileSync(join(folder, e.name));
        return { name: e.name, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
      } catch (error) {
        return { name: e.name, error: error.message };
      }
    });
}

// Image paths relative to database/, such as diagrams/book/q1.png. Empty files do not count.
function listImages(database, folder = 'diagrams') {
  return entries(join(database, folder)).flatMap((e) => {
    const path = `${folder}/${e.name}`;
    if (e.isDirectory()) return listImages(database, path);
    const ok = IMAGE_TYPES.includes(extname(e.name).toLowerCase())
      && statSync(join(database, path)).size > 0;
    return ok ? [path] : [];
  });
}

function questionsIn(batch) {
  try {
    const list = JSON.parse(batch.text).questions;
    return Array.isArray(list) ? list.filter((q) => q && typeof q === 'object') : [];
  } catch {
    return [];
  }
}

function newFilePatch(path, content) {
  const lines = content.replace(/\n$/, '').split('\n');
  return [
    `diff --git a/${path} b/${path}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${path}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((line) => `+${line}`),
    '',
  ].join('\n');
}

const { book, database, patches, checkOnly } = parseArgs(process.argv.slice(2));
const inbox = join(database, 'imports', book);
const files = readBatches(inbox);
if (!files.length) stop(`No .json files in ${inbox}\nCopy the Gemini JSON files for this book there.`);

const catalog = JSON.parse(readFileSync(join(SOURCE, 'catalog', 'topics.json'), 'utf8'));
const bankFiles = readBatches(join(database, 'bank'));
const images = listImages(database);
const before = loadBank(bankFiles, catalog, images);
const after = loadBank(
  [...bankFiles, ...files.map((f) => ({ ...f, name: NEW + f.name }))], catalog, images);

console.log(`Book code: ${book}\nReading ${files.length} file(s) from ${inbox}\n`);
for (const report of before.reports.filter((r) => r.errors.length)) {
  console.log(`Warning: bank/${report.name} is already not loading. Open the app to see why.`);
}

// ---------- check every file ----------

const reports = new Map(after.reports
  .filter((r) => r.name.startsWith(NEW)).map((r) => [r.name.slice(1), r]));
const missing = [];
const referenced = new Set();
const bookNames = new Set();
const oddIds = [];
let failed = false;

for (const file of files) {
  const report = reports.get(file.name);
  const questions = questionsIn(file);
  // Missing images are listed together below, so drop them from the file's own lines.
  const problems = report.errors
    .map((line) => line.replace(/(; )?diagram file ".*" was not found under diagrams\//s, '')
      .replace(/: ; /, ': ').replaceAll(NEW, ''))
    .filter((line) => !/^Question \d+( \([^)]*\))?:\s*$/.test(line));
  questions.forEach((q, i) => {
    const id = typeof q.id === 'string' ? q.id : `question ${i + 1} of ${file.name}`;
    if (q.diagram !== undefined) {
      referenced.add(q.diagram);
      if (!images.includes(q.diagram)) missing.push({ id, path: String(q.diagram) });
    }
    if (q.source?.type !== 'practice_book') problems.push(`${id}: source.type must be practice_book`);
    if (q.source?.book) bookNames.add(q.source.book);
    if (!id.startsWith(`${book}-`)) oddIds.push(id);
  });
  if (report.errors.length || problems.length) failed = true;
  if (problems.length) {
    console.log(`${file.name}: ${problems.length} problem(s)`);
    for (const line of problems) console.log(`  ${line}`);
    if (!questions.length) console.log('  (Save only the JSON block: no ``` lines or REVIEW notes.)');
  } else if (report.errors.length) {
    console.log(`${file.name}: waiting for images`);
  } else {
    console.log(`${file.name}: OK, ${report.added} new, ${report.duplicates.length} already stored`);
  }
}

if (missing.length) {
  console.log(`\nMISSING IMAGES (${missing.length}). Question ID, then the path to create under database/:`);
  for (const { id, path } of missing) {
    console.log(`  ${id}  ${path}`);
    const stem = (p) => p.slice(0, p.length - extname(p).length).toLowerCase();
    const near = images.find((p) => stem(p) === stem(path));
    if (near) console.log(`    similar file found: ${near} (capitals and ending must match exactly)`);
    else if (!path.startsWith('diagrams/') || !IMAGE_TYPES.includes(extname(path).toLowerCase())) {
      console.log(`    the path must be diagrams/... ending in ${IMAGE_TYPES.join(' ')}`);
    }
  }
}

const unused = images.filter((p) => p.startsWith(`diagrams/${book}/`) && !referenced.has(p));
if (unused.length) console.log(`\nNote: images no question points to: ${unused.join(', ')}`);
if (bookNames.size > 1) console.log(`\nNote: several book names used: ${[...bookNames].join(' | ')}`);
if (oddIds.length) {
  console.log(`\nNote: ${oddIds.length} id(s) do not start with "${book}-", for example ${oddIds[0]}`);
}

if (failed) stop('\nNo patch written. Fix everything above and run this again.');

// ---------- one batch, one patch ----------

const known = new Set(before.questions.map((q) => q.id));
const wanted = new Set(after.questions.map((q) => q.id).filter((id) => !known.has(id)));
const selected = [];
for (const question of files.flatMap(questionsIn)) {
  // The first copy of each id, exactly as supplied.
  if (wanted.delete(question.id)) selected.push(question);
}
if (!selected.length) {
  console.log('\nNothing new: every question is already in the bank. No patch needed.');
  process.exit(0);
}

const now = new Date();
const two = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  + `-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
let batchName = `${stamp}-${book}.json`;
// Never reuse a name: two imports can happen within the same second.
for (let n = 2; existsSync(join(database, 'bank', batchName)); n += 1) {
  batchName = `${stamp}-${book}-${n}.json`;
}
const content = formatBatch(selected);

// Final check: the bank as it will be after applying.
const result = loadBank([...bankFiles, { name: batchName, text: content }], catalog, images);
if (result.questions.length !== before.questions.length + selected.length) {
  stop('\nNo patch written: the combined batch failed the final check.');
}

if (checkOnly) {
  console.log(`\nCheck passed: ${selected.length} new question(s) would be added; the bank would hold ${result.questions.length}. No patch written (--check).`);
  process.exit(0);
}

mkdirSync(patches, { recursive: true });
let patchName = `${book}.patch`;
for (let n = 2; existsSync(join(patches, patchName)); n += 1) patchName = `${book}-${n}.patch`;
const patchPath = join(patches, patchName);
writeFileSync(patchPath, newFilePatch(`bank/${batchName}`, content), { flag: 'wx' });

const check = spawnSync('git', ['apply', '--check', patchPath], { cwd: database, encoding: 'utf8' });
if (check.status !== 0) {
  rmSync(patchPath);
  stop(`\nNo patch written: "git apply --check" failed.\n${check.stderr || check.error}`);
}

console.log(`
Patch written: ${patchPath}
It adds bank/${batchName} with ${selected.length} question(s). The bank will hold ${result.questions.length}.

Apply it:
  cd "${database}" &&
  git apply --check "${patchPath}" &&
  git apply "${patchPath}"
Then tap "Reload bank" in the app.`);
