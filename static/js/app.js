/* MedCore shared helpers */
const APP = window.APP || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => (APP.currency || '') + Number(n || 0).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
const ic = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const can = (mod, p) => ((APP.can || {})[mod] || '').includes(p);
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const fmtDate = d => d ? new Date(d.replace(' ', 'T')).toLocaleDateString(undefined, {day: '2-digit', month: 'short', year: 'numeric'}) : '';
const fmtTime = t => { const [h, m] = t.split(':'); const d = new Date(); d.setHours(h, m); return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}); };
const ago = s => { const m = Math.round((Date.now() - new Date(s.replace(' ', 'T'))) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : fmtDate(s); };

async function api(url, {method = 'GET', body} = {}) {
  const res = await fetch(url, {method, credentials: 'same-origin',
    headers: {'Content-Type': 'application/json', 'X-CSRF-Token': APP.csrf || ''}, body: body ? JSON.stringify(body) : undefined});
  let data = null; try { data = await res.json(); } catch (e) {}
  if (res.status === 401 && !url.includes('/login')) { location.href = '/login'; throw new Error('Signed out'); }
  if (!res.ok) { const e = new Error((data && data.error) || 'Something went wrong.'); e.fields = data && data.fields; e.status = res.status; throw e; }
  return data;
}

function toast(msg, err = false) {
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3800);
}

const BADGE = {Scheduled: 'info', Completed: 'ok', Cancelled: 'bad', Available: 'ok', 'On Leave': 'warn', Admitted: 'warn', Outpatient: 'info',
  Discharged: 'mute', Paid: 'ok', Partial: 'warn', Unpaid: 'bad'};
const badge = s => `<span class="badge ${BADGE[s] || 'mute'}">${esc(s)}</span>`;

function modal(html, {size = '', onClose} = {}) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { bg.remove(); document.body.classList.remove('print-modal'); onClose && onClose(); document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  document.addEventListener('keydown', esc_);
  document.body.appendChild(bg);
  $$('[data-close]', bg).forEach(b => b.addEventListener('click', close));
  return {el: bg.firstElementChild, close};
}
const modalHead = t => `<div class="modal-h"><h3>${esc(t)}</h3><button class="icon-btn" data-close aria-label="Close">${ic('x')}</button></div>`;

function confirmBox(msg, label = 'Delete') {
  return new Promise(res => {
    const m = modal(`${modalHead('Please confirm')}<p>${esc(msg)}</p><div class="form-foot" style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px"><button class="btn ghost" data-close>Keep it</button><button class="btn danger" id="yes">${esc(label)}</button></div>`,
      {size: 'sm', onClose: () => res(false)});
    $('#yes', m.el).onclick = () => { res(true); m.close(); };
  });
}

/* Generic validated form in a modal. fields: {name,label,type,required,options,full,min,max,step,placeholder,maxlength} */
function openForm({title, fields, values = {}, submitLabel = 'Save', onSubmit, onChange, size = ''}) {
  const f = x => {
    const v = values[x.name] ?? x.default ?? '';
    let c = '';
    if (x.type === 'select') c = `<select name="${x.name}">${x.options.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
    else if (x.type === 'textarea') c = `<textarea name="${x.name}" rows="2" maxlength="${x.maxlength || 300}">${esc(v)}</textarea>`;
    else if (x.type === 'days') { const sel = String(v).split(','); c = `<div class="checks">${APP.days.map(d => `<label><input type="checkbox" name="${x.name}" value="${d}" ${sel.includes(d) ? 'checked' : ''}>${d}</label>`).join('')}</div>`; }
    else c = `<input name="${x.name}" type="${x.type || 'text'}" value="${esc(v)}" ${x.min != null ? `min="${x.min}"` : ''} ${x.max != null ? `max="${x.max}"` : ''} ${x.step ? `step="${x.step}"` : ''} ${x.maxlength ? `maxlength="${x.maxlength}"` : ''} placeholder="${esc(x.placeholder || '')}" ${x.autocomplete ? `autocomplete="${x.autocomplete}"` : ''}>`;
    return `<div class="field ${x.full ? 'full' : ''}" data-f="${x.name}"><label>${esc(x.label)}${x.required ? ' <i>*</i>' : ''}</label>${c}<div class="e"></div></div>`;
  };
  const m = modal(`${modalHead(title)}<form class="form" novalidate>${fields.map(f).join('')}<div class="form-err"></div><div class="form-foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" type="submit">${esc(submitLabel)}</button></div></form>`, {size});
  const form = $('form', m.el);
  const api_ = {
    el: form, close: m.close,
    get: n => { const e = form.elements[n]; return e ? e.value : ''; },
    set: (n, v) => { form.elements[n].value = v; },
    setOptions(n, opts, keep) {
      const s = form.elements[n]; const cur = keep ?? s.value;
      s.innerHTML = opts.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(ov) === String(cur) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('');
    },
    errors(map) { $$('.field', form).forEach(el => { const m_ = map[el.dataset.f]; el.classList.toggle('bad', !!m_); $('.e', el).textContent = m_ || ''; }); }
  };
  const collect = () => { const o = {}; fields.forEach(x => { if (x.type === 'days') o[x.name] = $$(`[name=${x.name}]:checked`, form).map(i => i.value); else o[x.name] = form.elements[x.name].value.trim(); }); return o; };
  const quick = d => { const e = {}; fields.forEach(x => { if (x.required && (!d[x.name] || !d[x.name].length)) e[x.name] = 'This field is required.'; }); return e; };
  form.addEventListener('change', ev => onChange && onChange(ev.target.name, ev.target.value, api_));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = collect(), q = quick(d); api_.errors(q); $('.form-err', form).textContent = '';
    if (Object.keys(q).length) { $('.field.bad input,.field.bad select', form)?.focus(); return; }
    const btn = $('[type=submit]', form); btn.disabled = true;
    try { await onSubmit(d, api_); }
    catch (e) { if (e.fields) api_.errors(e.fields); $('.form-err', form).textContent = e.message; }
    finally { btn.disabled = false; }
  });
  setTimeout(() => $('input,select,textarea', form)?.focus(), 30);
  if (onChange) onChange('__init', '', api_);
  return api_;
}

/* UI niceties */
function tilt(root = document) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches || matchMedia('(hover:none)').matches) return;
  $$('.tilt', root).forEach(el => {
    if (el._t) return; el._t = 1;
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      el.style.transform = `perspective(900px) rotateY(${x * 9}deg) rotateX(${-y * 9}deg) translateZ(8px)`; });
    el.addEventListener('pointerleave', () => el.style.transform = '');
  });
}
function countUp(el, to, isMoney) {
  const dur = 900, t0 = performance.now(), from = 0;
  const fmt = v => isMoney ? money(v) : Math.round(v).toLocaleString();
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) { el.textContent = fmt(to); return; }
  const step = t => { const k = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

document.addEventListener('DOMContentLoaded', () => {
  const side = $('#side'), scrim = $('#scrim');
  const tog = o => { side.classList.toggle('open', o); scrim.classList.toggle('show', o); };
  $('#menuBtn')?.addEventListener('click', () => tog(!side.classList.contains('open')));
  scrim?.addEventListener('click', () => tog(false));
  $('#logout')?.addEventListener('click', async () => { await api('/api/logout', {method: 'POST'}).catch(() => {}); location.href = '/login'; });
  $('#gsearch')?.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.value.trim()) location.href = '/patients?q=' + encodeURIComponent(e.target.value.trim()); });
  tilt();
});
