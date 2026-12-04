/** Materialise the same pinned dependency as Skac's built-in path, without touching a home install. */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { BUILTIN_LIBS, fetchSync, rawUrl } from '../src/libs.js';

const [destination] = process.argv.slice(2);
if (!destination) throw new Error('Usage: node scripts/prepare-onetake-fixture.js <scratch-directory>');

const entry = BUILTIN_LIBS.onetake;
const files = Object.entries(entry.files).map(([name, expected]) => {
  const bytes = fetchSync(rawUrl(entry, name));
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== expected) throw new Error(`Onetake fixture ${name} failed its pinned SHA-256 check`);
  return [resolve(destination, name), bytes];
});
for (const [file, bytes] of files) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes, { flag: 'wx' });
}
process.stdout.write(`${resolve(destination, 'lib/motion.js')}\n`);
