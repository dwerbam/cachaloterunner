# cachaloterunner — Especificaciones

**Versión del documento:** 2026-12-16 (rev. 4) · **Repositorio:** dwerbam/cachaloterunner
**Naturaleza:** aplicación web de una sola página (SPA sin build), `index.html` autocontenido
(HTML + CSS + un bloque `<script>` principal inline y un mini script en `<head>` que
aplica el tema guardado antes del primer pintado).
**Despliegue:** GitHub Pages (HTTPS) + PWA instalable en Android.

## 1. Propósito

Entrenamiento por intervalos para cinta de correr, controlado por Bluetooth LE
estándar (FTMS) desde el navegador. El usuario abre la app (o la instala como PWA),
conecta la cinta y lanza una sesión de 30, 60, 90 o 120 minutos con alternancia de velocidad;
la app envía los comandos de control y muestra el estado en pantalla grande.

## 2. Alcance / fuera de alcance

**Dentro:**
- Conexión BLE a cualquier cinta que exponga el servicio FTMS (0x1826).
- Programa de intervalos de velocidad fija, sin inclinación, sin HR.
- Cronómetro, progreso por tramo y barra total, distancia estimada y distancia
  leída de la cinta, pantalla encendida.
- Pausa con lectura de km recorridos; Detener = reinicio completo.
- Gamificación ligera: puntos, niveles y sonidos temáticos (ver §6-bis).
- Cuatro temas visuales (océano, arcade, Game Boy, RPG) y tres modos de sonido
  (tema, chiptune, silencio) con selector en un engranaje; la preferencia se
  guarda en localStorage.
- Editor del entrenamiento: dos bloques (lento/rápido) con presets Suave, Actual
  y Fuerte, validación y resumen en la cabecera (ver §6-ter).
- Tabla de récords local con las mejores sesiones por duración (puntos, km y fecha).
- PWA instalable en Android (manifest + service worker).

**Fuera:**
- Persistencia de datos de entrenamiento (sin backend, sin analytics, sin
  historial detallado). En localStorage solo se guardan preferencias y resúmenes:
  `cr.theme`, `cr.sound`, `cr.text`, `cr.program`, `cr.preset` y `cr.scores`.
- Programas con más de dos bloques desde la UI (el código soporta listas, la UI
  edita lento/rápido).
- Soporte de inclinación, resistencia, frecuencia cardíaca, unidades millas.

## 3. Requerimientos funcionales

