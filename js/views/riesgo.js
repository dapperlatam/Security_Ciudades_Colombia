// js/views/riesgo.js — Vista "Riesgo territorial post-elecciones"
// Carga diferida: datos y Chart.js solo se cargan al abrir la pestaña por primera vez.

import { t, getLang } from '../core/i18n.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ── Estado módulo ─────────────────────────────────────────────────────────────
let _ready   = false;   // datos cargados
let _loading = false;
let _chartJs = false;   // Chart.js inyectada
let _config  = null;

let _D = {};            // datos: { topo, votes, pol, conf, riesgo, camara, gob, alc,
                        //          peruDepts, peruVotes, peruPol, peruConf, peruCong,
                        //          coMatrix, peruMatrix, xm, xv, xt, xw, xea, xes, xet, xr, ty, tr }

let _st = {
  subTab: 'contexto',   // contexto | evolucion | matriz
  pais:   'colombia',   // colombia | peru
  paisT3: 'colombia',
  filtroGob: 'todas',
  filtroAlc: 'todas',
};

let _charts   = {};     // { id: Chart instance }
let _container = null;

// ── Colores del sistema original (conservados con significado) ────────────────
const CH = {
  blue:'#2a78d6', red:'#e34948', violet:'#4a3aa7', gray:'#888780', grayLight:'#c3c2b7',
  green:'#1baf7a', amber:'#eda100', redDark:'#993C1D',
};
const CAT_COLOR = {
  prioridad_maxima:'#E34948', prioridad_alta:'#E2841A', prioridad_media:'#E2A03A',
  vigilar:'#7861DB', riesgo_difuso:'#C2548A', rutinario:'#2c2f52',
};

// ── Carga de datos ────────────────────────────────────────────────────────────
const BASE = 'data/riesgo/';
const GEO_CO = 'data/geo/colombia.topo.json';

async function ensureChartJs() {
  if (_chartJs || typeof Chart !== 'undefined') { _chartJs = true; return; }
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js';
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
  _chartJs = true;
}

async function loadData() {
  if (_ready) return;
  if (_loading) { await new Promise(r => { const id = setInterval(() => { if (_ready) { clearInterval(id); r(); } }, 50); }); return; }
  _loading = true;
  const urls = [
    GEO_CO,
    BASE+'votes.json',
    BASE+'polarizacion.json',
    BASE+'conflictividad.json',
    BASE+'riesgo.json',
    BASE+'pacto_camara.json',
    BASE+'gobernaciones.json',
    BASE+'alcaldias_ph.json',
    BASE+'peru_depts.json',
    BASE+'peru_votes.json',
    BASE+'peru_polarizacion.json',
    BASE+'peru_conflictividad.json',
    BASE+'peru_congreso_jp.json',
    BASE+'co_matriz_riesgo.json',
    BASE+'peru_matriz_riesgo.json',
    BASE+'x_monthly.json',
    BASE+'x_verified.json',
    BASE+'x_tone.json',
    BASE+'x_words.json',
    BASE+'x_engagement_avg.json',
    BASE+'x_engagement_share.json',
    BASE+'x_engagement_tiers.json',
    BASE+'x_replies.json',
    BASE+'trends_yearly.json',
    BASE+'trends_regions.json',
  ];
  const results = await Promise.all(urls.map(u => fetch(u).then(r => r.json())));
  const [topo, votes, pol, conf, riesgo, camara, gob, alc,
         peruDepts, peruVotes, peruPol, peruConf, peruCong,
         coMatrix, peruMatrix,
         xm, xv, xt, xw, xea, xes, xet, xr, ty, tr] = results;

  const mpios = topojson.feature(topo, topo.objects.mpios);
  const depts = topojson.feature(topo, topo.objects.depts);

  _D = { mpios, depts, votes, pol, conf, riesgo, camara, gob, alc,
         peruDepts, peruVotes, peruPol, peruConf, peruCong,
         coMatrix, peruMatrix,
         xm, xv, xt, xw, xea, xes, xet, xr, ty, tr };
  _ready = true;
  _loading = false;
}

// ── Tooltip ───────────────────────────────────────────────────────────────────
function getTip() { return document.getElementById('tt'); }
function showTip(html, x, y) {
  const tip = getTip(); if (!tip) return;
  tip.innerHTML = html;
  tip.classList.add('on');
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let px = x + 14, py = y + 14;
  if (px + w > innerWidth - 8) px = x - w - 14;
  if (py + h > innerHeight - 8) py = y - h - 14;
  tip.style.left = px + 'px';
  tip.style.top  = py + 'px';
}
function hideTip() { const tip = getTip(); if (tip) tip.classList.remove('on'); }

// ── Mapas SVG con D3 ──────────────────────────────────────────────────────────
function clearMap(id) { const el = document.getElementById(id); if (el) el.innerHTML = ''; }

function drawSvgMap(containerId, features, colorFn, mousemoveFn) {
  const el = document.getElementById(containerId); if (!el) return;
  const W = el.clientWidth || 500, H = el.clientHeight || 500;
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('width', '100%').attr('height', '100%');
  const proj = d3.geoMercator().fitSize([W, H], { type: 'FeatureCollection', features });
  const path = d3.geoPath(proj);
  svg.selectAll('path').data(features).join('path')
    .attr('class', 'rz-path')
    .attr('d', path)
    .attr('fill', colorFn)
    .on('mousemove', mousemoveFn)
    .on('mouseleave', hideTip);
}

function dptLabel(raw) {
  return raw
    .replace('SANTAFE DE BOGOTA D.C', 'BOGOTÁ D.C.')
    .replace('ARCHIPIELAGO DE SAN ANDRES PROVIDENCIA Y SANTA CATALINA', 'SAN ANDRÉS Y PROVIDENCIA');
}

