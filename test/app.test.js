// Pruebas del script de index.html sin navegador: extrae el bloque <script>,
// lo ejecuta con un DOM falso y comprueba selfCheck, distancia de la cinta,
// pausa/reanudación, orden de comandos FTMS y la máquina de estados.
//
//   node test/app.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (blocks.length !== 1) {
  console.error('FALLO: index.html debe tener un único bloque <script> inline (tiene ' + blocks.length + ')');
  process.exit(1);
}
const code = blocks[0][1];

function makeEl() {
  return {
    textContent: '', innerHTML: '', hidden: false, disabled: false,
    dataset: {}, style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    querySelector: () => ({ outerHTML: '<svg></svg>' }),
  };
}
const els = {};
const document = {
  getElementById: id => (els[id] ||= makeEl()),
  addEventListener() {},
  body: { classList: { add() {}, remove() {}, toggle() {} } },
};
const ctx = {
  document,
  console: { log() {}, error() {} },
  navigator: {},
  matchMedia: () => ({ matches: false }),
  setTimeout: fn => { fn(); return 0; },
  clearTimeout() {},
  setInterval: () => 1,
  clearInterval() {},
  DataView, Uint8Array, Math, Date, Promise,
};
ctx.window = ctx;
vm.createContext(ctx);

let failures = 0;
const ok = (cond, msg) => { if (cond) return; console.error('FALLO:', msg); failures++; };

vm.runInContext(code, ctx); // selfCheck() corre al cargar

// Paquete Treadmill Data (0x2ACD) con Flags + campos opcionales + distancia uint24
function packet(metres, { speed = true, avg = false } = {}) {
  const flags = (speed ? 0 : 1) | (avg ? 2 : 0) | 4;
  const b = [flags & 0xff, flags >> 8];
  if (speed) b.push(0x1a, 0x04);
  if (avg) b.push(0x1a, 0x04);
  b.push(metres & 0xff, (metres >> 8) & 0xff, (metres >> 16) & 0xff);
  return { target: { value: new DataView(new Uint8Array(b).buffer) } };
}
const kmText = () => els.kmReal.textContent;

