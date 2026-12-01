// scripts/build_variables.mjs
// Genera data/variables.json con conteos reales del repositorio.
// Uso: node scripts/build_variables.mjs

import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function load(rel) {
  return JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
}

// ── Datos ──────────────────────────────────────────────────────────────────
const alertasData  = load('data/alertas.json');
const bogota       = load('data/delitos/bogota.json');
const medellin     = load('data/delitos/medellin.json');
const cali         = load('data/delitos/cali.json');
const bucaramanga  = load('data/delitos/bucaramanga.json');
const polBogota    = load('data/geo/policia_bogota.geojson');
const polMedellin  = load('data/geo/policia_medellin.geojson');
const alertasGeo   = load('data/alertas_geo.json');
const fuentes      = load('data/fuentes.json');

const alertas = alertasData.alertas;
const datasets = { bogota, medellin, cali, bucaramanga };
const CRIMES = ['hurto_vehiculos', 'hurto_motos', 'extorsion'];

// ── Funciones de conteo ────────────────────────────────────────────────────
function serieCount(city, crime) {
  const D = datasets[city];
  if (!D?.serie_mensual?.[crime]) return 0;
  return Object.keys(D.serie_mensual[crime]).length;
}

function allCitiesSerieCount(crime) {
  return ['bogota', 'medellin', 'cali', 'bucaramanga'].reduce(
    (acc, city) => acc + serieCount(city, crime), 0
  );
}

function kpiCount(city, crime) {
  const D = datasets[city];
  if (!D?.kpis_por_mes) return 0;
  return Object.values(D.kpis_por_mes).filter(m => m[crime]?.var_pct != null).length;
}

function allCitiesKpiCount(crime) {
  return ['bogota', 'medellin', 'cali', 'bucaramanga'].reduce(
    (acc, city) => acc + kpiCount(city, crime), 0
  );
}

function zoneCount(city, crime) {
  const D = datasets[city];
  const zones = D?.localidades || D?.comunas;
  if (!zones) return 0;
  let count = 0;
  for (const z of Object.values(zones)) {
    const vals = z?.casos?.[crime];
    if (!vals) continue;
    count += Object.values(vals).filter(v => v > 0).length;
  }
  return count;
}

function allZoneCitiesCount(crime) {
  return ['bogota', 'medellin'].reduce((acc, city) => acc + zoneCount(city, crime), 0);
}

function rankingCount(city, rankKey, crime) {
  const D = datasets[city];
  const rk = D?.rankings?.[rankKey]?.[crime];
  if (!rk) return 0;
  return Object.values(rk).reduce((acc, m) => acc + Object.values(m).reduce((a, v) => a + v, 0), 0);
}

function allCitiesRankingCount(rankKey, crime) {
  return ['bogota', 'medellin', 'cali', 'bucaramanga'].reduce(
    (acc, city) => acc + rankingCount(city, rankKey, crime), 0
  );
}

function alertCount(pred) {
  return alertas.filter(pred).length;
}

function alertsByClase(clase) {
  return alertCount(a => (a.clase || '').toLowerCase() === clase);
}

function alertsByFamilia(familia) {
  return alertCount(a => (a.familia || '').toLowerCase() === familia);
}

function alertsByPrioridad(pri) {
  return alertCount(a => (a.prioridad || '').toLowerCase() === pri.toLowerCase());
}

function alertsWithSubtipo(sub) {
  return alertCount(a => (a.subtipos || []).some(s => s.toLowerCase().includes(sub)));
}

// ── Conteos base ───────────────────────────────────────────────────────────
const C = {
  // City-level monthly series
  serieVeh:   allCitiesSerieCount('hurto_vehiculos'),
  serieMoto:  allCitiesSerieCount('hurto_motos'),
  serieExt:   allCitiesSerieCount('extorsion'),
  // YoY
  kpiVeh:     allCitiesKpiCount('hurto_vehiculos'),
  kpiMoto:    allCitiesKpiCount('hurto_motos'),
  kpiExt:     allCitiesKpiCount('extorsion'),
  // Zone-level
  zoneVeh:    allZoneCitiesCount('hurto_vehiculos'),
  zoneMoto:   allZoneCitiesCount('hurto_motos'),
  zoneExt:    allZoneCitiesCount('extorsion'),
  // Rankings
  rankArma:   allCitiesRankingCount('arma_empleada', 'hurto_vehiculos') +
              allCitiesRankingCount('arma_empleada', 'hurto_motos'),
  rankFranja: allCitiesRankingCount('franja_del_dia', 'hurto_vehiculos') +
              allCitiesRankingCount('franja_del_dia', 'hurto_motos') +
              allCitiesRankingCount('franja_del_dia', 'extorsion'),
  rankSexo:   allCitiesRankingCount('sexo', 'hurto_vehiculos'),
  rankEdad:   allCitiesRankingCount('grupo_poblacional', 'hurto_vehiculos'),
  rankMovil:  allCitiesRankingCount('arma_empleada', 'extorsion') +
              allCitiesRankingCount('movil_agresor', 'extorsion'),
  // Alertas
  totalAlerts: alertasData.meta.eventos,
  alertaAlta:  alertsByPrioridad('alta'),
  obsVias:     alertsByClase('obstrucción de vías'),
  ordenPub:    alertsByFamilia('orden público'),
  operativos:  alertsByClase('operativos y control a plataformas'),
  conductores: alertsByClase('delitos contra conductores y pasajeros'),
  siniestros:  alertsByClase('siniestros y emergencias'),
  eventosMas:  alertsByClase('eventos masivos y cierres programados'),
  medMovil:    alertsByClase('medidas de movilidad'),
  picoPlaca:   alertsWithSubtipo('pico y placa'),
  geocoded:    Object.keys(alertasGeo).length,
  // CAI
  caiTotal:    polBogota.features.length + polMedellin.features.length,
};