// ── MAP: Votos Colombia ───────────────────────────────────────────────────────
function drawVotesCo() {
  const colorScale = d3.scaleLinear().domain([-60, 0, 60]).range(['#2A9BD6','#384066','#E2A03A']).clamp(true);
  drawSvgMap('rz-map-votos', _D.mpios.features,
    d => { const v = _D.votes[d.id]; return v ? colorScale(v.margin) : '#2c2f52'; },
    (ev, d) => {
      const v = _D.votes[d.id]; if (!v) { hideTip(); return; }
      showTip(`<div class="t-title">${esc(v.mpio)}</div>
        <div class="t-dim">${esc(v.dpto)}</div>
        <div class="t-row"><span>${t('riesgo.cand_abelardo')}</span><span>${v.espriella_pct}%</span></div>
        <div class="t-row"><span>${t('riesgo.cand_cepeda')}</span><span>${v.cepeda_pct}%</span></div>
        <div class="t-row"><span>${t('riesgo.participacion')}</span><span>${v.participacion}%</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.votes);
  const wonE = vals.filter(v => v.winner === 'espriella').length;
  const wonC = vals.filter(v => v.winner === 'cepeda').length;
  const totE = vals.reduce((a,v) => a+v.espriella, 0);
  const totC = vals.reduce((a,v) => a+v.cepeda, 0);
  const el = document.getElementById('rz-stats-votos');
  if (el) el.innerHTML = `
    <div class="rz-stat"><b>${(totE/(totE+totC)*100).toFixed(1)}%</b>${esc(t('riesgo.cand_abelardo'))} (${wonE} ${t('riesgo.municipios')})</div>
    <div class="rz-stat"><b>${(totC/(totE+totC)*100).toFixed(1)}%</b>${esc(t('riesgo.cand_cepeda'))} (${wonC} ${t('riesgo.municipios')})</div>`;
}

// ── MAP: Polarización Colombia ────────────────────────────────────────────────
function drawPolCo() {
  const colorScale = d3.scaleLinear().domain([78, 87, 95]).range(['#2c2f52','#E2A03A','#E34948']).clamp(true);
  drawSvgMap('rz-map-pol', _D.mpios.features,
    d => { const v = _D.pol[d.id]; return (v && v.p26 != null) ? colorScale(v.p26) : '#2c2f52'; },
    (ev, d) => {
      const v = _D.pol[d.id]; if (!v) { hideTip(); return; }
      const trend = (v.p26 - v.p18).toFixed(1);
      const arrow = trend > 0 ? '↑' : (trend < 0 ? '↓' : '→');
      showTip(`<div class="t-title">${esc(v.mpio)}</div>
        <div class="t-dim">${esc(v.dpto)}</div>
        <div class="t-row"><span>2018</span><span>${v.p18 != null ? v.p18+'%' : 's/d'}</span></div>
        <div class="t-row"><span>2022</span><span>${v.p22 != null ? v.p22+'%' : 's/d'}</span></div>
        <div class="t-row"><span>2026</span><span>${v.p26}%</span></div>
        <div class="t-row"><span>${t('riesgo.cambio')} 18→26</span><span>${arrow} ${Math.abs(trend)} pts</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.pol).map(v => v.p26).filter(v => v != null);
  const avg = (vals.reduce((a,b) => a+b, 0)/vals.length).toFixed(1);
  const alta = vals.filter(v => v >= 90).length;
  const el = document.getElementById('rz-stats-pol');
  if (el) el.innerHTML = `
    <div class="rz-stat"><b>${avg}%</b>${t('riesgo.promedio_nacional')}</div>
    <div class="rz-stat"><b>${alta}</b>${t('riesgo.muni_pol_alta')}</div>`;
}

// ── MAP: Conflictividad Colombia ──────────────────────────────────────────────
function drawConfCo() {
  const vals = Object.values(_D.conf).filter(v => v != null);
  const maxV = d3.max(vals);
  const colorScale = d3.scaleLinear().domain([0, maxV*0.35, maxV]).range(['#2c2f52','#5723F5','#E34948']).clamp(true);
  drawSvgMap('rz-map-conf', _D.depts.features,
    d => { const v = _D.conf[d.properties.dpt]; return v != null ? colorScale(v) : '#2c2f52'; },
    (ev, d) => {
      const v = _D.conf[d.properties.dpt];
      const label = dptLabel(d.properties.dpt);
      showTip(`<div class="t-title">${esc(label)}</div>
        <div class="t-row"><span>${t('riesgo.eventos_2025')}</span><span>${v != null ? v : t('riesgo.sin_datos')}</span></div>`, ev.clientX, ev.clientY);
    }
  );
}

// ── MAP: Cámara PH ────────────────────────────────────────────────────────────
function drawCamaraPH() {
  const catColor = { dominio:'#84CC16', subrepresentada:'#2A9BD6', institucional:'#7861DB', sin_ph:'#2c2f52' };
  drawSvgMap('rz-map-camara', _D.depts.features,
    d => { const v = _D.camara[d.properties.dpt]; return v ? (catColor[v.categoria] || '#2c2f52') : '#2c2f52'; },
    (ev, d) => {
      const v = _D.camara[d.properties.dpt];
      const label = dptLabel(d.properties.dpt);
      if (!v) { hideTip(); return; }
      const catLabel = {
        dominio: t('riesgo.camara_dominio'),
        subrepresentada: t('riesgo.camara_subrep'),
        institucional: t('riesgo.camara_instit'),
        sin_ph: t('riesgo.camara_sin_ph'),
      }[v.categoria] || '';
      showTip(`<div class="t-title">${esc(label)}</div>
        <div class="t-row"><span>${t('riesgo.categoria')}</span><span>${esc(catLabel)}</span></div>
        <div class="t-row"><span>${t('riesgo.curules_ph')}</span><span>${v.curules_ph} / ${v.curules_totales} (${v.pct_ph}%)</span></div>
        <div class="t-row"><span>${t('riesgo.partido_ganador')}</span><span>${esc(v.partido_ganador)}</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.camara);
  const totalPH = vals.reduce((a,v) => a+v.curules_ph, 0);
  const nDom  = vals.filter(v => v.categoria === 'dominio').length;
  const nSub  = vals.filter(v => v.categoria === 'subrepresentada').length;
  const nInst = vals.filter(v => v.categoria === 'institucional').length;
  const el = document.getElementById('rz-stats-camara');
  if (el) el.innerHTML = `
    <div class="rz-stat"><b>${totalPH}</b>${t('riesgo.curules_total_ph')}</div>
    <div class="rz-stat" style="border-color:#84CC16"><b>${nDom}</b>${t('riesgo.deptos_dominio')}</div>
    <div class="rz-stat" style="border-color:#2A9BD6"><b>${nSub}</b>${t('riesgo.deptos_subrep')}</div>
    <div class="rz-stat" style="border-color:#7861DB"><b>${nInst}</b>${t('riesgo.deptos_instit')}</div>`;
}

// ── MAP: Gobernaciones ────────────────────────────────────────────────────────
function drawGobernaciones() {
  const catColor = { directo:'#84CC16', alianza:'#E2A03A' };
  drawSvgMap('rz-map-gob', _D.depts.features,
    d => {
      const v = _D.gob[d.properties.dpt]; if (!v) return '#2c2f52';
      if (_st.filtroGob !== 'todas' && v.categoria !== _st.filtroGob) return '#2c2f52';
      return catColor[v.categoria] || '#2c2f52';
    },
    (ev, d) => {
      const v = _D.gob[d.properties.dpt]; if (!v) { hideTip(); return; }
      const label = dptLabel(d.properties.dpt);
      const catLabel = v.categoria === 'directo' ? t('riesgo.gob_directo') : t('riesgo.gob_alianza');
      showTip(`<div class="t-title">${esc(label)}</div>
        <div class="t-row"><span>${t('riesgo.categoria')}</span><span>${esc(catLabel)}</span></div>
        <div class="t-row"><span>${t('riesgo.gobernador')}</span><span>${esc(v.gobernador)}</span></div>
        <div class="t-row"><span>${t('riesgo.partido')}</span><span>${esc(v.partido)}</span></div>
        <div class="t-row"><span>${t('riesgo.votos')}</span><span>${v.votos.toLocaleString('es-CO')} (${v.porcentaje}%)</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.gob);
  const nDir = vals.filter(v => v.categoria === 'directo').length;
  const nAl  = vals.filter(v => v.categoria === 'alianza').length;
  const el = document.getElementById('rz-stats-gob');
  if (el) el.innerHTML = `
    <div class="rz-stat" style="border-color:#84CC16"><b>${nDir}</b>${t('riesgo.directas')}</div>
    <div class="rz-stat" style="border-color:#E2A03A"><b>${nAl}</b>${t('riesgo.coalicion_alianza')}</div>`;
}

// ── MAP: Alcaldías ────────────────────────────────────────────────────────────
function drawAlcaldias() {
  drawSvgMap('rz-map-alc', _D.mpios.features,
    d => {
      const v = _D.alc[d.id]; if (!v) return '#2c2f52';
      if (_st.filtroAlc !== 'todas' && v.categoria !== _st.filtroAlc) return '#2c2f52';
      return v.categoria === 'directo' ? '#84CC16' : '#E2A03A';
    },
    (ev, d) => {
      const v = _D.alc[d.id]; if (!v) { hideTip(); return; }
      const catLabel = v.categoria === 'directo' ? t('riesgo.gob_directo') : t('riesgo.gob_alianza');
      showTip(`<div class="t-title">${esc(v.municipio)}</div>
        <div class="t-dim">${esc(v.dpto)}</div>
        <div class="t-row"><span>${t('riesgo.categoria')}</span><span>${esc(catLabel)}</span></div>
        <div class="t-row"><span>${t('riesgo.partido_local')}</span><span>${esc(v.partido_local)}</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const nAl = Object.values(_D.alc).filter(v => v.categoria === 'alianza').length;
  const el = document.getElementById('rz-stats-alc');
  if (el) el.innerHTML = `<div class="rz-stat" style="border-color:#E2A03A"><b>${nAl}</b>${t('riesgo.muni_coalicion')}</div>`;
}

// ── MAPS: Perú ────────────────────────────────────────────────────────────────
function drawVotesPe() {
  const colorScale = d3.scaleLinear().domain([-60, 0, 60]).range(['#2A9BD6','#384066','#E2A03A']).clamp(true);
  drawSvgMap('rz-map-votos-pe', _D.peruDepts.features,
    d => { const v = _D.peruVotes[d.properties.NOMBDEP]; return v ? colorScale(v.margin) : '#2c2f52'; },
    (ev, d) => {
      const v = _D.peruVotes[d.properties.NOMBDEP]; if (!v) { hideTip(); return; }
      showTip(`<div class="t-title">${esc(d.properties.NOMBDEP)}</div>
        <div class="t-row"><span>${t('riesgo.cand_fujimori')}</span><span>${v.fujimori_pct}%</span></div>
        <div class="t-row"><span>${t('riesgo.cand_sanchez')}</span><span>${v.sanchez_pct}%</span></div>
        <div class="t-row"><span>${t('riesgo.participacion')}</span><span>${v.participacion_pct}%</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.peruVotes).filter(v => v.depto !== 'Voto extranjero');
  const wonF = vals.filter(v => v.winner === 'fujimori').length;
  const wonS = vals.filter(v => v.winner === 'sanchez').length;
  const totF = vals.reduce((a,v) => a+v.fujimori, 0);
  const totS = vals.reduce((a,v) => a+v.sanchez, 0);
  const el = document.getElementById('rz-stats-votos-pe');
  if (el) el.innerHTML = `
    <div class="rz-stat"><b>${(totF/(totF+totS)*100).toFixed(1)}%</b>${esc(t('riesgo.cand_fujimori'))} (${wonF} ${t('riesgo.deptos')})</div>
    <div class="rz-stat"><b>${(totS/(totF+totS)*100).toFixed(1)}%</b>${esc(t('riesgo.cand_sanchez'))} (${wonS} ${t('riesgo.deptos')})</div>`;
}

function drawPolPe() {
  const colorScale = d3.scaleLinear().domain([40, 60, 85]).range(['#2c2f52','#E2A03A','#E34948']).clamp(true);
  drawSvgMap('rz-map-pol-pe', _D.peruDepts.features,
    d => { const v = _D.peruPol[d.properties.NOMBDEP]; return (v && v.p26 != null) ? colorScale(v.p26) : '#2c2f52'; },
    (ev, d) => {
      const v = _D.peruPol[d.properties.NOMBDEP]; if (!v) { hideTip(); return; }
      const trend = (v.p26 - v.p16).toFixed(1);
      const arrow = trend > 0 ? '↑' : (trend < 0 ? '↓' : '→');
      showTip(`<div class="t-title">${esc(d.properties.NOMBDEP)}</div>
        <div class="t-row"><span>2016</span><span>${v.p16 != null ? v.p16+'%' : 's/d'}${v.top2_2016 ? ' ('+v.top2_2016.join('+')+')' : ''}</span></div>
        <div class="t-row"><span>2021</span><span>${v.p21 != null ? v.p21+'%' : 's/d'}${v.top2_2021 ? ' ('+v.top2_2021.join('+')+')' : ''}</span></div>
        <div class="t-row"><span>2026</span><span>${v.p26}%${v.top2_2026 ? ' ('+v.top2_2026.join('+')+')' : ''}</span></div>
        <div class="t-row"><span>${t('riesgo.cambio')} 16→26</span><span>${arrow} ${Math.abs(trend)} pts</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.peruPol).map(v => v.p26).filter(v => v != null);
  const avg  = (vals.reduce((a,b) => a+b,0)/vals.length).toFixed(1);
  const alta = vals.filter(v => v >= 70).length;
  const el = document.getElementById('rz-stats-pol-pe');
  if (el) el.innerHTML = `
    <div class="rz-stat"><b>${avg}%</b>${t('riesgo.promedio_nacional')} 2026</div>
    <div class="rz-stat"><b>${alta}</b>${t('riesgo.deptos_pol_alta')}</div>`;
}

function drawConfPe() {
  const vals2 = Object.values(_D.peruConf).map(v => v.total).filter(v => v != null);
  const maxV = d3.max(vals2);
  const colorScale = d3.scaleLinear().domain([0, maxV*0.35, maxV]).range(['#2c2f52','#5723F5','#E34948']).clamp(true);
  drawSvgMap('rz-map-conf-pe', _D.peruDepts.features,
    d => { const v = _D.peruConf[d.properties.NOMBDEP]; return v ? colorScale(v.total) : '#2c2f52'; },
    (ev, d) => {
      const v = _D.peruConf[d.properties.NOMBDEP];
      showTip(`<div class="t-title">${esc(d.properties.NOMBDEP)}</div>
        <div class="t-row"><span>Total</span><span>${v ? v.total : t('riesgo.sin_datos')}</span></div>
        <div class="t-row"><span>${t('riesgo.activos')}</span><span>${v ? v.activo : '-'}</span></div>
        <div class="t-row"><span>${t('riesgo.latentes')}</span><span>${v ? v.latente : '-'}</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const total = vals2.reduce((a,b) => a+b, 0);
  const el = document.getElementById('rz-stats-conf-pe');
  if (el) el.innerHTML = `<div class="rz-stat"><b>${total}</b>${t('riesgo.casos_mapeados')}</div>`;
}

function drawCongresoPe() {
  const catColor = { primera_fuerza:'#84CC16', representacion:'#7861DB', sin_jp:'#2c2f52' };
  drawSvgMap('rz-map-congreso-pe', _D.peruDepts.features,
    d => { const v = _D.peruCong[d.properties.NOMBDEP]; return v ? (catColor[v.categoria] || '#2c2f52') : '#2c2f52'; },
    (ev, d) => {
      const v = _D.peruCong[d.properties.NOMBDEP]; if (!v) { hideTip(); return; }
      const catLabel = {primera_fuerza: t('riesgo.jp_primera'), representacion: t('riesgo.jp_rep'), sin_jp: t('riesgo.jp_sin')}[v.categoria] || '';
      showTip(`<div class="t-title">${esc(d.properties.NOMBDEP)}</div>
        <div class="t-row"><span>${t('riesgo.categoria')}</span><span>${esc(catLabel)}</span></div>
        <div class="t-row"><span>${t('riesgo.curules_jp')}</span><span>${v.curules_jp} / ${v.curules_totales} (${v.pct_jp}%)</span></div>
        <div class="t-row"><span>${t('riesgo.partido_mas_escanos')}</span><span>${esc(v.partido_mas_escanos)} (${v.escanos_partido_mas_escanos})</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.peruCong);
  const totalJP = vals.reduce((a,v) => a+v.curules_jp, 0);
  const nPrim = vals.filter(v => v.categoria === 'primera_fuerza').length;
  const nRep  = vals.filter(v => v.categoria === 'representacion').length;
  const el = document.getElementById('rz-stats-congreso-pe');
  if (el) el.innerHTML = `
    <div class="rz-stat"><b>${totalJP}</b>${t('riesgo.curules_jp_total')}</div>
    <div class="rz-stat" style="border-color:#84CC16"><b>${nPrim}</b>${t('riesgo.distritos_primera')}</div>
    <div class="rz-stat" style="border-color:#7861DB"><b>${nRep}</b>${t('riesgo.distritos_rep')}</div>`;
}

// ── MAP: Riesgo Colombia ──────────────────────────────────────────────────────
function drawRiesgoCo() {
  const CAT_LABEL = {
    prioridad_maxima: t('riesgo.cat_prioridad_maxima'), prioridad_alta: t('riesgo.cat_prioridad_alta'),
    prioridad_media: t('riesgo.cat_prioridad_media'), vigilar: t('riesgo.cat_vigilar'),
    riesgo_difuso: t('riesgo.cat_riesgo_difuso'), rutinario: t('riesgo.cat_rutinario'),
  };
  drawSvgMap('rz-map-riesgo-co', _D.mpios.features,
    d => { const v = _D.coMatrix[d.id]; return v ? (CAT_COLOR[v.categoria_final] || '#2c2f52') : '#2c2f52'; },
    (ev, d) => {
      const v = _D.coMatrix[d.id]; if (!v) { hideTip(); return; }
      showTip(`<div class="t-title">${esc(v.mpio)}</div>
        <div class="t-dim">${esc(v.dpto)}</div>
        <div class="t-row"><span>${t('riesgo.clasificacion')}</span><span>${esc(CAT_LABEL[v.categoria_final] || '')}</span></div>
        <div class="t-row"><span>${t('riesgo.riesgo_social')}</span><span style="text-transform:capitalize">${esc(v.riesgo_social)}</span></div>
        <div class="t-row"><span>${t('riesgo.cap_institucional')}</span><span style="text-transform:capitalize">${esc(v.capacidad_institucional)}</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.coMatrix);
  const nMax  = vals.filter(v => v.categoria_final === 'prioridad_maxima').length;
  const nAlta = vals.filter(v => v.categoria_final === 'prioridad_alta').length;
  const nDif  = vals.filter(v => v.categoria_final === 'riesgo_difuso').length;
  const el = document.getElementById('rz-stats-riesgo-co');
  if (el) el.innerHTML = `
    <div class="rz-stat" style="border-color:#E34948"><b>${nMax}</b>${t('riesgo.cat_prioridad_maxima')}</div>
    <div class="rz-stat" style="border-color:#E2841A"><b>${nAlta}</b>${t('riesgo.cat_prioridad_alta')}</div>
    <div class="rz-stat" style="border-color:#C2548A"><b>${nDif}</b>${t('riesgo.cat_riesgo_difuso')}</div>`;
  buildMatrix('rz-matrix-co', _D.coMatrix, 'capacidad_institucional', 'riesgo_social', t('riesgo.municipios'));
}

function drawRiesgoPe() {
  const CAT_LABEL = {
    prioridad_maxima: t('riesgo.cat_prioridad_maxima'), prioridad_alta: t('riesgo.cat_prioridad_alta'),
    prioridad_media: t('riesgo.cat_prioridad_media'), vigilar: t('riesgo.cat_vigilar'),
    riesgo_difuso: t('riesgo.cat_riesgo_difuso'), rutinario: t('riesgo.cat_rutinario'),
  };
  drawSvgMap('rz-map-riesgo-pe', _D.peruDepts.features,
    d => { const v = _D.peruMatrix[d.properties.NOMBDEP]; return v ? (CAT_COLOR[v.categoria_final] || '#2c2f52') : '#2c2f52'; },
    (ev, d) => {
      const v = _D.peruMatrix[d.properties.NOMBDEP]; if (!v) { hideTip(); return; }
      showTip(`<div class="t-title">${esc(d.properties.NOMBDEP)}</div>
        <div class="t-row"><span>${t('riesgo.clasificacion')}</span><span>${esc(CAT_LABEL[v.categoria_final] || '')}</span></div>
        <div class="t-row"><span>${t('riesgo.riesgo_social')}</span><span style="text-transform:capitalize">${esc(v.riesgo_social)}</span></div>
        <div class="t-row"><span>${t('riesgo.cap_institucional')}</span><span style="text-transform:capitalize">${esc(v.capacidad_institucional)}</span></div>`, ev.clientX, ev.clientY);
    }
  );
  const vals = Object.values(_D.peruMatrix);
  const nMax  = vals.filter(v => v.categoria_final === 'prioridad_maxima').length;
  const nAlta = vals.filter(v => v.categoria_final === 'prioridad_alta').length;
  const nDif  = vals.filter(v => v.categoria_final === 'riesgo_difuso').length;
  const el = document.getElementById('rz-stats-riesgo-pe');
  if (el) el.innerHTML = `
    <div class="rz-stat" style="border-color:#E34948"><b>${nMax}</b>${t('riesgo.cat_prioridad_maxima')}</div>
    <div class="rz-stat" style="border-color:#E2841A"><b>${nAlta}</b>${t('riesgo.cat_prioridad_alta')}</div>
    <div class="rz-stat" style="border-color:#C2548A"><b>${nDif}</b>${t('riesgo.cat_riesgo_difuso')}</div>`;
  buildMatrix('rz-matrix-pe', _D.peruMatrix, 'capacidad_institucional', 'riesgo_social', t('riesgo.deptos'));
}

function buildMatrix(containerId, unitsData, capField, riskField, unitWord) {
  const CAT_LABEL_M = {
    prioridad_maxima: t('riesgo.cat_prioridad_maxima'), prioridad_alta: t('riesgo.cat_prioridad_alta'),
    prioridad_media: t('riesgo.cat_prioridad_media'), vigilar: t('riesgo.cat_vigilar'),
    riesgo_difuso: t('riesgo.cat_riesgo_difuso'), rutinario: t('riesgo.cat_rutinario'),
  };
  const MATRIX_LABEL = {
    alta:  { bajo:'vigilar', medio:'prioridad_alta',  alto:'prioridad_maxima' },
    media: { bajo:'rutinario', medio:'prioridad_media', alto:'prioridad_alta' },
    baja:  { bajo:'rutinario', medio:'rutinario',       alto:'riesgo_difuso'  },
  };
  const capLevels  = ['alta','media','baja'];
  const riskLevels = ['bajo','medio','alto'];
  const counts = {};
  capLevels.forEach(c => { counts[c] = {}; riskLevels.forEach(r => counts[c][r] = 0); });
  Object.values(unitsData).forEach(v => {
    const c = v[capField], r = v[riskField];
    if (counts[c] && counts[c][r] !== undefined) counts[c][r]++;
  });
  const colW = 130, colGap = 7, rowH = 85, rowGap = 7;
  const gridX0 = 85, gridY0 = 46;
  const viewH = gridY0 + capLevels.length * (rowH + rowGap) + 10;
  let svg = `<svg width="100%" viewBox="0 0 575 ${viewH}" style="display:block">`;
  riskLevels.forEach((r, ci) => {
    const x = gridX0 + ci * (colW + colGap);
    svg += `<text x="${x + colW/2}" y="28" text-anchor="middle" font-size="12" fill="var(--text-soft)">${t('riesgo.riesgo_nivel')} ${r}</text>`;
  });
  capLevels.forEach((cap, ri) => {
    const y = gridY0 + ri * (rowH + rowGap);
    svg += `<text x="${gridX0 - 10}" y="${y + rowH/2 - 6}" text-anchor="end" dominant-baseline="central" font-size="12" fill="var(--text-soft)">${t('riesgo.cap_nivel')} ${cap}</text>`;
    riskLevels.forEach((risk, ci) => {
      const x = gridX0 + ci * (colW + colGap);
      const label = MATRIX_LABEL[cap][risk];
      const n = counts[cap][risk];
      svg += `<rect x="${x}" y="${y}" width="${colW}" height="${rowH}" rx="8" fill="${CAT_COLOR[label]}" opacity="0.9"/>`;
      svg += `<text x="${x + colW/2}" y="${y + 32}" text-anchor="middle" font-size="20" font-weight="600" fill="#fff">${n}</text>`;
      svg += `<text x="${x + colW/2}" y="${y + 52}" text-anchor="middle" font-size="10.5" fill="#fff" opacity="0.9">${esc(unitWord)}</text>`;
      svg += `<text x="${x + colW/2}" y="${y + 68}" text-anchor="middle" font-size="10" fill="#fff" opacity="0.85">${esc(CAT_LABEL_M[label] || '')}</text>`;
    });
  });
  svg += '</svg>';
  const el = document.getElementById(containerId); if (el) el.innerHTML = svg;
}

// ── Gráficas Chart.js ─────────────────────────────────────────────────────────
function noLegend(extra) {
  return Object.assign({
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: { grid: { color: '#22254a' } }, y: { grid: { color: '#22254a' }, beginAtZero: true } },
  }, extra || {});
}

function mkChart(id, type, data, options) {
  const el = document.getElementById(id); if (!el) return;
  if (_charts[id]) { _charts[id].destroy(); delete _charts[id]; }
  Chart.defaults.color = '#ABA6BF';
  Chart.defaults.font.family = '"Outfit", system-ui, sans-serif';
  Chart.defaults.font.size = 11;
  Chart.defaults.borderColor = '#211D31';
  _charts[id] = new Chart(el, { type, data, options });
}

function drawCharts() {
  const { xm, xv, xt, xw, xea, xes, xet, xr, ty, tr } = _D;

  mkChart('rz-ch-xmonthly', 'line', {
    labels: xm.months,
    datasets: [
      { label: 'Colombia', data: xm.colombia, borderColor: CH.blue, backgroundColor: CH.blue+'22', fill: true, tension: 0.25, pointRadius: 3 },
      { label: 'Perú',    data: xm.peru,    borderColor: CH.red,  backgroundColor: CH.red+'22',  fill: true, tension: 0.25, pointRadius: 3 },
    ],
  }, noLegend({ scales: { x: { ticks: { autoSkip: false, maxRotation: 45 }, grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#22254a' } } } }));

  mkChart('rz-ch-xverif', 'bar', {
    labels: ['Colombia','Perú'],
    datasets: [
      { label: t('riesgo.verificada'),    data: [xv.colombia.verificada,    xv.peru.verificada],    backgroundColor: CH.blue,      borderRadius: 4 },
      { label: t('riesgo.no_verificada'), data: [xv.colombia.no_verificada, xv.peru.no_verificada], backgroundColor: CH.grayLight, borderRadius: 4 },
    ],
  }, noLegend({ indexAxis: 'y', scales: { x: { stacked: true, grid: { color: '#22254a' } }, y: { stacked: true, grid: { display: false } } } }));

  mkChart('rz-ch-xtone', 'bar', {
    labels: ['Colombia','Perú'],
    datasets: [
      { label: t('riesgo.critico'),   data: [xt.colombia.critico,   xt.peru.critico],   backgroundColor: CH.red,      borderRadius: 4 },
      { label: t('riesgo.favorable'), data: [xt.colombia.favorable, xt.peru.favorable], backgroundColor: CH.green,    borderRadius: 4 },
      { label: t('riesgo.neutro'),    data: [xt.colombia.neutro,    xt.peru.neutro],    backgroundColor: CH.grayLight, borderRadius: 4 },
    ],
  }, noLegend({ indexAxis: 'y', scales: { x: { stacked: true, grid: { color: '#22254a' } }, y: { stacked: true, grid: { display: false } } } }));

  mkChart('rz-ch-words-co', 'bar', {
    labels: xw.colombia.labels.slice().reverse(),
    datasets: [{ data: xw.colombia.values.slice().reverse(), backgroundColor: CH.blue, borderRadius: 4 }],
  }, noLegend({ indexAxis: 'y', scales: { x: { grid: { color: '#22254a' } }, y: { grid: { display: false } } } }));

  mkChart('rz-ch-words-pe', 'bar', {
    labels: xw.peru.labels.slice().reverse(),
    datasets: [{ data: xw.peru.values.slice().reverse(), backgroundColor: CH.red, borderRadius: 4 }],
  }, noLegend({ indexAxis: 'y', scales: { x: { grid: { color: '#22254a' } }, y: { grid: { display: false } } } }));

  mkChart('rz-ch-engavg', 'bar', {
    labels: ['Colombia','Perú'],
    datasets: [
      { label: t('riesgo.verificada'),    data: [xea.colombia.verificada,    xea.peru.verificada],    backgroundColor: CH.blue,      borderRadius: 4 },
      { label: t('riesgo.no_verificada'), data: [xea.colombia.no_verificada, xea.peru.no_verificada], backgroundColor: CH.grayLight, borderRadius: 4 },
    ],
  }, noLegend());

  mkChart('rz-ch-engshare', 'bar', {
    labels: ['Colombia','Perú'],
    datasets: [
      { label: t('riesgo.verificada'),    data: [xes.colombia.verificada,    xes.peru.verificada],    backgroundColor: CH.blue,      borderRadius: 4 },
      { label: t('riesgo.no_verificada'), data: [xes.colombia.no_verificada, xes.peru.no_verificada], backgroundColor: CH.grayLight, borderRadius: 4 },
    ],
  }, noLegend({ indexAxis: 'y', scales: { x: { stacked: true, max: 100, grid: { color: '#22254a' } }, y: { stacked: true, grid: { display: false } } } }));

  mkChart('rz-ch-engtiers', 'bar', {
    labels: [t('riesgo.eng_bajo'), t('riesgo.eng_medio'), t('riesgo.eng_alto')],
    datasets: [
      { label: 'Colombia', data: [xet.colombia.bajo, xet.colombia.medio, xet.colombia.alto], backgroundColor: CH.blue, borderRadius: 4 },
      { label: 'Perú',    data: [xet.peru.bajo,    xet.peru.medio,    xet.peru.alto],    backgroundColor: CH.red,  borderRadius: 4 },
    ],
  }, noLegend());

  mkChart('rz-ch-replies', 'bar', {
    labels: [`Colombia (${xr.colombia.total} ${t('riesgo.resp')})`, `Perú (${xr.peru.total} ${t('riesgo.resp')})`],
    datasets: [
      { label: t('riesgo.neutro'),   data: [xr.colombia.neutro,  xr.peru.neutro],  backgroundColor: CH.grayLight, borderRadius: 4 },
      { label: t('riesgo.incita'),   data: [xr.colombia.incita,  xr.peru.incita],  backgroundColor: CH.green,     borderRadius: 4 },
      { label: t('riesgo.rechaza'),  data: [xr.colombia.rechaza, xr.peru.rechaza], backgroundColor: CH.red,       borderRadius: 4 },
    ],
  }, noLegend({ indexAxis: 'y', scales: { x: { stacked: true, grid: { color: '#22254a' } }, y: { stacked: true, grid: { display: false } } } }));

  mkChart('rz-ch-trends-co', 'line', {
    labels: ty.years,
    datasets: [
      { label: 'desobediencia civil',       data: ty.colombia.dc,       borderColor: CH.blue,    backgroundColor: 'transparent', borderWidth: 2, pointRadius: 1.5, tension: 0.2 },
      { label: 'qué es desobediencia civil', data: ty.colombia.qe,       borderColor: CH.violet,  backgroundColor: 'transparent', borderWidth: 2, borderDash: [5,3], pointRadius: 1.5, tension: 0.2 },
      { label: t('riesgo.combinado'),        data: ty.colombia.combinado, borderColor: CH.gray,    backgroundColor: CH.gray+'15',  borderWidth: 1.5, borderDash: [2,2], pointRadius: 0, tension: 0.2, fill: true },
    ],
  }, noLegend({ scales: { x: { ticks: { autoSkip: false, maxRotation: 60 }, grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#22254a' } } } }));

  mkChart('rz-ch-trends-pe', 'line', {
    labels: ty.years,
    datasets: [
      { label: 'desobediencia civil',        data: ty.peru.dc,       borderColor: CH.red,     backgroundColor: 'transparent', borderWidth: 2, pointRadius: 1.5, tension: 0.2 },
      { label: 'qué es desobediencia civil',  data: ty.peru.qe,       borderColor: CH.redDark, backgroundColor: 'transparent', borderWidth: 2, borderDash: [5,3], pointRadius: 1.5, tension: 0.2 },
      { label: t('riesgo.combinado'),          data: ty.peru.combinado, borderColor: CH.gray,    backgroundColor: CH.gray+'15',  borderWidth: 1.5, borderDash: [2,2], pointRadius: 0, tension: 0.2, fill: true },
    ],
  }, noLegend({ scales: { x: { ticks: { autoSkip: false, maxRotation: 60 }, grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#22254a' } } } }));

  mkChart('rz-ch-trends-reg-co', 'bar', {
    labels: tr.colombia.labels.slice().reverse(),
    datasets: [{ data: tr.colombia.values.slice().reverse(), backgroundColor: CH.blue, borderRadius: 4 }],
  }, noLegend({ indexAxis: 'y', scales: { x: { grid: { color: '#22254a' } }, y: { grid: { display: false } } } }));

  mkChart('rz-ch-trends-reg-pe', 'bar', {
    labels: tr.peru.labels.slice().reverse(),
    datasets: [{ data: tr.peru.values.slice().reverse(), backgroundColor: CH.red, borderRadius: 4 }],
  }, noLegend({ indexAxis: 'y', scales: { x: { grid: { color: '#22254a' } }, y: { grid: { display: false } } } }));
}

// ── Render de Colombia ─────────────────────────────────────────────────────────
function redrawColombia() {
  ['rz-map-votos','rz-map-pol','rz-map-conf','rz-map-camara','rz-map-gob','rz-map-alc'].forEach(clearMap);
  drawVotesCo(); drawPolCo(); drawConfCo(); drawCamaraPH(); drawGobernaciones(); drawAlcaldias();
}
function redrawPeru() {
  ['rz-map-votos-pe','rz-map-pol-pe','rz-map-conf-pe','rz-map-congreso-pe'].forEach(clearMap);
  drawVotesPe(); drawPolPe(); drawConfPe(); drawCongresoPe();
}
function redrawRiesgo() {
  if (_st.paisT3 === 'colombia') { clearMap('rz-map-riesgo-co'); drawRiesgoCo(); }
  else { clearMap('rz-map-riesgo-pe'); drawRiesgoPe(); }
}

// ── HTML de sub-tabs ──────────────────────────────────────────────────────────
function metodNote(html, amber) {
  const style = amber ? ' style="border-left-color:#FFE45C;background:rgba(255,228,92,0.07)"' : '';
  return `<div class="rz-method"${style}>${html}</div>`;
}
function rzStat(html) { return `<div class="rz-stat-row">${html}</div>`; }
function rzCard(inner, minH) { return `<div class="rz-card"${minH ? ` style="min-height:${minH}px"` : ''}>${inner}</div>`; }
function rzChCard(inner) { return `<div class="rz-chart-card">${inner}</div>`; }
function rzChWrap(id, tall, h) { return `<div class="rz-ch-wrap${tall?' rz-ch-tall':''}"${h?` style="height:${h}px"`:''}><canvas id="${id}"></canvas></div>`; }
function rzSectionSub(text) { return `<div class="rz-section-sub">${esc(text)}</div>`; }
function rzLegend(items) {
  return `<div class="rz-legend">${items.map(i =>
    typeof i === 'string'
      ? `<span class="rz-legend-grad" style="background:${i}"></span>`
      : `<span><span class="rz-swatch" style="background:${i[0]}"></span>${esc(i[1])}</span>`
  ).join('')}</div>`;
}
function rzDesc(text) { return `<p class="rz-desc">${esc(text)}</p>`; }
function rzFilterRow(map, activeVal, opts) {
  return `<div class="rz-filter-row">${opts.map(([val, label]) =>
    `<button class="rz-filter-btn${activeVal===val?' is-active':''}" data-map="${esc(map)}" data-cat="${esc(val)}">${esc(label)}</button>`
  ).join('')}</div>`;
}

function htmlContexto() {
  const co = _st.pais === 'colombia';
  const L = getLang();
  return `
  <div class="rz-filter-row" id="rz-country-btns">
    <button class="rz-filter-btn${co?' is-active':''}" data-pais="colombia">Colombia</button>
    <button class="rz-filter-btn${!co?' is-active':''}" data-pais="peru">Perú</button>
  </div>

  ${co ? htmlContextoColombia() : htmlContextoPeru()}
  `;
}

function htmlContextoColombia() {
  return `
  <div id="rz-pais-colombia">
  <div class="rz-map-grid">

    <div class="rz-card">
      <h3>${esc(t('riesgo.co_votos_titulo'))}</h3>
      ${rzDesc(t('riesgo.co_votos_desc'))}
      <div class="rz-mapwrap" id="rz-map-votos"></div>
      ${rzLegend([['#E2A03A', t('riesgo.cand_abelardo')], 'linear-gradient(90deg,#2A9BD6,#384066,#E2A03A)', ['#2A9BD6', t('riesgo.cand_cepeda')]])}
      <div id="rz-stats-votos"></div>
      <footer class="rz-source">${esc(t('riesgo.fuente_registraduria'))}</footer>
    </div>

    <div class="rz-card">
      <h3>${esc(t('riesgo.co_pol_titulo'))}</h3>
      ${rzDesc(t('riesgo.co_pol_desc'))}
      <div class="rz-mapwrap" id="rz-map-pol"></div>
      ${rzLegend([t('riesgo.menor'), 'linear-gradient(90deg,#2c2f52,#E2A03A,#E34948)', t('riesgo.mayor')])}
      <div id="rz-stats-pol"></div>
      <footer class="rz-source">${esc(t('riesgo.fuente_registraduria'))}</footer>
    </div>

    <div class="rz-card rz-card-full">
      <h3>${esc(t('riesgo.co_conf_titulo'))}</h3>
      ${rzDesc(t('riesgo.co_conf_desc'))}
      <div class="rz-conf-top">
        <div class="rz-mapwrap" id="rz-map-conf"></div>
        <div class="rz-conf-stat-box">
          <div class="rz-conf-big">4.039</div>
          <div class="rz-conf-big-label">${esc(t('riesgo.conf_eventos_label'))}</div>
          <div class="rz-conf-big2">536</div>
          <div class="rz-conf-big-label">${esc(t('riesgo.municipios'))}</div>
        </div>
      </div>
      ${rzLegend([t('riesgo.menos_eventos'), 'linear-gradient(90deg,#2c2f52,#5723F5,#E34948)', t('riesgo.mas_eventos')])}
      <div class="rz-conf-bottom">
        <div class="rz-conf-col">
          <h4>${esc(t('riesgo.mecanismos'))}</h4>
          <div class="rz-conf-item"><b>41%</b> ${esc(t('riesgo.mec_bloqueos'))}</div>
          <div class="rz-conf-item"><b>39%</b> ${esc(t('riesgo.mec_plantones'))}</div>
          <div class="rz-conf-item"><b>5%</b> ${esc(t('riesgo.mec_marchas'))}</div>
          <div class="rz-conf-item"><b>15%</b> ${esc(t('riesgo.mec_otros'))}</div>
        </div>
        <div class="rz-conf-col">
          <h4>${esc(t('riesgo.tipologia'))}</h4>
          <div class="rz-conf-item"><b>18%</b> ${esc(t('riesgo.tip_laborales'))}</div>
          <div class="rz-conf-item"><b>13%</b> ${esc(t('riesgo.tip_servicios'))}</div>
          <div class="rz-conf-item"><b>12%</b> ${esc(t('riesgo.tip_estado'))}</div>
          <div class="rz-conf-item"><b>11%</b> ${esc(t('riesgo.tip_educacion'))}</div>
        </div>
        <div class="rz-conf-col">
          <h4>${esc(t('riesgo.gestion_defensorial'))}</h4>
          <div class="rz-conf-item"><b>384</b> ${esc(t('riesgo.gest_dialogos'))}</div>
          <div class="rz-conf-item"><b>1.008</b> ${esc(t('riesgo.gest_capacitadas'))}</div>
          <div class="rz-conf-item"><b>56</b> ${esc(t('riesgo.gest_acuerdos'))}</div>
        </div>
      </div>
      <footer class="rz-source">${esc(t('riesgo.fuente_defensoria_co'))}</footer>
    </div>

  </div>

  ${rzSectionSub(t('riesgo.co_legis_sub'))}
  <div class="rz-card">
    <h3>${esc(t('riesgo.co_camara_titulo'))}</h3>
    ${rzDesc(t('riesgo.co_camara_desc'))}
    ${metodNote(`<b>${esc(t('riesgo.co_camara_dominio_label'))}</b> ${esc(t('riesgo.co_camara_dominio_txt'))}<br><br>
      <b>${esc(t('riesgo.co_camara_subrep_label'))}</b> ${esc(t('riesgo.co_camara_subrep_txt'))}<br><br>
      <b>${esc(t('riesgo.co_camara_instit_label'))}</b> ${esc(t('riesgo.co_camara_instit_txt'))}`)}
    ${metodNote(t('riesgo.co_camara_senado_nota'), true)}
    <div class="rz-mapwrap" id="rz-map-camara" style="min-height:460px"></div>
    ${rzLegend([
      ['#84CC16', t('riesgo.camara_dominio')],
      ['#2A9BD6', t('riesgo.camara_subrep')],
      ['#7861DB', t('riesgo.camara_instit')],
      ['#2c2f52', t('riesgo.camara_sin_ph')],
    ])}
    <div id="rz-stats-camara"></div>
    <footer class="rz-source">${esc(t('riesgo.fuente_registraduria_camara'))}</footer>
  </div>

  ${rzSectionSub(t('riesgo.co_territ_sub'))}
  <p class="rz-desc" style="max-width:860px;margin:0 0 16px">${esc(t('riesgo.co_territ_intro'))}</p>

  <div class="rz-map-grid">

    <div class="rz-card">
      <h3>${esc(t('riesgo.co_gob_titulo'))}</h3>
      ${rzDesc(t('riesgo.co_gob_desc'))}
      ${rzFilterRow('gob', _st.filtroGob, [
        ['todas', t('riesgo.todas')],
        ['directo', t('riesgo.gob_directo')],
        ['alianza', t('riesgo.gob_alianza')],
      ])}
      <div class="rz-mapwrap" id="rz-map-gob"></div>
      ${rzLegend([['#84CC16', t('riesgo.gob_directo')], ['#E2A03A', t('riesgo.gob_alianza')]])}
      <div id="rz-stats-gob"></div>
      <footer class="rz-source">${esc(t('riesgo.fuente_registraduria_reg'))}</footer>
    </div>

    <div class="rz-card">
      <h3>${esc(t('riesgo.co_alc_titulo'))}</h3>
      ${rzDesc(t('riesgo.co_alc_desc'))}
      ${rzFilterRow('alc', _st.filtroAlc, [
        ['todas', t('riesgo.todas')],
        ['directo', t('riesgo.gob_directo')],
        ['alianza', t('riesgo.gob_alianza')],
      ])}
      <div class="rz-mapwrap" id="rz-map-alc"></div>
      ${rzLegend([['#E2A03A', t('riesgo.gob_alianza')]])}
      <div id="rz-stats-alc"></div>
      <footer class="rz-source">${esc(t('riesgo.fuente_registraduria_reg'))}</footer>
    </div>

  </div>

  <div class="rz-card" style="min-height:auto">
    ${metodNote(`<b>${esc(t('riesgo.co_alc_nota1_b'))}</b> ${esc(t('riesgo.co_alc_nota1_txt'))}<br><br>
      <b>${esc(t('riesgo.co_alc_nota2_b'))}</b> ${esc(t('riesgo.co_alc_nota2_txt'))}`)}
    ${metodNote(t('riesgo.co_alc_nota3'), true)}
  </div>
  </div>`;
}

function htmlContextoPeru() {
  return `
  <div id="rz-pais-peru">
  <div class="rz-map-grid">

    <div class="rz-card">
      <h3>${esc(t('riesgo.pe_votos_titulo'))}</h3>
      ${rzDesc(t('riesgo.pe_votos_desc'))}
      <div class="rz-mapwrap" id="rz-map-votos-pe"></div>
      ${rzLegend([['#E2A03A', t('riesgo.cand_fujimori')], 'linear-gradient(90deg,#2A9BD6,#384066,#E2A03A)', ['#2A9BD6', t('riesgo.cand_sanchez')]])}
      <div id="rz-stats-votos-pe"></div>
      <footer class="rz-source">${esc(t('riesgo.fuente_onpe'))}</footer>
    </div>

    <div class="rz-card">
      <h3>${esc(t('riesgo.pe_pol_titulo'))}</h3>
      ${rzDesc(t('riesgo.pe_pol_desc'))}
      <div class="rz-mapwrap" id="rz-map-pol-pe"></div>
      ${rzLegend([t('riesgo.menor'), 'linear-gradient(90deg,#2c2f52,#E2A03A,#E34948)', t('riesgo.mayor')])}
      <div id="rz-stats-pol-pe"></div>
      ${metodNote(t('riesgo.pe_pol_nota'))}
      <footer class="rz-source">${esc(t('riesgo.fuente_onpe_primera'))}</footer>
    </div>

    <div class="rz-card rz-card-full">
      <h3>${esc(t('riesgo.pe_conf_titulo'))}</h3>
      ${rzDesc(t('riesgo.pe_conf_desc'))}
      <div class="rz-conf-top">
        <div class="rz-mapwrap" id="rz-map-conf-pe"></div>
        <div class="rz-conf-stat-box">
          <div class="rz-conf-big">190</div>
          <div class="rz-conf-big-label">${esc(t('riesgo.pe_conf_total_label'))}</div>
          <div class="rz-conf-big2">159 / 31</div>
          <div class="rz-conf-big-label">${esc(t('riesgo.pe_conf_activos_latentes'))}</div>
        </div>
      </div>
      ${rzLegend([t('riesgo.menos_casos'), 'linear-gradient(90deg,#2c2f52,#5723F5,#E34948)', t('riesgo.mas_casos')])}
      <div id="rz-stats-conf-pe"></div>
      ${metodNote(t('riesgo.pe_conf_nota'), true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_defensoria_pe'))}</footer>
    </div>

  </div>

  ${rzSectionSub(t('riesgo.pe_legis_sub'))}
  <div class="rz-card">
    <h3>${esc(t('riesgo.pe_congreso_titulo'))}</h3>
    ${rzDesc(t('riesgo.pe_congreso_desc'))}
    ${metodNote(`<b>${esc(t('riesgo.pe_cong_primera_label'))}</b> ${esc(t('riesgo.pe_cong_primera_txt'))}<br><br>
      <b>${esc(t('riesgo.pe_cong_rep_label'))}</b> ${esc(t('riesgo.pe_cong_rep_txt'))}<br><br>
      <b>${esc(t('riesgo.pe_cong_sin_label'))}</b> ${esc(t('riesgo.pe_cong_sin_txt'))}`)}
    ${metodNote(t('riesgo.pe_cong_nota'), true)}
    <div class="rz-mapwrap" id="rz-map-congreso-pe" style="min-height:460px"></div>
    ${rzLegend([
      ['#84CC16', t('riesgo.jp_primera')],
      ['#7861DB', t('riesgo.jp_rep')],
      ['#2c2f52', t('riesgo.jp_sin')],
    ])}
    <div id="rz-stats-congreso-pe"></div>
    <footer class="rz-source">${esc(t('riesgo.fuente_jne'))}</footer>
  </div>
  </div>`;
}

function htmlEvolucion() {
  const co = _st.pais === 'colombia';
  return `
  ${rzSectionSub(t('riesgo.conv_x_sub'))}
  <div class="rz-chart-grid rz-chart-grid-full">
    ${rzChCard(`<h4>${esc(t('riesgo.ch_xmonthly_titulo'))}</h4>${rzDesc(t('riesgo.ch_xmonthly_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.como_se_calculo'))}</b> ${esc(t('riesgo.ch_xmonthly_nota'))}`)}
      <div class="rz-chart-legend">
        <span><span class="rz-sw" style="background:#2a78d6"></span>Colombia</span>
        <span><span class="rz-sw" style="background:#e34948"></span>Perú</span>
      </div>
      ${rzChWrap('rz-ch-xmonthly', true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
  </div>
  <div class="rz-chart-grid">
    ${rzChCard(`<h4>${esc(t('riesgo.ch_xverif_titulo'))}</h4>${rzDesc(t('riesgo.ch_xverif_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.escala'))}</b> ${esc(t('riesgo.ch_xverif_nota'))}`)}
      ${rzChWrap('rz-ch-xverif')}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_xtone_titulo'))}</h4>${rzDesc(t('riesgo.ch_xtone_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.como_se_calculo'))}</b> ${esc(t('riesgo.ch_xtone_nota'))}`)}
      ${rzChWrap('rz-ch-xtone')}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_words_co_titulo'))}</h4>${rzDesc(t('riesgo.ch_words_co_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.nota'))}</b> ${esc(t('riesgo.ch_words_co_nota'))}`)}
      ${rzChWrap('rz-ch-words-co', true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_words_pe_titulo'))}</h4>${rzDesc(t('riesgo.ch_words_pe_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.nota'))}</b> ${esc(t('riesgo.ch_words_pe_nota'))}`)}
      ${rzChWrap('rz-ch-words-pe', true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_engavg_titulo'))}</h4>${rzDesc(t('riesgo.ch_engavg_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.como_se_calculo'))}</b> ${esc(t('riesgo.ch_engavg_nota'))}`)}
      ${rzChWrap('rz-ch-engavg')}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_engshare_titulo'))}</h4>${rzDesc(t('riesgo.ch_engshare_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.escala'))}</b> ${esc(t('riesgo.ch_engshare_nota'))}`)}
      ${rzChWrap('rz-ch-engshare')}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_engtiers_titulo'))}</h4>${rzDesc(t('riesgo.ch_engtiers_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.como_se_calculo'))}</b> ${esc(t('riesgo.ch_engtiers_nota'))}`)}
      ${rzChWrap('rz-ch-engtiers')}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_replies_titulo'))}</h4>${rzDesc(t('riesgo.ch_replies_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.como_se_calculo'))}</b> ${esc(t('riesgo.ch_replies_nota'))}`)}
      ${rzChWrap('rz-ch-replies')}
      <footer class="rz-source">${esc(t('riesgo.fuente_x'))}</footer>`)}
  </div>

  ${rzSectionSub(t('riesgo.conv_trends_sub'))}
  <div class="rz-chart-grid">
    ${rzChCard(`<h4>${esc(t('riesgo.ch_trends_co_titulo'))}</h4>${rzDesc(t('riesgo.ch_trends_co_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.escala'))}</b> ${esc(t('riesgo.ch_trends_co_nota'))}`)}
      <div class="rz-chart-legend">
        <span><span class="rz-sw" style="background:#2a78d6"></span>desobediencia civil</span>
        <span><span class="rz-sw" style="background:#4a3aa7;border:2px dashed #4a3aa7;background:transparent"></span>qué es desobediencia civil</span>
        <span><span class="rz-sw" style="background:#888780"></span>${esc(t('riesgo.combinado'))}*</span>
      </div>
      ${rzChWrap('rz-ch-trends-co', true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_trends'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_trends_pe_titulo'))}</h4>${rzDesc(t('riesgo.ch_trends_pe_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.escala'))}</b> ${esc(t('riesgo.ch_trends_pe_nota'))}`)}
      <div class="rz-chart-legend">
        <span><span class="rz-sw" style="background:#e34948"></span>desobediencia civil</span>
        <span><span class="rz-sw" style="background:#993C1D"></span>qué es desobediencia civil</span>
        <span><span class="rz-sw" style="background:#888780"></span>${esc(t('riesgo.combinado'))}*</span>
      </div>
      ${rzChWrap('rz-ch-trends-pe', true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_trends'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_trends_reg_co_titulo'))}</h4>${rzDesc(t('riesgo.ch_trends_reg_co_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.escala'))}</b> ${esc(t('riesgo.ch_trends_reg_nota'))}`)}
      ${rzChWrap('rz-ch-trends-reg-co', true, 420)}
      <footer class="rz-source">${esc(t('riesgo.fuente_trends'))}</footer>`)}
    ${rzChCard(`<h4>${esc(t('riesgo.ch_trends_reg_pe_titulo'))}</h4>${rzDesc(t('riesgo.ch_trends_reg_pe_desc'))}
      ${metodNote(`<b>${esc(t('riesgo.escala'))}</b> ${esc(t('riesgo.ch_trends_reg_nota'))}`)}
      ${rzChWrap('rz-ch-trends-reg-pe', true, 420)}
      <footer class="rz-source">${esc(t('riesgo.fuente_trends'))}</footer>`)}
  </div>`;
}

function htmlMatriz() {
  const co = _st.paisT3 === 'colombia';
  const show = _config?.mostrar_matriz_riesgo !== false;
  if (!show) {
    return `<div class="rz-unavail">${esc(t('riesgo.matriz_oculta'))}</div>`;
  }
  return `
  <div class="rz-filter-row" id="rz-country-btns-t3">
    <button class="rz-filter-btn${co?' is-active':''}" data-pais-t3="colombia">Colombia</button>
    <button class="rz-filter-btn${!co?' is-active':''}" data-pais-t3="peru">Perú</button>
  </div>

  <div class="rz-card" style="min-height:auto">
    <h3>${esc(t('riesgo.matriz_ejes_titulo'))}</h3>
    <div id="rz-dims-co" ${co?'':' style="display:none"'}>
      ${metodNote(`<b>${esc(t('riesgo.eje_x_co_label'))}</b> ${esc(t('riesgo.eje_x_co_txt'))}`)}
      ${metodNote(`<b>${esc(t('riesgo.eje_y_co_label'))}</b> ${esc(t('riesgo.eje_y_co_txt'))}`, false)}
    </div>
    <div id="rz-dims-pe" ${!co?'':' style="display:none"'}>
      ${metodNote(`<b>${esc(t('riesgo.eje_x_pe_label'))}</b> ${esc(t('riesgo.eje_x_pe_txt'))}`)}
      ${metodNote(`<b>${esc(t('riesgo.eje_y_pe_label'))}</b> ${esc(t('riesgo.eje_y_pe_txt'))}`, false)}
    </div>
    ${metodNote(t('riesgo.matriz_hipotesis'), true)}
  </div>

  <div id="rz-riesgo-co" ${co?'':' style="display:none"'}>
    <div class="rz-map-grid">
      <div class="rz-card"><h3>${esc(t('riesgo.matriz_clasificacion'))}</h3>${rzDesc(t('riesgo.matriz_co_desc'))}<div id="rz-matrix-co"></div></div>
      <div class="rz-card"><h3>${esc(t('riesgo.mapa_riesgo_titulo'))}</h3>${rzDesc(t('riesgo.mapa_riesgo_co_desc'))}<div class="rz-mapwrap" id="rz-map-riesgo-co" style="min-height:500px"></div><div id="rz-stats-riesgo-co"></div></div>
    </div>
    <div class="rz-card" style="min-height:auto">
      ${rzLegend([['#E34948',t('riesgo.cat_prioridad_maxima')],['#E2841A',t('riesgo.cat_prioridad_alta')],['#E2A03A',t('riesgo.cat_prioridad_media')],['#7861DB',t('riesgo.cat_vigilar')],['#C2548A',t('riesgo.cat_riesgo_difuso')],['#2c2f52',t('riesgo.cat_rutinario')]])}
      ${metodNote(t('riesgo.leyenda_cats_txt'))}
      <footer class="rz-source">${esc(t('riesgo.fuente_registro_def'))}</footer>
    </div>
  </div>

  <div id="rz-riesgo-pe" ${!co?'':' style="display:none"'}>
    <div class="rz-map-grid">
      <div class="rz-card"><h3>${esc(t('riesgo.matriz_clasificacion'))}</h3>${rzDesc(t('riesgo.matriz_pe_desc'))}<div id="rz-matrix-pe"></div></div>
      <div class="rz-card"><h3>${esc(t('riesgo.mapa_riesgo_titulo'))}</h3>${rzDesc(t('riesgo.mapa_riesgo_pe_desc'))}<div class="rz-mapwrap" id="rz-map-riesgo-pe" style="min-height:500px"></div><div id="rz-stats-riesgo-pe"></div></div>
    </div>
    <div class="rz-card" style="min-height:auto">
      ${rzLegend([['#E34948',t('riesgo.cat_prioridad_maxima')],['#E2841A',t('riesgo.cat_prioridad_alta')],['#E2A03A',t('riesgo.cat_prioridad_media')],['#7861DB',t('riesgo.cat_vigilar')],['#C2548A',t('riesgo.cat_riesgo_difuso')],['#2c2f52',t('riesgo.cat_rutinario')]])}
      ${metodNote(t('riesgo.leyenda_pe_nota'), true)}
      <footer class="rz-source">${esc(t('riesgo.fuente_onpe_def'))}</footer>
    </div>
  </div>`;
}

// ── Render principal ──────────────────────────────────────────────────────────
function fullRender() {
  if (!_container) return;
  const sub = _st.subTab;
  _container.innerHTML = `
    <div class="view-head">
      <div>
        <div class="eyebrow">${esc(t('riesgo.eyebrow'))}</div>
        <h1>${esc(t('riesgo.titulo'))}</h1>
      </div>
    </div>
    <div class="rz-subtabs">
      <button class="rz-stab${sub==='contexto'?' is-active':''}" data-stab="contexto">${esc(t('riesgo.stab_contexto'))}</button>
      <button class="rz-stab${sub==='evolucion'?' is-active':''}" data-stab="evolucion">${esc(t('riesgo.stab_evolucion'))}</button>
      ${_config?.mostrar_matriz_riesgo !== false ? `<button class="rz-stab${sub==='matriz'?' is-active':''}" data-stab="matriz">${esc(t('riesgo.stab_matriz'))}</button>` : ''}
    </div>
    <div class="rz-panel">
      <div class="rz-panel-head">
        <p class="rz-panel-desc">${esc(t(`riesgo.panel_desc_${sub}`))}</p>
      </div>
      <div id="rz-content">
        ${sub === 'contexto' ? htmlContexto() : ''}
        ${sub === 'evolucion' ? htmlEvolucion() : ''}
        ${sub === 'matriz' ? htmlMatriz() : ''}
      </div>
    </div>`;

  // Wire sub-tab buttons
  _container.querySelectorAll('.rz-stab').forEach(btn => {
    btn.addEventListener('click', () => { _st.subTab = btn.dataset.stab; fullRender(); drawAll(); });
  });

  // Wire country buttons
  _container.querySelectorAll('[data-pais]').forEach(btn => {
    btn.addEventListener('click', () => {
      _st.pais = btn.dataset.pais;
      const content = document.getElementById('rz-content');
      if (content) {
        content.innerHTML = sub === 'contexto' ? htmlContexto() : htmlEvolucion();
        wireContextoButtons();
      }
      setTimeout(() => {
        if (_st.pais === 'colombia') redrawColombia(); else redrawPeru();
        if (sub === 'evolucion') drawCharts();
      }, 60);
    });
  });

  // Wire T3 country buttons
  _container.querySelectorAll('[data-pais-t3]').forEach(btn => {
    btn.addEventListener('click', () => {
      _st.paisT3 = btn.dataset.paisT3;
      const co = _st.paisT3 === 'colombia';
      document.querySelectorAll('[data-pais-t3]').forEach(b => b.classList.toggle('is-active', b.dataset.paisT3 === _st.paisT3));
      document.getElementById('rz-dims-co').style.display = co ? '' : 'none';
      document.getElementById('rz-dims-pe').style.display = co ? 'none' : '';
      document.getElementById('rz-riesgo-co').style.display = co ? '' : 'none';
      document.getElementById('rz-riesgo-pe').style.display = co ? 'none' : '';
      setTimeout(() => redrawRiesgo(), 60);
    });
  });

  wireContextoButtons();
}

function wireContextoButtons() {
  // Filter buttons (gobernaciones / alcaldías)
  _container.querySelectorAll('.rz-filter-btn[data-map]').forEach(btn => {
    btn.addEventListener('click', () => {
      const map = btn.dataset.map;
      _container.querySelectorAll(`.rz-filter-btn[data-map="${map}"]`).forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      if (map === 'gob') { _st.filtroGob = btn.dataset.cat; clearMap('rz-map-gob'); drawGobernaciones(); }
      else { _st.filtroAlc = btn.dataset.cat; clearMap('rz-map-alc'); drawAlcaldias(); }
    });
  });
}

function drawAll() {
  const sub = _st.subTab;
  if (sub === 'contexto') {
    if (_st.pais === 'colombia') redrawColombia(); else redrawPeru();
  } else if (sub === 'evolucion') {
    drawCharts();
  } else if (sub === 'matriz') {
    redrawRiesgo();
  }
}

// ── API pública ───────────────────────────────────────────────────────────────
export async function renderRiesgo(container, config) {
  _container = container;
  _config = config || null;

  // Mostrar cargando
  container.innerHTML = `
    <div class="view-head"><div><div class="eyebrow">${esc(t('riesgo.eyebrow'))}</div><h1>${esc(t('riesgo.titulo'))}</h1></div></div>
    <div class="rz-loading"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" opacity=".3"/><path d="M12 3a9 9 0 0 1 9 9" class="rz-spin"/></svg><span>${esc(t('riesgo.cargando'))}</span></div>`;

  try {
    await Promise.all([loadData(), ensureChartJs()]);
  } catch (err) {
    container.innerHTML = `<div class="rz-loading" style="color:var(--red)">${esc(t('riesgo.error_carga'))}</div>`;
    return;
  }

  fullRender();
  setTimeout(() => { drawAll(); window.removeEventListener('resize', onResize); window.addEventListener('resize', onResize); }, 60);
}

function onResize() {
  const sub = _st.subTab;
  if (!_container || !_ready) return;
  if (sub === 'contexto') {
    if (_st.pais === 'colombia') redrawColombia(); else redrawPeru();
  } else if (sub === 'matriz') {
    redrawRiesgo();
  }
}

export function refreshRiesgoI18n() {
  if (!_container || !_ready) return;
  fullRender();
  setTimeout(drawAll, 60);
}
