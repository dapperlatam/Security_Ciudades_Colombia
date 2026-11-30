// js/core/i18n.js — Motor de internacionalización
import { es } from '../i18n/es.js';
import { en } from '../i18n/en.js';

const dicts = { es, en };
const isDev = typeof location !== 'undefined' &&
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1');

let lang = 'es';

export function getLang() { return lang; }

export function initLang() {
  const params = new URLSearchParams(location.search);
  const qLang = params.get('lang');
  if (qLang === 'es' || qLang === 'en') {
    lang = qLang;
    localStorage.setItem('lang', qLang);
  } else {
    const saved = localStorage.getItem('lang');
    if (saved === 'es' || saved === 'en') lang = saved;
  }
  document.documentElement.lang = lang;
  return lang;
}

export function setLang(l) {
  if (l !== 'es' && l !== 'en') return;
  lang = l;
  localStorage.setItem('lang', l);
  document.documentElement.lang = l;
}

function resolve(obj, path) {
  return path.split('.').reduce((acc, k) => (acc != null ? acc[k] : undefined), obj);
}

export function t(key, vars = {}) {
  let val = resolve(dicts[lang], key);
  if (val === undefined) {
    if (lang !== 'es') val = resolve(dicts.es, key);
    if (val === undefined) {
      if (isDev) console.warn('[i18n] Missing key:', lang, key);
      return key;
    }
  }
  if (typeof val !== 'string') return val;
  return val.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : `{${k}}`));
}

// Translate a data-layer value (familia, clase, subtipo, ranking, etc.)
export function tVal(ns, val) {
  if (val == null || val === '') return val ?? '';
  const key = String(val).toLowerCase().trim();
  const result = resolve(dicts[lang], `data.${ns}.${key}`) ??
                 resolve(dicts.es,   `data.${ns}.${key}`);
  if (result == null) {
    if (isDev) console.warn(`[i18n] Missing: ${lang} data.${ns}["${val}"]`);
    return val;
  }
  return result;
}

const p2 = n => String(n).padStart(2, '0');

export function fDate(d) {
  const ms = t('months.short');
  if (lang === 'en') return `${ms[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  return `${d.getDate()} ${ms[d.getMonth()]} ${d.getFullYear()}`;
}

export function fDateShort(d) {
  const ms = t('months.short');
  if (lang === 'en') return `${ms[d.getMonth()]} ${d.getDate()}`;
  return `${d.getDate()} ${ms[d.getMonth()]}`;
}

export function fDateTime(d) {
  return `${fDate(d)}, ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export function fmt(n) {
  return Number(n).toLocaleString(lang === 'en' ? 'en-US' : 'es-CO');
}

export function fmtPct(n, dec = 1) {
  return Number(n).toLocaleString(lang === 'en' ? 'en-US' : 'es-CO', {
    minimumFractionDigits: dec, maximumFractionDigits: dec,
  });
}

const mParts = m => { const [y, mm] = m.split('-').map(Number); return [y, mm - 1]; };

export function mShort(m) {
  const [y, i] = mParts(m);
  return `${t('months.short')[i]} ${y}`;
}

export function mAxis(m) {
  const [y, i] = mParts(m);
  return `${t('months.short')[i]} ${String(y).slice(2)}`;
}

export function mLong(m) {
  const [y, i] = mParts(m);
  return `${t('months.long')[i]} ${y}`;
}
