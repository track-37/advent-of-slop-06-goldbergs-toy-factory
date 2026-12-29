// Goldberg's Toy Factory — build mode + run mode on a custom 2D physics world.

import { Factory, STEPS } from './factory';
import { drawBoard, hopperPos, hopperRight, type Hopper } from './board';
import { Fx } from './fx';
import * as audio from './audio';
import { World, makeBody, setKinematic, type Body, type Sensor } from './physics';
import {
  PART_ORDER,
  PART_LABEL,
  makePartBody,
  drawPart,
  obbHit,
  addBasket,
  drawBasket,
  type PartType,
} from './parts';

const app = document.getElementById('app');
if (app === null) throw new Error('#app missing');

// --- DOM --------------------------------------------------------------------
const bar = document.createElement('div');
bar.id = 'bar';
bar.style.cssText = 'position:fixed;top:10px;left:12px;display:flex;gap:8px;align-items:center;z-index:5;';
const btnCss =
  'font:600 13px system-ui,sans-serif;color:#3a2a12;background:linear-gradient(#e8cf9a,#c9a24a);' +
  'border:2px solid #6e4d20;border-radius:8px;padding:6px 14px;cursor:pointer;box-shadow:0 2px 0 #6e4d20;';
const btnMode = document.createElement('button');
btnMode.textContent = '▶ Run';
btnMode.style.cssText = btnCss;
const btnReset = document.createElement('button');
btnReset.textContent = 'Reset factory';
btnReset.style.cssText = btnCss;
const btnAgain = document.createElement('button');
btnAgain.textContent = 'Make another gnome';
btnAgain.style.cssText = btnCss + 'display:none;';
bar.append(btnMode, btnReset, btnAgain);
app.append(bar);

const rail = document.createElement('div');
rail.id = 'rail';
rail.style.cssText =
  'position:fixed;left:10px;top:64px;display:flex;flex-direction:column;gap:6px;z-index:5;' +
  'background:rgba(62,42,22,0.85);border:2px solid #6e4d20;border-radius:10px;padding:8px;';
app.append(rail);

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none;';
app.append(canvas);
const rawCtx = canvas.getContext('2d');
if (rawCtx === null) throw new Error('no 2d context');
const ctx: CanvasRenderingContext2D = rawCtx;

// --- state ------------------------------------------------------------------
const factory = new Factory();
const fx = new Fx();
const world = new World();
const factoryTopFrac = 2 / 3;

let W = 0;
let H = 0;
let factoryTop = 0;
let hopper: Hopper = { x: 80, y: 80, r: 10 };
let mode: 'build' | 'run' = 'build';
let selected: PartType | null = null;
let ghostAngle = 0;
let mouseX = -100;
let mouseY = -100;
let hoverId = -1;
let runMarble: Body | null = null;
let shakeT = 0;
const pressLog: Array<{ i: number; t: number; result: string }> = [];

interface Mech {
  type: 'magnet' | 'bucket' | 'pulley';
  x: number;
  y: number;
  aim: number;
  speed: number;
  armed: boolean;
  held: Body | null;
  cool: number;
  bodies: Body[];
  sensor: Sensor;
  state: 'idle' | 'fill' | 'dump' | 'back' | 'wait' | 'done';
  t: number;
  tilt: number;
  heldId: number;
  released: boolean;
  ledge: Body | null;
  dip: number;
  latch: number;
  // bucket-station extras: a stored ball on a ledge that drops when the bucket
  // tips, and a solved eject velocity for the chain marble
  ledgeX: number;
  ledgeY: number;
  ball: Body | null;
  ejectVx: number;
  ejectVy: number;
}
const mechs = new Map<number, Mech>();
const cupSensors: Sensor[] = [];

function nowSec(): number {
  return performance.now() / 1000;
}

