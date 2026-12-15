// Architecture guard. Usage: node scripts/guard.mjs [rootDir]
// Exits non-zero and prints file:line plus the broken rule on any violation.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SOURCE = /\.(ts|tsx|js|jsx|mjs|css|json)$/;

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : SOURCE.test(name) ? [full] : [];
  });
}

export function loadGenreWords(file = join(here, 'genre-words.txt')) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
}

export function scanRoot(root, words = loadGenreWords()) {
  const wordRe = new RegExp(`\\b(${words.join('|')})\\b`, 'i');
  const violations = [];
  const engine = walk(join(root, 'src', 'engine')).map((f) => ({ f, area: 'engine' }));
  const comps = walk(join(root, 'src', 'components')).map((f) => ({ f, area: 'components' }));

  for (const { f, area } of [...engine, ...comps]) {
    const rel = relative(root, f).split(sep).join('/');
    const inPersistence = rel.startsWith('src/engine/persistence/');
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const add = (rule) => violations.push(`${rel}:${i + 1}: ${rule}`);
      const word = wordRe.exec(line);
      if (word) add(`genre word "${word[1]}" is not allowed in ${area} (put it in the cartridge)`);
      if (area !== 'engine') return;
      if (/\bfrom\s+['"]preact|\bimport\s*\(?\s*['"]preact|\brequire\(\s*['"]preact/.test(line))
        add('engine may not import preact');
      if (/\b(from|import)\b[^'"]*['"][^'"]*components/.test(line))
        add('engine may not import src/components');
      if (/\b(window|document)\b/.test(line)) add('engine may not use DOM API (window/document)');
      if (!inPersistence && /\b(localStorage|sessionStorage)\b/.test(line))
        add('localStorage is only allowed in src/engine/persistence');
      if (/Math\.random/.test(line)) add('engine may not use Math.random (use the seeded RNG)');
      if (/\bDate\b/.test(line)) add('engine may not use Date (time is not deterministic)');
    });
  }
  return violations;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = process.argv[2] ?? join(here, '..');
  const violations = scanRoot(root);
  if (violations.length > 0) {
    console.error(violations.join('\n'));
    console.error(`\nguard: ${violations.length} violation(s)`);
    process.exit(1);
  }
  console.log('guard: ok');
}
