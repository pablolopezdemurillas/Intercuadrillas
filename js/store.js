// Acceso a los datos. Dos modos:
//  - remoto: lee y escribe en la Hoja de Google a través del script (CONFIG.API_URL).
//  - prueba: lo mismo pero guardado en este navegador, para probar sin montar nada.

// "Servidor" del modo prueba. Aplica las mismas reglas que el script de Google (google/Code.gs).
const DemoServer = (() => {
  const txt = (v, max = 60) => String(v ?? '').replace(/^[=+\-@]+/, '').trim().slice(0, max);
  const n = v => {
    if (v === '' || v === null || v === undefined) return '';
    const x = Math.floor(Number(v));
    if (isNaN(x) || x < 0 || x > 99) throw new Error('Número no válido');
    return String(x);
  };

  function apply(db, accion, d, pin) {
    const admin = () => { if (String(pin ?? '') !== String(CONFIG.DEMO_PIN)) throw new Error('PIN incorrecto'); };
    const aj = k => (db.ajustes.find(a => a.clave === k) || {}).valor || '';
    const setAj = (k, v) => {
      const a = db.ajustes.find(a => a.clave === k);
      if (a) a.valor = v; else db.ajustes.push({ clave: k, valor: v });
    };
    const partido = id => {
      const m = db.partidos.find(p => p.id === id);
      if (!m) throw new Error('Ese partido no existe');
      return m;
    };
    const jugado = m => ['SI', 'SÍ', 'TRUE', '1'].includes(String(m.jugado).toUpperCase());

    switch (accion) {
      case 'porra': {
        const m = partido(d.partido);
        const disp = txt(d.dispositivo, 64);
        if (!disp) throw new Error('Falta el dispositivo');
        if (jugado(m)) throw new Error('Este partido ya se ha jugado');
        if (Date.now() >= Logic.kickoffOf(aj('fecha'), m.hora).getTime()) throw new Error('La porra de este partido ya está cerrada');
        const row = { dispositivo: disp, nombre: txt(d.nombre, 30), partido: m.id, ganador: txt(d.ganador, 20), goleador: txt(d.goleador, 20), fecha: new Date().toISOString() };
        const i = db.porras.findIndex(p => p.dispositivo === disp && p.partido === m.id);
        if (i >= 0) db.porras[i] = row; else db.porras.push(row);
        break;
      }
      case 'nombre': {
        const disp = txt(d.dispositivo, 64), nom = txt(d.nombre, 30);
        db.porras.forEach(p => { if (p.dispositivo === disp) p.nombre = nom; });
        db.votos.forEach(v => { if (v.dispositivo === disp) v.nombre = nom; });
        break;
      }
      case 'voto': {
        if (aj('votacion') !== 'abierta') throw new Error('La votación no está abierta');
        const disp = txt(d.dispositivo, 64);
        if (!disp) throw new Error('Falta el dispositivo');
        if (!db.jugadores.some(j => j.id === d.jugador)) throw new Error('Ese jugador no existe');
        const row = { dispositivo: disp, nombre: txt(d.nombre, 30), jugador: d.jugador, fecha: new Date().toISOString() };
        const i = db.votos.findIndex(v => v.dispositivo === disp);
        if (i >= 0) db.votos[i] = row; else db.votos.push(row);
        break;
      }
      case 'login': admin(); break;
      case 'resultado': {
        admin();
        const m = partido(d.partido);
        m.gol_local = n(d.gol_local); m.gol_visitante = n(d.gol_visitante);
        m.pen_local = n(d.pen_local); m.pen_visitante = n(d.pen_visitante);
        if (m.gol_local === '' || m.gol_visitante === '') throw new Error('Faltan los goles');
        m.jugado = 'SI';
        db.goles = db.goles.filter(g => g.partido !== m.id);
        (d.goles || []).forEach(g => db.goles.push({ partido: m.id, equipo: txt(g.equipo, 20), jugador: txt(g.jugador, 20) }));
        break;
      }
      case 'borrarResultado': {
        admin();
        const m = partido(d.partido);
        Object.assign(m, { gol_local: '', gol_visitante: '', pen_local: '', pen_visitante: '', jugado: '' });
        db.goles = db.goles.filter(g => g.partido !== m.id);
        break;
      }
      case 'equipo': {
        admin();
        const t = db.equipos.find(t => t.id === d.id);
        if (!t) throw new Error('Ese equipo no existe');
        t.nombre = txt(d.nombre, 30) || t.id;
        if (/^#[0-9a-f]{6}$/i.test(d.color || '')) t.color = d.color;
        break;
      }
      case 'jugadorNuevo': {
        admin();
        if (!db.equipos.some(t => t.id === d.equipo)) throw new Error('Ese equipo no existe');
        const nombre = txt(d.nombre, 30);
        if (!nombre) throw new Error('Pon un nombre');
        db.jugadores.push({ id: 'J' + Date.now().toString(36), equipo: d.equipo, nombre, dorsal: txt(d.dorsal, 3) });
        break;
      }
      case 'jugadorBorrar': {
        admin();
        db.jugadores = db.jugadores.filter(j => j.id !== d.id);
        db.imagenes = (db.imagenes || []).filter(i => i.clave !== 'jugador:' + d.id);
        break;
      }
      case 'imagen': {
        const clave = String(d.clave || ''), datos = String(d.datos || ''), disp = txt(d.dispositivo, 64);
        const m = /^(escudo|jugador):([\w-]+)$/.exec(clave);
        if (!m) throw new Error('Imagen no válida');
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(datos)) throw new Error('Formato de imagen no válido');
        if (datos.length > 48000) throw new Error('La imagen es demasiado grande');
        db.imagenes = db.imagenes || [];
        const ya = db.imagenes.find(i => i.clave === clave);
        if (m[1] === 'escudo') {
          admin();
          if (!db.equipos.some(t => t.id === m[2])) throw new Error('Ese equipo no existe');
        } else {
          if (!db.jugadores.some(j => j.id === m[2])) throw new Error('Ese jugador no existe');
          if (ya && ya.dispositivo !== disp) {
            try { admin(); } catch (e) { throw new Error('Esta foto la subió otro móvil: pídele el cambio a la organización'); }
          }
        }
        const row = { clave, datos, dispositivo: ya ? ya.dispositivo : disp, fecha: new Date().toISOString() };
        if (ya) Object.assign(ya, row); else db.imagenes.push(row);
        break;
      }
      case 'imagenBorrar': {
        db.imagenes = db.imagenes || [];
        const ya = db.imagenes.find(i => i.clave === d.clave);
        if (!ya) break;
        if (!(String(d.clave).startsWith('jugador:') && ya.dispositivo === txt(d.dispositivo, 64))) admin();
        db.imagenes = db.imagenes.filter(i => i.clave !== d.clave);
        break;
      }
      case 'limpiar': {
        admin();
        db.partidos.forEach(m => Object.assign(m, { gol_local: '', gol_visitante: '', pen_local: '', pen_visitante: '', jugado: '' }));
        db.goles = []; db.porras = []; db.votos = [];
        setAj('votacion', 'cerrada'); setAj('orden_A', ''); setAj('orden_B', '');
        break;
      }
      case 'hora': {
        admin();
        const m = partido(d.partido);
        if (!/^\d{1,2}:\d{2}$/.test(d.hora || '')) throw new Error('Hora no válida');
        m.hora = d.hora;
        break;
      }
      case 'ajuste': {
        admin();
        const permitidos = ['fecha', 'votacion', 'orden_A', 'orden_B', 'modo'];
        if (!permitidos.includes(d.clave)) throw new Error('Ajuste no válido');
        setAj(d.clave, txt(d.valor, 40));
        break;
      }

      // ----- Solo en modo prueba -----
      case 'demoReset': {
        admin();
        const fresh = buildDemoState();
        Object.keys(db).forEach(k => delete db[k]);
        Object.assign(db, fresh);
        break;
      }
      case 'demoEnJuego': {
        // Mueve la fecha a hoy y las horas para que el siguiente partido haya empezado hace 5 minutos.
        admin();
        const s = Logic.normalize(db);
        const i = s.partidos.findIndex(p => !p.jugado && Logic.teamsOf(s, p).home && Logic.teamsOf(s, p).away);
        if (i < 0) throw new Error('No quedan partidos por jugar');
        const n = new Date(), dos = x => String(x).padStart(2, '0');
        const base = Math.max(0, n.getHours() * 60 + n.getMinutes() - 5);
        const antes = i ? Math.min(50, Math.floor(base / i)) : 0;
        const quedan = s.partidos.length - 1 - i;
        const despues = quedan ? Math.min(50, Math.floor((1439 - base) / quedan)) : 0;
        s.partidos.forEach((p, k) => {
          const t = base + (k - i) * (k < i ? antes : despues);
          partido(p.id).hora = dos(Math.floor(t / 60)) + ':' + dos(t % 60);
        });
        setAj('fecha', n.getFullYear() + '-' + dos(n.getMonth() + 1) + '-' + dos(n.getDate()));
        break;
      }
      case 'demoSimular': {
        admin();
        const cuantos = d.liguilla ? 99 : 1;
        let hechos = 0;
        for (let k = 0; k < cuantos; k++) {
          const s = Logic.normalize(db);
          const m = s.partidos.find(p => !p.jugado && (!d.liguilla || p.fase === 'grupo') && Logic.teamsOf(s, p).home && Logic.teamsOf(s, p).away);
          if (!m) break;
          simulate(db, s, m, pin);
          hechos++;
        }
        if (!hechos) throw new Error('No hay partidos que simular (¿falta deshacer algún empate?)');
        break;
      }
      default:
        throw new Error('Acción desconocida: ' + accion);
    }
  }

  function simulate(db, s, m, pin) {
    const { home, away } = Logic.teamsOf(s, m);
    // Los pronosticadores inventados también apuestan en la fase final.
    DEMO_FAKE_USERS.forEach(u => {
      if (!db.porras.some(p => p.dispositivo === u.dispositivo && p.partido === m.id)) {
        db.porras.push(demoFakePick(u, m.id, home, away, db.jugadores, m.fase === 'grupo'));
      }
    });
    const r = () => [0, 0, 1, 1, 1, 2, 2, 3, 4][Math.floor(Math.random() * 9)];
    const gl = r(), gv = r();
    let pl = '', pv = '';
    if (m.fase !== 'grupo' && gl === gv) { pl = 4; pv = Math.random() < .5 ? 3 : 5; }
    const goles = [];
    const pick = eq => {
      const js = db.jugadores.filter(j => j.equipo === eq);
      return js[Math.floor(Math.random() * js.length)];
    };
    for (let i = 0; i < gl; i++) { const j = pick(home); if (j) goles.push({ equipo: home, jugador: j.id }); }
    for (let i = 0; i < gv; i++) { const j = pick(away); if (j) goles.push({ equipo: away, jugador: j.id }); }
    apply(db, 'resultado', { partido: m.id, gol_local: gl, gol_visitante: gv, pen_local: pl, pen_visitante: pv, goles }, pin);
  }

  return { apply };
})();