| ID | Requisito |
|----|-----------|
| RF-1 | Seleccionar duración total: 30, 60, 90 o 120 minutos (10, 20, 30 o 40 ciclos con el programa por defecto). |
| RF-2 | Conexión BLE: selección filtrada por servicio `0x1826`, conexión GATT, búsqueda de Treadmill Data (opcional) y suscripción al Control Point. Al terminar la suscripción se habilita Iniciar y se escribe `Request Control`. Los datos de distancia se suscriben después de escribir la primera velocidad. Los pasos de conexión tienen plazo (`withBleTimeout`: 10 s conexión/servicio, 5 s características, 3 s búsqueda de datos opcionales): si se agota, se corta el enlace GATT, el error nombra el paso («Tiempo agotado: …») y se puede reintentar, en vez de quedarse en «Conectando…». Excepción: activar las respuestas del Control Point (20 s) es no fatal — la T900D tarda en confirmarlo y los comandos por escritura funcionan igual; agotado el plazo se sigue adelante y las indicaciones pueden llegar tarde. Las escrituras de `sendCommand` no llevan plazo propio (van en cola GATT tras ese CCCD). El selector de dispositivo no tiene plazo (espera al usuario). En la conexión, el estado muestra «Preparando control de la cinta…» tras abrir el servicio y «Activando respuestas de la cinta…» al suscribir el Control Point. |
| RF-3 | Programa por defecto: 5.4 km/h × 2 min alternado con 8.6 km/h × 1 min, repitiendo hasta agotar el tiempo. El último bloque se recorta para completar exactamente la duración. Los valores son editables con presets o a mano (§6-ter). |
| RF-4 | Envío de velocidad objetivo en cada cambio de tramo y reenvío periódico cada `REASSERT_MS` (15 s) por si la cinta pierde el objetivo. |
| RF-5 | Retraso inicial `START_DELAY_MS` (1.5 s): tras enviar Start, la cinta arranca antes de que comience el cronómetro del tramo 1. Durante ese lapso el estado es "Arrancando" y **Detener cancela** el arranque. |
| RF-6 | Pantalla: velocidad objetivo en km/h, tiempo restante del tramo ("cambia en MM:SS"), tiempo restante total, contador de tramo (n/N), puntos, anillo de progreso del tramo actual, barra de progreso total con **checkpoints** por tramo (y marcas de nivel) y **botón de silencio** en la esquina. |
| RF-7 | **Señal auditiva por tema** en los eventos de la sesión (inicio, cambio a rápido, vuelta a lento, ciclo completado, subida de nivel, meta y pausa), con un pack distinto para cada tema visual (§6-bis). Tolerante a fallos y con **un único `AudioContext`**, creado y reanudado con un gesto de usuario (Iniciar o abrir ajustes) y reanudado al volver a la pestaña; nunca se crea uno por tramo. |
| RF-8 | **Pausa segura:** detiene el cronómetro, congela el progreso y **envía `Stop` a la cinta** (la cinta no debe quedarse andando sin el usuario). Congela también las dos distancias mostradas. Muestra en pantalla el **total de km recorridos hasta el momento** (estimada y real) y que la cinta está detenida. El botón de acción pasa a ser **Reanudar**. |
| RF-8-bis | **Reanudar:** vuelve a arrancar la cinta con `Start or Resume` (`0x07`), espera `START_DELAY_MS` y reanuda el cronómetro; el primer tick reenvía la velocidad objetivo del tramo actual. Durante la espera el estado es "Reanudando" y **Detener cancela**. Si el `Start` falla se vuelve a Pausado sin perder el progreso. |
| RF-9 | **Distancia, doble fuente:** (a) **estimada**, calculada en cada tick como la integral del plan hasta `elapsed` (`distAt(schedule, elapsed)`, no se acumula por delta, no acumula deriva); (b) **real**, leída de la cinta vía Treadmill Data (`0x2ACD`) como diferencia desde la primera lectura tomada tras Start/Reanudar. La UI muestra ambas; la real permanece oculta hasta la primera notificación. Ambas se reinician a 0 al iniciar, resetear o desconectar. |
| RF-10 | **Detener = reset:** el botón **Detener** solo existe en pausa y durante el arranque (donde cancela). Al pulsarlo se envía `Stop` a la cinta, se limpian cronómetro, distancias y estado, y vuelve a estado de inicio (listo para una nueva sesión). No hay Detener mientras corre: primero se pausa; desde pausa, Detener es la única salida. |
| RF-11 | **Botones minimizados** — como máximo 3 controles activos (conexión + duración + acción) y un solo botón de acción principal, salvo en pausa (Reanudar + Detener) y el icono de silencio del HUD. Ver §6. |
| RF-12 | **PWA instalable en Android:** `manifest.webmanifest` + service worker; al abrir en Chrome Android aparece la opción "Instalar app" y se ejecuta en ventana standalone con tema propio. Ver §8-bis. |
| RF-13 | Wake lock de pantalla mientras hay sesión activa (corriendo **o en pausa**); se re-solicita si la pestaña vuelve a ser visible. Se libera al terminar, resetear o desconectar. |
| RF-14 | Desconexión inesperada: reset de estado (incluidas las distancias), mensaje "Entrenamiento interrumpido", botones deshabilitados hasta reconectar. |
| RF-15 | Auto-verificación (`selfCheck`) al cargar: valida la construcción del calendario (30/60/90/120 min, bloques, bordes de fase, duración parcial 2.5 min), el cálculo de distancia, el parseo de Treadmill Data, la estructura de los packs de sonido/temas y los presets del programa. Lanza error si falla. |
| RF-16 | **Orden de comandos:** si `hasControl` es falso, se completa la escritura de `Request Control` antes de escribir otro comando, sin esperar una notificación adicional. Cualquier respuesta con `result ≠ 0x01` marca `hasControl = false` para reintentar en el siguiente comando. |
| RF-17 | **Temas y ajustes:** un engranaje en la cabecera abre un diálogo con "Aspecto" (Océano, Arcade, Game Boy, RPG), "Sonido" (Tema, Chiptune, Silencio) y "Texto" (Normal, Grande). El cambio es inmediato y se conserva entre visitas (`localStorage`), aplicándose antes del primer pintado. Ver §6-bis. |
| RF-18 | **Gamificación:** puntos = 100 × tramos completados + 10 × minutos completados; nivel = ⌊tramo actual / `LEVEL_EVERY`⌋ + 1. Al subir de nivel se muestra un aviso "NIVEL n" y suena el evento `level`; al completar la sesión, "¡META! · N puntos" y `finish`. El HUD muestra el nivel junto a los puntos y una **racha** de tramos seguidos sin pausar (a partir de 2). |
| RF-19 | **Récords:** al completar una sesión se guarda un resumen (duración, puntos, nivel, km estimados/reales y fecha). En ajustes se ven los 5 mejores de la duración seleccionada, ordenados por puntos. Si la sesión supera el mejor registro de esa duración, el aviso de meta añade "¡RÉCORD!". Se conservan las últimas 50 entradas. |

