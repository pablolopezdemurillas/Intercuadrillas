// Datos de ejemplo para la prueba funcional (equipos A1–B3 y jugadores inventados).
// Tienen la misma forma que las pestañas de la Hoja de Google.
function buildDemoState() {
  const equipos = [
    { id: 'A1', nombre: 'Equipo A1', grupo: 'A', color: '#ef6b62' },
    { id: 'A2', nombre: 'Equipo A2', grupo: 'A', color: '#4ea1f3' },
    { id: 'A3', nombre: 'Equipo A3', grupo: 'A', color: '#f5c542' },
    { id: 'B1', nombre: 'Equipo B1', grupo: 'B', color: '#2fbf71' },
    { id: 'B2', nombre: 'Equipo B2', grupo: 'B', color: '#b07cf0' },
    { id: 'B3', nombre: 'Equipo B3', grupo: 'B', color: '#f39a4e' },
  ];

  const nombres = {
    A1: ['Iker', 'Unai', 'Asier', 'Jon', 'Ander', 'Gorka'],
    A2: ['Xabi', 'Aitor', 'Josu', 'Koldo', 'Peio', 'Julen'],
    A3: ['Eneko', 'Imanol', 'Oier', 'Ibai', 'Mikel', 'Iñigo'],
    B1: ['Beñat', 'Gaizka', 'Andoni', 'Txema', 'Patxi', 'Joseba'],
    B2: ['Luismi', 'Rubén', 'Dani', 'Sergio', 'Álvaro', 'Jorge'],
    B3: ['Hugo', 'Marcos', 'Adri', 'Nacho', 'Raúl', 'Edu'],
  };
  const dorsales = ['1', '4', '7', '9', '10', '11'];
  const jugadores = [];
  Object.keys(nombres).forEach(eq => nombres[eq].forEach((n, i) => {
    jugadores.push({ id: `${eq}-${i + 1}`, equipo: eq, nombre: n, dorsal: dorsales[i] });
  }));

  const P = (id, fase, grupo, hora, local, visitante, nombre = '') => ({
    id, fase, grupo, hora, local, visitante, nombre,
    gol_local: '', gol_visitante: '', pen_local: '', pen_visitante: '', jugado: '',
  });
  const partidos = [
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
  ];

  const ajustes = [
    { clave: 'fecha', valor: '2027-01-02' },
    { clave: 'votacion', valor: 'cerrada' },
    { clave: 'orden_A', valor: '' },
    { clave: 'orden_B', valor: '' },
  ];

  // Unos cuantos pronosticadores inventados para que la clasificación de la porra no esté vacía.
  const porras = [];
  DEMO_FAKE_USERS.forEach(u => {
    partidos.filter(p => p.fase === 'grupo').forEach(p => {
      porras.push(demoFakePick(u, p.id, p.local, p.visitante, jugadores, true));
    });
  });

  return { ajustes, equipos, jugadores, partidos, goles: [], porras, votos: [], imagenes: [] };
}

const DEMO_FAKE_USERS = [
  { dispositivo: 'demo-1', nombre: 'El Pulpo Paul' },
  { dispositivo: 'demo-2', nombre: 'La Bruja Lola' },
  { dispositivo: 'demo-3', nombre: 'Rappel' },
  { dispositivo: 'demo-4', nombre: 'Nostradamus' },
  { dispositivo: 'demo-5', nombre: 'Tito Pronósticos' },
];

function demoFakePick(u, partido, local, visitante, jugadores, permiteEmpate) {
  const opts = permiteEmpate ? [local, 'X', visitante] : [local, visitante];
  const cand = jugadores.filter(j => j.equipo === local || j.equipo === visitante);
  return {
    dispositivo: u.dispositivo,
    nombre: u.nombre,
    partido,
    ganador: opts[Math.floor(Math.random() * opts.length)],
    goleador: cand[Math.floor(Math.random() * cand.length)].id,
    fecha: new Date().toISOString(),
  };
}
