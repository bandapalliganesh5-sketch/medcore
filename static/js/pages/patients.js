const fields = [
  {name: 'name', label: 'Full name', required: true, maxlength: 80, autocomplete: 'off'},
  {name: 'age', label: 'Age', type: 'number', required: true, min: 0, max: 120},
  {name: 'gender', label: 'Gender', type: 'select', required: true, options: ['Male', 'Female', 'Other']},
  {name: 'phone', label: 'Phone', type: 'tel', required: true, placeholder: '+91 98765 43210'},
  {name: 'email', label: 'Email', type: 'email'},
  {name: 'blood_group', label: 'Blood group', type: 'select', options: [['', 'Unknown'], ...APP.blood]},
  {name: 'status', label: 'Status', type: 'select', options: ['Outpatient', 'Admitted', 'Discharged']},
  {name: 'department', label: 'Department', type: 'select', options: [['', 'Not assigned'], ...APP.departments]},
  {name: 'address', label: 'Address', full: true, maxlength: 200},
  {name: 'notes', label: 'Administrative notes', type: 'textarea', full: true}
];
const crud = Crud({
  module: 'patients', endpoint: '/api/patients', emptyTitle: 'No patients found', emptyText: 'Add a patient or adjust your search.',
  columns: [
    {label: 'Patient', render: r => `<b>${esc(r.name)}</b><span class="sub">${esc(r.code)} · ${r.age} yrs · ${esc(r.gender)}</span>`},
    {label: 'Contact', render: r => `${esc(r.phone)}<span class="sub">${esc(r.email)}</span>`},
    {label: 'Blood', render: r => esc(r.blood_group || '—')},
    {label: 'Department', render: r => esc(r.department || '—')},
    {label: 'Status', render: r => badge(r.status)},
    {label: 'Registered', render: r => fmtDate(r.created_at)}],
  deleteMsg: r => `Delete ${r.name} (${r.code}) and all their appointments and bills? This can't be undone.`,
  view: async r => {
    const p = await api('/api/patients/' + r.id);
    modal(`${modalHead(p.name)}<div class="detail"><div><small>Patient ID</small>${esc(p.code)}</div><div><small>Status</small>${badge(p.status)}</div>
      <div><small>Age / gender</small>${p.age} · ${esc(p.gender)}</div><div><small>Blood group</small>${esc(p.blood_group || '—')}</div>
      <div><small>Phone</small>${esc(p.phone)}</div><div><small>Email</small>${esc(p.email || '—')}</div>
      <div><small>Department</small>${esc(p.department || '—')}</div><div><small>Registered</small>${fmtDate(p.created_at)}</div>
      <div class="full"><small>Address</small>${esc(p.address || '—')}</div><div class="full"><small>Administrative notes</small>${esc(p.notes || '—')}</div></div>
      <div class="sect">Appointment history (${p.appointments.length})</div>${p.appointments.length ? `<table><tbody>${p.appointments.slice(0, 8).map(a => `<tr><td>${fmtDate(a.date)} ${fmtTime(a.time)}</td><td>${esc(a.doctor_name)}<span class="sub">${esc(a.department)}</span></td><td>${badge(a.status)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No appointments yet.</p>'}
      ${p.bills ? `<div class="sect">Bills (${p.bills.length})</div>${p.bills.length ? `<table><tbody>${p.bills.slice(0, 6).map(b => `<tr><td>${esc(b.invoice_no)}</td><td>${money(b.total)}</td><td>${badge(b.status)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No bills yet.</p>'}` : ''}`, {size: 'wide'});
  },
  form: r => openForm({title: r ? 'Edit patient' : 'Add patient', fields, values: r || {status: 'Outpatient', gender: 'Male'}, submitLabel: r ? 'Save changes' : 'Add patient',
    onSubmit: async (d, f) => { await api(r ? '/api/patients/' + r.id : '/api/patients', {method: r ? 'PUT' : 'POST', body: d}); f.close(); toast(r ? 'Patient updated.' : 'Patient added.'); crud.load(); }, size: 'wide'})
});
if (new URLSearchParams(location.search).get('new') && can('patients', 'w')) crud_open();
function crud_open() { setTimeout(() => $('#addBtn').click(), 200); }