## 4. Protocolo BLE (FTMS)

- **Servicio:** Fitness Machine Service `0x1826`.
- **Características:**
  - Control Point `0x2AD9` — escritura + notificaciones (la app no la lee).
  - Treadmill Data `0x2ACD` — notificaciones con el estado de la cinta. Si existe se
    suscribe; si no, solo se muestra la distancia estimada.

### 4.1 Treadmill Data (`0x2ACD`)

No hay opcodes ni paquetes "More Treadmill Data": el primer campo son **Flags**
(uint16 little-endian) y el resto de campos es opcional según sus bits. La
distancia total es un `uint24` **en metros**, y su offset depende de qué otros
campos estén presentes.

| Offset | Campo | Tipo | Presente si |
|--------|-------|------|-------------|
| 0 | Flags | `uint16` LE | siempre |
| 2 | Instantaneous Speed (0.01 km/h) | `uint16` | **bit 0 = 0** (lógica invertida, "More Data") |
| después | Average Speed (0.01 km/h) | `uint16` | bit 1 = 1 |
| después | Total Distance (metros) | `uint24` LE | bit 2 = 1 |
| después | Inclination (0.1 %), Ramp Angle (0.1°) | `sint16` ×2 | bit 3 = 1 |
| después | Elevation Gain +/− (m) | `uint16` ×2 | bit 4 = 1 |
| … | Pace, energía, FC, tiempo, fuerza/potencia | varios | bits 5–12 |

Ejemplo del SIG: `0C 04 1A 04 D2 04 00 0F 00 09 00 58 02` → flags `0x040C`,
velocidad 10.50 km/h (offset 2) y distancia 1234 m (offset 4).

El parseo implementado (`treadmillDistanceKm`) recorre los bits en vez de usar un
offset fijo:

```js
const flags = v.getUint16(0, true);
let off = 2;
if (!(flags & 0x0001)) off += 2;   // Instantaneous Speed
if (flags & 0x0002) off += 2;      // Average Speed
if (!(flags & 0x0004) || v.byteLength < off + 3) return null;
const metres = v.getUint8(off) | (v.getUint8(off + 1) << 8) | (v.getUint8(off + 2) << 16);
```

La primera lectura tras Start (o tras Reanudar) se guarda como base; la distancia
real mostrada es `base` → lectura actual, sumada a lo acumulado antes de la
última pausa. Si la cinta reinicia su contador a mitad de sesión (lectura menor
que la base), se re-basa en vez de mostrar valores negativos.

### 4.2 Comandos escritos (Control Point)

| Comando | Bytes | Notas |
|---------|-------|-------|
| Request Control | `00` | Al conectar y antes de otro comando si aún no se ha confirmado el control. |
| Set Target Speed | `02` `lo` `hi` | Velocidad en 0.01 km/h (p. ej. 5.4 → 540 = `1C 02`). |
| Start or Resume | `07` | Al iniciar la sesión. |
| Stop | `08` `01` | En pausa, finish (sesión completada), Detener y al cancelar el arranque. |

`0x07` es *Start or Resume* y `0x08` es *Stop* según el estándar FTMS; el
parámetro `0x01` de Stop significa "stop" (no "pause").

### 4.3 Respuestas y recuperación

- Respuesta: `80 <op> <result>`; `result 0x01` = success.
- `op 0x00, res 0x01` marca el control obtenido (`hasControl`).
- Cualquier `result ≠ 0x01` muestra "Comando rechazado (0xNN)" y pone
  `hasControl = false`.
