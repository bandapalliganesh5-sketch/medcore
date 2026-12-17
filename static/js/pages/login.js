const form = document.getElementById('loginForm'), err = document.getElementById('err');
document.querySelectorAll('.demo button').forEach(b => b.onclick = () => { document.getElementById('u').value = b.dataset.u; document.getElementById('p').value = b.dataset.p; });
form.addEventListener('submit', async e => {
  e.preventDefault(); err.textContent = '';
  const u = document.getElementById('u').value.trim(), p = document.getElementById('p').value;
  if (!u || !p) { err.textContent = 'Enter your username and password.'; return; }
  const btn = document.getElementById('go'); btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const r = await fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: u, password: p})});
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    if (scene3d && scene3d.zoomIn) scene3d.zoomIn();
    setTimeout(() => location.href = '/', 450);
  } catch (ex) { err.textContent = ex.message; form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); btn.disabled = false; btn.textContent = 'Sign in'; }
});
var scene3d = Scenes.hospital(document.getElementById('scene'), {mode: 'login'});
