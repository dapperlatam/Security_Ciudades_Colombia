// js/views/variables.js — Vista "Variables para modelos"
import { t, getLang, fmt } from '../core/i18n.js';

let _vars = null;
let _fuentes = null;
let _st = { cat: 'all', state: 'all', gran: 'all', q: '', sel: null };
let _container = null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function catLabel(c) { return t(`vars.cat_${c}`); }
function granLabel(g) { return t(`vars.gran_${g}`); }
function tGranLabel(tg) {
  if (!tg) return '—';
  const k = tg === 'día' ? 'dia' : tg;
  return t(`vars.tgran_${k}`);
}
function cityLabel(c) {
  return { bogota: 'Bogotá', medellin: 'Medellín', cali: 'Cali', bucaramanga: 'Bucaramanga' }[c] || c;
}

function stateBadge(estado) {
  const cls = { disponible: 'v-badge-ok', en_construccion: 'v-badge-wip', hoja_de_ruta: 'v-badge-road' }[estado] || '';
  return `<span class="v-badge ${cls}">${esc(t(`vars.estado_${estado}`))}</span>`;
}

function deliveryIcon(k) {
  if (k === 'api') return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>`;
  if (k === 'bq')  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/></svg>`;
  if (k === 'mcp') return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`;
  return '';
}

function getFiltered() {
  return _vars.variables.filter(v => {
    if (_st.cat   !== 'all' && v.categoria            !== _st.cat)   return false;
    if (_st.state !== 'all' && v.estado               !== _st.state) return false;
    if (_st.gran  !== 'all' && v.granularidad_espacial !== _st.gran)  return false;
    if (_st.q) {
      const q = _st.q.toLowerCase();
      const hay = `${v.nombre.es} ${v.nombre.en ?? ''} ${v.nombre_tecnico} ${v.descripcion?.es ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function tableHTML(filtered) {
  const lang = getLang();
  if (!filtered.length) return `<div class="noresult">${esc(t('vars.no_results'))}</div>`;
  return `
    <table class="v-table">
      <thead><tr>
        <th>${esc(t('vars.col_nombre'))}</th>
        <th class="v-col-cat">${esc(t('vars.col_categoria'))}</th>
        <th class="v-col-gran">${esc(t('vars.col_gran'))}</th>
        <th class="v-col-rec num">${esc(t('vars.col_registros'))}</th>
        <th>${esc(t('vars.col_estado'))}</th>
      </tr></thead>
      <tbody>
        ${filtered.map(v => `
          <tr class="v-row${_st.sel === v.nombre_tecnico ? ' is-sel' : ''}"
              data-var="${esc(v.nombre_tecnico)}" tabindex="0" role="button"
              aria-pressed="${_st.sel === v.nombre_tecnico}">
            <td>
              <div class="v-row-name">${esc(v.nombre[lang] || v.nombre.es)}</div>
              <div class="v-row-tech">${esc(v.nombre_tecnico)}</div>
            </td>
            <td class="v-col-cat"><span class="v-cat-pill">${esc(catLabel(v.categoria))}</span></td>
            <td class="v-col-gran">${esc(granLabel(v.granularidad_espacial))}</td>
            <td class="v-col-rec num">${v.registros != null ? esc(fmt(v.registros)) : '—'}</td>
            <td>${stateBadge(v.estado)}</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

function panelHTML(v) {
  const lang = getLang();
  const name   = v.nombre[lang] || v.nombre.es;
  const desc   = v.descripcion?.[lang] || v.descripcion?.es || '';
  const cities = (v.cobertura?.ciudades || []).map(cityLabel).join(', ') || '—';
  const periodo = (v.cobertura?.fecha_desde && v.cobertura?.fecha_hasta)
    ? `${v.cobertura.fecha_desde} → ${v.cobertura.fecha_hasta}` : '—';

  const srcIds = Array.isArray(v.fuente) ? v.fuente : (v.fuente ? [v.fuente] : []);
  const srcLinks = srcIds.map(id => {
    const f = _fuentes?.find(x => x.id === id);
    if (!f) return `<span class="v-panel-src">${esc(id)}</span>`;
    return f.url
      ? `<a href="${esc(f.url)}" target="_blank" rel="noopener" class="v-panel-src-link">${esc(f.nombre)}</a>`
      : `<span class="v-panel-src">${esc(f.nombre)}</span>`;
  });

  return `
    <div class="v-panel-h">
      <div style="min-width:0">
        <div class="eyebrow">${esc(catLabel(v.categoria))}</div>
        <h2>${esc(name)}</h2>
        <code class="v-panel-tech">${esc(v.nombre_tecnico)}</code>
      </div>
      <button class="icon-btn" id="varPanelClose" aria-label="${esc(t('vars.panel_close'))}">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <div class="v-panel-b">
      ${stateBadge(v.estado)}

      <div class="v-panel-section">
        <div class="v-panel-label">${esc(t('vars.panel_descripcion'))}</div>
        <p class="v-panel-desc">${esc(desc)}</p>
      </div>

      <div class="v-panel-row-grid">
        <div>
          <div class="v-panel-label">${esc(t('vars.panel_gran_espacial'))}</div>
          <div class="v-panel-val">${esc(granLabel(v.granularidad_espacial))}</div>
        </div>
        <div>
          <div class="v-panel-label">${esc(t('vars.panel_gran_temporal'))}</div>
          <div class="v-panel-val">${esc(tGranLabel(v.granularidad_temporal))}</div>
        </div>
        <div>
          <div class="v-panel-label">${esc(t('vars.panel_tipo'))}</div>
          <div class="v-panel-val">${esc(v.tipo || '—')}</div>
        </div>
        <div>
          <div class="v-panel-label">${esc(t('vars.panel_frecuencia'))}</div>
          <div class="v-panel-val">${esc(v.frecuencia_actualizacion || '—')}</div>
        </div>
      </div>

      <div class="v-panel-section">
        <div class="v-panel-label">${esc(t('vars.panel_cobertura_ciudades'))}</div>
        <div class="v-panel-val">${esc(cities)}</div>
        <div class="v-panel-label" style="margin-top:6px">${esc(t('vars.panel_cobertura_periodo'))}</div>
        <div class="v-panel-val num">${esc(periodo)}</div>
      </div>

      ${v.registros != null ? `
      <div class="v-panel-section">
        <div class="v-panel-label">${esc(t('vars.col_registros'))}</div>
        <div class="v-panel-val num">${esc(fmt(v.registros))}</div>
      </div>` : ''}

      ${v.ejemplo != null ? `
      <div class="v-panel-section">
        <div class="v-panel-label">${esc(t('vars.panel_ejemplo_valor'))}</div>
        <div class="v-panel-val num">${typeof v.ejemplo === 'boolean' ? (v.ejemplo ? 'true' : 'false') : esc(String(v.ejemplo))}</div>
      </div>` : ''}

      ${srcLinks.length ? `
      <div class="v-panel-section">
        <div class="v-panel-label">${esc(t('vars.panel_fuente'))}</div>
        <div class="v-panel-fuentes">${srcLinks.join('')}</div>
      </div>` : ''}

      ${v.nota_estado ? `
      <div class="v-panel-nota">
        <span class="eyebrow">${esc(t('vars.panel_nota_estado'))}</span>
        ${esc(v.nota_estado)}
      </div>` : ''}
    </div>`;
}

function ensurePanel() {
  if (document.getElementById('varPanel')) return;

  const scrim = document.createElement('div');
  scrim.id = 'varPanelScrim';
  scrim.className = 'scrim';
  scrim.addEventListener('click', closePanel);
  document.body.appendChild(scrim);

  const panel = document.createElement('aside');
  panel.id = 'varPanel';
  panel.className = 'v-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-hidden', 'true');
  document.body.appendChild(panel);
}

function openPanel(v) {
  _st.sel = v.nombre_tecnico;
  const panel = document.getElementById('varPanel');
  if (!panel) return;
  panel.innerHTML = panelHTML(v);
  panel.classList.add('on');
  panel.setAttribute('aria-hidden', 'false');
  document.getElementById('varPanelScrim')?.classList.add('on');
  panel.querySelector('#varPanelClose')?.addEventListener('click', closePanel);
  document.addEventListener('keydown', handleEsc);
  syncRowSelection();
}

function closePanel() {
  _st.sel = null;
  const panel = document.getElementById('varPanel');
  if (panel) { panel.classList.remove('on'); panel.setAttribute('aria-hidden', 'true'); }
  document.getElementById('varPanelScrim')?.classList.remove('on');
  document.removeEventListener('keydown', handleEsc);
  syncRowSelection();
}

function handleEsc(e) { if (e.key === 'Escape') closePanel(); }

function syncRowSelection() {
  if (!_container) return;
  _container.querySelectorAll('.v-row').forEach(tr => {
    const sel = tr.dataset.var === _st.sel;
    tr.classList.toggle('is-sel', sel);
    tr.setAttribute('aria-pressed', String(sel));
  });
}

function attachRowEvents() {
  if (!_container) return;
  _container.querySelectorAll('.v-row').forEach(tr => {
    tr.addEventListener('click', () => {
      const v = _vars.variables.find(x => x.nombre_tecnico === tr.dataset.var);
      if (!v) return;
      if (_st.sel === v.nombre_tecnico) closePanel(); else openPanel(v);
    });
    tr.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tr.click(); }
    });
  });
}

