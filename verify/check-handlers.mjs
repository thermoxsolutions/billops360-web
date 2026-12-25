/**
 * Every handler has to answer in the shape the client reads.
 *
 * A handler that returns a bare object instead of going through ok_()
 * puts its payload where the envelope should be. Nothing throws: the
 * call succeeds, `ok` is undefined, `data` is undefined, and the screen
 * shows an empty list or reads a property of undefined several lines
 * later - a long way from the handler that caused it.
 *
 * Two handlers in the bus module shipped like that in one sitting and
 * both were found by a test that happened to read .data, which is luck
 * rather than a method. This looks at every handler instead.
 *
 * A handler may also return the answer of another handler, which has
 * already been wrapped, so delegating counts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.join(here, '..', 'backend');
const order = JSON.parse(
  fs.readFileSync(path.join(backend, 'load-order.json'), 'utf8')).handlers;

let problems = 0;
let handlers = 0;
let returns = 0;

/* Strip what would otherwise lend its braces and its "return" to the
   count: comments, and the insides of strings. */
function strip(line) {
  return line
    .replace(/\/\*.*?\*\//g, ' ')
    .replace(/\/\/.*$/, ' ')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
}

for (const file of order) {
  const lines = fs.readFileSync(path.join(backend, file), 'utf8').split('\n');

  let current = null;
  /* One entry per open brace, saying whether it opened a nested
     function. A return only answers the handler when none of them did -
     otherwise it is answering a .map() or a .sort() comparator, which
     has nothing to do with the envelope. */
  let stack = [];

  for (let i = 0; i < lines.length; i++) {
    const code = strip(lines[i]);

    if (!current) {
      const starts = /^function (api_[A-Za-z0-9_]+)\(/.exec(lines[i]);
      if (starts) { current = starts[1]; handlers++; stack = []; }
      else continue;
    }

    /* A return is judged before this line's own braces are counted, so
       `return { ... }` opening an object still reads as a return. */
    const ret = /^\s*return\b(.*)$/.exec(code);
    /* The handler's own body is a function brace too - it is the first
       on the stack, and the one we are actually asking about. */
    if (ret && !stack.slice(1).some((isFn) => isFn)) {
      const what = ret[1].trim().replace(/;$/, '');
      returns++;
      const fine =
        what === ''                                 /* a bare early return */
        || /^ok_\(/.test(what)                      /* the envelope */
        || /^api_[A-Za-z0-9_]+_\(/.test(what)       /* delegated, already wrapped */
        /* Taken under the lock, where the callback does the wrapping.
           Its own return is checked on its own line. */
        || /^withLock_\(/.test(what);
      if (!fine) {
        console.log(`UNWRAPPED  ${file}:${i + 1}  ${current} returns ${what.slice(0, 50)}`);
        problems++;
      }
    }

    /* Now walk the line, so the stack is right for the next one. A brace
       is a function's when the text before it declared one. */
    let seenFn = /\bfunction\b/.test(code);
    for (const ch of code) {
      if (ch === '{') { stack.push(seenFn); seenFn = false; }
      else if (ch === '}') {
        stack.pop();
        if (!stack.length) current = null;
      }
    }
    if (current && !stack.length && /^\}/.test(lines[i])) current = null;
  }
}

console.log('');
console.log(`handlers=${handlers}  returns=${returns}  problems=${problems}`);
console.log('HANDLER CHECK ' + (problems ? 'FAILED' : 'PASSED'));
process.exit(problems ? 1 : 0);
