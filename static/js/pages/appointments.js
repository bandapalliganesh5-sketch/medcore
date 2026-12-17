let patients = [], doctors = [];
const params = new URLSearchParams(location.search);
const crud = Crud({
  module: 'appointments', endpoint: '/api/appointments', f1: 'status', f2: 'when', emptyTitle: 'No appointments match', emptyText: 'Change the filters or book a new appointment.',
  columns: [
    {label: 'When', render: r => `<b>${fmtDate(r.date)}</b><span class="sub">${fmtTime(r.time)}</span>`},
    {label: 'Patient', render: r => `${esc(r.patient_name)}<span class="sub">${esc(r.patient_code)}</span>`},
    {label: 'Doctor', render: r => `${esc(r.doctor_name)}<span class="sub">${esc(r.department)}</span>`},
    {label: 'Reason', render: r => esc(r.reason || '—')},
    {label: 'Status', render: r => badge(r.status)}],
  canEdit: r => r.status === 'Scheduled',
  extra: r => r.status === 'Scheduled' && can('appointments', 'w') ? `<button class="icon-btn" data-a="done" title="Mark completed" aria-label="Mark completed">${ic('shield')}</button><button class="icon-btn del" data-a="cancel" title="Cancel appointment" aria-label="Cancel appointment">${ic('x')}</button>` : '',
  onAction: async (a, r) => {
    if (a === 'cancel' && !(await confirmBox(`Cancel ${r.patient_name}'s appointment on ${fmtDate(r.date)} at ${fmtTime(r.time)}?`, 'Cancel appointment'))) return;
    try { await api('/api/appointments/' + r.id, {method: 'PUT', body: {status: a === 'done' ? 'Completed' : 'Cancelled'}}); toast(a === 'done' ? 'Marked as completed.' : 'Appointment cancelled.'); crud.load(); } catch (e) { toast(e.message, true); }
  },
  deleteMsg: r => `Permanently delete this appointment record for ${r.patient_name}?`,
  form: r => book(r)
});
async function book(r) {
  [patients, doctors] = await Promise.all([api('/api/patients'), api('/api/doctors')]);
  const avail = doctors.filter(d => d.status === 'Available' || (r && d.id === r.doctor_id));
  const today = new Date().toISOString().slice(0, 10);
  const f = openForm({
    title: r ? 'Update appointment' : 'Book appointment', submitLabel: r ? 'Save changes' : 'Book appointment', size: 'wide',
    fields: [
      {name: 'patient_id', label: 'Patient', type: 'select', required: true, full: true, options: [['', 'Choose a patient'], ...patients.map(p => [p.id, `${p.name} (${p.code})`])]},
      {name: 'doctor_id', label: 'Doctor', type: 'select', required: true, options: [['', 'Choose a doctor'], ...avail.map(d => [d.id, `${d.name} · ${d.department}`])]},
      {name: 'date', label: 'Date', type: 'date', required: true, min: today},
      {name: 'time', label: 'Time slot', type: 'select', required: true, options: [['', 'Pick doctor and date first']]},
      {name: 'reason', label: 'Reason for visit', maxlength: 200}],
    values: r ? {...r} : {patient_id: params.get('patient') || '', doctor_id: params.get('doctor') || '', date: today},
    onChange: async (name, _v, form) => {
      if (!['__init', 'doctor_id', 'date'].includes(name)) return;
      const d = form.get('doctor_id'), dt = form.get('date'); if (!d || !dt) return;
      try {
        const a = await api(`/api/doctors/${d}/availability?date=${dt}` + (r ? '&exclude=' + r.id : ''));
        let free = a.free.slice(); if (r && r.doctor_id == d && r.date === dt && !free.includes(r.time)) free.push(r.time), free.sort();
        const cur = form.get('time') || (r && r.time) || '';
        form.setOptions('time', free.length ? [['', 'Choose a time'], ...free.map(t => [t, fmtTime(t)])] : [['', a.working ? 'Fully booked' : `Not working (${a.weekday}${a.status !== 'Available' ? ', on leave' : ''})`]], cur);
      } catch (e) { toast(e.message, true); }
    },
    onSubmit: async (d, form) => { await api(r ? '/api/appointments/' + r.id : '/api/appointments', {method: r ? 'PUT' : 'POST', body: d}); form.close(); toast(r ? 'Appointment updated.' : 'Appointment booked.'); crud.load(); }
  });
}
if (params.get('new') && can('appointments', 'w')) setTimeout(() => $('#addBtn').click(), 200);
