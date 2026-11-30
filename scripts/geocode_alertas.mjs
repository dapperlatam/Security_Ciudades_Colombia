#!/usr/bin/env node
// scripts/geocode_alertas.mjs
// Geocodifica las alertas de Bogotá y Medellín con calles OSM + Nominatim.
// Salida: data/alertas_geo.json  {id: {lat, lon, precision, zona_cod, zona_nombre, metodo}}
// También guarda data/geo/policia_bogota.geojson y policia_medellin.geojson (amenity=police)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const root = join(__dir, '..');

const contact = process.env.NOMINATIM_CONTACT;
if (!contact) {
  console.error('ERROR: Define la variable de entorno NOMINATIM_CONTACT (tu email) antes de correr el script.');
  console.error('Ejemplo: NOMINATIM_CONTACT=tu@email.com node scripts/geocode_alertas.mjs');
  process.exit(1);
}

const UA = `DapperSecurityDemo/1.0 (${contact})`;
mkdirSync(join(root, 'data/cache'), { recursive: true });

// ── Leer datos ──────────────────────────────────────────────────────────────
const alertasData = JSON.parse(readFileSync(join(root, 'data/alertas.json'), 'utf8'));
const geoBogota   = JSON.parse(readFileSync(join(root, 'data/geo/bogota_localidades.geojson'), 'utf8'));
const geoMedellin = JSON.parse(readFileSync(join(root, 'data/geo/medellin_comunas.geojson'), 'utf8'));

const ALERTAS = alertasData.alertas;
const bogAlerts = ALERTAS.filter(a => a.ciudad === 'Bogotá');
const medAlerts = ALERTAS.filter(a => a.ciudad === 'Medellín');

// ── Utilidades geométricas ──────────────────────────────────────────────────
function bboxOf(geojson, margin = 0.02) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  function walkCoords(c) {
    if (typeof c[0] === 'number') {
      minLon = Math.min(minLon, c[0]); maxLon = Math.max(maxLon, c[0]);
      minLat = Math.min(minLat, c[1]); maxLat = Math.max(maxLat, c[1]);
    } else { c.forEach(walkCoords); }
  }
  geojson.features.forEach(f => walkCoords(f.geometry.coordinates));
  return { south: minLat - margin, north: maxLat + margin, west: minLon - margin, east: maxLon + margin };
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function centroid(polygon) {
  const coords = polygon.geometry.type === 'Polygon'
    ? polygon.geometry.coordinates[0]
    : polygon.geometry.coordinates[0][0];
  const n = coords.length - 1;
  let sumLon = 0, sumLat = 0;
  for (let i = 0; i < n; i++) { sumLon += coords[i][0]; sumLat += coords[i][1]; }
  return { lat: sumLat / n, lon: sumLon / n };
}

function pointInPolygon(lat, lon, polygon) {
  function ringContains(ring, lat, lon) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  const geom = polygon.geometry;
  const rings = geom.type === 'Polygon' ? geom.coordinates : geom.coordinates.flat();
  return rings.length > 0 && ringContains(rings[0], lat, lon);
}

function pointInGeoJSON(lat, lon, featureCollection) {
  for (const f of featureCollection.features) {
    if (pointInPolygon(lat, lon, f)) return f;
  }
  return null;
}

