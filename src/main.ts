// Goldberg's Toy Factory — round 1: board, factory, cup logic, hand-delivered marble.

import { Factory, STEPS } from './factory';
import { drawBoard, drawHopperMarble, hopperPos, hopperRight, type Hopper } from './board';
import { Fx } from './fx';
import * as audio from './audio';

const app = document.getElementById('app');
if (app === null) throw new Error('#app missing');

// --- DOM toolbar -----------------------------------------------------------
const bar = document.createElement('div');
bar.id = 'bar';
bar.style.cssText =
  'position:fixed;top:10px;left:12px;display:flex;gap:8px;align-items:center;z-index:5;';
const btnCss =
  'font:600 13px system-ui,sans-serif;color:#3a2a12;background:linear-gradient(#e8cf9a,#c9a24a);' +
  'border:2px solid #6e4d20;border-radius:8px;padding:6px 14px;cursor:pointer;box-shadow:0 2px 0 #6e4d20;';
const btnReset = document.createElement('button');
btnReset.textContent = 'Reset factory';
btnReset.style.cssText = btnCss;
const btnAgain = document.createElement('button');
btnAgain.textContent = 'Make another gnome';
btnAgain.style.cssText = btnCss + 'display:none;';
bar.append(btnReset, btnAgain);
app.append(bar);

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none;';
app.append(canvas);
const rawCtx = canvas.getContext('2d');
if (rawCtx === null) throw new Error('no 2d context');
const ctx: CanvasRenderingContext2D = rawCtx;

// --- state -----------------------------------------------------------------
const factory = new Factory();
const fx = new Fx();
const factoryTopFrac = 2 / 3;

interface Marble {
  x: number;
  y: number;
  r: number;
  phase: 'home' | 'drag' | 'toCup' | 'inCup' | 'return';
  t: number;
  fromX: number;
  fromY: number;
  cup: number;
}
const marble: Marble = { x: 0, y: 0, r: 10, phase: 'home', t: 0, fromX: 0, fromY: 0, cup: -1 };
let hopper: Hopper = { x: 80, y: 80, r: 10 };
let lastOk: { i: number; until: number } | null = null;
let W = 0;
let H = 0;
let factoryTop = 0;

function nowSec(): number {
  return performance.now() / 1000;
}

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  factoryTop = H * factoryTopFrac;
  hopper = hopperPos(W, factoryTop);
  marble.r = Math.min(Math.max((H - factoryTop) * 0.05, 8), 13);
  if (marble.phase === 'home') {
    marble.x = hopper.x;
    marble.y = hopper.y;
  }
}
const ro = new ResizeObserver(resize);
ro.observe(canvas);
resize();

// --- interaction -----------------------------------------------------------
function applyPress(i: number): void {
  const now = nowSec();
  const L = factory.layout(W, factoryTop, H - factoryTop);
  const c = factory.cupPos(i, L);
  const result = factory.press(i, now);
  if (result === 'ok') {
    audio.ding();
    marble.phase = 'toCup';
    marble.t = 0;
    marble.fromX = marble.x;
    marble.fromY = marble.y;
    marble.cup = i;
    lastOk = { i, until: now + 1.2 };
    fx.burst(c.x, c.y - L.R * 0.4, 10, '#ffd66e', 120);
    if (i === 5) {
      audio.whistle();
      fx.confetti(c.x, c.y - L.R * 2.2, 80);
    }
  } else {
    audio.honk();
    fx.smoke(c.x, c.y - L.R * 0.6, 9);
    marble.phase = 'return';
    marble.t = 0;
    marble.fromX = marble.x;
    marble.fromY = marble.y;
  }
}

function tryPressCup(px: number, py: number): void {
  const L = factory.layout(W, factoryTop, H - factoryTop);
  for (let i = 0; i < 6; i++) {
    const c = factory.cupPos(i, L);
    const d = Math.hypot(px - c.x, py - (c.y - L.R * 0.3));
    if (d < L.R * 1.7) {
      applyPress(i);
      return;
    }
  }
  // missed: marble hops back home
  marble.phase = 'return';
  marble.t = 0;
  marble.fromX = marble.x;
  marble.fromY = marble.y;
}