// --- layout / resize --------------------------------------------------------
function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  factoryTop = H * factoryTopFrac;
  hopper = hopperPos(W, factoryTop);
  const L = factory.layout(W, factoryTop, H - factoryTop);
  cupSensors.forEach((s, i) => {
    s.x = L.xs[i] ?? s.x;
    s.y = L.cupY - L.R * 0.5;
    s.r = L.R * 0.8;
  });
}
const ro = new ResizeObserver(resize);
ro.observe(canvas);
let lastClack = 0;
world.onImpact = (x, y, speed) => {
  const now = nowSec();
  if (speed > 380) fx.burst(x, y, Math.min(6, Math.round(speed / 120)), '#e8c39a', speed * 0.25);
  if (now - lastClack > 0.09) {
    lastClack = now;
    audio.clack(0.7 + Math.min(0.6, speed / 900));
  }
};

// --- world setup -------------------------------------------------------------
function addCupSensors(): void {
  const L = factory.layout(W, factoryTop, H - factoryTop);
  for (let i = 0; i < 6; i++) {
    const s = world.addSensor('cup' + i, L.xs[i] ?? 0, L.cupY - L.R * 0.5, L.R * 0.8);
    cupSensors.push(s);
  }
}

function addHopper(): void {
  // hopper is visual only: the run marble spawns centred in the neck with zero
  // velocity, so collision planks here only risk wedging it on the inner tips.
}

function spawnRunMarble(): void {
  if (runMarble !== null) return;
  runMarble = makeBody({ shape: 'circle', kind: 'run', x: hopper.x, y: hopper.y - 4, r: 8, m: 1, rest: 0.3, fric: 0.05 });
  world.add(runMarble);
  audio.release();
}

function removeRunMarble(): void {
  if (runMarble === null) return;
  runMarble.dead = true;
  world.bodies = world.bodies.filter((b) => b !== runMarble);
  runMarble = null;
}

// --- mechanisms ---------------------------------------------------------------
function placeMech(type: 'magnet' | 'bucket' | 'pulley', x: number, y: number, angle: number): void {
  if (type === 'magnet') {
    const base = makeBody({ shape: 'box', kind: 'magnet', x, y, hw: 16, hh: 7, isStatic: true, fric: 0.4 });
    world.add(base);
    const sensor = world.addSensor('mag' + world.bodies.length, x, y - 14, 16);
    mechs.set(base.id, {
      type, x, y, aim: angle, speed: 540, armed: true, held: null, cool: 0, bodies: [base], sensor,
      state: 'idle', t: 0, tilt: 0, heldId: -1, released: false, ledge: null, dip: 0, latch: 0,
      ledgeX: 0, ledgeY: 0, ball: null, ejectVx: 380, ejectVy: -220,
    });
  } else if (type === 'bucket') {
    const bodies = addBasket(world, 'bucket', x, y, 26, 20);
    const sensor = world.addSensor('bkt' + world.bodies.length, x, y - 8, 18);
    mechs.set(bodies[0]?.id ?? -1, {
      type, x, y, aim: 0, speed: 540, armed: true, held: null, cool: 0, bodies, sensor,
      state: 'idle', t: 0, tilt: 0, heldId: -1, released: false, ledge: null, dip: 0, latch: 0,
      ledgeX: 0, ledgeY: 0, ball: null, ejectVx: 380, ejectVy: -220,
    });
  } else {
    // wheel at (x,y); basket hangs on the right, ledge + stored ball on the
    // opposite (left) side so a released ball never falls into the basket
    const wheelY = y;
    const basket = addBasket(world, 'pulley', x, y + 46, 24, 16);
    const ledge = makeBody({ shape: 'box', kind: 'pulley', x: x - 70, y: y - 6, hw: 14, hh: 4, isStatic: true, fric: 0.5 });
    world.add(ledge);
    const held = makeBody({ shape: 'circle', kind: 'marble', x: x - 70, y: y - 16, r: 9, m: 1, rest: 0.3, fric: 0.3, kinematic: true });
    world.add(held);
    const sensor = world.addSensor('pul' + world.bodies.length, x, y + 38, 18);
    mechs.set(basket[0]?.id ?? -1, {
      type, x, y: wheelY, aim: 0, speed: 540, armed: true, held, cool: 0, bodies: [...basket, ledge, held], sensor,
      state: 'idle', t: 0, tilt: 0, heldId: held.id, released: false, ledge, dip: 0, latch: 0,
      ledgeX: 0, ledgeY: 0, ball: null, ejectVx: 380, ejectVy: -220,
    });
  }
}

