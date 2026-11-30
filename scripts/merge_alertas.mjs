#!/usr/bin/env node
// scripts/merge_alertas.mjs
// Uso: node scripts/merge_alertas.mjs data/incoming/<archivo>.json
//
// Une un lote nuevo de alertas con data/alertas.json.
// - No duplica por id (gana el registro nuevo, conserva leida del anterior).
// - Recalcula meta: desde, hasta, eventos, ultima_obstruccion_vial_por_ciudad.
// - Valida campos obligatorios y fechas ISO.
// - Reporta nuevas, actualizadas e inválidas por ciudad.

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const CAMPOS_OBLIGATORIOS = ['id', 'fecha', 'ciudad', 'familia', 'clase', 'fuente', 'enlace', 'prioridad', 'estado_temporal'];
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
const ALERTAS_PATH = resolve('data/alertas.json');

function validar(a) {
  const errores = [];
  for (const c of CAMPOS_OBLIGATORIOS) {
    if (a[c] == null || a[c] === '') errores.push(`campo "${c}" vacío`);
  }
  if (a.fecha && !ISO_RE.test(a.fecha)) errores.push(`fecha no es ISO: "${a.fecha}"`);
  return errores;
}

function recalcMeta(meta, alertas) {
  const fechas = alertas.map(a => a.fecha).sort();
  meta.desde = fechas[0].slice(0, 10);
  meta.hasta = fechas[fechas.length - 1].slice(0, 10);
  meta.eventos = alertas.length;

  const obs = {};
  alertas.forEach(a => {
    if (!a.familia) return;
    const esVial = /obstrucci[oó]n vial/i.test(a.familia + ' ' + (a.clase || ''));
    if (esVial) {
      const prev = obs[a.ciudad];
      if (!prev || a.fecha > prev) obs[a.ciudad] = a.fecha;
    }
  });
  meta.ultima_obstruccion_vial_por_ciudad = obs;
}

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error('Uso: node scripts/merge_alertas.mjs data/incoming/<archivo>.json');
    process.exit(1);
  }

  const inPath = resolve(arg);
  let entrada;
  try {
    entrada = JSON.parse(readFileSync(inPath, 'utf8'));
  } catch (e) {
    console.error(`No se pudo leer "${inPath}": ${e.message}`);
    process.exit(1);
  }

  if (!Array.isArray(entrada.alertas)) {
    console.error('El archivo de entrada debe tener un array "alertas".');
    process.exit(1);
  }

  let base;
  try {
    base = JSON.parse(readFileSync(ALERTAS_PATH, 'utf8'));
  } catch (e) {
    console.error(`No se pudo leer "${ALERTAS_PATH}": ${e.message}`);
    process.exit(1);
  }

  // Mapa de ids existentes (para conservar leida y detectar actualizaciones)
  const existente = new Map(base.alertas.map(a => [a.id, a]));

  const stats = {};
  const invalidas = [];
  const lote = [];

  for (const a of entrada.alertas) {
    const errores = validar(a);
    if (errores.length) {
      invalidas.push({ id: a.id ?? '(sin id)', ciudad: a.ciudad ?? '?', errores });
      continue;
    }
    const ciudad = a.ciudad ?? 'desconocida';
    if (!stats[ciudad]) stats[ciudad] = { nuevas: 0, actualizadas: 0 };

    const prev = existente.get(a.id);
    if (prev) {
      // Conservar leida del registro anterior
      lote.push({ ...a, leida: prev.leida ?? false });
      stats[ciudad].actualizadas++;
    } else {
      lote.push({ ...a, leida: false });
      stats[ciudad].nuevas++;
    }
  }

  // Merge: registros base que no están en el lote + los del lote
  const lotIds = new Set(lote.map(a => a.id));
  const merged = [...base.alertas.filter(a => !lotIds.has(a.id)), ...lote];
  merged.sort((a, b) => b.fecha.localeCompare(a.fecha));

  recalcMeta(base.meta, merged);
  base.alertas = merged;

  writeFileSync(ALERTAS_PATH, JSON.stringify(base));

  // Reporte
  console.log('\n=== merge_alertas ===');
  console.log(`Entrada: ${inPath}`);
  console.log(`Total en base resultante: ${merged.length} alertas`);
  console.log(`Rango: ${base.meta.desde} → ${base.meta.hasta}`);
  console.log('\nPor ciudad:');
  for (const [ciudad, s] of Object.entries(stats)) {
    console.log(`  ${ciudad}: ${s.nuevas} nuevas, ${s.actualizadas} actualizadas`);
  }
  if (invalidas.length) {
    console.warn(`\n${invalidas.length} alertas inválidas omitidas:`);
    invalidas.forEach(i => console.warn(`  id="${i.id}" (${i.ciudad}): ${i.errores.join(', ')}`));
  }
  if (typeof Deno === 'undefined' && typeof globalThis.geocode === 'undefined') {
    const geocodeScript = resolve('scripts/geocode_alertas.mjs');
    try {
      const { existsSync } = await import('fs');
      if (existsSync(geocodeScript)) {
        console.log(`\nRecuerda correr: node scripts/geocode_alertas.mjs`);
      }
    } catch {}
  }
  console.log('\ndata/alertas.json actualizado.\n');
}

main().catch(e => { console.error(e); process.exit(1); });