// ── Normalización de nombres de vías ────────────────────────────────────────
const ABBR = [
  [/\bavenida\s+calle\b/gi, 'AvenidaCalle'],
  [/\bavenida\s+carrera\b/gi, 'AvenidaCarrera'],
  [/\bav\.?\s*cll\b/gi, 'AvenidaCalle'],
  [/\bav\.?\s*cra\b/gi, 'AvenidaCarrera'],
  [/\bav\.?\s*cr\b/gi, 'AvenidaCarrera'],
  [/\bavenida\b/gi, 'Avenida'],
  [/\bav\b\.?/gi, 'Avenida'],
  [/\bcalle\b/gi, 'Calle'],
  [/\bcll\b/gi, 'Calle'],
  [/\bcl\b/gi, 'Calle'],
  [/\bcarrera\b/gi, 'Carrera'],
  [/\bcra\b/gi, 'Carrera'],
  [/\bkra\b/gi, 'Carrera'],
  [/\bkr\b/gi, 'Carrera'],
  [/\bcr\b/gi, 'Carrera'],
  [/\bdiagonal\b/gi, 'Diagonal'],
  [/\bdg\b/gi, 'Diagonal'],
  [/\btransversal\b/gi, 'Transversal'],
  [/\btv\b/gi, 'Transversal'],
  [/\bautopista\b/gi, 'Autopista'],
  [/\btroncal\b/gi, 'Troncal'],
  [/\bcircunvalar\b/gi, 'Circunvalar'],
];

// Diccionario de apodos → nombre OSM canónico
const KNOWN = {
  // Bogotá
  'avenida boyacá': 'Avenida Boyacá',
  'av boyacá': 'Avenida Boyacá',
  'av. boyacá': 'Avenida Boyacá',
  'avenida las américas': 'Avenida de las Américas',
  'las américas': 'Avenida de las Américas',
  'avenida de las américas': 'Avenida de las Américas',
  'autopista norte': 'Autopista Norte',
  'autopista sur': 'Autopista Sur',
  'avenida caracas': 'Avenida Caracas',
  'av. caracas': 'Avenida Caracas',
  'avenida nqs': 'Avenida Ciudad de Quito',
  'av. nqs': 'Avenida Ciudad de Quito',
  'nqs': 'Avenida Ciudad de Quito',
  'avenida cali': 'Avenida Cali',
  'av. cali': 'Avenida Cali',
  'avenida 68': 'Avenida 68',
  'av 68': 'Avenida 68',
  'avenida el dorado': 'Avenida El Dorado',
  'el dorado': 'Avenida El Dorado',
  'avenida eldorado': 'Avenida El Dorado',
  'avenida jiménez': 'Avenida Jiménez',
  'calle 72': 'Calle 72',
  'calle 80': 'Calle 80',
  'calle 100': 'Calle 100',
  'calle 170': 'Calle 170',
  'av. gaitán cortés': 'Avenida Gaitán Cortés',
  'avenida gaitán cortés': 'Avenida Gaitán Cortés',
  'avenida primera de mayo': 'Avenida 1 de Mayo',
  'primera de mayo': 'Avenida 1 de Mayo',
  'avenida 1 de mayo': 'Avenida 1 de Mayo',
  // Medellín
  'avenida el poblado': 'Avenida El Poblado',
  'av. el poblado': 'Avenida El Poblado',
  'avenida oriental': 'Avenida Oriental',
  'av. oriental': 'Avenida Oriental',
  'avenida regional': 'Avenida Regional',
  'regional': 'Avenida Regional',
  'las palmas': 'Avenida Las Palmas',
  'avenida las palmas': 'Avenida Las Palmas',
  'av. las palmas': 'Avenida Las Palmas',
  'autopista medellín bogotá': 'Autopista Medellín-Bogotá',
  'autopista medellín-bogotá': 'Autopista Medellín-Bogotá',
  'avenida 80': 'Carrera 80',
  'av 80': 'Carrera 80',
  'av. 80': 'Carrera 80',
};

function normalizeName(raw) {
  let s = raw.trim().toLowerCase().replace(/\.$/,'');
  // Apply abbreviation expansions
  for (const [re, rep] of ABBR) s = s.replace(re, rep);
  s = s.trim();
  // Check known dictionary
  const lo = s.toLowerCase();
  if (KNOWN[lo]) return KNOWN[lo];
  // Try to get type + number pattern
  const m = s.match(/^(Calle|Carrera|Diagonal|Transversal|Avenida|Autopista|Troncal|Circunvalar|AvenidaCalle|AvenidaCarrera)\s+([0-9]+[A-Za-z]?(?:\s*[Ss]ur)?)\b/i);
  if (m) {
    const type = m[1].replace('AvenidaCalle','Avenida Calle').replace('AvenidaCarrera','Avenida Carrera');
    const num = m[2].trim();
    return `${type} ${num}`;
  }
  return null; // Can't normalize
}