function updateMechs(dt: number): void {
  for (const m of mechs.values()) {
    if (m.type === 'magnet') {
      if (m.held !== null && m.cool > 0) {
        m.cool -= dt;
        m.held.x = m.x;
        m.held.y = m.y - 14;
        m.held.vx = 0;
        m.held.vy = 0;
        if (m.cool <= 0) {
          setKinematic(m.held, false);
          const sp = m.speed;
          m.held.vx = Math.cos(m.aim) * sp;
          m.held.vy = Math.sin(m.aim) * sp;
          m.held = null;
          audio.pop();
          shakeT = 0.18;
          fx.burst(m.x, m.y - 14, 8, '#ffd66e', 140);
        }
      }
    } else if (m.type === 'bucket') {
      if (m.state === 'fill') {
        m.t += dt;
        if (m.t > 0.9) {
          m.state = 'dump';
          m.t = 0;
          const b = world.bodies.find((bb) => bb.id === m.heldId);
          if (b !== undefined && !b.dead) {
            b.vx = m.ejectVx;
            b.vy = m.ejectVy;
            audio.clack(0.9);
          }
          // the tip also drops the stored ball off its ledge, into a cup below
          if (m.ball !== null && !m.released) {
            m.released = true;
            if (m.ledge !== null) world.bodies = world.bodies.filter((x) => x !== m.ledge);
            setKinematic(m.ball, false);
            m.ball.vy = 20;
            audio.pop();
          }
          // open the dump side: the right wall leaves the world while tipping
          const rw = m.bodies[2];
          if (rw !== undefined) world.bodies = world.bodies.filter((x) => x !== rw);
        }
      } else if (m.state === 'dump') {
        m.t += dt;
        m.tilt = Math.min(1, m.t / 0.35) * 0.9;
        if (m.t > 0.55) {
          m.state = 'back';
          m.t = 0;
        }
      } else if (m.state === 'back') {
        m.t += dt;
        m.tilt = Math.max(0, 0.9 - m.t * 2.4);
        if (m.tilt <= 0) {
          m.state = 'idle';
          m.heldId = -1;
          const rw = m.bodies[2];
          if (rw !== undefined && !world.bodies.includes(rw)) world.bodies.push(rw);
        }
      }
    } else {
      if (m.state === 'idle' && m.t > 0) {
        m.t += dt;
        m.dip = Math.min(1, m.t / 0.4) * 24;
        m.latch = Math.min(1, m.t / 0.3) * 0.6;
        if (m.t > 0.15 && !m.released && m.held !== null) {
          m.released = true;
          setKinematic(m.held, false);
          m.held.vy = 20;
          // the ledge was only holding the ball: take it away so the ball falls
          if (m.ledge !== null) world.bodies = world.bodies.filter((x) => x !== m.ledge);
          audio.clack(1.1);
          m.state = 'done';
        }
      }
    }
  }
}

// --- press pipeline -----------------------------------------------------------
function applyPress(i: number): void {
  const now = nowSec();
  const L = factory.layout(W, factoryTop, H - factoryTop);
  const c = factory.cupPos(i, L);
  const result = factory.press(i, now);
  pressLog.push({ i, t: now, result });
  if (pressLog.length > 40) pressLog.shift();
  if (result === 'ok') {
    audio.ding();
    fx.burst(c.x, c.y - L.R * 0.4, 10, '#ffd66e', 120);
    if (i === 5) {
      audio.whistle();
      fx.confetti(c.x, c.y - L.R * 2.2, 80);
    }
  } else {
    audio.honk();
    fx.smoke(c.x, c.y - L.R * 0.6, 9);
  }
}

