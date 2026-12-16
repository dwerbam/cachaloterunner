// Pruebas del script de index.html sin navegador: extrae el bloque <script>
// principal, lo ejecuta con un DOM falso y comprueba selfCheck, distancia de la
// cinta, pausa/reanudación, orden de comandos FTMS, la máquina de estados,
// los temas/sonidos, el tamaño de texto, el programa, los récords y el HUD.
//
//   node test/app.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const main = blocks.filter(b => b[1].includes('FTMS_SERVICE'));
if (main.length !== 1) {
  console.error('FALLO: index.html debe tener un único bloque <script> principal (tiene ' + main.length + ')');
  process.exit(1);
}
// el tema y el tamaño de texto guardados se aplican antes del primer pintado
if (html.indexOf("localStorage.getItem('cr.theme')") > html.indexOf('<main')) {
  console.error('FALLO: el tema guardado debe aplicarse antes de <main>');
  process.exit(1);
}
if (html.indexOf("localStorage.getItem('cr.text')") > html.indexOf('<main')) {
  console.error('FALLO: el tamaño de texto guardado debe aplicarse antes de <main>');
  process.exit(1);
}
const code = main[0][1];

function makeEl() {
  return {
    textContent: '', innerHTML: '', hidden: false, disabled: false,
    dataset: {}, style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    querySelector: () => ({ outerHTML: '<svg></svg>' }),
    querySelectorAll: () => [],
  };
}
const els = {};
const store = {};
const meta = { content: '', setAttribute(k, v) { this[k] = v; } };
const document = {
  getElementById: id => (els[id] ||= makeEl()),
  querySelector: sel => (sel.includes('theme-color') ? meta : null),
  addEventListener() {},
  body: { classList: { add() {}, remove() {}, toggle() {} } },
  documentElement: { dataset: {} },
};
const localStorage = {
  getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; },
};

// AudioContext falso: registra cada oscilador programado.
const tones = [];
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
  resume() { this.state = 'running'; }
  createOscillator() {
    const osc = {
      type: '', freq: 0,
      frequency: { setValueAtTime(f) { osc.freq = f; } },
      connect() {}, start() { tones.push(osc); }, stop() {},
    };
    return osc;
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
}
const ctx = {
  document,
  localStorage,
  console: { log() {}, error() {} },
  navigator: {},
  matchMedia: () => ({ matches: false }),
  setTimeout: (fn, ms) => { if (ms !== 5000) fn(); return 0; },
  clearTimeout() {},
  setInterval: () => 1,
  clearInterval() {},
  AudioContext: FakeAudioContext,
  DataView, Uint8Array, Math, Date, Promise, Object,
};
ctx.window = ctx;
vm.createContext(ctx);

let failures = 0;
const ok = (cond, msg) => { if (cond) return; console.error('FALLO:', msg); failures++; };

vm.runInContext(code, ctx); // selfCheck() corre al cargar

// ---- temas y packs de sonido ----
ok(vm.runInContext('theme', ctx) === 'classic', 'tema por defecto');
ok(store['cr.theme'] === 'classic' && store['cr.sound'] === 'auto', 'preferencias guardadas al cargar');

vm.runInContext('applyTheme("arcade")', ctx);
ok(document.documentElement.dataset.theme === 'arcade', 'arcade aplica data-theme');
ok(store['cr.theme'] === 'arcade', 'tema persistido');
ok(meta.content === '#05010d', 'theme-color del tema arcade: ' + meta.content);

vm.runInContext('applyTheme("gameboy")', ctx);
ok(document.documentElement.dataset.theme === 'gameboy', 'game boy aplica data-theme');
vm.runInContext('applyTheme("classic")', ctx);
ok(!('theme' in document.documentElement.dataset), 'el tema clásico quita data-theme');

tones.length = 0;
vm.runInContext('ensureAudio(); applyTheme("arcade"); sound = "auto"; play("level")', ctx);
ok(tones.length === 6, 'nivel arcade = 6 notas (1-UP): ' + tones.length);
ok(Math.abs(tones[0].freq - 659.3) < 0.1 && tones[0].type === 'square',
  'primera nota del 1-UP: ' + tones[0].freq + ' ' + tones[0].type);

tones.length = 0;
vm.runInContext('sound = "off"; play("level")', ctx);
ok(tones.length === 0, 'silencio no programa notas');

tones.length = 0;
vm.runInContext('applyTheme("classic"); sound = "chiptune"; play("level")', ctx);
ok(tones.length === 6 && tones[0].type === 'square', 'chiptune usa el pack arcade con cualquier tema');