function extractRoadRefs(text) {
  // Returns array of normalized road names found in text
  if (!text) return [];
  const refs = new Set();
  // Pattern: "X con Y", "X e Y", "X y Y"
  const conMatch = text.match(/(.+?)\s+(?:con|e|y)\s+(.+)/i);
  if (conMatch) {
    const a = normalizeName(conMatch[1].trim());
    const b = normalizeName(conMatch[2].split(/[,;:]/)[0].trim());
    if (a) refs.add(a);
    if (b) refs.add(b);
  }
  // Pattern: standalone road references
  const roadRe = /(?:(?:calle|cl|cll|carrera|cra|kr|kra|cr|avenida|av|diagonal|dg|transversal|tv|autopista|troncal|circunvalar)\s*\.?\s*[0-9]+[a-z]?(?:\s*sur)?)/gi;
  for (const m of text.matchAll(roadRe)) {
    const n = normalizeName(m[0]);
    if (n) refs.add(n);
  }
  // Named streets
  for (const [key, val] of Object.entries(KNOWN)) {
    if (text.toLowerCase().includes(key)) refs.add(val);
  }
  return [...refs];
}

// ── Localidades / comunas para centroide ────────────────────────────────────
const LOC_NAMES_BOG = {};
geoBogota.features.forEach(f => {
  const n = f.properties.nombre.toLowerCase();
  LOC_NAMES_BOG[n] = f;
  // Aliases
  if (n === 'rafael uribe uribe') LOC_NAMES_BOG['rafael uribe'] = f;
  if (n === 'los mártires') LOC_NAMES_BOG['martires'] = f;
  if (n === 'barrios unidos') LOC_NAMES_BOG['barrios'] = f;
  if (n === 'ciudad bolívar') LOC_NAMES_BOG['bolivar'] = f;
  if (n === 'antonio nariño') LOC_NAMES_BOG['antonio nari'] = f;
  if (n === 'puente aranda') LOC_NAMES_BOG['puente a'] = f;
  if (n === 'fontibón') LOC_NAMES_BOG['fontibon'] = f;
  if (n === 'engativá') LOC_NAMES_BOG['engativa'] = f;
  if (n === 'usaquén') LOC_NAMES_BOG['usaquen'] = f;
  if (n === 'chapinero') LOC_NAMES_BOG['chapinero'] = f;
  if (n === 'santa fe') LOC_NAMES_BOG['santa fe'] = f;
  if (n === 'san cristóbal') LOC_NAMES_BOG['san cristobal'] = f;
  if (n === 'tunjuelito') LOC_NAMES_BOG['tunjuelito'] = f;
  if (n === 'kennedy') LOC_NAMES_BOG['kennedy'] = f;
  if (n === 'bosa') LOC_NAMES_BOG['bosa'] = f;
  if (n === 'suba') LOC_NAMES_BOG['suba'] = f;
  if (n === 'teusaquillo') LOC_NAMES_BOG['teusaquillo'] = f;
  if (n === 'candelaria') LOC_NAMES_BOG['candelaria'] = f;
  if (n === 'usme') LOC_NAMES_BOG['usme'] = f;
  if (n === 'la candelaria') LOC_NAMES_BOG['la candelaria'] = f;
});