function pollWorld(): void {
  const entered = world.pollSensors(nowSec());
  for (const s of entered) {
    if (s.id.startsWith('cup')) {
      applyPress(Number(s.id.slice(3)));
    } else {
      for (const m of mechs.values()) {
        if (m.sensor !== s) continue;
        if (m.type === 'magnet') {
          if (m.armed && m.held === null) {
            const b = world.bodies.find((bb) => !bb.dead && bb.shape === 'circle' && Math.hypot(bb.x - s.x, bb.y - s.y) < s.r + 6);
            if (b !== undefined) {
              m.held = b;
              m.armed = false;
              m.cool = 0.9;
              setKinematic(b, true);
              b.vx = 0;
              b.vy = 0;
              b.av = 0;
            }
          }
        } else if (m.type === 'bucket') {
          if (m.state === 'idle') {
            const b = world.bodies.find((bb) => !bb.dead && bb.shape === 'circle' && Math.hypot(bb.x - s.x, bb.y - s.y) < s.r + 6);
            if (b !== undefined) {
              m.state = 'fill';
              m.t = 0;
              m.heldId = b.id;
            }
          }
        } else {
          if (!m.released) {
            m.t = 0.001;
          }
        }
      }
    }
  }
}

// --- build interaction ---------------------------------------------------------
function bodyAt(px: number, py: number): Body | null {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b === undefined || b.dead) continue;
    if (b.kind === 'hopper') continue;
    if (obbHit(b, px, py, 5)) return b;
  }
  return null;
}

function removeBody(b: Body): void {
  world.bodies = world.bodies.filter((x) => x !== b);
  world.joints = world.joints.filter((j) => j.body !== b);
  for (const [id, m] of mechs) {
    if (m.bodies.includes(b)) {
      world.bodies = world.bodies.filter((x) => !m.bodies.includes(x));
      world.sensors = world.sensors.filter((s) => s !== m.sensor);
      mechs.delete(id);
    }
  }
}

let dragBody: Body | null = null;
let dragOffX = 0;
let dragOffY = 0;

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.button === 2) return;
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  if (mode === 'build') {
    if (selected !== null) {
      placePart(selected, px, py, ghostAngle);
      return;
    }
    const b = bodyAt(px, py);
    if (b !== null) {
      dragBody = b;
      dragOffX = b.x - px;
      dragOffY = b.y - py;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore inactive pointer
      }
    }
  }
});
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouseX = e.clientX - rect.left;
  mouseY = e.clientY - rect.top;
  if (mode === 'build') {
    if (dragBody !== null) {
      const nx = mouseX + dragOffX;
      const ny = mouseY + dragOffY;
      const dx = nx - dragBody.x;
      const dy = ny - dragBody.y;
      const m = mechs.get(dragBody.id);
      if (m !== undefined) {
        for (const mb of m.bodies) {
          mb.x += dx;
          mb.y += dy;
          mb.placed.x += dx;
          mb.placed.y += dy;
        }
        m.sensor.x += dx;
        m.sensor.y += dy;
        m.x += dx;
        m.y += dy;
      } else {
        dragBody.x = nx;
        dragBody.y = ny;
        dragBody.placed.x = nx;
        dragBody.placed.y = ny;
      }
    } else {
      const b = bodyAt(mouseX, mouseY);
      hoverId = b?.id ?? -1;
    }
  }
});
canvas.addEventListener('pointerup', () => {
  dragBody = null;
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (mode !== 'build') return;
  const rect = canvas.getBoundingClientRect();
  const b = bodyAt(e.clientX - rect.left, e.clientY - rect.top);
  if (b !== null) removeBody(b);
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (mode !== 'build') return;
    e.preventDefault();
    const step = (e.deltaY > 0 ? 1 : -1) * (Math.PI / 12);
    if (selected !== null) {
      ghostAngle += step;
    } else {
      const b = bodyAt(mouseX, mouseY);
      if (b !== null) {
        const m = mechs.get(b.id);
        if (m !== undefined && m.type === 'magnet') {
          m.aim += step;
        } else {
          b.angle += step;
          b.placed.angle = b.angle;
        }
      }
    }
  },
  { passive: false },
);
window.addEventListener('keydown', (e) => {
  if (mode !== 'build') return;
  if (e.key === 'Escape') selected = null;
  if (e.key === 'r' || e.key === 'R') ghostAngle += Math.PI / 12;
  if ((e.key === 'Delete' || e.key === 'Backspace') && hoverId >= 0) {
    const b = world.bodies.find((bb) => bb.id === hoverId);
    if (b !== undefined) removeBody(b);
  }
});

