/**
 * Torneo Intercuadrillas Navidad · "servidor" gratuito sobre una Hoja de Google.
 *
 * Cómo se monta (detalle en INSTRUCCIONES.md):
 *  1. Crea una Hoja de Google vacía > Extensiones > Apps Script y pega este archivo.
 *  2. Cambia PIN_ORGANIZACION (abajo) por el PIN que quieras.
 *  3. Ejecuta la función "preparar" una vez (crea las pestañas y los datos de ejemplo).
 *  4. Implementar > Nueva implementación > Aplicación web.
 *     Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario.
 *  5. Copia la URL que termina en /exec y pégala en js/config.js (API_URL).
 *
 * Las pestañas se pueden editar a mano en la hoja si alguna vez hace falta corregir algo.
 */

const PIN_ORGANIZACION = 'CAMBIA-ESTE-PIN';

const HOJAS = {
  Ajustes:   ['clave', 'valor'],
  Equipos:   ['id', 'nombre', 'grupo', 'color'],
  Jugadores: ['id', 'equipo', 'nombre', 'dorsal'],
  Partidos:  ['id', 'fase', 'grupo', 'hora', 'local', 'visitante', 'nombre', 'gol_local', 'gol_visitante', 'pen_local', 'pen_visitante', 'jugado'],
  Goles:     ['partido', 'equipo', 'jugador'],
  Porras:    ['dispositivo', 'nombre', 'partido', 'ganador', 'goleador', 'fecha'],
  Votos:     ['dispositivo', 'nombre', 'jugador', 'fecha'],
  Imagenes:  ['clave', 'datos', 'dispositivo', 'fecha'],
};

const MAX_IMAGEN = 48000; // una celda de Google admite 50.000 caracteres

// ---------------------------------------------------------------- web

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.accion === 'imagenes') {
    const claves = String(p.claves || '').split(',').filter(Boolean);
    const filas = tabla_('Imagenes').filas.filter(f => !claves.length || claves.indexOf(f.clave) >= 0);
    return json_({ ok: true, imagenes: filas.map(f => ({ clave: f.clave, datos: f.datos, fecha: f.fecha })) });
  }
  return json_({ ok: true, estado: leerEstado_(false) });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'Petición no válida' });
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return json_({ ok: false, error: 'Hay mucha gente a la vez, prueba otra vez' });
  }
  try {
    ejecutar_(String(req.accion || ''), req.datos || {}, req.pin);
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove('estado');
    return json_({ ok: true, estado: leerEstado_(true) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------- lectura

function leerEstado_(fresco) {
  const cache = CacheService.getScriptCache();
  if (!fresco) {
    const c = cache.get('estado');
    if (c) return JSON.parse(c);
  }
  const estado = {
    ajustes: tabla_('Ajustes').filas,
    equipos: tabla_('Equipos').filas,
    jugadores: tabla_('Jugadores').filas,
    partidos: tabla_('Partidos').filas,
    goles: tabla_('Goles').filas,
    porras: tabla_('Porras').filas,
    votos: tabla_('Votos').filas,
    imagenes: indiceImagenes_(), // solo clave y fecha: las fotos se piden aparte y el móvil las guarda
  };
  try { cache.put('estado', JSON.stringify(estado), 10); } catch (err) { /* demasiado grande: sin caché */ }
  return estado;
}

function hoja_(nombre) {
  const ss = SpreadsheetApp.getActive();
  let hoja = ss.getSheetByName(nombre);
  if (!hoja && nombre === 'Imagenes') { // pestaña nueva: se crea sola la primera vez
    hoja = ss.insertSheet(nombre);
    hoja.getRange(1, 1, 200, HOJAS[nombre].length).setNumberFormat('@');
    hoja.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]).setFontWeight('bold');
    hoja.setFrozenRows(1);
  }
  if (!hoja) throw new Error('Falta la pestaña ' + nombre + ' (ejecuta "preparar")');
  return hoja;
}

function indiceImagenes_() {
  const hoja = hoja_('Imagenes');
  const n = hoja.getLastRow() - 1;
  if (n < 1) return [];
  const claves = hoja.getRange(2, 1, n, 1).getDisplayValues();
  const fechas = hoja.getRange(2, 4, n, 1).getDisplayValues();
  return claves.map((c, i) => ({ clave: String(c[0]).trim(), fecha: String(fechas[i][0]).trim() })).filter(x => x.clave);
}

function tabla_(nombre) {
  const hoja = hoja_(nombre);
  const datos = hoja.getDataRange().getDisplayValues();
  const cab = (datos.shift() || []).map(h => String(h).trim());
  const filas = datos
    .map((fila, i) => {
      const o = { _fila: i + 2 };
      cab.forEach((h, k) => { if (h) o[h] = String(fila[k]).trim(); });
      return o;
    })
    .filter(o => cab.some(h => h && o[h] !== ''));
  return { hoja, cab, filas };
}

// ---------------------------------------------------------------- escritura

function texto_(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/^[=+\-@]+/, '').trim().slice(0, max || 60);
}