const LOC_NAMES_MED = {};
geoMedellin.features.forEach(f => {
  const n = f.properties.nombre.toLowerCase();
  LOC_NAMES_MED[n] = f;
  if (n === 'el poblado') LOC_NAMES_MED['poblado'] = f;
  if (n === 'laureles estadio') LOC_NAMES_MED['laureles'] = f;
  if (n === 'la candelaria') LOC_NAMES_MED['candelaria'] = f;
  if (n === 'buenos aires') LOC_NAMES_MED['buenos aires'] = f;
  if (n === 'santa cruz') LOC_NAMES_MED['santa cruz'] = f;
  if (n === 'villa hermosa') LOC_NAMES_MED['villa hermosa'] = f;
  if (n === 'popular') LOC_NAMES_MED['popular'] = f;
  if (n === 'aranjuez') LOC_NAMES_MED['aranjuez'] = f;
  if (n === 'castilla') LOC_NAMES_MED['castilla'] = f;
  if (n === 'robledo') LOC_NAMES_MED['robledo'] = f;
  if (n === 'manrique') LOC_NAMES_MED['manrique'] = f;
  if (n === 'guayabal') LOC_NAMES_MED['guayabal'] = f;
  if (n === 'belén') { LOC_NAMES_MED['belen'] = f; LOC_NAMES_MED['belén'] = f; }
  if (n === 'la américa') { LOC_NAMES_MED['america'] = f; LOC_NAMES_MED['la america'] = f; }
  if (n === 'san javier') LOC_NAMES_MED['san javier'] = f;
  if (n === 'doce de octubre') LOC_NAMES_MED['doce de octubre'] = f;
});

function findZoneByText(text, locNames) {
  if (!text) return null;
  const lo = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const [key, feat] of Object.entries(locNames)) {
    const keyN = key.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (lo.includes(keyN)) return feat;
  }
  return null;
}

// ── Descarga OSM ────────────────────────────────────────────────────────────
async function fetchOverpass(query, retries = 4) {
  const urls = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  for (let attempt = 0; attempt < retries; attempt++) {
    const url = urls[attempt % urls.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
        body: 'data=' + encodeURIComponent(query),
      });
      if (res.ok) return res.json();
      console.warn(`  [overpass] HTTP ${res.status} en ${url}, intento ${attempt+1}/${retries}`);
    } catch (e) {
      console.warn(`  [overpass] Error en ${url}: ${e.message}, intento ${attempt+1}/${retries}`);
    }
    if (attempt < retries - 1) await new Promise(r => setTimeout(r, 8000 * (attempt + 1)));
  }
  throw new Error('Overpass no disponible tras varios intentos');
}

async function getOsmVias(city, bbox, cacheFile) {
  if (existsSync(cacheFile)) {
    console.log(`  [cache] ${cacheFile}`);
    return JSON.parse(readFileSync(cacheFile, 'utf8'));
  }
  console.log(`  [overpass] Descargando vías de ${city}...`);
  const q = `[out:json][timeout:180];
(
  way["highway"]["name"](${bbox.south},${bbox.west},${bbox.north},${bbox.east});
);
out body;
>;
out skel qt;`;
  const data = await fetchOverpass(q);
  writeFileSync(cacheFile, JSON.stringify(data));
  console.log(`  [overpass] ${data.elements.length} elementos guardados`);
  return data;
}

async function getOsmPolicia(city, bbox, outFile) {
  if (existsSync(outFile)) {
    console.log(`  [cache] ${outFile}`);
    return;
  }
  console.log(`  [overpass] Descargando policía/CAI de ${city}...`);
  const q = `[out:json][timeout:60];
(
  node["amenity"="police"](${bbox.south},${bbox.west},${bbox.north},${bbox.east});
  way["amenity"="police"](${bbox.south},${bbox.west},${bbox.north},${bbox.east});
);
out center;`;
  const data = await fetchOverpass(q);
  const features = data.elements.map(el => {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!lat || !lon) return null;
    return {
      type: 'Feature',
      properties: {
        name: el.tags?.name || el.tags?.['name:es'] || 'CAI',
        tipo: el.tags?.['police:type'] || 'police',
        osm_id: el.id,
      },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    };
  }).filter(Boolean);
  const geojson = { type: 'FeatureCollection', features };
  writeFileSync(outFile, JSON.stringify(geojson));
  console.log(`  [overpass] ${features.length} estaciones/CAI guardados en ${outFile}`);
}