function placePart(t: PartType, x: number, y: number, angle: number): void {
  if (t === 'bucket' || t === 'magnet' || t === 'pulley') {
    placeMech(t, x, y, angle);
    return;
  }
  const b = makePartBody(t, x, y, angle);
  world.add(b);
  if (t === 'stick') {
    world.joints.push({ body: b, lx: 0, ly: 0, px: x, py: y, damp: 0.004 });
  }
}

// --- mode / reset ---------------------------------------------------------------
function setMode(m: 'build' | 'run'): void {
  if (m === mode) return;
  mode = m;
  if (m === 'run') {
    selected = null;
    spawnRunMarble();
    btnMode.textContent = '⏸ Build';
  } else {
    removeRunMarble();
    btnMode.textContent = '▶ Run';
  }
  rail.style.opacity = m === 'run' ? '0.4' : '1';
  rail.style.pointerEvents = m === 'run' ? 'none' : 'auto';
  rail.style.display = m === 'run' ? 'none' : 'flex';
}

function resetAll(): void {
  factory.reset();
  world.resetAll();
  removeRunMarble();
  for (const m of mechs.values()) {
    m.armed = true;
    m.held = null;
    m.cool = 0;
    m.state = 'idle';
    m.t = 0;
    m.tilt = 0;
    m.heldId = -1;
    m.released = false;
    m.dip = 0;
    m.latch = 0;
  }
  // re-park pulley held balls
  for (const m of mechs.values()) {
    if (m.type === 'pulley' && m.held !== null) {
      setKinematic(m.held, true);
      m.held.x = (m.ledge?.x ?? m.held.x);
      m.held.y = (m.ledge?.y ?? 0) - 10;
      m.held.vx = 0;
      m.held.vy = 0;
      if (m.ledge !== null && !world.bodies.includes(m.ledge)) world.bodies.push(m.ledge);
    }
    if (m.type === 'bucket' && m.ball !== null) {
      setKinematic(m.ball, true);
      m.ball.x = m.ledgeX;
      m.ball.y = m.ledgeY - 10;
      m.ball.vx = 0;
      m.ball.vy = 0;
      if (m.ledge !== null && !world.bodies.includes(m.ledge)) world.bodies.push(m.ledge);
    }
  }
  for (const s of world.sensors) {
    s.inside.clear();
    s.fired = false;
    s.coolUntil = 0;
  }
  fx.clear();
  if (mode === 'run') spawnRunMarble();
}

btnMode.addEventListener('click', () => setMode(mode === 'build' ? 'run' : 'build'));
btnReset.addEventListener('click', resetAll);
btnAgain.addEventListener('click', resetAll);

// --- demo machine ---------------------------------------------------------------
/** Solve a launch for flight time t from (x0,y0) to (x1,y1): returns angle + speed.
 *  Choosing t per hop (not speed) makes the demo solvable at any window size. */
function solveLaunch(x0: number, y0: number, x1: number, y1: number, t: number): { angle: number; speed: number } {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const vx = dx / t;
  const vy = (dy - 450 * t * t) / t;
  return { angle: Math.atan2(vy, vx), speed: Math.hypot(vx, vy) };
}

function gameClear(): void {
  world.bodies.length = 0;
  world.joints.length = 0;
  world.sensors = world.sensors.filter((s) => s.id.startsWith('cup'));
  for (const s of world.sensors) {
    s.inside.clear();
    s.fired = false;
    s.coolUntil = 0;
  }
  mechs.clear();
  removeRunMarble();
}

