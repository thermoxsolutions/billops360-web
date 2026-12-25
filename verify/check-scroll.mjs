/**
 * check-scroll.mjs - the one CSS mistake that silently kills scrolling.
 *
 * A flex or grid child defaults to min-height:auto, which resolves to its
 * content height. A child that is meant to scroll therefore refuses to
 * shrink: it grows to fit everything inside it, pushes the bottom of the
 * list off the screen, and shows no scrollbar anywhere, because from the
 * browser's point of view nothing is overflowing. The billing screen
 * shipped like that - the product grid could not be scrolled at all.
 *
 * It is invisible in review and invisible in jsdom, which does no layout.
 * So it is checked here, in the stylesheet, where it is decidable:
 *
 *   a rule that scrolls AND grows must also say how small it may get.
 *
 * Run: node check-scroll.mjs
 */

import fs from 'node:fs';

const CSS = '/home/claude/billops360-web/assets/css/styles.css';
const css = fs.readFileSync(CSS, 'utf8');

/* Comments carry example code and prose; strip them before matching. */
const body = css.replace(/\/\*[\s\S]*?\*\//g, '');

const rules = [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selector: m[1].trim().replace(/\s+/g, ' '),
  decl: m[2].split('\n').join(' ').replace(/\s+/g, ' ').trim()
}));

const scrolls = (d) => /overflow(-y)?\s*:\s*(auto|scroll)/.test(d);
const grows = (d) => /flex\s*:\s*1/.test(d);
const saysHowSmall = (d) => /min-height\s*:\s*(0|[\d.]+(px|rem|em|dvh|vh|%))/.test(d)
                         || /height\s*:\s*[\d.]/.test(d);

const problems = [];
for (const r of rules) {
  if (scrolls(r.decl) && grows(r.decl) && !saysHowSmall(r.decl)) {
    problems.push(r);
  }
}

/* The containers a scrolling child sits in have the same default, so a
   column that holds a scroller has to be able to shrink too. These are the
   ones the app actually relies on; naming them keeps the check honest
   rather than guessing at the whole cascade. */
const mustShrink = ['.main', '.view', '.pos__left', '.pos__items', '.pos__board',
                    '.cart', '.modal__body', '.order-screen'];
const missing = [];
for (const name of mustShrink) {
  const found = rules.filter((r) => r.selector.split(',')
    .some((s) => s.trim() === name || s.trim().endsWith(' ' + name)));
  if (!found.length) { missing.push(name + ' (no rule found)'); continue; }
  const ok = found.some((r) => saysHowSmall(r.decl) || /flex\s*:\s*0/.test(r.decl));
  if (!ok) missing.push(name + ' (never says how small it may get)');
}

/* A full-bleed screen manages its own height, and the app draws every
   screen into a wrapper div. If that wrapper is a plain block, a
   percentage height below it resolves against auto and the screen grows
   past the window instead of scrolling inside it - which is how the till
   shipped with a product grid that could not be scrolled. The contract:
   .view--flush is a column, and the wrapper the app creates fills it. */
const contracts = [
  ['.view--flush', /display\s*:\s*flex/, 'must be a flex column so its child can fill it'],
  ['.view--flush > .view__mount', /flex\s*:\s*1/, 'must fill the view'],
  ['.view--flush > .view__mount', /min-height\s*:\s*0/, 'must be allowed to shrink'],
  ['.view--flush > .view__mount > *', /flex\s*:\s*1/, 'the screen must fill the wrapper']
];
const broken = [];
for (const [sel, want, why] of contracts) {
  const decls = rules.filter((r) => r.selector.split(',').some((x) => x.trim() === sel))
                     .map((r) => r.decl).join(' ');
  if (!decls) broken.push(sel + ' - no rule at all (' + why + ')');
  else if (!want.test(decls)) broken.push(sel + ' - ' + why);
}

/* The app has to actually use the class the stylesheet targets. A rule
   aimed at a class nothing carries is dead, which already happened once:
   the whole handheld dialog layout was written against .modal__box. */
const appJs = fs.readFileSync('/home/claude/billops360-web/assets/js/app.js', 'utf8');
if (!/view__mount/.test(appJs)) {
  broken.push(".view__mount - the stylesheet targets it but app.js never sets it");
}

console.log('=== scroll chain ===');
console.log('rules scanned        :', rules.length);
console.log('scrollers that grow  :', rules.filter((r) => scrolls(r.decl) && grows(r.decl)).length);

let bad = 0;
if (problems.length) {
  bad += problems.length;
  console.log('\nThese scroll and grow but never say how small they may get,');
  console.log('so they will size to their content and never scroll:');
  for (const p of problems) console.log('  ' + p.selector + '\n      ' + p.decl.slice(0, 110));
}
if (broken.length) {
  bad += broken.length;
  console.log('\nFull-bleed screens:');
  for (const b2 of broken) console.log('  ' + b2);
}
if (missing.length) {
  bad += missing.length;
  console.log('\nContainers a scroller depends on:');
  for (const m of missing) console.log('  ' + m);
}

/* ----------------------------------------------------------------------
 * A full-height screen that says nothing about overflow
 *
 * html and body are overflow:hidden here so the app's own panes do the
 * scrolling. That makes any other full-height container a trap: if it
 * neither scrolls itself nor declares that it clips on purpose, then
 * whatever does not fit the window simply cannot be reached - no
 * scrollbar anywhere, no way down.
 *
 * The sign-in screens shipped like that. The verification code box was
 * off the bottom of a phone, and so was the lower half of the module
 * picker, which is the first screen a new customer ever sees.
 * -------------------------------------------------------------------- */
/* height or min-height, but not max-height: a cap that clips while a
   child inside it scrolls is exactly how a dialog is meant to work. */
const tall = rules.filter((r) =>
  /(?:^|[;{\s])(?:min-)?height:\s*100(?:dvh|vh)/.test(r.decl));
const unreachable = tall.filter((r) => !/overflow(-y)?\s*:/.test(r.decl));

console.log('full-height rules    :', tall.length);

if (unreachable.length) {
  bad += unreachable.length;
  console.log('\nFull-height but silent about overflow - under an overflow:hidden');
  console.log('body, anything past the fold here cannot be reached at all:');
  for (const u of unreachable) console.log('  ' + u.selector + '\n      ' + u.decl.slice(0, 110));
}

console.log(bad ? `\nSCROLL CHECK FAILED: ${bad} problem(s)` : '\nSCROLL CHECK PASSED');
process.exit(bad ? 1 : 0);