function updateTable() {
  const wrap = _container?.querySelector('.v-table-wrap');
  if (wrap) { wrap.innerHTML = tableHTML(getFiltered()); attachRowEvents(); }
}

function downloadCSV() {
  const lang = getLang();
  const headers = ['nombre_tecnico','nombre','categoria','granularidad_espacial','granularidad_temporal','tipo','frecuencia_actualizacion','registros','estado','ciudades','fecha_desde','fecha_hasta'];
  const rows = _vars.variables.map(v => [
    v.nombre_tecnico,
    v.nombre[lang] || v.nombre.es,
    v.categoria,
    v.granularidad_espacial,
    v.granularidad_temporal || '',
    v.tipo,
    v.frecuencia_actualizacion,
    v.registros ?? '',
    v.estado,
    (v.cobertura?.ciudades || []).join(';'),
    v.cobertura?.fecha_desde || '',
    v.cobertura?.fecha_hasta || '',
  ]);
  const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })),
    download: `dapper-security-variables-${new Date().toISOString().slice(0,10)}.csv`,
  });
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function renderVariables(container) {
  _container = container;

  if (!_vars) {
    container.innerHTML = `<div class="noresult">${esc(t('vars.loading'))}</div>`;
    try {
      const [vRes, fRes] = await Promise.all([fetch('data/variables.json'), fetch('data/fuentes.json')]);
      _vars = await vRes.json();
      _fuentes = (await fRes.json()).fuentes;
    } catch {
      container.innerHTML = '<div class="noresult">Error cargando datos</div>';
      return;
    }
  }

  const lang = getLang();
  const { meta } = _vars;
  const filtered = getFiltered();

  const cats   = ['all','delitos_ciudad','delitos_zona','alertas','presencia_institucional','hoja_de_ruta'];
  const states = ['all','disponible','en_construccion','hoja_de_ruta'];
  const grans  = ['all','ciudad','localidad_o_comuna','punto'];

  const chipRow = (items, attr, cur, labelFn) => items.map(x => {
    const lbl = x === 'all'
      ? t(`vars.filter_${attr === 'filterCat' ? 'cat' : attr === 'filterState' ? 'state' : 'gran'}_all`)
      : labelFn(x);
    return `<button class="chip" aria-pressed="${cur === x}" data-${attr}="${x}">${esc(lbl)}</button>`;
  }).join('');

  container.innerHTML = `
    <div class="v-stats">
      <div class="card tm"><div class="l">${esc(t('vars.stat_total'))}</div><div class="v">${fmt(meta.total)}</div></div>
      <div class="card tm"><div class="l">${esc(t('vars.stat_disponibles'))}</div><div class="v glow">${fmt(meta.disponibles)}</div></div>
      <div class="card tm"><div class="l">${esc(t('vars.stat_registros'))}</div><div class="v">${fmt(meta.registros_total)}</div></div>
      <div class="card tm"><div class="l">${esc(t('vars.stat_ciudades'))}</div><div class="v">${fmt(meta.ciudades_cobertura)}</div></div>
    </div>

    <div class="v-toolbar">
      <div class="chips">
        ${chipRow(cats, 'filterCat', _st.cat, catLabel)}
      </div>
      <div class="v-toolbar-row2">
        <div class="chips">
          ${chipRow(states, 'filterState', _st.state, s => t(`vars.estado_${s}`))}
        </div>
        <div class="chips">
          ${chipRow(grans, 'filterGran', _st.gran, granLabel)}
        </div>
        <input type="search" class="v-search" placeholder="${esc(t('vars.search_placeholder'))}" value="${esc(_st.q)}">
        <button class="btn" id="varCsvBtn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          ${esc(t('vars.csv_btn'))}
        </button>
      </div>
    </div>

    <div class="v-table-wrap card">
      ${tableHTML(filtered)}
    </div>

    <div class="card v-json-block">
      <div class="card-h"><h2>${esc(t('vars.json_title'))}</h2></div>
      <div class="v-json-body">
        <pre class="v-json-pre">${esc(JSON.stringify(meta.ejemplo_json, null, 2))}</pre>
        ${meta.ejemplo_json_nota ? `<p class="v-json-nota"><span class="eyebrow">${esc(t('vars.json_nota_label'))}</span> ${esc(meta.ejemplo_json_nota[lang] || meta.ejemplo_json_nota.es)}</p>` : ''}
      </div>
    </div>

    <div class="card v-delivery-block">
      <div class="card-h"><h2>${esc(t('vars.delivery_title'))}</h2></div>
      <div class="v-delivery-grid">
        ${['api','bq','mcp'].map(k => `
          <div class="v-delivery-item">
            <div class="v-delivery-icon">${deliveryIcon(k)}</div>
            <div>
              <div class="v-delivery-name">${esc(t(`vars.delivery_${k}_name`))}</div>
              <div class="v-delivery-desc">${esc(t(`vars.delivery_${k}_desc`))}</div>
            </div>
          </div>`).join('')}
      </div>
    </div>`;

  ensurePanel();
  attachRowEvents();

  // Category chips
  container.querySelectorAll('[data-filter-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      _st.cat = btn.dataset.filterCat;
      container.querySelectorAll('[data-filter-cat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filterCat === _st.cat)));
      updateTable();
    });
  });

  // State chips
  container.querySelectorAll('[data-filter-state]').forEach(btn => {
    btn.addEventListener('click', () => {
      _st.state = btn.dataset.filterState;
      container.querySelectorAll('[data-filter-state]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filterState === _st.state)));
      updateTable();
    });
  });

  // Granularity chips
  container.querySelectorAll('[data-filter-gran]').forEach(btn => {
    btn.addEventListener('click', () => {
      _st.gran = btn.dataset.filterGran;
      container.querySelectorAll('[data-filter-gran]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filterGran === _st.gran)));
      updateTable();
    });
  });

  // Search
  container.querySelector('.v-search')?.addEventListener('input', e => {
    _st.q = e.target.value;
    updateTable();
  });

  // CSV
  container.querySelector('#varCsvBtn')?.addEventListener('click', downloadCSV);
}
