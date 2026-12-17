/* MedCore 3D scenes (Three.js r128): interactive hospital + AI orb */
(function () {
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const col = {mint: 0x7fe0d3, sea: 0x2aa5a0, teal: 0x17828a, deep: 0x0e5560, ink: 0x08333c, white: 0xeaf6f5, amber: 0xe9a23b};

  function setup(canvas, bg) {
    const r = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const scene = new THREE.Scene();
    if (bg) scene.fog = new THREE.Fog(bg, 16, 46);
    const cam = new THREE.PerspectiveCamera(45, 1, .1, 200);
    const st = {visible: true};
    const resize = () => { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(canvas); resize();
    new IntersectionObserver(e => { st.visible = e[0].isIntersecting; }).observe(canvas);
    return {r, scene, cam, st};
  }
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({color: c, roughness: .4, metalness: .1}, o));
  const glow = (c, i = 1) => new THREE.MeshStandardMaterial({color: c, emissive: c, emissiveIntensity: i, roughness: .3});

  function hospital(canvas, opts = {}) {
    let S; try { S = setup(canvas, opts.mode === 'login' ? 0x08333c : 0x0a3e48); } catch (e) { canvas.style.display = 'none'; return {}; }
    const {r, scene, cam, st} = S;
    scene.add(new THREE.HemisphereLight(0xcdf5ef, 0x0a3e48, .9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(6, 12, 8); scene.add(sun);
    const p1 = new THREE.PointLight(col.mint, 1.2, 30); p1.position.set(-6, 4, 6); scene.add(p1);
    const root = new THREE.Group(); scene.add(root);
    const add = (m, x, y, z, parent = root) => { m.position.set(x, y, z); parent.add(m); return m; };
    const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

    // ground + pulse rings
    add(new THREE.Mesh(new THREE.CylinderGeometry(8, 8.4, .3, 72), mat(0x0d5560, {roughness: .7})), 0, -.15, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, .06, 72), mat(0x136b75, {roughness: .5})), 0, .02, 0);
    const pulse = [0, 1].map(i => { const m = new THREE.Mesh(new THREE.RingGeometry(1, 1.06, 64), new THREE.MeshBasicMaterial({color: col.mint, transparent: true, opacity: .5, side: THREE.DoubleSide})); m.rotation.x = -Math.PI / 2; add(m, 0, .08, 0); m.userData.o = i * .5; return m; });

    // building
    const wall = mat(col.white, {roughness: .3}), glass = mat(0x74d3cc, {roughness: .1, metalness: .6, emissive: col.deep, emissiveIntensity: .45});
    add(box(2.6, 4.6, 2.2, wall), 0, 2.3, 0); add(box(2.3, 4.2, .06, glass), 0, 2.4, 1.12);
    add(box(3.4, 2.2, 1.9, wall), -3.2, 1.1, .2); add(box(3.4, 2.2, 1.9, wall), 3.2, 1.1, .2);
    add(box(3.2, 1.9, .05, glass), -3.2, 1.15, 1.17); add(box(3.2, 1.9, .05, glass), 3.2, 1.15, 1.17);
    const win = new THREE.MeshBasicMaterial({color: 0xcffaf3}), winOff = new THREE.MeshBasicMaterial({color: 0x5aa9a8});
    const wins = [];
    [-3.2, 3.2].forEach(cx => [0, 1].forEach(row => [-1.2, -.4, .4, 1.2].forEach(dx => { const w = add(box(.45, .5, .04, Math.random() > .25 ? win : winOff), cx + dx, .65 + row * .85, 1.2); wins.push(w); })));
    [0, 1, 2, 3].forEach(row => [-.7, 0, .7].forEach(dx => { const w = add(box(.4, .5, .04, win), dx, 1.7 + row * .95, 1.16); wins.push(w); }));
    add(box(1.8, .12, 1.3, mat(col.teal)), 0, 1.15, 1.7); [-.8, .8].forEach(x => add(box(.08, 1.1, .08, wall), x, .6, 2.25));
    add(box(.9, 1.0, .06, mat(0x0a3e48)), 0, .55, 1.13);
    // roof cross + helipad
    const cross = new THREE.Group(); cross.add(box(.4, 1.3, .4, glow(col.mint, 1.2)), box(1.3, .4, .4, glow(col.mint, 1.2))); add(cross, 0, 5.4, 0);
    const pad = add(new THREE.Mesh(new THREE.CylinderGeometry(.8, .8, .06, 40), mat(0x0a3e48)), -3.2, 2.24, .2);
    add(box(.1, .5, .04, glow(0xffffff, .6)), -3.4, 2.29, .2).rotation.x = -Math.PI / 2; add(box(.1, .5, .04, glow(0xffffff, .6)), -3.0, 2.29, .2).rotation.x = -Math.PI / 2; add(box(.4, .1, .04, glow(0xffffff, .6)), -3.2, 2.29, .2).rotation.x = -Math.PI / 2;
    // trees
    [[-6, 3], [6, 3.4], [-5.2, -3], [5.4, -3.2], [-2, 4.6], [2.6, 4.8]].forEach(([x, z]) => { const t = new THREE.Group(); add(new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, .5, 8), mat(0x6b4a2f)), 0, .25, 0, t); add(new THREE.Mesh(new THREE.ConeGeometry(.45, 1.1, 10), mat(0x2f9e8f)), 0, 1, 0, t); add(t, x, 0, z); });
    // ambulance
    const amb = new THREE.Group(); add(box(1, .45, .5, mat(0xffffff)), 0, .35, 0, amb); add(box(.4, .35, .46, mat(0xdff6f3)), .6, .3, 0, amb);
    const beacon = add(box(.12, .1, .3, glow(0xff5a5a, 1.5)), -.1, .64, 0, amb); add(box(.5, .1, .02, glow(col.sea, .9)), -.1, .4, .26, amb); add(amb, -4, 0, 3.6);

    // floating interactive icons
    const icons = new THREE.Group(); root.add(icons);
    function icon(name, url, x, y, z, build) { const g = new THREE.Group(); build(g); g.position.set(x, y, z); g.userData = {name, url, y, s: 1, ph: Math.random() * 6}; icons.add(g); return g; }
    icon('patients', '/patients', -5.2, 4.4, 1.5, g => { g.add(box(.35, 1.1, .35, glow(col.mint, 1)), box(1.1, .35, .35, glow(col.mint, 1))); });
    icon('billing', '/billing', 5.2, 4.2, 1.5, g => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, .8, 20), glow(col.amber, .5)); const a = new THREE.Mesh(new THREE.SphereGeometry(.28, 20, 14), glow(col.amber, .5)); a.position.y = .4; const b = a.clone(); b.position.y = -.4; b.material = mat(0xffffff); g.add(c, a, b); g.rotation.z = .8; });
    icon('reports', '/reports', 4.6, 6.2, -.5, g => { const m1 = glow(col.mint, .8), m2 = glow(0xffffff, .6); for (let i = 0; i < 14; i++) { const a = i * .5, y = i * .14 - 1; const s1 = new THREE.Mesh(new THREE.SphereGeometry(.11, 10, 8), m1), s2 = new THREE.Mesh(new THREE.SphereGeometry(.11, 10, 8), m2); s1.position.set(Math.cos(a) * .4, y, Math.sin(a) * .4); s2.position.set(-Math.cos(a) * .4, y, -Math.sin(a) * .4); const l = box(.02, .02, .8, glow(col.sea, .3)); l.position.set(0, y, 0); l.rotation.y = -a; g.add(s1, s2, l); } });
    icon('appointments', '/appointments', -4.6, 6.4, -.2, g => { g.add(box(1, 1, .14, mat(0xffffff))); const h = box(1, .28, .16, mat(col.teal)); h.position.y = .36; g.add(h); [-.25, .25].forEach(x => [-.1, -.35].forEach(y => { const d = box(.16, .16, .17, glow(col.sea, .8)); d.position.set(x, y, 0); g.add(d); })); });
    icon('assistant', '/assistant', 0, 7.4, 0, g => { g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.5, 1), new THREE.MeshBasicMaterial({color: col.mint, wireframe: true})), new THREE.Mesh(new THREE.SphereGeometry(.28, 16, 12), glow(col.mint, 1.4))); });

    // particles
    const N = 160, pa = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pa[i * 3] = (Math.random() - .5) * 22; pa[i * 3 + 1] = Math.random() * 11; pa[i * 3 + 2] = (Math.random() - .5) * 18; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pa, 3));
    scene.add(new THREE.Points(pg, new THREE.PointsMaterial({color: col.mint, size: .06, transparent: true, opacity: .7})));

    // camera
    const login = opts.mode === 'login';
    const views = {overview: [[0, 6.5, 15.5], [0, 2.6, 0]], wings: [[-2, 3.4, 9.5], [-3, 1.4, .5]], roof: [[3.5, 9.5, 9], [0, 5.2, 0]], login: [[1, 6, 17], [3.4, 2.6, 0]]};
    let cur = login ? 'login' : 'overview';
    const pos = new THREE.Vector3(0, 16, 34), look = new THREE.Vector3(0, 2, 0), tp = new THREE.Vector3(...views[cur][0]), tl = new THREE.Vector3(...views[cur][1]);
    const mouse = new THREE.Vector2(0, 0), ray = new THREE.Raycaster(), ptr = new THREE.Vector2(-9, -9);
    let yaw = 0, vyaw = 0, drag = null, hovered = null, moved = 0;
    const setView = n => { if (views[n]) { cur = n; tp.set(...views[n][0]); tl.set(...views[n][1]); } };

    canvas.addEventListener('pointerdown', e => { drag = {x: e.clientX}; moved = 0; canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointerup', e => { if (moved < 5 && hovered && opts.onPick) opts.onPick(hovered.userData.name, hovered.userData.url); drag = null; });
    canvas.addEventListener('pointermove', e => {
      const b = canvas.getBoundingClientRect(); ptr.set((e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); mouse.set(ptr.x, ptr.y);
      if (drag) { const dx = e.clientX - drag.x; moved += Math.abs(dx); vyaw = dx * .004; yaw += vyaw; drag.x = e.clientX; }
    });
    canvas.addEventListener('pointerleave', () => { ptr.set(-9, -9); drag = null; });

    const clock = new THREE.Clock(); let flick = 0;
    (function loop() {
      requestAnimationFrame(loop);
      if (!st.visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
      if (!drag) { vyaw *= .94; yaw += vyaw + (reduce ? 0 : dt * .06); }
      root.rotation.y = yaw;
      pos.lerp(tp, .04); look.lerp(tl, .05);
      cam.position.set(pos.x + mouse.x * .8, pos.y + mouse.y * .4, pos.z); cam.lookAt(look);
      ray.setFromCamera(ptr, cam);
      const hit = ray.intersectObjects(icons.children, true)[0]; let h = null;
      if (hit) { h = hit.object; while (h.parent && h.parent !== icons) h = h.parent; }
      if (h !== hovered) { hovered = h; canvas.style.cursor = h ? 'pointer' : ''; opts.onHover && opts.onHover(h ? h.userData.name : null); }
      icons.children.forEach(g => { const u = g.userData, want = g === hovered ? 1.45 : 1; u.s += (want - u.s) * .15; g.scale.setScalar(u.s); g.position.y = u.y + Math.sin(t * 1.3 + u.ph) * .18; g.rotation.y += dt * (g === hovered ? 2.4 : .7); });
      cross.rotation.y = t * .8; cross.position.y = 5.4 + Math.sin(t * 2) * .06;
      pulse.forEach(m => { const k = (t * .25 + m.userData.o) % 1; m.scale.setScalar(1 + k * 6); m.material.opacity = .5 * (1 - k); });
      amb.position.x = -4 + (Math.sin(t * .35) * .5 + .5) * 8; amb.rotation.y = Math.cos(t * .35) > 0 ? 0 : Math.PI; beacon.material.emissiveIntensity = 1 + Math.sin(t * 12) * .9;
      flick += dt; if (flick > .8) { flick = 0; const w = wins[(Math.random() * wins.length) | 0]; w.material = w.material === win ? winOff : win; }
      if (!reduce) { const a = pg.attributes.position; for (let i = 0; i < N; i++) { a.array[i * 3 + 1] += dt * .25; if (a.array[i * 3 + 1] > 11) a.array[i * 3 + 1] = 0; } a.needsUpdate = true; }
      r.render(scene, cam);
    })();
    const api = {setView, zoomIn() { tp.set(2, 3.4, 7); tl.set(0, 2.2, 0); }};
    window.Scenes.last = api; return api;
  }

  function orb(canvas) {
    let S; try { S = setup(canvas); } catch (e) { canvas.style.display = 'none'; return {setState() {}}; }
    const {r, scene, cam, st} = S; cam.position.set(0, 0, 6.2);
    scene.add(new THREE.AmbientLight(0xffffff, .5)); const pl = new THREE.PointLight(col.mint, 2, 20); pl.position.set(3, 3, 5); scene.add(pl);
    const g = new THREE.Group(); scene.add(g);
    const core = new THREE.Mesh(new THREE.SphereGeometry(.95, 48, 32), new THREE.MeshStandardMaterial({color: col.sea, emissive: col.teal, emissiveIntensity: .9, roughness: .2, transparent: true, opacity: .9}));
    const w1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 2), new THREE.MeshBasicMaterial({color: col.mint, wireframe: true, transparent: true, opacity: .55}));
    const w2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.85, 1), new THREE.MeshBasicMaterial({color: 0xffffff, wireframe: true, transparent: true, opacity: .15}));
    g.add(core, w1, w2);
    const rings = [0, 1, 2].map(i => { const t = new THREE.Mesh(new THREE.TorusGeometry(2.2 + i * .25, .015, 8, 120), new THREE.MeshBasicMaterial({color: col.mint, transparent: true, opacity: .5})); t.rotation.set(i * 1.1, i * .7, 0); g.add(t); return t; });
    const sats = Array.from({length: 7}, (_, i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), new THREE.MeshBasicMaterial({color: 0xffffff})); s.userData = {a: i * .9, rad: 2.2 + (i % 3) * .25, sp: .5 + i * .07}; g.add(s); return s; });
    let state = 'idle', speed = 1, amp = .04; const mouse = {x: 0, y: 0}; const clock = new THREE.Clock();
    canvas.addEventListener('pointermove', e => { const b = canvas.getBoundingClientRect(); mouse.x = (e.clientX - b.left) / b.width - .5; mouse.y = (e.clientY - b.top) / b.height - .5; });
    (function loop() {
      requestAnimationFrame(loop); if (!st.visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime, ts = state === 'thinking' ? 3 : state === 'speaking' ? 1.8 : 1;
      speed += (ts - speed) * .06; amp += ((state === 'idle' ? .04 : .12) - amp) * .08;
      const k = 1 + Math.sin(t * (2 + speed)) * amp; core.scale.setScalar(k); core.material.emissiveIntensity = .7 + Math.sin(t * 3 * speed) * .3 + (state === 'thinking' ? .5 : 0);
      w1.rotation.y += dt * .3 * speed; w1.rotation.x += dt * .15 * speed; w2.rotation.y -= dt * .2 * speed;
      rings.forEach((m, i) => { m.rotation.z += dt * (.3 + i * .15) * speed; m.rotation.x += dt * .1 * speed; });
      sats.forEach(s => { const u = s.userData; u.a += dt * u.sp * speed; s.position.set(Math.cos(u.a) * u.rad, Math.sin(u.a * 1.3) * 1.1, Math.sin(u.a) * u.rad); });
      g.rotation.y += (mouse.x * .8 - g.rotation.y) * .03; g.rotation.x += (mouse.y * .5 - g.rotation.x) * .03;
      r.render(scene, cam);
    })();
    return {setState(s) { state = s; }};
  }
  window.Scenes = {hospital, orb};
})();
