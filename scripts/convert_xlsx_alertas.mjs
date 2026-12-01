#!/usr/bin/env node
// scripts/convert_xlsx_alertas.mjs
// Convierte data/incoming/*.xlsx al esquema de data/alertas.json.
// Uso: node scripts/convert_xlsx_alertas.mjs <archivo.xlsx>
//
// Pipeline:
//   1. Lee xlsx, descarta tweet_ids ya en alertas.json.
//   2. Pre-filtra con heurística (keywords de seguridad/movilidad).
//   3. Clasifica con Claude claude-haiku-4-5 en lotes de 20.
//   4. Escribe data/incoming/<nombre>_convertido.json listo para merge_alertas.mjs.

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve, basename } from 'path';
import { createRequire } from 'module';
import Anthropic from '@anthropic-ai/sdk';

const require = createRequire(import.meta.url);

// ── Config ────────────────────────────────────────────────────────────────────
const LOTE = 20;           // tweets por llamada a Claude
const ALERTAS_PATH = resolve('data/alertas.json');
const CACHE_PATH   = resolve('data/incoming/.cache_clasificacion.json');

// ── Taxonomía (igual a es.js) ─────────────────────────────────────────────────
const FAMILIAS   = ['Afectación vial','Hechos delictivos','Medidas y control','Orden público'];
const CLASES     = ['Delitos contra conductores y pasajeros','Eventos masivos y cierres programados',
                    'Medidas de movilidad','Obstrucción de vías','Operativos y control a plataformas',
                    'Orden público','Robo de vehículos','Siniestros y emergencias'];
const SUBTIPOS   = ['Accidente','Amenaza/panfleto','Artefacto explosivo/atentado','Balacera/disparos',
                    'Bloqueo','Consejo/PMU extraordinario','Derrumbe/deslizamiento','Disturbios/vandalismo',
                    'Día sin carro/sin moto','Evento','Falla técnica/semáforos','Homicidio/lesiones',
                    'Incendio','Lluvia/inundación','Marcha/manifestación','Masacre/ataque armado',
                    'Obra/mantenimiento','Operativo/control a transporte informal','Paro',
                    'Pico y placa (cambio)','Plan éxodo/retorno festivo','Raponazo/hurto de celular',
                    'Recuperación de vehículo','Restricción de parrillero','Restricción vehicular/circulación',
                    'Robo de carro','Robo de moto','Secuestro','Sin subtipo explícito','Sismo','Toque de queda'];
const PRIORIDADES       = ['Alta','Media','Baja'];
const ESTADOS_TEMP      = ['Alerta en curso','Alerta anticipada','Alerta pasada','Actualización o cierre','Informe'];

// ── Mapa usuario X → fuente + tipo_fuente ────────────────────────────────────
const FUENTES_MAPA = {
  transito_bga:          { fuente: 'Secretaría de Tránsito de Bucaramanga', tipo_fuente: 'Tránsito/Movilidad' },
  enteratecali:          { fuente: 'Entérate Cali',                         tipo_fuente: 'Medio' },
  gobiernobta:           { fuente: 'Secretaría de Gobierno de Bogotá',      tipo_fuente: 'Autoridad local' },
  vanguardiacom:         { fuente: 'Vanguardia',                            tipo_fuente: 'Medio' },
  alertabogota:          { fuente: 'Alerta Bogotá FM',                      tipo_fuente: 'Medio' },
  movilidad_med:         { fuente: 'Secretaría de Tránsito de Medellín',    tipo_fuente: 'Tránsito/Movilidad' },
  movilidadcali:         { fuente: 'Secretaría de Tránsito de Cali',        tipo_fuente: 'Tránsito/Movilidad' },
  bogotatransito:        { fuente: 'Secretaría de Tránsito de Bogotá',      tipo_fuente: 'Tránsito/Movilidad' },
  transmilenio:          { fuente: 'Transmilenio',                          tipo_fuente: 'Transporte masivo' },
  ficogutierrez:         { fuente: 'Federico Gutiérrez',                    tipo_fuente: 'Autoridad local' },
  policiamedellin:       { fuente: 'Policía Metropolitana del Valle de Aburrá', tipo_fuente: 'Policía' },
  carlosfgalan:          { fuente: 'Carlos Fernando Galán',                 tipo_fuente: 'Autoridad local' },
  metrodemedellin:       { fuente: 'Metro de Medellín',                     tipo_fuente: 'Transporte masivo' },
  policiabogota:         { fuente: 'Policía Metropolitana de Bogotá',       tipo_fuente: 'Policía' },
  gobiernocali:          { fuente: 'Secretaría de Gobierno de Cali',        tipo_fuente: 'Autoridad local' },
  alejoeder:             { fuente: 'Álvaro Alejandro Eder',                 tipo_fuente: 'Autoridad local' },
  metrocali:             { fuente: 'Mio',                                   tipo_fuente: 'Transporte masivo' },
  seguridadbog:          { fuente: 'Secretaría de Seguridad de Bogotá',     tipo_fuente: 'Autoridad local' },
  seguridadcali:         { fuente: 'Secretaría de Seguridad de Cali',       tipo_fuente: 'Autoridad local' },
  metrolinea:            { fuente: 'Metrolínea',                            tipo_fuente: 'Transporte masivo' },
  seguridadmed:          { fuente: 'Secretaría de Seguridad de Medellín',   tipo_fuente: 'Autoridad local' },
  policiabga:            { fuente: 'Policía Metropolitana de Bucaramanga',  tipo_fuente: 'Policía' },
  policiacali:           { fuente: 'Policía Metropolitana de Cali',         tipo_fuente: 'Policía' },
  policiavallaburrá:     { fuente: 'Policía Metropolitana del Valle de Aburrá', tipo_fuente: 'Policía' },
  radiotiepmomed:        { fuente: 'RadioTiempo Medellín',                  tipo_fuente: 'Medio' },
  radiotiempomed:        { fuente: 'RadioTiempo Medellín',                  tipo_fuente: 'Medio' },
};

