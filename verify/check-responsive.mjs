/**
 * check-responsive.mjs - rules written after the phone breakpoint that
 * quietly undo it.
 *
 * The sidebar becomes a drawer on a phone:
 *
 *   @media (max-width: 860px) { .nav { position: fixed; ... } }
 *
 * A later `.nav { position: relative }`, added for something else
 * entirely, carries the same specificity and therefore wins everywhere -
 * including on the phone. The drawer went back into the layout and ate
 * 232 pixels of a 386 pixel screen, leaving the entire application in a
 * 119 pixel column. Nothing looked broken in the stylesheet, nothing
 * failed, and the desktop was perfect.
 *
 * jsdom does no layout, so no test could see it. It is decidable here:
 *
 *   after the phone breakpoint, an unconditional rule must not set a
 *   property that the breakpoint set on the same selector.
 *
 * Run: node check-responsive.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CSS = path.join(HERE, '..', 'assets', 'css', 'styles.css');
const css = fs.readFileSync(CSS, 'utf8');

/* Comments carry example code; strip them before matching. */
const body = css.replace(/\/\*[\s\S]*?\*\//g, '');

/* The properties worth guarding: the ones a breakpoint uses to change a
   layout, where a later override is silent rather than visible. */
const GUARDED = ['position', 'display', 'transform', 'width', 'grid-template-columns',
                 'flex-direction', 'inset', 'left', 'top', 'bottom', 'right'];

/* Walk the stylesheet, tracking which at-rule we are inside. */
const blocks = [];          // { selector, prop, index, media }
let media = null;
let depth = 0;
let i = 0;

while (i < body.length) {
  const atMedia = /@media([^{]*)\{/y;
  atMedia.lastIndex = i;
  const mm = atMedia.exec(body);
  if (mm && depth === 0) {
    media = mm[1].trim();
    depth = 1;
    i = atMedia.lastIndex;
    continue;
  }

  const rule = /([^{}@]+)\{([^{}]*)\}/y;
  rule.lastIndex = i;
  const rm = rule.exec(body);
  if (rm) {
    const selector = rm[1].trim().replace(/\s+/g, ' ');
    for (const decl of rm[2].split(';')) {
      const [rawProp] = decl.split(':');
      const prop = (rawProp || '').trim();
      if (GUARDED.includes(prop)) {
        blocks.push({ selector, prop, index: rm.index, media });
      }
    }
    i = rule.lastIndex;
    continue;
  }

  if (body[i] === '}' && depth === 1) { media = null; depth = 0; }
  i += 1;
}

/* A breakpoint that narrows the layout. Anything written later, outside
   any media query, on the same selector and property, overrides it. */
const isPhone = (m) => /max-width/.test(m || '');

/* What matters is which declaration is last, because all of these carry
   the same specificity. For each selector and property, the breakpoint's
   rule has to come after any unconditional one, or it does nothing at
   phone width. A stylesheet may well set a property, have a breakpoint
   change it, set it again and have the breakpoint restore it - clumsy,
   but correct - so only the final order is judged. */
const lastAt = new Map();      // "selector|prop" -> { phone, plain }
for (const b of blocks) {
  const key = `${b.selector}|${b.prop}`;
  const seen = lastAt.get(key) || { phone: -1, plain: -1, media: null };
  if (isPhone(b.media)) { seen.phone = b.index; seen.media = b.media; }
  else if (b.media === null) seen.plain = b.index;
  lastAt.set(key, seen);
}

let problems = 0;
for (const [key, seen] of lastAt) {
  if (seen.phone === -1 || seen.plain < seen.phone) continue;
  const [selector, prop] = key.split('|');
  problems += 1;
  console.log(`  OVERRIDES A BREAKPOINT  ${selector} { ${prop} }`);
  console.log(`     @media ${seen.media} sets it, and a later rule outside any`);
  console.log('     media query takes it back - on the phone as well as the desktop.');
  console.log('     Put the later rule inside @media (min-width: ...) instead.');
}

if (problems) {
  console.log(`\nRESPONSIVE CHECK FAILED: ${problems} rule(s) undo a breakpoint`);
  process.exitCode = 1;
} else {
  console.log(`RESPONSIVE CHECK PASSED (${blocks.length} layout declarations examined)`);
}
