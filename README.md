# cachaloterunner

Entrenamiento por intervalos para cinta de correr por BLE (FTMS), en un único `index.html`.

- Conecta con la cinta (servicio FTMS `0x1826`, control `0x2AD9`).
- 30 o 60 min: 5.4 km/h durante 2 min, 8.6 km/h durante 1 min, repitiendo hasta agotar el tiempo.
- Muestra velocidad objetivo, tiempo restante del tramo y tiempo total.
- Al terminar manda parar a la cinta. Mantiene la pantalla encendida mientras corre.

## Uso

Abrir https://dwerbam.github.io/cachaloterunner/ en Chrome de Android (Web Bluetooth requiere HTTPS), pulsar **Conectar cinta**, elegir duración e **Iniciar**.

Ajustes rápidos en `index.html`: `PROGRAM` (velocidades y duraciones), `START_DELAY_MS` y `REASSERT_MS`.