let dragOffX = 0;
let dragOffY = 0;
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  if (Math.hypot(px - marble.x, py - marble.y) < marble.r * 3) {
    marble.phase = 'drag';
    dragOffX = marble.x - px;
    dragOffY = marble.y - py;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // inactive pointer: drag still works via move events
    }
    audio.clack(1.2);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (marble.phase !== 'drag') return;
  const rect = canvas.getBoundingClientRect();
  marble.x = e.clientX - rect.left + dragOffX;
  marble.y = e.clientY - rect.top + dragOffY;
});
canvas.addEventListener('pointerup', (e) => {
  if (marble.phase !== 'drag') return;
  const rect = canvas.getBoundingClientRect();
  tryPressCup(e.clientX - rect.left, e.clientY - rect.top);
});

btnReset.addEventListener('click', () => {
  factory.reset();
  fx.clear();
  lastOk = null;
  marble.phase = 'return';
  marble.t = 0;
  marble.fromX = marble.x;
  marble.fromY = marble.y;
});
btnAgain.addEventListener('click', () => {
  btnReset.click();
});

// --- loop ------------------------------------------------------------------
let last = nowSec();
function frame(): void {
  requestAnimationFrame(frame);
  try {
    const now = nowSec();
    const dt = Math.min(0.05, Math.max(0, now - last));
    last = now;

    // marble phases
    if (marble.phase === 'home') {
      marble.x = hopper.x;
      marble.y = hopper.y;
    } else if (marble.phase === 'toCup') {
      marble.t = Math.min(1, marble.t + dt / 0.15);
      const c = factory.cupPos(marble.cup, factory.layout(W, factoryTop, H - factoryTop));
      const tx = c.x;
      const ty = c.y - L0().R * 0.55;
      marble.x = marble.fromX + (tx - marble.fromX) * marble.t;
      marble.y = marble.fromY + (ty - marble.fromY) * marble.t;
      if (marble.t >= 1) marble.phase = 'inCup';
    } else if (marble.phase === 'inCup') {
      if (lastOk !== null && now >= lastOk.until) {
        marble.phase = 'return';
        marble.t = 0;
        marble.fromX = marble.x;
        marble.fromY = marble.y;
        lastOk = null;
      }
    } else if (marble.phase === 'return') {
      marble.t = Math.min(1, marble.t + dt / 0.45);
      const e = 1 - (1 - marble.t) * (1 - marble.t);
      marble.x = marble.fromX + (hopper.x - marble.fromX) * e;
      marble.y = marble.fromY + (hopper.y - marble.fromY) * e - Math.sin(marble.t * Math.PI) * 40;
      if (marble.t >= 1) {
        marble.phase = 'home';
        lastOk = null;
      }
    }

    fx.update(dt);
    factory.tick(now, dt, factory.layout(W, factoryTop, H - factoryTop));
    btnAgain.style.display = factory.step >= 6 ? '' : 'none';

    // draw
    ctx.clearRect(0, 0, W, H);
    drawBoard(ctx, W, H, factoryTop, now);
    if (marble.phase !== 'inCup') {
      drawHopperMarble(ctx, hopper, marble.x, marble.y, marble.r);
      hopperRight(ctx, hopper);
    }
    const inCup = marble.phase === 'inCup' ? marble.cup : null;
    factory.draw(ctx, W, factoryTop, H - factoryTop, now, inCup);
    fx.draw(ctx);
  } catch (err) {
    (window as unknown as { lastFrameError?: string }).lastFrameError =
      err instanceof Error ? (err.stack ?? err.message) : String(err);
    console.error(err);
  }
}

function L0() {
  return factory.layout(W, factoryTop, H - factoryTop);
}

requestAnimationFrame(frame);

// --- debug handle for headless tests ---------------------------------------
(window as unknown as { factory: unknown }).factory = {
  press: (i: number) => factory.press(i, nowSec()),
  pressCup: (i: number) => applyPress(i),
  reset: () => factory.reset(),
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
  marble: () => ({ x: marble.x, y: marble.y, phase: marble.phase }),
  particles: () => ({ count: fx.count(), sample: fx.sample() }),
  size: () => ({ W, H, factoryTop }),
};