// ── Índice de calles OSM ────────────────────────────────────────────────────
function buildStreetIndex(osmData) {
  // nodeId → {lat, lon}
  const nodes = {};
  // normalized name → array of node arrays
  const streets = {};

  for (const el of osmData.elements) {
    if (el.type === 'node') nodes[el.id] = { lat: el.lat, lon: el.lon };
  }
  for (const el of osmData.elements) {
    if (el.type !== 'way' || !el.tags?.name) continue;
    const rawName = el.tags.name;
    const normName = normalizeName(rawName);
    if (!normName) continue;
    const pts = (el.nodes || []).map(nid => nodes[nid]).filter(Boolean);
    if (pts.length === 0) continue;
    if (!streets[normName]) streets[normName] = [];
    streets[normName].push(...pts);
  }
  return streets;
}

function findIntersection(nameA, nameB, streets, toleranceM = 50) {
  const ptsA = streets[nameA];
  const ptsB = streets[nameB];
  if (!ptsA || !ptsB) return null;
  let best = null, bestDist = toleranceM;
  for (const a of ptsA) {
    for (const b of ptsB) {
      const d = haversine(a.lat, a.lon, b.lat, b.lon);
      if (d < bestDist) { bestDist = d; best = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 }; }
    }
  }
  return best;
}

// ── Nominatim ────────────────────────────────────────────────────────────────
const nomCachePath = join(root, 'data/cache/nominatim.json');
const nomCache = existsSync(nomCachePath) ? JSON.parse(readFileSync(nomCachePath, 'utf8')) : {};
let lastNomReq = 0;

