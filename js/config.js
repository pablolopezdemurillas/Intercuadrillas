// Ajustes de la app. Es lo único que hay que tocar al publicarla.
window.CONFIG = {
  // URL de la "Aplicación web" del script de Google (ver INSTRUCCIONES.md).
  // Si se deja vacía, la app funciona en MODO PRUEBA: los datos se guardan solo en este móvil/navegador.
  API_URL: 'https://script.google.com/macros/s/AKfycbzrPSyoPkQm5rwTC3tC899h3sN7f-UmYvnINvrrwFW8rNNj7bp2sYDoG1ZKSNgC2SK27g/exec',

  VERSION: '13', // súbelo junto con CACHE de sw.js en cada publicación

  // Datos del cartel.
  LUGAR: 'Pabellón Europa · Calahorra',
  ORGANIZA: 'Rayo CZ',
  // Patrocinadores y colaboradores: el logo está en icons/colab/<logo>.png
  PATROCINAN: [{ nombre: 'Carnicería Cayo Sáenz', logo: 'cayo' }, { nombre: 'Bar CUE', logo: 'cue' }],
  COLABORAN: [{ nombre: 'Ayuntamiento de Calahorra', logo: 'ayto' }, { nombre: 'Peña La Moza', logo: 'moza' }],

  // Premio del equipo campeón.
  PREMIOS: ['30 cubatas en Bar CUE (para gastar el mismo día)', 'Vale de 100 € para gastar en Carnicería Cayo Sáenz'],

  // PIN de la organización en modo prueba. Con la Hoja de Google, el PIN de verdad se pone en el script.
  DEMO_PIN: '1234',

  // Cada cuántos segundos se buscan resultados nuevos.
  REFRESH_SECONDS: 30,

  // Puntos de la porra.
  PUNTOS_GANADOR: 1,
  PUNTOS_GOLEADOR: 3,
};