tones.length = 0;
vm.runInContext('applySound("auto", false); applyTheme("classic"); play("finish")', ctx);
ok(tones.length === 5, 'fanfarria final del tema clásico: ' + tones.length);
vm.runInContext('applyTheme("classic"); applySound("auto", false)', ctx);

vm.runInContext('sound = "auto"; toggleMute()', ctx);
ok(vm.runInContext('sound', ctx) === 'off' && store['cr.sound'] === 'off', 'mute rápido silencia');
vm.runInContext('toggleMute()', ctx);
ok(vm.runInContext('sound', ctx) === 'auto' && store['cr.sound'] === 'auto', 'mute rápido reactiva');

// ---- tamaño de texto ----
vm.runInContext('applyTextSize("grande")', ctx);
ok(ctx.document.documentElement.dataset.text === 'grande', 'data-text grande');
ok(store['cr.text'] === 'grande' && vm.runInContext('textSize', ctx) === 'grande', 'tamaño persistido');
vm.runInContext('applyTextSize("normal")', ctx);
ok(!('text' in ctx.document.documentElement.dataset), 'normal quita data-text');
ok(store['cr.text'] === 'normal', 'normal persistido');
vm.runInContext('applyTextSize("gigante")', ctx);
ok(vm.runInContext('textSize', ctx) === 'normal', 'tamaño inválido cae a normal');

// ---- programa y presets ----
ok(vm.runInContext('program[0].speed + "/" + program[1].seconds', ctx) === '5.4/60', 'programa por defecto');
ok(els.phase.textContent.includes('5.4 km/h · 2 min'), 'resumen del programa: ' + els.phase.textContent);

vm.runInContext('applyPreset("suave")', ctx);
ok(vm.runInContext('program[0].speed + "/" + program[1].speed', ctx) === '4.5/7', 'preset suave');
ok(vm.runInContext('preset', ctx) === 'suave' && store['cr.preset'] === 'suave', 'preset persistido');
ok(JSON.parse(store['cr.program'])[0].speed === 4.5, 'programa persistido');
ok(els.phase.textContent.includes('4.5 km/h'), 'resumen tras preset: ' + els.phase.textContent);

const sched = vm.runInContext('buildSchedule(30, program)', ctx);
ok(sched[0].speed === 4.5 && sched[1].speed === 7, 'calendario con el programa activo');

const beforeProgram = store['cr.program'];
ok(vm.runInContext('applyProgram([{speed:0,seconds:60},{speed:8,seconds:60}])', ctx) === false,
  'programa inválido rechazado');
ok(store['cr.program'] === beforeProgram, 'no se persiste un programa inválido');

document.getElementById('slowSpeed').value = '5.0';
document.getElementById('slowMin').value = '2.5';
document.getElementById('fastSpeed').value = '8.0';
document.getElementById('fastMin').value = '1';
ok(vm.runInContext('applyProgram(readProgramInputs())', ctx) === true, 'programa desde los inputs');
ok(vm.runInContext('program[0].seconds', ctx) === 150, 'minutos a segundos: ' + vm.runInContext('program[0].seconds', ctx));
ok(vm.runInContext('preset', ctx) === 'custom', 'edición manual = personalizado');
vm.runInContext('applyPreset("actual")', ctx);

// ---- récords ----
ok(vm.runInContext('scores.length', ctx) === 0, 'sin récords al cargar');
const save = vm.runInContext('saveScore', ctx);
ok(save({ min: 30, est: 3.23, real: null, pts: 2300, lvl: 3, date: '16/12' }) === true,
  'primera sesión = récord');
ok(save({ min: 30, est: 2.5, real: 2.4, pts: 1500, lvl: 2, date: '15/12' }) === false,
  'puntuación menor no es récord');
ok(save({ min: 30, est: 3.3, real: null, pts: 2600, lvl: 4, date: '14/12' }) === true,
  'puntuación mayor = récord');
ok(save({ min: 60, est: 6.4, real: null, pts: 5000, lvl: 6, date: '13/12' }) === true,
  'récord de 60 min');
vm.runInContext('minutes = 30; renderScores()', ctx);
ok(/2600/.test(els.scores.innerHTML) && !/5000/.test(els.scores.innerHTML),
  'récords filtrados por duración');
ok(els.scores.innerHTML.indexOf('2600') < els.scores.innerHTML.indexOf('2300'),
  'récords ordenados por puntos');
