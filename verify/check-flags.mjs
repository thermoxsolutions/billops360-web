/**
 * A boolean that arrives as a string.
 *
 * is_active comes out of SQLite as the string 'false' as readily as the
 * boolean, so `x.is_active === false` is true for only half the rows it
 * should be. Every screen allowed for that except the products list, and
 * the result was that disabling a product appeared to do nothing at all.
 *
 * This fails if any test on one of these flags checks the boolean without
 * also allowing for the string.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'assets', 'js');
const FLAGS = ['is_active', 'is_published', 'tax_inclusive', 'is_sold_out'];

let pass = 0, fail = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  const text = readFileSync(join(dir, file), 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const flag of FLAGS) {
      const bare = new RegExp(`${flag}\\s*===\\s*false(?!\\s*\\|\\|)`);
      const bareNeq = new RegExp(`${flag}\\s*!==\\s*false(?!\\s*&&)`);
      if (bare.test(line) || bareNeq.test(line)) {
        fail++;
        console.log(`  FAIL  ${file}:${i + 1} tests ${flag} against the boolean only`);
        console.log(`        ${line.trim().slice(0, 100)}`);
      }
    }
  });
  pass++;
}
console.log(`\n  FLAGS: ${pass} files checked, ${fail} loose comparisons`);
process.exit(fail ? 1 : 0);