// ── Heurística de pre-filtro ──────────────────────────────────────────────────
const KW_POSITIVOS = [
  /captur|deteni|aprehendi|incaut/i,
  /hurto|robo|robad|atracad|rapona|rapon/i,
  /accidente|choque|volcamiento|atropell/i,
  /bloque|obstruc|trancón|tranco|congestión|congesti/i,
  /cierre|cerrad|restric/i,
  /operativo|requisa|control/i,
  /herido|muerto|homicid|lesion|disparo|balacera/i,
  /paro|huelga|protesta|marcha|manifestaci|disturbio/i,
  /derrumbe|deslizam/i,
  /incendi/i,
  /semáforo|semaforo|falla/i,
  /desviaci|desvio|desvío/i,
  /alerta|emergenci/i,
  /suspens/i,
  /toque de queda/i,
  /sismo|temblor/i,
  /evacuaci/i,
  /atentad|explosin|explosi|bomba/i,
  /pico y placa/i,
  /secuestr/i,
  /masacre/i,
  /pandilla|banda|delincuente/i,
];
const KW_NEGATIVOS = [
  /fútbol|futbol|mundial|selección|seleccion|partido|gol\b|cancha/i,
  /cumpleaños|feliz día|feliz navidad|feliz año/i,
  /promo|descuento|oferta especial|gratis\b/i,
  /\\bRT @/i,
  /concurso|ganador|premio/i,
  /síguenos|siguenos|instagram|facebook|youtube\.com\/(?!watch)/i,
];

function esRelevante(texto) {
  if (!texto) return false;
  if (KW_NEGATIVOS.some(re => re.test(texto))) return false;
  return KW_POSITIVOS.some(re => re.test(texto));
}

// ── Generación de ID (sha256 del tweet_id → primeros 8 hex) ─────────────────
import { createHash } from 'crypto';
function genId(tweet_id) {
  return createHash('sha256').update(String(tweet_id)).digest('hex').slice(0, 8);
}

// ── Normalizar ciudad ────────────────────────────────────────────────────────
const CIUDAD_MAP = { 'Bogotá': 'Bogotá', 'Medellín': 'Medellín', 'Cali': 'Cali', 'Bucaramanga': 'Bucaramanga' };

