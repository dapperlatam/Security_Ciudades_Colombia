// js/core/notificaciones.js — Lógica pura de notificaciones (sin DOM)

const LS_KEY = 'ds.prefs';

const PRIO = { Alta: 3, Media: 2, Baja: 1 };

export function defaultPrefs() {
  return {
    ciudades: ['bogota', 'medellin'],
    zonas: [],
    tipos: {
      familias: ['orden público', 'hechos delictivos'],
      clases: ['obstrucción de vías'],
    },
    prioridad_minima: 'Alta',
    palabras_clave: ['conductor', 'plataforma', 'bloqueo'],
    canales: { app: true, correo: false, whatsapp: false, webhook: true },
    frecuencia: 'tiempo_real',
    hora_resumen: '08:00',
    silencio_desde: '22:00',
    silencio_hasta: '06:00',
    simulacion_pausada: false,
    notif_leidas: [],
  };
}

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return defaultPrefs();
    const stored = JSON.parse(raw);
    const def = defaultPrefs();
    // Deep merge: stored overrides defaults, nested objects merged
    return {
      ...def,
      ...stored,
      tipos: { ...def.tipos, ...(stored.tipos || {}) },
      canales: { ...def.canales, ...(stored.canales || {}) },
      notif_leidas: Array.isArray(stored.notif_leidas) ? stored.notif_leidas : [],
      zonas: Array.isArray(stored.zonas) ? stored.zonas : [],
      palabras_clave: Array.isArray(stored.palabras_clave) ? stored.palabras_clave : def.palabras_clave,
    };
  } catch {
    return defaultPrefs();
  }
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function matchAlert(a, prefs, cityByAlert) {
  // Ciudad
  const cityId = cityByAlert[a.ciudad]?.id;
  if (!prefs.ciudades.includes(cityId)) return false;

  // Prioridad
  const aPrio = PRIO[a.prioridad] || 0;
  const minPrio = PRIO[prefs.prioridad_minima] || 1;
  if (aPrio < minPrio) return false;

  // Tipos (familias y clases)
  const hasFamilias = prefs.tipos.familias && prefs.tipos.familias.length > 0;
  const hasClases = prefs.tipos.clases && prefs.tipos.clases.length > 0;
  if (hasFamilias || hasClases) {
    const famMatch = hasFamilias && prefs.tipos.familias.includes((a.familia || '').toLowerCase());
    const claMatch = hasClases && prefs.tipos.clases.includes((a.clase || '').toLowerCase());
    if (!famMatch && !claMatch) return false;
  }

  // Zonas: busca en ubicacion y en texto del tweet
  if (prefs.zonas && prefs.zonas.length > 0) {
    const ub = (a.ubicacion || '').toLowerCase();
    const txt = (a.texto || '').toLowerCase();
    const hasZone = prefs.zonas.some(z => {
      const zl = z.toLowerCase();
      return ub.includes(zl) || txt.includes(zl);
    });
    if (!hasZone) return false;
  }

  // Palabras clave
  if (prefs.palabras_clave && prefs.palabras_clave.length > 0) {
    const txt = (a.texto || '').toLowerCase();
    const hasKw = prefs.palabras_clave.some(kw => txt.includes(kw.toLowerCase()));
    if (!hasKw) return false;
  }

  return true;
}

export function getMatchingAlerts(alertas, prefs, REF, cityByAlert, days = 7) {
  const since = new Date(REF.getTime() - days * 864e5);
  return alertas
    .filter(a => a._t >= since && a._t <= REF && matchAlert(a, prefs, cityByAlert))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export function groupByDay(alertas) {
  const map = new Map();
  for (const a of alertas) {
    const day = a.fecha.slice(0, 10);
    if (!map.has(day)) map.set(day, []);
    map.get(day).push(a);
  }
  // Map is insertion-ordered; alertas are sorted desc so days appear newest first
  return [...map.entries()];
}

export function countByDay(alertas, REF, days = 7) {
  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(REF.getTime() - i * 864e5);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const count = alertas.filter(a => a.fecha.startsWith(key)).length;
    result.push({ key, count });
  }
  return result;
}
