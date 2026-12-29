// The gnome factory: six stations on a rail, six cup buttons, one strict order.
// One gnome rides a trolley from station to station as the steps complete.

import * as audio from './audio';

export interface StepDef {
  name: string;
  short: string;
}

export const STEPS: StepDef[] = [
  { name: 'BODY PLACED', short: 'body' },
  { name: 'BOTTOM PAINTED', short: 'paint' },
  { name: 'NOSE ATTACHED', short: 'nose' },
  { name: 'HAT PLACED', short: 'hat' },
  { name: 'SHOES ATTACHED', short: 'shoes' },
  { name: 'FINISHED!', short: 'done' },
];

export const STEP_TIME = 1.2;

const PAINTS = ['#c0392b', '#2e86c1', '#27ae60', '#8e44ad', '#d35400', '#16a085'];

export type PressResult = 'ok' | 'order' | 'fast' | 'done';

export interface FactoryLayout {
  xs: number[];
  benchY: number;
  cupY: number;
  R: number;
  pad: number;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export class Factory {
  step = 0;
  busyUntil = -1;
  stepStartedAt = -10;
  errorText = '';
  errorUntil = -10;
  errorStation = -1;
  shake = 0;
  finishedAt = -10;
  resets = 0;
  private gnomeX = -1;

  paintColor(): string {
    return PAINTS[this.resets % PAINTS.length] ?? '#c0392b';
  }

  reset(): void {
    this.step = 0;
    this.busyUntil = -1;
    this.stepStartedAt = -10;
    this.errorText = '';
    this.errorUntil = -10;
    this.errorStation = -1;
    this.shake = 0;
    this.finishedAt = -10;
    this.resets++;
    this.gnomeX = -1;
  }

  press(i: number, now: number): PressResult {
    if (i < 0 || i >= STEPS.length) return 'order';
    if (now < this.busyUntil) {
      const working = STEPS[Math.max(0, this.step - 1)] ?? STEPS[0]!;
      this.fail(i, now, `Hold your horses — the ${working.short} station is still working!`);
      return 'fast';
    }
    if (this.step >= STEPS.length) {
      this.fail(i, now, 'This gnome is finished! Press "Make another" for a new one.');
      return 'done';
    }
    if (i !== this.step) {
      const msg =
        i < this.step
          ? `Already done — the ${STEPS[i]!.short} is history.`
          : `Not yet! First: ${STEPS[this.step]!.name.toLowerCase()}.`;
      this.fail(i, now, msg);
      return 'order';
    }
    this.step++;
    this.stepStartedAt = now;
    this.busyUntil = now + STEP_TIME;
    if (this.step >= STEPS.length) this.finishedAt = now;
    return 'ok';
  }

  private fail(i: number, now: number, msg: string): void {
    this.errorText = msg;
    this.errorUntil = now + 2.2;
    this.errorStation = i;
    this.shake = 1;
  }

  layout(W: number, factoryTop: number, fh: number): FactoryLayout {
    const pad = Math.max(46, W * 0.075);
    const span = W - pad * 2;
    const xs: number[] = [];
    for (let i = 0; i < 6; i++) xs.push(pad + (span * (i + 0.5)) / 6);
    const R = Math.min(Math.max(fh * 0.14, 16), 46);
    // cups hang at the machine's base line on the board, so a trough rolling
    // along the board clicks them as it passes; the bench below stays clear
    return { xs, benchY: factoryTop + fh * 0.52, cupY: factoryTop - 52, R, pad };
  }

  cupPos(i: number, L: FactoryLayout): { x: number; y: number } {
    return { x: L.xs[i] ?? 0, y: L.cupY };
  }

  private now = 0;

  tick(now: number, dt: number, L: FactoryLayout): void {
    this.now = now;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const working = now < this.busyUntil && this.step >= 1;
    const target = this.step >= 6 ? 5 : working ? this.step - 1 : Math.min(this.step, 5);
    if (this.gnomeX < 0) this.gnomeX = target;
    const tx = L.xs[target] ?? 0;
    const k = Math.min(1, dt * 4.5);
    this.gnomeX += (tx - this.gnomeX) * k;
    if (Math.abs(tx - this.gnomeX) < 0.5) this.gnomeX = tx;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    W: number,
    factoryTop: number,
    fh: number,
    now: number,
    marbleInCup: number | null,
  ): void {
    const L = this.layout(W, factoryTop, fh);
    // workbench backdrop
    const g = ctx.createLinearGradient(0, factoryTop, 0, factoryTop + fh);
    g.addColorStop(0, '#5d4023');
    g.addColorStop(0.12, '#6b4a29');
    g.addColorStop(1, '#3e2a16');
    ctx.fillStyle = g;
    ctx.fillRect(0, factoryTop, W, fh);
    ctx.fillStyle = '#8a6136';
    ctx.fillRect(0, factoryTop, W, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, factoryTop + 4, W, 3);

    this.drawRail(ctx, W, L);
    for (let i = 0; i < 6; i++) this.drawStationPost(ctx, L.xs[i] ?? 0, L, now, i);
    this.drawTrolley(ctx, L, now);
    for (let i = 0; i < 6; i++) {
      const x = L.xs[i] ?? 0;
      this.drawCup(ctx, x, L.cupY, L.R, i === this.step && this.step < 6, now, i);
      if (marbleInCup === i) this.drawMarbleInCup(ctx, x, L.cupY, L.R);
    }
    this.drawStatus(ctx, W, factoryTop, now);
    this.drawToast(ctx, W, factoryTop, fh, now);
  }

  private drawRail(ctx: CanvasRenderingContext2D, W: number, L: FactoryLayout): void {
    const y = L.benchY + L.R * 0.32;
    // sleepers
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 8; x < W; x += 26) ctx.fillRect(x, y + 3, 14, 5);
    // rails
    ctx.strokeStyle = '#9aa0a6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.moveTo(0, y + 6);
    ctx.lineTo(W, y + 6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y - 1);
    ctx.lineTo(W, y - 1);
    ctx.stroke();
  }