- Si un `writeValue` falla se invalida el control y se reporta error.
- Los pasos de `connect()` van envueltos en `withBleTimeout(operación, paso, ms)`: al agotar el plazo se rechaza con «Tiempo agotado: <paso>», eso aborta la conexión, desconecta el GATT (la operación subyacente no se puede cancelar; al cortar el enlace queda reiniciado) y deja reintentar. Dos excepciones no fatales: la búsqueda de Treadmill Data (opcional, 3 s) agotada o fallida se ignora y se sigue sin datos; y activar las respuestas del Control Point (`startNotifications`, 20 s) agotado o fallido se registra y se sigue adelante — la T900D tarda en confirmar ese CCCD (verificado en máquina: >5 s siempre), los comandos por escritura funcionan igual y el listener de indicaciones se añade igualmente. Las escrituras de `sendCommand` no llevan plazo: van en la cola GATT tras el CCCD y un plazo corto las daría por fallidas en la app aunque la cinta las ejecute después. El `requestDevice` no lleva plazo.
- Las notificaciones de Treadmill Data se ignoran si el paquete está truncado o
  no trae el bit de distancia.

## 5. Modelo de estado

Variables principales:

- `device`, `control`, `hasControl` — conexión y controlador BLE.
- `minutes` — 30, 60, 90 o 120 (selección de UI).
- `schedule` — lista de `{ speed, seconds }` construida por `buildSchedule()`.
- `totalSeconds`, `runStart`, `pausedElapsed`, `isPaused` — tiempo de sesión.
- `running`, `starting`, `timer` (intervalo de 250 ms), `lastSpeedIdx`, `lastSpeedSent`.
- `realBase` — lectura de la cinta tomada al arrancar/reanudar.
- `realOffset` — km de la cinta congelados en la última pausa.
- `realDist` — km de la cinta desde el inicio del plan (no crece en pausa).
- `lastRawKm` — última distancia total notificada por la cinta.
- `level` — nivel actual (1 al iniciar; sube cada `LEVEL_EVERY` tramos).
- `theme`, `sound`, `textSize` — preferencias de aspecto, sonido y tamaño de texto
  (`classic|arcade|gameboy|rpg`, `auto|chiptune|off` y `normal|grande`).
- `program`, `preset` — bloques lento/rápido activos y preset elegido
  (`suave|actual|fuerte|custom`).
- `scores` — resúmenes de sesiones completadas (`min`, `pts`, `lvl`, `est`, `real`,
  `date`), como máximo 50.
- `audioCtx`, `wakeLock`.

La distancia estimada no tiene variable propia: se calcula con
`distAt(schedule, elapsed)` (integral del plan, sin acumulación por tick).

Máquina de estados (implícita en la UI):

```
Sin conexión ──Conectar──► Conectado
Conectado ──Iniciar──► Arrancando (envía Start, espera START_DELAY_MS)
Arrancando ──(fin de la espera)──► Corriendo
Arrancando ──Detener──► Detenido (reset y vuelve a Conectado)
Corriendo ──Pausar──► Pausado (envía Stop a la cinta)
Pausado ──Reanudar──► Reanudando (envía Start, espera START_DELAY_MS)
Reanudando ──(fin de la espera)──► Corriendo
Reanudando ──Detener──► Detenido (reset)
Pausado ──Detener──► Detenido (envía Stop, limpia todo)
Corriendo ──(elapsed ≥ total)──► Finalizado (envía Stop)
cualquier estado ──desconexión BLE──► Sin conexión (reset, "Entrenamiento interrumpido")
```

El `tick()` cada 250 ms:
1. Calcula `elapsed = pausedElapsed + (Date.now() - runStart)/1000`.
2. `phaseAt()` devuelve el tramo activo y su tiempo restante; si `elapsed ≥ total` → `finish()`.
3. Si cambió de tramo: `setSpeed()`, sonido del evento (`boost` al pasar a rápido,
   `ease` + `coin` al cerrar un ciclo), comprobación de nivel, color del anillo
   (azul lento / naranja rápido), animaciones GSAP.
4. Si no cambió pero pasaron `REASSERT_MS`: reenvía velocidad.
5. Actualiza anillo (`--p` = % del tramo), texto de velocidad, delta, tiempo
   restante total, contador de tramo, puntos, distancia estimada y barra total.

La distancia real se actualiza por notificación BLE, no en el tick: se ignora
mientras no hay sesión activa (pausa incluida), y al pausar se fija `realOffset`
con el valor alcanzado.

## 6. Interfaz de usuario y botones (minimizados)

**Regla:** como máximo 3 controles activos (conexión + duración + acción) y, salvo
en pausa, un único botón de acción. Los botones deshabilitados (Iniciar antes de
conectar) no cuentan como activos.