ok(els.scoresEmpty.hidden === true, 'sin mensaje de vacío con récords');
vm.runInContext('minutes = 60; renderScores()', ctx);
ok(/5000/.test(els.scores.innerHTML), 'récord de 60 visible');
vm.runInContext('scores = []; minutes = 30; renderScores()', ctx);
ok(els.scoresEmpty.hidden === false, 'mensaje de vacío sin récords');
const validScores = vm.runInContext(
  '[validScore({pts:1}), validScore({min:30,est:1,real:null,pts:10,lvl:1,date:"16/12"})]', ctx);
ok(validScores[0] === false && validScores[1] === true, 'validación de entradas de récord');
ok(/^\d{2}\/\d{2}$/.test(vm.runInContext('fmtScoreDate(Date.now())', ctx)), 'fecha dd/mm');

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
  // La distancia opcional no debe impedir que una cinta controlable pueda iniciar.
  const controlPoint = {
    async startNotifications() {},
    addEventListener() {},
    async writeValue() {},
  };
  const service = {
    getCharacteristic(uuid) {
      return uuid === 0x2ad9 ? Promise.resolve(controlPoint) : new Promise(() => {});
    },
  };
  const treadmill = {
    name: 'Cinta de prueba',
    addEventListener() {},
    removeEventListener() {},
    gatt: {
      connected: true,
      async connect() { return { getPrimaryService: async () => service }; },
      disconnect() { this.connected = false; },
    },
  };
  ctx.navigator.bluetooth = { requestDevice: async () => treadmill };
  els.start.disabled = true;
  await ctx.connect();
  ok(!els.start.disabled && !els.disconnect.hidden && els.connect.hidden,
    'Iniciar habilitado aunque falten los datos opcionales');
  ok(els.status.textContent.includes('Conectada'), 'conexión lista: ' + els.status.textContent);
  ctx.onDisconnected();
  ok(els.start.disabled, 'desconexión deshabilita Iniciar');

  treadmill.gatt.connected = true;
  service.getCharacteristic = async () => { throw new Error('control no disponible'); };
  await ctx.connect();
  ok(els.start.disabled && !els.connect.hidden && !els.connect.disabled,
    'control FTMS ausente mantiene Iniciar deshabilitado y permite reintentar');
  ok(els.status.textContent.includes('control FTMS'), 'error de control visible: ' + els.status.textContent);

  const immediateTimeout = ctx.setTimeout;
  ctx.setTimeout = () => 1; // la cinta responde antes de agotar el plazo
  service.getCharacteristic = async () => controlPoint;
  controlPoint.writeValue = async () => ctx.onControlResponse({
    target: { value: new DataView(new Uint8Array([0x80, 0x00, 0x05]).buffer) },
  });
  treadmill.gatt.connected = true;
  await ctx.connect();
  ok(!els.start.disabled, 'la conexión no espera Request Control');
  ok(!await ctx.sendCommand([0x07]), 'control rechazado impide enviar Start');
  controlPoint.writeValue = async () => { throw new Error('falló escritura'); };
  ok(!await ctx.sendCommand([0x07]), 'error al solicitar control impide enviar Start');
  ctx.onDisconnected();

  const connectionWrites = [];
  controlPoint.writeValue = async bytes => {
    connectionWrites.push(bytes[0]);
    if (bytes[0] === 0x00) ctx.onControlResponse({
      target: { value: new DataView(new Uint8Array([0x80, 0x00, 0x01]).buffer) },
    });
  };
  service.getCharacteristic = uuid =>
    uuid === 0x2ad9 ? Promise.resolve(controlPoint) : new Promise(() => {});
  treadmill.gatt.connected = true;
  await ctx.connect();
  ctx.setTimeout = immediateTimeout;
  await els.start.onclick();
  ok(vm.runInContext('running', ctx) && connectionWrites.slice(0, 2).join(',') === '0,7' &&
    connectionWrites.filter(op => op === 0).length === 1,
    'control confirmado antes de Start, sin petición duplicada: ' + connectionWrites);
  vm.runInContext('hasControl = false; pendingControl = null', ctx);
  ctx.onControlResponse({
    target: { value: new DataView(new Uint8Array([0x80, 0x00, 0x01]).buffer) },
  });
  ok(vm.runInContext('hasControl', ctx), 'se registra una confirmación tardía de control');
  ctx.onDisconnected();

  let expire;
  ctx.setTimeout = (fn, ms) => {
    if (ms === 5000) expire = fn;
    else immediateTimeout(fn, ms);
    return 1;
  };
  let notificationsStarted;
  const pendingNotifications = new Promise(resolve => { notificationsStarted = resolve; });
  controlPoint.startNotifications = () => {
    notificationsStarted();
    return new Promise(() => {});
  };
  treadmill.gatt.connected = true;
  const connecting = ctx.connect();
  await pendingNotifications;
  expire();
  await connecting;
  ok(els.start.disabled && !els.connect.disabled && !treadmill.gatt.connected &&
    els.status.textContent.includes('Tiempo agotado: activar las respuestas'),
    'si la suscripción se atasca, se informa del paso y se puede reconectar');

  controlPoint.startNotifications = async () => {};
  const stalledWrites = [];
  controlPoint.writeValue = bytes => {
    stalledWrites.push(bytes[0]);
    return new Promise(() => {});
  };
  treadmill.gatt.connected = true;
  await ctx.connect();
  ok(!els.start.disabled && stalledWrites.length === 0, 'Iniciar se habilita sin escribir comandos');
  const sending = ctx.sendCommand([0x07]);
  expire();
  ok(!await sending && stalledWrites.join(',') === '0' &&
    els.status.textContent.includes('Tiempo agotado: solicitar el control FTMS'),
    'una escritura pendiente no bloquea ni envía Start');
  ctx.onDisconnected();
  ctx.setTimeout = immediateTimeout;

  // Las cuatro duraciones generan el calendario y filtran récords por separado.
  for (const m of [90, 120]) {
    els['m' + m].onclick();
    ok(vm.runInContext('minutes', ctx) === m && els.scoreDur.textContent === m + ' min',
      'selección de ' + m + ' minutos');
    const plan = vm.runInContext(`buildSchedule(${m})`, ctx);
    ok(plan.length === m * 2 / 3 && plan.reduce((n, b) => n + b.seconds, 0) === m * 60,
      'calendario de ' + m + ' minutos');
  }
  els.m30.onclick();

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
    stopCalls = 0;
    machineStop = () => { stopCalls++; return true; };
    keepAwake = async () => {};
    setSpeed = () => true;
    control = {}; hasControl = true; minutes = 30;
    pausedElapsed = 0; isPaused = false; running = false; starting = false;
  `, ctx);

  await vm.runInContext('start()', ctx);
  ok(vm.runInContext('running && !starting && !isPaused', ctx), 'tras Iniciar: corriendo');
  ok(els.pause.hidden === false && els.stop.hidden === true && els.start.hidden === true,
    'tras Iniciar: solo Pausar');
  ok([30, 60, 90, 120].every(m => els['m' + m].disabled), 'duración bloqueada al correr');

  vm.runInContext('tick()', ctx);
  ok(vm.runInContext('lastSpeedIdx', ctx) === 0, 'primer tick fija el tramo 1');

  vm.runInContext('pause()', ctx);
  ok(vm.runInContext('isPaused && !running', ctx), 'tras Pausar');
  ok(vm.runInContext('stopCalls', ctx) === 1, 'Pausar detiene la cinta (Stop)');
  ok(els.delta.textContent.startsWith('Pausado') && els.delta.textContent.includes('cinta detenida'),
    'texto de pausa: ' + els.delta.textContent);
  ok(els.start.hidden === false && els.stop.hidden === false && els.pause.hidden === true,
    'en pausa: Reanudar + Detener');
  ok(els.delta.textContent.startsWith('Pausado'), 'texto de pausa: ' + els.delta.textContent);

  await vm.runInContext('start()', ctx); // reanudar
  ok(vm.runInContext('running && !isPaused && !starting', ctx), 'tras Reanudar');
  ok(vm.runInContext('lastSpeedIdx', ctx) === 0, 'Reanudar reenvía la velocidad del tramo');
  ok(els.pause.hidden === false && els.stop.hidden === true, 'tras Reanudar: solo Pausar');

  vm.runInContext('pause()', ctx);
  vm.runInContext('$("stop").onclick()', ctx);
  ok(vm.runInContext('!running && !isPaused && pausedElapsed === 0', ctx), 'Detener resetea');
  ok(els.start.hidden === false && els.start.disabled === false && els.stop.hidden === true,
    'tras Detener: Iniciar habilitado');
  ok([30, 60, 90, 120].every(m => !els['m' + m].disabled), 'duración habilitada al detener');
  ok(/Iniciar$/.test(els.start.innerHTML) && !/Iniciar.*Iniciar/.test(els.start.innerHTML),
    'etiqueta del botón sin duplicar texto: ' + els.start.innerHTML);
  ok(els.kmEst.textContent === '0,00' && els.kmRealWrap.hidden === true, 'Detener limpia distancias');

  for (const m of [90, 120]) {
    els['m' + m].onclick();
    await vm.runInContext('start()', ctx);
    ok(vm.runInContext('totalSeconds', ctx) === m * 60, 'sesión de ' + m + ' minutos');
    vm.runInContext('pausedElapsed = totalSeconds; runStart = Date.now(); tick()', ctx);
    ok(vm.runInContext('scores[scores.length - 1].min', ctx) === m,
      'récord guardado para ' + m + ' minutos');
    ok([30, 60, 90, 120].every(n => !els['m' + n].disabled),
      'duraciones habilitadas al completar ' + m + ' minutos');
  }
  els.m30.onclick();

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

  // ---- puntuación y niveles ----
  await vm.runInContext('start()', ctx);
  ok(String(els.score.textContent) === '0', 'puntos a 0 al iniciar: ' + els.score.textContent);
  const marks = els.marks.innerHTML;
  ok((marks.match(/<span/g) || []).length === 19, 'checkpoints por tramo: ' + (marks.match(/<span/g) || []).length);
  ok((marks.match(/class="lv"/g) || []).length === 4, 'checkpoints de nivel: ' + (marks.match(/class="lv"/g) || []).length);
  vm.runInContext('pausedElapsed = 121; runStart = Date.now(); tick()', ctx);
  ok(String(els.score.textContent) === '120', 'puntos en el tramo rápido (100 + 2 min): ' + els.score.textContent);
  vm.runInContext('pausedElapsed = 361; runStart = Date.now(); tick()', ctx);
  ok(vm.runInContext('lastSpeedIdx', ctx) === 4, 'salto al tramo 5');
  ok(vm.runInContext('level', ctx) === 2, 'nivel 2 tras 4 tramos: ' + vm.runInContext('level', ctx));
  ok(els.levelUp.textContent === 'NIVEL 2', 'aviso de nivel: ' + els.levelUp.textContent);
  ok(els.scoreLbl.textContent === 'puntos · nivel 2', 'nivel junto a los puntos: ' + els.scoreLbl.textContent);
  ok(vm.runInContext('combo', ctx) === 2, 'racha de tramos: ' + vm.runInContext('combo', ctx));
  ok(els.delta.textContent.includes('racha 2'), 'racha en el HUD: ' + els.delta.textContent);
  ok(String(els.score.textContent) === '460', 'puntos con 4 tramos y 6 min: ' + els.score.textContent);
  vm.runInContext('pause()', ctx);
  ok(vm.runInContext('combo', ctx) === 0, 'la pausa corta la racha');
  vm.runInContext('stopSession("test")', ctx);
  ok(els.score.textContent === '0' && vm.runInContext('level', ctx) === 1, 'Detener resetea puntos y nivel');
  ok(els.marks.innerHTML === '', 'Detener limpia los checkpoints');

  // ---- fin de sesión ----
  vm.runInContext('scores = [];', ctx);
  await vm.runInContext('start()', ctx);
  vm.runInContext('pausedElapsed = totalSeconds; runStart = Date.now(); tick()', ctx);
  ok(vm.runInContext('!running', ctx), 'el fin para el cronómetro');
  ok(els.delta.textContent.startsWith('¡Completado!'), 'texto de fin: ' + els.delta.textContent);
  ok(els.start.hidden === false && els.stop.hidden === true, 'fin: Iniciar visible');
  ok(vm.runInContext('scores.length', ctx) === 1, 'fin guarda la sesión en récords');
  ok(vm.runInContext('scores[0].min', ctx) === 30 && vm.runInContext('scores[0].pts', ctx) === 2300,
    'resumen guardado: ' + vm.runInContext('JSON.stringify(scores[0])', ctx));
  ok(JSON.parse(store['cr.scores']).length === 1, 'récord persistido');
  ok(els.levelUp.textContent.includes('¡RÉCORD!'), 'aviso de récord: ' + els.levelUp.textContent);

  // La desconexión durante una sesión desbloquea de nuevo todas las duraciones.
  await vm.runInContext('start()', ctx);
  vm.runInContext('onDisconnected()', ctx);
  ok([30, 60, 90, 120].every(m => !els['m' + m].disabled),
    'duraciones habilitadas tras desconectar');

  if (failures) {
    console.error(failures + ' fallo(s)');
    process.exit(1);
  }
  console.log('OK: selfCheck, cinta, estados, temas/sonidos/texto, programa, récords y HUD');
})();
