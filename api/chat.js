// api/chat.js — Función serverless Vercel para el asistente Dapper Security
// Usa el SDK oficial de Anthropic con tool use sobre los datos preprocesados.

import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');

// ── Datos (cargados una vez, compartidos entre invocaciones tibias) ─────────
let _cache = null;

function loadData() {
  if (_cache) return _cache;
  const alertasRaw = JSON.parse(readFileSync(join(DATA, 'alertas.json'), 'utf8'));
  const alertasGeo = JSON.parse(readFileSync(join(DATA, 'alertas_geo.json'), 'utf8'));
  const fuentes    = JSON.parse(readFileSync(join(DATA, 'fuentes.json'), 'utf8'));
  const ciudades   = JSON.parse(readFileSync(join(DATA, 'ciudades.json'), 'utf8'));
  const delitos    = {
    bogota:      JSON.parse(readFileSync(join(DATA, 'delitos', 'bogota.json'),      'utf8')),
    medellin:    JSON.parse(readFileSync(join(DATA, 'delitos', 'medellin.json'),    'utf8')),
    cali:        JSON.parse(readFileSync(join(DATA, 'delitos', 'cali.json'),        'utf8')),
    bucaramanga: JSON.parse(readFileSync(join(DATA, 'delitos', 'bucaramanga.json'), 'utf8')),
  };

  // Fecha de referencia: alerta más reciente
  const sorted = [...alertasRaw.alertas].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const REF = new Date(sorted[0].fecha);

  // Anotar estado_mostrado y vigente en cada alerta
  alertasRaw.alertas.forEach(a => {
    const horas = (REF - new Date(a.fecha)) / 3_600_000;
    if (a.estado_temporal === 'Alerta en curso') {
      a.vigente = horas <= 24;
      a.estado_mostrado = a.vigente ? 'Alerta en curso' : 'Alerta pasada';
    } else if (a.estado_temporal === 'Alerta anticipada') {
      a.vigente = horas <= 72;
      a.estado_mostrado = a.vigente ? 'Alerta anticipada' : 'Alerta pasada';
    } else {
      a.vigente = false;
      a.estado_mostrado = a.estado_temporal;
    }
    // Adjuntar geo si existe
    const geo = alertasGeo[a.id];
    if (geo) { a._zona_cod = geo.zona_cod; a._zona_nombre = geo.zona_nombre; }
  });

  _cache = { alertas: alertasRaw.alertas, alertasGeo, fuentes, ciudades, delitos, REF, meta: alertasRaw.meta };
  return _cache;
}

// ── Mapa ciudad nombre_en_alertas → id ──────────────────────────────────────
const CIUDAD_ID = {
  'Bogotá': 'bogota', 'Medellín': 'medellin', 'Cali': 'cali', 'Bucaramanga': 'bucaramanga',
};
const CIUDAD_NAME = { bogota: 'Bogotá', medellin: 'Medellín', cali: 'Cali', bucaramanga: 'Bucaramanga' };

// ── Filtrado de alertas ──────────────────────────────────────────────────────
function filterAlertas(alertas, { ciudad, zona, desde, hasta, familia, clase, subtipo, prioridad, solo_vigentes, texto } = {}) {
  return alertas.filter(a => {
    if (ciudad && a.ciudad.toLowerCase() !== ciudad.toLowerCase()) return false;
    if (desde && a.fecha.slice(0, 10) < desde) return false;
    if (hasta && a.fecha.slice(0, 10) > hasta) return false;
    if (familia && a.familia.toLowerCase() !== familia.toLowerCase()) return false;
    if (clase && a.clase.toLowerCase() !== clase.toLowerCase()) return false;
    if (subtipo && !(a.subtipos || []).some(s => s.toLowerCase().includes(subtipo.toLowerCase()))) return false;
    if (prioridad && a.prioridad.toLowerCase() !== prioridad.toLowerCase()) return false;
    if (solo_vigentes && !a.vigente) return false;
    if (zona) {
      const zl = zona.toLowerCase();
      const inUbicacion = a.ubicacion && a.ubicacion.toLowerCase().includes(zl);
      const inZonaNombre = a._zona_nombre && a._zona_nombre.toLowerCase().includes(zl);
      if (!inUbicacion && !inZonaNombre) return false;
    }
    if (texto) {
      const tl = texto.toLowerCase();
      if (!(a.texto || '').toLowerCase().includes(tl) && !(a.fuente || '').toLowerCase().includes(tl)) return false;
    }
    return true;
  });
}

