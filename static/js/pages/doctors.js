const fields = [
  {name: 'name', label: 'Full name', required: true, maxlength: 80, placeholder: 'Dr. First Last'},
  {name: 'department', label: 'Department', type: 'select', required: true, options: APP.departments},
  {name: 'specialization', label: 'Specialization', maxlength: 80},
  {name: 'fee', label: `Consultation fee (${APP.currency})`, type: 'number', min: 0, step: '0.01'},
  {name: 'phone', label: 'Phone', type: 'tel'}, {name: 'email', label: 'Email', type: 'email'},
  {name: 'availability', label: 'Working days', type: 'days', required: true, full: true},
  {name: 'shift_start', label: 'Shift starts', type: 'time', required: true}, {name: 'shift_end', label: 'Shift ends', type: 'time', required: true},
  {name: 'status', label: 'Status', type: 'select', options: ['Available', 'On Leave'], full: true}
];
const crud = Crud({
  module: 'doctors', endpoint: '/api/doctors', f1: 'department', emptyTitle: 'No doctors found',
  columns: [
    {label: 'Doctor', render: r => `<b>${esc(r.name)}</b><span class="sub">${esc(r.specialization || '')}</span>`},
    {label: 'Department', key: 'department'},
    {label: 'Availability', render: r => `${esc(r.availability.split(',').join(' · '))}<span class="sub">${r.shift_start}–${r.shift_end}</span>`},
    {label: 'Today', render: r => `${r.today_count} booked`},
    {label: 'Fee', render: r => money(r.fee)},
    {label: 'Status', render: r => badge(r.status)}],
  extra: r => can('appointments', 'w') && r.status === 'Available' ? `<a class="icon-btn" href="/appointments?new=1&doctor=${r.id}" title="Book appointment" aria-label="Book appointment">${ic('calendar')}</a>` : '',
  deleteMsg: r => `Remove ${r.name} from the directory?`,
  form: r => openForm({title: r ? 'Edit doctor profile' : 'Add doctor', fields, size: 'wide', submitLabel: r ? 'Save changes' : 'Add doctor',
    values: r || {status: 'Available', availability: 'Mon,Tue,Wed,Thu,Fri', shift_start: '09:00', shift_end: '17:00', fee: 0},
    onSubmit: async (d, f) => { await api(r ? '/api/doctors/' + r.id : '/api/doctors', {method: r ? 'PUT' : 'POST', body: d}); f.close(); toast(r ? 'Doctor updated.' : 'Doctor added.'); crud.load(); }})
});