function loadDemo(): void {
  const L = factory.layout(W, factoryTop, H - factoryTop);
  const xs = L.xs;
  gameClear();
  const dx = xs.length > 1 ? (xs[1] ?? 0) - (xs[0] ?? 0) : 120;
  const yT = factoryTop - 60; // trough top surface line
  // a trough rolling along the board's bottom edge clicks the cups (hung at
  // the board edge) as it passes; inline tip buckets carry the marble from
  // segment to segment and space the presses
  const mids: number[] = [];
  for (let i = 0; i < 5; i++) mids.push(((xs[i] ?? 0) + (xs[i + 1] ?? 0)) / 2);
  // trough segments with gaps for the inline buckets; bucket walls sit below
  // the rolling line so a marble rolls over them into the gap
  const segs: Array<[number, number, number]> = [];
  segs.push([(xs[0] ?? 0) - dx / 2, (mids[0] ?? 0) - 22, 0.05]);
  for (let i = 1; i < 5; i++) segs.push([(mids[i - 1] ?? 0) + 22, (mids[i] ?? 0) - 22, 0.05]);
  segs.push([(mids[4] ?? 0) + 22, (xs[5] ?? 0) + dx / 2, 0.05]);
  for (const [a, b, ang] of segs) {
    world.add(makeBody({ shape: 'box', kind: 'plank', x: (a + b) / 2, y: yT + 6, angle: ang, hw: (b - a) / 2, hh: 6, isStatic: true, fric: 0.02 }));
  }
  for (let i = 0; i < 5; i++) {
    placeMech('bucket', mids[i] ?? 0, yT + 46, 0);
    const m = [...mechs.values()].find((mm) => mm.type === 'bucket' && mm.x === (mids[i] ?? 0));
    if (m !== undefined) {
      m.ejectVx = dx / 4;
      m.ejectVy = -540;
    }
  }
  setMode('run');
}

const btnDemo = document.createElement('button');
btnDemo.textContent = 'Load demo machine';
btnDemo.style.cssText = btnCss;
btnDemo.addEventListener('click', loadDemo);
bar.append(btnDemo);

const btnHelp = document.createElement('button');
btnHelp.textContent = '?';
btnHelp.style.cssText = btnCss + 'padding:6px 11px;';
bar.append(btnHelp);

const help = document.createElement('div');
help.style.cssText =
  'position:fixed;right:12px;top:64px;width:270px;z-index:6;display:none;' +
  'background:rgba(62,42,22,0.94);border:2px solid #6e4d20;border-radius:10px;padding:12px 14px;' +
  'color:#f7e8c9;font:500 12px/1.5 system-ui,sans-serif;';
help.innerHTML =
  '<b style="font-size:13px">How the factory works</b><br>' +
  'Build: pick a part on the left, click the board to place it. Drag to move, ' +
  'wheel or <b>R</b> to rotate, right-click or <b>Del</b> to remove. ' +
  'Magnet arrows set the launch direction.<br><br>' +
  'Run: the single marble drops from the hopper. It must fall into the six cups ' +
  '<b>in order</b> (1 body → 2 paint → 3 nose → 4 hat → 5 shoes → 6 finished). ' +
  'Each station needs ~1.2 s, so too-quick or out-of-order cups get an honk, not a penalty.<br><br>' +
  'Parts: bounce pads return the marble to its drop height plus 25%. A tip bucket fills, ' +
  'tips and dumps to the right. A pulley lift hangs a basket on one side of the wheel and a ' +
  'stored ball on a ledge opposite: a marble in the basket dips it and drops the ledge ball ' +
  'clear of the basket. A magnet catches a marble, holds it, then fires it along its arrow.<br><br>' +
  'Stuck? <b>Reset factory</b> restarts the line without touching your board. ' +
  '<b>Load demo machine</b> builds a working six-magnet solution to dissect.';
btnHelp.addEventListener('click', () => {
  help.style.display = help.style.display === 'none' ? 'block' : 'none';
});
app.append(help);

// --- palette ---------------------------------------------------------------------
const tiles = new Map<PartType, HTMLDivElement>();
for (const t of PART_ORDER) {
  const tile = document.createElement('div');
  tile.style.cssText =
    'width:52px;padding:4px 2px;border-radius:8px;cursor:pointer;text-align:center;' +
    'border:2px solid transparent;color:#f7e8c9;font:600 9px system-ui,sans-serif;';
  const ic = document.createElement('canvas');
  ic.width = 44;
  ic.height = 30;
  ic.style.cssText = 'display:block;margin:0 auto;';
  const ictx = ic.getContext('2d');
  if (ictx !== null) {
    drawIcon(ictx, t);
  }
  const label = document.createElement('div');
  label.textContent = PART_LABEL[t];
  tile.append(ic, label);
  tile.title = PART_LABEL[t];
  tile.addEventListener('click', () => {
    selected = selected === t ? null : t;
    canvas.style.cursor = selected !== null ? 'crosshair' : 'default';
    for (const [k, el] of tiles) {
      el.style.borderColor = k === selected ? '#ffd66e' : 'transparent';
      el.style.background = k === selected ? 'rgba(255,214,110,0.15)' : 'transparent';
    }
  });
  tiles.set(t, tile);
  rail.append(tile);
}