function alertaCompacta(a) {
  return {
    id: a.id,
    ciudad: a.ciudad,
    zona: a._zona_nombre || null,
    fecha: a.fecha,
    fuente: a.fuente,
    familia: a.familia,
    clase: a.clase,
    subtipos: a.subtipos,
    prioridad: a.prioridad,
    estado_mostrado: a.estado_mostrado,
    ubicacion: a.ubicacion,
    texto: (a.texto || '').slice(0, 280),
    enlace: a.enlace,
  };
}

// ── Implementación de herramientas ───────────────────────────────────────────
function toolBuscarAlertas(input, { alertas }) {
  const { limite = 20, ...filtros } = input;
  const found = filterAlertas(alertas, filtros);
  const lim = Math.min(limite, 40);
  return { total: found.length, alertas: found.slice(0, lim).map(alertaCompacta) };
}

function toolContarAlertas(input, { alertas }) {
  const { agrupar_por, ...filtros } = input;
  const found = filterAlertas(alertas, filtros);
  if (!agrupar_por) return { total: found.length };

  const counts = {};
  found.forEach(a => {
    let key;
    switch (agrupar_por) {
      case 'ciudad':  key = a.ciudad; break;
      case 'zona':    key = a._zona_nombre || 'Sin zona'; break;
      case 'familia': key = a.familia; break;
      case 'clase':   key = a.clase; break;
      case 'subtipo': (a.subtipos || ['Sin subtipo']).forEach(s => { counts[s] = (counts[s] || 0) + 1; }); return;
      case 'dia':     key = a.fecha.slice(0, 10); break;
      case 'hora':    key = `${a.fecha.slice(11, 13)}h`; break;
      case 'fuente':  key = a.fuente; break;
      default:        key = 'otro';
    }
    counts[key] = (counts[key] || 0) + 1;
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return { total: found.length, agrupar_por, conteo: Object.fromEntries(sorted) };
}

function toolEstadisticasDelitos(input, { delitos }) {
  const { ciudad, delito, desde, hasta, por = 'mes' } = input;
  const cid = CIUDAD_ID[ciudad] || ciudad?.toLowerCase();
  const D = delitos[cid];
  if (!D || !D.serie_mensual) {
    return { error: `No hay datos de delitos para ${ciudad}.` };
  }
  const delitos_ok = ['hurto_vehiculos', 'hurto_motos', 'extorsion'];
  const dk = delito?.toLowerCase().replace(/\s+/g, '_').replace('é','e');
  if (delito && !delitos_ok.includes(dk)) {
    return { error: `Delito no reconocido. Use: ${delitos_ok.join(', ')}` };
  }
  const delitos_a_usar = dk ? [dk] : delitos_ok;

  if (por === 'mes') {
    const meses = D.meta.meses_disponibles.filter(m => (!desde || m >= desde) && (!hasta || m <= hasta));
    const serie = {};
    delitos_a_usar.forEach(d => {
      serie[d] = Object.fromEntries(meses.map(m => [m, D.serie_mensual[d]?.[m] ?? null]));
    });
    return { ciudad, delitos: delitos_a_usar, por: 'mes', meses, serie };
  }

  if (por === 'zona') {
    if (!D.localidades) return { error: `No hay datos por zona para ${ciudad}.` };
    const result = {};
    Object.entries(D.localidades).forEach(([cod, loc]) => {
      const totales = {};
      delitos_a_usar.forEach(d => {
        const casos = loc.casos?.[d] || {};
        totales[d] = Object.entries(casos)
          .filter(([m]) => (!desde || m >= desde) && (!hasta || m <= hasta))
          .reduce((s, [, v]) => s + v, 0);
      });
      result[loc.nombre] = { cod: parseInt(cod), ...totales };
    });
    const sorted = Object.entries(result).sort((a, b) => {
      const ak = delitos_a_usar.reduce((s, d) => s + (a[1][d] || 0), 0);
      const bk = delitos_a_usar.reduce((s, d) => s + (b[1][d] || 0), 0);
      return bk - ak;
    });
    return { ciudad, delitos: delitos_a_usar, por: 'zona', desde, hasta, zonas: Object.fromEntries(sorted) };
  }
  return { error: 'por debe ser "mes" o "zona"' };
}

function toolResumenZona(input, { alertas, delitos, REF }) {
  const { ciudad, zona } = input;
  const cid = CIUDAD_ID[ciudad] || ciudad?.toLowerCase();
  const D = delitos[cid];

  // Alertas recientes (últimos 30 días)
  const desde30 = new Date(REF.getTime() - 30 * 24 * 3600_000);
  const alertasZona = alertas.filter(a => {
    if (CIUDAD_ID[a.ciudad] !== cid) return false;
    const zl = zona.toLowerCase();
    return (a._zona_nombre && a._zona_nombre.toLowerCase().includes(zl)) ||
           (a.ubicacion && a.ubicacion.toLowerCase().includes(zl));
  });
  const recientes = alertasZona.filter(a => new Date(a.fecha) >= desde30).map(alertaCompacta).slice(0, 10);

  // Delitos (últimos 3 meses disponibles)
  let delitosSummary = null;
  if (D && D.localidades) {
    const last3 = D.meta.meses_disponibles.slice(-3);
    // Encontrar localidad/comuna que coincida con la zona
    const locEntry = Object.entries(D.localidades).find(([, loc]) =>
      loc.nombre.toLowerCase().includes(zona.toLowerCase())
    );
    if (locEntry) {
      const [cod, loc] = locEntry;
      const totales = {};
      ['hurto_vehiculos', 'hurto_motos', 'extorsion'].forEach(d => {
        totales[d] = last3.reduce((s, m) => s + (loc.casos?.[d]?.[m] || 0), 0);
      });
      delitosSummary = { zona: loc.nombre, cod: parseInt(cod), meses: last3, casos: totales };
    }
  }

  // Índice de riesgo básico (peso de alertas por prioridad en ventana de 7 días)
  const PRIO_W = { Alta: 3, Media: 2, Baja: 1 };
  const desde7 = new Date(REF.getTime() - 7 * 24 * 3600_000);
  const peso7d = alertasZona
    .filter(a => new Date(a.fecha) >= desde7)
    .reduce((s, a) => s + (PRIO_W[a.prioridad] || 1), 0);

  return {
    ciudad, zona,
    alertas_30d: alertasZona.length,
    alertas_7d: alertasZona.filter(a => new Date(a.fecha) >= desde7).length,
    peso_alertas_7d: peso7d,
    vigentes: alertasZona.filter(a => a.vigente).length,
    alertas_recientes: recientes,
    delitos: delitosSummary,
    nota: !D?.localidades ? 'No hay datos estadísticos de delitos por zona para esta ciudad.' : null,
  };
}

function toolListarFuentes(input, { fuentes }) {
  const { ciudad } = input;
  let lista = fuentes.fuentes;
  if (ciudad) {
    const cid = CIUDAD_ID[ciudad] || ciudad?.toLowerCase();
    lista = lista.filter(f => f.ciudad === cid);
  }
  return {
    total: lista.length,
    fuentes: lista.map(f => ({
      nombre: f.nombre || f.entidad,
      ciudad: CIUDAD_NAME[f.ciudad] || f.ciudad,
      tipo: f.tipo,
      url: f.url,
      usado_en: f.usada_en,
    })),
  };
}

// ── Definición de herramientas para Anthropic ────────────────────────────────
const TOOLS = [
  {
    name: 'buscar_alertas',
    description: 'Busca alertas en el sistema con filtros. Devuelve fichas compactas de alertas. Usa esto para listar alertas específicas, encontrar eventos en una zona, o responder preguntas sobre incidentes concretos.',
    input_schema: {
      type: 'object',
      properties: {
        ciudad:        { type: 'string', description: 'Nombre de la ciudad: Bogotá, Medellín, Cali, Bucaramanga' },
        zona:          { type: 'string', description: 'Nombre de zona, localidad o comuna (búsqueda parcial)' },
        desde:         { type: 'string', description: 'Fecha inicio AAAA-MM-DD' },
        hasta:         { type: 'string', description: 'Fecha fin AAAA-MM-DD' },
        familia:       { type: 'string', description: 'Familia de alerta: "Orden público", "Medidas y control", "Hechos delictivos", "Afectación vial"' },
        clase:         { type: 'string', description: 'Clase dentro de la familia' },
        subtipo:       { type: 'string', description: 'Subtipo de alerta (búsqueda parcial)' },
        prioridad:     { type: 'string', enum: ['Alta', 'Media', 'Baja'], description: 'Prioridad de la alerta' },
        solo_vigentes: { type: 'boolean', description: 'Si true, solo alertas vigentes al momento de referencia' },
        texto:         { type: 'string', description: 'Texto a buscar en el contenido de las alertas' },
        limite:        { type: 'integer', description: 'Máximo de resultados, entre 1 y 40', minimum: 1, maximum: 40 },
      },
    },
  },
  {
    name: 'contar_alertas',
    description: 'Cuenta alertas con los mismos filtros que buscar_alertas y opcionalmente las agrupa. Útil para estadísticas: cuántas alertas por zona, por familia, por día, etc.',
    input_schema: {
      type: 'object',
      properties: {
        ciudad:        { type: 'string' },
        zona:          { type: 'string' },
        desde:         { type: 'string' },
        hasta:         { type: 'string' },
        familia:       { type: 'string' },
        clase:         { type: 'string' },
        subtipo:       { type: 'string' },
        prioridad:     { type: 'string', enum: ['Alta', 'Media', 'Baja'] },
        solo_vigentes: { type: 'boolean' },
        texto:         { type: 'string' },
        agrupar_por:   { type: 'string', enum: ['ciudad', 'zona', 'familia', 'clase', 'subtipo', 'dia', 'hora', 'fuente'], description: 'Agrupar el conteo por esta dimensión' },
      },
    },
  },
  {
    name: 'estadisticas_delitos',
    description: 'Obtiene estadísticas de delitos (hurto de vehículos, hurto de motos, extorsión) por mes o por zona. Los datos por zona (localidad/comuna) solo están disponibles para Bogotá y Medellín.',
    input_schema: {
      type: 'object',
      required: ['ciudad'],
      properties: {
        ciudad: { type: 'string', description: 'Ciudad: Bogotá o Medellín' },
        delito: { type: 'string', enum: ['hurto_vehiculos', 'hurto_motos', 'extorsion'], description: 'Si se omite, devuelve los tres delitos' },
        desde:  { type: 'string', description: 'Mes inicio AAAA-MM' },
        hasta:  { type: 'string', description: 'Mes fin AAAA-MM' },
        por:    { type: 'string', enum: ['mes', 'zona'], description: 'Dimensión de agregación' },
      },
    },
  },
  {
    name: 'resumen_zona',
    description: 'Resumen de riesgo de una zona específica: alertas recientes, delitos de los últimos 3 meses y peso de alertas como proxy del riesgo. Mejor para preguntas como "¿qué está pasando en El Poblado?".',
    input_schema: {
      type: 'object',
      required: ['ciudad', 'zona'],
      properties: {
        ciudad: { type: 'string', description: 'Ciudad' },
        zona:   { type: 'string', description: 'Nombre de la localidad o comuna' },
      },
    },
  },
  {
    name: 'listar_fuentes',
    description: 'Lista las fuentes de datos del sistema (cuentas de X, fuentes estadísticas).',
    input_schema: {
      type: 'object',
      properties: {
        ciudad: { type: 'string', description: 'Filtrar por ciudad (opcional)' },
      },
    },
  },
];

// ── Dispatcher de herramientas ────────────────────────────────────────────────
function runTool(name, input, data) {
  switch (name) {
    case 'buscar_alertas':     return toolBuscarAlertas(input, data);
    case 'contar_alertas':     return toolContarAlertas(input, data);
    case 'estadisticas_delitos': return toolEstadisticasDelitos(input, data);
    case 'resumen_zona':       return toolResumenZona(input, data);
    case 'listar_fuentes':     return toolListarFuentes(input, data);
    default: return { error: `Herramienta desconocida: ${name}` };
  }
}

// Nombre legible de cada herramienta para mostrar en el frontend
const TOOL_STEP_LABEL = {
  buscar_alertas:       { es: 'Buscando alertas',          en: 'Searching alerts' },
  contar_alertas:       { es: 'Contando alertas',           en: 'Counting alerts' },
  estadisticas_delitos: { es: 'Consultando estadísticas',   en: 'Fetching statistics' },
  resumen_zona:         { es: 'Analizando zona',            en: 'Analyzing zone' },
  listar_fuentes:       { es: 'Listando fuentes',           en: 'Listing sources' },
};

// ── Sistema de rate limiting en memoria ─────────────────────────────────────
const ipMap = new Map(); // IP → { count, resetAt }

function checkRate(ip) {
  const now = Date.now();
  const entry = ipMap.get(ip);
  if (!entry || now > entry.resetAt) {
    ipMap.set(ip, { count: 1, resetAt: now + 3_600_000 });
    return true;
  }
  if (entry.count >= 30) return false;
  entry.count++;
  return true;
}

// ── System prompt ─────────────────────────────────────────────────────────────
function buildSystemPrompt(lang, REF, meta) {
  const refStr = REF.toISOString().slice(0, 10);
  if (lang === 'en') {
    return `You are the Dapper Security assistant for the inDrive security and operations team in Colombia. Your job is to answer operational questions about alerts and crime data.

Data reference date: ${refStr}. Alert period covered: ${meta.desde} to ${meta.hasta}.

RULES:
- Answer ONLY based on what the tools return. Never invent figures.
- If data is not available, say so clearly.
- Always cite alerts by their ID in this format: [alerta:ID] — the UI will render them as clickable cards. Example: [alerta:e8caed9e].
- Keep responses short and actionable. Use bullet points for lists.
- Crime statistics by zone (localidad/comuna) are only available for Bogotá and Medellín. Cali and Bucaramanga have monthly crime stats but not by zone.
- When uncertain, use the tools again rather than guessing.
- Respond in English.`;
  }
  return `Eres el asistente de Dapper Security para el equipo de seguridad y operaciones de inDrive en Colombia. Tu función es responder preguntas operativas sobre alertas y datos de delitos.

Fecha de referencia de los datos: ${refStr}. Período de alertas cubierto: ${meta.desde} al ${meta.hasta}.

REGLAS:
- Responde SOLO con lo que devuelven las herramientas. Nunca inventes cifras.
- Si un dato no está disponible, dilo claramente.
- Siempre cita las alertas por su ID con este formato: [alerta:ID] — la interfaz las mostrará como tarjetas clicables. Ejemplo: [alerta:e8caed9e].
- Respuestas cortas y accionables. Usa listas con guion para enumerar.
- Los datos de delitos por zona (localidad/comuna) solo existen para Bogotá y Medellín. Cali y Bucaramanga tienen estadísticas mensuales pero no por zona.
- Si tienes dudas, usa las herramientas nuevamente en lugar de suponer.
- Responde en español.`;
}

// ── Extractor de IDs de alertas citadas ──────────────────────────────────────
function extractAlertIds(text) {
  const ids = [];
  const re = /\[alerta:([a-f0-9]{6,16})\]/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (!ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}

// ── Handler principal ─────────────────────────────────────────────────────────
export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }

  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(503).json({ error: 'El asistente no está disponible en este momento.' });
    return;
  }

  // Rate limit
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
  if (!checkRate(ip)) {
    res.status(429).json({ error: 'Límite de solicitudes alcanzado. Intenta en unos minutos.' });
    return;
  }

  // Parse body
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
  catch { res.status(400).json({ error: 'Solicitud inválida.' }); return; }

  const { messages = [], lang = 'es', contexto = {} } = body || {};

  // Validación básica
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Se requiere al menos un mensaje.' }); return;
  }
  if (messages.length > 10) {
    res.status(400).json({ error: 'El historial máximo es de 10 mensajes.' }); return;
  }
  const lastMsg = messages[messages.length - 1];
  if (!lastMsg?.content || typeof lastMsg.content !== 'string') {
    res.status(400).json({ error: 'Mensaje inválido.' }); return;
  }
  if (lastMsg.content.length > 1000) {
    res.status(400).json({ error: 'La pregunta no puede superar 1000 caracteres.' }); return;
  }

  // Cargar datos
  let data;
  try { data = loadData(); }
  catch (e) {
    console.error('Error loading data:', e);
    res.status(500).json({ error: 'El asistente no está disponible en este momento.' }); return;
  }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = process.env.CLAUDE_MODEL || 'claude-haiku-4-5-20251001';

  const system = buildSystemPrompt(lang, data.REF, data.meta);

  // Enriquecer el prompt con contexto de la vista actual
  const ctxNote = contexto.ciudad
    ? `\n\n[Context: user is viewing ${contexto.vista || 'monitor'} for ${contexto.ciudad}${contexto.zona ? `, zone ${contexto.zona}` : ''}]`
    : '';
  const msgsToSend = [...messages];
  if (ctxNote && msgsToSend.length > 0 && msgsToSend[msgsToSend.length - 1].role === 'user') {
    msgsToSend[msgsToSend.length - 1] = {
      ...msgsToSend[msgsToSend.length - 1],
      content: msgsToSend[msgsToSend.length - 1].content + ctxNote,
    };
  }

  // Bucle agéntico (máximo 6 vueltas)
  const pasos = [];
  let respuestaFinal = '';
  let iterMessages = msgsToSend.map(m => ({ role: m.role, content: m.content }));

  try {
    for (let iter = 0; iter < 6; iter++) {
      const response = await client.messages.create({
        model,
        max_tokens: 1500,
        system,
        tools: TOOLS,
        messages: iterMessages,
      });

      // Acumular texto del asistente
      const assistantContent = response.content;
      iterMessages.push({ role: 'assistant', content: assistantContent });

      if (response.stop_reason === 'end_turn') {
        respuestaFinal = assistantContent
          .filter(b => b.type === 'text')
          .map(b => b.text)
          .join('');
        break;
      }

      if (response.stop_reason !== 'tool_use') break;

      // Procesar llamadas a herramientas
      const toolUses = assistantContent.filter(b => b.type === 'tool_use');
      const toolResults = [];

      for (const tu of toolUses) {
        const label = TOOL_STEP_LABEL[tu.name]?.[lang] || tu.name;
        pasos.push({ herramienta: tu.name, label });

        let result;
        try { result = runTool(tu.name, tu.input, data); }
        catch (e) { result = { error: String(e.message) }; }

        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(result),
        });
      }

      iterMessages.push({ role: 'user', content: toolResults });
    }
  } catch (e) {
    console.error('Claude API error:', e);
    const msg = lang === 'en'
      ? 'The assistant is not available at the moment.'
      : 'El asistente no está disponible en este momento.';
    res.status(500).json({ error: msg }); return;
  }

  if (!respuestaFinal) {
    const msg = lang === 'en'
      ? 'No response was generated. Please try again.'
      : 'No se generó respuesta. Intenta de nuevo.';
    res.status(500).json({ error: msg }); return;
  }

  res.status(200).json({
    respuesta: respuestaFinal,
    alertas_citadas: extractAlertIds(respuestaFinal),
    pasos,
  });
}