// ── Prompt de clasificación ───────────────────────────────────────────────────
function buildPrompt(tweets) {
  return `Eres un clasificador de alertas de seguridad urbana para un demo de inteligencia de seguridad en Colombia. \
Clasifica cada tweet de la lista y devuelve un array JSON. Si un tweet NO es una alerta de seguridad/movilidad relevante \
(es decir, es contenido editorial, deportivo, promocional, etc.), devuelve null para ese elemento.

Taxonomía:
- familia: ${JSON.stringify(FAMILIAS)}
- clase: ${JSON.stringify(CLASES)}
- subtipos (array, puede estar vacío): ${JSON.stringify(SUBTIPOS)}
- prioridad: ${JSON.stringify(PRIORIDADES)}
  * Alta = incidente activo con impacto inmediato en movilidad/seguridad
  * Media = alerta en desarrollo o moderada
  * Baja = informativa, operativo rutinario, medida programada
- estado_temporal: ${JSON.stringify(ESTADOS_TEMP)}
  * "Alerta en curso" = el hecho ocurre ahora
  * "Alerta anticipada" = se anuncia con anticipación
  * "Alerta pasada" = reporte de lo que ocurrió
  * "Actualización o cierre" = actualiza una alerta anterior
  * "Informe" = estadísticas o balance

Tweets a clasificar (cada uno tiene índice, ciudad y texto):
${tweets.map((t, i) => `[${i}] ${t.ciudad}: ${t.texto}`).join('\n---\n')}

Responde SOLO con un array JSON de ${tweets.length} elementos. \
Cada elemento es null (si no es alerta relevante) o un objeto con exactamente estas claves: \
familia, clase, subtipos, prioridad, estado_temporal.
Ejemplo de elemento válido: {"familia":"Afectación vial","clase":"Obstrucción de vías","subtipos":["Bloqueo"],"prioridad":"Alta","estado_temporal":"Alerta en curso"}`;
}

