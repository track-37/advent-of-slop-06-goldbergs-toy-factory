// The Goldberg board: a plywood panel with grain, screws, a brass plate and the marble hopper.

let cache: HTMLCanvasElement | null = null;
let cacheKey = '';

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function panel(W: number, H: number): HTMLCanvasElement {
  const key = `${W}x${H}`;
  if (cache !== null && cacheKey === key) return cache;
  const c = document.createElement('canvas');
  c.width = Math.max(1, W);
  c.height = Math.max(1, H);
  const ctx = c.getContext('2d');
  if (ctx === null) return c;
  const rnd = lcg(1931);
  // plywood base
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#d8a86e');
  g.addColorStop(0.5, '#cfa06a');
  g.addColorStop(1, '#c1935f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // grain streaks
  for (let i = 0; i < 70; i++) {
    const y = rnd() * H;
    const amp = 2 + rnd() * 6;
    const alpha = 0.04 + rnd() * 0.08;
    ctx.strokeStyle = `rgba(122,79,40,${alpha.toFixed(3)})`;
    ctx.lineWidth = 0.6 + rnd() * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const segs = 8;
    for (let s2 = 1; s2 <= segs; s2++) {
      const x = (W * s2) / segs;
      ctx.quadraticCurveTo(x - W / segs / 2, y + (rnd() - 0.5) * amp * 2, x, y + (rnd() - 0.5) * amp);
    }
    ctx.stroke();
  }
  // knots
  for (let i = 0; i < 6; i++) {
    const kx = rnd() * W;
    const ky = rnd() * H;
    const kr = 4 + rnd() * 9;
    for (let r = 3; r >= 1; r--) {
      ctx.strokeStyle = `rgba(110,70,35,${(0.10 + r * 0.05).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(kx, ky, kr * r * 0.4, kr * r * 0.26, rnd() * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // edge banding + screws
  ctx.strokeStyle = '#7a4f28';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = 'rgba(255,235,200,0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(7, 7, W - 14, H - 14);
  const screws: Array<[number, number]> = [
    [16, 16],
    [W - 16, 16],
    [16, H - 16],
    [W - 16, H - 16],
  ];
  for (const [sx, sy] of screws) {
    ctx.fillStyle = '#b7ae9d';
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6d675c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy - 2);
    ctx.lineTo(sx + 3, sy + 2);
    ctx.stroke();
  }
  cache = c;
  cacheKey = key;
  return c;
}

export interface Hopper {
  x: number;
  y: number;
  r: number;
}

/** Hopper x sits above the first bucket station of the demo machine
 *  (cup 0 + 70px), so the run marble drops straight in and no ramp is
 *  needed anywhere on the board. */
export function hopperX(W: number): number {
  const pad = Math.max(46, W * 0.075);
  const span = W - pad * 2;
  return pad + span / 12 - 40;
}

export function hopperPos(W: number, factoryTop: number): Hopper {
  return { x: hopperX(W), y: factoryTop * 0.34, r: 10 };
}

export function drawBoard(ctx: CanvasRenderingContext2D, W: number, H: number, factoryTop: number, now: number): void {
  ctx.drawImage(panel(W, Math.max(1, Math.floor(factoryTop))), 0, 0);
  // brass title plate (skipped on narrow windows, where the toolbar owns the top)
  if (W >= 860) {
    const pw = Math.min(420, W * 0.5);
  const ph = 46;
  const px = W / 2 - pw / 2;
  const py = 14;
  const pg = ctx.createLinearGradient(0, py, 0, py + ph);
  pg.addColorStop(0, '#e3c078');
  pg.addColorStop(0.5, '#c9a24a');
  pg.addColorStop(1, '#a97e3f');
  ctx.fillStyle = pg;
  ctx.strokeStyle = '#6e4d20';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4a3210';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 17px Georgia, serif';
  ctx.fillText("GOLDBERG'S TOY FACTORY", W / 2, py + ph * 0.36);
  ctx.font = '600 10px Georgia, serif';
  ctx.fillText('Nº 6 · GNOME ASSEMBLY LINE · SELF-OPERATING SINCE 1931', W / 2, py + ph * 0.74);
  }

  // hopper: strings + left plank (marble is drawn between the planks by main)
  const hp = hopperPos(W, factoryTop);
  ctx.strokeStyle = 'rgba(90,60,30,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(hp.x - hp.r * 2.4, 0);
  ctx.lineTo(hp.x - hp.r * 2.0, hp.y - hp.r * 2.0);
  ctx.moveTo(hp.x + hp.r * 2.4, 0);
  ctx.lineTo(hp.x + hp.r * 2.0, hp.y - hp.r * 2.0);
  ctx.stroke();
  const fg = ctx.createLinearGradient(hp.x - hp.r * 2.4, 0, hp.x + hp.r * 2.4, 0);
  fg.addColorStop(0, '#8a5a33');
  fg.addColorStop(0.5, '#a97c45');
  fg.addColorStop(1, '#7a4f28');
  ctx.fillStyle = fg;
  // left plank
  ctx.beginPath();
  ctx.moveTo(hp.x - hp.r * 2.6, hp.y - hp.r * 2.2);
  ctx.lineTo(hp.x - hp.r * 1.0, hp.y + hp.r * 0.4);
  ctx.lineTo(hp.x - hp.r * 1.0, hp.y + hp.r * 1.1);
  ctx.lineTo(hp.x - hp.r * 3.0, hp.y - hp.r * 1.6);
  ctx.closePath();
  ctx.fill();
  // neck label
  ctx.fillStyle = 'rgba(74,50,16,0.75)';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ONE MARBLE', hp.x, hp.y + hp.r * 2.6);
  void now;
}

/** Right funnel plank, drawn after the marble so the marble nests in the neck. */
export function hopperRight(ctx: CanvasRenderingContext2D, hp: Hopper): void {
  const fg = ctx.createLinearGradient(hp.x - hp.r * 2.4, 0, hp.x + hp.r * 2.4, 0);
  fg.addColorStop(0, '#8a5a33');
  fg.addColorStop(0.5, '#a97c45');
  fg.addColorStop(1, '#7a4f28');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(hp.x + hp.r * 2.6, hp.y - hp.r * 2.2);
  ctx.lineTo(hp.x + hp.r * 1.0, hp.y + hp.r * 0.4);
  ctx.lineTo(hp.x + hp.r * 1.0, hp.y + hp.r * 1.1);
  ctx.lineTo(hp.x + hp.r * 3.0, hp.y - hp.r * 1.6);
  ctx.closePath();
  ctx.fill();
}

/** Draw the resting marble inside the hopper mouth. */
export function drawHopperMarble(ctx: CanvasRenderingContext2D, hp: Hopper, x: number, y: number, r: number): void {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r * 1.25);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, '#a8d8ea');
  g.addColorStop(0.8, '#4a90b8');
  g.addColorStop(1, '#2c6285');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.35, y - r * 0.42, r * 0.28, r * 0.18, -0.6, 0, Math.PI * 2);
  ctx.fill();
}