async function queryNominatim(q, bbox) {
  const key = `${q}|${bbox.west.toFixed(3)},${bbox.south.toFixed(3)},${bbox.east.toFixed(3)},${bbox.north.toFixed(3)}`;
  if (nomCache[key] !== undefined) return nomCache[key];
  // Rate limit: 1 req/sec
  const now = Date.now();
  const wait = 1100 - (now - lastNomReq);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastNomReq = Date.now();
  const params = new URLSearchParams({
    q,
    format: 'json',
    limit: 1,
    bounded: 1,
    viewbox: `${bbox.west},${bbox.north},${bbox.east},${bbox.south}`,
  });
  const url = `https://nominatim.openstreetmap.org/search?${params}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) { nomCache[key] = null; return null; }
    const data = await res.json();
    const result = data[0] ? { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) } : null;
    nomCache[key] = result;
    writeFileSync(nomCachePath, JSON.stringify(nomCache));
    return result;
  } catch { nomCache[key] = null; return null; }
}

const PLACE_PATTERNS = [
  /\bestaci[oó]n\s+\w[\w\s]+/i,
  /\bportal\s+\w[\w\s]+/i,
  /\bbarrio\s+\w[\w\s]+/i,
  /\bparque\s+\w[\w\s]+/i,
  /\bcentro\s+comercial\s+\w[\w\s]+/i,
  /\bpuente\s+\w[\w\s]+/i,  // only full names
  /\bhospital\s+\w[\w\s]+/i,
  /\buniversidad\s+\w[\w\s]+/i,
  /\baeroporto?\s+\w[\w\s]+/i,
  /\btermin(?:al|us)\s+\w[\w\s]+/i,
];

function extractPlace(text) {
  for (const re of PLACE_PATTERNS) {
    const m = text.match(re);
    if (m) return m[0].trim();
  }
  return null;
}

// ── Geocodificación de una alerta ────────────────────────────────────────────
async function geocodeAlert(alert, streets, bbox, geoFC, locNames) {
  const textParts = [alert.ubicacion, alert.texto].filter(Boolean);
  const primaryText = alert.ubicacion || '';
  // Split by ";" and use first segment (most complete)
  const firstSeg = primaryText.split(';')[0].trim();
  // Also consider tweet text for road refs
  const tweetRoads = extractRoadRefs((alert.texto || '').slice(0, 300));

  // 1. Try intersection from ubicacion
  const roads = extractRoadRefs(firstSeg);
  if (roads.length >= 2) {
    // Try all pairs
    for (let i = 0; i < roads.length - 1; i++) {
      for (let j = i + 1; j < roads.length; j++) {
        const pt = findIntersection(roads[i], roads[j], streets);
        if (pt) {
          const zone = pointInGeoJSON(pt.lat, pt.lon, geoFC);
          if (zone) return { lat: pt.lat, lon: pt.lon, precision: 'interseccion', zona_cod: zone.properties.cod, zona_nombre: zone.properties.nombre, metodo: `${roads[i]} × ${roads[j]}` };
        }
      }
    }
  }

  // 1b. Try tweet text roads combined with ubicacion roads
  if (roads.length === 1 && tweetRoads.length >= 1) {
    const allRoads = [...new Set([...roads, ...tweetRoads])];
    for (let i = 0; i < allRoads.length - 1; i++) {
      for (let j = i + 1; j < allRoads.length; j++) {
        const pt = findIntersection(allRoads[i], allRoads[j], streets);
        if (pt) {
          const zone = pointInGeoJSON(pt.lat, pt.lon, geoFC);
          if (zone) return { lat: pt.lat, lon: pt.lon, precision: 'interseccion', zona_cod: zone.properties.cod, zona_nombre: zone.properties.nombre, metodo: `${allRoads[i]} × ${allRoads[j]}` };
        }
      }
    }
  }

  // 2. Named place via Nominatim
  const placeQ = extractPlace(firstSeg) || extractPlace(primaryText);
  if (placeQ) {
    const pt = await queryNominatim(placeQ, bbox);
    if (pt) {
      const zone = pointInGeoJSON(pt.lat, pt.lon, geoFC);
      if (zone) return { lat: pt.lat, lon: pt.lon, precision: 'lugar', zona_cod: zone.properties.cod, zona_nombre: zone.properties.nombre, metodo: `nominatim:${placeQ}` };
    }
  }

  // 2b. Single road via first segment centroid from OSM nodes
  if (roads.length === 1 && streets[roads[0]]) {
    const pts = streets[roads[0]];
    const lat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
    const lon = pts.reduce((s, p) => s + p.lon, 0) / pts.length;
    const zone = pointInGeoJSON(lat, lon, geoFC);
    if (zone) return { lat, lon, precision: 'lugar', zona_cod: zone.properties.cod, zona_nombre: zone.properties.nombre, metodo: `osm-centroid:${roads[0]}` };
  }

  // 3. Zone from localidad/comuna name in full text
  const fullText = textParts.join(' ');
  const zoneFeat = findZoneByText(firstSeg, locNames) || findZoneByText(primaryText, locNames) || findZoneByText(fullText, locNames);
  if (zoneFeat && !zoneFeat.properties.rural) {
    const c = centroid(zoneFeat);
    // Add jitter to avoid all zone alerts stacking
    const jLat = (Math.random() - 0.5) * 0.008;
    const jLon = (Math.random() - 0.5) * 0.008;
    return { lat: c.lat + jLat, lon: c.lon + jLon, precision: 'zona', zona_cod: zoneFeat.properties.cod, zona_nombre: zoneFeat.properties.nombre, metodo: `zona:${zoneFeat.properties.nombre}` };
  }

  return null;
}

// ── Proceso por ciudad ────────────────────────────────────────────────────────
async function processCity(cityName, alerts, geo, locNames) {
  const slug = cityName.toLowerCase().replace('á','a').replace('é','e').replace('ó','o').replace('ú','u').replace('é','e').replace('medell','medellin').replace(/[^a-z]/g,'');
  const cleanSlug = cityName === 'Bogotá' ? 'bogota' : 'medellin';
  const cacheFile = join(root, `data/cache/osm_vias_${cleanSlug}.json`);
  const policiaFile = join(root, `data/geo/policia_${cleanSlug}.geojson`);
  const bbox = bboxOf(geo, 0.015);

  console.log(`\n=== ${cityName} (bbox: S${bbox.south.toFixed(3)} N${bbox.north.toFixed(3)} W${bbox.west.toFixed(3)} E${bbox.east.toFixed(3)}) ===`);

  const osmData = await getOsmVias(cityName, bbox, cacheFile);
  const streets = buildStreetIndex(osmData);
  console.log(`  ${Object.keys(streets).length} vías únicas en el índice`);

  await getOsmPolicia(cityName, bbox, policiaFile);

  const result = {};
  const stats = { interseccion: 0, lugar: 0, zona: 0, sin_punto: 0 };
  let done = 0;
  const withUbic = alerts.filter(a => a.ubicacion);

  for (const alert of alerts) {
    if (!alert.ubicacion) { stats.sin_punto++; continue; }
    try {
      const geo_res = await geocodeAlert(alert, streets, bbox, geo, locNames);
      if (geo_res) {
        result[alert.id] = geo_res;
        stats[geo_res.precision]++;
      } else {
        stats.sin_punto++;
      }
    } catch (e) {
      stats.sin_punto++;
    }
    done++;
    if (done % 50 === 0) process.stdout.write(`  ${done}/${withUbic.length} alertas procesadas\r`);
  }
  console.log(`\n  Cobertura: ${Object.keys(result).length}/${alerts.length} alertas con punto (${(Object.keys(result).length/alerts.length*100).toFixed(1)}%)`);
  console.log(`  Precisión: interseccion=${stats.interseccion} lugar=${stats.lugar} zona=${stats.zona} sin_punto=${stats.sin_punto}`);

  const pct = Object.keys(result).length / alerts.length;
  if (pct < 0.40) {
    console.warn(`  ⚠ Cobertura ${(pct*100).toFixed(1)}% < 40%. Revisar el parser.`);
  }

  return result;
}

// ── Muestra de 20 alertas para revisión ─────────────────────────────────────
function showSample(cityName, alerts, geoResult) {
  const withGeo = alerts.filter(a => geoResult[a.id]);
  const noGeo = alerts.filter(a => !geoResult[a.id]);
  const sample = [...withGeo.sort(() => Math.random()-0.5).slice(0, 12), ...noGeo.sort(()=>Math.random()-0.5).slice(0,8)];
  console.log(`\n--- ${cityName}: 20 ejemplos al azar ---`);
  sample.forEach(a => {
    const r = geoResult[a.id];
    const geo = r ? `✓ ${r.precision} (${r.metodo?.slice(0,50)})` : '✗ sin punto';
    console.log(`  [${a.id}] "${(a.ubicacion||'').slice(0,60)}" → ${geo}`);
  });
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('Dapper Security — Geocodificación de alertas');
  console.log(`User-Agent: ${UA}\n`);

  let bogResult = {}, medResult = {};

  try { bogResult = await processCity('Bogotá', bogAlerts, geoBogota, LOC_NAMES_BOG); }
  catch (e) { console.error('  Bogotá falló:', e.message); }

  try { medResult = await processCity('Medellín', medAlerts, geoMedellin, LOC_NAMES_MED); }
  catch (e) { console.error('  Medellín falló:', e.message); }

  const combined = { ...bogResult, ...medResult };
  writeFileSync(join(root, 'data/alertas_geo.json'), JSON.stringify(combined));
  console.log(`\n✓ data/alertas_geo.json — ${Object.keys(combined).length} alertas con coordenadas`);

  if (Object.keys(bogResult).length) showSample('Bogotá', bogAlerts, bogResult);
  if (Object.keys(medResult).length) showSample('Medellín', medAlerts, medResult);

  console.log('\n=== Resumen total ===');
  const bog_pct = (Object.keys(bogResult).length / bogAlerts.length * 100).toFixed(1);
  const med_pct = (Object.keys(medResult).length / medAlerts.length * 100).toFixed(1);
  console.log(`Bogotá:   ${Object.keys(bogResult).length}/${bogAlerts.length} (${bog_pct}%)`);
  console.log(`Medellín: ${Object.keys(medResult).length}/${medAlerts.length} (${med_pct}%)`);
}

main().catch(e => { console.error(e); process.exit(1); });
