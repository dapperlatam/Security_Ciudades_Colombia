// js/views/notificaciones.js — Vista de configuración de notificaciones

export function renderNotificaciones(container, deps) {
  const {
    alertas, REF, cityByAlert, GEO_BOGOTA, GEO_MEDELLIN,
    t, tVal, fDate, fDateTime, fmt, openSheet, getLang, colHHMM,
    loadPrefs, savePrefs, matchAlert, getMatchingAlerts, countByDay,
    CITY, showToastAlert, onPrefsChange,
  } = deps;

  const prefs = loadPrefs();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad = n => String(n).padStart(2, '0');

  // Build zone list from geo data
  const ALL_ZONES = [];
  if (GEO_BOGOTA?.features) {
    GEO_BOGOTA.features.forEach(f => {
      if (f.properties?.nombre && !f.properties.rural) {
        ALL_ZONES.push({ nombre: f.properties.nombre, city: 'Bogotá' });
      }
    });
  }
  if (GEO_MEDELLIN?.features) {
    GEO_MEDELLIN.features.forEach(f => {
      if (f.properties?.nombre && !f.properties.rural) {
        ALL_ZONES.push({ nombre: f.properties.nombre, city: 'Medellín' });
      }
    });
  }

  // Build type tree from alerts (skip clase=familia duplicates)
  const typeTree = {};
  alertas.forEach(a => {
    if (!a.familia) return;
    const famKey = a.familia.toLowerCase();
    if (!typeTree[famKey]) typeTree[famKey] = new Set();
    if (a.clase && a.clase.toLowerCase() !== famKey) typeTree[famKey].add(a.clase.toLowerCase());
  });

  // City list from CITY object
  const ALL_CITIES = Object.values(CITY || {});

  function updateCounter() {
    const matches = getMatchingAlerts(alertas, prefs, REF, cityByAlert, 7);
    const n = matches.length;
    const bigEl = container.querySelector('#nvCountBig');
    const txtEl = container.querySelector('#nvCountTxt');
    const sparkEl = container.querySelector('#nvSpark');
    if (bigEl) bigEl.textContent = fmt(n);
    if (txtEl) txtEl.textContent = n > 0 ? t('notif.counter_text', { n: fmt(n) }) : t('notif.counter_zero');
    if (sparkEl) {
      const days = countByDay(matches, REF, 7);
      const max = Math.max(...days.map(d => d.count), 1);
      const W = 7 * 18, H = 36;
      const bars = days.map((d, i) => {
        const h = Math.max(2, Math.round(d.count / max * (H - 4)));
        return `<rect x="${i * 18 + 4}" y="${H - h}" width="10" height="${h}" rx="2" fill="var(--accent)" opacity="${d.count > 0 ? 1 : 0.2}"/>`;
      }).join('');
      sparkEl.innerHTML = `<svg width="${W + 8}" height="${H}" aria-hidden="true" style="display:block">${bars}</svg>`;
    }
  }

  function getPreviewAlert() {
    const matches = getMatchingAlerts(alertas, prefs, REF, cityByAlert, 7);
    return matches[0] || alertas[0] || null;
  }

  function renderWebhookPayload(a) {
    if (!a) return `<div class="np-empty">${esc(t('notif.no_matching_alert'))}</div>`;
    const geo = {};
    const payload = {
      id: a.id,
      ciudad: a.ciudad,
      zona: a.ubicacion || null,
      lat: geo.lat || null,
      lon: geo.lon || null,
      precision: geo.precision || null,
      familia: a.familia,
      clase: a.clase,
      prioridad: a.prioridad,
      estado_mostrado: a.estado_mostrado,
      fecha: a.fecha,
      enlace: a.enlace,
      indice_zona: null,
    };
    const lines = Object.entries(payload).map(([k, v]) => {
      const kHtml = `<span class="wh-key">"${esc(k)}"</span>`;
      let vHtml;
      if (v === null) vHtml = `<span style="color:var(--text-dim)">null</span>`;
      else if (typeof v === 'number') vHtml = `<span class="wh-num">${v}</span>`;
      else vHtml = `<span class="wh-str">"${esc(String(v))}"</span>`;
      return `  ${kHtml}: ${vHtml}`;
    });
    return `<pre class="webhook-preview">{
${lines.join(',\n')}
}</pre>`;
  }

  function renderEmailPreview(a) {
    if (!a) return `<div class="np-empty">${esc(t('notif.no_matching_alert'))}</div>`;
    const subject = t('notif.email_subject', { prioridad: tVal('prioridad', a.prioridad), ciudad: a.ciudad });
    const priLabel = tVal('prioridad', a.prioridad);
    const famLabel = tVal('familia', a.familia);
    const claLabel = tVal('clase', a.clase);
    return `<div class="email-preview">
      <div class="email-subject">${esc(subject)}</div>
      <div class="email-body">
        <b>${esc(priLabel)}</b> — ${esc(famLabel)}, ${esc(claLabel)}<br>
        ${esc((a.texto || '').trim().slice(0, 200))}${(a.texto || '').length > 200 ? '…' : ''}
      </div>
    </div>`;
  }

  function renderWaPreview(a) {
    if (!a) return `<div class="np-empty">${esc(t('notif.no_matching_alert'))}</div>`;
    const famLabel = tVal('familia', a.familia);
    const claLabel = tVal('clase', a.clase);
    const priLabel = tVal('prioridad', a.prioridad);
    const txt = `${priLabel} | ${a.ciudad} — ${famLabel}, ${claLabel}\n${(a.texto || '').trim().slice(0, 160)}`;
    const time = colHHMM(a._t);
    return `<div class="wa-preview">
      <div class="wa-bubble">
        <div class="wa-txt">${esc(txt)}</div>
        <div class="wa-time">${time}</div>
      </div>
    </div>`;
  }

  function renderAppPreview(a) {
    if (!a) return `<div class="np-empty">${esc(t('notif.no_matching_alert'))}</div>`;
    const famLabel = tVal('familia', a.familia);
    const claLabel = tVal('clase', a.clase);
    const priLabel = tVal('prioridad', a.prioridad);
    return `<div class="app-preview">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="tag p-${esc(a.prioridad)}">${esc(priLabel)}</span>
        <b style="font-size:13px">${esc(a.ciudad)}</b>
        <span style="margin-left:auto;font-family:var(--mono);font-size:11px;color:var(--text-dim)">${colHHMM(a._t)}</span>
      </div>
      <div style="font-size:12.5px;color:var(--text-soft)"><b>${esc(famLabel)}</b> › ${esc(claLabel)}</div>
      <div style="font-size:12.5px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc((a.texto || '').trim())}</div>
    </div>`;
  }

  function renderChannelPreviews() {
    const a = getPreviewAlert();
    let html = '';
    const noAlert = `<div class="np-empty" style="padding:12px 0">${esc(t('notif.no_matching_alert'))}</div>`;

    // App
    if (prefs.canales.app) {
      html += `<div class="channel-preview">${a ? renderAppPreview(a) : noAlert}</div>`;
    }
    // Email
    if (prefs.canales.correo) {
      html += `<div class="channel-preview" style="margin-top:8px">${a ? renderEmailPreview(a) : noAlert}</div>`;
    }
    // WhatsApp
    if (prefs.canales.whatsapp) {
      html += `<div class="channel-preview" style="margin-top:8px">${a ? renderWaPreview(a) : noAlert}</div>`;
    }
    // Webhook
    if (prefs.canales.webhook) {
      html += `<div class="channel-preview" style="margin-top:8px">
        <div class="nv-label" style="margin-bottom:6px">${esc(t('notif.webhook_label'))}</div>
        ${a ? renderWebhookPayload(a) : noAlert}
      </div>`;
    }
    return html || `<div class="np-empty">${esc(t('notif.no_matching_alert'))}</div>`;
  }

  function buildTypeTreeHTML() {
    return Object.entries(typeTree).map(([famKey, clasesSet]) => {
      const famChecked = prefs.tipos.familias.includes(famKey);
      const famLabel = tVal('familia', famKey) || famKey;
      const clases = [...clasesSet].sort();
      const clasesHTML = clases.map(claKey => {
        const claChecked = famChecked || prefs.tipos.clases.includes(claKey);
        const claLabel = tVal('clase', claKey) || claKey;
        return `<label class="tt-cla-row">
          <input type="checkbox" class="tt-cla" data-fam="${esc(famKey)}" data-cla="${esc(claKey)}"
            ${claChecked ? 'checked' : ''} ${famChecked ? 'disabled' : ''}>
          ${esc(claLabel)}
        </label>`;
      }).join('');
      return `<div class="tt-familia">
        <label class="tt-fam-row">
          <input type="checkbox" class="tt-fam" data-fam="${esc(famKey)}" ${famChecked ? 'checked' : ''}>
          ${esc(famLabel)}
        </label>
        <div class="tt-clases">${clasesHTML}</div>
      </div>`;
    }).join('');
  }

  function buildZoneTagsHTML() {
    if (!prefs.zonas.length) return `<span class="nv-label">${esc(t('notif.zones_empty'))}</span>`;
    return prefs.zonas.map(z => `<span class="zone-tag">${esc(z)}<button data-remove-zone="${esc(z)}" aria-label="Quitar ${esc(z)}">×</button></span>`).join('');
  }

  function buildKwTagsHTML() {
    return prefs.palabras_clave.map(kw => `<span class="kw-tag">${esc(kw)}<button data-remove-kw="${esc(kw)}" aria-label="Quitar ${esc(kw)}">×</button></span>`).join('');
  }

  function buildCityChipsHTML() {
    return ALL_CITIES.map(c => {
      const sel = prefs.ciudades.includes(c.id);
      return `<button class="chip${sel ? ' on' : ''}" data-city-chip="${esc(c.id)}" aria-pressed="${sel}">${esc(c.nombre)}</button>`;
    }).join('');
  }

  function buildPrioChipsHTML() {
    return ['Alta', 'Media', 'Baja'].map(p => {
      const sel = prefs.prioridad_minima === p;
      return `<button class="chip${sel ? ' on' : ''}" data-prio-chip="${esc(p)}" aria-pressed="${sel}">${esc(tVal('prioridad', p))}</button>`;
    }).join('');
  }

  function buildFreqChipsHTML() {
    return [
      ['tiempo_real', 'notif.freq_realtime'],
      ['resumen_diario', 'notif.freq_daily'],
      ['resumen_semanal', 'notif.freq_weekly'],
    ].map(([val, key]) => {
      const sel = prefs.frecuencia === val;
      return `<button class="chip${sel ? ' on' : ''}" data-freq-chip="${esc(val)}" aria-pressed="${sel}">${esc(t(key))}</button>`;
    }).join('');
  }

  function buildChannelRowsHTML() {
    const channels = [
      ['app', 'notif.channel_app'],
      ['correo', 'notif.channel_email'],
      ['whatsapp', 'notif.channel_whatsapp'],
      ['webhook', 'notif.channel_webhook'],
    ];
    return channels.map(([key, labelKey]) => {
      const checked = prefs.canales[key];
      return `<div class="channel-row">
        <label class="channel-toggle">
          <input type="checkbox" class="ch-box" data-channel="${key}" ${checked ? 'checked' : ''}>
          ${esc(t(labelKey))}
        </label>
      </div>`;
    }).join('');
  }

  // Build main HTML
  container.innerHTML = `<div class="notif-view">

    <!-- Card 1: Qué quiero seguir -->
    <div class="card nv-card">
      <div class="card-h">
        <h3>${esc(t('notif.follow_title'))}</h3>
      </div>

      <div class="nv-section">
        <div class="nv-label">${esc(t('notif.cities_label'))}</div>
        <div class="chips" id="nvCityChips">${buildCityChipsHTML()}</div>
      </div>

      <div class="nv-section">
        <div class="nv-label">${esc(t('notif.zones_label'))}</div>
        <div class="zone-tags" id="nvZoneTags">${buildZoneTagsHTML()}</div>
        <div class="zone-search-wrap">
          <input type="text" class="ctrl-select" id="nvZoneInput" placeholder="${esc(t('notif.zones_placeholder'))}" autocomplete="off" style="width:100%">
          <div class="zone-results" id="nvZoneResults" hidden></div>
        </div>
      </div>

      <div class="nv-section">
        <div class="nv-label">${esc(t('notif.types_label'))}</div>
        <div class="type-tree" id="nvTypeTree">${buildTypeTreeHTML()}</div>
      </div>

      <div class="nv-section">
        <div class="nv-label">${esc(t('notif.priority_label'))}</div>
        <div class="chips" id="nvPrioChips">${buildPrioChipsHTML()}</div>
      </div>

      <div class="nv-section">
        <div class="nv-label">${esc(t('notif.keywords_label'))}</div>
        <div class="kw-tags" id="nvKwTags">${buildKwTagsHTML()}</div>
        <div style="display:flex;gap:8px;margin-top:4px">
          <input type="text" class="ctrl-select" id="nvKwInput" placeholder="${esc(t('notif.keywords_placeholder'))}" style="flex:1" autocomplete="off">
          <span style="font-size:11.5px;color:var(--text-dim);align-self:center;white-space:nowrap">${esc(t('notif.keywords_enter'))}</span>
        </div>
      </div>
    </div>

    <!-- Card 2: Cómo me llegan -->
    <div class="card nv-card">
      <div class="card-h">
        <h3>${esc(t('notif.channels_title'))}</h3>
      </div>
      <div class="nv-section">
        <div class="channel-list" id="nvChannelList">
          ${buildChannelRowsHTML()}
        </div>
      </div>
      <div class="nv-section" id="nvChannelPreviews">
        <div class="nv-label" style="margin-bottom:8px">${esc(t('notif.preview_label'))}</div>
        ${renderChannelPreviews()}
      </div>
    </div>

    <!-- Card 3: Cuándo -->
    <div class="card nv-card">
      <div class="card-h">
        <h3>${esc(t('notif.when_title'))}</h3>
      </div>
      <div class="nv-section">
        <div class="nv-label">${esc(t('notif.freq_realtime'))}</div>
        <div class="chips" id="nvFreqChips">${buildFreqChipsHTML()}</div>
      </div>
      <div class="nv-section" id="nvTimeSection" ${prefs.frecuencia === 'tiempo_real' ? 'hidden' : ''}>
        <div class="nv-label">${esc(t('notif.time_label'))}</div>
        <input type="time" id="nvHoraResumen" value="${esc(prefs.hora_resumen)}" style="height:36px;border-radius:9px;border:1px solid var(--border);background:var(--bg-2);padding:0 10px;color:var(--text);font-family:var(--mono);font-size:13px">
      </div>
      <div class="nv-section">
        <div class="silence-row">
          <div class="nv-label">${esc(t('notif.silence_label'))}</div>
          <div class="silence-inputs">
            <input type="time" id="nvSilDesde" value="${esc(prefs.silencio_desde)}">
            <span style="color:var(--text-dim)">—</span>
            <input type="time" id="nvSilHasta" value="${esc(prefs.silencio_hasta)}">
          </div>
          <div class="silence-note">${esc(t('notif.silence_note'))}</div>
        </div>
      </div>
    </div>

    <!-- Card 4: Contador en vivo -->
    <div class="card nv-card">
      <div class="card-h">
        <h3>${esc(t('notif.counter_title'))}</h3>
      </div>
      <div class="nv-section">
        <div class="nv-counter">
          <div class="nv-count-big" id="nvCountBig">0</div>
          <div class="nv-count-txt" id="nvCountTxt"></div>
          <div class="nv-spark" id="nvSpark"></div>
        </div>
      </div>
    </div>

    <!-- Acciones -->
    <div class="nv-actions">
      <button class="btn" id="nvTestBtn">${esc(t('notif.test_btn'))}</button>
      <button class="btn btn-primary" id="nvSaveBtn">${esc(t('notif.save_btn'))}</button>
      <span class="nv-saved-msg" id="nvSavedMsg" hidden>${esc(t('notif.saved_msg'))}</span>
    </div>

  </div>`;

  updateCounter();

  // ── Wire up events ──────────────────────────────────────────────────────────

  // City chips
  container.querySelector('#nvCityChips').addEventListener('click', e => {
    const btn = e.target.closest('[data-city-chip]');
    if (!btn) return;
    const id = btn.dataset.cityChip;
    const idx = prefs.ciudades.indexOf(id);
    if (idx >= 0) prefs.ciudades.splice(idx, 1);
    else prefs.ciudades.push(id);
    btn.setAttribute('aria-pressed', String(prefs.ciudades.includes(id)));
    btn.classList.toggle('on', prefs.ciudades.includes(id));
    updateCounter();
  });

  // Zone search
  const zoneInput = container.querySelector('#nvZoneInput');
  const zoneResults = container.querySelector('#nvZoneResults');
  zoneInput.addEventListener('input', () => {
    const q = zoneInput.value.trim().toLowerCase();
    if (!q) { zoneResults.hidden = true; return; }
    const matches = ALL_ZONES.filter(z => z.nombre.toLowerCase().includes(q)).slice(0, 6);
    if (!matches.length) { zoneResults.hidden = true; return; }
    zoneResults.innerHTML = matches.map(z => {
      const already = prefs.zonas.includes(z.nombre);
      return `<div class="zone-result-item${already ? ' selected' : ''}" data-zone="${esc(z.nombre)}" data-zone-city="${esc(z.city)}">
        ${esc(z.nombre)}<span class="zone-result-city">${esc(z.city)}</span>
      </div>`;
    }).join('');
    zoneResults.hidden = false;
  });

  zoneResults.addEventListener('click', e => {
    const item = e.target.closest('[data-zone]');
    if (!item || item.classList.contains('selected')) return;
    const nombre = item.dataset.zone;
    if (!prefs.zonas.includes(nombre)) {
      prefs.zonas.push(nombre);
      container.querySelector('#nvZoneTags').innerHTML = buildZoneTagsHTML();
      wireZoneTags();
    }
    zoneInput.value = '';
    zoneResults.hidden = true;
    updateCounter();
  });

  document.addEventListener('click', e => {
    if (!zoneResults.contains(e.target) && e.target !== zoneInput) {
      zoneResults.hidden = true;
    }
  });

  function wireZoneTags() {
    container.querySelector('#nvZoneTags').addEventListener('click', e => {
      const btn = e.target.closest('[data-remove-zone]');
      if (!btn) return;
      const z = btn.dataset.removeZone;
      prefs.zonas = prefs.zonas.filter(x => x !== z);
      container.querySelector('#nvZoneTags').innerHTML = buildZoneTagsHTML();
      wireZoneTags();
      updateCounter();
    });
  }
  wireZoneTags();

  // Type tree: familias
  container.querySelector('#nvTypeTree').addEventListener('change', e => {
    if (e.target.classList.contains('tt-fam')) {
      const famKey = e.target.dataset.fam;
      const checked = e.target.checked;
      if (checked) {
        if (!prefs.tipos.familias.includes(famKey)) prefs.tipos.familias.push(famKey);
      } else {
        prefs.tipos.familias = prefs.tipos.familias.filter(x => x !== famKey);
      }
      // Update clase checkboxes for this familia
      container.querySelectorAll(`.tt-cla[data-fam="${CSS.escape(famKey)}"]`).forEach(cb => {
        cb.disabled = checked;
        cb.checked = checked || prefs.tipos.clases.includes(cb.dataset.cla);
      });
      updateCounter();
    } else if (e.target.classList.contains('tt-cla')) {
      const claKey = e.target.dataset.cla;
      const checked = e.target.checked;
      if (checked) {
        if (!prefs.tipos.clases.includes(claKey)) prefs.tipos.clases.push(claKey);
      } else {
        prefs.tipos.clases = prefs.tipos.clases.filter(x => x !== claKey);
      }
      updateCounter();
    }
  });

  // Priority chips
  container.querySelector('#nvPrioChips').addEventListener('click', e => {
    const btn = e.target.closest('[data-prio-chip]');
    if (!btn) return;
    prefs.prioridad_minima = btn.dataset.prioChip;
    container.querySelectorAll('[data-prio-chip]').forEach(b => {
      const sel = b.dataset.prioChip === prefs.prioridad_minima;
      b.setAttribute('aria-pressed', String(sel));
      b.classList.toggle('on', sel);
    });
    updateCounter();
  });

  // Keywords
  const kwInput = container.querySelector('#nvKwInput');
  function addKeyword(kw) {
    const k = kw.trim();
    if (!k || prefs.palabras_clave.includes(k)) return;
    prefs.palabras_clave.push(k);
    container.querySelector('#nvKwTags').innerHTML = buildKwTagsHTML();
    wireKwTags();
    kwInput.value = '';
    updateCounter();
  }
  kwInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addKeyword(kwInput.value); }
  });

  function wireKwTags() {
    container.querySelector('#nvKwTags').addEventListener('click', e => {
      const btn = e.target.closest('[data-remove-kw]');
      if (!btn) return;
      const kw = btn.dataset.removeKw;
      prefs.palabras_clave = prefs.palabras_clave.filter(x => x !== kw);
      container.querySelector('#nvKwTags').innerHTML = buildKwTagsHTML();
      wireKwTags();
      updateCounter();
    });
  }
  wireKwTags();

  // Channels
  container.querySelector('#nvChannelList').addEventListener('change', e => {
    if (e.target.classList.contains('ch-box')) {
      const key = e.target.dataset.channel;
      prefs.canales[key] = e.target.checked;
      container.querySelector('#nvChannelPreviews').innerHTML = `<div class="nv-label" style="margin-bottom:8px">${esc(t('notif.preview_label'))}</div>${renderChannelPreviews()}`;
    }
  });

  // Frequency chips
  container.querySelector('#nvFreqChips').addEventListener('click', e => {
    const btn = e.target.closest('[data-freq-chip]');
    if (!btn) return;
    prefs.frecuencia = btn.dataset.freqChip;
    container.querySelectorAll('[data-freq-chip]').forEach(b => {
      const sel = b.dataset.freqChip === prefs.frecuencia;
      b.setAttribute('aria-pressed', String(sel));
      b.classList.toggle('on', sel);
    });
    const timeSection = container.querySelector('#nvTimeSection');
    if (timeSection) timeSection.hidden = prefs.frecuencia === 'tiempo_real';
  });

  // Time inputs
  const horaResumen = container.querySelector('#nvHoraResumen');
  if (horaResumen) horaResumen.addEventListener('change', () => { prefs.hora_resumen = horaResumen.value; });

  const silDesde = container.querySelector('#nvSilDesde');
  const silHasta = container.querySelector('#nvSilHasta');
  if (silDesde) silDesde.addEventListener('change', () => { prefs.silencio_desde = silDesde.value; });
  if (silHasta) silHasta.addEventListener('change', () => { prefs.silencio_hasta = silHasta.value; });

  // Test button
  container.querySelector('#nvTestBtn').addEventListener('click', () => {
    const a = getPreviewAlert();
    if (a && showToastAlert) showToastAlert(a, true);
  });

  // Save button: marca alertas actuales como leídas para que el badge empiece en 0
  container.querySelector('#nvSaveBtn').addEventListener('click', () => {
    const matches = getMatchingAlerts(alertas, prefs, REF, cityByAlert, 7);
    prefs.notif_leidas = [...new Set([...prefs.notif_leidas, ...matches.map(a => a.id)])];
    savePrefs(prefs);
    const msg = container.querySelector('#nvSavedMsg');
    if (msg) {
      msg.hidden = false;
      setTimeout(() => { msg.hidden = true; }, 2000);
    }
    if (onPrefsChange) onPrefsChange();
  });
}
