// js/views/ciudadMap.js — Vista de ciudad con MapLibre GL JS

import { computeRiesgo, enrichGeo } from '../core/riesgo.js';

const CITY_CFG = {
  bogota:   { lat: 4.6097, lon: -74.0828, zoom: 11.2 },
  medellin: { lat: 6.2442, lon: -75.5636, zoom: 11.5 },
};

const NIVEL_FILL = {
  bajo:     '#2A2140', medio:    '#4D3A7A',
  alto:     '#7E62C2', muy_alto: '#C9B2FF', rural: '#16131F',
};
const NIVEL_LINE = {
  bajo:     '#4D3A7A', medio:    '#7E62C2',
  alto:     '#A98BFF', muy_alto: '#E8DBFF', rural: '#211D31',
};
const PRIO_COLOR = { Alta: '#FF6B86', Media: '#FFE45C', Baja: '#AEB3CC' };
const PRIO_WEIGHT_VAL = { Alta: 3, Media: 2, Baja: 1 };
const CITY_NAME = { bogota: 'Bogotá', medellin: 'Medellín' };
const cityAlerts = (alertas, cityId) => alertas.filter(a => a.ciudad === CITY_NAME[cityId]);

let _map = null, _city = null, _alertasGeo = null;
let _ventanaDias = 7, _familyFilter = '';

const fColParts = d => {
  const dt = typeof d === 'string' ? new Date(d + 'Z') : d;
  const m = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(dt).map(p => [p.type, p.value])
  );
  return { year: +m.year, mo: +m.month - 1, day: +m.day, hh: String(+m.hour).padStart(2,'0'), mm: String(+m.minute).padStart(2,'0') };
};
let _cai = null, _riesgoData = null, _enrichedGeo = null;
let _deps = null;
let _locMarker = null, _locPopup = null;
let _hasCai = false;
let _selectedZone = null;

const _SIMULATED_LOCS = {
  bogota:   { lat: 4.6486, lon: -74.0628 },
  medellin: { lat: 6.2088, lon: -75.5677 },
};

