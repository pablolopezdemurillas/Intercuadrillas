// Ajustes de la app. Es lo único que hay que tocar al publicarla.
window.CONFIG = {
  // URL de la "Aplicación web" del script de Google (ver INSTRUCCIONES.md).
  // Si se deja vacía, la app funciona en MODO PRUEBA: los datos se guardan solo en este móvil/navegador.
  API_URL: 'https://script.google.com/macros/s/AKfycbzrPSyoPkQm5rwTC3tC899h3sN7f-UmYvnINvrrwFW8rNNj7bp2sYDoG1ZKSNgC2SK27g/exec',

  VERSION: '20', // súbelo junto con CACHE de sw.js en cada publicación

  // Datos del cartel.
  LUGAR: 'Pabellón Europa · Calahorra',
  ORGANIZA: 'Rayo CZ',
  // Patrocinadores y colaboradores: el logo está en icons/colab/<logo>.png
  PATROCINAN: [{ nombre: 'Carnicería Cayo Sáenz', logo: 'cayo' }, { nombre: 'Bar CUE', logo: 'cue' }],
  COLABORAN: [{ nombre: 'Excmo. Ayuntamiento de Calahorra', logo: 'ayto' }, { nombre: 'Peña La Moza', logo: 'moza' }],

  PREMIOS: [
    { puesto: 'Campeón', premio: '30 cubatas en Bar CUE (para gastar el mismo día), vale de 100 € en Carnicería Cayo Sáenz y trofeo' },
    { puesto: 'Subcampeón', premio: 'Vale de 80 € en Carnicería Cayo Sáenz y trofeo' },
    { puesto: 'Ganador de El partido de la honra', premio: 'Trofeo' },
  ],

  // Grupos y horario definitivos. La app los enseña mientras la Hoja siga con los de fábrica ("Equipo A2", 10:00…)
  // y la organización los guarda en la Hoja con un botón (Más › Organización). Lo que se cambie a mano manda.
  // Rayo CZ ya estaba en A1 con sus jugadores y su escudo: por eso G3 y G5 tienen las horas cambiadas.
  TORNEO: {
    EQUIPOS: [
      { id: 'A2', nombre: 'Ñoclock', color: '#4ea1f3' },
      { id: 'A1', nombre: 'Rayo CZ' },
      { id: 'A3', nombre: 'DVRS', color: '#2fbf71', escudo: 'dvrs' },
      { id: 'B1', nombre: 'Chabola FC', color: '#b07cf0', escudo: 'chabola' },
      { id: 'B2', nombre: 'InmoPiriz', color: '#ef5da8', escudo: 'piriz' },
      { id: 'B3', nombre: 'Aston Birra', color: '#f39a4e', escudo: 'aston' },
    ],
    // Partidos que en la Hoja están como local-visitante al revés que en el cartel (la Hoja no se toca).
    AL_REVES: { G1: 'A2' }, // partido: quién sale primero
    HORAS_VIEJAS: { G1: '10:00', G2: '10:40', G3: '11:20', G4: '12:00', G5: '12:40', G6: '13:20', SF1: '18:00', SF2: '18:40', HON: '19:20', FIN: '20:00' },
    HORAS: { G1: '09:00', G2: '09:50', G3: '12:20', G4: '11:30', G5: '10:40', G6: '13:10', SF1: '16:00', SF2: '17:05', HON: '18:10', FIN: '19:00' },
    // Horas que ya se guardaron en la Hoja y luego cambiaron.
    HORAS_ANTES: { FIN: '19:15' },
  },

  // PIN de la organización en modo prueba. Con la Hoja de Google, el PIN de verdad se pone en el script.
  DEMO_PIN: '1234',

  // Cada cuántos segundos se buscan resultados nuevos.
  REFRESH_SECONDS: 30,

  // Puntos de la porra.
  PUNTOS_GANADOR: 1,
  PUNTOS_GOLEADOR: 3,
};
