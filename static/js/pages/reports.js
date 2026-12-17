let period = 'weekly', charts = [];
async function load() {
  try {
    const r = await api('/api/reports?period=' + period);
    $('#sum').textContent = r.summary; $('#gen').textContent = `${r.label} · generated ${r.generated_at}`;
    $('#csvBtn').href = '/api/reports/export?period=' + period;
    const a = r.appointments;
    $('#kpis').innerHTML = [['calendar', a.total, 'Appointments'], ['users', r.new_patients, 'New patients'], ['file', money(r.billed), 'Billed'], ['coin', money(r.collected), 'Collected'], ['clock', money(r.outstanding), 'Outstanding']]
      .map(k => `<div class="card stat tilt"><span class="tile">${ic(k[0])}</span><b>${k[1]}</b><small>${k[2]}</small></div>`).join('');
    tilt($('#kpis'));
    const max = Math.max(1, ...r.departments.map(d => d.appointments));
    $('#pstats').innerHTML = `<div class="pgrid"><div class="prow"><span>Completed</span><b>${a.Completed || 0}</b></div><div class="prow"><span>Scheduled</span><b>${a.Scheduled || 0}</b></div><div class="prow"><span>Cancelled</span><b>${a.Cancelled || 0}</b></div></div><div class="sect">Appointments by department</div><div class="pgrid">${r.departments.map(d => `<div class="prow"><span>${esc(d.department)}</span><b>${d.appointments}</b><div class="bar"><i style="width:${d.appointments / max * 100}%"></i></div></div>`).join('') || '<p class="muted">No appointments in this period.</p>'}</div>`;
    $('#top').innerHTML = r.top_doctors.length ? `<table><tbody>${r.top_doctors.map(d => `<tr><td><b>${esc(d.name)}</b><span class="sub">${esc(d.department)}</span></td><td style="text-align:right">${d.appointments} visits</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No visits in this period.</p>';
    charts.forEach(c => c.destroy());
    const lab = r.series.labels.map(l => period === 'daily' ? l : l.slice(5)), base = {responsive: true, maintainAspectRatio: false, plugins: {legend: {display: false}}, scales: {x: {grid: {display: false}, ticks: {maxTicksLimit: 10}}, y: {beginAtZero: true, grid: {color: 'rgba(14,85,96,.08)'}, ticks: {precision: 0}}}};
    charts = [new Chart($('#rA'), {type: 'bar', data: {labels: lab, datasets: [{data: r.series.appointments, backgroundColor: '#2aa5a0', borderRadius: 8}]}, options: base}),
      new Chart($('#rR'), {type: 'line', data: {labels: lab, datasets: [{data: r.series.revenue, borderColor: '#0e5560', backgroundColor: 'rgba(42,165,160,.2)', fill: true, tension: .35, pointRadius: 2}]}, options: base})];
  } catch (e) { toast(e.message, true); }
}
$$('#period button').forEach(b => b.onclick = () => { period = b.dataset.p; $$('#period button').forEach(x => x.classList.toggle('on', x === b)); load(); });
$('#printBtn').onclick = () => window.print();
load();