  private drawStationPost(ctx: CanvasRenderingContext2D, x: number, L: FactoryLayout, now: number, i: number): void {
    const { benchY, R } = L;
    const topY = benchY - R * 2.6;
    // post
    ctx.fillStyle = '#6b4a29';
    ctx.fillRect(x - 4, topY, 8, benchY - topY);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x + 1, topY, 3, benchY - topY);
    // lamp
    const done = i < this.step;
    const active = i === this.step && this.step < 6;
    const col = done ? '#7ec850' : active ? `rgba(255,214,110,${(0.55 + 0.45 * Math.sin(now * 6)).toFixed(3)})` : '#4a3a28';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, topY - 6, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a2a16';
    ctx.lineWidth = 2;
    ctx.stroke();
    // station number tag on the post
    ctx.fillStyle = '#c9a24a';
    ctx.beginPath();
    ctx.roundRect(x - 9, topY + 8, 18, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#4a3210';
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x, topY + 15);
  }

  private stageProgress(i: number, now: number): number {
    if (i < this.step - 1) return 1;
    if (i === this.step - 1) return clamp01((now - this.stepStartedAt) / STEP_TIME);
    return 0;
  }

  private drawTrolley(ctx: CanvasRenderingContext2D, L: FactoryLayout, now: number): void {
    const { benchY, R } = L;
    const x = this.gnomeX < 0 ? (L.xs[0] ?? 0) : this.gnomeX;
    const dx = Math.abs((L.xs[Math.min(this.step, 5)] ?? 0) - x);
    const hop = Math.sin(clamp01(dx / 60) * Math.PI) * 10;
    const railY = benchY + R * 0.32;
    const shakeOff = Math.sin(now * 70) * 6 * this.shake * this.shake;
    ctx.save();
    ctx.translate(shakeOff, -hop);
    // trolley board + wheels
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath();
    ctx.roundRect(x - R * 0.95, benchY - 2, R * 1.9, 7, 3);
    ctx.fill();
    ctx.fillStyle = '#2b2b2b';
    for (const wx of [x - R * 0.6, x + R * 0.6]) {
      ctx.beginPath();
      ctx.arc(wx, railY + 1, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(x, benchY - 1, R * 0.9, R * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    const prog = [
      this.stageProgress(0, now),
      this.stageProgress(1, now),
      this.stageProgress(2, now),
      this.stageProgress(3, now),
      this.stageProgress(4, now),
    ];
    const celebrate = this.step >= 6 ? now - this.finishedAt : null;
    this.drawGnome(ctx, x, benchY - 2, R, prog, this.paintColor(), celebrate);
    ctx.restore();
  }

  private drawGnome(
    ctx: CanvasRenderingContext2D,
    x: number,
    groundY: number,
    R: number,
    prog: number[],
    paint: string,
    celebrate: number | null,
  ): void {
    ctx.save();
    if (celebrate !== null && celebrate >= 0) {
      const ang = Math.sin(celebrate * 10) * 0.10 * Math.exp(-celebrate * 0.8);
      const hop = Math.abs(Math.sin(celebrate * 5)) * 9 * Math.exp(-celebrate * 0.8);
      ctx.translate(x, groundY - hop);
      ctx.rotate(ang);
      ctx.translate(-x, -groundY);
    }
    const cy = groundY - R;
    // body: turned wood ball
    const bodyP = prog[0] ?? 0;
    if (bodyP > 0) {
      const drop = (1 - easeOutCubic(bodyP)) * -R * 2.2;
      const squash = bodyP > 0.85 ? 1 + Math.sin(((bodyP - 0.85) / 0.15) * Math.PI) * 0.12 : 1;
      ctx.save();
      ctx.translate(x, cy + drop);
      ctx.scale(1 / squash, squash);
      const bg = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.2, 0, 0, R * 1.1);
      bg.addColorStop(0, '#e6c08c');
      bg.addColorStop(0.6, '#cf9f63');
      bg.addColorStop(1, '#a97c45');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(122,82,42,0.35)';
      ctx.lineWidth = 1;
      for (const rr of [0.55, 0.8]) {
        ctx.beginPath();
        ctx.arc(0, 0, R * rr, -0.6, 1.8);
        ctx.stroke();
      }
      // painted bottom half rises in
      const paintP = prog[1] ?? 0;
      if (paintP > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.clip();
        const h = R * paintP;
        ctx.fillStyle = paint;
        ctx.fillRect(-R, R - h, R * 2, h);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(-R, R - h, R * 2, 2.5);
        ctx.restore();
      }
      ctx.restore();
    }
    // shoes: black balls popping in
    const shoeP = prog[4] ?? 0;
    if (shoeP > 0) {
      for (let s = 0; s < 2; s++) {
        const t = clamp01(shoeP * 1.4 - s * 0.25);
        if (t <= 0) continue;
        const sc = easeOutBack(t);
        const sx = x + (s === 0 ? -R * 0.5 : R * 0.5);
        ctx.fillStyle = '#1b1b1b';
        ctx.beginPath();
        ctx.arc(sx, groundY - R * 0.16, R * 0.2 * sc, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(sx - R * 0.06, groundY - R * 0.22, R * 0.06 * sc, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // nose: tan ball popping out from under the hat line
    const noseP = prog[2] ?? 0;
    if (noseP > 0) {
      const sc = easeOutBack(noseP);
      const ny = cy - R * 0.18;
      const ng = ctx.createRadialGradient(x - R * 0.08, ny - R * 0.08, R * 0.04, x, ny, R * 0.3);
      ng.addColorStop(0, '#f4d7b0');
      ng.addColorStop(1, '#d9a86e');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(x, ny, R * 0.26 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(122,82,42,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // hat: cone dropping on with a bounce
    const hatP = prog[3] ?? 0;
    if (hatP > 0) {
      const yOff = -(1 - easeOutCubic(hatP)) * R * 2.4;
      // base sits ON the circumference (top of the head), not sunk inside the
      // ball: the rim ellipse's lower sliver then reads as the hat seated on it
      const baseY = cy - R * 0.95 + yOff;
      const apexY = baseY - R * 1.35;
      const hw = R * 0.62;
      ctx.save();
      // rim FIRST, behind the cone: only its lower sliver shows below the base
      // line, reading as the hat's edge wrapping the head. An ellipse painted
      // over the cone body reads as an open cavity — inside-out hat.
      ctx.fillStyle = '#5e1a12';
      ctx.beginPath();
      ctx.ellipse(x, baseY, hw, R * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      const hg = ctx.createLinearGradient(x - hw, 0, x + hw, 0);
      hg.addColorStop(0, '#8e2b20');
      hg.addColorStop(0.45, '#c0453a');
      hg.addColorStop(1, '#7c241b');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(x - hw, baseY);
      ctx.quadraticCurveTo(x - hw * 0.4, baseY - R * 0.9, x, apexY);
      ctx.quadraticCurveTo(x + hw * 0.4, baseY - R * 0.9, x + hw, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f5f0e6';
      ctx.beginPath();
      ctx.arc(x, apexY, R * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCup(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    R: number,
    active: boolean,
    now: number,
    i: number,
  ): void {
    const tw = R * 0.78;
    const bw = R * 0.55;
    const ch = R * 0.62;
    if (active) {
      const pulse = 0.55 + 0.35 * Math.sin(now * 5);
      ctx.strokeStyle = `rgba(255,214,110,${pulse.toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - ch * 0.4, tw * 1.35 + Math.sin(now * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    const cg = ctx.createLinearGradient(x - tw, 0, x + tw, 0);
    cg.addColorStop(0, '#9aa0a6');
    cg.addColorStop(0.35, '#e8eaed');
    cg.addColorStop(1, '#7d838a');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(x - tw, y - ch);
    ctx.lineTo(x - bw, y);
    ctx.lineTo(x + bw, y);
    ctx.lineTo(x + tw, y - ch);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#cfd4d9';
    ctx.beginPath();
    ctx.ellipse(x, y - ch, tw, tw * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath();
    ctx.ellipse(x, y - ch, tw * 0.8, tw * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    // number plate in front of the cup
    ctx.fillStyle = '#c9a24a';
    ctx.beginPath();
    ctx.arc(x, y + R * 0.34, R * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a3210';
    ctx.font = `700 ${Math.round(R * 0.24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x, y + R * 0.36);
  }

  private drawMarbleInCup(ctx: CanvasRenderingContext2D, x: number, y: number, R: number): void {
    const r = R * 0.34;
    const g = ctx.createRadialGradient(x - r * 0.3, y - R * 0.62 - r * 0.3, r * 0.2, x, y - R * 0.62, r * 1.2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, '#9fd4e8');
    g.addColorStop(1, '#3a7ca5');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - R * 0.62, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawStatus(ctx: CanvasRenderingContext2D, W: number, factoryTop: number, now: number): void {
    void W;
    const y = factoryTop + 20;
    const x0 = 18;
    for (let i = 0; i < 6; i++) {
      const px = x0 + i * 18;
      const done = i < this.step;
      const cur = i === this.step && this.step < 6;
      ctx.beginPath();
      ctx.arc(px, y, 6, 0, Math.PI * 2);
      if (done) {
        ctx.fillStyle = '#7ec850';
        ctx.fill();
      } else if (cur) {
        ctx.fillStyle = `rgba(255,214,110,${(0.6 + 0.4 * Math.sin(now * 5)).toFixed(3)})`;
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(247,232,201,0.5)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f7e8c9';
    const label =
      this.step >= 6
        ? 'FINISHED! A gnome for the ages.'
        : `STEP ${this.step + 1}/6 — ${STEPS[this.step]!.name}`;
    ctx.fillText(label, x0 + 6 * 18 + 8, y);
  }

  private drawToast(ctx: CanvasRenderingContext2D, W: number, factoryTop: number, fh: number, now: number): void {
    if (now >= this.errorUntil) return;
    const errStart = this.errorUntil - 2.2;
    const a = Math.min(clamp01((now - errStart) / 0.15), clamp01((this.errorUntil - now) / 0.35));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '600 15px system-ui, sans-serif';
    const tw = ctx.measureText(this.errorText).width;
    const w = tw + 36;
    const h = 34;
    const x = W / 2 - w / 2;
    const y = factoryTop + fh * 0.10;
    ctx.fillStyle = '#8a5a33';
    ctx.strokeStyle = '#4e3115';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe9c2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.errorText, W / 2, y + h / 2 + 1);
    ctx.restore();
  }
}

export function playPressSound(result: PressResult): void {
  if (result === 'ok') audio.ding();
  else if (result === 'fast' || result === 'order') audio.honk();
  else audio.pop();
}