| Estado | Botones visibles |
|--------|------------------|
| Sin conexión | **Conectar** + segmento 30/60/90/120 (seleccionable antes de conectar) + Iniciar deshabilitado |
| Conectando | Estado de conexión visible; Iniciar permanece deshabilitado hasta preparar el control |
| Conectado, idle / finalizado / reseteado | **Iniciar** + segmento de duración + Desconectar |
| Arrancando (1.5 s) | **Detener** (cancela y vuelve a idle) + Desconectar |
| Corriendo | **Pausar** + Desconectar (segmento deshabilitado, no oculto) |
| Pausado | **Reanudar** + **Detener** + Desconectar (segmento deshabilitado; destacan los km estimados y reales) |
| Reanudando (1.5 s) | **Detener** (cancela y vuelve a idle) + Desconectar |

- **No existe Detener mientras corre:** la única interrupción durante el
  entrenamiento es Pausar; Detener aparece solo en pausa (o en el arranque) y hace
  reset completo (envía `Stop`, limpia cronómetro/km/estado).
- Sesión completada (`finish`): envía `Stop`, muestra "¡Completado!" con la
  distancia estimada y la real si existe, y deja visible **Iniciar**.
- **Temas visuales:** el tema Océano ("cachalote", por defecto) usa fondo degradado,
  ballena SVG, olas animadas, burbujas y fuente Sora. Hay tres temas pixelart/retro
  alternativos con selector en un engranaje; ver §6-bis.
- Métricas inferiores: restante, tramo (n/N) y puntos.
- Tarjeta de conexión: estado (`status`), botón Conectar/Desconectar. Desconectar
  está visible siempre que haya conexión, **también en pausa**.
- Todos los botones ocultables usan el atributo `hidden`, y el CSS incluye
  `[hidden] { display:none !important }` para que ese atributo gane al
  `display:inline-flex` de los botones.
- Dial circular con velocidad objetivo, trazo cónico como progreso de tramo.
- **Distancias:** se muestran ambas — `km estimados` (plan × tiempo) y `km cinta`
  (real, solo si la cinta envía `0x2ACD`). No se comparan ni se corrige una con la
  otra: cada una informa de lo que mide.
- Diseño móvil-first (máx. 420 px), respeta `prefers-reduced-motion` para animaciones GSAP.
- Dependencias externas: Google Fonts (Sora, Press Start 2P, VT323) y GSAP 3.12.5
  (CDN). Si una fuente no carga se usa la monoespaciada del sistema; si GSAP no
  carga, las animaciones se omiten y el entrenamiento funciona igual.

## 6-bis. Temas visuales y sonoros (pixelart / retro)

**Selector:** botón de engranaje (⚙) en la cabecera → `<dialog>` con tres segmentos:

- **Aspecto:** `Océano` (tema original), `Arcade`, `Game Boy`, `RPG`.
- **Sonido:** `Tema` (pack del tema activo), `Chiptune` (fuerza el pack arcade),
  `Silencio`.
- **Texto:** `Normal`, `Grande`.

Los cambios se aplican al instante y se guardan en `localStorage` (`cr.theme`,
`cr.sound`, `cr.text`). El tema y el tamaño de texto se aplican como `data-theme` y
`data-text` en `<html>` desde un script del `<head>`, antes del primer pintado,
para evitar el parpadeo; `Océano` y `Normal` no llevan atributo. También se
actualiza `<meta name="theme-color">` con el color del tema.

| Tema | Estética | Paleta | Tipografía | Detalles de UI |
|------|----------|--------|------------|----------------|
| **Océano** | Abisal, suave, sin píxeles | azul abisal `#04121f`, cian `#4fd1ff`, naranja `#ff9d4d` | Sora | Ballena SVG, olas, burbujas, tarjetas glass, dial circular con glow. |
| **Arcade** | CRT de salón recreativo | negro `#05010d`, cian `#2de2ff`, magenta `#ff3ea5` | Press Start 2P + VT323 | Scanlines y rejilla neón, botones y tarjetas cuadradas con sombra dura, dial cuadrado, textos en mayúsculas. |
| **Game Boy** | DMG original, 4 tonos verdes | `#8bac0f`, `#9bbc0f`, `#306230`, `#0f380f` | Press Start 2P | Fondo tramado, sin ballena/olas, bordes gruesos, dial "pixel" (sin glow), sin gradientes llamativos. |
| **RPG** | JRPG de 16 bits nocturno | azul noche `#0a1024`, azul claro `#c9d8ff`, dorado `#ffd35c`, verde `#2f9e44` | Press Start 2P + VT323 | Cielo estrellado, marcos dobles claros, botones con sombra, acentos dorados, barra de progreso verde. |

