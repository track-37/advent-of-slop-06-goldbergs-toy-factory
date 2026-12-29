// Tiny particle system: smoke puffs, confetti, wood splinters.

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  grav: number;
  rot: number;
  vr: number;
  kind: 'puff' | 'confetti' | 'spark';
}

const CONFETTI = ['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#e67e22', '#ecf0f1'];

export class Fx {
  private list: Particle[] = [];

  burst(x: number, y: number, n: number, color: string, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.list.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - speed * 0.4,
        life: 0, max: 0.5 + Math.random() * 0.4,
        size: 1.5 + Math.random() * 2.5,
        color, grav: 500, rot: 0, vr: 0, kind: 'spark',
      });
    }
  }

  smoke(x: number, y: number, n = 8): void {
    for (let i = 0; i < n; i++) {
      this.list.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 30,
        vy: -30 - Math.random() * 40,
        life: 0, max: 0.9 + Math.random() * 0.6,
        size: 5 + Math.random() * 7,
        color: 'rgba(120,110,100,', grav: -20, rot: 0, vr: 0, kind: 'puff',
      });
    }
  }

  confetti(x: number, y: number, n = 60): void {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.0;
      const s = 150 + Math.random() * 210;
      this.list.push({
        x: x + (Math.random() - 0.5) * 30,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0, max: 1.8 + Math.random() * 0.9,
        size: 4 + Math.random() * 5,
        color: CONFETTI[i % CONFETTI.length] ?? '#e74c3c',
        grav: 300, rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 12, kind: 'confetti',
      });
    }
  }

  update(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      if (p === undefined) continue;
      p.life += dt;
      if (p.life >= p.max) {
        l.splice(i, 1);
        continue;
      }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.list) {
      const t = p.life / p.max;
      const a = p.kind === 'confetti' ? (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3) : 1 - t;
      if (p.kind === 'puff') {
        ctx.fillStyle = p.color + (0.35 * a).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + t * 1.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  clear(): void {
    this.list.length = 0;
  }

  count(): number {
    return this.list.length;
  }

  sample(): Array<{ x: number; y: number; kind: string }> {
    return this.list.slice(0, 5).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), kind: p.kind }));
  }
}