const Store = (() => {
  const mode = (window.CONFIG && CONFIG.API_URL && !/[?&]demo\b/.test(location.search)) ? 'remote' : 'demo';
  const LS_CACHE = 'tin_cache_v1';
  const LS_DEMO = 'tin_demo_v1';
  const LS_IMG = 'tin_img_v1';
  let state = null, lastJson = '', lastUpdate = null, error = null;
  let imgs = {};          // clave -> data URL
  let syncing = false;
  const subs = [];
  const emit = () => subs.forEach(f => f());

  // ----- Escudos y fotos -----
  // En remoto, el estado solo trae "clave + fecha" de cada imagen; las fotos se bajan aparte una vez
  // y se guardan en el móvil, así el refresco de cada 30 s sigue siendo ligero.
  function loadImgCache() {
    try { return JSON.parse(localStorage.getItem(LS_IMG) || '{}') || {}; } catch (e) { return {}; }
  }
  function useImgCache(cache) {
    imgs = {};
    Object.keys(cache).forEach(k => { imgs[k] = cache[k].datos; });
  }
  async function syncImages() {
    if (mode !== 'remote' || !state || syncing) return;
    syncing = true;
    try {
      const cache = loadImgCache();
      const wanted = new Map(state.imagenes.map(i => [i.clave, i.fecha]));
      let changed = false;
      Object.keys(cache).forEach(k => { if (!wanted.has(k)) { delete cache[k]; changed = true; } });
      const need = [...wanted.keys()].filter(k => !cache[k] || cache[k].fecha !== wanted.get(k));
      for (let i = 0; i < need.length; i += 20) {
        const chunk = need.slice(i, i + 20);
        const r = await fetch(CONFIG.API_URL + '?accion=imagenes&claves=' + encodeURIComponent(chunk.join(',')) + '&t=' + Date.now(), { cache: 'no-store' });
        const j = await r.json();
        if (!j.ok) break;
        (j.imagenes || []).forEach(im => { cache[im.clave] = { fecha: im.fecha, datos: im.datos }; changed = true; });
      }
      if (changed) {
        try { localStorage.setItem(LS_IMG, JSON.stringify(cache)); } catch (e) { /* sin espacio: se quedan en memoria */ }
        useImgCache(cache);
        emit();
      }
    } catch (e) {
      /* sin conexión: se reintentará en el siguiente refresco */
    } finally {
      syncing = false;
    }
  }

  function demoDb() {
    let db = null;
    try { db = JSON.parse(localStorage.getItem(LS_DEMO) || 'null'); } catch (e) { db = null; }
    if (!db) { db = buildDemoState(); localStorage.setItem(LS_DEMO, JSON.stringify(db)); }
    return db;
  }

  // El modo prueba va por libre: ahí las horas y los nombres se cambian para simular.
  const leer = raw => Logic.conTorneo(Logic.normalize(raw), mode === 'remote' ? CONFIG.TORNEO : null);

  function setRaw(raw) {
    const json = JSON.stringify(raw);
    const changed = json !== lastJson;
    lastJson = json;
    state = leer(raw);
    lastUpdate = new Date();
    error = null;
    if (mode === 'remote') {
      try { localStorage.setItem(LS_CACHE, JSON.stringify({ t: Date.now(), raw })); } catch (e) { /* sin espacio */ }
      syncImages();
    } else {
      imgs = {};
      (raw.imagenes || []).forEach(i => { if (i.datos) imgs[i.clave] = i.datos; });
    }
    return changed;
  }

  async function refresh() {
    try {
      if (mode === 'demo') {
        setRaw(demoDb());
      } else {
        const r = await fetch(CONFIG.API_URL + '?t=' + Date.now(), { cache: 'no-store' });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || 'Error del servidor');
        if (!setRaw(j.estado)) return; // nada nuevo
      }
    } catch (e) {
      error = e;
    }
    emit();
  }

  function init() {
    if (mode === 'remote') {
      try {
        const c = JSON.parse(localStorage.getItem(LS_CACHE) || 'null');
        if (c && c.raw) { state = leer(c.raw); lastUpdate = new Date(c.t); }
      } catch (e) { /* caché rota */ }
      useImgCache(loadImgCache());
    }
    return refresh();
  }

  async function action(accion, datos = {}, pin) {
    if (mode === 'demo') {
      const db = demoDb();
      DemoServer.apply(db, accion, datos, pin);
      localStorage.setItem(LS_DEMO, JSON.stringify(db));
      setRaw(db);
      return { ok: true };
    }
    // La Hoja guarda el marcador en su propio orden de local y visitante.
    if (accion === 'resultado' && state && state.partidos.some(m => m.id === datos.partido && m.alReves)) datos = Logic.voltear(datos);
    let j;
    for (let intento = 0; intento < 3; intento++) {
      const r = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // evita la comprobación CORS previa
        body: JSON.stringify({ accion, datos, pin }),
      });
      j = await r.json();
      // Si el servidor estaba ocupado no ha guardado nada: se reintenta solo.
      if (j.ok || !/mucha gente/i.test(j.error || '')) break;
      await new Promise(res => setTimeout(res, 1500 + Math.random() * 1500));
    }
    if (!j.ok) throw new Error(j.error || 'Error del servidor');
    if (j.estado) setRaw(j.estado);
    return j;
  }

  return {
    mode, init, refresh, action,
    img: clave => imgs[clave] || null,
    subscribe: f => subs.push(f),
    get state() { return state; },
    get error() { return error; },
    get lastUpdate() { return lastUpdate; },
  };
})();