// ── Carga MapLibre desde CDN ─────────────────────────────────────────────────
let _maplibreReady = false;
function loadMapLibre() {
  if (_maplibreReady || window.maplibregl) { _maplibreReady = true; return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.min.js';
    script.onload = () => { _maplibreReady = true; resolve(); };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// ── Carga alertas_geo.json (una sola vez) ────────────────────────────────────
let _alertasGeoPromise = null;
function loadAlertasGeo() {
  if (_alertasGeoPromise) return _alertasGeoPromise;
  _alertasGeoPromise = fetch('./data/alertas_geo.json')
    .then(r => r.ok ? r.json() : {})
    .catch(() => ({}));
  return _alertasGeoPromise;
}

// ── Carga CAI (opcional) ──────────────────────────────────────────────────────
function loadCai(cityId) {
  return fetch(`./data/geo/policia_${cityId}.geojson`)
    .then(r => r.ok ? r.json() : null)
    .catch(() => null);
}

// ── Funciones auxiliares ─────────────────────────────────────────────────────
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function nearestCai(lat, lon, caiGeo) {
  if (!caiGeo?.features?.length) return null;
  let best = null, bestDist = Infinity;
  for (const f of caiGeo.features) {
    const [clon, clat] = f.geometry.coordinates;
    const d = haversine(lat, lon, clat, clon);
    if (d < bestDist) { bestDist = d; best = { name: f.properties.name, dist: Math.round(d) }; }
  }
  return best;
}

// ── Construye GeoJSON de alertas para el mapa ────────────────────────────────
function buildAlertGeo(alertas, alertasGeo, ventanaDias, refDate, familyFilter, cityId) {
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[cityId];
  const ventanaMs = ventanaDias * 24 * 3600 * 1000;
  const sinceDate = new Date(refDate.getTime() - ventanaMs);
  const features = [];

  for (const a of alertas) {
    if (cityId && { bogota:'Bogotá', medellin:'Medellín' }[cityId] !== a.ciudad) continue;
    if (familyFilter && a.familia !== familyFilter) continue;
    const geo = alertasGeo[a.id];
    if (!geo) continue;
    const alertDate = new Date(a.fecha + 'Z');
    if (alertDate < sinceDate || alertDate > refDate) continue;
    const days = (refDate - alertDate) / (24 * 3600 * 1000);
    const decay = Math.exp(-days / 3);
    const priW = PRIO_WEIGHT_VAL[a.prioridad] || 1;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [geo.lon, geo.lat] },
      properties: {
        id: a.id, prioridad: a.prioridad, familia: a.familia, clase: a.clase,
        fecha: a.fecha, zona_cod: String(geo.zona_cod), zona_nombre: geo.zona_nombre,
        heat_weight: priW * decay, prio_num: priW, precision: geo.precision,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

function buildHeatGeo(alertas, alertasGeo, familyFilter, cityId, ventanaDias, refDate) {
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[cityId];
  const ventanaMs = ventanaDias * 24 * 3600 * 1000;
  const sinceDate = new Date(refDate.getTime() - ventanaMs);
  const features = [];
  for (const a of alertas) {
    if (cityName && a.ciudad !== cityName) continue;
    if (familyFilter && a.familia !== familyFilter) continue;
    const alertDate = new Date(a.fecha + 'Z');
    if (alertDate < sinceDate || alertDate > refDate) continue;
    const geo = alertasGeo[a.id];
    if (!geo) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [geo.lon, geo.lat] },
      properties: { heat_weight: PRIO_WEIGHT_VAL[a.prioridad] || 1 },
    });
  }
  return { type: 'FeatureCollection', features };
}

// ── Recomienda para conductores ───────────────────────────────────────────────
function makeRecomendacion(nivel, alertasEnZona, t) {
  const obstruccion = alertasEnZona.find(a =>
    a.familia === 'Afectación vial' && a.clase === 'Obstrucción de vías' && a.vigente
  );
  if (obstruccion) {
    const loc = obstruccion.ubicacion ? ` (${obstruccion.ubicacion.split(';')[0].trim()})` : '';
    return t('citymap.rec_obstruction', { loc });
  }
  return t(`citymap.rec_${nivel}_gen`);
}

// ── Renderiza el panel de zona ────────────────────────────────────────────────
function renderZonePanel(zoneCod, panelEl) {
  if (!_deps || !_riesgoData) return;
  const { alertas, refDate, t, fmt, fmtPct, tVal, fDate, leidas, openSheet, getLang } = _deps;
  const alertasGeo = _alertasGeo;
  const r = _riesgoData[String(zoneCod)];
  if (!r) return;

  const geo = _enrichedGeo?.features.find(f => String(f.properties.cod) === String(zoneCod));
  const nombre = geo?.properties.nombre || String(zoneCod);
  const nivelKey = r.nivel;
  const nivelLabel = t(`citymap.risk_${nivelKey}`);
  const nivelClass = { bajo:'risk-bajo', medio:'risk-medio', alto:'risk-alto', muy_alto:'risk-muy-alto' }[nivelKey] || '';

  // Alertas en la zona en la ventana
  const ventanaMs = _ventanaDias * 24 * 3600 * 1000;
  const sinceDate = new Date(refDate.getTime() - ventanaMs);
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[_city];
  const alertasZona = alertas.filter(a => {
    const geo = alertasGeo[a.id];
    if (!geo || String(geo.zona_cod) !== String(zoneCod)) return false;
    if (a.ciudad !== cityName) return false;
    if (_familyFilter && a.familia !== _familyFilter) return false;
    return new Date(a.fecha + 'Z') >= sinceDate && new Date(a.fecha + 'Z') <= refDate;
  }).sort((a,b) => b.fecha.localeCompare(a.fecha));

  // Conteo por familia
  const famCount = {};
  alertasZona.forEach(a => { famCount[a.familia] = (famCount[a.familia] || 0) + 1; });
  const famRows = Object.entries(famCount).map(([fam, n]) =>
    `<div class="zone-fam-row"><span>${tVal('familia', fam)}</span><span class="mono">${n}</span></div>`
  ).join('') || `<div class="text-dim">${t('citymap.zone_no_alerts')}</div>`;

  const recom = makeRecomendacion(nivelKey, alertasZona, t);

  // Alertas recientes (top 4)
  const recents = alertasZona.slice(0, 4);
  const PIN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/></svg>';

  const stClass = e => ({'Alerta en curso':'st-curso','Alerta anticipada':'st-anticipada','Alerta pasada':'st-pasada','Actualización o cierre':'st-actualizacion','Informe':'st-informe'}[e] || 'st-informe');
  const pad = n => String(n).padStart(2,'0');
  const fDateTime = d => { const { year, mo, day, hh, mm } = fColParts(d); const ms = t('months.short'); return getLang() === 'en' ? `${ms[mo]} ${day}, ${year}, ${hh}:${mm}` : `${day} ${ms[mo]} ${year}, ${hh}:${mm}`; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const recentHtml = recents.length ? recents.map(a => {
    const r = leidas.has(a.id);
    return `<div class="mini${r ? ' is-read' : ''}" data-aid="${a.id}">
      <div class="top"><span class="src"><i class="led p-${esc(a.prioridad)}" aria-hidden="true"></i><span class="unread-dot"></span>${esc(a.fuente)}</span><span class="mono" style="white-space:nowrap">${fDateTime(a.fecha)}</span></div>
      <div class="cls"><b>${esc(tVal('familia', a.familia))}</b> › ${esc(tVal('clase', a.clase))}</div>
      <div class="tags"><span class="tag p-${esc(a.prioridad)}">${esc(tVal('prioridad', a.prioridad))}</span><span class="tag st ${stClass(a.estado_mostrado)}">${esc(tVal('estado', a.estado_mostrado))}</span>
        <button class="link-btn" data-open="${a.id}">${t('monitor.mini_see_more')}</button></div>
    </div>`;
  }).join('') : `<div class="text-dim">${t('citymap.zone_no_recent')}</div>`;

  const delitosLabel = r.crime_months.length
    ? r.crime_months.join(', ')
    : '—';

  panelEl.innerHTML = `
  <span class="corner tl"></span><span class="corner br"></span>
  <div class="panel-h">
    <span class="eyebrow">${t('citymap.zone_panel_eyebrow')}</span>
    <h2>${esc(nombre)}</h2>
    <div class="row"><span class="risk-badge ${nivelClass}">${nivelLabel}</span>
      <span style="font-size:12px;color:var(--text-soft)">${t('citymap.zone_risk_label')}</span></div>
  </div>
  <div class="zone-section">
    <h3 class="eyebrow">${t('citymap.zone_crime_label')}</h3>
    <div class="zone-crime-detail">
      <div>${t('citymap.zone_crime_cases', { n: fmt(r.crime_sum) })}</div>
      <div class="text-dim" style="font-size:12px">${delitosLabel}</div>
      <div class="text-dim" style="font-size:12px">${t('citymap.zone_crime_rank', { pos: r.crime_rank, total: r.total_zones })}</div>
    </div>
  </div>
  <div class="zone-section">
    <h3 class="eyebrow">${t('citymap.zone_alerts_label', { n: alertasZona.length })}</h3>
    ${famRows}
  </div>
  <div class="zone-section zone-rec">
    <h3 class="eyebrow">${t('citymap.zone_rec_label')}</h3>
    <p>${esc(recom)}</p>
  </div>
  <div class="zone-section">
    <h3 class="eyebrow">${t('citymap.zone_recent_title')}</h3>
    <div class="panel-list">${recentHtml}</div>
  </div>
  <div class="zone-section" style="padding-top:4px">
    <button class="btn btn-sm" data-save-zone="${esc(nombre)}">${t('notif.zones_save_btn')}</button>
  </div>`;
}

// ── Renderiza el panel de ciudad (sin zona seleccionada) ─────────────────────
function renderCityPanel(panelEl) {
  if (!_deps) return;
  const { t, fmt, fDateShort, alertas, refDate, leidas, openSheet, tVal, getLang } = _deps;
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[_city];
  const ventanaMs = _ventanaDias * 24 * 3600 * 1000;
  const sinceDate = new Date(refDate.getTime() - ventanaMs);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad = n => String(n).padStart(2,'0');
  const ms = ['months.short'];
  const stClass = e => ({'Alerta en curso':'st-curso','Alerta anticipada':'st-anticipada','Alerta pasada':'st-pasada','Actualización o cierre':'st-actualizacion','Informe':'st-informe'}[e] || 'st-informe');

  const cityAlerts = alertas.filter(a => a.ciudad === cityName);
  const windowAlerts = cityAlerts.filter(a => new Date(a.fecha + 'Z') >= sinceDate && new Date(a.fecha + 'Z') <= refDate);
  const list = cityAlerts.slice(0, 6);

  const fDT = d => { const { mo, day, hh, mm } = fColParts(d); const short = t('months.short'); return getLang() === 'en' ? `${short[mo]} ${day}, ${hh}:${mm}` : `${day} ${short[mo]}, ${hh}:${mm}`; };

  panelEl.innerHTML = `
  <span class="corner tl"></span><span class="corner br"></span>
  <div class="panel-h">
    <span class="eyebrow">${t('citymap.panel_eyebrow')}</span>
    <h2>${cityName}</h2>
    <div class="row"><span class="live" style="font-size:12px"><span class="dot" aria-hidden="true"></span>${t('monitor.panel_live')}</span></div>
    <div class="stats">
      <div class="stat"><b>${fmt(windowAlerts.length)}</b><span>${t('citymap.stat_window', { n: _ventanaDias })}</span></div>
    </div>
    <p class="text-dim" style="font-size:12px;margin:8px 0 0">${t('citymap.click_zone_hint')}</p>
  </div>
  <div class="panel-list">
    <h3 class="eyebrow">${t('monitor.latest_title')}</h3>
    ${list.map(a => {
      const r = leidas.has(a.id);
      return `<div class="mini${r ? ' is-read' : ''}" data-aid="${a.id}">
        <div class="top"><span class="src"><i class="led p-${esc(a.prioridad)}" aria-hidden="true"></i><span class="unread-dot"></span>${esc(a.fuente)}</span><span class="mono" style="white-space:nowrap">${fDT(a.fecha)}</span></div>
        <div class="cls"><b>${esc(tVal('familia', a.familia))}</b> › ${esc(tVal('clase', a.clase))}</div>
        <div class="tags"><span class="tag p-${esc(a.prioridad)}">${esc(tVal('prioridad', a.prioridad))}</span><span class="tag st ${stClass(a.estado_mostrado)}">${esc(tVal('estado', a.estado_mostrado))}</span>
          <button class="link-btn" data-open="${a.id}">${t('monitor.mini_see_more')}</button></div>
      </div>`;
    }).join('')}
  </div>`;
}

// ── Actualiza fuentes del mapa ────────────────────────────────────────────────
function updateAlertSource() {
  if (!_map || !_alertasGeo || !_deps) return;
  const { alertas, refDate } = _deps;
  const geo = buildAlertGeo(alertas, _alertasGeo, _ventanaDias, refDate, _familyFilter, _city);
  _map.getSource('alertas')?.setData(geo);
  const heatGeo = buildHeatGeo(alertas, _alertasGeo, _familyFilter, _city, _ventanaDias, refDate);
  _map.getSource('alertas-heat-src')?.setData(heatGeo);
  if (_selectedZone != null && _deps.panelEl) {
    renderZonePanel(_selectedZone, _deps.panelEl);
  }
}

function updateZoneSource() {
  if (!_map || !_riesgoData || !_enrichedGeo || !_deps) return;
  const { alertas, refDate } = _deps;
  const { geoFeatures, delitosData } = _deps;
  _riesgoData = computeRiesgo({ geoFeatures, alertasGeo: _alertasGeo || {}, alertas: cityAlerts(alertas, _city), delitosData, ventanaDias: _ventanaDias, refDate });
  _enrichedGeo = enrichGeo(geoFeatures, _riesgoData);
  _map.getSource('zonas')?.setData(_enrichedGeo);
  updateAlertSource();
}

// ── Controles overlay ─────────────────────────────────────────────────────────
function buildOverlayHTML(t, alertas, cityId) {
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[cityId];
  const familias = [...new Set(alertas.filter(a => a.ciudad === cityName).map(a => a.familia))].sort();
  const famOpts = `<option value="">${t('citymap.family_all')}</option>` +
    familias.map(f => `<option value="${f}">${f}</option>`).join('');
  return `
  <div class="city-overlay" id="cityOverlay">
    <div class="city-breadcrumb" id="cityBreadcrumb">
      <button class="link-btn" id="backToCol" aria-label="${t('citymap.back_to_colombia')}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>
        ${t('citymap.breadcrumb_colombia')}
      </button>
      <span class="bc-sep" aria-hidden="true">›</span>
      <span id="bcCity">${cityName}</span>
    </div>
    <div class="city-controls" id="cityControls">
      <div class="ctrl-group">
        <span class="ctrl-label">${t('citymap.window_label')}</span>
        <div class="chips" id="ventanaChips">
          <button class="chip" data-vent="1" aria-pressed="false">${t('citymap.window_24h')}</button>
          <button class="chip" data-vent="7" aria-pressed="true">${t('citymap.window_7d')}</button>
          <button class="chip" data-vent="30" aria-pressed="false">${t('citymap.window_30d')}</button>
        </div>
      </div>
      <div class="ctrl-group">
        <label class="ctrl-label" for="famFilter">${t('citymap.family_label')}</label>
        <select id="famFilter" class="ctrl-select">${famOpts}</select>
      </div>
    </div>
    <div class="city-layer-ctrl" id="layerCtrl">
      <label><input type="checkbox" id="chkZonas" checked> ${t('citymap.layer_zones')}</label>
      <label><input type="checkbox" id="chkHeat" checked> ${t('citymap.layer_heatmap')}</label>
      <label id="chkCaiWrap" hidden><input type="checkbox" id="chkCai" checked> ${t('citymap.layer_cai')}</label>
    </div>
    <button class="city-loc-btn" id="myLocBtn" title="${t('citymap.my_location')}">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8" stroke-opacity=".35"/></svg>
    </button>
  </div>
  <div class="city-legend" id="cityLegend">
    <div class="legend-title">${t('citymap.legend_risk_title')}</div>
    <div class="legend-rows">
      ${['bajo','medio','alto','muy_alto'].map(n => `<div class="legend-row"><i style="background:${NIVEL_FILL[n]};border:1px solid ${NIVEL_LINE[n]}"></i>${t('citymap.risk_'+n)}</div>`).join('')}
      ${_hasCai ? `<div class="legend-row" style="margin-top:5px"><i style="background:#38BDF8;border-radius:50%;width:12px;height:12px;flex:none"></i>${t('citymap.layer_cai')}</div>` : ''}
    </div>
    <div class="legend-note">${t('citymap.legend_location_note')}</div>
  </div>`;
}

// ── Inicializar mapa de ciudad ────────────────────────────────────────────────
export async function enterCityMap(cityId, deps) {
  _city = cityId;
  _deps = deps;
  _ventanaDias = 7;
  _familyFilter = '';

  const { container, panelEl, geoFeatures, alertas, delitosData, refDate, t, openSheet } = deps;

  // Cargar MapLibre + alertasGeo + CAI en paralelo
  const [, alertasGeo, caiData] = await Promise.all([
    loadMapLibre(),
    loadAlertasGeo(),
    loadCai(cityId),
  ]);
  _alertasGeo = alertasGeo;
  _cai = caiData;
  _hasCai = !!caiData?.features?.length;

  // Calcular riesgo
  _riesgoData = computeRiesgo({ geoFeatures, alertasGeo, alertas: cityAlerts(alertas, cityId), delitosData, ventanaDias: 7, refDate });
  _enrichedGeo = enrichGeo(geoFeatures, _riesgoData);

  // Limpiar contenido previo del contenedor
  container.innerHTML = '';

  // Inyectar overlay HTML
  const overlayDiv = document.createElement('div');
  overlayDiv.style.cssText = 'position:absolute;inset:0;z-index:5;pointer-events:none';
  overlayDiv.innerHTML = buildOverlayHTML(t, alertas, cityId);
  container.appendChild(overlayDiv);

  // Contenedor para MapLibre
  const mapEl = document.createElement('div');
  mapEl.id = 'cityMapEl';
  mapEl.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  container.insertBefore(mapEl, container.firstChild);

  // Crear mapa
  const cfg = CITY_CFG[cityId];
  _map = new maplibregl.Map({
    container: mapEl,
    style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    center: [cfg.lon, cfg.lat],
    zoom: cfg.zoom,
    attributionControl: true,
  });

  // Ajustar atribución
  _map.addControl(new maplibregl.AttributionControl({
    compact: true,
    customAttribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors, <a href="https://carto.com/attributions" target="_blank">CARTO</a>',
  }), 'bottom-right');

  _map.on('load', () => {
    // ── Fuentes ────────────────────────────────────────────────────────────
    _map.addSource('zonas', { type: 'geojson', data: _enrichedGeo });

    const alertGeo = buildAlertGeo(alertas, alertasGeo, 7, refDate, '', cityId);
    _map.addSource('alertas', { type: 'geojson', data: alertGeo });

    const heatGeo = buildHeatGeo(alertas, alertasGeo, '', cityId, 7, refDate);
    _map.addSource('alertas-heat-src', { type: 'geojson', data: heatGeo });

    if (_hasCai) {
      _map.addSource('cai', { type: 'geojson', data: _cai });
    }

    // ── Capas: zonas ───────────────────────────────────────────────────────
    _map.addLayer({
      id: 'zonas-fill',
      type: 'fill',
      source: 'zonas',
      paint: {
        'fill-color': ['match', ['get', 'risk_nivel'],
          'bajo', NIVEL_FILL.bajo, 'medio', NIVEL_FILL.medio,
          'alto', NIVEL_FILL.alto, 'muy_alto', NIVEL_FILL.muy_alto,
          '#16131F',
        ],
        'fill-opacity': ['case', ['==', ['get', 'risk_nivel'], 'rural'], 0.15, 0.55],
      },
    });
    _map.addLayer({
      id: 'zonas-line',
      type: 'line',
      source: 'zonas',
      paint: {
        'line-color': ['match', ['get', 'risk_nivel'],
          'bajo', NIVEL_LINE.bajo, 'medio', NIVEL_LINE.medio,
          'alto', NIVEL_LINE.alto, 'muy_alto', NIVEL_LINE.muy_alto,
          '#211D31',
        ],
        'line-width': 1.2,
      },
    });
    _map.addLayer({
      id: 'zonas-label',
      type: 'symbol',
      source: 'zonas',
      minzoom: 11.5,
      filter: ['!=', ['get', 'risk_nivel'], 'rural'],
      layout: {
        'text-field': ['get', 'nombre'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
        'text-max-width': 8,
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': '#E8E0F5',
        'text-halo-color': '#050507',
        'text-halo-width': 1.2,
      },
    });

    // ── Capas: heatmap ─────────────────────────────────────────────────────
    _map.addLayer({
      id: 'alertas-heat',
      type: 'heatmap',
      source: 'alertas-heat-src',
      maxzoom: 15,
      paint: {
        'heatmap-weight': ['interpolate', ['linear'], ['get', 'heat_weight'], 0, 0, 3, 1],
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 2.5],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 35, 15, 55],
        'heatmap-color': [
          'interpolate', ['linear'], ['heatmap-density'],
          0,   'rgba(255,220,80,0)',
          0.15,'rgba(255,210,60,0.55)',
          0.4, 'rgba(255,160,30,0.75)',
          0.7, 'rgba(255,80,30,0.85)',
          1,   'rgba(220,30,30,0.95)',
        ],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.9, 15, 0],
      },
    });

    // ── Capas: círculos de alerta (zoom alto) ──────────────────────────────
    _map.addLayer({
      id: 'alertas-circle',
      type: 'circle',
      source: 'alertas',
      minzoom: 13,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'prio_num'], 1, 5, 3, 9],
        'circle-color': ['match', ['get', 'prioridad'],
          'Alta', PRIO_COLOR.Alta, 'Media', PRIO_COLOR.Media, PRIO_COLOR.Baja,
        ],
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 0.85],
        'circle-stroke-color': '#050507',
        'circle-stroke-width': 1,
      },
    });

    // ── Capa: CAI y estaciones ──────────────────────────────────────────────
    if (_hasCai) {
      _map.addLayer({
        id: 'cai-circle',
        type: 'circle',
        source: 'cai',
        paint: {
          'circle-radius': 6,
          'circle-color': '#38BDF8',
          'circle-stroke-color': '#050507',
          'circle-stroke-width': 1.5,
        },
      });
      _map.addLayer({
        id: 'cai-label',
        type: 'symbol',
        source: 'cai',
        minzoom: 13,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 10,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
        },
        paint: {
          'text-color': '#38BDF8',
          'text-halo-color': '#050507',
          'text-halo-width': 1,
        },
      });
      document.getElementById('chkCaiWrap').hidden = false;
    }

    // ── Eventos del mapa ───────────────────────────────────────────────────
    _map.on('click', 'zonas-fill', e => {
      const cod = e.features[0]?.properties.cod;
      if (cod == null || e.features[0].properties.risk_nivel === 'rural') return;
      if (_selectedZone != null && String(_selectedZone) === String(cod)) {
        _selectedZone = null;
        renderCityPanel(panelEl);
      } else {
        _selectedZone = cod;
        renderZonePanel(cod, panelEl);
      }
    });
    _map.on('click', e => {
      if (_map.queryRenderedFeatures(e.point, { layers: ['zonas-fill'] }).length > 0) return;
      if (_selectedZone != null) { _selectedZone = null; renderCityPanel(panelEl); }
    });
    _map.on('click', 'alertas-circle', e => {
      const id = e.features[0]?.properties.id;
      if (id) openSheet(id);
      e.preventDefault();
    });

    // Cursor
    ['zonas-fill','alertas-circle'].forEach(layer => {
      _map.on('mouseenter', layer, () => { _map.getCanvas().style.cursor = 'pointer'; });
      _map.on('mouseleave', layer, () => { _map.getCanvas().style.cursor = ''; });
    });

    // Tooltip en alertas-circle
    const tooltip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'map-tt' });
    _map.on('mouseenter', 'alertas-circle', e => {
      const p = e.features[0]?.properties;
      if (!p) return;
      const { tVal, t: tv } = deps;
      tooltip.setLngLat(e.lngLat)
        .setHTML(`<b>${tVal('familia', p.familia)}</b><div>${tVal('prioridad', p.prioridad)}</div>`)
        .addTo(_map);
    });
    _map.on('mouseleave', 'alertas-circle', () => tooltip.remove());

    // Panel inicial
    renderCityPanel(panelEl);

    // Mostrar ubicación simulada automáticamente al cargar el mapa
    setTimeout(() => _doShowLocation(_SIMULATED_LOCS[cityId].lat, _SIMULATED_LOCS[cityId].lon, true), 600);
  });

  // ── Controles overlay: eventos ────────────────────────────────────────────
  // Need setTimeout para esperar que el DOM del overlay esté disponible
  setTimeout(() => {
    // Ventana de tiempo
    document.getElementById('ventanaChips')?.addEventListener('click', e => {
      const b = e.target.closest('[data-vent]');
      if (!b) return;
      _ventanaDias = Number(b.dataset.vent);
      document.querySelectorAll('#ventanaChips .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.vent === b.dataset.vent)));
      updateZoneSource();
      renderCityPanel(panelEl);
    });

    // Familia de alerta
    document.getElementById('famFilter')?.addEventListener('change', e => {
      _familyFilter = e.target.value;
      updateAlertSource();
    });

    // Layer toggles
    document.getElementById('chkZonas')?.addEventListener('change', e => {
      ['zonas-fill','zonas-line','zonas-label'].forEach(l => {
        if (_map.getLayer(l)) _map.setLayoutProperty(l, 'visibility', e.target.checked ? 'visible' : 'none');
      });
    });
    document.getElementById('chkHeat')?.addEventListener('change', e => {
      ['alertas-heat','alertas-circle'].forEach(l => {
        if (_map.getLayer(l)) _map.setLayoutProperty(l, 'visibility', e.target.checked ? 'visible' : 'none');
      });
    });
    document.getElementById('chkCai')?.addEventListener('change', e => {
      ['cai-circle','cai-label'].forEach(l => {
        if (_map.getLayer(l)) _map.setLayoutProperty(l, 'visibility', e.target.checked ? 'visible' : 'none');
      });
    });

    // Mi ubicación
    document.getElementById('myLocBtn')?.addEventListener('click', () => handleMyLocation());

    // Volver
    document.getElementById('backToCol')?.addEventListener('click', () => {
      deps.onBack?.();
    });

    // Pointer events on overlay items
    document.querySelectorAll('#cityOverlay .city-breadcrumb, #cityOverlay .city-controls, #cityOverlay .city-layer-ctrl, #cityOverlay .city-loc-btn, #cityOverlay .city-legend').forEach(el => {
      el.style.pointerEvents = 'auto';
    });
  }, 100);
}

