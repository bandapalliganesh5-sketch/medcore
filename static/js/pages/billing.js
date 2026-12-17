let tab = 'bills', patients = [], bills = [];
const mount = $('#mount'), q = $('#q'), f1 = $('#f1'), addBtn = $('#addBtn');
const canW = can('billing', 'w'), canD = can('billing', 'd');
addBtn.hidden = !canW;

async function load() {
  try {
    if (tab === 'bills') {
      bills = await api('/api/bills?' + new URLSearchParams({q: q.value.trim(), status: f1.value}));
      const all = await api('/api/bills');
      const tot = all.reduce((a, b) => a + b.total, 0), paid = all.reduce((a, b) => a + b.paid, 0);
      $('#billStats').innerHTML = [['Billed', money(tot)], ['Collected', money(paid)], ['Outstanding', money(tot - paid)], ['Open bills', all.filter(b => b.status !== 'Paid').length]].map(x => `<div class="card mini"><small>${x[0]}</small><b>${x[1]}</b></div>`).join('');
      mount.innerHTML = bills.length ? `<table><thead><tr><th>Invoice</th><th>Patient</th><th>Date</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th></th></tr></thead><tbody>${bills.map(b => `<tr data-id="${b.id}"><td><b>${esc(b.invoice_no)}</b></td><td>${esc(b.patient_name)}<span class="sub">${esc(b.patient_code)}</span></td><td>${fmtDate(b.created_at)}</td><td>${money(b.total)}</td><td>${money(b.paid)}</td><td>${money(b.total - b.paid)}</td><td>${badge(b.status)}</td>
        <td><div class="acts"><button class="icon-btn" data-a="view" title="View / record payment" aria-label="View bill">${ic('eye')}</button>${canD ? `<button class="icon-btn del" data-a="del" title="Delete" aria-label="Delete bill">${ic('trash')}</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : `<div class="empty"><b>No bills found</b>Generate a bill or change the filters.</div>`;
    } else {
      const ps = await api('/api/payments'); const s = q.value.trim().toLowerCase();
      const list = ps.filter(p => !s || p.patient_name.toLowerCase().includes(s) || p.invoice_no.toLowerCase().includes(s));
      mount.innerHTML = list.length ? `<table><thead><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Method</th><th>Amount</th></tr></thead><tbody>${list.map(p => `<tr><td>${fmtDate(p.paid_at)}</td><td>${esc(p.invoice_no)}</td><td>${esc(p.patient_name)}</td><td>${esc(p.method)}</td><td><b>${money(p.amount)}</b></td></tr>`).join('')}</tbody></table>` : `<div class="empty"><b>No payments recorded</b>Payments appear here once you record them on a bill.</div>`;
    }
  } catch (e) { mount.innerHTML = `<div class="empty"><b>Couldn't load</b>${esc(e.message)}</div>`; }
}
mount.addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return; const id = b.closest('tr').dataset.id;
  if (b.dataset.a === 'view') showBill(id);
  else if (await confirmBox('Delete this bill and its payment history?')) { try { await api('/api/bills/' + id, {method: 'DELETE'}); toast('Bill deleted.'); load(); } catch (er) { toast(er.message, true); } }
});
$$('.seg [data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('.seg [data-tab]').forEach(x => x.classList.toggle('on', x === b)); f1.hidden = tab !== 'bills'; addBtn.hidden = !canW || tab !== 'bills'; load(); });
q.addEventListener('input', debounce(load)); f1.addEventListener('change', load);

async function showBill(id) {
  const b = await api('/api/bills/' + id);
  const m = modal(`${modalHead('Invoice ' + b.invoice_no)}<div class="detail"><div><small>Patient</small>${esc(b.patient_name)} (${esc(b.patient_code)})</div><div><small>Status</small>${badge(b.status)}</div><div><small>Date</small>${fmtDate(b.created_at)}</div><div><small>Phone</small>${esc(b.patient_phone)}</div></div>
    <div class="sect">Items</div><table><thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${b.items.map(i => `<tr><td>${esc(i.desc)}</td><td>${i.qty}</td><td>${money(i.price)}</td><td>${money(i.qty * i.price)}</td></tr>`).join('')}</tbody></table>
    <div class="totals"><div><span>Subtotal</span>${money(b.subtotal)}</div><div><span>Discount</span>−${money(b.discount)}</div><div><span>Tax (${b.tax_pct}%)</span>${money(b.tax)}</div><div class="t"><span>Total</span>${money(b.total)}</div><div><span>Paid</span>${money(b.paid)}</div><div class="t"><span>Balance</span>${money(b.balance)}</div></div>
    <div class="sect">Payment history</div>${b.payments.length ? `<table><tbody>${b.payments.map(p => `<tr><td>${fmtDate(p.paid_at)}</td><td>${esc(p.method)}</td><td>${money(p.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments yet.</p>'}
    <div class="form-foot noprint" style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px"><button class="btn ghost" id="prt">${ic('print')} Print</button>${canW && b.balance > 0 ? `<button class="btn" id="pay">${ic('card')} Record payment</button>` : ''}</div>`, {size: 'wide'});
  $('#prt', m.el).onclick = () => { document.body.classList.add('print-modal'); window.print(); setTimeout(() => document.body.classList.remove('print-modal'), 500); };
  const pay = $('#pay', m.el);
  if (pay) pay.onclick = () => { m.close(); openForm({title: 'Record payment', size: 'sm', submitLabel: 'Record payment', values: {amount: b.balance, method: 'Cash'},
    fields: [{name: 'amount', label: `Amount (balance ${money(b.balance)})`, type: 'number', required: true, min: 0.01, step: '0.01', full: true}, {name: 'method', label: 'Method', type: 'select', options: APP.methods, full: true}],
    onSubmit: async (d, f) => { await api(`/api/bills/${id}/pay`, {method: 'POST', body: d}); f.close(); toast('Payment recorded.'); load(); showBill(id); }}); };
}

addBtn.onclick = async () => {
  patients = await api('/api/patients');
  const m = modal(`${modalHead('Generate bill')}<form id="bf" class="form" novalidate>
    <div class="field full" data-f="patient_id"><label>Patient <i>*</i></label><select name="patient_id"><option value="">Choose a patient</option>${patients.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.code)})</option>`).join('')}</select><div class="e"></div></div>
    <div class="field full items" data-f="items"><label>Line items <i>*</i></label><div id="rows"></div><button type="button" class="btn ghost sm" id="addRow" style="width:max-content">${ic('plus')} Add item</button><div class="e"></div></div>
    <div class="field" data-f="discount"><label>Discount (${esc(APP.currency)})</label><input name="discount" type="number" min="0" step="0.01" value="0"><div class="e"></div></div>
    <div class="field" data-f="tax_pct"><label>Tax (%)</label><input name="tax_pct" type="number" min="0" max="40" step="0.1" value="${APP.taxDefault}"><div class="e"></div></div>
    <div class="totals full" style="grid-column:1/-1" id="tt"></div><div class="form-err"></div>
    <div class="form-foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" type="submit">Generate bill</button></div></form>`, {size: 'wide'});
  const form = $('#bf', m.el), rowsEl = $('#rows', m.el);
  const addRow = (d = '', qy = 1, p = '') => { const r = document.createElement('div'); r.className = 'row'; r.innerHTML = `<input placeholder="Description" value="${esc(d)}" data-k="desc" maxlength="100"><input type="number" min="1" value="${qy}" data-k="qty" aria-label="Quantity"><input type="number" min="0" step="0.01" placeholder="Price" value="${p}" data-k="price"><button type="button" class="icon-btn del" aria-label="Remove item">${ic('x')}</button>`; r.querySelector('button').onclick = () => { if (rowsEl.children.length > 1) { r.remove(); calc(); } }; rowsEl.appendChild(r); };
  const items = () => [...rowsEl.children].map(r => ({desc: r.querySelector('[data-k=desc]').value.trim(), qty: r.querySelector('[data-k=qty]').value, price: r.querySelector('[data-k=price]').value}));
  function calc() { const sub = items().reduce((a, i) => a + (+i.qty || 0) * (+i.price || 0), 0), dis = Math.min(+form.discount.value || 0, sub), tax = (sub - dis) * (+form.tax_pct.value || 0) / 100;
    $('#tt', m.el).innerHTML = `<div><span>Subtotal</span>${money(sub)}</div><div><span>Tax</span>${money(tax)}</div><div class="t"><span>Total</span>${money(sub - dis + tax)}</div>`; }
  addRow('Consultation', 1, ''); calc();
  $('#addRow', m.el).onclick = () => { addRow(); calc(); };
  form.addEventListener('input', calc);
  form.addEventListener('submit', async e => {
    e.preventDefault(); $$('.field', form).forEach(f => { f.classList.remove('bad'); $('.e', f).textContent = ''; }); $('.form-err', form).textContent = '';
    const err = (k, t) => { const f = $(`[data-f=${k}]`, form); f.classList.add('bad'); $('.e', f).textContent = t; };
    if (!form.patient_id.value) return err('patient_id', 'Choose a patient.');
    const its = items(); if (its.some(i => !i.desc || !(+i.qty >= 1) || i.price === '' || +i.price < 0)) return err('items', 'Each item needs a description, quantity of 1+ and a price.');
    try { const b = await api('/api/bills', {method: 'POST', body: {patient_id: form.patient_id.value, items: its, discount: form.discount.value, tax_pct: form.tax_pct.value}}); m.close(); toast('Bill generated.'); load(); showBill(b.id); }
    catch (ex) { if (ex.fields) Object.entries(ex.fields).forEach(([k, v]) => err(k, v)); $('.form-err', form).textContent = ex.message; }
  });
};
load();
if (new URLSearchParams(location.search).get('new') && canW) setTimeout(() => addBtn.click(), 200);