// ── Main ─────────────────────────────────────────────────────────────────────
const xlsx = require('xlsx');

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error('Uso: node scripts/convert_xlsx_alertas.mjs data/incoming/<archivo.xlsx>');
    process.exit(1);
  }
  const inPath = resolve(arg);
  const outName = basename(arg).replace(/\.xlsx$/i, '') + '_convertido.json';
  const outPath = resolve('data/incoming', outName);

  // ── Leer xlsx ──────────────────────────────────────────────────────────────
  console.log('Leyendo xlsx...');
  const wb = xlsx.readFile(inPath);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = xlsx.utils.sheet_to_json(ws, { header: 1 });
  const h = rows[0];
  const data = rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
  console.log(`  ${data.length} filas leídas`);

  // ── Descartar ya clasificados ──────────────────────────────────────────────
  const base = JSON.parse(readFileSync(ALERTAS_PATH, 'utf8'));
  const idsExistentes = new Set(
    base.alertas.map(a => a.enlace?.match(/\/status\/(\d+)/)?.[1]).filter(Boolean)
  );
  const nuevos = data.filter(r => !idsExistentes.has(String(r.tweet_id)));
  console.log(`  ${nuevos.length} tweets nuevos (descartados ${data.length - nuevos.length} ya en alertas.json)`);

  // ── Pre-filtro heurístico ──────────────────────────────────────────────────
  const candidatos = nuevos.filter(r => esRelevante(r.texto));
  console.log(`  ${candidatos.length} candidatos tras filtro heurístico`);

  // ── Cargar caché de clasificaciones previas ────────────────────────────────
  let cache = {};
  if (existsSync(CACHE_PATH)) {
    try { cache = JSON.parse(readFileSync(CACHE_PATH, 'utf8')); } catch {}
  }
  const cachePrev = Object.keys(cache).length;
  console.log(`  ${cachePrev} resultados en caché`);

  // ── Clasificar con Claude ──────────────────────────────────────────────────
  const client = new Anthropic({ apiKey: readFileSync('.env.local', 'utf8').match(/ANTHROPIC_API_KEY=(.+)/)?.[1]?.trim() });

  const sinCache = candidatos.filter(r => !(String(r.tweet_id) in cache));
  console.log(`\nClasificando ${sinCache.length} tweets con Claude claude-haiku-4-5 (lotes de ${LOTE})...`);

  let loteN = 0;
  for (let i = 0; i < sinCache.length; i += LOTE) {
    const lote = sinCache.slice(i, i + LOTE);
    loteN++;
    process.stdout.write(`\r  Lote ${loteN}/${Math.ceil(sinCache.length/LOTE)} (${i+lote.length}/${sinCache.length} tweets)...`);

    try {
      const resp = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 2048,
        messages: [{ role: 'user', content: buildPrompt(lote.map(r => ({ ciudad: r.ciudad, texto: r.texto }))) }],
      });
      const raw = resp.content[0]?.text?.trim() || '[]';
      // Extraer JSON del bloque de código si está envuelto
      const jsonStr = raw.replace(/^```json\s*/,'').replace(/\s*```$/,'').replace(/^```\s*/,'');
      let clasificaciones;
      try { clasificaciones = JSON.parse(jsonStr); } catch { clasificaciones = Array(lote.length).fill(null); }

      lote.forEach((r, j) => {
        cache[String(r.tweet_id)] = Array.isArray(clasificaciones) ? (clasificaciones[j] ?? null) : null;
      });
    } catch (err) {
      lote.forEach(r => { cache[String(r.tweet_id)] = null; });
      process.stderr.write(`\n  Error en lote ${loteN}: ${err.message}\n`);
    }

    // Guardar caché cada 10 lotes
    if (loteN % 10 === 0) writeFileSync(CACHE_PATH, JSON.stringify(cache));
  }
  writeFileSync(CACHE_PATH, JSON.stringify(cache));
  process.stdout.write('\n');

  // ── Construir alertas ─────────────────────────────────────────────────────
  const alertas = [];
  let omitidas = 0;
  for (const r of candidatos) {
    const clas = cache[String(r.tweet_id)];
    if (!clas) { omitidas++; continue; }

    // Fecha ISO desde fecha_hora_utc (ya es UTC) o local
    const fechaRaw = r.fecha_hora_utc || r.fecha_hora_local || '';
    const fecha = fechaRaw.replace(' ', 'T');

    // Fuente desde mapa de usuarios (usuario del url)
    const usuario = r.url?.match(/x\.com\/([^\/]+)\//)?.[1]?.toLowerCase();
    const fuenteInfo = FUENTES_MAPA[usuario] || { fuente: r.autor_nombre || r.cuenta, tipo_fuente: 'Medio' };

    const id = genId(r.tweet_id);
    alertas.push({
      id,
      ciudad: CIUDAD_MAP[r.ciudad] ?? r.ciudad,
      fecha,
      fuente: fuenteInfo.fuente,
      tipo_fuente: fuenteInfo.tipo_fuente,
      familia: clas.familia,
      clase: clas.clase,
      subtipos: Array.isArray(clas.subtipos) ? clas.subtipos : [],
      prioridad: clas.prioridad,
      estado_temporal: clas.estado_temporal,
      ubicacion: null,
      texto: r.texto || null,
      enlace: r.url,
      publicaciones_del_evento: 1,
      leida: false,
    });
  }

  // ── Estadísticas ──────────────────────────────────────────────────────────
  const porCiudad = {};
  alertas.forEach(a => { porCiudad[a.ciudad] = (porCiudad[a.ciudad] || 0) + 1; });

  const porFamilia = {};
  alertas.forEach(a => { porFamilia[a.familia] = (porFamilia[a.familia] || 0) + 1; });

  const fechas = alertas.map(a => a.fecha).sort();
  const desde = fechas[0]?.slice(0,10) ?? '—';
  const hasta = fechas[fechas.length-1]?.slice(0,10) ?? '—';

  console.log('\n=== Resumen de conversión ===');
  console.log(`Tweets en xlsx:            ${data.length}`);
  console.log(`Ya en alertas.json:        ${data.length - nuevos.length}`);
  console.log(`Tweets nuevos:             ${nuevos.length}`);
  console.log(`Candidatos (heurística):   ${candidatos.length}`);
  console.log(`Alertas clasificadas:      ${alertas.length}`);
  console.log(`Omitidas (no relevantes):  ${omitidas}`);
  console.log(`Rango: ${desde} → ${hasta}`);
  console.log('\nPor ciudad:');
  Object.entries(porCiudad).sort((a,b)=>b[1]-a[1]).forEach(([k,v]) => console.log(`  ${v.toString().padStart(5)}  ${k}`));
  console.log('\nPor familia:');
  Object.entries(porFamilia).sort((a,b)=>b[1]-a[1]).forEach(([k,v]) => console.log(`  ${v.toString().padStart(5)}  ${k}`));

  // ── Cambios respecto al esquema original ─────────────────────────────────
  console.log('\n=== Cambios de esquema aplicados ===');
  console.log('  tweet_id         → id (sha256[:8] del tweet_id)');
  console.log('  url              → enlace');
  console.log('  fecha_hora_utc   → fecha (formato ISO 8601)');
  console.log('  usuario/url      → fuente + tipo_fuente (mapa de cuentas conocidas)');
  console.log('  ciudad           → ciudad (normalizada)');
  console.log('  texto            → texto');
  console.log('  [Claude]         → familia, clase, subtipos, prioridad, estado_temporal');
  console.log('  ubicacion        → null (se geocodifica en paso posterior)');
  console.log('  Columnas xlsx no mapeadas: likes, retweets, respuestas, citas, vistas,');
  console.log('    guardados, idioma, seguidores, verificado, autor_nombre, tipo');

  // ── Escribir salida ───────────────────────────────────────────────────────
  const salida = { alertas };
  writeFileSync(outPath, JSON.stringify(salida));
  console.log(`\nEscrito: ${outPath} (${alertas.length} alertas)`);
  console.log('Siguiente paso: node scripts/merge_alertas.mjs ' + outPath);
}

main().catch(e => { console.error(e); process.exit(1); });