// ── Mi ubicación ─────────────────────────────────────────────────────────────
function _doShowLocation(lat, lon, simulated) {
  if (!_map || !_deps) return;
  const { t, refDate, alertas } = _deps;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

  if (_locMarker) { _locMarker.remove(); _locMarker = null; }
  if (_locPopup) { _locPopup.remove(); _locPopup = null; }

  const el = document.createElement('div');
  el.className = 'my-loc-dot';
  _locMarker = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(_map);
  _map.flyTo({ center: [lon, lat], zoom: Math.max(_map.getZoom(), 13), duration: 800 });

  let zona = null, nivelLabel = '';
  if (_enrichedGeo) {
    for (const f of _enrichedGeo.features) {
      if (pointInPoly(lat, lon, f.geometry)) {
        zona = f.properties.nombre;
        nivelLabel = t(`citymap.risk_${f.properties.risk_nivel || 'bajo'}`);
        break;
      }
    }
  }

  const ventanaMs = _ventanaDias * 24 * 3600 * 1000;
  const sinceDate = new Date(refDate.getTime() - ventanaMs);
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[_city];
  let nearbyCount = 0;
  for (const a of alertas) {
    if (a.ciudad !== cityName) continue;
    const geo = _alertasGeo?.[a.id];
    if (!geo) continue;
    if (new Date(a.fecha + 'Z') < sinceDate || new Date(a.fecha + 'Z') > refDate) continue;
    if (haversine(lat, lon, geo.lat, geo.lon) <= 1000) nearbyCount++;
  }

  const nearest = nearestCai(lat, lon, _cai);
  const caiHtml = _hasCai && nearest
    ? `<div>${t('citymap.location_cai_nearby', { name: esc(nearest.name), dist: nearest.dist })}</div>`
    : (_hasCai ? '' : `<div class="text-dim">${t('citymap.location_no_cai')}</div>`);
  const zoneHtml = zona ? `<b>${t('citymap.location_card_zone', { zona: esc(zona) })}</b><div>${t('citymap.location_card_risk', { nivel: nivelLabel })}</div>` : '';

  _locPopup = new maplibregl.Popup({ closeButton: true, className: 'loc-popup', maxWidth: '240px' })
    .setLngLat([lon, lat])
    .setHTML(`<div class="loc-card">
      ${simulated ? `<div class="sim-badge">${t('citymap.location_simulated')}</div>` : ''}
      ${zoneHtml}
      <div>${t('citymap.location_alerts_nearby', { count: nearbyCount })}</div>
      ${caiHtml}
    </div>`)
    .addTo(_map);
}