function numero_(v) {
  if (v === '' || v === null || v === undefined) return '';
  const x = Math.floor(Number(v));
  if (isNaN(x) || x < 0 || x > 99) throw new Error('Número no válido');
  return String(x);
}

function escribir_(t, fila, obj) {
  const valores = t.cab.map(h => (obj[h] === undefined ? '' : String(obj[h])));
  t.hoja.getRange(fila, 1, 1, t.cab.length).setValues([valores]);
}

function anadir_(t, obj) {
  const fila = t.hoja.getLastRow() + 1;
  t.hoja.getRange(fila, 1, 1, t.cab.length).setNumberFormat('@');
  escribir_(t, fila, obj);
}

function actualizar_(t, fila, cambios) {
  const actual = {};
  t.cab.forEach(h => { actual[h] = fila[h]; });
  Object.keys(cambios).forEach(k => { actual[k] = cambios[k]; });
  escribir_(t, fila._fila, actual);
}

function borrarFilas_(t, condicion) {
  t.filas.filter(condicion).map(f => f._fila).sort((a, b) => b - a).forEach(n => t.hoja.deleteRow(n));
}

function ajuste_(clave) {
  const f = tabla_('Ajustes').filas.find(a => a.clave === clave);
  return f ? f.valor : '';
}

function inicio_(partido) {
  let fecha = ajuste_('fecha') || '2027-01-02';
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(fecha);
  if (m) fecha = m[3] + '-' + m[2] + '-' + m[1];
  const f = fecha.split('-').map(Number);
  const h = String(partido.hora).split(':').map(Number);
  return new Date(f[0], f[1] - 1, f[2], h[0], h[1] || 0); // zona horaria del script: Europe/Madrid
}

function esAdmin_(pin) {
  if (PIN_ORGANIZACION === 'CAMBIA-ESTE-PIN') throw new Error('Falta poner el PIN en el script');
  if (String(pin || '') !== PIN_ORGANIZACION) throw new Error('PIN incorrecto');
}

function jugado_(m) {
  return ['SI', 'SÍ', 'TRUE', 'VERDADERO', '1'].indexOf(String(m.jugado).toUpperCase()) >= 0;
}

