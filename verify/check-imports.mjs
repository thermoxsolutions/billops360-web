/* Har import ko uske source file ke exports se match karta hai.
   Runtime se pehle typo aur missing export pakad leta hai. */
import fs from 'node:fs';
import path from 'node:path';

const dir = '/home/claude/billops360-web/assets/js';
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));

const exportsOf = new Map();
const importsOf = new Map();

for (const file of files) {
  const src = fs.readFileSync(path.join(dir, file), 'utf8');
  const ex = new Set();

  // export const/function/class NAME
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z0-9_$]+)/gm)) {
    ex.add(m[1]);
  }
  // export { a, b as c }
  for (const m of src.matchAll(/^export\s*\{([^}]+)\}/gm)) {
    for (const part of m[1].split(',')) {
      const bits = part.trim().split(/\s+as\s+/);
      const name = (bits[1] || bits[0] || '').trim();
      if (name) ex.add(name);
    }
  }
  if (/^export\s+default/m.test(src)) ex.add('default');
  exportsOf.set(file, ex);

  const imps = [];
  for (const m of src.matchAll(/^import\s+([\s\S]*?)\s+from\s+['"]\.\/([A-Za-z0-9_.-]+)['"]/gm)) {
    const clause = m[1].trim();
    const target = m[2];
    const named = [];
    const braces = clause.match(/\{([^}]*)\}/);
    if (braces) {
      for (const part of braces[1].split(',')) {
        const bits = part.trim().split(/\s+as\s+/);
        const name = (bits[0] || '').trim();
        if (name) named.push(name);
      }
    }
    const defaultImport = clause.replace(/\{[^}]*\}/, '').replace(/,/g, '').trim();
    if (defaultImport) named.push('default');
    imps.push({ target, named });
  }
  importsOf.set(file, imps);
}

let problems = 0;
for (const [file, imps] of importsOf) {
  for (const imp of imps) {
    if (!exportsOf.has(imp.target)) {
      console.log(`MISSING FILE  ${file} -> ./${imp.target}`);
      problems++;
      continue;
    }
    const ex = exportsOf.get(imp.target);
    for (const name of imp.named) {
      if (!ex.has(name)) {
        console.log(`MISSING EXPORT  ${file} imports { ${name} } from ./${imp.target}`);
        problems++;
      }
    }
  }
}

// unused imports (noise, but catches dead references)
let unused = 0;
for (const file of files) {
  const src = fs.readFileSync(path.join(dir, file), 'utf8');
  const bodyStart = src.lastIndexOf('\nimport ');
  const body = bodyStart > -1 ? src.slice(src.indexOf('\n', bodyStart + 1)) : src;
  for (const imp of importsOf.get(file)) {
    for (const name of imp.named) {
      if (name === 'default') continue;
      // \b doesn't work around $ — use a non-identifier boundary instead
      const esc = name.replace(/\$/g, '\\$');
      const re = new RegExp(`(^|[^A-Za-z0-9_$])${esc}($|[^A-Za-z0-9_$])`, 'm');
      if (!re.test(body)) { console.log(`UNUSED  ${file}: ${name} (from ./${imp.target})`); unused++; }
    }
  }
}

/* A helper used but never imported.
 *
 * `busy` lived in one module and was reached for in another, so the moment
 * anyone pressed Add-a-phone they got "busy is not defined" - a crash that
 * nothing here noticed, because every import that did exist was fine. What
 * catches it is the other direction: a name that core.js exports, used in
 * a file that never imported it.
 */
const coreSrc = fs.readFileSync(path.join(dir, 'core.js'), 'utf8');
const coreExports = new Set(
  [...coreSrc.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/g)]
    .map((m) => m[1]));

for (const file of files) {
  if (file === 'core.js') continue;
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  /* Strings and comments are prose, not code: a Hindi translation reading
     "Show the cess field (tobacco)" is not a call to field(). */
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
  const imported = new Set();
  for (const imp of importsOf.get(file)) for (const n of imp.named) imported.add(n);
  /* Its own declarations shadow core's, which is legitimate. */
  for (const m of src.matchAll(/(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) {
    imported.add(m[1]);
  }
  for (const name of coreExports) {
    if (imported.has(name)) continue;
    const esc = name.replace(/\$/g, '\\$');
    const called = new RegExp(`(^|[^A-Za-z0-9_$.'"\`])${esc}\\s*\\(`, 'm');
    if (called.test(src)) {
      console.log(`UNDEFINED  ${file}: ${name}() is called but never imported`);
      problems++;
    }
  }
}

console.log('');
console.log(`files=${files.length}  problems=${problems}  unused-imports=${unused}`);
process.exit(problems ? 1 : 0);
