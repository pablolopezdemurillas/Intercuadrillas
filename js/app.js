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
  const USER_KEY = 'tin_user', PIN_KEY = 'tin_pin';
  const newId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  let user = null;
  try { user = JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { user = null; }
  if (!user || !user.dispositivo) user = { dispositivo: newId(), nombre: '', equipo: '', listo: false };
  const saveUser = () => localStorage.setItem(USER_KEY, JSON.stringify(user));
  saveUser();

  const adminPin = () => localStorage.getItem(PIN_KEY) || '';
  const isAdmin = () => !!adminPin();

  let drafts = {};          // porras a medio rellenar, por partido
  let modalMatch = null;    // partido abierto en la hoja inferior
  let onbTeam = user.equipo || '';
  let admTeam = '';
  let pendingRender = false;
  let installEvt = null;

  // ---------- Utilidades ----------
  const team = id => S().equipos.find(t => t.id === id);
  const player = id => S().jugadores.find(j => j.id === id);
  const myPred = mid => S().porras.find(p => p.dispositivo === user.dispositivo && p.partido === mid);
  const tab = () => { const h = location.hash.replace('#', ''); return TABS.includes(h) ? h : 'inicio'; };

  function teamTag(id, code, cls = '') {
    const t = id && team(id);
    if (t) return `<span class="tteam ${cls}"><i class="dot" style="background:${esc(t.color)}"></i><span class="nm">${esc(t.nombre)}</span></span>`;
    return `<span class="tteam ph ${cls}"><span class="nm">${esc(L.slotLabel(S(), code))}</span></span>`;
  }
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
      if (modalMatch) renderModal();
    }
  }

  // ---------- Componentes ----------
  function matchCard(m) {
    const s = S();
    const { home, away } = L.teamsOf(s, m);
    const mine = user.equipo && (home === user.equipo || away === user.equipo);
    const special = m.fase === 'honra' || m.fase === 'final';
    let center = `<span class="score vs">vs</span>`;
    if (m.jugado) center = `<span class="score">${m.gol_local} - ${m.gol_visitante}</span>`;
    const pens = (m.jugado && isKO(m) && m.pen_local !== null && m.pen_visitante !== null && m.gol_local === m.gol_visitante)
      ? `<div class="pens">Penaltis ${m.pen_local} - ${m.pen_visitante}</div>` : '';
    let badge = '';
    const p = myPred(m.id);
    if (m.jugado && p) {
      const pp = L.porraPoints(s, p);
      badge = pp && pp.pts ? `<span class="badge pts">+${pp.pts} pts en tu porra</span>` : `<span class="badge zero">0 pts en tu porra</span>`;
    } else if (L.porraOpen(s, m)) {
      badge = p ? `<span class="badge ok">✓ Porra hecha</span>` : `<span class="badge go">¡Haz tu porra!</span>`;
    }
    return `<button class="match ${mine ? 'mine' : ''}" data-a="open-match" data-id="${esc(m.id)}">
      <div class="match-meta"><span>${esc(m.hora)}</span><span class="lbl ${special ? 'special' : ''}">${esc(L.matchLabel(m))}</span></div>
      <div class="match-row">${teamTag(home, m.local)}${center}${teamTag(away, m.visitante, 'right')}</div>
      ${pens}
      ${badge ? `<div class="match-foot">${badge}</div>` : ''}
    </button>`;
  }

  function porraForm(m) {
    const s = S();
    const { home, away } = L.teamsOf(s, m);
    const saved = myPred(m.id);
    const d = drafts[m.id] || (drafts[m.id] = { ganador: saved ? saved.ganador : '', goleador: saved ? saved.goleador : '' });
    const opts = isKO(m) ? [home, away] : [home, 'X', away];
    const btn = v => {
      const t = team(v);
      const label = v === 'X' ? 'Empate' : `<i class="dot" style="background:${esc(t.color)}"></i><span class="nm">${esc(t.nombre)}</span>`;
      return `<button type="button" class="${d.ganador === v ? 'on' : ''}" data-a="pick-w" data-id="${esc(m.id)}" data-v="${esc(v)}">${label}</button>`;
    };
    const optsFor = eq => s.jugadores.filter(j => j.equipo === eq)
      .map(j => `<option value="${esc(j.id)}" ${d.goleador === j.id ? 'selected' : ''}>${esc(j.nombre)}${j.dorsal ? ' (' + esc(j.dorsal) + ')' : ''}</option>`).join('');
    const changed = saved && (saved.ganador !== d.ganador || saved.goleador !== d.goleador);
    return `<div class="porra-box" data-porra="${esc(m.id)}">
      <div class="lbl">¿Quién gana?${isKO(m) ? ' <span class="tiny">(penaltis incluidos)</span>' : ''}</div>
      <div class="seg">${opts.map(btn).join('')}</div>
      <div class="lbl">¿Máximo goleador del partido?</div>
      <select data-a="pick-s" data-id="${esc(m.id)}">
        <option value="">— Elige jugador —</option>
        <optgroup label="${esc(team(home).nombre)}">${optsFor(home)}</optgroup>
        <optgroup label="${esc(team(away).nombre)}">${optsFor(away)}</optgroup>
        <option value="NADIE" ${d.goleador === 'NADIE' ? 'selected' : ''}>Nadie marca (0-0)</option>
      </select>
      <div class="row" style="margin-top:10px">
        <span class="porra-state ${saved && !changed ? 'ok' : ''}">${saved ? (changed ? 'Cambios sin guardar' : '✓ Guardada · puedes cambiarla hasta que empiece') : 'Sin guardar'}</span>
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
  function renderOnboarding() {
    const s = S();
    $('#tabbar').classList.add('hidden');
    view.innerHTML = `<div class="onb">
      <h2>¡Bienvenido al Torneo Intercuadrillas Navidad!</h2>
      <p class="muted">Horarios, resultados, clasificación y la porra. Dinos quién eres y cuál es tu cuadrilla.</p>
      <label class="fld" for="onb-name">Tu nombre o mote (sale en la clasificación de la porra)</label>
      <input type="text" id="onb-name" maxlength="30" placeholder="Ej.: El Pichichi de la Peña" value="${esc(user.nombre)}">
      <div class="section-title">Tu cuadrilla</div>
      <div class="team-grid">
        ${s.equipos.map(t => `<button data-a="onb-team" data-v="${esc(t.id)}" class="${onbTeam === t.id ? 'on' : ''}"><i class="dot" style="background:${esc(t.color)}"></i><span class="nm">${esc(t.nombre)}</span></button>`).join('')}
        <button class="wide ${onbTeam === '' ? 'on' : ''}" data-a="onb-team" data-v="">Ninguna, vengo a mirar</button>
      </div>
      <button class="btn primary block" style="margin-top:20px" data-a="onb-go">Entrar</button>
    </div>`;
  }

  function renderInicio() {
    const s = S();
    let h = '';
    const now = Date.now();
    const start = L.kickoffOf(s.ajustes.fecha, '00:00').getTime();
    const dias = Math.ceil((start - now) / 86400000);
    if (dias > 0) {
      h += `<div class="card hero"><div class="muted small">Faltan</div><div class="big">${dias} ${dias === 1 ? 'día' : 'días'}</div><div class="muted small">${esc(fechaLarga(s.ajustes.fecha))} · primer partido a las ${esc(s.partidos[0] ? s.partidos[0].hora : '')}</div></div>`;
    }

    const nextAll = s.partidos.find(m => !m.jugado);
    let myNext = null;
    if (user.equipo && team(user.equipo)) {
      const t = team(user.equipo);
      const gt = L.groupTable(s, t.grupo);
      const row = gt.rows.find(r => r.team === t.id);
      myNext = s.partidos.find(m => { const tt = L.teamsOf(s, m); return !m.jugado && (tt.home === t.id || tt.away === t.id); });
      const info = row && row.pj ? `Grupo ${esc(t.grupo)} · ${row.pos}.º · ${row.pts} pts` : `Grupo ${esc(t.grupo)}`;
      h += `<div class="section-title">Tu cuadrilla</div>
        <div class="card">
          <div class="row"><i class="dot" style="background:${esc(t.color)};width:14px;height:14px"></i><b style="font-size:18px">${esc(t.nombre)}</b><span class="spacer"></span>
          <span class="muted small">${info}</span></div>
        </div>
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

    h += `<p class="tiny muted center" style="margin-top:18px">${Store.lastUpdate ? 'Actualizado a las ' + hhmm(Store.lastUpdate) : ''} · <a href="#" data-a="refresh">Actualizar</a></p>`;
    view.innerHTML = h;
  }

  function renderPartidos() {
    const s = S();
    const manana = s.partidos.filter(m => m.fase === 'grupo');
    const tarde = s.partidos.filter(m => m.fase !== 'grupo');
    view.innerHTML = `
      <div class="section-title">Mañana · Fase de grupos</div>${manana.map(matchCard).join('')}
      <div class="section-title">Tarde · Fase final</div>${tarde.map(matchCard).join('')}
      <p class="tiny muted center">Partidos de 2 × 15 min con 5 min de descanso. Toca un partido para ver los goleadores y hacer tu porra.</p>`;
  }

  function groupHtml(g) {
    const s = S();
    const gt = L.groupTable(s, g);
    const rows = gt.rows.map(r => {
      const t = team(r.team);
      const cls = r.pos <= 2 ? 'q' : (r.pos === 3 ? 'h' : '');
      return `<tr class="${r.team === user.equipo ? 'me' : ''}">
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

  function renderTablas() {
    const s = S();
    const ko = s.partidos.filter(m => m.fase !== 'grupo');
    const pich = L.pichichi(s).slice(0, 15);
    let pos = 0, last = null;
    const pichHtml = pich.length ? `<ul class="rank-list">${pich.map((r, i) => {
      if (r.goles !== last) { pos = i + 1; last = r.goles; }
      const t = team(r.jugador.equipo);
      return `<li><span class="n ${pos <= 3 ? 'medal-' + pos : ''}">${pos}</span>
        <span class="who">${esc(r.jugador.nombre)}${r.jugador.dorsal ? ' <span class="muted small">#' + esc(r.jugador.dorsal) + '</span>' : ''}
        <div class="sub">${t ? teamTag(t.id) : ''}</div></span><span class="val">${r.goles}</span></li>`;
    }).join('')}</ul>` : `<p class="muted small" style="margin:0">Todavía no hay goles apuntados.</p>`;

    view.innerHTML = `
      ${L.groups(s).map(groupHtml).join('')}
      <div class="legend"><span><i style="background:#2fbf71"></i>Pasa a semifinales</span><span><i style="background:#f5c542"></i>Al partido de la honra</span></div>
      <p class="tiny muted">Desempate: puntos, diferencia de goles, goles a favor, enfrentamiento directo y, si sigue, penaltis o moneda.</p>
      <div class="section-title">Fase final</div>
      ${ko.map(matchCard).join('')}
      <div class="section-title">Máximos goleadores</div>
      <div class="card">${pichHtml}</div>`;
  }

  function renderPorra() {
    const s = S();
    const open = s.partidos.filter(m => L.porraOpen(s, m));
    const todo = open.filter(m => !myPred(m.id));
    const done = open.filter(m => myPred(m.id));
    const rk = L.ranking(s);
    const finished = s.partidos.filter(m => m.jugado && myPred(m.id)).reverse();

    const block = m => {
      const { home, away } = L.teamsOf(s, m);
      return `<div class="card">
        <div class="match-meta"><span>${esc(m.hora)}</span><span>${esc(L.matchLabel(m))}</span></div>
        <div class="match-row">${teamTag(home)}<span class="score vs">vs</span>${teamTag(away, null, 'right')}</div>
        ${porraForm(m)}
      </div>`;
    };

    let h = `<div class="card rules">Por cada partido: <b>${CONFIG.PUNTOS_GANADOR} pts</b> si aciertas quién gana (o el empate en la fase de grupos) y <b>${CONFIG.PUNTOS_GOLEADOR} pts</b> si aciertas el máximo goleador del partido. La porra se cierra cuando empieza el partido.</div>`;

    if (!user.nombre) {
      h += `<div class="card"><b>Pon tu nombre para jugar</b><p class="small muted">Ve a <a href="#mas">Más › Mi perfil</a>.</p></div>`;
    }

    h += `<div class="section-title">Pendientes<span class="tiny">${todo.length}</span></div>`;
    const quedan = s.partidos.some(m => !m.jugado);
    h += todo.length ? todo.map(block).join('')
      : `<p class="muted small">${!quedan ? 'El torneo ha terminado. ¡Mira quién ha ganado la porra!' : 'No tienes porras pendientes.' + (open.length ? '' : ' Las de la fase final se abren cuando se sepa quién juega.')}</p>`;

    if (done.length) h += `<div class="section-title">Ya hechas (aún puedes cambiarlas)</div>${done.map(block).join('')}`;

    h += `<div class="section-title">Clasificación · Mejor pronosticador</div>`;
    h += rk.length ? `<div class="card"><ul class="rank-list">${rk.map(r => `
        <li class="${r.dispositivo === user.dispositivo ? 'me' : ''}">
          <span class="n ${r.pos <= 3 ? 'medal-' + r.pos : ''}">${r.pos}</span>
          <span class="who">${esc(r.nombre || 'Anónimo')}<div class="sub">${r.okW} ganadores · ${r.okS} goleadores · ${r.jugadas} jugados</div></span>
          <span class="val">${r.pts}</span>
        </li>`).join('')}</ul></div>` : `<p class="muted small">Nadie ha hecho la porra todavía.</p>`;

    if (finished.length) {
      h += `<div class="section-title">Tus porras jugadas</div><div class="card"><ul class="rank-list">${finished.map(m => {
        const p = myPred(m.id), pp = L.porraPoints(s, p);
        return `<li><span class="who">${esc(L.matchLabel(m))} · ${m.gol_local}-${m.gol_visitante}
          <div class="sub">Dijiste: ${esc(winnerName(p.ganador))}${pp.okW ? ' ✓' : ''} · ${esc(playerName(p.goleador))}${pp.okS ? ' ✓' : ''}</div></span>
          <span class="val">${pp.pts}</span></li>`;
      }).join('')}</ul></div>`;
    }
    view.innerHTML = h;
  }

  function voteHtml() {
    const s = S();
    const st = s.ajustes.votacion;
    const res = L.mvp(s);
    const resHtml = res.length ? `<ul class="rank-list">${res.slice(0, 5).map((r, i) => `<li><span class="n ${i < 3 ? 'medal-' + (i + 1) : ''}">${i + 1}</span><span class="who">${esc(r.jugador.nombre)}<div class="sub">${team(r.jugador.equipo) ? esc(team(r.jugador.equipo).nombre) : ''}</div></span><span class="val">${r.votos}</span></li>`).join('')}</ul>` : `<p class="muted small">Sin votos todavía.</p>`;
    if (st === 'resultados') return `<div class="card"><b>🏆 MVP del torneo</b>${resHtml}</div>`;
    if (st !== 'abierta') return `<div class="card"><b>MVP del torneo</b><p class="small muted" style="margin:6px 0 0">La votación se abrirá al terminar la Finalissima.</p>${isAdmin() ? `<hr class="sep"><div class="tiny muted">Solo lo ve la organización:</div>${resHtml}` : ''}</div>`;
    const mine = s.votos.find(v => v.dispositivo === user.dispositivo);
    const opts = s.equipos.map(t => `<optgroup label="${esc(t.nombre)}">${s.jugadores.filter(j => j.equipo === t.id).map(j => `<option value="${esc(j.id)}" ${mine && mine.jugador === j.id ? 'selected' : ''}>${esc(j.nombre)}</option>`).join('')}</optgroup>`).join('');
    return `<div class="card"><b>Vota al MVP del torneo</b>
      <p class="small muted">Un voto por móvil. Puedes cambiarlo mientras esté abierta.</p>
      <select id="vote-sel"><option value="">— Elige jugador —</option>${opts}</select>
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
    const teamsHtml = s.equipos.map(t => `<div class="line-item">
        <input type="color" id="tc-${esc(t.id)}" value="${esc(t.color.length === 7 ? t.color : '#8b9cad')}">
        <input type="text" id="tn-${esc(t.id)}" value="${esc(t.nombre)}" maxlength="30" class="grow">
        <span class="tiny muted">${esc(t.id)}</span>
        <button class="btn sm" data-a="adm-team" data-id="${esc(t.id)}">Guardar</button></div>`).join('');
    const pl = s.jugadores.filter(j => j.equipo === admTeam);
    const playersHtml = `<select data-a="adm-team-sel">${s.equipos.map(t => `<option value="${esc(t.id)}" ${t.id === admTeam ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>
      <div style="margin-top:8px">${pl.map(j => `<div class="line-item"><span class="muted small" style="width:32px">${esc(j.dorsal ? '#' + j.dorsal : '')}</span><span class="grow">${esc(j.nombre)}</span><button class="icon-btn" title="Quitar" data-a="adm-del-player" data-id="${esc(j.id)}">✕</button></div>`).join('') || '<p class="muted small">Sin jugadores.</p>'}</div>
      <div class="row" style="margin-top:8px"><input type="text" id="np-name" placeholder="Nombre" maxlength="30" style="flex:3"><input type="text" id="np-dorsal" placeholder="Dorsal" maxlength="3" inputmode="numeric" style="flex:1"><button class="btn sm primary" data-a="adm-add-player">Añadir</button></div>`;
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
      <details class="adm"><summary>Equipos</summary><div class="in">${teamsHtml}</div></details>
      <details class="adm"><summary>Jugadores</summary><div class="in">${playersHtml}</div></details>
      <details class="adm"><summary>Horarios y fecha</summary><div class="in">
        <div class="line-item"><span class="grow small"><b>Fecha del torneo</b></span><input type="date" style="width:160px" value="${esc(s.ajustes.fecha)}" data-a="adm-fecha"></div>
        ${timesHtml}</div></details>
      <details class="adm"><summary>Desempates</summary><div class="in"><p class="small muted">Úsalo solo si hay un empate que no se deshace (tras penaltis o moneda).</p>${tieHtml}</div></details>
      <details class="adm"><summary>Votación MVP</summary><div class="in"><div class="seg">${vbtn('cerrada', 'Cerrada')}${vbtn('abierta', 'Abierta')}${vbtn('resultados', 'Resultados')}</div>
        <p class="tiny muted">"Resultados" cierra la votación y enseña el ganador a todo el mundo.</p></div></details>
      ${Store.mode === 'demo' ? `<details class="adm" open><summary>Herramientas de prueba</summary><div class="in stack">
        <p class="small muted" style="margin:0">Solo existen en modo prueba, para ver cómo se comporta la app.</p>
        <button class="btn block" data-a="demo-sim">Simular el siguiente partido</button>
        <button class="btn block" data-a="demo-sim-groups">Simular toda la fase de grupos</button>
        <button class="btn block danger" data-a="demo-reset">Reiniciar datos de prueba</button></div></details>` : ''}`;
  }

  function renderMas() {
    const s = S();
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    view.innerHTML = `
      <div class="section-title">Votación</div>${voteHtml()}
      <div class="section-title">Mi perfil</div>
      <div class="card stack">
        <label class="fld" for="pf-name">Nombre o mote</label>
        <input type="text" id="pf-name" maxlength="30" value="${esc(user.nombre)}">
        <label class="fld" for="pf-team">Mi cuadrilla</label>
        <select id="pf-team"><option value="">Ninguna, vengo a mirar</option>${s.equipos.map(t => `<option value="${esc(t.id)}" ${user.equipo === t.id ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>
        <button class="btn primary block" data-a="save-profile">Guardar</button>
      </div>
      <div class="section-title">Instalar la app</div>
      <div class="card small">
        ${installEvt ? `<button class="btn primary block" data-a="install" style="margin-bottom:10px">Instalar en este móvil</button>` : ''}
        ${isIOS
          ? 'En iPhone: abre este enlace en <b>Safari</b>, toca el botón <b>Compartir</b> (el cuadrado con la flecha) y elige <b>"Añadir a pantalla de inicio"</b>.'
          : 'En Android: en Chrome, toca el menú <b>⋮</b> y elige <b>"Instalar aplicación"</b> o <b>"Añadir a pantalla de inicio"</b>.<br><br>En iPhone: Safari › Compartir › "Añadir a pantalla de inicio".'}
      </div>
      ${adminHtml()}`;
  }

  // ---------- Hoja del partido ----------
  function openMatch(id) {
    modalMatch = id;
    renderModal();
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }
  function closeModal() {
    modalMatch = null;
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  function scorerSelects(m, home, away, nl, nv, picks) {
    const col = (eq, nGoals, list) => {
      const js = S().jugadores.filter(j => j.equipo === eq);
      let out = `<div><div class="tiny muted">${esc(team(eq).nombre)}</div>`;
      for (let i = 0; i < nGoals; i++) {
        const v = list[i] || '';
        out += `<select data-scorer="${esc(eq)}"><option value="">Gol ${i + 1}: sin asignar</option>${js.map(j => `<option value="${esc(j.id)}" ${v === j.id ? 'selected' : ''}>${esc(j.nombre)}${j.dorsal ? ' #' + esc(j.dorsal) : ''}</option>`).join('')}</select>`;
      }
      return out + '</div>';
    };
    return `<div class="tiny muted" style="margin-top:12px">Goleadores (opcional)</div><div class="scorer-sel">${col(home, nl, picks[home] || [])}${col(away, nv, picks[away] || [])}</div>`;
  }

  function adminResult(m, home, away) {
    const s = S();
    const picks = {};
    s.goles.filter(g => g.partido === m.id).forEach(g => { (picks[g.equipo] = picks[g.equipo] || []).push(g.jugador); });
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
      <div id="adm-scorers">${scorerSelects(m, home, away, nl, nv, picks)}</div>
      <div class="row" style="margin-top:14px">
        <button class="btn primary" data-a="adm-save-result" data-id="${esc(m.id)}">Guardar resultado</button>
        ${m.jugado ? `<button class="btn danger" data-a="adm-clear-result" data-id="${esc(m.id)}">Borrar resultado</button>` : ''}
      </div>
    </div>`;
  }

  function renderModal() {
    const s = S();
    const m = s.partidos.find(p => p.id === modalMatch);
    if (!m) { closeModal(); return; }
    const { home, away } = L.teamsOf(s, m);
    const side = (id, code) => {
      const t = id && team(id);
      return t ? `<div class="side"><i class="dot" style="background:${esc(t.color)}"></i>${esc(t.nombre)}</div>` : `<div class="side ph">${esc(L.slotLabel(s, code))}</div>`;
    };
    const sc = m.jugado ? `<div class="sc">${m.gol_local} - ${m.gol_visitante}</div>` : `<div class="sc vs">${esc(m.hora)}</div>`;
    const pens = m.jugado && isKO(m) && m.pen_local !== null && m.gol_local === m.gol_visitante ? `<p class="center muted small" style="margin:0">Penaltis ${m.pen_local} - ${m.pen_visitante}</p>` : '';

    let goalsHtml = '';
    if (m.jugado) {
      const list = eq => {
        const c = {};
        s.goles.filter(g => g.partido === m.id && g.equipo === eq).forEach(g => { c[g.jugador] = (c[g.jugador] || 0) + 1; });
        return Object.entries(c).map(([id, k]) => `⚽ ${esc(playerName(id))}${k > 1 ? ' ×' + k : ''}`).join('<br>') || '<span class="muted">—</span>';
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
      ${pens}${goalsHtml}
      <div class="section-title">Tu porra</div>${porra}
      ${home && away ? `<div class="section-title">Lo que dice la peña</div>${crowdHtml(m)}` : ''}
      ${isAdmin() && home && away ? adminResult(m, home, away) : ''}
      ${isAdmin() && (!home || !away) ? `<p class="tiny muted" style="margin-top:14px">Podrás apuntar el resultado cuando se sepa quién juega.</p>` : ''}`;
  }

  // ---------- Render general ----------
  function render(force = false) {
    const s = S();
    if (!s) {
      view.innerHTML = Store.error
        ? `<div class="loading">No se han podido cargar los datos.<br><br><button class="btn" data-a="refresh">Reintentar</button></div>`
        : `<div class="loading">Cargando…</div>`;
      return;
    }
    const ae = document.activeElement;
    if (!force && ae && view.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) { pendingRender = true; return; }
    pendingRender = false;

    $('#fecha-top').textContent = fechaLarga(s.ajustes.fecha);
    const t = user.equipo && team(user.equipo);
    $('#me-chip').innerHTML = user.listo ? (t ? `<i class="dot" style="background:${esc(t.color)}"></i>${esc(user.nombre || t.nombre)}` : esc(user.nombre || '')) : '';

    let banner = '';
    if (Store.mode === 'demo') banner = `<div class="banner">Modo prueba: los datos se guardan solo en este navegador.</div>`;
    if (Store.error) banner += `<div class="banner err">Sin conexión. Mostrando los últimos datos${Store.lastUpdate ? ' (' + hhmm(Store.lastUpdate) + ')' : ''}.</div>`;
    $('#banner').innerHTML = banner;

    if (!user.listo) return renderOnboarding();
    $('#tabbar').classList.remove('hidden');
    const cur = tab();
    $$('#tabbar a').forEach(a => {
      a.classList.toggle('on', a.dataset.tab === cur);
      a.querySelector('.pill') && a.querySelector('.pill').remove();
    });
    const pend = user.nombre ? s.partidos.filter(m => L.porraOpen(s, m) && !myPred(m.id)).length : 0;
    if (pend) $('#tabbar a[data-tab=porra]').insertAdjacentHTML('beforeend', `<span class="pill">${pend}</span>`);

    ({ inicio: renderInicio, partidos: renderPartidos, tablas: renderTablas, porra: renderPorra, mas: renderMas })[cur]();
  }

  // ---------- Acciones ----------
  function readScorerPicks() {
    const picks = {};
    $$('#adm-scorers select[data-scorer]').forEach(sel => { (picks[sel.dataset.scorer] = picks[sel.dataset.scorer] || []).push(sel.value); });
    return picks;
  }

  const handlers = {
    'open-match': el => openMatch(el.dataset.id),
    'close-modal': () => closeModal(),
    'refresh': () => run(() => Store.refresh(), 'Actualizado'),
    'onb-team': el => {
      onbTeam = el.dataset.v;
      $$('.team-grid button').forEach(b => b.classList.toggle('on', b.dataset.v === onbTeam));
    },
    'onb-go': () => {
      const nombre = $('#onb-name').value.trim();
      if (!nombre) { toast('Pon tu nombre o un mote', true); $('#onb-name').focus(); return; }
      Object.assign(user, { nombre, equipo: onbTeam, listo: true });
      saveUser();
      location.hash = '#inicio';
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
    'save-profile': () => {
      const nombre = $('#pf-name').value.trim();
      if (!nombre) { toast('El nombre no puede quedar vacío', true); return; }
      const changed = nombre !== user.nombre;
      Object.assign(user, { nombre, equipo: $('#pf-team').value });
      saveUser();
      const hasData = S().porras.some(p => p.dispositivo === user.dispositivo) || S().votos.some(v => v.dispositivo === user.dispositivo);
      if (changed && hasData) run(() => Store.action('nombre', { dispositivo: user.dispositivo, nombre }), 'Perfil guardado');
      else { toast('Perfil guardado'); render(true); }
    },
    'vote': () => {
      const j = $('#vote-sel').value;
      if (!j) { toast('Elige un jugador', true); return; }
      run(() => Store.action('voto', { dispositivo: user.dispositivo, nombre: user.nombre, jugador: j }), 'Voto registrado');
    },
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
      const picks = readScorerPicks();
      const goles = [];
      [home, away].forEach(eq => (picks[eq] || []).forEach(j => { if (j) goles.push({ equipo: eq, jugador: j }); }));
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
    if (a === 'pick-s') {
      const d = drafts[el.dataset.id] || (drafts[el.dataset.id] = { ganador: '', goleador: '' });
      d.goleador = el.value;
    } else if (a === 'adm-team-sel') {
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
    if (e.target.dataset && e.target.dataset.a === 'adm-goals') {
      const m = S().partidos.find(p => p.id === modalMatch);
      const { home, away } = L.teamsOf(S(), m);
      const clamp = v => Math.max(0, Math.min(20, Number(v) || 0));
      $('#adm-scorers').innerHTML = scorerSelects(m, home, away, clamp($('#adm-gl').value), clamp($('#adm-gv').value), readScorerPicks());
    }
  });

  document.addEventListener('focusout', () => {
    setTimeout(() => { if (pendingRender) render(); }, 50);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalMatch) closeModal(); });

  window.addEventListener('hashchange', () => { render(true); window.scrollTo(0, 0); });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });

  Store.subscribe(() => {
    render();
    // La hoja del partido solo se refresca sola si no se está escribiendo un resultado en ella.
    if (modalMatch && !sheet.querySelector('[data-admin-form]') && !sheet.contains(document.activeElement)) renderModal();
  });

  // ---------- Arranque ----------
  render();
  Store.init();
  if (Store.mode === 'remote') {
    setInterval(() => { if (document.visibilityState === 'visible') Store.refresh(); }, (CONFIG.REFRESH_SECONDS || 30) * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Store.refresh(); });
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