function handleMyLocation() {
  if (!_map || !_deps) return;
  if ('geolocation' in navigator) {
    const timer = setTimeout(() => _doShowLocation(_SIMULATED_LOCS[_city].lat, _SIMULATED_LOCS[_city].lon, true), 4000);
    navigator.geolocation.getCurrentPosition(
      pos => { clearTimeout(timer); _doShowLocation(pos.coords.latitude, pos.coords.longitude, false); },
      () => { clearTimeout(timer); _doShowLocation(_SIMULATED_LOCS[_city].lat, _SIMULATED_LOCS[_city].lon, true); },
      { timeout: 3800, maximumAge: 60000 }
    );
  } else {
    _doShowLocation(_SIMULATED_LOCS[_city].lat, _SIMULATED_LOCS[_city].lon, true);
  }
}

// Point in polygon simple
function pointInPoly(lat, lon, geometry) {
  function ringContains(ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  if (geometry.type === 'Polygon') return ringContains(geometry.coordinates[0]);
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.some(poly => ringContains(poly[0]));
  return false;
}

// ── Actualiza i18n de la vista de ciudad ─────────────────────────────────────
export function refreshCityI18n(t, alertas) {
  const cityName = { bogota: 'Bogotá', medellin: 'Medellín' }[_city];
  const el = document.getElementById('bcCity');
  if (el) el.textContent = cityName;
  const backBtn = document.getElementById('backToCol');
  if (backBtn) backBtn.setAttribute('aria-label', t('citymap.back_to_colombia'));
  const famFilter = document.getElementById('famFilter');
  if (famFilter) {
    const familias = [...new Set(alertas.filter(a => a.ciudad === cityName).map(a => a.familia))].sort();
    famFilter.innerHTML = `<option value="">${t('citymap.family_all')}</option>` +
      familias.map(f => `<option value="${f}"${_familyFilter === f ? ' selected' : ''}>${f}</option>`).join('');
  }
}

// ── Destruye el mapa ──────────────────────────────────────────────────────────
export function exitCityMap() {
  if (_locMarker) { _locMarker.remove(); _locMarker = null; }
  if (_locPopup) { _locPopup.remove(); _locPopup = null; }
  if (_map) { _map.remove(); _map = null; }
  _city = null;
  _riesgoData = null;
  _enrichedGeo = null;
  _deps = null;
  _selectedZone = null;
}

export function isCityMapActive() {
  return !!_map;
}
