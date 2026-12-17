const isAdmin = APP.role === 'admin';
$('#pwForm').innerHTML = '';
function pwForm() {
  const f = $('#pwForm'); f.innerHTML = `<div class="field full" data-f="current"><label>Current password</label><input type="password" name="current" autocomplete="current-password"><div class="e"></div></div>
    <div class="field full" data-f="new"><label>New password</label><input type="password" name="new" autocomplete="new-password"><div class="e"></div></div><div class="form-err"></div><div class="form-foot"><button class="btn">Change password</button></div>`;
  f.onsubmit = async e => { e.preventDefault(); $$('.field', f).forEach(x => { x.classList.remove('bad'); $('.e', x).textContent = ''; }); $('.form-err', f).textContent = '';
    try { await api('/api/password', {method: 'POST', body: {current: f.current.value, new: f.new.value}}); f.reset(); toast('Password changed.'); }
    catch (er) { if (er.fields) Object.entries(er.fields).forEach(([k, v]) => { const x = $(`[data-f=${k}]`, f); x.classList.add('bad'); $('.e', x).textContent = v; }); $('.form-err', f).textContent = er.message; } };
}
pwForm();
if (isAdmin) {
  $$('.admin-only').forEach(x => x.hidden = false);
  api('/api/settings').then(s => {
    const f = $('#hospForm'); f.innerHTML = `<div class="field full" data-f="hospital_name"><label>Hospital name</label><input name="hospital_name" value="${esc(s.hospital_name)}" maxlength="80"><div class="e"></div></div>
      <div class="field" data-f="total_beds"><label>Total beds</label><input name="total_beds" type="number" min="1" value="${s.total_beds}"><div class="e"></div></div>
      <div class="field" data-f="currency"><label>Currency symbol</label><input name="currency" value="${esc(s.currency)}" maxlength="3"><div class="e"></div></div>
      <div class="field" data-f="tax_default"><label>Default tax (%)</label><input name="tax_default" type="number" min="0" max="40" step="0.1" value="${s.tax_default}"><div class="e"></div></div><div class="form-err"></div><div class="form-foot"><button class="btn">Save settings</button></div>`;
    f.onsubmit = async e => { e.preventDefault(); $$('.field', f).forEach(x => { x.classList.remove('bad'); $('.e', x).textContent = ''; });
      try { await api('/api/settings', {method: 'PUT', body: Object.fromEntries(new FormData(f))}); toast('Settings saved. Reloading…'); setTimeout(() => location.reload(), 700); }
      catch (er) { if (er.fields) Object.entries(er.fields).forEach(([k, v]) => { const x = $(`[data-f=${k}]`, f); x.classList.add('bad'); $('.e', x).textContent = v; }); $('.form-err', f).textContent = er.message; } };
  });
  const loadUsers = async () => {
    const us = await api('/api/users');
    $('#users').innerHTML = `<table><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${us.map(u => `<tr data-id="${u.id}"><td><b>${esc(u.full_name)}</b></td><td>${esc(u.username)}</td><td>${esc(u.role)}</td><td>${badge(u.active ? 'Available' : 'On Leave').replace('Available', 'Active').replace('On Leave', 'Disabled')}</td>
      <td><div class="acts">${u.username === 'admin' ? '' : `<button class="btn ghost sm" data-a="toggle">${u.active ? 'Disable' : 'Enable'}</button>`}</div></td></tr>`).join('')}</tbody></table>`;
    $$('#users [data-a=toggle]').forEach(b => b.onclick = async () => { const u = us.find(x => x.id == b.closest('tr').dataset.id); try { await api('/api/users/' + u.id, {method: 'PUT', body: {active: !u.active}}); toast(u.active ? 'User disabled.' : 'User enabled.'); loadUsers(); } catch (e) { toast(e.message, true); } });
  };
  const loadAudit = async () => { const a = await api('/api/audit'); $('#audit').innerHTML = `<table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Detail</th></tr></thead><tbody>${a.map(x => `<tr><td>${esc(x.at)}</td><td>${esc(x.user_name)}</td><td>${esc(x.action)}</td><td>${esc(x.detail)}</td></tr>`).join('')}</tbody></table>`; };
  $('#addUser').onclick = () => openForm({title: 'Add staff account', submitLabel: 'Create account', values: {role: 'staff'}, fields: [
    {name: 'full_name', label: 'Full name', required: true, full: true}, {name: 'username', label: 'Username', required: true, autocomplete: 'off'}, {name: 'role', label: 'Role', type: 'select', options: ['admin', 'staff', 'doctor']},
    {name: 'password', label: 'Temporary password (8+ chars, letters and numbers)', type: 'password', required: true, full: true, autocomplete: 'new-password'}],
    onSubmit: async (d, f) => { await api('/api/users', {method: 'POST', body: d}); f.close(); toast('Account created.'); loadUsers(); loadAudit(); }});
  loadUsers(); loadAudit();
}
