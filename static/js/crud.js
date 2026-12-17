/* Generic searchable table with view / edit / delete. */
function Crud(cfg) {
  const mount = $('#mount'), q = $('#q'), f1 = $('#f1'), f2 = $('#f2'), add = $('#addBtn');
  const canW = can(cfg.module, 'w'), canD = can(cfg.module, 'd');
  let data = [];
  const filters = () => { const p = new URLSearchParams(); if (q && q.value.trim()) p.set('q', q.value.trim()); if (f1 && f1.value) p.set(cfg.f1 || 'status', f1.value); if (f2 && f2.value) p.set(cfg.f2 || 'when', f2.value); return p.toString(); };
  async function load() {
    try { data = await api(cfg.endpoint + '?' + filters()); render(); }
    catch (e) { mount.innerHTML = `<div class="empty"><b>Couldn't load data</b>${esc(e.message)}</div>`; }
  }
  function render() {
    if (!data.length) { mount.innerHTML = `<div class="empty"><b>${esc(cfg.emptyTitle || 'Nothing here yet')}</b>${esc(cfg.emptyText || 'Try a different search or add a new record.')}</div>`; return; }
    const head = cfg.columns.map(c => `<th>${esc(c.label)}</th>`).join('') + '<th></th>';
    const body = data.map(r => `<tr data-id="${r.id}">${cfg.columns.map(c => `<td>${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}<td><div class="acts">
      ${(cfg.extra ? cfg.extra(r) : '')}
      ${cfg.view ? `<button class="icon-btn" data-a="view" title="View" aria-label="View">${ic('eye')}</button>` : ''}
      ${canW && (!cfg.canEdit || cfg.canEdit(r)) ? `<button class="icon-btn" data-a="edit" title="Edit" aria-label="Edit">${ic('edit')}</button>` : ''}
      ${canD ? `<button class="icon-btn del" data-a="del" title="Delete" aria-label="Delete">${ic('trash')}</button>` : ''}</div></td></tr>`).join('');
    mount.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }
  mount.addEventListener('click', async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const r = data.find(x => x.id == b.closest('tr').dataset.id); const a = b.dataset.a;
    if (a === 'view') cfg.view(r);
    else if (a === 'edit') cfg.form(r);
    else if (a === 'del') { if (await confirmBox(cfg.deleteMsg(r))) { try { await api(`${cfg.endpoint}/${r.id}`, {method: 'DELETE'}); toast('Deleted.'); load(); } catch (er) { toast(er.message, true); } } }
    else if (cfg.onAction) { await cfg.onAction(a, r); }
  });
  [q, f1, f2].forEach(el => el && el.addEventListener(el === q ? 'input' : 'change', el === q ? debounce(load) : load));
  if (add) { add.hidden = !canW; add.onclick = () => cfg.form(null); }
  const init = new URLSearchParams(location.search).get('q'); if (init && q) q.value = init;
  load();
  return {load, rows: () => data};
}
