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

function colParts(d) {
  const m = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(d).map(p => [p.type, p.value])
  );
  return { year: +m.year, month: +m.month - 1, day: +m.day, hours: +m.hour, minutes: +m.minute };
}

export function colHHMM(d) {
  const { hours, minutes } = colParts(d);
  return `${p2(hours)}:${p2(minutes)}`;
}

export function fDate(d) {
  const { year, month, day } = colParts(d);
  const ms = t('months.short');
  if (lang === 'en') return `${ms[month]} ${day}, ${year}`;
  return `${day} ${ms[month]} ${year}`;
}

export function fDateShort(d) {
  const { month, day } = colParts(d);
  const ms = t('months.short');
  if (lang === 'en') return `${ms[month]} ${day}`;
  return `${day} ${ms[month]}`;
}

export function fDateTime(d) {
  const { hours, minutes } = colParts(d);
  return `${fDate(d)}, ${p2(hours)}:${p2(minutes)}`;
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