(async () => {
  // ---- distancia de la cinta ----
  vm.runInContext(`
    running = true; starting = false; isPaused = false;
    realBase = null; realOffset = 0; realDist = 0; lastRawKm = 0;
  `, ctx);

  ctx.onTreadmillData(packet(1000));
  ok(kmText() === '0,00', 'base inicial: ' + kmText());
  ctx.onTreadmillData(packet(1050));
  ok(kmText() === '0,05', '50 m tras la base: ' + kmText());

  // pausa: la cinta sigue andando, la distancia mostrada no cambia
  vm.runInContext('running = false; isPaused = true; realOffset = realDist;', ctx);
  ctx.onTreadmillData(packet(1150));
  ok(kmText() === '0,05', 'distancia congelada en pausa: ' + kmText());

  // reanudar: se re-basa en la lectura actual y se suma a lo ya recorrido
  vm.runInContext('running = true; isPaused = false; realBase = null;', ctx);
  ctx.onTreadmillData(packet(1160));
  ctx.onTreadmillData(packet(1170));
  ok(kmText() === '0,06', 'reanudación: ' + kmText());

  // sin distancia no se toca la UI
  ctx.onTreadmillData({ target: { value: new DataView(new Uint8Array([0x00, 0x00, 0x1a, 0x04]).buffer) } });
  ok(kmText() === '0,06', 'paquete sin distancia: ' + kmText());

  // con velocidad media el offset de la distancia cambia
  vm.runInContext('realBase = null; realOffset = 0; realDist = 0;', ctx);
  ctx.onTreadmillData(packet(2000, { avg: true }));
  ctx.onTreadmillData(packet(2050, { avg: true }));
  ok(kmText() === '0,05', 'con velocidad media: ' + kmText());

  // More Data (sin velocidad instantánea)
  vm.runInContext('realBase = null; realOffset = 0; realDist = 0;', ctx);
  ctx.onTreadmillData(packet(3000, { speed: false }));
  ctx.onTreadmillData(packet(3070, { speed: false }));
  ok(kmText() === '0,07', 'more data: ' + kmText());

  // la cinta reinicia su contador a mitad de sesión: se re-basa y sigue desde 0
  vm.runInContext('realBase = null; realOffset = 0; realDist = 0;', ctx);
  ctx.onTreadmillData(packet(1000));
  ctx.onTreadmillData(packet(0));
  ctx.onTreadmillData(packet(50));
  ok(kmText() === '0,05', 'reset del contador de la cinta: ' + kmText());

  // distancia total de los dos planes
  const est = vm.runInContext('[distAt(buildSchedule(30), 1800), distAt(buildSchedule(60), 3600)]', ctx);
  ok(Math.abs(est[0] - 3.2333) < 1e-3 && Math.abs(est[1] - 6.4666) < 1e-3, 'distancias de plan: ' + est);

  // ---- máquina de estados ----
  ctx.realSend = vm.runInContext('sendCommand', ctx);
  ctx.realSetSpeed = vm.runInContext('setSpeed', ctx);
  vm.runInContext(`
    sendCommand = async () => true;
    machineStop = () => true;
    keepAwake = async () => {};
    setSpeed = () => true;
    control = {}; hasControl = true; minutes = 30;
    pausedElapsed = 0; isPaused = false; running = false; starting = false;
  `, ctx);

  await vm.runInContext('start()', ctx);
  ok(vm.runInContext('running && !starting && !isPaused', ctx), 'tras Iniciar: corriendo');
  ok(els.pause.hidden === false && els.stop.hidden === true && els.start.hidden === true,
    'tras Iniciar: solo Pausar');
  ok(els.m30.disabled === true && els.m60.disabled === true, 'duración bloqueada al correr');

  vm.runInContext('tick()', ctx);
  ok(vm.runInContext('lastSpeedIdx', ctx) === 0, 'primer tick fija el tramo 1');

  vm.runInContext('pause()', ctx);
  ok(vm.runInContext('isPaused && !running', ctx), 'tras Pausar');
  ok(els.start.hidden === false && els.stop.hidden === false && els.pause.hidden === true,
    'en pausa: Reanudar + Detener');
  ok(els.delta.textContent.startsWith('Pausado'), 'texto de pausa: ' + els.delta.textContent);

  await vm.runInContext('start()', ctx); // reanudar
  ok(vm.runInContext('running && !isPaused', ctx), 'tras Reanudar');
  ok(els.pause.hidden === false && els.stop.hidden === true, 'tras Reanudar: solo Pausar');

  vm.runInContext('pause()', ctx);
  vm.runInContext('$("stop").onclick()', ctx);
  ok(vm.runInContext('!running && !isPaused && pausedElapsed === 0', ctx), 'Detener resetea');
  ok(els.start.hidden === false && els.start.disabled === false && els.stop.hidden === true,
    'tras Detener: Iniciar habilitado');
  ok(/Iniciar$/.test(els.start.innerHTML) && !/Iniciar.*Iniciar/.test(els.start.innerHTML),
    'etiqueta del botón sin duplicar texto: ' + els.start.innerHTML);
  ok(els.kmEst.textContent === '0,00' && els.kmRealWrap.hidden === true, 'Detener limpia distancias');

  // ---- orden de comandos FTMS ----
  ctx.writes = [];
  vm.runInContext(`
    sendCommand = realSend; setSpeed = realSetSpeed;
    hasControl = false; pendingControl = null;
    control = { writeValue: async b => writes.push(Array.from(b)) };
  `, ctx);
  await vm.runInContext('sendCommand([0x02, 0x1c, 0x02])', ctx);
  ok(ctx.writes.length === 2 && ctx.writes[0][0] === 0x00 && ctx.writes[1][0] === 0x02,
    'Request Control antes del mando: ' + JSON.stringify(ctx.writes));

  ctx.writes = [];
  vm.runInContext('hasControl = true;', ctx);
  await vm.runInContext('sendCommand([0x08, 0x01])', ctx);
  ok(ctx.writes.length === 1 && ctx.writes[0][0] === 0x08, 'con control no repite RC: ' + JSON.stringify(ctx.writes));

  ctx.writes = [];
  await vm.runInContext('setSpeed(5.4)', ctx);
  ok(JSON.stringify(ctx.writes[0]) === '[2,28,2]', 'setSpeed 5.4 = 540 (0x021C): ' + JSON.stringify(ctx.writes[0]));

  // ---- fin de sesión ----
  await vm.runInContext('start()', ctx);
  vm.runInContext('pausedElapsed = totalSeconds; runStart = Date.now(); tick()', ctx);
  ok(vm.runInContext('!running', ctx), 'el fin para el cronómetro');
  ok(els.delta.textContent.startsWith('¡Completado!'), 'texto de fin: ' + els.delta.textContent);
  ok(els.start.hidden === false && els.stop.hidden === true, 'fin: Iniciar visible');

  if (failures) {
    console.error(failures + ' fallo(s)');
    process.exit(1);
  }
  console.log('OK: selfCheck, distancia de cinta, pausa/reanudación, comandos y estados');
})();