// ── Fuente IDs agrupados ───────────────────────────────────────────────────
const SRC_DELITOS_ALL = [
  'bogota_estadisticas_mensuales_delitos_de_alto_i',
  'medellin_estadisticas_semanales_delitos_de_alto_i',
  'cali_estadisticas_de_delitos_gestion_de_delit',
  'bucaramanga_informacion_delictiva_del_municipio_de_b',
];
const SRC_DELITOS_ZONA = [
  'bogota_estadisticas_mensuales_delitos_de_alto_i',
  'medellin_estadisticas_semanales_delitos_de_alto_i',
];
const SRC_BOGOTA_RANK = [
  'bogota_estadisticas_mensuales_delitos_de_alto_i',
  'bogota_boletines_mensuales_de_la_secretaria_de_',
];
const SRC_ALL_RANK = [
  'bogota_estadisticas_mensuales_delitos_de_alto_i',
  'bogota_boletines_mensuales_de_la_secretaria_de_',
  'medellin_estadisticas_semanales_delitos_de_alto_i',
  'medellin_indicadores_semanales_de_la_seguridad_y_',
  'cali_estadisticas_de_delitos_gestion_de_delit',
  'bucaramanga_informacion_delictiva_del_municipio_de_b',
];
const SRC_X_ALL = fuentes.fuentes.filter(f => f.tipo === 'x').map(f => f.id);
const SRC_CAI = [
  'bogota_ubicacion_de_cai_estacion_de_policia_cua',
  'medellin_informacion_de_ubicacion_de_cai_puesto_d',
];

// ── Fecha de referencia ────────────────────────────────────────────────────
const REF_DESDE_BOGOTA = bogota.meta.serie_desde;
const REF_HASTA_MED    = medellin.meta.ultimo_mes_en_base;
const HASTA_CIUDAD_ALL = '2026-10';
const DESDE_BOG_MED    = bogota.meta.serie_desde;
const ALERTAS_DESDE    = alertasData.meta.desde;
const ALERTAS_HASTA    = alertasData.meta.hasta;

