Chart.defaults.font.family = "'Plus Jakarta Sans',sans-serif"; Chart.defaults.color = '#66868e';
const T = '#17828a', S = '#2aa5a0', D = '#0e5560', A = '#e9a23b', R = '#cf4c4c';
const opt = (extra = {}) => Object.assign({responsive: true, maintainAspectRatio: false, plugins: {legend: {display: false}}, scales: {x: {grid: {display: false}}, y: {beginAtZero: true, grid: {color: 'rgba(14,85,96,.08)'}, ticks: {precision: 0}}}}, extra);
const hint = $('#pickHint'), names = {patients: 'Patients', billing: 'Billing', reports: 'Reports', appointments: 'Appointments', assistant: 'AI Assistant'};
const scene = Scenes.hospital($('#scene'), {
  onHover: n => { hint.textContent = n ? 'Open ' + names[n] : 'Hover the floating icons · click to open'; },
  onPick: (n, url) => { if (can(n, 'r')) location.href = url; else toast('Your role can\'t open ' + names[n] + '.', true); }
});
$$('#camChips .chip').forEach(b => b.onclick = () => { $$('#camChips .chip').forEach(x => x.classList.toggle('on', x === b)); scene.setView && scene.setView(b.dataset.v); });

const quick = [['patients', 'users', 'Add patient', '/patients?new=1'], ['appointments', 'calendar', 'Book visit', '/appointments?new=1'], ['billing', 'file', 'New bill', '/billing?new=1'], ['reports', 'chart', 'Reports', '/reports']].filter(q => can(q[0], 'r'));
$('#quick').innerHTML = quick.map(q => `<a href="${q[3]}">${ic(q[1])}<span>${q[2]}</span></a>`).join('');

let charts = [];
async function load() {
  const s = await api('/api/stats');
  $$('[data-k]').forEach(el => countUp(el, s[el.dataset.k], !!el.dataset.money));
  $('#docSub').textContent = `Total doctors · ${s.doctors_available} available`;
  $('#apSub').textContent = `Today's appointments · ${s.appts_done} done`;
  $('#bedSub').textContent = `Available beds · ${s.beds_occupied}/${s.beds_total} in use`;
  $('#revSub').textContent = `Revenue · ${money(s.outstanding)} outstanding`;
  $('#heroLine').textContent = `${s.appts_today} appointments today, ${s.beds_available} beds free, ${s.doctors_available} doctors on the roster.`;
  const n = s.next_appointments;
  $('#nextBox').innerHTML = n.length ? `<div class="big">${fmtDate(n[0].date)} · ${fmtTime(n[0].time)}</div><div class="sub">${esc(n[0].patient_name)} with ${esc(n[0].doctor_name)}<br>${esc(n[0].department)}</div>
    ${n.length > 1 ? '<ul>' + n.slice(1).map(a => `<li><span>${esc(a.patient_name)}</span><span>${fmtTime(a.time)}</span></li>`).join('') + '</ul>' : ''}` : '<div class="sub">No upcoming appointments.</div>';
  $('#feed').innerHTML = s.activities.map(a => `<li><span class="dot"></span><div><b>${esc(a.action)}</b> ${esc(a.detail)}<small>${esc(a.user_name)} · ${ago(a.at)}</small></div></li>`).join('') || '<li class="muted">No activity yet.</li>';
  $('#insights').innerHTML = s.insights.map(i => `<div class="ins ${i.tone}"><b>${esc(i.title)}</b><p>${esc(i.text)}</p></div>`).join('');
  charts.forEach(c => c.destroy()); charts = [];
  const short = l => l.slice(5);
  charts.push(new Chart($('#cPatients'), {type: 'bar', data: {labels: s.patients_monthly.labels, datasets: [{data: s.patients_monthly.values, backgroundColor: S, borderRadius: 10}]}, options: opt()}));
  charts.push(new Chart($('#cAppts'), {type: 'bar', data: {labels: s.appts_series.labels.map(short), datasets: [{label: 'Completed', data: s.appts_series.completed, backgroundColor: T}, {label: 'Scheduled', data: s.appts_series.scheduled, backgroundColor: A}, {label: 'Cancelled', data: s.appts_series.cancelled, backgroundColor: R}]},
    options: opt({plugins: {legend: {display: true, position: 'bottom', labels: {boxWidth: 10, usePointStyle: true}}}, scales: {x: {stacked: true, grid: {display: false}}, y: {stacked: true, beginAtZero: true, ticks: {precision: 0}, grid: {color: 'rgba(14,85,96,.08)'}}}})}));
  const st = s.patients_status;
  charts.push(new Chart($('#cStatus'), {type: 'doughnut', data: {labels: Object.keys(st), datasets: [{data: Object.values(st), backgroundColor: [A, S, '#b7c9cd'], borderWidth: 0}]}, options: {responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: {legend: {position: 'bottom', labels: {usePointStyle: true, boxWidth: 8}}}}}));
  charts.push(new Chart($('#cRev'), {type: 'line', data: {labels: s.revenue_series.labels.map(short), datasets: [{data: s.revenue_series.values, borderColor: D, backgroundColor: 'rgba(42,165,160,.18)', fill: true, tension: .4, pointRadius: 3}]}, options: opt()}));
}
load().catch(e => toast(e.message, true));
setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 60000);
