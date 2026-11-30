// js/main.js
// Punto de entrada del demo Dapper Security.
// Carga los datos vía fetch y luego inicializa toda la lógica original.

import { loadAllData } from './core/data.js';

(async () => {
  // ── Cargar datos ──────────────────────────────────────────────────────────
  const data = await loadAllData();

  // Variables globales del código original (antes inline en el HTML)
  const CIUDADES          = data.ciudades;
  const DATOS_BOGOTA      = data.delitos.bogota;
  const DATOS_MEDELLIN    = data.delitos.medellin;
  const DATOS_CALI        = data.delitos.cali;
  const DATOS_BUCARAMANGA = data.delitos.bucaramanga;
  const GEO_COLOMBIA      = data.geo.colombia;
  const GEO_BOGOTA        = data.geo.bogota;
  const GEO_MEDELLIN      = data.geo.medellin;
  const ALERTAS_DATA      = data.alertas;
  const REF               = data.REF;            // fecha de referencia única

  // ── Configuración ─────────────────────────────────────────────────────────
  const MES_REFERENCIA = null;                 // null = usa meta.mes_referencia de cada ciudad; poner 'AAAA-MM' para forzar otro mes
  const RANGO_DEFECTO = ['2026-01', '2026-09']; // Rango por defecto de mapa y rankings
  const TENDENCIA_RECIENTE_DESDE = '2025-01';   // Inicio de la vista "Desde 2025" en la tendencia
  const DATOS_DELITOS = { bogota: DATOS_BOGOTA, medellin: DATOS_MEDELLIN, cali: DATOS_CALI, bucaramanga: DATOS_BUCARAMANGA };
  const mesRef = D => MES_REFERENCIA || D.meta.mes_referencia || D.meta.meses_disponibles[D.meta.meses_disponibles.length - 1];
  const ultimoMes = D => D.meta.ultimo_mes_en_base || D.meta.meses_disponibles[D.meta.meses_disponibles.length - 1];
  const parcialesDe = D => D.meta.meses_posible_parcial || {};
  let trendRange = 'completa';
  const rangoDef = D => [D?.meta?.rango_fechas_defecto?.desde || RANGO_DEFECTO[0], D?.meta?.rango_fechas_defecto?.hasta || RANGO_DEFECTO[1]];
  const desdeDelito = (D, k) => D.meta.serie_desde_por_delito?.[k] || D.meta.serie_desde || D.meta.meses_disponibles[0];
  const TARJETAS_DEFECTO = [
    { clave:'arma_empleada', titulo:'Arma o medio empleado', tipo:'barras', orden_fijo:false },
    { clave:'grupo_poblacional', titulo:'Grupo etario', tipo:'barras', orden_fijo:false },
    { clave:'franja_del_dia', titulo:'Franja del día', tipo:'barras', orden_fijo:false },
    { clave:'sexo', titulo:'Sexo', tipo:'barras', orden_fijo:false } ];
  const GEO_TERRITORIAL = { bogota: GEO_BOGOTA, medellin: GEO_MEDELLIN };
  const DELITOS = ['hurto_vehiculos','hurto_motos','extorsion'];
  const ETQ = { hurto_vehiculos:'Hurto de vehículos', hurto_motos:'Hurto de motos', extorsion:'Extorsión' };
  const COLOR_DELITO = { hurto_vehiculos:'#C9B2FF', hurto_motos:'#D2B378', extorsion:'#B4F55A' };
  const ESCALA = ['#2A2140','#4D3A7A','#7E62C2','#C9B2FF'];
  const MES_C = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const MES_L = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const ALERTAS = ALERTAS_DATA.alertas.slice().sort((a,b) => b.fecha.localeCompare(a.fecha));
  ALERTAS.forEach(a => { a._t = new Date(a.fecha); });
  const BY_ID = new Map(ALERTAS.map(a => [a.id, a]));
  const leidas = new Set(ALERTAS.filter(a => a.leida).map(a => a.id));
  const CITY = Object.fromEntries(CIUDADES.ciudades.map(c => [c.id, c]));
  const CITY_BY_ALERT = Object.fromEntries(CIUDADES.ciudades.map(c => [c.nombre_en_alertas, c]));
  const ORDEN = CIUDADES.orden_lista_territorios;

  // ── Utilidades ────────────────────────────────────────────────────────────
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Number(n).toLocaleString('es-CO');
  const fmtPct = (n, d=1) => Number(n).toLocaleString('es-CO', {minimumFractionDigits:d, maximumFractionDigits:d});
  const pad = n => String(n).padStart(2,'0');
  const fDate = d => `${d.getDate()} ${MES_C[d.getMonth()]} ${d.getFullYear()}`;
  const fDateTime = d => `${fDate(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const mParts = m => { const [y,mm] = m.split('-').map(Number); return [y, mm-1]; };
  const mShort = m => { const [y,i] = mParts(m); return `${MES_C[i]} ${y}`; };
  const mAxis = m => { const [y,i] = mParts(m); return `${MES_C[i]} ${String(y).slice(2)}`; };
  const mLong = m => { const [y,i] = mParts(m); return `${MES_L[i]} ${y}`; };
  const mPrevYear = m => { const [y,i] = mParts(m); return `${y-1}-${pad(i+1)}`; };
  const mDate = m => { const [y,i] = mParts(m); return new Date(y, i, 1); };
  function rel(d){
    const min = Math.round((REF - d) / 60000);
    if (min < 1) return 'ahora';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    const dd = Math.floor(h / 24);
    if (dd < 7) return `hace ${dd} d`;
    return fDate(d);
  }
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const sentence = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
  const stClass = e => ({'Alerta en curso':'st-curso','Alerta anticipada':'st-anticipada','Alerta pasada':'st-pasada','Actualización o cierre':'st-actualizacion','Informe':'st-informe'}[e] || 'st-informe');
  const tt = $('#tt');
  function showTT(html, ev){
    tt.innerHTML = html; tt.classList.add('on');
    const w = tt.offsetWidth, h = tt.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
    tt.style.left = x + 'px'; tt.style.top = y + 'px';
  }
  const hideTT = () => tt.classList.remove('on');
  const DATA_HASTA = REF;                                          // fecha de referencia única
  const SEMANA = new Date(DATA_HASTA.getTime() - 7*864e5);         // ventana de 7 días que termina en la última alerta
  const SEMANA_TXT = `${fDate(SEMANA).slice(0,-5)} al ${fDate(DATA_HASTA).slice(0,-5)}`;
  const alertsOf = cid => ALERTAS.filter(a => CITY_BY_ALERT[a.ciudad]?.id === cid);
  const count7 = cid => alertsOf(cid).filter(a => a._t >= SEMANA && a._t <= DATA_HASTA).length;
  const unreadOf = cid => alertsOf(cid).filter(a => !leidas.has(a.id)).length;
  const PIN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/></svg>';
  const EXT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  const WARN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 10v4M12 16.8h.01"/></svg>';
  const INFO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6h.01"/></svg>';

  // ── Encabezado, pie y menú ────────────────────────────────────────────────
  $('#lastAlert').textContent = fDateTime(REF);
  $('#footDate').textContent = fDateTime(REF);
  const cfg = data.config;
  document.querySelector('.profile').setAttribute('aria-label', `Sesión iniciada: ${cfg.usuario.nombre}`);
  document.querySelector('.avatar').textContent = cfg.usuario.iniciales;
  document.querySelector('.who b').textContent = cfg.usuario.nombre;
  document.querySelector('.who small').textContent = cfg.usuario.rol;
  const drawer = $('#drawer'), scrim = $('#scrim'), menuBtn = $('#menuBtn');
  function setMenu(on){
    drawer.classList.toggle('on', on); scrim.classList.toggle('on', on);
    drawer.setAttribute('aria-hidden', String(!on)); menuBtn.setAttribute('aria-expanded', String(on));
    drawer.inert = !on;
    if (on) drawer.querySelector('.nav a[aria-current="page"]')?.focus(); else menuBtn.focus({preventScroll:true});
  }
  drawer.inert = true;
  menuBtn.onclick = () => setMenu(true);
  $('#closeMenu').onclick = () => setMenu(false);
  scrim.onclick = () => setMenu(false);
  drawer.querySelectorAll('.nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#sheet').classList.contains('on')) closeSheet(); else if (drawer.classList.contains('on')) setMenu(false); } });

  // ── Navegación ────────────────────────────────────────────────────────────
  const VIEWS = ['monitor','territorios','alertas','fuentes'];
  let rendered = {};
  function route(){
    let v = location.hash.slice(1);
    if (!VIEWS.includes(v)) v = 'monitor';
    document.querySelectorAll('[data-view]').forEach(s => s.classList.toggle('on', s.dataset.view === v));
    document.body.classList.add('ops');
    document.querySelectorAll('[data-nav]').forEach(a => { if (a.dataset.nav === v) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
    if (v === 'monitor') { if (!rendered.monitor) { renderTelemetry(); drawCoMap(); rendered.monitor = true; } renderPanel(); }
    if (v === 'territorios') { if (!rendered.terr) { renderCityList(); rendered.terr = true; } renderDash(); }
    if (v === 'alertas') { renderAlerts(true); }
    if (v === 'fuentes') { if (!rendered.fuentes) { renderFuentes(); rendered.fuentes = true; } }
    window.scrollTo(0,0);
  }
  addEventListener('hashchange', route);

  // ── Estado leída ──────────────────────────────────────────────────────────
  function toggleRead(id){
    if (leidas.has(id)) leidas.delete(id); else leidas.add(id);
    const r = leidas.has(id);
    document.querySelectorAll(`[data-aid="${id}"]`).forEach(el => {
      el.classList.toggle('is-read', r);
      const b = el.querySelector('.read-btn'); if (b) { b.textContent = r ? 'Marcar como no leída' : 'Marcar como leída'; b.setAttribute('aria-pressed', String(r)); }
    });
    updateCounts();
  }
  function updateCounts(){
    const u = ALERTAS.length - leidas.size;
    $('#navBadge').textContent = fmt(u);
    if (rendered.monitor) { const el = $('#statUnread'); if (el) el.textContent = fmt(unreadOf(monCity)); }
    updateAlertCounter();
  }

  // ── Ficha de alerta ───────────────────────────────────────────────────────
  function fichaHTML(a, full){
    const r = leidas.has(a.id);
    const c = CITY_BY_ALERT[a.ciudad];
    const long = (a.texto || '').length > 230 || (a.texto || '').split('\n').length > 4;
    const loc = a.ubicacion ? `<div class="loc-r">${PIN}<span>${esc(cap(a.ubicacion))}</span></div>` : '';
    const fuenteX = data.fuentesMap[a.fuente];
    const fuenteDisplay = fuenteX
      ? `<a href="${esc(fuenteX.url)}" target="_blank" rel="noopener noreferrer" class="src-link">${esc(a.fuente)}</a>`
      : esc(a.fuente);
    return `<article class="card ficha${r ? ' is-read' : ''}" data-aid="${a.id}">
    <div class="r1"><span class="tag p-${esc(a.prioridad)}">${esc(a.prioridad)}</span><span class="tag st ${stClass(a.estado_mostrado)}">${esc(a.estado_mostrado)}</span>
      <time datetime="${a.fecha}"><span class="unread-dot" aria-hidden="true"></span>${fDateTime(a._t)}</time></div>
    <div class="who"><b><span class="c">${esc(c ? c.nombre_en_alertas : a.ciudad)}</span> · ${fuenteDisplay}</b><small>${esc(a.tipo_fuente)}</small></div>
    <div class="cls"><span class="path">${esc(a.familia)}<i>›</i>${esc(a.clase)}</span>${a.subtipos?.length ? `<span>${a.subtipos.map(esc).join(' · ')}</span>` : ''}</div>
    ${loc}
    <div class="txt${full ? '' : ' clamp'}">${esc((a.texto || '').trim())}</div>
    ${!full && long ? `<button class="link-btn expand" data-exp="${a.id}" aria-expanded="false">Ver completo</button>` : ''}
    <div class="ft">
      <a class="btn" href="${esc(a.enlace)}" target="_blank" rel="noopener noreferrer">${EXT} Abrir en X</a>
      <button class="btn read-btn" data-read="${a.id}" aria-pressed="${r}">${r ? 'Marcar como no leída' : 'Marcar como leída'}</button>
      ${a.publicaciones_del_evento > 1 ? `<span class="pubs">${a.publicaciones_del_evento} publicaciones</span>` : ''}
    </div>
  </article>`;
  }
  document.addEventListener('click', e => {
    const rb = e.target.closest('[data-read]'); if (rb) { toggleRead(rb.dataset.read); return; }
    const ex = e.target.closest('[data-exp]');
    if (ex) { const t = ex.closest('.ficha').querySelector('.txt'); const open = t.classList.toggle('clamp'); ex.textContent = open ? 'Ver completo' : 'Ver menos'; ex.setAttribute('aria-expanded', String(!open)); return; }
    const vm = e.target.closest('[data-open]'); if (vm) { openSheet(vm.dataset.open, vm); return; }
  });
  let sheetOpener = null;
  const sheet = $('#sheet'), sheetScrim = $('#sheetScrim');
  sheet.inert = true;
  function openSheet(id, opener){
    sheetOpener = opener;
    $('#sheetBody').innerHTML = fichaHTML(BY_ID.get(id), true);
    sheet.classList.add('on'); sheetScrim.classList.add('on'); sheet.setAttribute('aria-hidden','false'); sheet.inert = false;
    $('#sheetClose').focus();
  }
  function closeSheet(){
    sheet.classList.remove('on'); sheetScrim.classList.remove('on'); sheet.setAttribute('aria-hidden','true'); sheet.inert = true;
    sheetOpener?.focus?.();
  }
  $('#sheetClose').onclick = closeSheet; sheetScrim.onclick = closeSheet;

  // ── MONITOR ───────────────────────────────────────────────────────────────
  let monCity = 'bogota';
  const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
  /* Las coordenadas del archivo vienen estiradas y sesgadas. Esta transformación afín las lleva a longitud y latitud
     aproximadas (calibrada con 9 ciudades de ubicación conocida; error típico de 0,2 grados), para dibujar el país con sus proporciones reales. */
  const AFIN = { ax:[0.7559354, -0.1454167, -21.1679378], ay:[0.0510302, 1.0319907, -36.4696335] };
  function toLonLat(obj){
    const mapC = c => typeof c[0] === 'number' ? [AFIN.ax[0]*c[0] + AFIN.ax[1]*c[1] + AFIN.ax[2], AFIN.ay[0]*c[0] + AFIN.ay[1]*c[1] + AFIN.ay[2]] : c.map(mapC);
    const mapG = g => g.type === 'GeometryCollection' ? { ...g, geometries: g.geometries.map(mapG) } : { ...g, coordinates: mapC(g.coordinates) };
    if (obj.type === 'FeatureCollection') return { ...obj, features: obj.features.map(f => ({ ...f, geometry: mapG(f.geometry) })) };
    if (obj.type === 'Feature') return { ...obj, geometry: mapG(obj.geometry) };
    return mapG(obj);
  }
  function drawCoMap(){
    const box = $('#coMap');
    const W = 900, H = 1000;
    const mpios = toLonLat(topojson.feature(GEO_COLOMBIA, GEO_COLOMBIA.objects.mpios));
    const mainland = { type:'FeatureCollection', features: mpios.features.filter(f => !/SAN ANDRES|ARCHIPIELAGO/.test(norm(f.properties.dpt))) };
    const proj = d3.geoIdentity().reflectY(true).fitExtent([[30,30],[W-30,H-30]], mainland);
    const path = d3.geoPath(proj);
    const svg = d3.select(box).insert('svg', ':first-child').attr('viewBox', `0 0 ${W} ${H}`).attr('preserveAspectRatio','xMidYMid meet').style('overflow','hidden').attr('role','img').attr('aria-label','Mapa de Colombia con las cuatro ciudades monitoreadas');
    svg.append('g').selectAll('path').data(mainland.features).join('path').attr('class','mpio').attr('d', path);
    svg.append('path').datum(toLonLat(topojson.mesh(GEO_COLOMBIA, GEO_COLOMBIA.objects.mpios, (a,b) => a !== b))).attr('class','mpio-b').attr('d', path);
    svg.append('path').datum(toLonLat(topojson.mesh(GEO_COLOMBIA, GEO_COLOMBIA.objects.depts, (a,b) => a !== b))).attr('class','dept-b').attr('d', path);
    svg.append('path').datum(toLonLat(topojson.mesh(GEO_COLOMBIA, GEO_COLOMBIA.objects.depts, (a,b) => a === b && !/SAN ANDRES/.test(norm(a.properties.dpt))))).attr('class','nation').attr('d', path);
    const cities = CIUDADES.ciudades.map(c => {
      const f = mpios.features.find(f => f.properties.name === c.nombre_en_mapa_colombia && (c.id === 'bogota' || norm(f.properties.dpt).includes(norm(c.departamento))));
      return { c, f };
    }).filter(d => d.f);
    const polys = svg.append('g');
    polys.selectAll('path').data(cities).join('path').attr('class','city-poly').attr('d', d => path(d.f));
    const labelSide = { bogota:'right', medellin:'left', cali:'left', bucaramanga:'right' };
    const r7 = d3.scaleSqrt().domain([0, d3.max(cities, d => count7(d.c.id)) || 1]).range([9, 26]);
    cities.forEach(d => { CITY_LL[d.c.id] = proj.invert(path.centroid(d.f)); });
    const g = svg.append('g').selectAll('g').data(cities).join('g')
      .attr('class', d => 'city-g' + (d.c.id === monCity ? ' sel' : ''))
      .attr('transform', d => { const [x,y] = path.centroid(d.f); return `translate(${x},${y})`; })
      .attr('tabindex', 0).attr('role','button')
      .attr('aria-label', d => `${d.c.nombre}, ${count7(d.c.id)} alertas del ${SEMANA_TXT}`);
    g.append('circle').attr('class','halo').attr('r', d => r7(count7(d.c.id)));
    g.append('circle').attr('class','ring').attr('r', d => r7(count7(d.c.id)) * .55);
    g.append('circle').attr('class','ring r2').attr('r', d => r7(count7(d.c.id)) * .55);
    g.append('path').attr('class','xh').attr('d', d => { const R = r7(count7(d.c.id)) + 8; return `M${-R},0h${R-9}M9,0h${R-9}M0,${-R}v${R-9}M0,9v${R-9}`; });
    g.append('circle').attr('class','core').attr('r', 5.5);
    g.append('text').attr('x', d => labelSide[d.c.id] === 'left' ? -(r7(count7(d.c.id)) + 8) : r7(count7(d.c.id)) + 8).attr('y', -1).attr('text-anchor', d => labelSide[d.c.id] === 'left' ? 'end' : 'start').text(d => d.c.nombre);
    g.append('text').attr('class','sub').attr('x', d => labelSide[d.c.id] === 'left' ? -(r7(count7(d.c.id)) + 8) : r7(count7(d.c.id)) + 8).attr('y', 18).attr('text-anchor', d => labelSide[d.c.id] === 'left' ? 'end' : 'start').text(d => `${count7(d.c.id)} alertas · 7 días`);
    g.on('mousemove', (ev, d) => showTT(`<b>${esc(d.c.nombre)}</b><div class="r">Alertas del ${SEMANA_TXT} <span>${fmt(count7(d.c.id))}</span></div>`, ev))
     .on('mouseleave', hideTT)
     .on('click', (ev, d) => selectMonCity(d.c.id))
     .on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectMonCity(d.c.id); } });
    polys.selectAll('path').style('cursor','pointer')
     .on('mousemove', (ev, d) => showTT(`<b>${esc(d.c.nombre)}</b><div class="r">Alertas del ${SEMANA_TXT} <span>${fmt(count7(d.c.id))}</span></div>`, ev))
     .on('mouseleave', hideTT).on('click', (ev, d) => selectMonCity(d.c.id));
  }
  const CITY_LL = {};
  const fCoord = ll => ll ? `${fmtPct(Math.abs(ll[1]), 2)}° ${ll[1] >= 0 ? 'N' : 'S'} · ${fmtPct(Math.abs(ll[0]), 2)}° O` : '';
  function renderTelemetry(){
    const days = d3.timeDay.range(new Date(MIN_D + 'T00:00:00'), d3.timeDay.offset(new Date(MAX_D + 'T00:00:00'), 1));
    const perDay = days.map(d => { const k = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; return ALERTAS.filter(a => a.fecha.startsWith(k)).length; });
    const mx = d3.max(perDay) || 1, bw = 2, gap = 1;
    const spark = `<svg class="spark" width="${perDay.length*(bw+gap)}" height="30" aria-hidden="true">${perDay.map((v,i) => `<rect x="${i*(bw+gap)}" y="${30 - Math.max(1, v/mx*28)}" width="${bw}" height="${Math.max(1, v/mx*28)}" fill="${i >= perDay.length - 7 ? '#DCCBFF' : '#4B3D7E'}"/>`).join('')}</svg>`;
    const wk = ALERTAS.filter(a => a._t >= SEMANA && a._t <= DATA_HASTA);
    const alta = wk.filter(a => a.prioridad === 'Alta').length;
    const vigentes = wk.filter(a => a.vigente).length;
    const last = ALERTAS[0];
    const C = '<span class="corner tl"></span><span class="corner br"></span>';
    $('#telemetry').innerHTML = `
    <div class="card tm">${C}<span class="l">Alertas en el periodo</span><span class="v glow">${fmt(ALERTAS.length)}</span><span class="s">${fDate(new Date(MIN_D+'T12:00:00')).slice(0,-5)} a ${fDate(new Date(MAX_D+'T12:00:00'))}</span>${spark}</div>
    <div class="card tm">${C}<span class="l"><i class="led p-Alta blink" aria-hidden="true"></i>Prioridad alta, 7 días al ${fDate(DATA_HASTA).slice(0,-5)}</span><span class="v">${fmt(alta)}<span class="s">de ${fmt(wk.length)}</span></span><span class="s">${fmt(vigentes)} vigentes ahora</span></div>
    <div class="card tm">${C}<span class="l">Última alerta recibida</span><span class="v">${pad(last._t.getHours())}:${pad(last._t.getMinutes())}<span class="s">${fDate(last._t)}</span></span><span class="s">${esc(last.ciudad)} · ${esc(last.fuente)}</span></div>
    <div class="card tm">${C}<span class="l">Fuentes monitoreadas</span><span class="v">38</span><span class="s">26 cuentas de X, 12 estadísticas y georreferencia</span></div>`;
  }
  function selectMonCity(id){
    monCity = id;
    d3.selectAll('.city-g').classed('sel', d => d.c.id === id);
    renderPanel();
  }
  function renderPanel(){
    const c = CITY[monCity];
    $('#mapSel').textContent = c.nombre;
    $('#coords').innerHTML = `<b>${esc(c.nombre)}</b><br>${fCoord(CITY_LL[c.id])}<br>centro aproximado del municipio`;
    const list = alertsOf(monCity).slice(0, 8);
    $('#monPanel').innerHTML = `
    <span class="corner tl"></span><span class="corner br"></span>
    <div class="panel-h">
      <span class="eyebrow">Ciudad seleccionada</span>
      <h2>${esc(c.nombre)}</h2>
      <div class="row"><span>${esc(c.departamento)}</span><span class="live" style="font-size:12px"><span class="dot" aria-hidden="true"></span>Monitoreo activo</span></div>
      <div class="stats">
        <div class="stat"><b>${fmt(count7(monCity))}</b><span>Alertas, 7 días al ${fDate(DATA_HASTA).slice(0,-5)}</span></div>
        <div class="stat"><b id="statUnread">${fmt(unreadOf(monCity))}</b><span>Sin leer en total</span></div>
      </div>
    </div>
    <div class="panel-list">
      <h3 class="eyebrow">Últimas alertas</h3>
      ${list.map(a => `<div class="mini${leidas.has(a.id) ? ' is-read' : ''}" data-aid="${a.id}">
        <div class="top"><span class="src" style="display:inline-flex;align-items:center;gap:8px"><i class="led p-${esc(a.prioridad)}${a.prioridad === 'Alta' && a.vigente ? ' blink' : ''}" aria-hidden="true"></i><span class="unread-dot" aria-hidden="true"></span>${esc(a.fuente)}</span><span class="mono" style="white-space:nowrap">${fDateTime(a._t).replace(' 2026','')}</span></div>
        <div class="cls"><b>${esc(a.familia)}</b> › ${esc(a.clase)}${a.subtipos?.length ? ` · ${a.subtipos.map(esc).join(', ')}` : ''}</div>
        <div class="tags"><span class="tag p-${esc(a.prioridad)}">${esc(a.prioridad)}</span><span class="tag st ${stClass(a.estado_mostrado)}">${esc(a.estado_mostrado)}</span>
          <button class="link-btn" data-open="${a.id}">Ver más<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></div>
      </div>`).join('')}
    </div>
    <div class="panel-f"><button class="link-btn" id="seeAll">Ver todas las alertas de la ciudad <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>`;
    $('#seeAll').onclick = () => { resetFilters(); F.cities = new Set([c.nombre_en_alertas]); syncFilterUI(); location.hash = 'alertas'; };
  }

  // ── TERRITORIOS ───────────────────────────────────────────────────────────
  let terrCity = 'bogota';
  const terrState = { delito:'hurto_vehiculos', desde:RANGO_DEFECTO[0], hasta:RANGO_DEFECTO[1], sel:null };
  const rankState = {};
  function resetTerr(){ const [a, b] = rangoDef(DATOS_DELITOS[terrCity]); Object.assign(terrState, { delito:'hurto_vehiculos', desde:a, hasta:b, sel:null }); }
  resetTerr();
  const activeSeries = new Set(DELITOS);
  function renderCityList(){
    $('#cityList').innerHTML = ORDEN.map(id => { const c = CITY[id]; return `<button data-city="${id}" aria-pressed="${id === terrCity}"><b>${esc(c.nombre)}</b><span>${esc(c.departamento)}</span></button>`; }).join('');
    $('#cityList').onclick = e => { const b = e.target.closest('[data-city]'); if (!b) return; terrCity = b.dataset.city; resetTerr();
      $('#cityList').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.city === terrCity))); renderDash(); };
  }
  const monthOpts = (months, v) => months.map(m => `<option value="${m}"${m === v ? ' selected' : ''}>${mShort(m)}</option>`).join('');
  const delitoOpts = v => DELITOS.map(k => `<option value="${k}"${k === v ? ' selected' : ''}>${ETQ[k]}</option>`).join('');
  const inRange = (m, a, b) => m >= a && m <= b;
  const PEND_TXT = 'Datos de delitos en proceso de carga';

  function renderDash(){
    const c = CITY[terrCity];
    const D = DATOS_DELITOS[terrCity];
    const has = !!(D && D.kpis_por_mes && Object.keys(D.kpis_por_mes).length);
    const MR = has ? mesRef(D) : null;
    const lastA = alertsOf(terrCity)[0];
    const fDel = data.fuentesDelitos[terrCity];
    const fuenteLabel = fDel
      ? `<a href="${esc(fDel.url)}" target="_blank" rel="noopener noreferrer">${esc(fDel.entidad)}</a>`
      : esc(D?.meta?.fuente || '');
    const upd = has ? `Última actualización de los datos: <span class="mono" style="color:var(--text)">${mLong(ultimoMes(D))}</span>, ${fuenteLabel}`
                    : `Última alerta recibida: <span class="mono" style="color:var(--text)">${lastA ? fDateTime(lastA._t) : 'sin alertas'}</span>`;
    const obs = ALERTAS_DATA.meta.ultima_obstruccion_vial_por_ciudad[c.nombre_en_alertas];
    const obsD = obs ? new Date(obs) : null;
    const kpiCards = DELITOS.map(k => {
      if (!has) return `<div class="card kpi pending"><div class="k-h"><h3>${ETQ[k]}</h3></div><div class="pending-msg">${PEND_TXT}</div></div>`;
      const v = D.kpis_por_mes[MR]?.[k];
      if (!v) return `<div class="card kpi pending"><div class="k-h"><h3>${ETQ[k]}</h3></div><div class="pending-msg">${PEND_TXT}</div></div>`;
      const prev = mPrevYear(MR);
      const prevParcial = (parcialesDe(D)[k] || []).includes(prev);
      const notas = [];
      if (v.mes_parcial) notas.push(`${cap(mLong(MR))} parece incompleto en la fuente.`);
      if (prevParcial) notas.push(`${cap(mLong(prev))} parece incompleto en la fuente.`);
      if (!v.comparacion_confiable && !notas.length) notas.push('La fuente marca esta comparación como poco confiable.');
      const corte = D.meta.ultimo_dia_en_base?.[k];
      const corteD = corte ? new Date(corte + 'T12:00:00') : null;
      const corteAntes = corteD && corte.slice(0, 7) < MR;
      if (corteAntes) notas.push(`La base de este delito llega solo hasta el ${fDate(corteD)}.`);
      let varHTML;
      if (v.var_pct == null) varHTML = `<span class="vs">Sin variación calculable · ${fmt(v.mismo_mes_anio_anterior)} casos en ${mLong(prev)}</span>`;
      else { const up = v.var_pct > 0, z = v.var_pct === 0;
        varHTML = `<span class="${z ? 'vs' : up ? 'up' : 'down'}">${z ? '=' : up ? '▲' : '▼'} ${z ? '' : up ? '+' : '−'}${fmtPct(Math.abs(v.var_pct))}%</span><span class="vs">vs ${mLong(prev)} (${fmt(v.mismo_mes_anio_anterior)})</span>`; }
      const warn = (!v.comparacion_confiable || corteAntes) ? `<div class="warn">${WARN}<span>${!v.comparacion_confiable ? 'Comparación no confiable' : 'Datos incompletos'}</span></div>` : '';
      return `<div class="card kpi${!v.comparacion_confiable ? ' kpi-warn' : ''}"><div class="k-h"><h3>${ETQ[k]}</h3>
        ${notas.length ? `<button class="info" aria-label="Nota de calidad">${INFO}<span class="tip">${notas.map(esc).join(' ')}</span></button>` : ''}</div>
      <div class="big"><b>${fmt(v.casos)}</b><span>${mShort(MR)}${v.mes_parcial ? ' · parcial' : ''}</span></div>
      <div class="var">${varHTML}</div>${warn}
      <div class="k-f">Casos del mes${corteD ? ` · base hasta ${fDate(corteD)}` : ''}</div></div>`;
    }).join('');
    const obsCard = `<div class="card kpi"><div class="k-h"><h3>Última obstrucción vial</h3></div>
      ${obsD ? `<div><div class="when">${fDateTime(obsD)}</div><div class="rel">${rel(obsD)}</div></div>` : `<div class="pending-msg">Sin eventos registrados</div>`}
      <div class="k-f">Según alertas de redes</div></div>`;

    const trend = has ? `<div class="card" id="trendCard">
      <div class="card-h"><h3>Tendencia de criminalidad</h3>
        <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center">
        ${D.meta.meses_disponibles[0] < TENDENCIA_RECIENTE_DESDE ? `<div class="chips" id="rangeChips" role="group" aria-label="Periodo"><button class="chip" data-range="reciente" aria-pressed="${trendRange === 'reciente'}">Desde ${TENDENCIA_RECIENTE_DESDE.slice(0,4)}</button><button class="chip" data-range="completa" aria-pressed="${trendRange === 'completa'}">Desde ${D.meta.meses_disponibles[0].slice(0,4)}</button></div>` : ''}
        <div class="chips" id="seriesChips">${DELITOS.map(k => `<button class="chip" data-series="${k}" aria-pressed="${activeSeries.has(k)}"><i class="sw" style="background:${COLOR_DELITO[k]}"></i>${ETQ[k]}</button>`).join('')}</div></div></div>
      <div class="trend-body" id="trendBody"></div>
      <div class="card-f"><span class="hollow"><i></i> Mes parcial en la fuente</span><span>Fuente: ${fuenteLabel}</span></div></div>`
      : `<div class="card pending" style="min-height:360px;display:flex;flex-direction:column"><div class="card-h"><h3>Tendencia de criminalidad</h3></div><div class="pend-body" style="flex:1"><div class="pending-msg">${PEND_TXT}</div></div></div>`;

    let terr = '';
    if (c.tiene_mapa_territorial && GEO_TERRITORIAL[terrCity]) {
      const hasT = has && !!D.localidades;
      const months = hasT ? D.meta.meses_disponibles : [];
      const T_TXT = has ? `La fuente actual no trae datos por ${c.unidad_territorial}` : PEND_TXT;
      terr = `<div class="card">
      <div class="card-h"><h3>Análisis territorial</h3><span class="foot-note">${c.unidad_territorial === 'localidad' ? 'Localidades' : 'Comunas'} de ${esc(c.nombre.replace(' DC',''))}</span></div>
      <div class="terrmap" style="margin-top:14px;border-top:1px solid var(--border)">
        <div class="map" id="terrMap">${hasT ? '' : `<div class="notice">${T_TXT}</div>`}</div>
        <div class="ctrl">
          <div class="field"><label for="tDel">Delito</label><select id="tDel" ${hasT ? '' : 'disabled'}>${delitoOpts(terrState.delito)}</select></div>
          <div class="range">
            <div class="field"><label for="tDesde">Desde</label><select id="tDesde" ${hasT ? '' : 'disabled'}>${hasT ? monthOpts(months, terrState.desde) : '<option>—</option>'}</select></div>
            <div class="field"><label for="tHasta">Hasta</label><select id="tHasta" ${hasT ? '' : 'disabled'}>${hasT ? monthOpts(months, terrState.hasta) : '<option>—</option>'}</select></div>
          </div>
          <div class="legend" id="tLegend">${hasT ? '' : `<div class="pending-msg">${T_TXT}</div>`}</div>
          <div class="detail" id="tDetail" ${hasT ? '' : 'hidden'}></div>
        </div>
      </div></div>`;
    }

    const cards = has ? (D.meta.tarjetas_ranking || TARJETAS_DEFECTO) : TARJETAS_DEFECTO;
    const ranks = `<div class="ranks">${cards.map(t => {
      const key = t.clave, title = t.titulo;
      if (!has || !D.rankings?.[key]) return `<div class="card rank pending"><div class="card-h"><h3>${esc(title)}</h3></div><div class="pend-body" style="flex:1"><div class="pending-msg">${has ? 'La fuente actual no trae este desglose' : PEND_TXT}</div></div></div>`;
      const sk = terrCity + ':' + key;
      const [da, db] = rangoDef(D);
      const s = rankState[sk] ||= { delito:'hurto_vehiculos', desde:da, hasta:db };
      const months = D.meta.meses_disponibles;
      return `<div class="card rank${t.tipo === 'histograma' ? ' hist' : ''}" data-rank="${key}" data-sk="${sk}"><div class="card-h"><h3>${esc(title)}</h3></div>
      <div class="ctl">
        <div class="field"><label for="rk-${key}-d">Delito</label><select id="rk-${key}-d" data-k="delito">${delitoOpts(s.delito)}</select></div>
        <div class="field"><label for="rk-${key}-a">Desde</label><select id="rk-${key}-a" data-k="desde">${monthOpts(months, s.desde)}</select></div>
        <div class="field"><label for="rk-${key}-b">Hasta</label><select id="rk-${key}-b" data-k="hasta">${monthOpts(months, s.hasta)}</select></div>
      </div><div class="bars"></div></div>`;
    }).join('')}</div>`;

    $('#dash').innerHTML = `
    <div class="dash-h"><span class="eyebrow">${c.id === 'bogota' ? 'Distrito Capital' : 'Municipio'}</span>
      <h2>${esc(c.nombre)}<span class="sep">·</span><span class="dpt">${esc(c.departamento)}</span></h2>
      <div class="meta"><span class="live"><span class="dot" aria-hidden="true"></span>Activo</span><span>${upd}</span>${has && D.meta.nota_cobertura ? `<span class="warn">${WARN}<span>Datos hasta ${mLong(ultimoMes(D))}</span></span>` : ''}</div></div>
    <div class="kpis">${kpiCards}${obsCard}</div>
    ${trend}${terr}${ranks}`;

    if (has) {
      drawTrend(D);
      $('#seriesChips').onclick = e => { const b = e.target.closest('[data-series]'); if (!b) return; const k = b.dataset.series;
        if (activeSeries.has(k)) activeSeries.delete(k); else activeSeries.add(k);
        b.setAttribute('aria-pressed', String(activeSeries.has(k))); drawTrend(D); };
      if ($('#rangeChips')) $('#rangeChips').onclick = e => { const b = e.target.closest('[data-range]'); if (!b) return; trendRange = b.dataset.range;
        $('#rangeChips').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.range === trendRange))); drawTrend(D); };
      if (D.rankings) document.querySelectorAll('[data-rank]').forEach(card => {
        drawRank(card, D, cards.find(t => t.clave === card.dataset.rank));
        card.querySelectorAll('select').forEach(sel => sel.onchange = () => {
          const st = rankState[card.dataset.sk]; st[sel.dataset.k] = sel.value; fixRange(st, card, '[data-k="desde"]', '[data-k="hasta"]'); drawRank(card, D, cards.find(t => t.clave === card.dataset.rank)); });
      });
    }
    if (c.tiene_mapa_territorial && GEO_TERRITORIAL[terrCity]) {
      const hasT = has && !!D.localidades;
      drawTerrMap(c, D, hasT);
      if (hasT) ['#tDel','#tDesde','#tHasta'].forEach(s => $(s).onchange = () => {
        terrState.delito = $('#tDel').value; terrState.desde = $('#tDesde').value; terrState.hasta = $('#tHasta').value;
        fixRange(terrState, document, '#tDesde', '#tHasta'); drawTerrMap(c, D, true); });
    }
  }
  function fixRange(st, root, a, b){
    if (st.desde > st.hasta) { const t = st.desde; st.desde = st.hasta; st.hasta = t; root.querySelector(a).value = st.desde; root.querySelector(b).value = st.hasta; }
  }

  function drawTrend(D){
    const body = $('#trendBody'); if (!body) return;
    body.innerHTML = '';
    const W = Math.max(body.clientWidth - 24, 320), H = 300, m = {t:18, r:18, b:34, l:46};
    const avail = D.meta.meses_disponibles.filter(mm => trendRange === 'completa' || mm >= TENDENCIA_RECIENTE_DESDE);
    const first = mDate(avail[0]), last = mDate(avail[avail.length-1]);
    const all = d3.timeMonth.range(first, d3.timeMonth.offset(last, 1)).map(d => `${d.getFullYear()}-${pad(d.getMonth()+1)}`);
    const partial = {};
    Object.entries(parcialesDe(D)).forEach(([k, ms]) => ms.forEach(mm => (partial[mm] ||= []).push(k)));
    const series = DELITOS.filter(k => activeSeries.has(k)).map(k => ({ k, pts: all.map(mm => ({ m:mm, d:mDate(mm), v: mm < desdeDelito(D, k) ? null : (D.serie_mensual[k][mm] ?? null) })) }));
    const maxV = d3.max(DELITOS.filter(k => activeSeries.has(k)).flatMap(k => avail.filter(mm => mm >= desdeDelito(D, k)).map(mm => D.serie_mensual[k][mm] || 0))) || 1;
    const x = d3.scaleTime().domain([first, last]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, maxV * 1.08]).nice().range([H - m.b, m.t]);
    const svg = d3.select(body).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role','img').attr('aria-label', `Casos mensuales por delito, ${mLong(avail[0])} a ${mLong(avail[avail.length-1])}`);
    svg.append('g').attr('class','grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(''));
    // tramo sin datos
    const gaps = all.filter(mm => !avail.includes(mm));
    if (gaps.length) {
      const g0 = d3.timeMonth.offset(mDate(gaps[0]), 0), g1 = mDate(gaps[gaps.length-1]);
      const gx0 = x(d3.timeMonth.offset(g0, -1)) + 6, gx1 = x(d3.timeMonth.offset(g1, 1)) - 6;
      svg.append('rect').attr('x', gx0).attr('y', m.t).attr('width', Math.max(gx1 - gx0, 0)).attr('height', H - m.b - m.t).attr('fill','url(#hatchT)');
      svg.append('defs').html('<pattern id="hatchT" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#0D0B14"/><line x1="0" y1="0" x2="0" y2="8" stroke="#2A2540" stroke-width="1"/></pattern>');
      svg.append('text').attr('x', (gx0 + gx1) / 2).attr('y', m.t + 14).attr('text-anchor','middle').attr('fill','#7A7590').attr('font-family','Outfit, sans-serif').attr('font-size', 10.5).text('Sin datos');
      svg.append('text').attr('x', (gx0 + gx1) / 2).attr('y', m.t + 28).attr('text-anchor','middle').attr('fill','#7A7590').attr('font-family','Outfit, sans-serif').attr('font-size', 10.5).text(`${mAxis(gaps[0])}–${mAxis(gaps[gaps.length-1])}`);
    }
    const long = avail.length > 30;
    const step = long ? 1 : (W < 700 ? 2 : 1);
    const ticks = long ? avail.filter(mm => mm.endsWith('-01')) : avail.filter((_, i) => i % step === 0);
    svg.append('g').attr('class','axis').attr('transform', `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickValues(ticks.map(mDate)).tickFormat(d => long ? String(d.getFullYear()) : mAxis(`${d.getFullYear()}-${pad(d.getMonth()+1)}`)).tickSizeOuter(0));
    svg.append('g').attr('class','axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d => fmt(d)).tickSizeOuter(0)).call(g => g.select('.domain').remove());
    const line = d3.line().defined(p => p.v != null).x(p => x(p.d)).y(p => y(p.v)).curve(d3.curveMonotoneX);
    series.forEach(s => {
      svg.append('path').datum(s.pts).attr('fill','none').attr('stroke', COLOR_DELITO[s.k]).attr('stroke-width', s.k === 'hurto_motos' ? 1.5 : 2.25).attr('stroke-linejoin','round').attr('d', line);
      svg.append('g').selectAll('circle').data(s.pts.filter(p => p.v != null)).join('circle')
        .attr('cx', p => x(p.d)).attr('cy', p => y(p.v)).attr('r', p => (partial[p.m] || []).includes(s.k) ? 4.5 : (long ? 0 : 2.8))
        .attr('fill', p => (partial[p.m] || []).includes(s.k) ? '#0D0B14' : COLOR_DELITO[s.k])
        .attr('stroke', COLOR_DELITO[s.k]).attr('stroke-width', p => (partial[p.m] || []).includes(s.k) ? 1.8 : 0);
    });
    const vline = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).attr('stroke','#7E62C2').attr('stroke-dasharray','3 3').attr('opacity', 0);
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill','transparent')
      .on('mousemove', ev => {
        if (!series.length) return;
        const [px] = d3.pointer(ev); const t = x.invert(px);
        const mm = avail.reduce((best, cur) => Math.abs(mDate(cur) - t) < Math.abs(mDate(best) - t) ? cur : best, avail[0]);
        vline.attr('x1', x(mDate(mm))).attr('x2', x(mDate(mm))).attr('opacity', 1);
        showTT(`<b>${mLong(mm)}</b>${series.map(s => `<div class="r"><em><i style="background:${COLOR_DELITO[s.k]}"></i>${ETQ[s.k]}</em><span>${mm < desdeDelito(D, s.k) ? 'sin datos' : fmt(D.serie_mensual[s.k][mm])}${(partial[mm]||[]).includes(s.k) ? ' ○' : ''}</span></div>`).join('')}${partial[mm] ? '<div class="r" style="margin-top:4px">○ Mes parcial en la fuente</div>' : ''}`, ev);
      })
      .on('mouseleave', () => { vline.attr('opacity', 0); hideTT(); });
  }

  function drawTerrMap(c, D, has){
    const box = $('#terrMap'); if (!box) return;
    box.querySelector('svg')?.remove();
    const geo = GEO_TERRITORIAL[c.id];
    const W = 640, H = 560;
    const proj = d3.geoIdentity().reflectY(true).fitExtent([[24,24],[W-24,H-24]], geo);
    const path = d3.geoPath(proj);
    const svg = d3.select(box).insert('svg', ':first-child').attr('viewBox', `0 0 ${W} ${H}`).attr('preserveAspectRatio','xMidYMid meet').attr('role','img').attr('aria-label', `Mapa de ${c.unidad_territorial === 'localidad' ? 'localidades' : 'comunas'} de ${c.nombre}`);
    svg.append('defs').html('<pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#0D0B14"/><line x1="0" y1="0" x2="0" y2="7" stroke="#3B3160" stroke-width="1.2"/></pattern>');
    if (!has) {
      svg.append('g').selectAll('path').data(geo.features).join('path').attr('class','neutral').attr('d', path)
        .on('mousemove', (ev, f) => showTT(`<b>${esc(f.properties.nombre)}</b><div class="r">Comuna ${f.properties.cod}<span>Sin datos por comuna</span></div>`, ev)).on('mouseleave', hideTT);
      return;
    }
    const L = D.localidades;
    const sumFor = cod => { const o = L[String(cod)]?.casos?.[terrState.delito] || {}; return Object.entries(o).reduce((s,[mm,v]) => s + (inRange(mm, terrState.desde, terrState.hasta) ? v : 0), 0); };
    const isRural = f => f.properties.rural || (c.id === 'bogota' && f.properties.cod === 20);
    const vals = geo.features.map(f => ({ f, v: sumFor(f.properties.cod), rural: isRural(f) }));
    const urban = vals.filter(d => !d.rural);
    const total = urban.reduce((s, d) => s + d.v, 0);
    const q = d3.scaleQuantile().domain(urban.map(d => d.v)).range(ESCALA);
    const ranked = urban.slice().sort((a,b) => b.v - a.v);
    svg.append('g').selectAll('path').data(vals).join('path')
      .attr('class', d => 'loc' + (d.rural ? ' rural' : '') + (terrState.sel === d.f.properties.cod ? ' sel' : ''))
      .attr('d', d => path(d.f)).attr('fill', d => d.rural ? 'url(#hatch)' : q(d.v))
      .attr('tabindex', d => d.rural ? null : 0)
      .on('mousemove', (ev, d) => showTT(d.rural ? `<b>${esc(d.f.properties.nombre)}</b><div class="r">Rural, sin casos reportados</div>`
         : `<b>${esc(d.f.properties.nombre)}</b><div class="r">Casos <span>${fmt(d.v)}</span></div><div class="r">% del total del mapa <span>${fmtPct(total ? d.v / total * 100 : 0)}%</span></div>`, ev))
      .on('mouseleave', hideTT)
      .on('click', (ev, d) => { if (d.rural) return; terrState.sel = d.f.properties.cod; svg.selectAll('.loc').classed('sel', x => x.f.properties.cod === terrState.sel); renderDetail(); })
      .on('keydown', (ev, d) => { if ((ev.key === 'Enter' || ev.key === ' ') && !d.rural) { ev.preventDefault(); terrState.sel = d.f.properties.cod; svg.selectAll('.loc').classed('sel', x => x.f.properties.cod === terrState.sel); renderDetail(); } });
    svg.selectAll('.loc.sel').raise();
    const rural = vals.find(d => d.rural);
    if (rural) { const [cx, cy] = path.centroid(rural.f); svg.append('text').attr('class','loc-label').attr('x', cx).attr('y', cy).attr('text-anchor','middle').text('Rural, sin casos reportados'); }
    const fueraN = D.casos_fuera_del_mapa ? Object.entries(D.casos_fuera_del_mapa[terrState.delito] || {}).reduce((a,[mm,v]) => a + (inRange(mm, terrState.desde, terrState.hasta) ? v : 0), 0) : null;
    const fueraTxt = fueraN != null ? `${fmt(fueraN)} casos de corregimientos o sin comuna en este rango no aparecen en el mapa, pero sí cuentan en los totales de la ciudad.` : `${D.meta.casos_sin_localizacion_excluidos_del_mapa ?? 0} casos sin localización no aparecen en el mapa.`;
    const th = q.quantiles();
    const mn = d3.min(urban, d => d.v), mx = d3.max(urban, d => d.v);
    const lo = i => i === 0 ? mn : Math.ceil(th[i-1]);
    const hi = i => i === 3 ? mx : Math.max(Math.ceil(th[i]) - 1, lo(i));
    $('#tLegend').innerHTML = `<div class="eyebrow" style="margin-bottom:8px">${ETQ[terrState.delito]} · ${mShort(terrState.desde)} a ${mShort(terrState.hasta)}</div>
    <div class="bar">${ESCALA.map(cl => `<i style="background:${cl}"></i>`).join('')}</div>
    <div class="ths">${ESCALA.map((_, i) => `<span>${fmt(lo(i))}–${fmt(hi(i))}</span>`).join('')}</div>
    <div class="lv"><span>Bajo</span><span>Medio</span><span>Alto</span></div>
    ${c.id === 'bogota' ? `<div class="extra"><i style="background:repeating-linear-gradient(135deg,#3B3160 0 1px,#0D0B14 1px 5px)"></i>Rural, sin casos reportados</div>` : ''}
    <div class="foot-note" style="margin-top:10px">Total en el mapa: ${fmt(total)} casos. ${fueraTxt}</div>`;
    function renderDetail(){
      const el = $('#tDetail');
      const d = vals.find(v => v.f.properties.cod === terrState.sel);
      if (!d) { el.innerHTML = `<span class="eyebrow">Detalle</span><span style="color:var(--text-soft);font-size:13px">Haz clic en una ${c.unidad_territorial} para ver su detalle.</span>`; return; }
      const pos = ranked.findIndex(r => r.f.properties.cod === d.f.properties.cod) + 1;
      el.innerHTML = `<span class="eyebrow">${cap(c.unidad_territorial)} seleccionada</span><div class="nm">${esc(d.f.properties.nombre)}</div>
      <dl><dt>Casos</dt><dd>${fmt(d.v)}</dd><dt>% del total del mapa</dt><dd>${fmtPct(total ? d.v / total * 100 : 0)}%</dd><dt>Puesto</dt><dd>${pos} de ${ranked.length}</dd><dt>Tramo</dt><dd>${['Bajo','Medio bajo','Medio alto','Alto'][ESCALA.indexOf(q(d.v))]}</dd></dl>`;
    }
    renderDetail();
  }

  function drawRank(card, D, t = {}){
    const key = card.dataset.rank, st = rankState[card.dataset.sk];
    const src = D.rankings[key][st.delito] || {};
    const agg = {};
    Object.entries(src).forEach(([mm, obj]) => { if (inRange(mm, st.desde, st.hasta)) Object.entries(obj).forEach(([cat, v]) => agg[cat] = (agg[cat] || 0) + v); });
    const total = Object.values(agg).reduce((a,b) => a + b, 0);
    const isNR = k => /^no reportado$/i.test(k);
    let rows;
    if (t.orden_fijo && t.orden) { rows = t.orden.filter(k => k in agg || t.tipo === 'histograma').map(k => [k, agg[k] || 0]); Object.keys(agg).filter(k => !t.orden.includes(k)).forEach(k => rows.splice(rows.length - (isNR(rows[rows.length-1]?.[0] || '') ? 1 : 0), 0, [k, agg[k]])); }
    else rows = Object.entries(agg).sort((a,b) => (isNR(a[0]) - isNR(b[0])) || (b[1] - a[1]));
    const nr = agg[Object.keys(agg).find(isNR)] || 0;
    const nrPct = total ? nr / total * 100 : 0;
    const max = d3.max(rows.filter(r => !isNR(r[0])), r => r[1]) || 1;
    const lab = k => /^\d/.test(k) ? k : sentence(k);
    const box = card.querySelector('.bars');
    if (!total) { box.innerHTML = `<div class="empty">Sin casos en el rango elegido.</div>`; return; }
    const foot = `<div class="foot-note" style="margin-top:4px">${fmt(total)} casos · ${mShort(st.desde)} a ${mShort(st.hasta)}${t.nota ? ` · ${esc(t.nota)}` : ''}</div>`;
    const warnNR = nrPct > 50 ? `<div class="warn">${WARN}<span>${fmtPct(nrPct, 0)}% sin dato</span></div>` : '';
    if (t.tipo === 'histograma') {
      box.innerHTML = warnNR + `<div class="histo">${rows.map(([k, v]) => `<div class="hcol${isNR(k) ? ' nr' : ''}" title="${esc(lab(k))}: ${fmt(v)} (${fmtPct(v / total * 100)}%)"><span class="hv">${v ? fmt(v) : ''}</span><span class="hb"><i style="height:${isNR(k) ? Math.min(v / max, 1) * 100 : v / max * 100}%"></i></span><span class="hl">${esc(isNR(k) ? 'N/R' : k)}</span></div>`).join('')}</div>` + foot;
      return;
    }
    box.innerHTML = warnNR + rows.map(([k, v]) => `<div class="brow${isNR(k) ? ' nr' : ''}"><span class="lb" title="${esc(lab(k))}">${esc(lab(k))}</span><span class="vl"><b>${fmt(v)}</b>${fmtPct(v / total * 100)}%</span><span class="tr"><i style="width:${Math.max(Math.min(v / max, 1) * 100, .8)}%"></i></span></div>`).join('') + foot;
  }

  // ── ALERTAS ───────────────────────────────────────────────────────────────
  const PRIOS = ['Alta','Media','Baja'];
  const ESTADOS = ['Alerta en curso','Alerta anticipada','Alerta pasada','Actualización o cierre','Informe'];
  const ESTADO_LABEL = { 'Alerta en curso':'En curso', 'Alerta anticipada':'Anticipada', 'Alerta pasada':'Pasada', 'Actualización o cierre':'Actualización', 'Informe':'Informe' };
  const MIN_D = ALERTAS_DATA.meta.desde, MAX_D = ALERTAS_DATA.meta.hasta;
  const F = { desde:MIN_D, hasta:MAX_D, cities:new Set(), fam:'', cla:'', sub:'', prio:new Set(), est:new Set() };
  let vigFilter = 'todas', shown = 24, filtered = [];
  function resetFilters(){ vigFilter = 'todas'; Object.assign(F, { desde:MIN_D, hasta:MAX_D, cities:new Set(), fam:'', cla:'', sub:'', prio:new Set(), est:new Set() }); }
  function chipRow(el, items, set, label = x => x){
    el.innerHTML = items.map(v => `<button class="chip" data-v="${esc(v)}" aria-pressed="${set.has(v)}">${esc(label(v))}</button>`).join('');
  }
  const uniq = arr => [...new Set(arr)].sort((a,b) => a.localeCompare(b, 'es'));
  function syncFilterUI(){
    $('#fDesde').value = F.desde; $('#fHasta').value = F.hasta;
    $('#fDesde').min = $('#fHasta').min = MIN_D; $('#fDesde').max = $('#fHasta').max = MAX_D;
    const fams = uniq(ALERTAS.map(a => a.familia));
    if (F.fam && !fams.includes(F.fam)) F.fam = '';
    const clas = uniq(ALERTAS.filter(a => !F.fam || a.familia === F.fam).map(a => a.clase));
    if (F.cla && !clas.includes(F.cla)) F.cla = '';
    const subs = uniq(ALERTAS.filter(a => (!F.fam || a.familia === F.fam) && (!F.cla || a.clase === F.cla)).flatMap(a => a.subtipos || []));
    if (F.sub && !subs.includes(F.sub)) F.sub = '';
    const opt = (arr, v, all) => `<option value="">${all}</option>` + arr.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
    $('#fFam').innerHTML = opt(fams, F.fam, 'Todas las familias');
    $('#fCla').innerHTML = opt(clas, F.cla, 'Todas las clases');
    $('#fSub').innerHTML = opt(subs, F.sub, 'Todos los subtipos');
    chipRow($('#fCity'), ORDEN.map(id => CITY[id].nombre_en_alertas), F.cities);
    chipRow($('#fPri'), PRIOS, F.prio);
    chipRow($('#fEst'), ESTADOS, F.est, v => ESTADO_LABEL[v] || v);
    $('#fVig').innerHTML = [['todas','Todas'],['vigentes','Vigentes']].map(([v,l]) => `<button class="chip" data-vig="${v}" aria-pressed="${vigFilter === v}">${l}</button>`).join('');
  }
  function applyFilters(){
    const d0 = F.desde || MIN_D, d1 = F.hasta || MAX_D;
    filtered = ALERTAS.filter(a => {
      const day = a.fecha.slice(0, 10);
      if (day < d0 || day > d1) return false;
      if (vigFilter === 'vigentes' && !a.vigente) return false;
      if (F.cities.size && !F.cities.has(a.ciudad)) return false;
      if (F.fam && a.familia !== F.fam) return false;
      if (F.cla && a.clase !== F.cla) return false;
      if (F.sub && !(a.subtipos || []).includes(F.sub)) return false;
      if (F.prio.size && !F.prio.has(a.prioridad)) return false;
      if (F.est.size && !F.est.has(a.estado_mostrado)) return false;
      return true;
    });
  }
  function updateAlertCounter(){
    if (!filtered) return;
    const u = filtered.filter(a => !leidas.has(a.id)).length;
    $('#aCount').innerHTML = `<b>${fmt(filtered.length)}</b> alertas · <b>${fmt(u)}</b> sin leer`;
  }
  function renderAlerts(reset){
    if (reset) shown = 24;
    applyFilters();
    $('#agrid').innerHTML = filtered.length ? filtered.slice(0, shown).map(a => fichaHTML(a, false)).join('') : `<div class="card noresult">No hay alertas con estos filtros. Prueba ampliando el rango de fechas o limpiando los filtros.</div>`;
    $('#moreBtn').hidden = shown >= filtered.length;
    $('#moreBtn').textContent = `Cargar más (${fmt(Math.min(24, filtered.length - shown))} de ${fmt(filtered.length - shown)} restantes)`;
    updateAlertCounter();
  }
  $('#moreBtn').onclick = () => {
    const start = shown; shown += 24;
    $('#agrid').insertAdjacentHTML('beforeend', filtered.slice(start, shown).map(a => fichaHTML(a, false)).join(''));
    $('#moreBtn').hidden = shown >= filtered.length;
    $('#moreBtn').textContent = `Cargar más (${fmt(Math.min(24, filtered.length - shown))} de ${fmt(filtered.length - shown)} restantes)`;
  };
  const onFilter = () => { syncFilterUI(); renderAlerts(true); };
  $('#fDesde').onchange = e => { F.desde = e.target.value || MIN_D; if (F.desde > F.hasta) F.hasta = F.desde; onFilter(); };
  $('#fHasta').onchange = e => { F.hasta = e.target.value || MAX_D; if (F.hasta < F.desde) F.desde = F.hasta; onFilter(); };
  $('#fFam').onchange = e => { F.fam = e.target.value; F.cla = ''; F.sub = ''; onFilter(); };
  $('#fCla').onchange = e => { F.cla = e.target.value; F.sub = ''; onFilter(); };
  $('#fSub').onchange = e => { F.sub = e.target.value; onFilter(); };
  [['#fCity','cities'],['#fPri','prio'],['#fEst','est']].forEach(([sel, key]) => $(sel).addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return; const v = b.dataset.v;
    if (F[key].has(v)) F[key].delete(v); else F[key].add(v); onFilter();
  }));
  $('#fVig').addEventListener('click', e => {
    const b = e.target.closest('[data-vig]'); if (!b) return;
    vigFilter = b.dataset.vig; onFilter();
  });
  $('#fClear').onclick = () => { resetFilters(); onFilter(); };

  // ── FUENTES ───────────────────────────────────────────────────────────────
  function renderFuentes(){
    const ciudadNombres = { bogota:'Bogotá', medellin:'Medellín', cali:'Cali', bucaramanga:'Bucaramanga' };
    const tipoLabel = { x:'Cuentas de X', estadisticas:'Estadísticas', georreferencia:'Georreferencia' };
    const usadaLabel = { alertas:'Alertas', territorios_delitos:'Territorios, delitos', territorios_rankings:'Territorios, rankings', territorios_mapa:'Territorios, mapa' };
    const metodologia = `<div class="card fu-meta">
      <h3>Metodología</h3>
      <p>Las alertas de X se clasifican en familia, clase y subtipo con una prioridad asignada. Los datos de delitos provienen de fuentes oficiales con su fecha de corte publicada. Los meses con datos incompletos en la fuente se marcan como parciales.</p>
    </div>`;
    const sections = ORDEN.map(cid => {
      const ff = data.fuentes.filter(f => f.ciudad === cid);
      const grupos = ['x','estadisticas','georreferencia'].map(tipo => {
        const items = ff.filter(f => f.tipo === tipo && f.usada_en.length > 0);
        if (!items.length) return '';
        return `<div class="fu-grupo">
          <span class="eyebrow">${tipoLabel[tipo]}</span>
          <div class="fu-list">${items.map(f => `<div class="fu-row">
            <a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer" class="fu-nombre">${esc(f.entidad)}</a>
            <span class="fu-usa">${esc(f.usada_en.map(u => usadaLabel[u] || u).join(', '))}</span>
          </div>`).join('')}</div>
        </div>`;
      }).join('');
      if (!grupos.trim()) return '';
      return `<div class="card fu-ciudad"><h3>${ciudadNombres[cid]}</h3>${grupos}</div>`;
    }).join('');
    $('#fuentesContent').innerHTML = metodologia + `<div class="fu-grid">${sections}</div>`;
  }

  // ── Inicio ────────────────────────────────────────────────────────────────
  let rz;
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if ($('#trendBody') && DATOS_DELITOS[terrCity] && rendered.terr) drawTrend(DATOS_DELITOS[terrCity]); }, 150); });
  syncFilterUI();
  applyFilters();
  updateCounts();
  route();
})();
