#!/usr/bin/env node
// scripts/check_i18n.mjs
// Uso: node scripts/check_i18n.mjs
// Sale con código 1 si falta alguna clave en es.js o en.js.

import { es } from '../js/i18n/es.js';
import { en } from '../js/i18n/en.js';

function flatKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      keys.push(full); // los arrays son hojas
    } else if (v !== null && typeof v === 'object') {
      keys.push(...flatKeys(v, full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

const esKeys = new Set(flatKeys(es));
const enKeys = new Set(flatKeys(en));
let failed = false;

for (const k of enKeys) {
  if (!esKeys.has(k)) { console.error(`[MISSING in es] ${k}`); failed = true; }
}
for (const k of esKeys) {
  if (!enKeys.has(k)) { console.error(`[MISSING in en] ${k}`); failed = true; }
}

if (failed) {
  console.error('\n❌  i18n check failed');
  process.exit(1);
} else {
  console.log(`✓  i18n OK — ${esKeys.size} keys in both es and en`);
}