function ejecutar_(accion, d, pin) {
  switch (accion) {
    case 'porra': {
      const t = tabla_('Partidos');
      const m = t.filas.find(p => p.id === d.partido);
      if (!m) throw new Error('Ese partido no existe');
      const disp = texto_(d.dispositivo, 64);
      if (!disp) throw new Error('Falta el dispositivo');
      if (jugado_(m)) throw new Error('Este partido ya se ha jugado');
      if (new Date() >= inicio_(m)) throw new Error('La porra de este partido ya está cerrada');
      const porras = tabla_('Porras');
      const fila = { dispositivo: disp, nombre: texto_(d.nombre, 30), partido: m.id, ganador: texto_(d.ganador, 20), goleador: texto_(d.goleador, 20), fecha: new Date().toISOString() };
      const ya = porras.filas.find(p => p.dispositivo === disp && p.partido === m.id);
      if (ya) actualizar_(porras, ya, fila); else anadir_(porras, fila);
      return;
    }
    case 'nombre': {
      const disp = texto_(d.dispositivo, 64), nom = texto_(d.nombre, 30);
      ['Porras', 'Votos'].forEach(n => {
        const t = tabla_(n);
        t.filas.filter(f => f.dispositivo === disp).forEach(f => actualizar_(t, f, { nombre: nom }));
      });
      return;
    }
    case 'voto': {
      if (ajuste_('votacion') !== 'abierta') throw new Error('La votación no está abierta');
      const disp = texto_(d.dispositivo, 64);
      if (!disp) throw new Error('Falta el dispositivo');
      if (!tabla_('Jugadores').filas.some(j => j.id === d.jugador)) throw new Error('Ese jugador no existe');
      const votos = tabla_('Votos');
      const fila = { dispositivo: disp, nombre: texto_(d.nombre, 30), jugador: texto_(d.jugador, 20), fecha: new Date().toISOString() };
      const ya = votos.filas.find(v => v.dispositivo === disp);
      if (ya) actualizar_(votos, ya, fila); else anadir_(votos, fila);
      return;
    }
    case 'login':
      esAdmin_(pin);
      return;
    case 'resultado': {
      esAdmin_(pin);
      const t = tabla_('Partidos');
      const m = t.filas.find(p => p.id === d.partido);
      if (!m) throw new Error('Ese partido no existe');
      const cambios = {
        gol_local: numero_(d.gol_local), gol_visitante: numero_(d.gol_visitante),
        pen_local: numero_(d.pen_local), pen_visitante: numero_(d.pen_visitante), jugado: 'SI',
      };
      if (cambios.gol_local === '' || cambios.gol_visitante === '') throw new Error('Faltan los goles');
      actualizar_(t, m, cambios);
      const goles = tabla_('Goles');
      borrarFilas_(goles, g => g.partido === m.id);
      (d.goles || []).forEach(g => anadir_(goles, { partido: m.id, equipo: texto_(g.equipo, 20), jugador: texto_(g.jugador, 20) }));
      return;
    }
    case 'borrarResultado': {
      esAdmin_(pin);
      const t = tabla_('Partidos');
      const m = t.filas.find(p => p.id === d.partido);
      if (!m) throw new Error('Ese partido no existe');
      actualizar_(t, m, { gol_local: '', gol_visitante: '', pen_local: '', pen_visitante: '', jugado: '' });
      borrarFilas_(tabla_('Goles'), g => g.partido === m.id);
      return;
    }
    case 'equipo': {
      esAdmin_(pin);
      const t = tabla_('Equipos');
      const e = t.filas.find(x => x.id === d.id);
      if (!e) throw new Error('Ese equipo no existe');
      const cambios = { nombre: texto_(d.nombre, 30) || e.id };
      if (/^#[0-9a-f]{6}$/i.test(d.color || '')) cambios.color = d.color;
      actualizar_(t, e, cambios);
      return;
    }
    case 'jugadorNuevo': {
      esAdmin_(pin);
      if (!tabla_('Equipos').filas.some(x => x.id === d.equipo)) throw new Error('Ese equipo no existe');
      const nombre = texto_(d.nombre, 30);
      if (!nombre) throw new Error('Pon un nombre');
      anadir_(tabla_('Jugadores'), { id: 'J' + Date.now().toString(36), equipo: d.equipo, nombre: nombre, dorsal: texto_(d.dorsal, 3) });
      return;
    }
    case 'jugadorBorrar': {
      esAdmin_(pin);
      borrarFilas_(tabla_('Jugadores'), j => j.id === d.id);
      borrarFilas_(tabla_('Imagenes'), f => f.clave === 'jugador:' + d.id);
      return;
    }
    case 'hora': {
      esAdmin_(pin);
      if (!/^\d{1,2}:\d{2}$/.test(d.hora || '')) throw new Error('Hora no válida');
      const t = tabla_('Partidos');
      const m = t.filas.find(p => p.id === d.partido);
      if (!m) throw new Error('Ese partido no existe');
      actualizar_(t, m, { hora: d.hora });
      return;
    }
    case 'ajuste': {
      esAdmin_(pin);
      if (['fecha', 'votacion', 'orden_A', 'orden_B', 'modo'].indexOf(d.clave) < 0) throw new Error('Ajuste no válido');
      if (d.clave === 'modo' && ['completo', 'sencillo'].indexOf(d.valor) < 0) throw new Error('Modo no válido');
      const t = tabla_('Ajustes');
      const a = t.filas.find(x => x.clave === d.clave);
      if (a) actualizar_(t, a, { valor: texto_(d.valor, 40) }); else anadir_(t, { clave: d.clave, valor: texto_(d.valor, 40) });
      return;
    }
    case 'imagen': {
      const clave = String(d.clave || '');
      const datos = String(d.datos || '');
      const disp = texto_(d.dispositivo, 64);
      const m = /^(escudo|jugador):([\w-]+)$/.exec(clave);
      if (!m) throw new Error('Imagen no válida');
      if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(datos)) throw new Error('Formato de imagen no válido');
      if (datos.length > MAX_IMAGEN) throw new Error('La imagen es demasiado grande');
      const t = tabla_('Imagenes');
      const ya = t.filas.find(f => f.clave === clave);
      if (m[1] === 'escudo') {
        esAdmin_(pin);
        if (!tabla_('Equipos').filas.some(x => x.id === m[2])) throw new Error('Ese equipo no existe');
      } else {
        if (!tabla_('Jugadores').filas.some(j => j.id === m[2])) throw new Error('Ese jugador no existe');
        // Cada uno puede poner su propia foto; cambiar la de otro solo lo puede hacer la organización.
        if (ya && ya.dispositivo !== disp) {
          try { esAdmin_(pin); } catch (err) { throw new Error('Esta foto la subió otro móvil: pídele el cambio a la organización'); }
        }
      }
      const fila = { clave: clave, datos: datos, dispositivo: ya ? ya.dispositivo : disp, fecha: new Date().toISOString() };
      if (ya) actualizar_(t, ya, fila); else anadir_(t, fila);
      return;
    }
    case 'imagenBorrar': {
      const t = tabla_('Imagenes');
      const ya = t.filas.find(f => f.clave === d.clave);
      if (!ya) return;
      if (!(String(d.clave).indexOf('jugador:') === 0 && ya.dispositivo === texto_(d.dispositivo, 64))) esAdmin_(pin);
      borrarFilas_(t, f => f.clave === d.clave);
      return;
    }
    case 'limpiar': {
      // Deja el torneo como recién empezado: sin resultados, goles, porras ni votos. Equipos, jugadores y fotos se quedan.
      esAdmin_(pin);
      const t = tabla_('Partidos');
      t.filas.forEach(m => {
        if (m.gol_local !== '' || m.gol_visitante !== '' || m.pen_local !== '' || m.pen_visitante !== '' || m.jugado !== '') {
          actualizar_(t, m, { gol_local: '', gol_visitante: '', pen_local: '', pen_visitante: '', jugado: '' });
        }
      });
      ['Goles', 'Porras', 'Votos'].forEach(n => {
        const h = hoja_(n);
        if (h.getLastRow() > 1) h.getRange(2, 1, h.getLastRow() - 1, HOJAS[n].length).clearContent();
      });
      const a = tabla_('Ajustes');
      a.filas.forEach(f => {
        if (f.clave === 'votacion') actualizar_(a, f, { valor: 'cerrada' });
        if (f.clave === 'orden_A' || f.clave === 'orden_B') actualizar_(a, f, { valor: '' });
      });
      return;
    }
    default:
      throw new Error('Acción desconocida: ' + accion);
  }
}

