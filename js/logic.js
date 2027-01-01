// Reglas del torneo: clasificación, desempates, cuadro final, porras y goleadores.
const Logic = (() => {
  const str = v => String(v ?? '').trim();
  const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);
  const yes = v => v === true || ['SI', 'SÍ', 'TRUE', 'VERDADERO', '1'].includes(str(v).toUpperCase());
  const pad = h => {
    const [a = '0', b = '0'] = str(h).split(':');
    return a.padStart(2, '0') + ':' + b.slice(0, 2).padStart(2, '0');
  };
  const okColor = c => /^#[0-9a-f]{3,8}$/i.test(str(c)) ? str(c) : '#8b9cad';

  // Convierte lo que llega de la Hoja de Google (o del modo prueba) a datos limpios.
  function normalize(raw) {
    raw = raw || {};
    const ajustes = {};
    const ra = raw.ajustes || [];
    if (Array.isArray(ra)) ra.forEach(a => { if (a && str(a.clave)) ajustes[str(a.clave)] = str(a.valor); });
    else Object.keys(ra).forEach(k => { ajustes[k] = str(ra[k]); });

    const s = {
      ajustes,
      equipos: (raw.equipos || []).filter(t => str(t.id)).map(t => ({
        id: str(t.id), nombre: str(t.nombre) || str(t.id), grupo: str(t.grupo).toUpperCase(), color: okColor(t.color),
      })),
      jugadores: (raw.jugadores || []).filter(p => str(p.id) && str(p.nombre)).map(p => ({
        id: str(p.id), equipo: str(p.equipo), nombre: str(p.nombre), dorsal: str(p.dorsal),
      })),
      partidos: (raw.partidos || []).filter(m => str(m.id)).map(m => {
        const gl = num(m.gol_local), gv = num(m.gol_visitante);
        return {
          id: str(m.id), fase: str(m.fase).toLowerCase() || 'grupo', grupo: str(m.grupo).toUpperCase(),
          hora: pad(m.hora), local: str(m.local), visitante: str(m.visitante), nombre: str(m.nombre),
          gol_local: gl, gol_visitante: gv, pen_local: num(m.pen_local), pen_visitante: num(m.pen_visitante),
          jugado: yes(m.jugado) && gl !== null && gv !== null,
        };
      }),
      goles: (raw.goles || []).map(g => ({ partido: str(g.partido), equipo: str(g.equipo), jugador: str(g.jugador) }))
        .filter(g => g.partido && g.jugador),
      porras: (raw.porras || []).map(p => ({
        dispositivo: str(p.dispositivo), nombre: str(p.nombre), partido: str(p.partido),
        ganador: str(p.ganador), goleador: str(p.goleador), fecha: str(p.fecha),
      })).filter(p => p.dispositivo && p.partido),
      votos: (raw.votos || []).map(v => ({ dispositivo: str(v.dispositivo), nombre: str(v.nombre), jugador: str(v.jugador) }))
        .filter(v => v.dispositivo && v.jugador),
      imagenes: (raw.imagenes || []).map(i => ({ clave: str(i.clave), fecha: str(i.fecha) })).filter(i => i.clave),
    };
    s.partidos.sort((a, b) => a.hora.localeCompare(b.hora));
    s.ajustes.fecha = parseFecha(s.ajustes.fecha) || '2027-01-02';
    s.ajustes.votacion = s.ajustes.votacion || 'cerrada';
    s.ajustes.modo = s.ajustes.modo === 'sencillo' ? 'sencillo' : 'completo';
    return s;
  }

  const liso = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const claveJugador = j => j.equipo + ':' + liso(j.nombre);

  // Lee una lista de jugadores pegada de WhatsApp, uno por línea. Una línea con el nombre de un equipo cambia de equipo.
  // Quita DNI, teléfonos, paréntesis y numeración: la app es pública y solo deben salir los nombres.
  function leerLista(texto, equipos, porDefecto) {
    const out = [], vistos = new Set();
    let equipo = porDefecto;
    String(texto || '').split(/\r?\n/).forEach(l => {
      l = l.replace(/\([^)]*\)?/g, ' ')
        .replace(/(^|[^a-z0-9])[xyz]?-?\d[\d.]{6,}\s*-?\s*([a-z](?![a-zà-ÿ]))?/gi, '$1 ')
        .replace(/^\s*(\d{1,2}\s*[.)-]|[-•*·])\s*/, '');
      const clave = liso(l.replace(/\b(lista|torneo|equipo|jugadores)\b/gi, ' '));
      if (!clave) return;
      const t = equipos.find(e => { const n = liso(e.nombre); return clave === n || (clave.length > 3 && n.startsWith(clave)); });
      if (t) { equipo = t.id; return; }
      if (/=/.test(l) || /^\s*(m[ií]ster|entrenador|preparador|delegado)/i.test(l)) return;
      const nombre = l.replace(/[:;,.\s–-]+$/, '').trim().replace(/\s+/g, ' ').split(' ')
        .map(p => /^(de|del|la|los|y)$/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ').slice(0, 30);
      const j = { equipo, nombre, clave: claveJugador({ equipo, nombre }) };
      if (!liso(nombre) || vistos.has(j.clave)) return;
      vistos.add(j.clave);
      out.push(j);
    });
    return out;
  }

  // Cambia de lado un marcador (para los partidos que se enseñan al revés que en la Hoja).
  const voltear = o => ({ ...o, gol_local: o.gol_visitante, gol_visitante: o.gol_local, pen_local: o.pen_visitante, pen_visitante: o.pen_local });

  // Pone los grupos y el horario de CONFIG.TORNEO donde la Hoja sigue con los de fábrica.
  // En s.sinGuardar queda lo que todavía falta por guardar en la Hoja.
  function conTorneo(s, T) {
    s.sinGuardar = { equipos: [], horas: [] };
    if (!T) return s;
    const horasViejas = s.partidos.filter(m => T.HORAS_VIEJAS[m.id] === m.hora).length > 1; // una suelta puede ser un cambio a mano
    // Con las semifinales ya jugadas, la hora de la Hoja manda: puede ser un retraso puesto ese día.
    const enSemis = s.partidos.some(m => m.fase === 'semifinal' && m.jugado);
    s.partidos.forEach(m => {
      const h = T.HORAS[m.id];
      const vieja = horasViejas && T.HORAS_VIEJAS[m.id] === m.hora;
      const antes = !enSemis && (T.HORAS_ANTES || {})[m.id] === m.hora;
      if (!h || h === m.hora || !(vieja || antes)) return;
      s.sinGuardar.horas.push(m.id);
      m.hora = h;
    });
    // Los jugadores de relleno ("Jugador 1 A2") no se enseñan: un equipo sin lista sale vacío.
    s.jugadores = s.jugadores.filter(j => !/^Jugador \d+ [AB]\d$/.test(j.nombre));
    T.EQUIPOS.forEach(e => {
      const t = s.equipos.find(x => x.id === e.id);
      if (!t || t.nombre !== 'Equipo ' + e.id) return;
      s.sinGuardar.equipos.push(e.id);
      t.nombre = e.nombre;
      if (e.color) t.color = e.color;
    });
    s.partidos = s.partidos.map(m => m.visitante && T.AL_REVES[m.id] === m.visitante
      ? { ...voltear(m), local: m.visitante, visitante: m.local, alReves: true } : m);
    const orden = id => { const i = T.EQUIPOS.findIndex(e => e.id === id); return i < 0 ? 99 : i; };
    s.equipos.sort((a, b) => orden(a.id) - orden(b.id));
    s.partidos.sort((a, b) => a.hora.localeCompare(b.hora));
    return s;
  }

  // Acepta "2027-01-02" o "2/1/2027" y devuelve "2027-01-02".
  function parseFecha(f) {
    f = str(f);
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(f);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(f);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  }

  function kickoffOf(fecha, hora) {
    const [y, mo, d] = (parseFecha(fecha) || '2027-01-02').split('-').map(Number);
    const [h, mi] = pad(hora).split(':').map(Number);
    return new Date(y, mo - 1, d, h, mi);
  }
  const kickoff = (s, m) => kickoffOf(s.ajustes.fecha, m.hora);

  const matchLabel = m => {
    if (m.nombre) return m.nombre;
    if (m.fase === 'grupo') return 'Grupo ' + m.grupo;
    return { semifinal: 'Semifinal', honra: 'El partido de la honra', final: 'Finalissima' }[m.fase] || m.fase;
  };

  // ---------- Clasificación ----------
  function buildTable(teamIds, matches) {
    const rows = {};
    teamIds.forEach(id => { rows[id] = { team: id, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 }; });
    matches.forEach(m => {
      if (!m.jugado || !rows[m.local] || !rows[m.visitante]) return;
      const h = rows[m.local], a = rows[m.visitante];
      h.pj++; a.pj++;
      h.gf += m.gol_local; h.gc += m.gol_visitante;
      a.gf += m.gol_visitante; a.gc += m.gol_local;
      if (m.gol_local > m.gol_visitante) { h.g++; a.p++; h.pts += 3; }
      else if (m.gol_local < m.gol_visitante) { a.g++; h.p++; a.pts += 3; }
      else { h.e++; a.e++; h.pts++; a.pts++; }
    });
    return Object.values(rows).map(r => ({ ...r, dg: r.gf - r.gc }));
  }

  // Orden: puntos, diferencia de goles, goles a favor y, si siguen empatados, enfrentamiento directo.
  // Si aun así no se deshace el empate, la fila queda marcada como "tied" (la organización decide).
  function sortWithTiebreak(rows, matches) {
    const cmp = (a, b) => b.pts - a.pts || b.dg - a.dg || b.gf - a.gf;
    const sorted = [...rows].sort(cmp);
    const out = [];
    let i = 0;
    while (i < sorted.length) {
      let j = i + 1;
      while (j < sorted.length && cmp(sorted[i], sorted[j]) === 0) j++;
      const cluster = sorted.slice(i, j);
      if (cluster.length === 1) {
        out.push({ ...cluster[0], tied: false });
      } else {
        const ids = cluster.map(r => r.team);
        const sub = buildTable(ids, matches.filter(m => ids.includes(m.local) && ids.includes(m.visitante)));
        const sm = Object.fromEntries(sub.map(r => [r.team, r]));
        cluster.sort((a, b) => cmp(sm[a.team], sm[b.team]));
        cluster.forEach((r, k) => {
          const prev = cluster[k - 1], next = cluster[k + 1];
          const tied = (prev && cmp(sm[prev.team], sm[r.team]) === 0) || (next && cmp(sm[r.team], sm[next.team]) === 0);
          out.push({ ...r, tied: !!tied });
        });
      }
      i = j;
    }
    return out;
  }

  function groupTable(s, g) {
    const teams = s.equipos.filter(t => t.grupo === g).map(t => t.id);
    const ms = s.partidos.filter(m => m.fase === 'grupo' && m.grupo === g);
    const played = ms.filter(m => m.jugado);
    let rows = sortWithTiebreak(buildTable(teams, played), played);
    const complete = ms.length > 0 && played.length === ms.length;
    let manual = false;
    const order = str(s.ajustes['orden_' + g]).split(',').map(x => x.trim()).filter(Boolean);
    if (complete && order.length === rows.length && rows.every(r => order.includes(r.team))) {
      rows = order.map(id => ({ ...rows.find(r => r.team === id), tied: false }));
      manual = true;
    }
    rows.forEach((r, i) => { r.pos = i + 1; });
    return { group: g, rows, complete, manual, unresolved: complete && rows.some(r => r.tied) };
  }

  const groups = s => [...new Set(s.equipos.map(t => t.grupo))].filter(Boolean).sort();

  // ---------- Cuadro final ----------
  // Un hueco puede ser un equipo ("A1"), una posición de grupo ("1A") o "Ganador SF1".
  function resolveSlot(s, code) {
    if (!code) return null;
    if (s.equipos.some(t => t.id === code)) return code;
    let r = /^([123])([A-Z])$/i.exec(code);
    if (r) {
      const t = groupTable(s, r[2].toUpperCase());
      const row = t.rows[Number(r[1]) - 1];
      return (t.complete && row && !row.tied) ? row.team : null;
    }
    r = /^Ganador\s+(\S+)$/i.exec(code);
    if (r) {
      const m = s.partidos.find(p => p.id === r[1]);
      if (!m) return null;
      const w = winnerOf(s, m);
      return (w && w !== 'X') ? w : null;
    }
    return null;
  }

  function slotLabel(s, code) {
    let r = /^([123])([A-Z])$/i.exec(code || '');
    if (r) return `${r[1]}.º Grupo ${r[2].toUpperCase()}`;
    r = /^Ganador\s+(\S+)$/i.exec(code || '');
    if (r) {
      const m = s.partidos.find(p => p.id === r[1]);
      return 'Ganador ' + (m ? matchLabel(m) : r[1]);
    }
    const t = s.equipos.find(t => t.id === code);
    return t ? t.nombre : (code || 'Por decidir');
  }

  const teamsOf = (s, m) => ({ home: resolveSlot(s, m.local), away: resolveSlot(s, m.visitante) });

  // Devuelve el id del ganador, "X" si es empate de grupo, o null si no se sabe.
  function winnerOf(s, m) {
    if (!m.jugado) return null;
    const { home, away } = teamsOf(s, m);
    if (m.gol_local > m.gol_visitante) return home;
    if (m.gol_local < m.gol_visitante) return away;
    if (m.fase === 'grupo') return 'X';
    if (m.pen_local !== null && m.pen_visitante !== null) {
      if (m.pen_local > m.pen_visitante) return home;
      if (m.pen_local < m.pen_visitante) return away;
    }
    return null;
  }

  // En juego: ha llegado su hora, no tiene resultado y todavía no ha empezado el siguiente partido.
  // Tope de 90 min, para que el último no se quede "en juego" si nadie apunta el resultado.
  function enJuego(s, m, now = Date.now()) {
    const { home, away } = teamsOf(s, m);
    const t = kickoff(s, m).getTime();
    if (!home || !away || m.jugado || now < t || now >= t + 90 * 60000) return false;
    return !s.partidos.some(o => { const k = kickoff(s, o).getTime(); return k > t && k <= now; });
  }

  // ---------- Porra ----------
  function porraOpen(s, m, now = Date.now()) {
    const { home, away } = teamsOf(s, m);
    return !!home && !!away && !m.jugado && now < kickoff(s, m).getTime();
  }

  // Máximo goleador del partido. 0-0 => "NADIE".
  function matchTopScorers(s, m) {
    if (!m.jugado) return { set: new Set(), known: false };
    if ((m.gol_local || 0) + (m.gol_visitante || 0) === 0) return { set: new Set(['NADIE']), known: true };
    const c = {};
    s.goles.filter(g => g.partido === m.id).forEach(g => { c[g.jugador] = (c[g.jugador] || 0) + 1; });
    const max = Math.max(0, ...Object.values(c));
    if (!max) return { set: new Set(), known: false };
    return { set: new Set(Object.keys(c).filter(k => c[k] === max)), known: true, max };
  }

  function porraPoints(s, p) {
    const m = s.partidos.find(x => x.id === p.partido);
    if (!m || !m.jugado) return null;
    const w = winnerOf(s, m);
    const okW = w !== null && p.ganador === w;
    const okS = !!p.goleador && matchTopScorers(s, m).set.has(p.goleador);
    return { okW, okS, pts: (okW ? CONFIG.PUNTOS_GANADOR : 0) + (okS ? CONFIG.PUNTOS_GOLEADOR : 0) };
  }

  function ranking(s) {
    const by = {};
    [...s.porras].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(p => {
      const r = by[p.dispositivo] || (by[p.dispositivo] = { dispositivo: p.dispositivo, nombre: p.nombre, pts: 0, okW: 0, okS: 0, jugadas: 0, total: 0 });
      if (p.nombre) r.nombre = p.nombre;
      r.total++;
      const pp = porraPoints(s, p);
      if (pp) { r.jugadas++; r.pts += pp.pts; r.okW += pp.okW ? 1 : 0; r.okS += pp.okS ? 1 : 0; }
    });
    const list = Object.values(by).sort((a, b) => b.pts - a.pts || (b.okW + b.okS) - (a.okW + a.okS) || a.nombre.localeCompare(b.nombre));
    let last = null, pos = 0;
    list.forEach((r, i) => { if (!last || r.pts !== last.pts) pos = i + 1; r.pos = pos; last = r; });
    return list;
  }

  function crowd(s, m) {
    const ps = s.porras.filter(p => p.partido === m.id);
    const w = {}, sc = {};
    ps.forEach(p => {
      if (p.ganador) w[p.ganador] = (w[p.ganador] || 0) + 1;
      if (p.goleador) sc[p.goleador] = (sc[p.goleador] || 0) + 1;
    });
    const scorers = Object.entries(sc).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { total: ps.length, winners: w, scorers };
  }

  // ---------- Goleadores y MVP ----------
  function pichichi(s) {
    const c = {};
    s.goles.forEach(g => { c[g.jugador] = (c[g.jugador] || 0) + 1; });
    return Object.entries(c)
      .map(([id, goles]) => ({ jugador: s.jugadores.find(j => j.id === id), goles }))
      .filter(r => r.jugador)
      .sort((a, b) => b.goles - a.goles || a.jugador.nombre.localeCompare(b.jugador.nombre));
  }

  function mvp(s) {
    const c = {};
    s.votos.forEach(v => { c[v.jugador] = (c[v.jugador] || 0) + 1; });
    return Object.entries(c)
      .map(([id, votos]) => ({ jugador: s.jugadores.find(j => j.id === id), votos }))
      .filter(r => r.jugador)
      .sort((a, b) => b.votos - a.votos);
  }

  return {
    normalize, conTorneo, leerLista, claveJugador, voltear, parseFecha, kickoffOf, kickoff, enJuego, matchLabel, groupTable, groups, resolveSlot, slotLabel,
    teamsOf, winnerOf, porraOpen, matchTopScorers, porraPoints, ranking, crowd, pichichi, mvp,
  };
})();
