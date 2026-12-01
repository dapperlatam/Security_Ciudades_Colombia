// js/views/chat.js — Panel de chat con el asistente Dapper Security

import { t, getLang } from '../core/i18n.js';

const CHAT_ENDPOINT = '/api/chat';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

// Markdown básico: headings ###, **negrita**, *cursiva*, - lista, párrafos
function renderMarkdown(text) {
  return text
    .replace(/^#{1,3} (.+)$/gm, '<strong>$1</strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>')
    .replace(/<p><\/p>/g, '');
}

// Reemplaza [alerta:ID] por un chip clicable; elimina los IDs que no existen
function linkAlerts(html, alertas, openSheet) {
  return html.replace(/\[alerta:([a-f0-9]{6,16})\]/gi, (match, id) => {
    const a = alertas.find(x => x.id === id);
    if (!a) return '';
    return `<button class="chat-alert-chip" data-open="${esc(id)}"
      title="${esc(t('chat.alert_ref_label'))}: ${esc(a.ciudad)} · ${esc(a.familia)}">${esc(a.id.slice(0, 8))}</button>`;
  });
}

let _panel = null;
let _history = [];   // [{role, content}]
let _deps = null;

function getPanel() { return _panel || document.getElementById('chatPanel'); }

export function initChat(deps) {
  _deps = deps;
  const { t: _t, alertas, openSheet, getContext } = deps;

  // Crear panel si no existe
  if (!document.getElementById('chatPanel')) {
    const scrim = document.createElement('div');
    scrim.id = 'chatScrim';
    scrim.className = 'scrim';
    document.body.appendChild(scrim);

    const panel = document.createElement('aside');
    panel.id = 'chatPanel';
    panel.className = 'chat-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('aria-label', t('chat.panel_title'));
    panel.innerHTML = `
      <div class="chat-h">
        <div>
          <div class="eyebrow">Dapper Security</div>
          <span class="chat-title">${esc(t('chat.panel_title'))}</span>
        </div>
        <div style="display:flex;gap:4px;align-items:center">
          <button class="icon-btn" id="chatNew" aria-label="${esc(t('chat.new_chat_aria'))}" hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z"/></svg>
          </button>
          <button class="icon-btn" id="chatClose" aria-label="${esc(t('chat.close_aria'))}">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </div>
      <div class="chat-body" id="chatBody"></div>
      <div class="chat-status" id="chatStatus" hidden></div>
      <form class="chat-f" id="chatForm" autocomplete="off">
        <input type="text" id="chatInput" class="chat-input"
          placeholder="${esc(t('chat.input_placeholder'))}"
          maxlength="1000" autocomplete="off">
        <button type="submit" class="chat-send" aria-label="${esc(t('chat.send_aria'))}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2L15 22l-4-9-9-4 20-7z"/></svg>
        </button>
      </form>`;
    document.body.appendChild(panel);
    _panel = panel;

    scrim.addEventListener('click', closeChat);
    panel.querySelector('#chatClose').addEventListener('click', closeChat);
    panel.querySelector('#chatNew').addEventListener('click', clearChat);
    panel.querySelector('#chatForm').addEventListener('submit', onSubmit);
    panel.querySelector('#chatBody').addEventListener('click', e => {
      const chip = e.target.closest('[data-open]');
      if (chip) { closeChat(); openSheet(chip.dataset.open, chip); }
    });
  }

  renderSuggestions();
}

function renderSuggestions() {
  const body = document.getElementById('chatBody');
  if (!body) return;
  if (_history.length > 0) return; // ya tiene mensajes

  const ctx = _deps?.getContext?.() || {};
  const lang = getLang();

  const sugs = [
    t('chat.sug_1'), t('chat.sug_2'), t('chat.sug_3'),
    t('chat.sug_4'), t('chat.sug_5'),
  ];

  // Personalizar la primera sugerencia si hay contexto de ciudad
  const ctxSugs = [];
  if (ctx.ciudad) {
    ctxSugs.push(t('chat.btn_monitor', { ciudad: ctx.ciudad }));
  }
  const allSugs = [...ctxSugs, ...sugs].slice(0, 5);

  body.innerHTML = `
    <div class="chat-welcome">
      <div class="chat-welcome-icon" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 3.5V6M12 18v2.5M3.5 12H6M18 12h2.5"/></svg>
      </div>
      <p class="chat-welcome-txt">${esc(t('chat.panel_title'))}</p>
    </div>
    <div class="chat-sugs">
      <div class="eyebrow">${esc(t('chat.suggestions_label'))}</div>
      <div class="chat-sug-list">
        ${allSugs.map(s => `<button class="chat-sug" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}
      </div>
    </div>`;

  body.querySelectorAll('.chat-sug').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('chatInput');
      if (input) { input.value = btn.dataset.sug; input.focus(); }
      sendMessage(btn.dataset.sug);
    });
  });
}

export function openChat(ctx) {
  if (_deps && ctx) _deps._ctx = ctx;
  const panel = getPanel();
  const scrim = document.getElementById('chatScrim');
  if (!panel) return;

  panel.classList.add('on');
  panel.setAttribute('aria-hidden', 'false');
  scrim?.classList.add('on');

  if (_history.length === 0) renderSuggestions();

  setTimeout(() => document.getElementById('chatInput')?.focus(), 80);
}

export function closeChat() {
  const panel = getPanel();
  const scrim = document.getElementById('chatScrim');
  panel?.classList.remove('on');
  panel?.setAttribute('aria-hidden', 'true');
  scrim?.classList.remove('on');
}

function clearChat() {
  _history = [];
  const body = document.getElementById('chatBody');
  if (body) body.innerHTML = '';
  document.getElementById('chatNew')?.toggleAttribute('hidden', true);
  renderSuggestions();
  setTimeout(() => document.getElementById('chatInput')?.focus(), 80);
}

export function isChatOpen() {
  return getPanel()?.classList.contains('on') ?? false;
}

// Refresca textos de i18n en el panel
export function refreshChatI18n() {
  const panel = getPanel();
  if (!panel) return;
  panel.querySelector('.chat-title')?.textContent && (panel.querySelector('.chat-title').textContent = t('chat.panel_title'));
  panel.setAttribute('aria-label', t('chat.panel_title'));
  panel.querySelector('#chatInput')?.setAttribute('placeholder', t('chat.input_placeholder'));
  panel.querySelector('#chatClose')?.setAttribute('aria-label', t('chat.close_aria'));
  panel.querySelector('#chatNew')?.setAttribute('aria-label', t('chat.new_chat_aria'));
  panel.querySelector('.chat-send')?.setAttribute('aria-label', t('chat.send_aria'));
  if (_history.length === 0) renderSuggestions();
}

function onSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('chatInput');
  const text = (input?.value || '').trim();
  if (!text) return;
  input.value = '';
  sendMessage(text);
}

function appendBubble(role, html, id) {
  const body = document.getElementById('chatBody');
  if (!body) return;
  const div = document.createElement('div');
  div.className = `chat-bubble chat-${role}`;
  if (id) div.id = id;
  div.innerHTML = html;
  body.appendChild(div);
  body.scrollTop = body.scrollHeight;
  return div;
}

function setStatus(text) {
  const el = document.getElementById('chatStatus');
  if (!el) return;
  if (!text) { el.hidden = true; el.textContent = ''; return; }
  el.textContent = text;
  el.hidden = false;
}

async function sendMessage(text) {
  const { alertas, getContext } = _deps || {};
  if (!text.trim()) return;
  const inputEl = document.getElementById('chatInput');
  if (inputEl) inputEl.value = '';

  // Limpiar welcome si es el primer mensaje y mostrar botón de nueva conversación
  if (_history.length === 0) {
    const body = document.getElementById('chatBody');
    if (body) body.innerHTML = '';
    document.getElementById('chatNew')?.removeAttribute('hidden');
  }

  _history.push({ role: 'user', content: text });
  appendBubble('user', esc(text));

  // Deshabilitar formulario durante la petición
  const form = document.getElementById('chatForm');
  const input = document.getElementById('chatInput');
  if (form) form.classList.add('is-loading');
  if (input) input.disabled = true;

  setStatus(t('chat.analyzing'));

  const ctx = getContext?.() || {};
  const lang = getLang();

  let data;
  try {
    const res = await fetch(CHAT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: _history.slice(-10).map(m => ({ role: m.role, content: m.content })),
        lang,
        contexto: ctx,
      }),
    });

    if (!res.ok) {
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      const err = isJson ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || (res.status === 404 ? t('chat.unavailable') : t('chat.error_generic')));
    }
    data = await res.json();
  } catch (e) {
    setStatus('');
    if (form) form.classList.remove('is-loading');
    if (input) { input.disabled = false; input.focus(); }

    const msg = e.message.includes('fetch') || e.message.includes('network')
      ? t('chat.unavailable')
      : (e.message || t('chat.error_generic'));
    appendBubble('assistant', `<span class="chat-error">${esc(msg)}</span>`);
    return;
  }

  setStatus('');
  if (form) form.classList.remove('is-loading');
  if (input) { input.disabled = false; input.focus(); }

  const { respuesta, alertas_citadas = [], pasos = [] } = data;
  _history.push({ role: 'assistant', content: respuesta });

  // Renderizar respuesta con markdown y chips de alertas
  let html = renderMarkdown(esc(respuesta));
  if (alertas) {
    html = linkAlerts(html, alertas, _deps.openSheet);
  }

  // Mostrar pasos si hay más de uno
  let stepsHtml = '';
  if (pasos.length > 1) {
    stepsHtml = `<div class="chat-steps">${pasos.map(p => `<span>${esc(p.label)}</span>`).join('')}</div>`;
  }

  appendBubble('assistant', stepsHtml + html);
}