**Tamaño de texto:** `Grande` aumenta el texto pequeño (subtítulo del programa,
línea de tramo, etiquetas de métricas y distancias, estado, ajustes y récords)
sin tocar las cifras grandes del dial. En Game Boy y RPG las etiquetas más
pequeñas parten de 8 px (antes 6–7 px) para que se lean en pantallas de 320–360 px;
`Grande` las lleva a 11–13 px. El resto de tamaños se mantiene igual que en
`Normal`.

Cada tema define su propio pack de sonido (`SOUND_PACKS`), programado con notas
`[Hz, duración, forma de onda, volumen, retardo]` sobre el `AudioContext` único:

| Evento | Cuándo suena |
|--------|--------------|
| `start` | Al pulsar Iniciar/Reanudar. |
| `boost` | Al entrar en un tramo rápido (8.6 km/h). |
| `ease` | Al volver a un tramo lento (5.4 km/h). |
| `coin` | Al completar un ciclo (rápido → lento). |
| `level` | Al subir de nivel; es la fanfarria más reconocible (en Arcade, estilo "1-UP": E5-G5-E6-C6-D6-G6). |
| `finish` | Al completar la sesión (meta). |
| `pause` | Al pausar. |

- **Océano:** ondas senoidales suaves, arpegios cortos, volumen bajo.
- **Arcade:** ondas cuadradas, arpegios rápidos tipo recreativa.
- **Game Boy:** cuadradas graves, frases cortas de 3–4 notas.
- **RPG:** triángulo (bajo/melodía) y cuadrada (acentos), fanfarria más larga.

**Gamificación:**
- **Puntos:** `100 × tramos completados + 10 × minutos completados`, visibles en la
  tercera métrica. Se resetean al iniciar, al Detener y al desconectar.
- **Nivel:** `⌊tramo actual / LEVEL_EVERY⌋ + 1` (con `LEVEL_EVERY = 4`: niveles 2, 3…
  en los tramos 5, 9, 13…). Al subir se muestra `NIVEL n` en un overlay centrado
  (`aria-live="polite"`, 1.7 s) y suena `level`. En la meta el overlay muestra
  `¡META! · N puntos` durante 2.6 s y suena `finish`.
- **Récords:** al completar la sesión se guarda un resumen en `cr.scores`. En
  ajustes, "Récords" muestra el top 5 por puntos de la duración activa (30/60/90/120 min),
  con km estimados/reales y fecha `dd/mm`. Si la sesión supera el mejor registro
  de esa duración, la meta añade `· ¡RÉCORD!`. Se guardan como máximo 50 entradas.
- **Checkpoints:** la barra total lleva una marca fina en cada frontera de tramo y
  una marca destacada en cada frontera de nivel (cada `LEVEL_EVERY` tramos); se
  recalculan al iniciar y se limpian al Detener o desconectar.
- **Racha:** `combo` cuenta los cambios de tramo seguidos sin pausar. A partir de 2
  aparece `· racha n` junto al texto del tramo. Es solo indicador: no multiplica
  los puntos. Se reinicia al pausar, Detener, iniciar y desconectar.
- **Silencio rápido:** el icono de altavoz del HUD alterna entre `off` y `auto`
  (nunca fuerza chiptune), se sincroniza con el ajuste de Sonido y persiste en
  `cr.sound`.
- Los avisos son `pointer-events:none`: nunca bloquean los botones.

## 6-ter. Editor de entrenamiento

En el diálogo de ajustes, sección **Entrenamiento**:

| Preset | Bloque lento | Bloque rápido |
|--------|--------------|---------------|
| Suave | 4.5 km/h × 2 min | 7.0 km/h × 1 min |
| Actual (por defecto) | 5.4 km/h × 2 min | 8.6 km/h × 1 min |
| Fuerte | 6.0 km/h × 2 min | 10.0 km/h × 1 min |

- Debajo de los presets hay dos filas de edición (Lento / Rápido) con velocidad y
  duración en minutos; los minutos se convierten a segundos al guardar.
- **Validación:** exactamente dos bloques, velocidad entre 1 y 25 km/h y duración
  entre 0,5 y 60 min por bloque. Si algún valor no es válido se muestra un
  mensaje, no se persiste y el programa activo no cambia.
- Editar a mano desmarca el preset y lo deja como **personalizado**.
- El cambio se aplica a la **siguiente** sesión (Iniciar); no altera una sesión en
  curso.
- La cabecera (`#phase`) muestra el resumen `v km/h · m min → ... · repetir`.
- Persistencia: `cr.program` (JSON de los dos bloques) y `cr.preset`.

## 7. Ajustes configurables

