const orb = Scenes.orb($('#orb')), msgs = $('#msgs'), input = $('#chatIn'), st = $('#orbState');
const fmt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function add(text, who) { const d = document.createElement('div'); d.className = 'msg ' + who; d.innerHTML = fmt(text); msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d; }
function suggestions(list) { $('#sugg').innerHTML = list.map(s => `<button type="button">${esc(s)}</button>`).join(''); $$('#sugg button').forEach(b => b.onclick = () => send(b.textContent)); }
async function send(text) {
  text = text.trim(); if (!text) return; add(text, 'me'); input.value = ''; orb.setState('thinking'); st.textContent = 'Thinking…';
  const typing = add('…', 'bot');
  try {
    const r = await api('/api/assistant', {method: 'POST', body: {message: text}});
    await new Promise(r => setTimeout(r, 450));
    orb.setState('speaking'); st.textContent = 'Answering';
    const words = r.reply.split(/(\s+)/); let out = '';
    for (const w of words) { out += w; typing.innerHTML = fmt(out); msgs.scrollTop = msgs.scrollHeight; if (w.trim()) await new Promise(r => setTimeout(r, 14)); }
    suggestions(r.suggestions);
  } catch (e) { typing.innerHTML = fmt(e.message); }
  orb.setState('idle'); st.textContent = 'Ready';
}
$('#chatForm').addEventListener('submit', e => { e.preventDefault(); send(input.value); });
add(`Hi ${APP.name.split(' ')[0]}, I'm your admin assistant. Ask me about today's appointments, doctor availability, beds, unpaid bills or reports.`, 'bot');
api('/api/assistant/suggestions').then(suggestions);
