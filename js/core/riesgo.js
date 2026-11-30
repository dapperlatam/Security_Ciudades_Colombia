// js/core/riesgo.js — Índice de riesgo relativo por zona (Bogotá y Medellín)

const PRIO_WEIGHT = { Alta: 3, Media: 2, Baja: 1 };
const DELITOS_RIESGO = ['hurto_vehiculos', 'hurto_motos', 'extorsion'];

function percentileRanks(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length <= 1) return values.map(() => 0);
  return values.map(v => {
    const lo = sorted.filter(x => x < v).length;
    return lo / (sorted.length - 1);
  });
}

function nivelFromIndex(idx) {
  if (idx >= 0.75) return 'muy_alto';
  if (idx >= 0.50) return 'alto';
  if (idx >= 0.25) return 'medio';
  return 'bajo';
}

/**
 * Calcula el índice de riesgo por zona para una ciudad.
 * @param {Object} params
 * @param {Object} params.geoFeatures  - FeatureCollection con localidades o comunas
 * @param {Object} params.alertasGeo   - {id: {lat, lon, precision, zona_cod, ...}}
 * @param {Array}  params.alertas      - Alertas de la ciudad
 * @param {Object} params.delitosData  - Datos de delitos de la ciudad
 * @param {number} params.ventanaDias  - Ventana de tiempo para alertas (1, 7 o 30)
 * @param {Date}   params.refDate      - Fecha de referencia
 * @returns {Object} {cod: {index, nivel, crime_sum, crime_pctile, alert_weight, alert_pctile, crime_rank, crime_months, total_zones}}
 */
export function computeRiesgo({ geoFeatures, alertasGeo, alertas, delitosData, ventanaDias, refDate }) {
  const features = geoFeatures.features;
  const urban = features.filter(f => !f.properties.rural);
  const urbCods = urban.map(f => String(f.properties.cod));

  // ── Componente delitos: últimos 3 meses disponibles ─────────────────────
  const availMonths = delitosData.meta?.meses_disponibles || [];
  const last3 = availMonths.slice(-3);
  const localidades = delitosData.localidades || {};

  const crimePerZone = {};
  urbCods.forEach(cod => {
    const loc = localidades[cod];
    if (!loc) { crimePerZone[cod] = 0; return; }
    let sum = 0;
    for (const delito of DELITOS_RIESGO) {
      for (const mes of last3) {
        sum += loc.casos?.[delito]?.[mes] || 0;
      }
    }
    crimePerZone[cod] = sum;
  });

  const crimeValues = urbCods.map(cod => crimePerZone[cod] || 0);
  const crimePctiles = percentileRanks(crimeValues);
  const crimePctileMap = Object.fromEntries(urbCods.map((cod, i) => [cod, crimePctiles[i]]));

  // Ranking de crimen (1 = más delitos)
  const crimeRanked = [...urbCods].sort((a, b) => (crimePerZone[b] || 0) - (crimePerZone[a] || 0));
  const crimeRankMap = Object.fromEntries(crimeRanked.map((cod, i) => [cod, i + 1]));

  // ── Componente alertas: dentro de la ventana ─────────────────────────────
  const ventanaMs = ventanaDias * 24 * 3600 * 1000;
  const sinceDate = new Date(refDate.getTime() - ventanaMs);

  const alertWeightPerZone = {};
  urbCods.forEach(cod => { alertWeightPerZone[cod] = 0; });

  for (const alert of alertas) {
    const geo = alertasGeo[alert.id];
    if (!geo) continue;
    const alertDate = new Date(alert.fecha);
    if (alertDate < sinceDate || alertDate > refDate) continue;
    const cod = String(geo.zona_cod);
    if (!(cod in alertWeightPerZone)) continue;
    const days = (refDate - alertDate) / (24 * 3600 * 1000);
    const decay = Math.exp(-days / 3);
    alertWeightPerZone[cod] += (PRIO_WEIGHT[alert.prioridad] || 1) * decay;
  }

  const alertValues = urbCods.map(cod => alertWeightPerZone[cod] || 0);
  const alertPctiles = percentileRanks(alertValues);
  const alertPctileMap = Object.fromEntries(urbCods.map((cod, i) => [cod, alertPctiles[i]]));

  // ── Índice compuesto ─────────────────────────────────────────────────────
  const result = {};
  urbCods.forEach((cod) => {
    const ci = crimePctileMap[cod] ?? 0;
    const ai = alertPctileMap[cod] ?? 0;
    const index = 0.5 * ci + 0.5 * ai;
    result[cod] = {
      cod,
      crime_sum: crimePerZone[cod] || 0,
      crime_pctile: ci,
      crime_rank: crimeRankMap[cod] || urban.length,
      alert_weight: alertWeightPerZone[cod] || 0,
      alert_pctile: ai,
      index,
      nivel: nivelFromIndex(index),
      crime_months: last3,
      total_zones: urban.length,
    };
  });

  return result;
}

/**
 * Enriquece las features con datos de riesgo para usarlas en MapLibre.
 */
export function enrichGeo(geoFeatures, riesgoData) {
  return {
    ...geoFeatures,
    features: geoFeatures.features.map(f => {
      const cod = String(f.properties.cod);
      const r = riesgoData[cod];
      return {
        ...f,
        properties: {
          ...f.properties,
          risk_nivel: r?.nivel || (f.properties.rural ? 'rural' : 'bajo'),
          risk_index: r?.index || 0,
        },
      };
    }),
  };
}
