// Pantallas de la app.
(() => {
  const L = Logic;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view'), modal = $('#modal'), sheet = $('#sheet');
  const S = () => Store.state;
  const TABS = ['inicio', 'partidos', 'tablas', 'porra', 'mas'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  // ---------- Usuario de este móvil ----------
  const DEMO = Store.mode === 'demo' ? '_demo' : ''; // el modo prueba no toca el perfil ni el PIN de verdad
  const USER_KEY = 'tin_user' + DEMO, PIN_KEY = 'tin_pin' + DEMO;
  const newId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  let user = null;
  try { user = JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { user = null; }
  if (!user || !user.dispositivo) user = { dispositivo: newId(), nombre: '', equipo: '', listo: false };
  const saveUser = () => localStorage.setItem(USER_KEY, JSON.stringify(user));
  saveUser();

  const adminPin = () => localStorage.getItem(PIN_KEY) || '';
  const isAdmin = () => !!adminPin();

  let admLista = '';        // lista de jugadores pegada por la organización
  let drafts = {};          // porras a medio rellenar, por partido
  let modalMatch = null;    // partido abierto en la hoja inferior
  let modalTeam = null;     // equipo abierto en la hoja inferior
  let admGoals = null;      // goleadores que se están apuntando: { match, counts: { equipo: { jugador: n } } }
  let voteDraft = '';       // jugador elegido en la votación del MVP
  let onbTeam = user.equipo || '';
  let admTeam = '';
  let pendingRender = false;
  let installEvt = null;

  // ---------- Utilidades ----------
  const team = id => S().equipos.find(t => t.id === id);
  const player = id => S().jugadores.find(j => j.id === id);
  const myPred = mid => S().porras.find(p => p.dispositivo === user.dispositivo && p.partido === mid);
  // Modo completo (porra, jugadores, fotos, goleadores, MVP) o sencillo (solo partidos y clasificación).
  const full = () => !S() || S().ajustes.modo !== 'sencillo';
  const SIMPLE_TABS = ['partidos', 'tablas', 'mas'];
  const tab = () => {
    const h = location.hash.replace('#', '');
    if (!full()) return SIMPLE_TABS.includes(h) ? h : 'partidos';
    return TABS.includes(h) ? h : 'inicio';
  };

  function teamTag(id, code, cls = '') {
    const t = id && team(id);
    if (t) return `<span class="tteam ${cls}">${teamMark(t)}<span class="nm">${esc(t.nombre)}</span></span>`;
    return `<span class="tteam ph ${cls}"><span class="nm">${esc(L.slotLabel(S(), code))}</span></span>`;
  }
  // Escudo del equipo (o su color si aún no tiene) y foto del jugador (o sus iniciales).
  function teamMark(t, size = 20) {
    const fijo = CONFIG.TORNEO && CONFIG.TORNEO.EQUIPOS.find(e => e.id === t.id && e.nombre === t.nombre && e.escudo);
    const src = Store.img('escudo:' + t.id) || (fijo && `icons/equipos/${fijo.escudo}.png`);
    if (src) return `<img class="crest" src="${esc(src)}" style="width:${size}px;height:${size}px" alt="">`;
    const d = size > 20 ? Math.round(size * 0.6) : 10;
    return `<i class="dot" style="background:${esc(t.color)};width:${d}px;height:${d}px"></i>`;
  }
  function avatar(j, size = 32) {
    const src = j && Store.img('jugador:' + j.id);
    if (src) return `<img class="avatar" src="${esc(src)}" style="width:${size}px;height:${size}px" alt="">`;
    const t = j && team(j.equipo);
    const ini = j ? j.nombre.trim().split(/\s+/).map(w => w.replace(/^0+(?=\d)/, '')[0]).slice(0, 2).join('').toUpperCase() : '?';
    return `<span class="avatar ini" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;background:${esc(t ? t.color : '#8b9cad')}">${esc(ini)}</span>`;
  }
  const canEditPhoto = j => isAdmin() || user.jugador === j.id;

  const playerName = id => {
    if (id === 'NADIE') return 'Nadie (0-0)';
    const j = player(id);
    return j ? j.nombre : '—';
  };
  const winnerName = (id) => id === 'X' ? 'Empate' : (team(id) ? team(id).nombre : '—');
  const fechaLarga = f => { const [, m, d] = f.split('-').map(Number); return `${d} de ${MESES[m - 1]}`; };
  const hhmm = d => d ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
  const isKO = m => m.fase !== 'grupo';

  function toast(msg, err = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.className = 'toast' + (err ? ' err' : ''); }, 2600);
  }

  // Pantalla de carga con el balón (la que trae index.html).
  const LOADING = view.innerHTML;

  // Lo que falta para que la app tenga los grupos y el horario de CONFIG.TORNEO.
  function porCargar() {
    const s = S(), T = CONFIG.TORNEO, l = [];
    if (!T) return l;
    T.EQUIPOS.forEach(e => {
      const t = team(e.id);
      if (s.sinGuardar.equipos.includes(e.id) || (t && t.nombre === 'Equipo ' + e.id)) l.push(['equipo', { id: e.id, nombre: e.nombre, color: e.color }]);
    });
    s.sinGuardar.horas.forEach(id => l.push(['hora', { partido: id, hora: T.HORAS[id] }]));
    T.EQUIPOS.forEach(e => {
      if (e.escudo && team(e.id) && !s.imagenes.some(i => i.clave === 'escudo:' + e.id)) l.push(['imagen', { clave: 'escudo:' + e.id }, e.escudo]);
    });
    return l;
  }
  async function cargarTorneo() {
    const l = porCargar();
    for (let i = 0; i < l.length; i++) {
      const [accion, datos, escudo] = l[i];
      toast(`Guardando ${i + 1} de ${l.length}…`);
      if (escudo) {
        const r = await fetch(`icons/equipos/${escudo}.png`);
        if (!r.ok) throw new Error('No se ha podido leer el escudo');
        datos.datos = await prepareImage(await r.blob(), 'escudo');
        datos.dispositivo = user.dispositivo;
      }
      await Store.action(accion, datos, adminPin());
    }
  }

  // Jugadores de la lista pegada que todavía no están en la Hoja.
  function listaNueva() {
    const ya = new Set(S().jugadores.map(L.claveJugador));
    return L.leerLista(admLista, S().equipos, admTeam).filter(j => !ya.has(j.clave));
  }
  function listaInfo() {
    if (!admLista.trim()) return '';
    const todos = L.leerLista(admLista, S().equipos, admTeam), n = listaNueva();
    const c = S().equipos.map(t => [t, n.filter(j => j.equipo === t.id)]).filter(x => x[1].length);
    return `${c.map(([t, l]) => `<p class="small" style="margin:8px 0 0"><b>${esc(t.nombre)} (${l.length}):</b> ${l.map(j => esc(j.nombre)).join(', ')}</p>`).join('')}
      ${todos.length > n.length ? `<p class="tiny muted" style="margin:8px 0 0">Ya apuntados, no se repiten: ${todos.length - n.length}.</p>` : ''}
      ${n.length ? `<button class="btn block primary" style="margin-top:10px" data-a="adm-lista">Añadir ${n.length} ${n.length === 1 ? 'jugador' : 'jugadores'}</button>` : ''}`;
  }
  async function cargarLista() {
    const l = listaNueva();
    for (let i = 0; i < l.length; i++) {
      toast(`Añadiendo ${i + 1} de ${l.length}…`);
      await Store.action('jugadorNuevo', { equipo: l[i].equipo, nombre: l[i].nombre, dorsal: '' }, adminPin());
    }
    admLista = '';
  }

  async function run(fn, okMsg) {
    document.body.classList.add('busy');
    try {
      await fn();
      if (okMsg) toast(okMsg);
      return true;
    } catch (e) {
      toast(e.message || 'Algo ha fallado', true);
      return false;
    } finally {
      document.body.classList.remove('busy');
      render(true);
      if (modalMatch || modalTeam) renderModal();
    }
  }

  // Recorta y comprime la imagen en el móvil antes de subirla (cabe en una celda de la hoja).
  function loadImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); res(im); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('No se ha podido leer la imagen')); };
      im.src = url;
    });
  }
  async function prepareImage(file, kind) {
    const im = await loadImage(file);
    const w = im.naturalWidth, h = im.naturalHeight;
    let size = kind === 'escudo' ? 192 : 224;
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      let out;
      if (kind === 'escudo') {
        // El escudo entero, sin recortar, con fondo transparente.
        const k = Math.min(size / w, size / h);
        ctx.drawImage(im, (size - w * k) / 2, (size - h * k) / 2, w * k, h * k);
        out = c.toDataURL('image/webp', 0.9);
        if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/png');
      } else {
        // Foto: recorte cuadrado centrado, un poco hacia arriba para no cortar la cara.
        const side = Math.min(w, h);
        ctx.drawImage(im, (w - side) / 2, (h - side) * 0.3, side, side, 0, 0, size, size);
        out = c.toDataURL('image/jpeg', 0.8);
      }
      if (out.length <= 46000) return out;
      size = Math.round(size * 0.8);
    }
    throw new Error('La imagen es demasiado grande');
  }

  // ---------- Editor de foto: cámara en directo o galería, con el círculo de cómo quedará ----------
  const pe = { clave: '', stream: null, facing: 'user', img: null, w: 0, h: 0, k: 1, min: 1, x: 0, y: 0, S: 280, ptrs: new Map(), resume: false };
  let peEl = null;
  function peOpen(clave) {
    pe.clave = clave; pe.img = null;
    if (!peEl) { peEl = document.createElement('div'); peEl.className = 'pe hidden'; document.body.appendChild(peEl); peBind(); }
    peEl.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    peCamera();
  }
  function peClose() {
    peStop(); pe.resume = false; pe.img = null;
    if (!peEl) return;
    peEl.classList.add('hidden'); peEl.innerHTML = '';
    document.body.style.overflow = '';
  }
  function peStop() { if (pe.stream) { pe.stream.getTracks().forEach(t => t.stop()); pe.stream = null; } }
  const peOpenNow = () => peEl && !peEl.classList.contains('hidden');
  function peShell(inner, actions, hint, extra = '') {
    pe.S = Math.min(320, Math.round(window.innerWidth * 0.84));
    peEl.innerHTML = `<div class="pe-top"><b>Tu foto</b><button class="pe-x" data-a="pe-close" aria-label="Cerrar">✕</button></div>
      <div class="pe-stage" style="width:${pe.S}px;height:${pe.S}px">${inner}<div class="pe-ring"></div></div>
      ${extra}<p class="pe-hint">${hint}</p>
      <div class="pe-actions">${actions}</div>`;
  }
  const peGallery = (txt = '🖼️ Galería') => `<label class="btn upl">${txt}<input type="file" accept="image/*" hidden data-pe-file></label>`;
  async function peCamera() {
    peStop(); pe.img = null;
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return peNoCamera('Este navegador no deja usar la cámara desde la app.');
    peShell(`<video playsinline muted autoplay class="${pe.facing === 'user' ? 'mirror' : ''}"></video>`,
      `${peGallery()}<button class="pe-shot" data-a="pe-shot" aria-label="Hacer foto"></button><button class="btn" data-a="pe-flip">🔄 Girar</button>`,
      'Pon la cara dentro del círculo: es lo que se verá en la app.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: pe.facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      const v = peEl && $('video', peEl);
      if (!peOpenNow() || !v) { stream.getTracks().forEach(t => t.stop()); return; }
      pe.stream = stream; v.srcObject = stream;
      await v.play().catch(() => {});
    } catch (err) {
      if (!peOpenNow()) return;
      peNoCamera(err && err.name === 'NotAllowedError'
        ? 'No has dado permiso para usar la cámara. Puedes darlo en los ajustes del navegador o elegir una foto de la galería.'
        : 'No se ha podido abrir la cámara.');
    }
  }
  function peNoCamera(msg) {
    peStop();
    peShell(`<div class="pe-empty">📷</div>`,
      `${peGallery('🖼️ Galería')}<label class="btn upl">📸 Cámara del móvil<input type="file" accept="image/*" capture="user" hidden data-pe-file></label>${navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? '<button class="btn" data-a="pe-retake">🔄 Reintentar cámara</button>' : ''}`, esc(msg));
  }
  function peShot() {
    const v = $('video', peEl);
    if (!v || !v.videoWidth) { toast('La cámara todavía no está lista', true); return; }
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    if (pe.facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); } // se guarda tal cual se veía
    ctx.drawImage(v, 0, 0);
    peStop();
    peAdjust(c, 'camera');
  }
  function peAdjust(src, from) {
    let w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
    // Las fotos de galería pueden ser enormes: se reducen para moverlas con soltura.
    const big = Math.max(w, h);
    if (big > 1400) {
      const r = 1400 / big, c = document.createElement('canvas');
      c.width = Math.round(w * r); c.height = Math.round(h * r);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      src = c; w = c.width; h = c.height;
    }
    pe.img = src; pe.w = w; pe.h = h;
    peShell('<canvas></canvas>',
      `${from === 'camera' ? '<button class="btn" data-a="pe-retake">↺ Repetir</button>' : peGallery('🖼️ Otra')}<button class="btn primary" data-a="pe-save">✓ Usar esta foto</button>`,
      'Arrastra para colocarla y pellizca o usa la barra para acercar.',
      '<input type="range" class="pe-zoom" min="1" max="4" step="0.01" value="1" data-pe-zoom aria-label="Zoom">');
    pe.min = Math.max(pe.S / w, pe.S / h); pe.k = pe.min;
    pe.x = (pe.S - w * pe.k) / 2;
    pe.y = (pe.S - h * pe.k) * (from === 'camera' ? 0.5 : 0.3); // en fotos verticales la cara suele estar arriba
    const cv = $('canvas', peEl), dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = Math.round(pe.S * dpr);
    peDraw();
  }
  function peDraw() {
    const cv = peEl && $('canvas', peEl);
    if (!cv || !pe.img) return;
    pe.x = Math.min(0, Math.max(pe.S - pe.w * pe.k, pe.x));
    pe.y = Math.min(0, Math.max(pe.S - pe.h * pe.k, pe.y));
    const ctx = cv.getContext('2d'), r = cv.width / pe.S;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, pe.S, pe.S);
    ctx.drawImage(pe.img, pe.x, pe.y, pe.w * pe.k, pe.h * pe.k);
    const z = $('[data-pe-zoom]', peEl);
    if (z && document.activeElement !== z) z.value = pe.k / pe.min;
  }
  function peZoomTo(k, cx = pe.S / 2, cy = pe.S / 2) {
    k = Math.max(pe.min, Math.min(pe.min * 4, k));
    const r = k / pe.k;
    pe.x = cx - (cx - pe.x) * r; pe.y = cy - (cy - pe.y) * r; pe.k = k;
    peDraw();
  }
  function peBind() {
    peEl.addEventListener('pointerdown', e => {
      if (e.target.tagName !== 'CANVAS') return;
      e.target.setPointerCapture(e.pointerId);
      pe.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    peEl.addEventListener('pointermove', e => {
      if (!pe.ptrs.has(e.pointerId)) return;
      const prev = pe.ptrs.get(e.pointerId), cur = { x: e.clientX, y: e.clientY };
      if (pe.ptrs.size === 1) {
        pe.ptrs.set(e.pointerId, cur);
        pe.x += cur.x - prev.x; pe.y += cur.y - prev.y; peDraw();
      } else {
        const [a, b] = [...pe.ptrs.values()];
        const d0 = Math.hypot(a.x - b.x, a.y - b.y);
        pe.ptrs.set(e.pointerId, cur);
        const [a2, b2] = [...pe.ptrs.values()];
        const d1 = Math.hypot(a2.x - b2.x, a2.y - b2.y);
        const rect = e.target.getBoundingClientRect();
        if (d0 > 0) peZoomTo(pe.k * d1 / d0, (a2.x + b2.x) / 2 - rect.left, (a2.y + b2.y) / 2 - rect.top);
      }
    });
    const up = e => pe.ptrs.delete(e.pointerId);
    peEl.addEventListener('pointerup', up);
    peEl.addEventListener('pointercancel', up);
    peEl.addEventListener('wheel', e => {
      if (e.target.tagName !== 'CANVAS') return;
      e.preventDefault();
      const r = e.target.getBoundingClientRect();
      peZoomTo(pe.k * (e.deltaY < 0 ? 1.1 : 0.9), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    peEl.addEventListener('input', e => { if (e.target.matches('[data-pe-zoom]')) peZoomTo(pe.min * Number(e.target.value)); });
    peEl.addEventListener('change', async e => {
      if (!e.target.matches('[data-pe-file]')) return;
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try { const im = await loadImage(file); peStop(); peAdjust(im, 'gallery'); }
      catch (err) { toast(err.message || 'No se ha podido leer la imagen', true); }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && pe.stream) { peStop(); pe.resume = true; }
      else if (document.visibilityState === 'visible' && pe.resume && peOpenNow() && !pe.img) { pe.resume = false; peCamera(); }
    });
  }
  function peSave() {
    if (!pe.img) return;
    let N = 256;
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = N;
      const ctx = c.getContext('2d'), r = N / pe.S;
      ctx.imageSmoothingQuality = 'high';
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.drawImage(pe.img, pe.x, pe.y, pe.w * pe.k, pe.h * pe.k);
      const datos = c.toDataURL('image/jpeg', 0.82);
      if (datos.length <= 46000) {
        const clave = pe.clave;
        peClose();
        return run(() => Store.action('imagen', { clave, datos, dispositivo: user.dispositivo }, adminPin()), 'Foto guardada');
      }
      N = Math.round(N * 0.85);
    }
    toast('La imagen es demasiado grande', true);
  }

  // ---------- Componentes ----------
  const BALON = '<svg class="balon-vivo" role="img" aria-label="En juego"><use href="#balon"/></svg>';
  const EN_JUEGO = '<span class="badge live">● En juego</span>';

  function matchCard(m) {
    const s = S();
    const live = L.enJuego(s, m);
    const { home, away } = L.teamsOf(s, m);
    const mine = user.equipo && (home === user.equipo || away === user.equipo);
    const special = m.fase === 'honra' || m.fase === 'final';
    let center = live ? BALON : `<span class="score vs">vs</span>`;
    if (m.jugado) center = `<span class="score">${m.gol_local} - ${m.gol_visitante}</span>`;
    const pens = (m.jugado && isKO(m) && m.pen_local !== null && m.pen_visitante !== null && m.gol_local === m.gol_visitante)
      ? `<div class="pens">Penaltis ${m.pen_local} - ${m.pen_visitante}</div>` : '';
    let badge = live ? EN_JUEGO : '';
    const p = myPred(m.id);
    if (full() && m.jugado && p) {
      const pp = L.porraPoints(s, p);
      badge = pp && pp.pts ? `<span class="badge pts">+${pp.pts} pts en tu porra</span>` : `<span class="badge zero">0 pts en tu porra</span>`;
    } else if (full() && L.porraOpen(s, m)) {
      badge = p ? `<span class="badge ok">✓ Porra hecha</span>` : `<span class="badge go">¡Haz tu porra!</span>`;
    }
    return `<button class="match ${mine ? 'mine' : ''} ${live ? 'live' : ''}" data-a="open-match" data-id="${esc(m.id)}">
      <div class="match-meta"><span>${esc(m.hora)}</span><span class="lbl ${special ? 'special' : ''}">${esc(L.matchLabel(m))}</span></div>
      <div class="match-row">${teamTag(home, m.local)}${center}${teamTag(away, m.visitante, 'right')}</div>
      ${pens}
      ${badge ? `<div class="match-foot">${badge}</div>` : ''}
    </button>`;
  }

  // Rejilla de caras para elegir un jugador (porra y votación).
  function facePicker(action, id, groups, selected, extras = []) {
    const tile = (v, img, label) => `<button type="button" class="face ${selected === v ? 'on' : ''}" data-a="${action}" data-id="${esc(id)}" data-v="${esc(v)}">${img}<span class="fn">${esc(label)}</span></button>`;
    return `<div class="faces" data-picker="${esc(id)}">
      ${groups.map(g => `<div class="faces-team">${teamMark(g.team, 16)}<span>${esc(g.team.nombre)}</span></div>
        <div class="faces-grid">${g.players.map(j => tile(j.id, avatar(j, 46), j.nombre)).join('') || '<p class="muted small">Sin jugadores apuntados.</p>'}</div>`).join('')}
      ${extras.length ? `<div class="faces-grid" style="margin-top:6px">${extras.map(x => tile(x.value, `<span class="avatar ini extra" style="width:46px;height:46px">${esc(x.icon)}</span>`, x.label)).join('')}</div>` : ''}
    </div>`;
  }

  function porraForm(m) {
    const s = S();
    const { home, away } = L.teamsOf(s, m);
    const saved = myPred(m.id);
    const d = drafts[m.id] || (drafts[m.id] = { ganador: saved ? saved.ganador : '', goleador: saved ? saved.goleador : '' });
    const opts = isKO(m) ? [home, away] : [home, 'X', away];
    const btn = v => {
      const t = team(v);
      const label = v === 'X' ? 'Empate' : `${teamMark(t, 18)}<span class="nm">${esc(t.nombre)}</span>`;
      return `<button type="button" class="${d.ganador === v ? 'on' : ''}" data-a="pick-w" data-id="${esc(m.id)}" data-v="${esc(v)}">${label}</button>`;
    };
    const changed = saved && (saved.ganador !== d.ganador || saved.goleador !== d.goleador);
    const picker = facePicker('pick-s', m.id, [home, away].map(eq => ({ team: team(eq), players: s.jugadores.filter(j => j.equipo === eq) })),
      d.goleador, [{ value: 'NADIE', icon: '0-0', label: 'Nadie marca' }]);
    return `<div class="porra-box" data-porra="${esc(m.id)}">
      <div class="lbl">¿Quién gana?${isKO(m) ? ' <span class="tiny">(penaltis incluidos)</span>' : ''}</div>
      <div class="seg">${opts.map(btn).join('')}</div>
      <div class="lbl">¿Máximo goleador del partido? <span class="tiny">(toca su cara)</span></div>
      ${picker}
      <div class="row" style="margin-top:10px">
        <span class="porra-state ${saved && !changed ? 'ok' : ''}">${saved ? (changed ? 'Cambios sin guardar' : `✓ Guardada · puedes cambiarla hasta las ${esc(m.hora)}`) : 'Sin guardar'}</span>
        <span class="spacer"></span>
        <button class="btn primary sm" data-a="save-porra" data-id="${esc(m.id)}" ${d.ganador ? '' : 'disabled'}>${saved ? 'Actualizar' : 'Guardar porra'}</button>
      </div>
    </div>`;
  }

  function crowdHtml(m) {
    const s = S();
    const c = L.crowd(s, m);
    if (!c.total) return `<p class="muted small">Todavía nadie ha hecho la porra de este partido.</p>`;
    const { home, away } = L.teamsOf(s, m);
    const parts = (isKO(m) ? [home, away] : [home, 'X', away]).filter(Boolean);
    const colors = parts.map(v => v === 'X' ? '#8b9cad' : team(v).color);
    const pct = v => Math.round(100 * (c.winners[v] || 0) / c.total);
    const bar = parts.map((v, i) => pct(v) ? `<div style="width:${pct(v)}%;background:${esc(colors[i])}">${pct(v)}%</div>` : '').join('');
    const labels = parts.map(v => `<span>${esc(winnerName(v))}</span>`).join('');
    const sc = c.scorers.map(([id, n]) => `${esc(playerName(id))} (${n})`).join(' · ');
    return `<div class="crowd">
      <div class="bar">${bar}</div>
      <div class="bar-labels">${labels}</div>
      ${sc ? `<p class="small muted" style="margin:8px 0 0">Goleadores más votados: ${sc}</p>` : ''}
      <p class="tiny muted" style="margin:4px 0 0">${c.total} ${c.total === 1 ? 'porra' : 'porras'}</p>
    </div>`;
  }

  // ---------- Pantallas ----------
  // Aviso para instalar la app en el móvil (el enlace se pierde; el icono no).
  const isStandalone = () => navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  const isMobile = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  function installCard(onboarding) {
    if (isStandalone() || !isMobile()) return '';
    if (!onboarding && localStorage.getItem('tin_noinstall')) return '';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent);
    const how = ios
      ? `<ol class="steps"><li>Ábrelo en <b>Safari</b>.</li><li>Toca <b>Compartir</b> (el cuadrado con la flecha hacia arriba).</li><li>Elige <b>"Añadir a pantalla de inicio"</b> y luego <b>Añadir</b>.</li><li>Cierra Safari y entra desde el icono nuevo.</li></ol>
         ${onboarding ? '<p class="tiny" style="margin:6px 0 0">Hazlo <b>antes</b> de poner tu nombre: en iPhone la app instalada empieza de cero y perderías lo que hagas aquí.</p>' : ''}`
      : (installEvt
        ? `<button class="btn primary block" data-a="install">📲 Instalar la app</button>`
        : `<ol class="steps"><li>Toca el menú <b>⋮</b> de Chrome (arriba a la derecha).</li><li>Elige <b>"Instalar aplicación"</b> o <b>"Añadir a pantalla de inicio"</b>.</li></ol>`);
    return `<div class="card install-card">
      <div class="row"><b>📲 Instala la app en tu móvil</b><span class="spacer"></span>${onboarding ? '' : '<button class="link-btn tiny" data-a="no-install">No, gracias</button>'}</div>
      <p class="small" style="margin:6px 0 8px">Así la tienes siempre a mano con su icono y no dependes del enlace de WhatsApp.</p>
      ${how}
    </div>`;
  }

  // Premio, patrocinadores y colaboradores del torneo.
  const patrocinan = CONFIG.PATROCINAN || [];
  const colaboran = CONFIG.COLABORAN || [];
  const creditos = () => [CONFIG.ORGANIZA && 'Organiza: ' + CONFIG.ORGANIZA, patrocinan.length && 'Patrocinan: ' + patrocinan.map(x => x.nombre).join(', '), colaboran.length && 'Colaboran: ' + colaboran.map(x => x.nombre).join(', ')].filter(Boolean).map(esc).join(' · ');
  function sponsorCard() {
    const premios = CONFIG.PREMIOS || [];
    const lista = (titulo, l) => l.length ? `<div class="tiny sp-lbl" style="margin-top:16px">${titulo}</div><div class="sp-logos">${l.map(x => `<figure><img class="sp-${esc(x.logo)}" src="icons/colab/${esc(x.logo)}.png" alt="">${esc(x.nombre)}</figure>`).join('')}</div>` : '';
    if (!premios.length && !patrocinan.length && !colaboran.length) return '';
    return `<div class="card sponsor">
      ${premios.length ? `<div class="tiny sp-lbl">Premios</div>${premios.map(p => `<p class="sp-premio"><b>${esc(p.puesto)}</b>${esc(p.premio)}</p>`).join('')}` : ''}
      ${lista('Patrocinan', patrocinan)}${lista('Colaboran', colaboran)}
    </div>`;
  }

  function renderOnboarding() {
    const s = S();
    $('#tabbar').classList.add('hidden');
    view.innerHTML = `<div class="onb">
      <h2>¡Bienvenido al Torneo Intercuadrillas Navidad!</h2>
      <p class="muted">${full() ? 'Horarios, resultados, clasificación y la porra. Dinos quién eres y cuál es tu cuadrilla.' : 'Horarios, resultados y clasificación. Elige tu cuadrilla y te enseñamos cuándo jugáis.'}</p>
      ${installCard(true)}
      ${full() ? `<label class="fld" for="onb-name">Tu nombre (sale en la clasificación de la porra)</label>
      <input type="text" id="onb-name" maxlength="30" placeholder="Escribe tu nombre" value="${esc($('#onb-name') ? $('#onb-name').value : user.nombre)}">` : ''}
      <div class="section-title">${full() ? 'Tu cuadrilla' : '¿Cuál es tu cuadrilla?'}</div>
      <div class="team-grid">
        ${s.equipos.map(t => `<button data-a="onb-team" data-v="${esc(t.id)}" class="${onbTeam === t.id ? 'on' : ''}">${teamMark(t, 26)}<span class="nm">${esc(t.nombre)}</span></button>`).join('')}
        <button class="wide ${onbTeam === '' ? 'on' : ''}" data-a="onb-team" data-v="">Ninguna, vengo a mirar</button>
      </div>
      <button class="btn primary block" style="margin-top:20px" data-a="onb-go">Entrar</button>
    </div>`;
  }

  function countdownHtml() {
    const s = S();
    const dias = Math.ceil((L.kickoffOf(s.ajustes.fecha, '00:00').getTime() - Date.now()) / 86400000);
    if (dias <= 0) return '';
    return `<div class="card hero"><div class="muted small">Faltan</div><div class="big">${dias} ${dias === 1 ? 'día' : 'días'}</div><div class="muted small">${esc(fechaLarga(s.ajustes.fecha))} · primer partido a las ${esc(s.partidos[0] ? s.partidos[0].hora : '')}</div>${CONFIG.LUGAR ? `<div class="muted small">📍 ${esc(CONFIG.LUGAR)}</div>` : ''}</div>`;
  }

  function renderInicio() {
    const s = S();
    let h = installCard(false);
    const now = Date.now();
    h += countdownHtml();

    const nextAll = s.partidos.find(m => !m.jugado);
    let myNext = null;
    if (user.equipo && team(user.equipo)) {
      const t = team(user.equipo);
      const gt = L.groupTable(s, t.grupo);
      const row = gt.rows.find(r => r.team === t.id);
      myNext = s.partidos.find(m => { const tt = L.teamsOf(s, m); return !m.jugado && (tt.home === t.id || tt.away === t.id); });
      const info = row && row.pj ? `Grupo ${esc(t.grupo)} · ${row.pos}.º · ${row.pts} pts` : `Grupo ${esc(t.grupo)}`;
      const me = user.jugador && player(user.jugador);
      let photoAsk = '';
      if (!me) photoAsk = `<a href="#mas" class="card ask">📸 <b>¿Juegas en ${esc(t.nombre)}?</b><div class="small muted">Dinos quién eres y sube tu foto: saldrá tu cara cuando marques. ›</div></a>`;
      else if (!Store.img('jugador:' + me.id)) photoAsk = `<button class="card ask" data-a="photo-edit" data-clave="jugador:${esc(me.id)}">📸 <b>Sube tu foto, ${esc(me.nombre)}</b><div class="small muted">Saldrá tu cara cuando marques y en la plantilla. ›</div></button>`;
      h += `<div class="section-title">Tu cuadrilla</div>
        <button class="card team-card" data-a="open-team" data-id="${esc(t.id)}">
          <div class="row">${teamMark(t, 30)}<b style="font-size:18px">${esc(t.nombre)}</b><span class="spacer"></span>
          <span class="muted small">${info} ›</span></div>
        </button>
        ${photoAsk}
        ${myNext ? `<div class="tiny muted" style="margin:0 2px 6px">Vuestro próximo partido${myNext === nextAll ? ' · ¡es el siguiente!' : ''}</div>${matchCard(myNext)}` : `<p class="muted small">No tenéis más partidos programados (de momento).</p>`}`;
    }

    const pend = s.partidos.filter(m => L.porraOpen(s, m) && !myPred(m.id));
    if (pend.length) {
      h += `<a href="#porra" class="card" style="display:block;text-decoration:none;border-color:#4a3d14;background:#221c0c">
        <b style="color:var(--gold)">Tienes ${pend.length} ${pend.length === 1 ? 'porra pendiente' : 'porras pendientes'}</b>
        <div class="small muted">Acierta quién gana y el máximo goleador de cada partido. ›</div></a>`;
    }

    if (nextAll) {
      if (nextAll !== myNext) h += `<div class="section-title">Siguiente partido en la pista</div>${matchCard(nextAll)}`;
    } else h +=`<div class="section-title">Torneo terminado</div><div class="card">¡Se acabó! Mira las tablas y la clasificación de la porra.</div>`;

    const rk = L.ranking(s);
    const me = rk.find(r => r.dispositivo === user.dispositivo);
    if (me) {
      h += `<div class="card"><div class="row"><span>Vas <b>${me.pos}.º</b> de ${rk.length} en la porra</span><span class="spacer"></span><b style="color:var(--gold)">${me.pts} pts</b></div></div>`;
    }

    const last = s.partidos.filter(m => m.jugado).slice(-3).reverse();
    if (last.length) h += `<div class="section-title">Últimos resultados</div>${last.map(matchCard).join('')}`;

    h += sponsorCard();
    h += `<p class="tiny muted center" style="margin-top:18px">${Store.lastUpdate ? 'Actualizado a las ' + hhmm(Store.lastUpdate) : ''} · <a href="#" data-a="refresh">Actualizar</a> · versión ${esc(CONFIG.VERSION || '')}</p>`;
    view.innerHTML = h;
  }

  function renderPartidos() {
    const s = S();
    const manana = s.partidos.filter(m => m.fase === 'grupo');
    const tarde = s.partidos.filter(m => m.fase !== 'grupo');
    let top = '';
    if (!full()) {
      top = installCard(false) + countdownHtml();
      const t = user.equipo && team(user.equipo);
      if (t) {
        const next = s.partidos.find(m => { const tt = L.teamsOf(s, m); return !m.jugado && (tt.home === t.id || tt.away === t.id); });
        top += `<div class="section-title">Cuándo juega ${esc(t.nombre)}</div>${next ? matchCard(next) : '<p class="muted small">No tenéis más partidos programados (de momento).</p>'}`;
      }
    }
    view.innerHTML = `${top}
      <div class="section-title">Mañana · Fase de grupos</div>${manana.map(matchCard).join('')}
      <div class="section-title">Tarde · Fase final</div>${tarde.map(matchCard).join('')}
      <p class="tiny muted center">Fase de grupos y partido de la honra: 2 partes de 18 min. Semifinales y Finalissima: 2 partes de 25 min. Siempre con 5 min de descanso. ${full() ? 'Toca un partido para ver los goleadores y hacer tu porra.' : 'Toca un partido para ver el resultado.'}</p>
      ${full() ? '' : sponsorCard()}`;
  }

  function groupHtml(g) {
    const s = S();
    const gt = L.groupTable(s, g);
    const rows = gt.rows.map(r => {
      const t = team(r.team);
      const cls = r.pos <= 2 ? 'q' : (r.pos === 3 ? 'h' : '');
      return `<tr class="${r.team === user.equipo ? 'me' : ''} clickable" data-a="open-team" data-id="${esc(r.team)}">
        <td><span class="pos ${cls}">${r.pos}${gt.complete && r.tied ? '=' : ''}</span></td>
        <td class="l">${teamTag(t.id)}</td>
        <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td>
        <td>${r.gf}:${r.gc}</td><td>${r.dg > 0 ? '+' : ''}${r.dg}</td><td class="pts">${r.pts}</td></tr>`;
    }).join('');
    let note = '';
    if (gt.unresolved) note = `<div class="note">Empate total: ni la diferencia de goles, ni los goles a favor, ni el enfrentamiento directo lo deshacen. La organización lo resolverá a penaltis o a moneda.</div>`;
    else if (gt.manual) note = `<div class="note">Orden fijado por la organización tras el desempate.</div>`;
    return `<div class="section-title">Grupo ${esc(g)}<span class="tiny">${gt.complete ? 'Terminado' : ''}</span></div>
      <div class="card"><table class="tbl">
        <thead><tr><th></th><th class="l">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>Goles</th><th>DG</th><th>Pts</th></tr></thead>
        <tbody>${rows}</tbody></table>${note}</div>`;
  }

  // Cuadro: Semifinal 1 a la izquierda, Semifinal 2 a la derecha, ramas que bajan a la Finalissima
  // y, debajo del todo, el partido de la honra.
  function bracketCard(m, cls = '') {
    const s = S();
    const { home, away } = L.teamsOf(s, m);
    const w = L.winnerOf(s, m);
    const mine = user.equipo && (home === user.equipo || away === user.equipo);
    const pens = m.jugado && m.gol_local === m.gol_visitante && m.pen_local !== null && m.pen_visitante !== null;
    const row = (id, code, g, p) => `<div class="br-row ${m.jugado && w ? (w === id ? 'win' : 'lose') : ''}">
        ${id ? teamMark(team(id), 18) : '<i class="dot" style="background:var(--line)"></i>'}
        <span class="nm ${id ? '' : 'ph'}">${esc(id ? team(id).nombre : L.slotLabel(s, code))}</span>
        <span class="g">${m.jugado ? g + (pens ? `<small> (${p})</small>` : '') : ''}</span>
      </div>`;
    return `<button class="br-card ${cls} ${mine ? 'mine' : ''}" data-a="open-match" data-id="${esc(m.id)}">
      <div class="br-head"><span>${esc(L.matchLabel(m))}</span><span class="br-hora">${L.enJuego(s, m) ? BALON : ''}${esc(m.hora)}</span></div>
      ${row(home, m.local, m.gol_local, m.pen_local)}
      ${row(away, m.visitante, m.gol_visitante, m.pen_visitante)}
    </button>`;
  }

  function bracketHtml(ko) {
    const s = S();
    const semis = ko.filter(m => m.fase === 'semifinal');
    const fin = ko.find(m => m.fase === 'final');
    const honra = ko.find(m => m.fase === 'honra');
    if (semis.length !== 2 || !fin) return ko.map(matchCard).join(''); // formato distinto: lista normal
    const champ = fin.jugado ? L.winnerOf(s, fin) : null;
    const known = semis.map(m => !!L.winnerOf(s, m));
    return `<div class="bracket">
        <div class="br-semis">${bracketCard(semis[0])}${bracketCard(semis[1])}</div>
        <div class="br-conn"><span class="br-l ${known[0] ? 'on' : ''}"></span><span class="br-r ${known[1] ? 'on' : ''}"></span><span class="br-m ${known[0] && known[1] ? 'on' : ''}"></span></div>
        <div class="br-final">
          <div class="br-trophy">🏆</div>
          ${bracketCard(fin, 'final')}
          ${champ && team(champ) ? `<div class="br-champ">${teamMark(team(champ), 22)} <b>${esc(team(champ).nombre)}</b> campeón</div>` : ''}
        </div>
      </div>
      ${honra ? `<div class="br-honra"><div class="section-title" style="margin-top:18px">${esc(L.matchLabel(honra))}</div>${bracketCard(honra, 'honra')}</div>` : ''}
      ${ko.filter(m => !semis.includes(m) && m !== fin && m !== honra).map(matchCard).join('')}`;
  }

  function renderTablas() {
    const s = S();
    const ko = s.partidos.filter(m => m.fase !== 'grupo');
    const pich = L.pichichi(s).slice(0, 15);
    let pos = 0, last = null;
    const pichHtml = pich.length ? `<ul class="rank-list">${pich.map((r, i) => {
      if (r.goles !== last) { pos = i + 1; last = r.goles; }
      const t = team(r.jugador.equipo);
      return `<li><span class="n ${pos <= 3 ? 'medal-' + pos : ''}">${pos}</span>${avatar(r.jugador, 40)}
        <span class="who">${esc(r.jugador.nombre)}${r.jugador.dorsal ? ' <span class="muted small">#' + esc(r.jugador.dorsal) + '</span>' : ''}
        <div class="sub">${t ? teamTag(t.id) : ''}</div></span><span class="val">${r.goles}</span></li>`;
    }).join('')}</ul>` : `<p class="muted small" style="margin:0">Todavía no hay goles apuntados.</p>`;

    view.innerHTML = `
      ${L.groups(s).map(groupHtml).join('')}
      <div class="legend"><span><i style="background:#2fbf71"></i>Pasa a semifinales</span><span><i style="background:#f5c542"></i>Al partido de la honra</span><span>Toca un equipo para ver ${full() ? 'su plantilla' : 'sus partidos'}</span></div>
      <p class="tiny muted">Desempate: puntos, diferencia de goles, goles a favor, enfrentamiento directo y, si sigue, penaltis o moneda.</p>
      <div class="section-title">Fase final</div>
      ${bracketHtml(ko)}
      ${full() ? `<div class="section-title">Máximos goleadores</div>
      <div class="card">${pichHtml}</div>` : ''}`;
  }

  function renderPorra() {
    const s = S();
    const rk = L.ranking(s);
    const me = rk.find(r => r.dispositivo === user.dispositivo);
    const now = Date.now();

    // Lo que dijiste en un partido ya cerrado, con ✓/✗ si ya se ha jugado.
    const pickSummary = (m, p, pp) => {
      if (!p) return `<p class="small muted" style="margin:10px 0 0">No hiciste porra en este partido.</p>`;
      const mark = ok => pp ? (ok ? ' <span class="ok-mark">✓</span>' : ' <span class="ko-mark">✗</span>') : '';
      const scorer = p.goleador ? (p.goleador === 'NADIE' ? 'Nadie marca' : `${avatar(player(p.goleador), 24)} ${esc(playerName(p.goleador))}`) : '<span class="muted">sin goleador</span>';
      let real = '';
      if (pp) {
        const ts = L.matchTopScorers(s, m);
        real = ts.known ? `<div class="tiny muted" style="margin-top:4px">Máximo goleador: ${[...ts.set].map(id => esc(playerName(id))).join(', ')}</div>` : '';
      }
      return `<div class="pick-sum"><span>Ganador: <b>${esc(winnerName(p.ganador))}</b>${mark(pp && pp.okW)}</span>
        <span class="row" style="gap:6px">Goleador: <b class="row" style="gap:6px">${scorer}</b>${mark(pp && pp.okS)}</span>${real}</div>`;
    };

    const block = m => {
      const { home, away } = L.teamsOf(s, m);
      const p = myPred(m.id);
      let badge = '', body = '';
      if (m.jugado) {
        const pp = p ? L.porraPoints(s, p) : null;
        badge = p ? `<span class="badge ${pp.pts ? 'pts' : 'zero'}">${pp.pts ? '+' + pp.pts : '0'} pts</span>` : `<span class="badge zero">Sin porra</span>`;
        body = pickSummary(m, p, pp);
      } else if (!home || !away) {
        badge = `<span class="badge">Por decidir</span>`;
        body = `<p class="small muted" style="margin:10px 0 0">Se abre cuando se sepa quién juega.</p>`;
      } else if (now >= L.kickoff(s, m).getTime()) {
        badge = L.enJuego(s, m) ? EN_JUEGO : `<span class="badge">Falta el resultado</span>`;
        body = pickSummary(m, p, null);
      } else {
        badge = p ? `<span class="badge ok">✓ Hecha</span>` : `<span class="badge go">Pendiente</span>`;
        body = user.nombre ? porraForm(m) : `<p class="small muted">Pon tu nombre en <a href="#mas">Más › Mi perfil</a> para jugar.</p>`;
      }
      const center = m.jugado ? `<span class="score">${m.gol_local} - ${m.gol_visitante}</span>` : L.enJuego(s, m) ? BALON : `<span class="score vs">vs</span>`;
      return `<div class="card porra-card ${m.jugado ? 'done' : ''}" id="porra-${esc(m.id)}">
        <div class="match-meta"><span>${esc(m.hora)} · ${esc(L.matchLabel(m))}</span>${badge}</div>
        <div class="match-row">${teamTag(home, m.local)}${center}${teamTag(away, m.visitante, 'right')}</div>
        ${body}
      </div>`;
    };

    let h = `<div class="card rules">Por cada partido: <b>${CONFIG.PUNTOS_GANADOR} ${CONFIG.PUNTOS_GANADOR === 1 ? 'punto' : 'pts'}</b> si aciertas quién gana (o el empate en la fase de grupos) y <b>${CONFIG.PUNTOS_GOLEADOR} pts</b> si aciertas el máximo goleador del partido. Puedes cambiar tu porra todas las veces que quieras hasta la hora del partido.</div>`;
    if (me) h += `<button class="card my-rank" data-a="scroll-rank"><span>Vas <b>${me.pos}.º</b> de ${rk.length} · ver clasificación</span><span class="spacer"></span><b style="color:var(--gold)">${me.pts} pts</b></button>`;

    h += `<div class="section-title">Partidos</div>${s.partidos.map(block).join('')}`;

    h += `<div class="section-title" id="porra-ranking">Clasificación · Mejor pronosticador</div>`;
    h += rk.length ? `<div class="card"><ul class="rank-list">${rk.map(r => `
        <li class="${r.dispositivo === user.dispositivo ? 'me' : ''}">
          <span class="n ${r.pos <= 3 ? 'medal-' + r.pos : ''}">${r.pos}</span>
          <span class="who">${esc(r.nombre || 'Anónimo')}<div class="sub">${r.okW} ganadores · ${r.okS} goleadores · ${r.jugadas} jugados</div></span>
          <span class="val">${r.pts}</span>
        </li>`).join('')}</ul></div>` : `<p class="muted small">Nadie ha hecho la porra todavía.</p>`;
    view.innerHTML = h;
  }

  function voteHtml() {
    const s = S();
    const st = s.ajustes.votacion;
    const res = L.mvp(s);
    const resHtml = res.length ? `<ul class="rank-list">${res.slice(0, 5).map((r, i) => `<li><span class="n ${i < 3 ? 'medal-' + (i + 1) : ''}">${i + 1}</span>${avatar(r.jugador, 40)}<span class="who">${esc(r.jugador.nombre)}<div class="sub">${team(r.jugador.equipo) ? esc(team(r.jugador.equipo).nombre) : ''}</div></span><span class="val">${r.votos}</span></li>`).join('')}</ul>` : `<p class="muted small">Sin votos todavía.</p>`;
    if (st === 'resultados') return `<div class="card"><b>🏆 MVP del torneo</b>${resHtml}</div>`;
    if (st !== 'abierta') return `<div class="card"><b>MVP del torneo</b><p class="small muted" style="margin:6px 0 0">La votación se abrirá al terminar la Finalissima.</p>${isAdmin() ? `<hr class="sep"><div class="tiny muted">Solo lo ve la organización:</div>${resHtml}` : ''}</div>`;
    const mine = s.votos.find(v => v.dispositivo === user.dispositivo);
    if (!voteDraft && mine) voteDraft = mine.jugador;
    const picker = facePicker('pick-mvp', 'mvp', s.equipos.map(t => ({ team: t, players: s.jugadores.filter(j => j.equipo === t.id) })), voteDraft);
    return `<div class="card"><b>Vota al MVP del torneo</b>
      <p class="small muted">Toca la cara de tu elegido. Un voto por móvil; puedes cambiarlo mientras esté abierta.</p>
      ${mine ? `<p class="small">Tu voto ahora: <b>${esc(playerName(mine.jugador))}</b></p>` : ''}
      ${picker}
      <button class="btn primary block" style="margin-top:10px" data-a="vote">${mine ? 'Cambiar mi voto' : 'Votar'}</button>
      ${isAdmin() ? `<hr class="sep"><div class="tiny muted">Recuento (solo organización):</div>${resHtml}` : ''}</div>`;
  }

  function adminHtml() {
    const s = S();
    if (!isAdmin()) {
      return `<div class="card"><b>Organización</b>
        <p class="small muted">Para apuntar resultados y gestionar el torneo.</p>
        <div class="row"><input type="password" id="pin" inputmode="numeric" placeholder="PIN" style="flex:1"><button class="btn primary" data-a="admin-login">Entrar</button></div>
        ${Store.mode === 'demo' ? `<p class="tiny muted">Modo prueba: el PIN es ${esc(CONFIG.DEMO_PIN)}.</p>` : ''}</div>`;
    }
    admTeam = admTeam || (s.equipos[0] && s.equipos[0].id) || '';
    const teamsHtml = s.equipos.map(t => `<div class="team-edit">
        <div class="line-item">
          <input type="color" id="tc-${esc(t.id)}" value="${esc(t.color.length === 7 ? t.color : '#8b9cad')}">
          <input type="text" id="tn-${esc(t.id)}" value="${esc(t.nombre)}" maxlength="30" class="grow">
          <button class="btn sm" data-a="adm-team" data-id="${esc(t.id)}">Guardar</button>
        </div>
        <div class="line-item">${teamMark(t, 34)}<span class="grow tiny muted">${esc(t.id)} · ${Store.img('escudo:' + t.id) ? 'Con escudo' : 'Sin escudo (se usa el color)'}</span>
          <label class="btn sm upl">${Store.img('escudo:' + t.id) ? 'Cambiar' : 'Subir'} escudo<input type="file" accept="image/*" hidden data-up-clave="escudo:${esc(t.id)}" data-up-kind="escudo"></label>
          ${Store.img('escudo:' + t.id) ? `<button class="icon-btn" title="Quitar escudo" data-a="img-del" data-clave="escudo:${esc(t.id)}">✕</button>` : ''}
        </div></div>`).join('');
    const pl = s.jugadores.filter(j => j.equipo === admTeam);
    const conFoto = s.jugadores.filter(j => Store.img('jugador:' + j.id)).length;
    const playersHtml = `<p class="small muted" style="margin-top:0">${conFoto} de ${s.jugadores.length} jugadores tienen foto. Cada jugador puede subir la suya desde Más › Mi perfil.</p>
      <select data-a="adm-team-sel">${s.equipos.map(t => `<option value="${esc(t.id)}" ${t.id === admTeam ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>
      <div style="margin-top:8px">${pl.map(j => `<div class="line-item">${avatar(j, 36)}<span class="muted small" style="width:30px">${esc(j.dorsal ? '#' + j.dorsal : '')}</span><span class="grow">${esc(j.nombre)}</span>
        <button class="btn sm" data-a="photo-edit" data-clave="jugador:${esc(j.id)}">📷</button>
        <button class="icon-btn" title="Quitar jugador" data-a="adm-del-player" data-id="${esc(j.id)}">✕</button></div>`).join('') || '<p class="muted small">Sin jugadores.</p>'}</div>
      <div class="row" style="margin-top:8px"><input type="text" id="np-name" placeholder="Nombre" maxlength="30" style="flex:3"><input type="text" id="np-dorsal" placeholder="Dorsal" maxlength="3" inputmode="numeric" style="flex:1"><button class="btn sm primary" data-a="adm-add-player">Añadir</button></div>
      <p class="small" style="margin:16px 0 6px"><b>O pega una lista entera</b></p>
      <p class="tiny muted" style="margin:0 0 6px">Un jugador por línea. Van al equipo elegido arriba, o pon el nombre de cada equipo en su propia línea. Los DNI se quitan solos.</p>
      <textarea id="np-lista" rows="5" placeholder="DVRS&#10;Nombre Apellido&#10;Nombre Apellido">${esc(admLista)}</textarea>
      <div id="np-info">${listaInfo()}</div>`;
    const timesHtml = s.partidos.map(m => {
      const { home, away } = L.teamsOf(s, m);
      return `<div class="line-item"><span class="grow small"><b>${esc(L.matchLabel(m))}</b><br><span class="muted">${esc(home ? team(home).nombre : L.slotLabel(s, m.local))} – ${esc(away ? team(away).nombre : L.slotLabel(s, m.visitante))}</span></span>
        <input type="time" value="${esc(m.hora)}" data-a="adm-time" data-id="${esc(m.id)}"></div>`;
    }).join('');
    const tieHtml = L.groups(s).map(g => {
      const gt = L.groupTable(s, g);
      if (!gt.complete) return `<p class="small muted">Grupo ${esc(g)}: disponible cuando acabe su liguilla.</p>`;
      const sel = (i) => `<select id="ord-${esc(g)}-${i}">${gt.rows.map((r, k) => `<option value="${esc(r.team)}" ${k === i ? 'selected' : ''}>${i + 1}.º ${esc(team(r.team).nombre)}</option>`).join('')}</select>`;
      return `<div class="stack" style="margin-bottom:12px"><b>Grupo ${esc(g)}</b> ${gt.unresolved ? '<span class="badge go">Empate sin resolver</span>' : (gt.manual ? '<span class="badge ok">Orden manual</span>' : '<span class="badge">Automático</span>')}
        ${gt.rows.map((r, i) => sel(i)).join('')}
        <div class="row"><button class="btn sm primary" data-a="adm-order" data-g="${esc(g)}">Fijar este orden</button>${gt.manual ? `<button class="btn sm" data-a="adm-order-clear" data-g="${esc(g)}">Volver al automático</button>` : ''}</div></div>`;
    }).join('');
    const vs = s.ajustes.votacion;
    const vbtn = (v, l) => `<button class="${vs === v ? 'on' : ''}" data-a="adm-vote" data-v="${v}">${l}</button>`;

    return `<div class="section-title">Organización <span class="tiny"><a href="#" data-a="admin-logout">Salir</a></span></div>
      <p class="small muted" style="margin-top:0">Para apuntar un resultado, toca el partido en la pestaña Partidos.</p>
      ${porCargar().length ? `<div class="card stack"><b>Guardar grupos y horario</b>
        <p class="small muted" style="margin:0">Todos ven ya los grupos y las horas del cartel, pero falta guardarlos en la Hoja de Google. Hazlo antes del torneo para que las porras se cierren a su hora. No toca jugadores, porras ni resultados. Puede tardar un minuto: no cierres la app.</p>
        <button class="btn block primary" data-a="adm-torneo">Guardar en la Hoja</button></div>` : ''}
      <div class="card stack">
        <b>Modo de la app</b>
        <div class="seg"><button class="${full() ? 'on' : ''}" data-a="adm-modo" data-v="completo">Completa</button><button class="${full() ? '' : 'on'}" data-a="adm-modo" data-v="sencillo">Sencilla</button></div>
        <p class="tiny muted" style="margin:0">${full()
          ? '<b>Completa:</b> porra, jugadores con foto, goleadores y votación del MVP.'
          : '<b>Sencilla:</b> solo partidos y clasificación. Cada uno elige su cuadrilla y ya. No se pide nombre, ni jugador, ni foto.'}
          Se aplica a todos los móviles en menos de un minuto y no se borra nada al cambiar.</p>
      </div>
      <details class="adm"><summary>Equipos</summary><div class="in">${teamsHtml}</div></details>
      <details class="adm" ${admLista ? 'open' : ''}><summary>Jugadores</summary><div class="in">${playersHtml}</div></details>
      <details class="adm"><summary>Horarios y fecha</summary><div class="in">
        <div class="line-item"><span class="grow small"><b>Fecha del torneo</b></span><input type="date" style="width:160px" value="${esc(s.ajustes.fecha)}" data-a="adm-fecha"></div>
        ${timesHtml}</div></details>
      <details class="adm"><summary>Desempates</summary><div class="in"><p class="small muted">Úsalo solo si hay un empate que no se deshace (tras penaltis o moneda).</p>${tieHtml}</div></details>
      <details class="adm" ${full() ? '' : 'style="display:none"'}><summary>Votación MVP</summary><div class="in"><div class="seg">${vbtn('cerrada', 'Cerrada')}${vbtn('abierta', 'Abierta')}${vbtn('resultados', 'Resultados')}</div>
        <p class="tiny muted">"Resultados" cierra la votación y enseña el ganador a todo el mundo.</p></div></details>
      <details class="adm"><summary>Borrar datos de prueba</summary><div class="in">
        <p class="small muted" style="margin-top:0">Borra todos los resultados, goles, porras y votos, y deja la votación cerrada. Los equipos, jugadores, horarios, escudos y fotos se quedan. Úsalo antes del torneo para empezar de cero.</p>
        <button class="btn block danger" data-a="adm-limpiar">Borrar resultados, porras y votos</button></div></details>
      ${Store.mode === 'demo' ? `<details class="adm" open><summary>Herramientas de prueba</summary><div class="in stack">
        <p class="small muted" style="margin:0">Solo existen en modo prueba, para ver cómo se comporta la app.</p>
        <button class="btn block primary" data-a="demo-live">Poner el siguiente partido en juego</button>
        <button class="btn block" data-a="demo-sim">Simular el siguiente partido</button>
        <button class="btn block" data-a="demo-sim-groups">Simular toda la fase de grupos</button>
        <button class="btn block danger" data-a="demo-reset">Reiniciar datos de prueba</button></div></details>` : ''}`;
  }

  function myPhotoCard() {
    const j = user.jugador && player(user.jugador);
    if (!j) return '';
    const has = Store.img('jugador:' + j.id);
    return `<div class="card photo-card">${avatar(j, 72)}
      <div class="grow"><b>Tu foto</b><p class="small muted" style="margin:2px 0 8px">Sale en la plantilla, en los goles y en la tabla de goleadores. Mejor una de la cara, de frente.</p>
      <div class="row"><button class="btn sm primary" data-a="photo-edit" data-clave="jugador:${esc(j.id)}">${has ? 'Cambiar foto' : 'Subir foto'}</button>
      ${has ? `<button class="btn sm" data-a="img-del" data-clave="jugador:${esc(j.id)}">Quitar</button>` : ''}</div></div></div>`;
  }

  function renderMas() {
    const s = S();
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (!full()) {
      view.innerHTML = `${installCard(false)}
        <div class="section-title">Mi cuadrilla</div>
        <div class="card stack">
          <select id="pf-team"><option value="">Ninguna, vengo a mirar</option>${s.equipos.map(t => `<option value="${esc(t.id)}" ${user.equipo === t.id ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>
          <button class="btn primary block" data-a="save-team">Guardar</button>
        </div>
        ${adminHtml()}
        ${sponsorCard()}
        <p class="tiny muted center" style="margin-top:14px">${creditos()} · versión ${esc(CONFIG.VERSION || '')}</p>`;
      return;
    }
    view.innerHTML = `
      <div class="section-title">Votación</div>${voteHtml()}
      <div class="section-title">Mi perfil</div>
      <div class="card stack">
        <label class="fld" for="pf-name">Nombre o mote</label>
        <input type="text" id="pf-name" maxlength="30" value="${esc(user.nombre)}">
        <label class="fld" for="pf-team">Mi cuadrilla</label>
        <select id="pf-team"><option value="">Ninguna, vengo a mirar</option>${s.equipos.map(t => `<option value="${esc(t.id)}" ${user.equipo === t.id ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>
        <label class="fld" for="pf-player">¿Juegas? ¿Quién eres?</label>
        <select id="pf-player"><option value="">No juego / no salgo en la lista</option>${s.equipos.map(t => `<optgroup label="${esc(t.nombre)}">${s.jugadores.filter(j => j.equipo === t.id).map(j => `<option value="${esc(j.id)}" ${user.jugador === j.id ? 'selected' : ''}>${esc(j.nombre)}${j.dorsal ? ' #' + esc(j.dorsal) : ''}</option>`).join('')}</optgroup>`).join('')}</select>
        <button class="btn primary block" data-a="save-profile">Guardar</button>
      </div>
      ${myPhotoCard()}
      <div class="section-title">Instalar la app</div>
      <div class="card small">
        ${installEvt ? `<button class="btn primary block" data-a="install" style="margin-bottom:10px">Instalar en este móvil</button>` : ''}
        ${isIOS
          ? 'En iPhone: abre este enlace en <b>Safari</b>, toca el botón <b>Compartir</b> (el cuadrado con la flecha) y elige <b>"Añadir a pantalla de inicio"</b>.'
          : 'En Android: en Chrome, toca el menú <b>⋮</b> y elige <b>"Instalar aplicación"</b> o <b>"Añadir a pantalla de inicio"</b>.<br><br>En iPhone: Safari › Compartir › "Añadir a pantalla de inicio".'}
      </div>
      ${adminHtml()}
      ${sponsorCard()}
      <p class="tiny muted center" style="margin-top:14px">${creditos()} · versión ${esc(CONFIG.VERSION || '')}</p>`;
  }

  // ---------- Hoja del partido ----------
  function showModal() {
    renderModal();
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    sheet.scrollTop = 0;
  }
  function openMatch(id) { modalMatch = id; modalTeam = null; admGoals = null; showModal(); }
  function openTeam(id) { modalTeam = id; modalMatch = null; showModal(); }
  function closeModal() {
    modalMatch = null;
    modalTeam = null;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  // ---------- Hoja del equipo (plantilla) ----------
  function renderTeamSheet() {
    const s = S();
    const t = team(modalTeam);
    if (!t) { closeModal(); return; }
    const gt = L.groupTable(s, t.grupo);
    const row = gt.rows.find(r => r.team === t.id);
    const goals = {};
    s.goles.forEach(g => { goals[g.jugador] = (goals[g.jugador] || 0) + 1; });
    const players = s.jugadores.filter(j => j.equipo === t.id);
    const matches = s.partidos.filter(m => { const tt = L.teamsOf(s, m); return tt.home === t.id || tt.away === t.id; });
    const hasCrest = Store.img('escudo:' + t.id);
    sheet.innerHTML = `<div class="grab"></div>
      <div class="sheet-head"><span class="muted small">Grupo ${esc(t.grupo)}${row && row.pj ? ` · ${row.pos}.º · ${row.pts} pts` : ''}</span><button class="icon-btn" data-a="close-modal" aria-label="Cerrar">✕</button></div>
      <div class="team-hero">${teamMark(t, 84)}<h3>${esc(t.nombre)}</h3>
        ${isAdmin() ? `<div class="row" style="justify-content:center"><label class="btn sm upl">${hasCrest ? 'Cambiar' : 'Subir'} escudo<input type="file" accept="image/*" hidden data-up-clave="escudo:${esc(t.id)}" data-up-kind="escudo"></label>${hasCrest ? `<button class="btn sm" data-a="img-del" data-clave="escudo:${esc(t.id)}">Quitar</button>` : ''}</div>` : ''}
      </div>
      ${!full() ? '' : `<div class="section-title">Plantilla</div>` + (players.length ? `<div class="squad">${players.map(j => `<div class="pl ${user.jugador === j.id ? 'me' : ''}">
        ${avatar(j, 64)}
        <div class="nm">${esc(j.nombre)}</div>
        <div class="tiny muted">${j.dorsal ? '#' + esc(j.dorsal) : '&nbsp;'}${goals[j.id] ? ` · ⚽ ${goals[j.id]}` : ''}</div>
        ${canEditPhoto(j) ? `<button class="link-btn" data-a="photo-edit" data-clave="jugador:${esc(j.id)}">${Store.img('jugador:' + j.id) ? 'Cambiar foto' : 'Subir foto'}</button>` : ''}
      </div>`).join('')}</div>` : `<p class="muted small">Todavía no hay jugadores apuntados.</p>`)}
      <div class="section-title">Partidos</div>
      ${matches.map(matchCard).join('')}`;
  }

  // Goleadores con caras: cada toque en un jugador le suma un gol; "−" se lo quita.
  const sumGoals = eq => Object.values((admGoals && admGoals.counts[eq]) || {}).reduce((a, b) => a + b, 0);
  function scorerGrids(home, away, nl, nv) {
    const grid = (eq, n) => {
      const c = admGoals.counts[eq] || {};
      const asg = sumGoals(eq);
      const players = S().jugadores.filter(j => j.equipo === eq);
      return `<div class="faces-team">${teamMark(team(eq), 16)}<span>${esc(team(eq).nombre)}</span><span class="spacer"></span>
          <span class="tiny ${asg > n ? 'warn' : 'muted'}">${asg} de ${n} ${n === 1 ? 'gol' : 'goles'}</span></div>
        <div class="faces-grid">${players.map(j => `<div class="face-wrap">
            <button type="button" class="face ${c[j.id] ? 'on' : ''}" data-a="adm-goal" data-team="${esc(eq)}" data-v="${esc(j.id)}">${avatar(j, 46)}${c[j.id] ? `<span class="cnt">${c[j.id]}</span>` : ''}<span class="fn">${esc(j.nombre)}</span></button>
            ${c[j.id] ? `<button type="button" class="minus" data-a="adm-goal-minus" data-team="${esc(eq)}" data-v="${esc(j.id)}" aria-label="Quitar un gol">−</button>` : ''}
          </div>`).join('') || '<p class="muted small">Sin jugadores apuntados.</p>'}</div>`;
    };
    return `<div class="tiny muted" style="margin-top:14px">Goleadores (opcional): toca la cara de quien marca, una vez por gol.</div>
      ${grid(home, nl)}${grid(away, nv)}`;
  }
  function rerenderScorers() {
    if (!full()) return;
    const m = S().partidos.find(p => p.id === modalMatch);
    const { home, away } = L.teamsOf(S(), m);
    const clamp = v => Math.max(0, Math.min(30, Number(v) || 0));
    $('#adm-scorers').innerHTML = scorerGrids(home, away, clamp($('#adm-gl').value), clamp($('#adm-gv').value));
  }

  function adminResult(m, home, away) {
    const s = S();
    if (!admGoals || admGoals.match !== m.id) {
      admGoals = { match: m.id, counts: { [home]: {}, [away]: {} } };
      s.goles.filter(g => g.partido === m.id).forEach(g => {
        const c = admGoals.counts[g.equipo] || (admGoals.counts[g.equipo] = {});
        c[g.jugador] = (c[g.jugador] || 0) + 1;
      });
    }
    const val = v => v === null ? '' : v;
    const nl = m.jugado ? m.gol_local : 0, nv = m.jugado ? m.gol_visitante : 0;
    return `<div class="admin-box" data-admin-form>
      <h4>Apuntar resultado</h4>
      <div class="score-edit">
        <div><div class="lab">${teamTag(home)}</div><input type="number" inputmode="numeric" min="0" max="99" id="adm-gl" data-a="adm-goals" value="${m.jugado ? m.gol_local : ''}" placeholder="0"></div>
        <span class="dash">-</span>
        <div><div class="lab">${teamTag(away)}</div><input type="number" inputmode="numeric" min="0" max="99" id="adm-gv" data-a="adm-goals" value="${m.jugado ? m.gol_visitante : ''}" placeholder="0"></div>
      </div>
      ${isKO(m) ? `<div class="tiny muted" style="margin-top:12px">Penaltis (solo si acaba en empate)</div>
      <div class="score-edit"><div><input type="number" inputmode="numeric" min="0" max="99" id="adm-pl" value="${val(m.pen_local)}"></div><span class="dash">-</span><div><input type="number" inputmode="numeric" min="0" max="99" id="adm-pv" value="${val(m.pen_visitante)}"></div></div>` : ''}
      <div id="adm-scorers">${full() ? scorerGrids(home, away, nl, nv) : ''}</div>
      <div class="row" style="margin-top:14px">
        <button class="btn primary" data-a="adm-save-result" data-id="${esc(m.id)}">Guardar resultado</button>
        ${m.jugado ? `<button class="btn danger" data-a="adm-clear-result" data-id="${esc(m.id)}">Borrar resultado</button>` : ''}
      </div>
    </div>`;
  }

  function renderModal() {
    if (modalTeam) return renderTeamSheet();
    const s = S();
    const m = s.partidos.find(p => p.id === modalMatch);
    if (!m) { closeModal(); return; }
    const { home, away } = L.teamsOf(s, m);
    const side = (id, code) => {
      const t = id && team(id);
      return t ? `<div class="side clickable" data-a="open-team" data-id="${esc(t.id)}">${teamMark(t, 48)}${esc(t.nombre)}</div>` : `<div class="side ph">${esc(L.slotLabel(s, code))}</div>`;
    };
    const sc = m.jugado ? `<div class="sc">${m.gol_local} - ${m.gol_visitante}</div>` : L.enJuego(s, m) ? `<div class="sc vs">${BALON}En juego</div>` : `<div class="sc vs">${esc(m.hora)}</div>`;
    const pens = m.jugado && isKO(m) && m.pen_local !== null && m.gol_local === m.gol_visitante ? `<p class="center muted small" style="margin:0">Penaltis ${m.pen_local} - ${m.pen_visitante}</p>` : '';

    let goalsHtml = '';
    if (m.jugado) {
      const list = eq => {
        const c = {};
        s.goles.filter(g => g.partido === m.id && g.equipo === eq).forEach(g => { c[g.jugador] = (c[g.jugador] || 0) + 1; });
        return Object.entries(c).map(([id, k]) => `<div class="goal">${avatar(player(id), 34)}<span>${esc(playerName(id))}${k > 1 ? ` <b>×${k}</b>` : ''}</span></div>`).join('') || '<span class="muted">—</span>';
      };
      goalsHtml = `<div class="scorers">${home ? `<div>${list(home)}</div>` : '<div></div>'}${away ? `<div>${list(away)}</div>` : '<div></div>'}</div>`;
    }

    let porra = '';
    const p = myPred(m.id);
    if (L.porraOpen(s, m)) {
      porra = user.nombre ? porraForm(m) : `<p class="small muted">Pon tu nombre en <a href="#mas" data-a="close-modal">Más › Mi perfil</a> para hacer la porra.</p>`;
    } else if (p) {
      const pp = L.porraPoints(s, p);
      porra = `<p class="small">Tu porra: <b>${esc(winnerName(p.ganador))}</b> · goleador <b>${esc(playerName(p.goleador))}</b>${pp ? ` → <b style="color:var(--gold)">${pp.pts} pts</b>` : ' (porra cerrada)'}</p>`;
    } else if (!home || !away) {
      porra = `<p class="small muted">La porra se abre cuando se sepa quién juega este partido.</p>`;
    } else {
      porra = `<p class="small muted">${m.jugado ? 'No hiciste porra en este partido.' : 'La porra de este partido ya está cerrada.'}</p>`;
    }

    sheet.innerHTML = `<div class="grab"></div>
      <div class="sheet-head"><span class="muted small">${esc(m.hora)} · ${esc(L.matchLabel(m))}</span><button class="icon-btn" data-a="close-modal" aria-label="Cerrar">✕</button></div>
      <div class="scoreboard">${side(home, m.local)}${sc}${side(away, m.visitante)}</div>
      ${pens}${full() ? `${goalsHtml}
      <div class="section-title">Tu porra</div>${porra}
      ${home && away ? `<div class="section-title">Lo que dice la peña</div>${crowdHtml(m)}` : ''}` : ''}
      ${isAdmin() && home && away ? adminResult(m, home, away) : ''}
      ${isAdmin() && (!home || !away) ? `<p class="tiny muted" style="margin-top:14px">Podrás apuntar el resultado cuando se sepa quién juega.</p>` : ''}`;
  }

  // ---------- Render general ----------
  function render(force = false) {
    const s = S();
    if (!s) {
      view.innerHTML = Store.error
        ? `<div class="loading">No se han podido cargar los datos.<br><br><button class="btn" data-a="refresh">Reintentar</button></div>`
        : LOADING;
      return;
    }
    const ae = document.activeElement;
    if (!force && ae && view.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) { pendingRender = true; return; }
    pendingRender = false;

    $('#fecha-top').textContent = fechaLarga(s.ajustes.fecha);
    const t = user.equipo && team(user.equipo);
    const meP = user.jugador && player(user.jugador);
    $('#me-chip').innerHTML = !user.listo ? '' : !full()
      ? (t ? `${teamMark(t, 18)}${esc(t.nombre)}` : '⚙️ Ajustes')
      : user.listo ? `${meP && Store.img('jugador:' + meP.id) ? avatar(meP, 22) : (t ? teamMark(t, 18) : '')}${esc(user.nombre || (t ? t.nombre : ''))}` : '';

    let banner = '';
    if (Store.mode === 'demo') banner = `<div class="banner">Modo prueba: los datos se guardan solo en este navegador.</div>`;
    if (Store.error) banner += `<div class="banner err">Sin conexión. Mostrando los últimos datos${Store.lastUpdate ? ' (' + hhmm(Store.lastUpdate) + ')' : ''}.</div>`;
    $('#banner').innerHTML = banner;

    // Quien entró con la app sencilla no puso su nombre, y en la porra hace falta.
    if (!user.listo || (full() && !user.nombre)) return renderOnboarding();
    $('#tabbar').classList.remove('hidden');
    const cur = tab();
    $$('#tabbar a').forEach(a => {
      a.classList.toggle('on', a.dataset.tab === cur);
      a.querySelector('.pill') && a.querySelector('.pill').remove();
    });
    const simple = !full();
    $$('#tabbar a').forEach(a => { a.style.display = simple && !['partidos', 'tablas'].includes(a.dataset.tab) ? 'none' : ''; });
    $('#tabbar a[data-tab=tablas] span').textContent = simple ? 'Clasificación' : 'Tablas';
    $('#tabbar').classList.toggle('two', simple);
    const pend = !simple && user.nombre ? s.partidos.filter(m => L.porraOpen(s, m) && !myPred(m.id)).length : 0;
    if (pend) $('#tabbar a[data-tab=porra]').insertAdjacentHTML('beforeend', `<span class="pill">${pend}</span>`);

    ({ inicio: renderInicio, partidos: renderPartidos, tablas: renderTablas, porra: renderPorra, mas: renderMas })[cur]();
  }

  // ---------- Acciones ----------

  const handlers = {
    'open-match': el => openMatch(el.dataset.id),
    'open-team': el => openTeam(el.dataset.id),
    'photo-edit': el => peOpen(el.dataset.clave),
    'pe-close': () => peClose(),
    'pe-shot': () => peShot(),
    'pe-flip': () => { pe.facing = pe.facing === 'user' ? 'environment' : 'user'; peCamera(); },
    'pe-retake': () => peCamera(),
    'pe-save': () => peSave(),
    'scroll-rank': () => { const r = $('#porra-ranking'); if (r) r.scrollIntoView({ behavior: 'smooth' }); },
    'img-del': el => {
      if (!confirm('¿Quitar esta imagen?')) return;
      run(() => Store.action('imagenBorrar', { clave: el.dataset.clave, dispositivo: user.dispositivo }, adminPin()), 'Imagen quitada');
    },
    'adm-limpiar': () => {
      if (!confirm('Se van a borrar TODOS los resultados, goles, porras y votos. No se puede deshacer. ¿Seguro?')) return;
      if (!confirm('¿De verdad? Última confirmación.')) return;
      drafts = {};
      run(() => Store.action('limpiar', {}, adminPin()), 'Datos borrados: el torneo empieza de cero');
    },
    'close-modal': () => closeModal(),
    'refresh': () => run(() => Store.refresh(), 'Actualizado'),
    'onb-team': el => {
      onbTeam = el.dataset.v;
      $$('.team-grid button').forEach(b => b.classList.toggle('on', b.dataset.v === onbTeam));
    },
    'onb-go': () => {
      const inp = $('#onb-name');
      const nombre = inp ? inp.value.trim() : user.nombre;
      if (inp && !nombre) { toast('Pon tu nombre o un mote', true); inp.focus(); return; }
      Object.assign(user, { nombre: nombre || '', equipo: onbTeam, listo: true });
      saveUser();
      location.hash = full() ? '#inicio' : '#partidos';
      render(true);
    },
    'pick-w': el => {
      const d = drafts[el.dataset.id] || (drafts[el.dataset.id] = { ganador: '', goleador: '' });
      d.ganador = el.dataset.v;
      const box = el.closest('[data-porra]');
      $$('.seg button', box).forEach(b => b.classList.toggle('on', b.dataset.v === d.ganador));
      $('[data-a=save-porra]', box).disabled = false;
    },
    'save-porra': el => {
      const id = el.dataset.id, d = drafts[id];
      if (!user.nombre) { toast('Pon tu nombre en Más › Mi perfil', true); return; }
      if (!d || !d.ganador) { toast('Elige quién gana', true); return; }
      run(() => Store.action('porra', { dispositivo: user.dispositivo, nombre: user.nombre, partido: id, ganador: d.ganador, goleador: d.goleador }), 'Porra guardada');
    },
    'save-team': () => {
      user.equipo = onbTeam = $('#pf-team').value;
      saveUser(); toast('Cuadrilla guardada'); render(true);
    },
    'adm-modo': el => {
      const v = el.dataset.v;
      if (v === S().ajustes.modo) return;
      if (!confirm(v === 'sencillo'
        ? '¿Pasar a la app sencilla? Desaparecen la porra, los jugadores, las fotos, los goleadores y el MVP (no se borra nada, solo se esconde).'
        : '¿Pasar a la app completa? Vuelven la porra, los jugadores, las fotos, los goleadores y el MVP.')) return;
      run(() => Store.action('ajuste', { clave: 'modo', valor: v }, adminPin()), v === 'sencillo' ? 'App sencilla activada' : 'App completa activada');
    },
    'save-profile': () => {
      const nombre = $('#pf-name').value.trim();
      if (!nombre) { toast('El nombre no puede quedar vacío', true); return; }
      const changed = nombre !== user.nombre;
      const jugador = $('#pf-player').value;
      const pj = jugador && player(jugador);
      // Si eliges quién eres, tu cuadrilla pasa a ser la de ese jugador.
      Object.assign(user, { nombre, jugador, equipo: pj ? pj.equipo : $('#pf-team').value });
      saveUser();
      const hasData = S().porras.some(p => p.dispositivo === user.dispositivo) || S().votos.some(v => v.dispositivo === user.dispositivo);
      if (changed && hasData) run(() => Store.action('nombre', { dispositivo: user.dispositivo, nombre }), 'Perfil guardado');
      else { toast('Perfil guardado'); render(true); }
    },
    'adm-goal': el => {
      const eq = el.dataset.team, j = el.dataset.v;
      const n = Math.max(0, Number($(eq === L.teamsOf(S(), S().partidos.find(p => p.id === modalMatch)).home ? '#adm-gl' : '#adm-gv').value) || 0);
      if (!n) { toast('Primero pon los goles de ese equipo en el marcador', true); return; }
      if (sumGoals(eq) >= n) { toast(`Ya están asignados los ${n} goles. Usa "−" para cambiar alguno.`, true); return; }
      const c = admGoals.counts[eq] || (admGoals.counts[eq] = {});
      c[j] = (c[j] || 0) + 1;
      rerenderScorers();
    },
    'adm-goal-minus': el => {
      const c = admGoals.counts[el.dataset.team] || {};
      const j = el.dataset.v;
      if (c[j] > 1) c[j]--; else delete c[j];
      rerenderScorers();
    },
    'pick-s': el => {
      const id = el.dataset.id;
      const d = drafts[id] || (drafts[id] = { ganador: '', goleador: '' });
      d.goleador = d.goleador === el.dataset.v ? '' : el.dataset.v;
      const box = el.closest('[data-picker]');
      $$('.face', box).forEach(b => b.classList.toggle('on', b.dataset.v === d.goleador));
    },
    'pick-mvp': el => {
      voteDraft = el.dataset.v;
      $$('[data-picker="mvp"] .face').forEach(b => b.classList.toggle('on', b.dataset.v === voteDraft));
    },
    'vote': () => {
      const j = voteDraft;
      if (!j) { toast('Toca la cara de un jugador', true); return; }
      run(() => Store.action('voto', { dispositivo: user.dispositivo, nombre: user.nombre, jugador: j }), 'Voto registrado');
    },
    'no-install': () => { localStorage.setItem('tin_noinstall', '1'); render(true); },
    'install': async () => {
      if (!installEvt) return;
      installEvt.prompt();
      await installEvt.userChoice;
      installEvt = null;
      render(true);
    },
    'admin-login': async () => {
      const p = $('#pin').value.trim();
      if (!p) return;
      const ok = await run(() => Store.action('login', {}, p));
      if (ok) { localStorage.setItem(PIN_KEY, p); toast('Modo organización activado'); render(true); }
    },
    'admin-logout': () => { localStorage.removeItem(PIN_KEY); render(true); toast('Has salido del modo organización'); },
    'adm-save-result': el => {
      const m = S().partidos.find(p => p.id === el.dataset.id);
      const { home, away } = L.teamsOf(S(), m);
      const gl = $('#adm-gl').value.trim(), gv = $('#adm-gv').value.trim();
      if (gl === '' || gv === '') { toast('Pon los goles de los dos equipos', true); return; }
      let pl = '', pv = '';
      if (isKO(m) && Number(gl) === Number(gv)) {
        pl = $('#adm-pl').value.trim(); pv = $('#adm-pv').value.trim();
        if (pl === '' || pv === '' || Number(pl) === Number(pv)) { toast('Empate en eliminatoria: pon el resultado de los penaltis', true); return; }
      }
      if (full() && (sumGoals(home) > Number(gl) || sumGoals(away) > Number(gv))) { toast('Hay más goleadores que goles en el marcador: quita alguno con "−"', true); return; }
      const goles = [];
      if (full()) [home, away].forEach(eq => Object.entries(admGoals.counts[eq] || {}).forEach(([j, n]) => {
        for (let i = 0; i < n; i++) goles.push({ equipo: eq, jugador: j });
      }));
      run(() => Store.action('resultado', { partido: m.id, gol_local: gl, gol_visitante: gv, pen_local: pl, pen_visitante: pv, goles }, adminPin()), 'Resultado guardado');
    },
    'adm-clear-result': el => {
      if (!confirm('¿Borrar el resultado y los goleadores de este partido?')) return;
      run(() => Store.action('borrarResultado', { partido: el.dataset.id }, adminPin()), 'Resultado borrado');
    },
    'adm-team': el => {
      const id = el.dataset.id;
      run(() => Store.action('equipo', { id, nombre: $('#tn-' + id).value, color: $('#tc-' + id).value }, adminPin()), 'Equipo guardado');
    },
    'adm-add-player': () => {
      const nombre = $('#np-name').value.trim();
      if (!nombre) { toast('Pon un nombre', true); return; }
      run(() => Store.action('jugadorNuevo', { equipo: admTeam, nombre, dorsal: $('#np-dorsal').value.trim() }, adminPin()), 'Jugador añadido')
        .then(() => { const det = $$('details.adm')[1]; if (det) det.open = true; });
    },
    'adm-lista': () => {
      const n = listaNueva().length;
      if (!n || !confirm(`¿Añadir ${n} ${n === 1 ? 'jugador' : 'jugadores'}? Puede tardar un par de minutos: no cierres la app.`)) return;
      run(cargarLista, 'Jugadores añadidos')
        .then(() => { const det = $$('details.adm')[1]; if (det) det.open = true; });
    },
    'adm-del-player': el => {
      if (!confirm('¿Quitar a ' + playerName(el.dataset.id) + '?')) return;
      run(() => Store.action('jugadorBorrar', { id: el.dataset.id }, adminPin()), 'Jugador quitado')
        .then(() => { const det = $$('details.adm')[1]; if (det) det.open = true; });
    },
    'adm-order': el => {
      const g = el.dataset.g;
      const ids = $$(`select[id^="ord-${g}-"]`).map(s => s.value);
      if (new Set(ids).size !== ids.length) { toast('Cada equipo tiene que salir una sola vez', true); return; }
      run(() => Store.action('ajuste', { clave: 'orden_' + g, valor: ids.join(',') }, adminPin()), 'Orden fijado');
    },
    'adm-order-clear': el => run(() => Store.action('ajuste', { clave: 'orden_' + el.dataset.g, valor: '' }, adminPin()), 'Orden automático'),
    'adm-vote': el => run(() => Store.action('ajuste', { clave: 'votacion', valor: el.dataset.v }, adminPin()), 'Votación actualizada'),
    'adm-torneo': () => run(cargarTorneo, 'Grupos y horario guardados'),
    'demo-live': () => run(() => Store.action('demoEnJuego', {}, adminPin()), '¡Rueda el balón! Míralo en Partidos'),
    'demo-sim': () => run(() => Store.action('demoSimular', {}, adminPin()), 'Partido simulado'),
    'demo-sim-groups': () => run(() => Store.action('demoSimular', { liguilla: true }, adminPin()), 'Fase de grupos simulada'),
    'demo-reset': () => {
      if (!confirm('¿Borrar todos los datos de prueba y empezar de cero?')) return;
      drafts = {};
      run(() => Store.action('demoReset', {}, adminPin()), 'Datos reiniciados');
    },
  };

  document.addEventListener('click', e => {
    if (e.target === modal) { closeModal(); return; }
    const el = e.target.closest('[data-a]');
    if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
    const h = handlers[el.dataset.a];
    if (!h) return;
    if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
    h(el);
  });

  document.addEventListener('change', e => {
    const el = e.target;
    const a = el.dataset && el.dataset.a;
    if (a === 'adm-team-sel') {
      admTeam = el.value;
      render(true);
      const det = $$('details.adm')[1]; if (det) det.open = true;
    } else if (a === 'adm-time') {
      if (el.value) run(() => Store.action('hora', { partido: el.dataset.id, hora: el.value }, adminPin()), 'Hora cambiada')
        .then(() => { const det = $$('details.adm')[2]; if (det) det.open = true; });
    } else if (a === 'adm-fecha') {
      if (el.value) run(() => Store.action('ajuste', { clave: 'fecha', valor: el.value }, adminPin()), 'Fecha cambiada');
    }
  });

  document.addEventListener('input', e => {
    if (e.target.dataset && e.target.dataset.a === 'adm-goals') rerenderScorers();
    if (e.target.id === 'np-lista') { admLista = e.target.value; $('#np-info').innerHTML = listaInfo(); }
  });

  document.addEventListener('focusout', () => {
    setTimeout(() => { if (pendingRender) render(); }, 50);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (peOpenNow()) peClose(); else if (modalMatch || modalTeam) closeModal();
  });

  // Botones de subir escudo/foto: son <label> con un <input type="file"> dentro.
  document.addEventListener('change', async e => {
    const inp = e.target;
    if (!inp.dataset || !inp.dataset.upClave) return;
    const f = inp.files && inp.files[0];
    const up = { clave: inp.dataset.upClave, kind: inp.dataset.upKind };
    inp.value = '';
    if (!f) return;
    let datos;
    try {
      toast('Preparando imagen…');
      datos = await prepareImage(f, up.kind);
    } catch (e) {
      toast(e.message || 'No se ha podido leer la imagen', true);
      return;
    }
    run(() => Store.action('imagen', { clave: up.clave, datos, dispositivo: user.dispositivo }, adminPin()),
      up.kind === 'escudo' ? 'Escudo guardado' : 'Foto guardada');
  });

  window.addEventListener('hashchange', () => { render(true); window.scrollTo(0, 0); });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (S()) render(); });
  window.addEventListener('appinstalled', () => { installEvt = null; if (S()) render(); });

  Store.subscribe(() => {
    render();
    // La hoja del partido solo se refresca sola si no se está escribiendo un resultado en ella.
    if ((modalMatch || modalTeam) && !sheet.querySelector('[data-admin-form]') && !sheet.contains(document.activeElement)) renderModal();
  });

  // ---------- Arranque ----------
  render();
  // Cada minuto se repinta para que las porras se cierren solas a la hora del partido.
  setInterval(() => { if (S() && document.visibilityState === 'visible' && !modalMatch && !modalTeam) render(); }, 60000);
  Store.init();
  if (Store.mode === 'remote') {
    setInterval(() => { if (document.visibilityState === 'visible') Store.refresh(); }, (CONFIG.REFRESH_SECONDS || 30) * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Store.refresh(); });
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // Al volver a la app se comprueba si hay versión nueva; si la hay, se recarga sola.
    const hadController = !!navigator.serviceWorker.controller;
    let reloadPending = false;
    const busy = () => modalMatch || modalTeam || (document.activeElement && document.activeElement.closest('input,textarea,select'));
    const reloadNow = () => { if (!busy()) location.reload(); else reloadPending = true; };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) reloadNow(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (reloadPending) { location.reload(); return; }
        reg.update().catch(() => {});
      });
    }).catch(() => {});
  }
})();
