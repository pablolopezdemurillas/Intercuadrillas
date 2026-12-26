# Torneo Intercuadrillas Navidad · Instrucciones

## 1. Probarla en el ordenador (modo prueba)

```powershell
node servidor-local.js
```

Abre http://localhost:8080. Sin configurar nada, la app funciona en **modo prueba**: los datos se guardan solo en ese navegador.

- PIN de la organización en modo prueba: `1234` (en `js/config.js`).
- En **Más › Organización › Herramientas de prueba** puedes simular partidos para ver cómo se rellenan la clasificación, el cuadro, los goleadores y la porra, o poner el siguiente partido "en juego". También se puede probar en la web publicada, sin tocar los datos reales, añadiendo `?demo` al final del enlace.

## 2. Conectarla a la Hoja de Google (datos compartidos y en tiempo real)

1. En Google Drive: **Nuevo › Hojas de cálculo de Google**. Llámala, por ejemplo, "Torneo Intercuadrillas".
2. En la hoja: **Extensiones › Apps Script**.
3. Borra lo que haya y pega el contenido de `google/Code.gs`.
4. En la línea `const PIN_ORGANIZACION = 'CAMBIA-ESTE-PIN';` pon el PIN que vais a usar los 4 organizadores. **Cámbialo solo ahí, en el editor de Google**: no lo subas a GitHub.
5. Rueda dentada (Configuración del proyecto) › marca "Mostrar el archivo de manifiesto appsscript.json" y pega dentro el contenido de `google/appsscript.json` (sirve para fijar la hora de Madrid).
6. Arriba, elige la función **preparar** y pulsa **Ejecutar**. Google pedirá permiso para tocar tu hoja: acéptalo. Se crearán las pestañas con los datos de ejemplo.
7. **Implementar › Nueva implementación** › tipo **Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
8. Copia la URL que termina en `/exec` y pégala en `js/config.js`, en `API_URL: ''`.

### Actualizar el script (cuando haya una versión nueva)

1. Copia el script nuevo al portapapeles (con los acentos bien):
   ```powershell
   Get-Content -Raw -Encoding UTF8 "C:\Users\pablo\Desktop\app_torneo\google\Code.gs" | Set-Clipboard
   ```
2. En el editor de Apps Script: Ctrl+A, Ctrl+V y **vuelve a poner tu PIN** en `PIN_ORGANIZACION`. Guarda.
3. **Implementar › Gestionar implementaciones › editar (lápiz) › Versión: Nueva versión › Implementar**. Así la URL sigue siendo la misma.

## Escudos y fotos

- **Escudos:** Más › Organización › Equipos › "Subir escudo" (o toca un equipo en Tablas). Mejor en PNG con fondo transparente.
- **Fotos de jugadores:** cada jugador, en Más › Mi perfil, elige "¿Quién eres?" y sube su foto. La organización puede cambiar cualquiera desde Organización › Jugadores (📷).
- Las imágenes se recortan y comprimen en el móvil y se guardan en la pestaña **Imagenes** de la hoja.

### Qué hay en cada pestaña

| Pestaña | Para qué |
|---|---|
| Equipos | id (A1…B3, no cambiar), nombre, grupo, color |
| Jugadores | id, equipo (A1…), nombre, dorsal |
| Partidos | horario y resultados. `local`/`visitante` de la fase final: `1A`, `2B`, `Ganador SF1`… |
| Goles | un gol por fila (partido, equipo, jugador) |
| Porras / Votos | lo que mete la gente desde la app |
| Ajustes | fecha, estado de la votación y desempates manuales |

Todo se puede cambiar desde la propia app (Más › Organización), pero si hace falta se puede corregir a mano en la hoja.

## 3. Publicarla gratis (GitHub Pages)

1. Crea una cuenta en github.com y un repositorio público, por ejemplo `intercuadrillas`.
2. Sube todos los archivos de esta carpeta (menos `google/` y `.claude/`, que no hacen falta).
3. En el repositorio: **Settings › Pages › Branch: main / root › Save**.
4. En un minuto estará en `https://TU-USUARIO.github.io/intercuadrillas/`. Ese es el enlace para WhatsApp.

## 4. Instalarla en el móvil

- **Android (Chrome):** abrir el enlace › menú ⋮ › "Instalar aplicación".
- **iPhone (Safari):** abrir el enlace › botón Compartir › "Añadir a pantalla de inicio".

## Reglas que aplica la app

- Puntos: 3 por victoria, 1 por empate y 0 por derrota.
- Desempate: diferencia de goles, goles a favor y enfrentamiento directo. Si sigue el empate, la organización lo decide (penaltis o moneda) en Más › Organización › Desempates.
- Fase final: semifinales 1.ºA–2.ºB y 2.ºA–1.ºB, El partido de la honra (3.ºA–3.ºB) y la Finalissima. Si hay empate, penaltis directos.
- Porra: 1 punto por acertar quién gana y 3 por acertar el máximo goleador del partido. Se cierra cuando empieza el partido.
- Modo de la app (Más › Organización): "Completa" (porra, jugadores, fotos, goleadores y MVP) o "Sencilla" (solo partidos y clasificación; cada uno elige su cuadrilla y ya). Cambiarlo no borra nada.
