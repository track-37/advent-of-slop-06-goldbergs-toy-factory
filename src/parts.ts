// Builder kit: part kinds, their bodies, drawing and hit tests.

import { makeBody, type Body, type World } from './physics';

export type PartType = 'plank' | 'marble' | 'domino' | 'stick' | 'pad' | 'bucket' | 'magnet' | 'pulley';

export const PART_ORDER: PartType[] = ['plank', 'marble', 'domino', 'stick', 'pad', 'bucket', 'magnet', 'pulley'];

export const PART_LABEL: Record<PartType, string> = {
  plank: 'Plank',
  marble: 'Marble',
  domino: 'Domino',
  stick: 'Hinge stick',
  pad: 'Bounce pad',
  bucket: 'Tip bucket',
  magnet: 'Magnet',
  pulley: 'Pulley lift',
};

export interface PartSpec {
  hw: number;
  hh: number;
  r: number;
  m: number;
  rest: number;
  fric: number;
  isStatic: boolean;
}

export function partSpec(t: PartType): PartSpec {
  switch (t) {
    case 'plank':
      return { hw: 70, hh: 6, r: 0, m: 1, rest: 0.15, fric: 0.35, isStatic: true };
    case 'marble':
      return { hw: 0, hh: 0, r: 10, m: 1.2, rest: 0.35, fric: 0.05, isStatic: false };
    case 'domino':
      return { hw: 6, hh: 22, r: 0, m: 0.8, rest: 0.1, fric: 0.5, isStatic: false };
    case 'stick':
      return { hw: 45, hh: 5, r: 0, m: 1, rest: 0.2, fric: 0.4, isStatic: false };
    case 'pad':
      return { hw: 40, hh: 6, r: 0, m: 1, rest: 1.07, fric: 0.2, isStatic: true };
    case 'bucket':
    case 'magnet':
    case 'pulley':
      return { hw: 0, hh: 0, r: 0, m: 0, rest: 0, fric: 0, isStatic: true };
  }
}

/** Create the collision body for a single-body part (plank/marble/domino/stick/pad). */
export function makePartBody(t: PartType, x: number, y: number, angle: number): Body {
  const s = partSpec(t);
  const b = makeBody({
    shape: t === 'marble' ? 'circle' : 'box',
    kind: t,
    x,
    y,
    angle,
    r: s.r || 10,
    hw: s.hw || 10,
    hh: s.hh || 6,
    m: s.m || 1,
    rest: s.rest,
    fric: s.fric,
    isStatic: s.isStatic,
  });
  return b;
}

export function obbHit(b: Body, px: number, py: number, pad = 4): boolean {
  if (b.shape === 'circle') return Math.hypot(px - b.x, py - b.y) < b.r + pad;
  const c = Math.cos(-b.angle);
  const s = Math.sin(-b.angle);
  const dx = px - b.x;
  const dy = py - b.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) < b.hw + pad && Math.abs(ly) < b.hh + pad;
}

function woodBox(ctx: CanvasRenderingContext2D, b: Body, light: string, dark: string): void {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  const g = ctx.createLinearGradient(0, -b.hh, 0, b.hh);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(74,47,21,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,210,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-b.hw + 3, -b.hh + 2);
  ctx.lineTo(b.hw - 3, -b.hh + 2);
  ctx.stroke();
  ctx.restore();
}

/** Draw a single-body part. */
export function drawPart(ctx: CanvasRenderingContext2D, b: Body, ghost = false): void {
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.55;
  switch (b.kind) {
    case 'plank':
      woodBox(ctx, b, '#d8b078', '#a97c45');
      break;
    case 'domino':
      woodBox(ctx, b, '#e8dcc8', '#c9bda6');
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.fillStyle = 'rgba(90,70,50,0.5)';
      ctx.beginPath();
      ctx.arc(0, -b.hh * 0.45, 2, 0, Math.PI * 2);
      ctx.arc(0, b.hh * 0.45, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    case 'stick': {
      woodBox(ctx, b, '#c9a24a', '#a97e3f');
      // pin
      ctx.fillStyle = '#5d5d5d';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9a9a9a';
      ctx.beginPath();
      ctx.arc(b.x - 1, b.y - 1, 1.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'pad': {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      const g = ctx.createLinearGradient(0, -b.hh, 0, b.hh);
      g.addColorStop(0, '#7ec850');
      g.addColorStop(1, '#4e8f2f');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2, 5);
      ctx.fill();
      ctx.strokeStyle = '#2f5c1d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // springs underneath
      ctx.strokeStyle = 'rgba(60,60,60,0.7)';
      ctx.lineWidth = 1.5;
      for (const sx of [-b.hw * 0.6, 0, b.hw * 0.6]) {
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const yy = b.hh + i * 1.6;
          ctx.lineTo(sx + (i % 2 === 0 ? -3 : 3), yy);
        }
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'marble':
    case 'run': {
      const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.2, b.x, b.y, b.r * 1.25);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, '#a8d8ea');
      g.addColorStop(0.8, '#4a90b8');
      g.addColorStop(1, '#2c6285');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(b.x - b.r * 0.35, b.y - b.r * 0.42, b.r * 0.28, b.r * 0.18, -0.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

/** Build the static trio (floor + two walls) for a bucket or pulley basket. */
export function addBasket(world: World, kind: string, x: number, y: number, w: number, h: number): Body[] {
  const t = 5;
  const floor = makeBody({ shape: 'box', kind, x, y, hw: w, hh: t, isStatic: true, rest: 0.1, fric: 0.6 });
  const lw = makeBody({ shape: 'box', kind, x: x - w + t, y: y - h, hw: t, hh: h, isStatic: true, rest: 0.1, fric: 0.4 });
  const rw = makeBody({ shape: 'box', kind, x: x + w - t, y: y - h, hw: t, hh: h, isStatic: true, rest: 0.1, fric: 0.4 });
  world.add(floor);
  world.add(lw);
  world.add(rw);
  return [floor, lw, rw];
}

export function drawBasket(ctx: CanvasRenderingContext2D, bodies: Body[], tilt: number): void {
  const [floor, lw, rw] = bodies;
  if (floor === undefined || lw === undefined || rw === undefined) return;
  ctx.save();
  ctx.translate(floor.x, floor.y + 5);
  ctx.rotate(tilt);
  ctx.translate(-floor.x, -(floor.y + 5));
  woodBox(ctx, floor, '#b8b8c0', '#8a8a94');
  woodBox(ctx, lw, '#c9c9d2', '#9a9aa4');
  woodBox(ctx, rw, '#c9c9d2', '#9a9aa4');
  ctx.restore();
}