// ---------------------------------------------------------------- preparación

/** Ejecútala una vez desde el editor. Crea lo que falte; no borra nada que ya exista. */
function preparar() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach(nombre => {
    let hoja = ss.getSheetByName(nombre);
    if (!hoja) hoja = ss.insertSheet(nombre);
    hoja.getRange(1, 1, Math.max(hoja.getMaxRows(), 200), HOJAS[nombre].length).setNumberFormat('@');
    if (hoja.getLastRow() === 0) {
      hoja.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]).setFontWeight('bold');
      hoja.setFrozenRows(1);
    }
  });
  const sobrante = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (sobrante && ss.getSheets().length > 1) ss.deleteSheet(sobrante);

  const llenar = (nombre, filas) => {
    const hoja = ss.getSheetByName(nombre);
    if (hoja.getLastRow() > 1) return; // ya tiene datos
    const cab = HOJAS[nombre];
    hoja.getRange(2, 1, filas.length, cab.length).setValues(filas.map(f => cab.map(h => (f[h] === undefined ? '' : String(f[h])))));
  };

  llenar('Ajustes', [
    { clave: 'fecha', valor: '2027-01-02' },
    { clave: 'votacion', valor: 'cerrada' },
    { clave: 'orden_A', valor: '' },
    { clave: 'orden_B', valor: '' },
  ]);
  llenar('Equipos', [
    { id: 'A1', nombre: 'Equipo A1', grupo: 'A', color: '#ef6b62' },
    { id: 'A2', nombre: 'Equipo A2', grupo: 'A', color: '#4ea1f3' },
    { id: 'A3', nombre: 'Equipo A3', grupo: 'A', color: '#f5c542' },
    { id: 'B1', nombre: 'Equipo B1', grupo: 'B', color: '#2fbf71' },
    { id: 'B2', nombre: 'Equipo B2', grupo: 'B', color: '#b07cf0' },
    { id: 'B3', nombre: 'Equipo B3', grupo: 'B', color: '#f39a4e' },
  ]);
  const jugadores = [];
  ['A1', 'A2', 'A3', 'B1', 'B2', 'B3'].forEach(eq => {
    for (let i = 1; i <= 6; i++) jugadores.push({ id: eq + '-' + i, equipo: eq, nombre: 'Jugador ' + i + ' ' + eq, dorsal: i });
  });
  llenar('Jugadores', jugadores);
  const P = (id, fase, grupo, hora, local, visitante, nombre) => ({ id: id, fase: fase, grupo: grupo, hora: hora, local: local, visitante: visitante, nombre: nombre || '' });
  llenar('Partidos', [
    P('G1', 'grupo', 'A', '10:00', 'A1', 'A2'),
    P('G2', 'grupo', 'B', '10:40', 'B1', 'B2'),
    P('G3', 'grupo', 'A', '11:20', 'A1', 'A3'),
    P('G4', 'grupo', 'B', '12:00', 'B1', 'B3'),
    P('G5', 'grupo', 'A', '12:40', 'A2', 'A3'),
    P('G6', 'grupo', 'B', '13:20', 'B2', 'B3'),
    P('SF1', 'semifinal', '', '18:00', '1A', '2B', 'Semifinal 1'),
    P('SF2', 'semifinal', '', '18:40', '2A', '1B', 'Semifinal 2'),
    P('HON', 'honra', '', '19:20', '3A', '3B', 'El partido de la honra'),
    P('FIN', 'final', '', '20:00', 'Ganador SF1', 'Ganador SF2', 'Finalissima'),
  ]);
}