| Constante | Valor | Efecto |
|-----------|-------|--------|
| `PROGRAM` | `[{5.4, 120}, {8.6, 60}]` | Velocidades y duraciones del preset Actual. |
| `PRESETS` | Suave / Actual / Fuerte | Atajos del editor de entrenamiento (§6-ter). |
| `START_DELAY_MS` | 1500 | Espera entre Start y el inicio del cronómetro. |
| `REASSERT_MS` | 15000 | Reenvío de velocidad objetivo. |
| `withBleTimeout` (plazos BLE) | 10000 / 5000 / 3000 / 20000 ms | Plazos en conexión: conexión y servicio FTMS (10 s), características (5 s), búsqueda opcional de Treadmill Data (3 s) y activación de respuestas del Control Point (20 s, no fatal). |
| `APP_VERSION` | `v11` | Versión visible bajo el título (`#appVersion`), para comprobar qué despliegue está instalado. Debe coincidir con `CACHE` en `sw.js`. |
| `LEVEL_EVERY` | 4 | Tramos completados por nivel (gamificación). |

## 8. Requisitos no funcionales

- **Compatibilidad:** Chrome Android (Web Bluetooth exige HTTPS y user gesture); Safari/iOS no soportan Web Bluetooth.
- **Sin build ni dependencias propias:** HTML + manifest + service worker; se despliega por GitHub Pages.
- **Accesibilidad mínima:** foco visible (`:focus-visible`), `tabular-nums`, contraste alto en cada tema (Game Boy usa verde oscuro sobre claro), aviso de nivel con `aria-live`, botones con `aria-label` (engranaje).
- **Fiabilidad:** comandos BLE con reintento de `Request Control`; audio y wake lock fallan sin romper el entrenamiento.
- **Rendimiento:** tick de 250 ms, animaciones CSS/GSAP de bajo costo.

## 8-bis. PWA (instalable en Android)

- **`manifest.webmanifest`:**
  - `id`/`start_url`/`scope`: `./`; `lang: "es"`.
  - `name`/`short_name`: cachaloterunner, `display: "standalone"`,
    `theme_color: #04121f`, `background_color: #04121f`, `orientation: portrait`.
  - Iconos (PNG, en `icons/`): `icon-192.png` y `icon-512.png` con
    `purpose: "any"`, más `icon-maskable-512.png` con `purpose: "maskable"`
    (ballena dentro del ~65 % central, para que no la recorte el sistema).
    Chrome exige al menos uno de 192 px y usa el de 512 para la pantalla de arranque.
  - `theme_color`/`background_color` del manifest son fijos (océano) para la
    pantalla de arranque; en ejecución, `<meta name="theme-color">` se actualiza
    con el color del tema activo.
- **`sw.js`:** cachea el shell (`./`, `index.html`, `manifest.webmanifest`,
  iconos) con `cache.add` individual —si un recurso falta, la instalación no
  falla—. Estrategia:
  - Navegación: **red primero**, con volcado a caché, y caché como respaldo
    offline (así un despliegue nuevo se ve al instante).
  - Resto del shell: caché primero.
  - CDN (fuentes, GSAP): pasan directos a la red.
  - Al cambiar los archivos del shell, subir `CACHE` (`cachaloterunner-vN`).
- **Registro:** en `index.html`, `navigator.serviceWorker.register('sw.js')`,
  tolerante a error.
- **Instalación:** Chrome Android ofrece "Instalar" con manifest + SW con handler
  de `fetch` + HTTPS. La app instalada sigue usando Web Bluetooth sin cambios.
- **Fuera de alcance:** sync offline con backend, push notifications, modo offline
  total con lógica de entrenamiento sin cinta.

## 9. Pruebas

- `selfCheck()` en carga (RF-15). Comprueba:
  - bloques: 30/60/90/120 min = 20/40/60/80 tramos; totales exactos;
    primer tramo 5.4/120 s, segundo 8.6/60 s; último tramo siempre rápido.
  - fases en los bordes `t=119.5/120` y `phaseAt(total) === null`.
  - duración parcial (2.5 min → 2 tramos, segundo de 30 s).
  - distancia: 30 min ≈ 3.233 km, 60 min ≈ 6.467 km, 2.5 min ≈ 0.252 km
    (`5.4·120 + 8.6·30` s / 3600), y bordes (`elapsed` negativo o mayor que el total).
  - Treadmill Data: ejemplo del SIG (`1234 m`), paquete con velocidad media
    (offset distinto), paquete con More Data (sin velocidad), paquete sin bit de
    distancia y paquete truncado.
  - packs de sonido: los cuatro temas definen los siete eventos con notas válidas.
