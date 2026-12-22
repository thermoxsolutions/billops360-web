/*************************************************************************
 * BillOps360 - i18n.js
 * -----------------------------------------------------------------------
 * Do bhaasha: English aur Hindi.
 *
 * Key hi English text hai. Iska matlab:
 *   - English ke liye koi dictionary nahi chahiye (key hi answer hai)
 *   - naya text likhte waqt code padhne layak rehta hai
 *   - agar Hindi anuvaad missing ho to English dikh jaata hai, khali nahi
 *
 *   t('Save')                      -> 'Save' / 'सेव करें'
 *   t('{n} bills', { n: 4 })       -> '4 bills' / '4 बिल'
 *************************************************************************/

import { HI } from './lang-hi.js';

export const LANGS = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: '\u0939\u093F\u0902\u0926\u0940' }
];

const DICTS = { hi: HI };
const STORE_KEY = 'bo360.lang';
const listeners = new Set();

function detect() {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed === 'hi' || parsed === 'en') return parsed;
    }
  } catch (err) { /* private mode */ }
  const nav = (navigator.languages || [navigator.language || 'en']).join(',');
  return /\bhi\b/i.test(nav) ? 'hi' : 'en';
}

let current = detect();

export function getLang() {
  return current;
}

export function setLang(code) {
  const next = code === 'hi' ? 'hi' : 'en';
  if (next === current) return current;
  current = next;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (err) { /* ignore */ }
  document.documentElement.setAttribute('lang', next === 'hi' ? 'hi' : 'en');
  for (const fn of listeners) {
    try { fn(next); } catch (err) { console.error('[i18n]', err); }
  }
  return current;
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Anuvaad. Missing ho to English (yaani key) wapas aati hai.
 * vars mein jo bhi ho, {name} ki jagah le leta hai.
 */
export function t(key, vars) {
  const dict = DICTS[current];
  let out = (dict && dict[key] !== undefined && dict[key] !== '') ? dict[key] : key;
  if (vars) {
    out = String(out).replace(/\{(\w+)\}/g, (match, name) =>
      (vars[name] === undefined || vars[name] === null) ? match : String(vars[name]));
  }
  return out;
}

/** Jahan sirf Hindi ka hona/na hona check karna ho. */
export function isHindi() {
  return current === 'hi';
}

/** Kitna anuvaad ho chuka hai - dev ke liye. */
export function coverage() {
  const dict = DICTS.hi || {};
  const keys = Object.keys(dict);
  const filled = keys.filter((k) => dict[k] && dict[k] !== k);
  return { total: keys.length, translated: filled.length };
}

document.documentElement.setAttribute('lang', current === 'hi' ? 'hi' : 'en');

export default t;