function drawIcon(g: CanvasRenderingContext2D, t: PartType): void {
  g.clearRect(0, 0, 44, 30);
  const fake = makePartBody(t === 'bucket' || t === 'magnet' || t === 'pulley' ? 'plank' : t, 22, 15, 0);
  if (t === 'bucket') {
    g.fillStyle = '#b8b8c0';
    g.fillRect(10, 10, 24, 4);
    g.fillRect(10, 4, 4, 10);
    g.fillRect(30, 4, 4, 10);
  } else if (t === 'magnet') {
    g.fillStyle = '#8a5a33';
    g.fillRect(12, 16, 20, 8);
    g.strokeStyle = '#ffd66e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(22, 16);
    g.lineTo(34, 4);
    g.stroke();
    g.fillStyle = '#a8d8ea';
    g.beginPath();
    g.arc(22, 12, 4, 0, Math.PI * 2);
    g.fill();
  } else if (t === 'pulley') {
    g.strokeStyle = '#9a9aa4';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(22, 8, 6, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(16, 8);
    g.lineTo(16, 22);
    g.moveTo(28, 8);
    g.lineTo(28, 18);
    g.stroke();
    g.fillStyle = '#b8b8c0';
    g.fillRect(24, 18, 10, 6);
  } else {
    drawPart(g, fake);
  }
}

// --- loop --------------------------------------------------------------------------
let last = nowSec();
function frame(): void {
  requestAnimationFrame(frame);
  try {
    const now = nowSec();
    const dt = Math.min(0.1, Math.max(0, now - last));
    last = now;

    if (mode === 'run') {
      world.advance(dt);
      pollWorld();
      updateMechs(dt);
    }
    fx.update(dt);
    factory.tick(now, dt, factory.layout(W, factoryTop, H - factoryTop));

    btnAgain.style.display = factory.step >= 6 ? '' : 'none';

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shakeT > 0) {
      shakeT -= dt;
      ctx.translate((Math.random() - 0.5) * 6 * shakeT * 5, (Math.random() - 0.5) * 6 * shakeT * 5);
    }
    drawBoard(ctx, W, H, factoryTop, now);
    drawHopperFront(ctx);
    // parts + dynamics
    for (const b of world.bodies) {
      if (b.dead) continue;
      if (b.kind === 'hopper') continue;
      const m = mechs.get(b.id);
      if (m !== undefined && m.type === 'bucket') continue; // drawn with basket
      if (m !== undefined && m.type === 'pulley') continue;
      if (m !== undefined && m.type === 'magnet') continue;
      drawPart(ctx, b);
    }
    factory.draw(ctx, W, factoryTop, H - factoryTop, now, null);
    // mechanisms draw after the factory: mouth magnets and held marbles live in
    // the factory zone and must not be hidden behind the bench
    for (const m of mechs.values()) {
      if (m.type === 'bucket') {
        drawBasket(ctx, m.bodies, m.tilt);
      } else if (m.type === 'pulley') {
        drawPulley(ctx, m, now);
      } else {
        drawMagnet(ctx, m);
      }
    }
    if (mode === 'build') {
      ctx.save();
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(247,232,201,0.75)';
      for (const m of mechs.values()) {
        const label =
          m.type === 'magnet'
            ? 'catches a marble, fires it'
            : m.type === 'bucket'
              ? 'fills, tips, dumps'
              : 'basket dips, ledge ball drops';
        const ly = m.type === 'pulley' ? m.y + 74 : m.type === 'bucket' ? m.y + 26 : m.y + 16;
        ctx.fillText(label, m.x, ly);
      }
      ctx.restore();
    }
    fx.draw(ctx);
    if (mode === 'build' && selected !== null) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      if (selected === 'bucket' || selected === 'magnet' || selected === 'pulley') {
        ctx.strokeStyle = '#ffd66e';
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(mouseX - 26, mouseY - 20, 52, 40);
      } else {
        drawPart(ctx, makePartBody(selected, mouseX, mouseY, ghostAngle), true);
      }
      ctx.restore();
    }
    ctx.restore();
  } catch (err) {
    (window as unknown as { lastFrameError?: string }).lastFrameError =
      err instanceof Error ? (err.stack ?? err.message) : String(err);
    console.error(err);
  }
}