- **Automáticas:** `node test/app.test.js` extrae el bloque `<script>` principal de
  `index.html` (el mini script del `<head>` no se ejecuta) y lo ejecuta con un DOM
  falso y un `AudioContext` simulado. Prueba la secuencia de conexión y arranque,
  la activación posterior de los datos opcionales, la conexión sin esos datos y un
  activación de respuestas del Control Point colgada (plazo agotado: la conexión
  sigue adelante, habilita Iniciar y no corta el enlace),
  la selección y finalización de 90/120 min, y la distancia real (base, pausa,
  reanudación, reset del contador de la cinta), el orden `Request Control` →
  comando, la codificación de `Set Target Speed`, las transiciones de estado
  (Iniciar/Pausar/Reanudar/Detener/fin; la pausa envía `Stop` y reanudar vuelve a
  enviar la velocidad), la aplicación y persistencia de tema y
  sonido, los packs de notas (nivel arcade = 6 notas cuadradas, silencio = 0,
  chiptune usa el pack arcade) y la puntuación/niveles (nivel 2 al tramo 5).
  También cubre el editor de programa (presets, rechazo de valores inválidos,
  minutos→segundos, resumen en cabecera y calendario resultante), los récords
  (filtrado por duración, orden por puntos, validación y aviso de récord al
  terminar), el HUD (checkpoints por tramo y nivel, racha y silencio rápido), el
  tamaño de texto (persistencia, atributo y fallback) y comprueba que el tema y el
  tamaño guardados se leen antes de `<main>`.
- Pruebas manuales pendientes: conexión con cinta real, aceptación/rechazo de
  comandos, comportamiento tras desconexión, reanudación tras pausa (km correctos),
  instalación PWA en Chrome Android y revisión visual de los cuatro temas en móvil.

## 10. Riesgos y mejoras conocidas

1. **Pausa/reanudación depende del firmware.** La pausa envía `Stop` y la
   reanudación `Start` + velocidad, pero hay cintas que ignoran `Stop` (la cinta
   sigue andando) o que exigen pulsar Start en el panel físico para reanudar. En
   ese caso la app puede creer que corre mientras la cinta está parada (o al
   revés). El botón físico de parada de emergencia sigue siendo la referencia.
2. **Distancia de la cinta según firmware.** El estándar fija `uint24` en metros
   después de flags/speed/avg speed, pero hay cintas que reportan con resolución de
   10 m, que no reinician el contador al empezar o que meten campos propietarios.
   El `uint24` envuelve a 16.777 km (irrelevante en sesiones de 1 h); si el
   contador se reinicia, se re-basa y puede perder hasta esa lectura. Si la cinta
   no emite `0x2ACD`, solo se muestra la estimada.
3. **Sin persistencia de la sesión en curso:** si se recarga o el sistema mata la
   pestaña se pierde la conexión y el progreso. Solo se conservan preferencias y
   el resumen de sesiones completadas (`cr.scores`).
4. **PWA vs. Bluetooth en iOS:** instalable solo en Chromium/Android; en iOS se usa
   como web normal (sin BLE).
5. **El timer usa `Date.now()`** con intervalo de 250 ms: precisión de tramo y km
   limitada por el tick, no crítica para uso.
6. **`sendCommand` no espera confirmación de efecto** más allá de la respuesta
   `80`; si el firmware acepta y no hace nada, no se detecta.
7. Sin unidades millas ni personalización de velocidad/duración desde la UI.
8. **Service worker:** si se cambia el shell sin subir `CACHE`, el HTML se sirve
   por red (no queda obsoleto), pero los iconos/manifest pueden quedarse en caché
   hasta el siguiente cambio de versión.
9. **Audio:** si el navegador bloquea el `AudioContext` pese al gesto de usuario,
   los sonidos se pierden en silencio; el entrenamiento no se ve afectado. Los
   packs se programan muy juntos (notas de 60–500 ms y hasta 8 simultáneas): con
   el móvil en silencio o con auriculares de baja calidad puede notarse
   entrecortado.
10. **Fuentes pixel en CDN:** si Google Fonts no carga (offline o bloqueo), los
    temas retro caen a la monoespaciada del sistema y pierden parte de la
    estética; el layout y los colores se mantienen.
11. **El programa admite hasta 25 km/h:** la validación solo comprueba rangos, no
    la capacidad de la cinta ni la del usuario. Valores extremos pueden ser
    peligrosos; la responsabilidad es de quien los configura.
