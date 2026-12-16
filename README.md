# cachaloterunner

Entrenamiento por intervalos para cinta de correr por BLE (FTMS), sin build:
`index.html` + `manifest.webmanifest` + `sw.js` + iconos.

- Conecta con la cinta (servicio FTMS `0x1826`, control `0x2AD9`).
- 30, 60, 90 o 120 min: 5.4 km/h durante 2 min, 8.6 km/h durante 1 min, repitiendo hasta agotar el tiempo.
- Muestra velocidad objetivo, tiempo restante del tramo, tiempo total, km estimados y,
  si la cinta los envía (`0x2ACD`), los km reales.
- Pausa (detiene también la cinta) y Detener (para la cinta y reinicia).
- Al terminar manda parar a la cinta. Mantiene la pantalla encendida durante la sesión.
- Cuatro temas visuales (Océano, Arcade, Game Boy, RPG) con sonidos propios, puntos,
  niveles, racha y récords locales; el engranaje de la cabecera cambia aspecto,
  sonido, tamaño de texto, programa y muestra los récords. El icono de altavoz
  silencia al momento.
- PWA instalable en Android (manifest + service worker).

## Uso

Abrir https://dwerbam.github.io/cachaloterunner/ en Chrome de Android (Web Bluetooth requiere HTTPS), pulsar **Conectar cinta**, elegir duración e **Iniciar**.

Ajustes en la app (engranaje): tema visual, sonido, tamaño de texto y entrenamiento (presets Suave/Actual/Fuerte o velocidad y duración de cada bloque). Valores por defecto en `index.html`: `PROGRAM`/`PRESETS`, `START_DELAY_MS` y `REASSERT_MS`.

Al desplegar cambios en los archivos del shell, subir `CACHE` en `sw.js`.

## Pruebas

```sh
node test/app.test.js
```

Ejecuta el script principal de `index.html` con un DOM falso: selfCheck, distancia de
la cinta, pausa/reanudación, orden de comandos FTMS, transiciones de estado, temas,
packs de sonido, tamaño de texto, programa, récords, checkpoints y racha.

La especificación completa está en `specs.md`.