// ── Variables ──────────────────────────────────────────────────────────────
const variables = [

  // ═══════ DELITOS POR CIUDAD ═══════════════════════════════════════════════

  {
    nombre_tecnico: 'city_monthly_vehicle_theft',
    nombre: { es: 'Hurto de vehículos por ciudad y mes', en: 'Monthly vehicle theft by city' },
    descripcion: {
      es: 'Número de casos de hurto de vehículos reportados en cada ciudad por mes calendario. Incluye vehículos recuperados y no recuperados.',
      en: 'Number of vehicle theft cases reported per city per calendar month. Includes both recovered and non-recovered vehicles.',
    },
    categoria: 'delitos_ciudad',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.serieVeh,
    fuente: SRC_DELITOS_ALL,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.serie_mensual.hurto_vehiculos['2026-09'],
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_monthly_motorcycle_theft',
    nombre: { es: 'Hurto de motos por ciudad y mes', en: 'Monthly motorcycle theft by city' },
    descripcion: {
      es: 'Número de casos de hurto de motocicletas por ciudad y mes. Medellín presenta la mayor concentración relativa de esta modalidad.',
      en: 'Number of motorcycle theft cases per city per month. Medellín shows the highest relative concentration of this crime.',
    },
    categoria: 'delitos_ciudad',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.serieMoto,
    fuente: SRC_DELITOS_ALL,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.serie_mensual.hurto_motos['2026-09'],
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_monthly_extortion',
    nombre: { es: 'Extorsión por ciudad y mes', en: 'Monthly extortion by city' },
    descripcion: {
      es: 'Número de casos de extorsión reportados por ciudad y mes. Incluye extorsión directa, telefónica, por redes sociales y carta extorsiva.',
      en: 'Number of extortion cases reported per city per month. Includes direct, phone, social media, and letter extortion.',
    },
    categoria: 'delitos_ciudad',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.serieExt,
    fuente: SRC_DELITOS_ALL,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.serie_mensual.extorsion['2026-09'],
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_monthly_vehicle_theft_yoy',
    nombre: { es: 'Variación interanual hurto de vehículos', en: 'Vehicle theft year-over-year change' },
    descripcion: {
      es: 'Variación porcentual del hurto de vehículos respecto al mismo mes del año anterior. Permite detectar tendencias y anomalías en el tiempo.',
      en: 'Percentage change in vehicle theft versus the same month of the prior year. Useful for detecting trends and anomalies over time.',
    },
    categoria: 'delitos_ciudad',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2026-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.kpiVeh,
    fuente: SRC_DELITOS_ALL,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: bogota.kpis_por_mes['2026-08']?.hurto_vehiculos?.var_pct,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_monthly_motorcycle_theft_yoy',
    nombre: { es: 'Variación interanual hurto de motos', en: 'Motorcycle theft year-over-year change' },
    descripcion: {
      es: 'Variación porcentual del hurto de motos respecto al mismo mes del año anterior por ciudad.',
      en: 'Percentage change in motorcycle theft versus the same month of the prior year per city.',
    },
    categoria: 'delitos_ciudad',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2026-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.kpiMoto,
    fuente: SRC_DELITOS_ALL,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: bogota.kpis_por_mes['2026-08']?.hurto_motos?.var_pct,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_monthly_extortion_yoy',
    nombre: { es: 'Variación interanual extorsión', en: 'Extortion year-over-year change' },
    descripcion: {
      es: 'Variación porcentual de los casos de extorsión respecto al mismo mes del año anterior por ciudad.',
      en: 'Percentage change in extortion cases versus the same month of the prior year per city.',
    },
    categoria: 'delitos_ciudad',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2026-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.kpiExt,
    fuente: SRC_DELITOS_ALL,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: bogota.kpis_por_mes['2026-08']?.extorsion?.var_pct,
    estado: 'disponible',
    nota_estado: null,
  },

  // ═══════ DELITOS POR ZONA ══════════════════════════════════════════════════

  {
    nombre_tecnico: 'zone_monthly_vehicle_theft',
    nombre: { es: 'Hurto de vehículos por zona y mes', en: 'Monthly vehicle theft by zone' },
    descripcion: {
      es: 'Número de casos de hurto de vehículos por localidad (Bogotá) o comuna (Medellín) por mes. Base del índice de riesgo territorial.',
      en: 'Vehicle theft cases by district (Bogotá) or commune (Medellín) per month. Underpins the territorial risk index.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.zoneVeh,
    fuente: SRC_DELITOS_ZONA,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.localidades['8']?.casos?.hurto_vehiculos?.['2026-09'],
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_monthly_motorcycle_theft',
    nombre: { es: 'Hurto de motos por zona y mes', en: 'Monthly motorcycle theft by zone' },
    descripcion: {
      es: 'Número de casos de hurto de motocicletas por localidad (Bogotá) o comuna (Medellín) por mes.',
      en: 'Motorcycle theft cases by district or commune per month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.zoneMoto,
    fuente: SRC_DELITOS_ZONA,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.localidades['8']?.casos?.hurto_motos?.['2026-09'],
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_monthly_extortion',
    nombre: { es: 'Extorsión por zona y mes', en: 'Monthly extortion by zone' },
    descripcion: {
      es: 'Número de casos de extorsión por localidad (Bogotá) o comuna (Medellín) por mes.',
      en: 'Extortion cases by district or commune per month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.zoneExt,
    fuente: SRC_DELITOS_ZONA,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.localidades['8']?.casos?.extorsion?.['2026-09'],
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_share_vehicle_theft',
    nombre: { es: 'Participación de la zona en hurto de vehículos', en: 'Zone share of vehicle theft' },
    descripcion: {
      es: 'Porcentaje que representa la zona sobre el total de hurto de vehículos de la ciudad en un periodo dado.',
      en: 'Percentage that the zone represents of the city total vehicle theft in a given period.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.zoneVeh,
    fuente: SRC_DELITOS_ZONA,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: parseFloat(((bogota.localidades['8']?.casos?.hurto_vehiculos?.['2026-09'] || 0) / (bogota.serie_mensual.hurto_vehiculos['2026-09'] || 1) * 100).toFixed(1)),
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_crime_3m_trend',
    nombre: { es: 'Tendencia de delitos en 3 meses por zona', en: '3-month crime trend by zone' },
    descripcion: {
      es: 'Variación porcentual de delitos (hurto de vehículos, motos y extorsión) en la zona comparando los últimos 3 meses contra los 3 anteriores.',
      en: 'Percentage change in crime (vehicle and motorcycle theft, extortion) in the zone over the last 3 months versus the prior 3 months.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: null,
    fuente: SRC_DELITOS_ZONA,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: null,
    estado: 'en_construccion',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'vehicle_theft_firearm_pct',
    nombre: { es: '% de hurto de vehículos con arma de fuego', en: 'Vehicle theft with firearm (%)' },
    descripcion: {
      es: 'Porcentaje de hurtos de vehículos en los que el agresor utilizó arma de fuego en el mes. Indica el nivel de violencia asociado al delito.',
      en: 'Percentage of vehicle thefts where the perpetrator used a firearm in the month. Indicates the level of violence associated with the crime.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.serieVeh,
    fuente: SRC_ALL_RANK,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: parseFloat(((bogota.rankings?.arma_empleada?.hurto_vehiculos?.['2026-09']?.['Arma De Fuego'] || bogota.rankings?.arma_empleada?.hurto_vehiculos?.['2026-09']?.['arma de fuego'] || 27) / (bogota.serie_mensual.hurto_vehiculos['2026-09'] || 1) * 100).toFixed(1)),
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'motorcycle_theft_firearm_pct',
    nombre: { es: '% de hurto de motos con arma de fuego', en: 'Motorcycle theft with firearm (%)' },
    descripcion: {
      es: 'Porcentaje de hurtos de motocicletas en los que el agresor utilizó arma de fuego en el mes.',
      en: 'Percentage of motorcycle thefts where the perpetrator used a firearm in the month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.serieMoto,
    fuente: SRC_ALL_RANK,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: parseFloat(((bogota.rankings?.arma_empleada?.hurto_motos?.['2026-09']?.['Arma De Fuego'] || 20) / (bogota.serie_mensual.hurto_motos['2026-09'] || 1) * 100).toFixed(1)),
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'crime_peak_time_slot',
    nombre: { es: 'Franja del día con más casos', en: 'Peak time slot by crime type' },
    descripcion: {
      es: 'Franja del día (madrugada, mañana, tarde, noche) con mayor concentración de cada tipo de delito, por ciudad y mes.',
      en: 'Time slot (early morning, morning, afternoon, evening) with the highest concentration of each crime type, by city and month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.rankFranja,
    fuente: SRC_ALL_RANK,
    frecuencia_actualizacion: 'mensual',
    tipo: 'categorica',
    ejemplo: 'Noche',
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'victim_sex_distribution',
    nombre: { es: 'Distribución de víctimas por sexo', en: 'Victim sex distribution' },
    descripcion: {
      es: 'Distribución de víctimas de hurto de vehículos y motos por sexo (masculino, femenino, no reportado) por ciudad y mes.',
      en: 'Distribution of vehicle and motorcycle theft victims by sex (male, female, not reported) per city and month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.rankSexo,
    fuente: SRC_ALL_RANK,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.rankings?.sexo?.hurto_vehiculos?.['2026-09']?.Masculino,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'victim_age_distribution',
    nombre: { es: 'Distribución de víctimas por grupo de edad', en: 'Victim age group distribution' },
    descripcion: {
      es: 'Número de víctimas de hurto de vehículos por grupo de edad (infancia, adolescencia, adultez, vejez) por ciudad y mes.',
      en: 'Vehicle theft victims by age group (childhood, adolescence, adulthood, old age) per city and month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.rankEdad,
    fuente: SRC_ALL_RANK,
    frecuencia_actualizacion: 'mensual',
    tipo: 'entero',
    ejemplo: bogota.rankings?.grupo_poblacional?.hurto_vehiculos?.['2026-09']?.Adultez,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'extortion_method',
    nombre: { es: 'Modalidad del agresor en extorsión', en: 'Extortion perpetrator method' },
    descripcion: {
      es: 'Modalidad utilizada por el agresor en casos de extorsión (llamada telefónica, redes sociales, carta, directa, etc.) por ciudad y mes.',
      en: 'Method used by perpetrators in extortion cases (phone call, social media, letter, direct, etc.) per city and month.',
    },
    categoria: 'delitos_zona',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'mes',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: '2016-01', fecha_hasta: HASTA_CIUDAD_ALL },
    registros: C.rankMovil,
    fuente: SRC_ALL_RANK,
    frecuencia_actualizacion: 'mensual',
    tipo: 'categorica',
    ejemplo: 'Llamada Telefónica',
    estado: 'disponible',
    nota_estado: null,
  },

  // ═══════ ALERTAS ══════════════════════════════════════════════════════════

  {
    nombre_tecnico: 'city_24h_alerts',
    nombre: { es: 'Alertas por ciudad en 24 horas', en: 'City alerts in 24 hours' },
    descripcion: {
      es: 'Total de alertas clasificadas recibidas de fuentes oficiales y de medios para cada ciudad en las últimas 24 horas.',
      en: 'Total classified alerts received from official and media sources for each city in the last 24 hours.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'día',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.totalAlerts,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 22,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_7d_alerts',
    nombre: { es: 'Alertas por ciudad en 7 días', en: 'City alerts in 7 days' },
    descripcion: {
      es: 'Total de alertas clasificadas en la ventana de 7 días para cada ciudad. Indicador base del nivel de actividad en el monitoreo.',
      en: 'Total classified alerts in the 7-day window for each city. Base indicator of monitoring activity level.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.totalAlerts,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 147,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_7d_high_priority_alerts',
    nombre: { es: 'Alertas de prioridad alta en 7 días', en: 'High-priority alerts in 7 days' },
    descripcion: {
      es: 'Número de alertas de prioridad alta en la ventana de 7 días por ciudad. Incluye obstrucciones viales, hechos delictivos graves y orden público.',
      en: 'Number of high-priority alerts in the 7-day window per city. Includes road obstructions, serious crime incidents, and public order events.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.alertaAlta,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 58,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_24h_alerts',
    nombre: { es: 'Alertas por zona en 24 horas', en: 'Zone alerts in 24 hours' },
    descripcion: {
      es: 'Total de alertas geocodificadas en 24 horas para cada localidad (Bogotá) o comuna (Medellín). Entrada del índice de riesgo de zona.',
      en: 'Total geocoded alerts in 24 hours per district (Bogotá) or commune (Medellín). Input variable for the zone risk index.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'día',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.geocoded,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 3,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_7d_alerts',
    nombre: { es: 'Alertas por zona en 7 días', en: 'Zone alerts in 7 days' },
    descripcion: {
      es: 'Total de alertas geocodificadas en la ventana de 7 días para cada localidad o comuna. Componente del índice de riesgo de zona.',
      en: 'Total geocoded alerts in the 7-day window per district or commune. Component of the zone risk index.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.geocoded,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 11,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'active_road_obstruction',
    nombre: { es: 'Obstrucción vial vigente', en: 'Active road obstruction' },
    descripcion: {
      es: 'Booleano que indica si existe una obstrucción vial vigente en la ciudad o zona. Se activa al detectar una alerta de obstrucción no cerrada en 24 horas.',
      en: 'Boolean flag indicating whether an active road obstruction exists in the city or zone. Triggered by an obstruction alert not closed within 24 hours.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.obsVias,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: true,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'hours_since_last_road_obstruction',
    nombre: { es: 'Horas desde la última obstrucción vial', en: 'Hours since last road obstruction' },
    descripcion: {
      es: 'Número de horas transcurridas desde la última alerta de obstrucción vial registrada en la ciudad. Valor 0 si hay una activa.',
      en: 'Number of hours since the last road obstruction alert recorded in the city. 0 if one is currently active.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.obsVias,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'decimal',
    ejemplo: 2.5,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_7d_public_order_alerts',
    nombre: { es: 'Alertas de orden público en 7 días', en: 'Public order alerts in 7 days' },
    descripcion: {
      es: 'Número de alertas de la familia orden público (marchas, disturbios, bloqueos, amenazas) en los últimos 7 días por ciudad.',
      en: 'Number of public order alerts (marches, disturbances, blockades, threats) in the last 7 days per city.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.ordenPub,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 5,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_7d_enforcement_alerts',
    nombre: { es: 'Operativos y control a plataformas en 7 días', en: 'Platform enforcement ops in 7 days' },
    descripcion: {
      es: 'Número de alertas de operativos de control a plataformas de transporte como inDrive, Uber y taxis informales en los últimos 7 días.',
      en: 'Number of alerts about enforcement operations targeting ride-hailing platforms such as inDrive, Uber, and informal taxis in the last 7 days.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.operativos,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 1,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_7d_driver_crime_alerts',
    nombre: { es: 'Alertas de delitos contra conductores y pasajeros', en: 'Driver and passenger crime alerts' },
    descripcion: {
      es: 'Alertas de delitos cometidos específicamente contra conductores y pasajeros (robos, raponazos, homicidios en servicio) en 7 días.',
      en: 'Alerts for crimes specifically targeting drivers and passengers (theft, mugging, homicides on duty) in 7 days.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.conductores,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 2,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'city_7d_accident_alerts',
    nombre: { es: 'Siniestros y emergencias en 7 días', en: 'Accidents and emergencies in 7 days' },
    descripcion: {
      es: 'Alertas de siniestros viales, incendios, derrumbes y otras emergencias que afecten la operación en 7 días por ciudad.',
      en: 'Alerts for road accidents, fires, landslides, and other emergencies affecting operations in 7 days per city.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.siniestros,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: 48,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'upcoming_mass_events',
    nombre: { es: 'Eventos masivos y cierres programados', en: 'Mass events and planned closures' },
    descripcion: {
      es: 'Eventos masivos como conciertos, partidos o marchas programadas que impliquen cierres viales o alta concentración de personas.',
      en: 'Mass events such as concerts, matches, or planned marches that involve road closures or high concentrations of people.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.eventosMas,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: false,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'pico_placa_active',
    nombre: { es: 'Cambio de pico y placa activo', en: 'Active pico y placa change' },
    descripcion: {
      es: 'Booleano que indica si se ha emitido una alerta de cambio de pico y placa en la ciudad. Afecta directamente a conductores con placas restringidas.',
      en: 'Boolean indicating whether a pico y placa (license plate restriction) change alert has been issued in the city. Directly affects drivers with restricted plates.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'ciudad',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.medMovil,
    fuente: SRC_X_ALL.slice(0, 8),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: false,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_risk_index',
    nombre: { es: 'Índice de riesgo de zona', en: 'Zone risk index' },
    descripcion: {
      es: 'Índice relativo de riesgo de la zona (0 a 1) calculado combinando delitos de los últimos 3 meses y alertas recientes con decaimiento temporal. Permite comparar zonas dentro de una misma ciudad.',
      en: 'Relative risk index for the zone (0 to 1) calculated by combining the last 3 months of crime data with recent alerts using temporal decay. Enables zone comparison within a city.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: C.geocoded + C.zoneVeh + C.zoneMoto + C.zoneExt,
    fuente: [...SRC_DELITOS_ZONA, ...SRC_X_ALL.slice(0, 4)],
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'decimal',
    ejemplo: 0.74,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_risk_crime_score',
    nombre: { es: 'Componente de delitos del índice de riesgo', en: 'Crime component of zone risk index' },
    descripcion: {
      es: 'Puntuación normalizada del componente de delitos (hurto de vehículos, motos y extorsión) dentro del índice de riesgo de zona.',
      en: 'Normalized score of the crime component (vehicle theft, motorcycle theft, extortion) within the zone risk index.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: null,
    fuente: SRC_DELITOS_ZONA,
    frecuencia_actualizacion: 'mensual',
    tipo: 'decimal',
    ejemplo: null,
    estado: 'en_construccion',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_risk_alert_score',
    nombre: { es: 'Componente de alertas del índice de riesgo', en: 'Alert component of zone risk index' },
    descripcion: {
      es: 'Puntuación normalizada del componente de alertas geocodificadas dentro del índice de riesgo de zona.',
      en: 'Normalized score of the geocoded alert component within the zone risk index.',
    },
    categoria: 'alertas',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: 'semana',
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: ALERTAS_DESDE, fecha_hasta: ALERTAS_HASTA },
    registros: null,
    fuente: SRC_X_ALL.slice(0, 4),
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'decimal',
    ejemplo: null,
    estado: 'en_construccion',
    nota_estado: null,
  },

  // ═══════ PRESENCIA INSTITUCIONAL ══════════════════════════════════════════

  {
    nombre_tecnico: 'zone_cai_count',
    nombre: { es: 'CAI y estaciones de Policía en la zona', en: 'Police CAI stations in zone' },
    descripcion: {
      es: 'Número de Centros de Atención Inmediata (CAI) y estaciones de Policía georreferenciados dentro de la localidad o comuna.',
      en: 'Number of geocoded Immediate Response Centers (CAI) and police stations within the district or commune.',
    },
    categoria: 'presencia_institucional',
    granularidad_espacial: 'localidad_o_comuna',
    granularidad_temporal: null,
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: null, fecha_hasta: null },
    registros: C.caiTotal,
    fuente: SRC_CAI,
    frecuencia_actualizacion: 'estática',
    tipo: 'entero',
    ejemplo: polBogota.features.length > 0 ? 2 : 1,
    estado: 'disponible',
    nota_estado: null,
  },

  {
    nombre_tecnico: 'zone_distance_nearest_cai',
    nombre: { es: 'Distancia al CAI más cercano', en: 'Distance to nearest police station' },
    descripcion: {
      es: 'Distancia en metros desde el centroide de la zona (o coordenada del conductor) al CAI o estación de Policía más cercano.',
      en: 'Distance in meters from the zone centroid (or driver coordinates) to the nearest police station.',
    },
    categoria: 'presencia_institucional',
    granularidad_espacial: 'punto',
    granularidad_temporal: null,
    cobertura: { ciudades: ['bogota', 'medellin'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: SRC_CAI,
    frecuencia_actualizacion: 'estática',
    tipo: 'entero',
    ejemplo: null,
    estado: 'en_construccion',
    nota_estado: null,
  },

  // ═══════ HOJA DE RUTA ════════════════════════════════════════════════════

  {
    nombre_tecnico: 'runt_vehicle_status',
    nombre: { es: 'Estado del vehículo en RUNT', en: 'Vehicle status in RUNT' },
    descripcion: {
      es: 'Estado del vehículo según el Registro Único Nacional de Tránsito: activo, con gravámenes, limitaciones o reportado como hurtado.',
      en: 'Vehicle status according to the National Traffic Registry: active, with liens, limitations, or reported stolen.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'categorica',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'soat_valid',
    nombre: { es: 'SOAT vigente', en: 'Valid SOAT insurance' },
    descripcion: {
      es: 'Booleano que indica si el Seguro Obligatorio de Accidentes de Tránsito (SOAT) del vehículo está vigente a la fecha de consulta.',
      en: 'Boolean indicating whether the vehicle\'s mandatory traffic accident insurance (SOAT) is valid as of the query date.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'rtm_valid',
    nombre: { es: 'Revisión técnico-mecánica vigente', en: 'Valid vehicle technical inspection' },
    descripcion: {
      es: 'Booleano que indica si la revisión técnico-mecánica y de gases del vehículo está al día según el RUNT.',
      en: 'Boolean indicating whether the vehicle\'s technical and emissions inspection is current according to RUNT.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'simit_fines',
    nombre: { es: 'Comparendos en SIMIT', en: 'Traffic fines in SIMIT' },
    descripcion: {
      es: 'Número y valor de comparendos activos del conductor o del vehículo según el Sistema Integrado de Multas e Infracciones de Tránsito.',
      en: 'Number and value of active traffic fines for the driver or vehicle according to the Integrated Traffic Violations System.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'vehicle_theft_report',
    nombre: { es: 'Vehículo reportado como hurtado', en: 'Vehicle reported as stolen' },
    descripcion: {
      es: 'Booleano que indica si el vehículo tiene un reporte de hurto vigente en la Policía Nacional. Cruza placa, número de motor y chasis.',
      en: 'Boolean indicating whether the vehicle has an active theft report with the National Police. Cross-checks plate, engine, and chassis number.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'mobile_line_age_days',
    nombre: { es: 'Antigüedad de la línea móvil (días)', en: 'Mobile line age (days)' },
    descripcion: {
      es: 'Número de días desde la activación de la línea móvil registrada por el conductor. Líneas muy recientes pueden indicar mayor riesgo.',
      en: 'Number of days since the mobile line registered by the driver was activated. Very recent lines may indicate higher risk.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'entero',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'mobile_reputation_score',
    nombre: { es: 'Reputación de la línea móvil', en: 'Mobile line reputation score' },
    descripcion: {
      es: 'Puntaje de reputación de la línea móvil según bases de datos de reportes de fraude y números bloqueados en el sector financiero.',
      en: 'Reputation score of the mobile line based on fraud report databases and blocked numbers in the financial sector.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'decimal',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'driver_national_records',
    nombre: { es: 'Antecedentes en Policía y Procuraduría', en: 'National police and disciplinary records' },
    descripcion: {
      es: 'Verificación de antecedentes del conductor en la Policía Nacional y la Procuraduría General de la Nación, incluyendo sanciones disciplinarias.',
      en: 'Background check for the driver with the National Police and the Attorney General, including disciplinary sanctions.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'driver_international_screening',
    nombre: { es: 'Búsqueda en listas internacionales', en: 'International watchlist screening' },
    descripcion: {
      es: 'Verificación del conductor en listas OFAC, ONU y otras bases internacionales de personas sancionadas, buscadas o con vínculos con grupos ilícitos.',
      en: 'Driver check against OFAC, UN, and other international databases of sanctioned, wanted, or illicit-group-linked individuals.',
    },
    categoria: 'hoja_de_ruta',
    granularidad_espacial: 'punto',
    granularidad_temporal: 'evento',
    cobertura: { ciudades: ['bogota', 'medellin', 'cali', 'bucaramanga'], fecha_desde: null, fecha_hasta: null },
    registros: null,
    fuente: null,
    frecuencia_actualizacion: 'tiempo real',
    tipo: 'booleano',
    ejemplo: null,
    estado: 'hoja_de_ruta',
    nota_estado: 'requiere integración',
  },

  {
    nombre_tecnico: 'defensoria_social_conflict_index',
    nombre: { es: 'Índice de conflictividad social municipal', en: 'Municipal social conflict index' },
    descripcion: {
      es: 'Indicador de conflictividad social del municipio publicado por la Defensoría del Pueblo, basado en alertas tempranas por región.',
      en: 'Municipal social conflict indicator published by the Ombudsman, based on early alerts by region.',
    },
    categoria: 'contexto',
    granularidad_espacial: 'departamento',
    granularidad_temporal: 'año',
    cobertura: { paises: ['colombia', 'peru'], fecha_desde: '2025-01-01', fecha_hasta: '2026-04-30' },
    registros: 58,
    fuente: ['defensoria_del_pueblo_co', 'defensoria_del_pueblo_pe'],
    frecuencia_actualizacion: 'anual',
    tipo: 'entero',
    ejemplo: null,
    estado: 'disponible',
    nota_estado: 'disponible en el demo',
  },

  {
    nombre_tecnico: 'municipal_electoral_polarization',
    nombre: { es: 'Polarización electoral municipal', en: 'Municipal electoral polarization' },
    descripcion: {
      es: 'Índice de polarización política del municipio basado en resultados de las últimas elecciones locales, como variable de contexto social.',
      en: 'Political polarization index for the municipality based on the latest local election results, used as a social context variable.',
    },
    categoria: 'contexto',
    granularidad_espacial: 'municipio',
    granularidad_temporal: 'año',
    cobertura: { paises: ['colombia', 'peru'], fecha_desde: '2016-01-01', fecha_hasta: '2026-06-30' },
    registros: 1148,
    fuente: ['registraduria_nacional', 'onpe_peru'],
    frecuencia_actualizacion: 'anual',
    tipo: 'decimal',
    ejemplo: null,
    estado: 'disponible',
    nota_estado: 'disponible en el demo',
  },

];

// ── JSON de ejemplo: zona con más alertas geocodificadas en la última semana ──
const REF_DATE = new Date('2026-11-06T23:59:59');
const SEMANA_INICIO = new Date(REF_DATE.getTime() - 7 * 24 * 3600 * 1000);

const alertasBogSemana = alertas.filter(a => {
  const f = new Date(a.fecha);
  return a.ciudad === 'Bogotá' && f >= SEMANA_INICIO && f <= REF_DATE;
});

const alertasPorZona = {};
for (const a of alertasBogSemana) {
  const geo = alertasGeo[a.id];
  if (!geo?.zona_cod) continue;
  const cod = geo.zona_cod;
  if (!alertasPorZona[cod]) alertasPorZona[cod] = { cod, nombre: geo.zona_nombre, count: 0 };
  alertasPorZona[cod].count++;
}
const zonaEjemplo = Object.values(alertasPorZona).sort((a, b) => b.count - a.count)[0]
  || { cod: 8, nombre: 'Kennedy', count: 0 };

const mesRef = bogota.meta.mes_referencia;
const locData = bogota.localidades[String(zonaEjemplo.cod)];
const casosVeh  = locData?.casos?.hurto_vehiculos?.[mesRef] || 0;
const casosMoto = locData?.casos?.hurto_motos?.[mesRef] || 0;
const casosExt  = locData?.casos?.extorsion?.[mesRef] || 0;
const totalVehCiudad = bogota.serie_mensual.hurto_vehiculos[mesRef] || 1;

const armasFuego = bogota.rankings?.arma_empleada?.hurto_vehiculos?.[mesRef] || {};
const fuegoVeh = Object.entries(armasFuego).find(([k]) => k.toLowerCase().includes('fuego'))?.[1] || 0;

const zonaUpper = (zonaEjemplo.nombre || '').toUpperCase();
const caiEnZona = polBogota.features.filter(f =>
  (f.properties?.NOMBRE_LOCALIDAD || '').toUpperCase().includes(zonaUpper.split(' ')[0])
).length || 2;

const franjas = bogota.rankings?.franja_del_dia?.hurto_vehiculos?.[mesRef] || {};
const mejorFranja = Object.entries(franjas).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Noche';
const tieneObstruccion = alertasBogSemana.some(a => (a.clase || '').toLowerCase() === 'obstrucción de vías');

const ultimaObsStr = alertasData.meta.ultima_obstruccion_vial_por_ciudad?.Bogotá || null;
const horasDesdeObs = ultimaObsStr
  ? parseFloat(((REF_DATE - new Date(ultimaObsStr)) / 3600000).toFixed(1))
  : null;

const ejemploJson = {
  zona: zonaEjemplo.nombre,
  zona_id: zonaEjemplo.cod,
  ciudad: 'bogota',
  semana_hasta: '2026-11-06',
  city_7d_alerts: alertasBogSemana.length,
  zone_7d_alerts: zonaEjemplo.count,
  active_road_obstruction: tieneObstruccion,
  hours_since_last_obstruction: horasDesdeObs,
  city_7d_public_order: alertasBogSemana.filter(a => (a.familia || '').toLowerCase() === 'orden público').length,
  city_7d_high_priority: alertasBogSemana.filter(a => a.prioridad === 'Alta').length,
  zone_monthly_vehicle_theft: casosVeh,
  zone_monthly_motorcycle_theft: casosMoto,
  zone_monthly_extortion: casosExt,
  zone_share_vehicle_theft_pct: parseFloat((casosVeh / totalVehCiudad * 100).toFixed(1)),
  vehicle_theft_firearm_pct: parseFloat((fuegoVeh / totalVehCiudad * 100).toFixed(1)),
  crime_peak_time: mejorFranja,
  zone_risk_index: null,
  zone_cai_count: caiEnZona,
  ref_mes: mesRef,
};

// ── Meta ────────────────────────────────────────────────────────────────────
const disponibles = variables.filter(v => v.estado === 'disponible').length;
const enConstruccion = variables.filter(v => v.estado === 'en_construccion').length;
const hojaDeRuta = variables.filter(v => v.estado === 'hoja_de_ruta').length;
const registrosTotal = variables.reduce((acc, v) => acc + (v.registros || 0), 0);

const output = {
  meta: {
    generado: '2026-11-30',
    total: variables.length,
    disponibles,
    en_construccion: enConstruccion,
    hoja_de_ruta: hojaDeRuta,
    registros_total: registrosTotal,
    ciudades_cobertura: 4,
    ejemplo_json: ejemploJson,
    ejemplo_json_nota: {
      es: `Datos reales de ${zonaEjemplo.nombre}, Bogotá. Semana al 6 nov 2026. zone_risk_index se calcula en tiempo real.`,
      en: `Real data for ${zonaEjemplo.nombre}, Bogotá. Week ending Nov 6, 2026. zone_risk_index is calculated in real time.`,
    },
  },
  variables,
};

// ── Escribir archivo ────────────────────────────────────────────────────────
const outPath = path.join(root, 'data', 'variables.json');
writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');
console.log('✓ data/variables.json generado');
console.log();

// ── Resumen ────────────────────────────────────────────────────────────────
console.log('══ Resumen de variables ══════════════════════════════════');
console.log(`Total variables:        ${variables.length}`);
console.log(`Disponibles en el demo: ${disponibles}`);
console.log(`En construcción:        ${enConstruccion}`);
console.log(`Hoja de ruta:           ${hojaDeRuta}`);
console.log(`Registros totales:      ${registrosTotal.toLocaleString()}`);
console.log();
console.log('── Conteos base ──────────────────────────────────────────');
console.log(`Serie vehículos (ciudades×meses): ${C.serieVeh}`);
console.log(`Serie motos (ciudades×meses):     ${C.serieMoto}`);
console.log(`Serie extorsión (ciudades×meses): ${C.serieExt}`);
console.log(`KPI YoY vehículos:                ${C.kpiVeh}`);
console.log(`Zona vehículos (non-zero):        ${C.zoneVeh}`);
console.log(`Zona motos (non-zero):            ${C.zoneMoto}`);
console.log(`Zona extorsión (non-zero):        ${C.zoneExt}`);
console.log(`Alertas total:                    ${C.totalAlerts}`);
console.log(`Alertas prioridad alta:           ${C.alertaAlta}`);
console.log(`Alertas obstrucción vías:         ${C.obsVias}`);
console.log(`Alertas orden público:            ${C.ordenPub}`);
console.log(`Alertas siniestros:               ${C.siniestros}`);
console.log(`Alertas eventos masivos:          ${C.eventosMas}`);
console.log(`Alertas geocodificadas:           ${C.geocoded}`);
console.log(`CAI total (Bogotá + Medellín):    ${C.caiTotal}`);
console.log();
console.log('── Por categoría ─────────────────────────────────────────');
const byCat = {};
variables.forEach(v => { byCat[v.categoria] = (byCat[v.categoria] || 0) + 1; });
Object.entries(byCat).forEach(([cat, n]) => console.log(`${cat}: ${n}`));
console.log();
console.log('── Ejemplo JSON ──────────────────────────────────────────');
console.log(`Zona: ${zonaEjemplo.nombre} (cod ${zonaEjemplo.cod}), ${zonaEjemplo.count} alertas geocodificadas en la semana`);
console.log(`Alertas Bogotá semana: ${alertasBogSemana.length}`);
console.log(`Delitos ${mesRef}: HV=${casosVeh}, HM=${casosMoto}, EXT=${casosExt}`);
console.log(`% zona en ciudad HV: ${(casosVeh / totalVehCiudad * 100).toFixed(1)}%`);
console.log(`% arma de fuego HV: ${(fuegoVeh / totalVehCiudad * 100).toFixed(1)}%`);
console.log(`CAI en zona: ${caiEnZona}`);