function drawHopperFront(ctx: CanvasRenderingContext2D): void {
  hopperRight(ctx, hopper);
}

function drawMagnet(ctx: CanvasRenderingContext2D, m: Mech): void {
  const base = m.bodies[0];
  if (base === undefined) return;
  drawPart(ctx, base);
  // aim arrow
  ctx.strokeStyle = m.armed ? '#ffd66e' : 'rgba(255,214,110,0.3)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(m.x, m.y - 14);
  ctx.lineTo(m.x + Math.cos(m.aim) * 26, m.y - 14 + Math.sin(m.aim) * 26);
  ctx.stroke();
  if (m.armed && m.held === null) {
    const g = ctx.createRadialGradient(m.x - 3, m.y - 17, 2, m.x, m.y - 14, 10);
    g.addColorStop(0, '#fff');
    g.addColorStop(1, '#4a90b8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(m.x, m.y - 14, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPulley(ctx: CanvasRenderingContext2D, m: Mech, now: number): void {
  void now;
  const [basketFloor] = m.bodies;
  const ledge = m.ledge;
  const dip = m.dip;
  // wheel + rope (rope follows the dipped basket and the tilted latch)
  ctx.strokeStyle = '#9a9aa4';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(m.x, m.y, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(m.x - 9, m.y);
  ctx.lineTo(ledge?.x ?? m.x - 70, (ledge?.y ?? m.y) - 2 - m.latch * 6);
  ctx.moveTo(m.x + 9, m.y);
  ctx.lineTo(basketFloor?.x ?? m.x, (basketFloor?.y ?? m.y) - 14 + dip);
  ctx.stroke();
  if (ledge !== null) {
    drawPart(ctx, ledge);
    // latch arm on the ledge, tilts when the basket pulls the rope
    ctx.save();
    ctx.translate(ledge.x + 10, ledge.y - 4);
    ctx.rotate(m.latch);
    ctx.strokeStyle = '#c9a24a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(0, dip);
  drawBasket(ctx, m.bodies.slice(0, 3), 0);
  ctx.restore();
  for (const b of m.bodies) {
    if (b.kind === 'marble') drawPart(ctx, b);
  }
}

requestAnimationFrame(frame);
resize();
addCupSensors();
addHopper();

// --- debug handle -------------------------------------------------------------------
(window as unknown as { factory: unknown }).factory = {
  press: (i: number) => factory.press(i, nowSec()),
  pressCup: (i: number) => applyPress(i),
  reset: resetAll,
  state: () => ({
    step: factory.step,
    busy: nowSec() < factory.busyUntil,
    finished: factory.step >= STEPS.length,
    errorText: factory.errorText,
  }),
  cups: () => {
    const L = factory.layout(W, factoryTop, H - factoryTop);
    return L.xs.map((x, i) => ({ i, x, y: factory.cupPos(i, L).y }));
  },
  size: () => ({ W, H, factoryTop }),
};
(window as unknown as { game: unknown }).game = {
  mode: () => mode,
  setMode,
  place: (t: PartType, x: number, y: number, angle = 0) => placePart(t, x, y, angle),
  bodies: () => world.bodies.filter((b) => !b.dead).map((b) => ({ id: b.id, kind: b.kind, x: b.x, y: b.y, vx: b.vx, vy: b.vy, angle: b.angle })),
  mechs: () => [...mechs.values()].map((m) => ({ type: m.type, x: m.x, y: m.y, state: m.state, armed: m.armed })),
  fx: () => fx.sample(),
  select: (t: PartType | null) => {
    selected = t;
  },
  clear: () => {
    gameClear();
  },
  addBox: (x: number, y: number, angle: number, hw: number, hh: number, fric: number) => {
    world.add(makeBody({ shape: 'box', kind: 'plank', x, y, angle, hw, hh, isStatic: true, fric }));
  },
  pressLog: () => pressLog.map((p) => ({ ...p })),
};