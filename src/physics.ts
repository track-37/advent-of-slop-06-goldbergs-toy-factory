// Compact 2D rigid-body engine: circles + oriented boxes, sequential impulses,
// revolute joints, kinematic scripting and trigger sensors. No dependencies.

export type Shape = 'circle' | 'box';

export interface Body {
  id: number;
  shape: Shape;
  kind: string;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  av: number;
  r: number;
  hw: number;
  hh: number;
  m: number;
  invM: number;
  invI: number;
  rest: number;
  fric: number;
  isStatic: boolean;
  kinematic: boolean;
  placed: { x: number; y: number; angle: number };
  dead: boolean;
}

export interface Contact {
  x: number;
  y: number;
  nx: number;
  ny: number;
  pen: number;
  hard?: boolean;
}

export interface Revolute {
  body: Body;
  lx: number;
  ly: number;
  px: number;
  py: number;
  damp: number;
}

export interface Sensor {
  id: string;
  x: number;
  y: number;
  r: number;
  inside: Set<number>;
  fired: boolean;
  coolUntil: number;
}

let nextId = 1;

export function makeBody(opts: Partial<Body> & { shape: Shape; kind: string }): Body {
  const m = opts.m ?? 1;
  const invM = opts.isStatic || opts.kinematic ? 0 : 1 / m;
  let invI = 0;
  if (!opts.isStatic && !opts.kinematic) {
    const I =
      opts.shape === 'circle'
        ? (m * (opts.r ?? 10) * (opts.r ?? 10)) / 2
        : (m * ((2 * (opts.hw ?? 10)) ** 2 + (2 * (opts.hh ?? 10)) ** 2)) / 12;
    invI = 1 / I;
  }
  return {
    id: nextId++,
    shape: opts.shape,
    kind: opts.kind,
    x: opts.x ?? 0,
    y: opts.y ?? 0,
    angle: opts.angle ?? 0,
    vx: 0,
    vy: 0,
    av: 0,
    r: opts.r ?? 10,
    hw: opts.hw ?? 20,
    hh: opts.hh ?? 6,
    m,
    invM,
    invI,
    rest: opts.rest ?? 0.2,
    fric: opts.fric ?? 0.4,
    isStatic: opts.isStatic ?? false,
    kinematic: opts.kinematic ?? false,
    placed: { x: opts.x ?? 0, y: opts.y ?? 0, angle: opts.angle ?? 0 },
    dead: false,
  };
}

/** Kinematic bodies ignore gravity but must also ignore impulses: flip both. */
export function setKinematic(b: Body, on: boolean): void {
  b.kinematic = on;
  if (on) {
    b.invM = 0;
    b.invI = 0;
  } else {
    b.invM = 1 / b.m;
    const I =
      b.shape === 'circle'
        ? (b.m * b.r * b.r) / 2
        : (b.m * ((2 * b.hw) ** 2 + (2 * b.hh) ** 2)) / 12;
    b.invI = 1 / I;
  }
}

function rot(x: number, y: number, a: number): [number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

function boxAxes(b: Body): Array<[number, number]> {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return [
    [c, s],
    [-s, c],
  ];
}

// --- manifolds --------------------------------------------------------------

function circleCircle(a: Body, b: Body): Contact[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const rs = a.r + b.r;
  if (d >= rs || d === 0) return [];
  return [{ x: a.x + (dx / d) * a.r, y: a.y + (dy / d) * a.r, nx: dx / d, ny: dy / d, pen: rs - d }];
}

function circleBox(cir: Body, box: Body): Contact[] {
  const [l, t] = rot(cir.x - box.x, cir.y - box.y, -box.angle);
  const cx = Math.max(-box.hw, Math.min(box.hw, l));
  const cy = Math.max(-box.hh, Math.min(box.hh, t));
  const dx = l - cx;
  const dy = t - cy;
  const d = Math.hypot(dx, dy);
  let nl: number;
  let nt: number;
  let pen: number;
  let pl: number;
  let pt: number;
  if (d > 0.0001) {
    if (d >= cir.r) return [];
    nl = dx / d;
    nt = dy / d;
    pen = cir.r - d;
    pl = cx;
    pt = cy;
  } else {
    const ox = box.hw - Math.abs(l);
    const oy = box.hh - Math.abs(t);
    if (ox < oy) {
      nl = l >= 0 ? 1 : -1;
      nt = 0;
      pen = ox + cir.r;
    } else {
      nl = 0;
      nt = t >= 0 ? 1 : -1;
      pen = oy + cir.r;
    }
    pl = l;
    pt = t;
  }
  const [nx, ny] = rot(nl, nt, box.angle);
  const [px, py] = rot(pl, pt, box.angle);
  // center-inside case: full separation in one pass, no jitter hover
  const hard = cir.x >= box.x - box.hw - cir.r && cir.x <= box.x + box.hw + cir.r &&
    cir.y >= box.y - box.hh - cir.r && cir.y <= box.y + box.hh + cir.r && Math.abs(l) < box.hw && Math.abs(t) < box.hh;
  return [{ x: box.x + px, y: box.y + py, nx, ny, pen, hard }];
}

/** Vertex-containment manifold: simple and robust for dominoes/sticks/planks. */
function boxBox(a: Body, b: Body): Contact[] {
  const out: Contact[] = [];
  const verts = (body: Body): Array<[number, number]> => {
    const [ax, ay] = boxAxes(body)[0] ?? [1, 0];
    const [bx, by] = boxAxes(body)[1] ?? [0, 1];
    return (
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const
    ).map(([pu, pv]) => [body.x + ax * body.hw * pu + bx * body.hh * pv, body.y + ay * body.hw * pu + by * body.hh * pv]);
  };
  // normal points from a toward b: for a vertex of a inside b, push a out along
  // b's outward face normal (so n = -outward); for a vertex of b inside a, n = +outward.
  const push = (px: number, py: number, guest: Body, sign: number): void => {
    const [gl, gt] = rot(px - guest.x, py - guest.y, -guest.angle);
    const ox = guest.hw - Math.abs(gl);
    const oy = guest.hh - Math.abs(gt);
    if (ox <= 0 || oy <= 0) return;
    let nl: number;
    let nt: number;
    let pen: number;
    if (ox < oy) {
      nl = gl >= 0 ? 1 : -1;
      nt = 0;
      pen = ox;
    } else {
      nl = 0;
      nt = gt >= 0 ? 1 : -1;
      pen = oy;
    }
    const [nx, ny] = rot(sign * nl, sign * nt, guest.angle);
    out.push({ x: px, y: py, nx, ny, pen });
  };
  for (const [vx, vy] of verts(a)) push(vx, vy, b, -1);
  for (const [vx, vy] of verts(b)) push(vx, vy, a, 1);
  return out;
}

function manifold(a: Body, b: Body): Contact[] {
  if (a.shape === 'circle' && b.shape === 'circle') return circleCircle(a, b);
  // solver convention: normal points from a toward b.
  if (a.shape === 'circle' && b.shape === 'box') {
    // circleBox returns box->circle, i.e. b->a: flip.
    return circleBox(a, b).map((c) => ({ ...c, nx: -c.nx, ny: -c.ny }));
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    // circleBox(circle=b, box=a) returns a->b already.
    return circleBox(b, a);
  }
  return boxBox(a, b);
}

// --- world ------------------------------------------------------------------

export class World {
  bodies: Body[] = [];
  joints: Revolute[] = [];
  sensors: Sensor[] = [];
  gravity = 900;
  onImpact: ((x: number, y: number, speed: number) => void) | null = null;
  private accum = 0;
  private contacts: Array<{ a: Body; b: Body; cs: Contact[] }> = [];

  add(b: Body): Body {
    this.bodies.push(b);
    return b;
  }

  addSensor(id: string, x: number, y: number, r: number): Sensor {
    const s: Sensor = { id, x, y, r, inside: new Set(), fired: false, coolUntil: 0 };
    this.sensors.push(s);
    return s;
  }

  resetAll(): void {
    for (const b of this.bodies) {
      b.x = b.placed.x;
      b.y = b.placed.y;
      b.angle = b.placed.angle;
      b.vx = 0;
      b.vy = 0;
      b.av = 0;
      b.dead = false;
      b.kinematic = false;
    }
    for (const s of this.sensors) {
      s.inside.clear();
      s.fired = false;
    }
  }

  advance(dt: number): void {
    this.accum = Math.min(this.accum + dt, 0.1);
    const h = 1 / 240;
    while (this.accum >= h) {
      this.accum -= h;
      this.substep(h);
    }
  }

  private substep(h: number): void {
    const bs = this.bodies;
    this.contacts.length = 0;
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      if (a === undefined || a.dead) continue;
      for (let j = i + 1; j < bs.length; j++) {
        const b = bs[j];
        if (b === undefined || b.dead) continue;
        if (a.isStatic && b.isStatic) continue;
        const ra = a.shape === 'circle' ? a.r : Math.hypot(a.hw, a.hh);
        const rb = b.shape === 'circle' ? b.r : Math.hypot(b.hw, b.hh);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
        const cs = manifold(a, b);
        if (cs.length > 0) this.contacts.push({ a, b, cs });
      }
    }
    for (let it = 0; it < 8; it++) {
      for (const { a, b, cs } of this.contacts) {
        for (const c of cs) {
          const rax = c.x - a.x;
          const ray = c.y - a.y;
          const rbx = c.x - b.x;
          const rby = c.y - b.y;
          const rvx = b.vx - b.av * rby - (a.vx - a.av * ray);
          const rvy = b.vy + b.av * rbx - (a.vy + a.av * rax);
          const vn = rvx * c.nx + rvy * c.ny;
          if (vn < -260 && this.onImpact !== null && it === 0) this.onImpact(c.x, c.y, -vn);
          const raCn = rax * c.ny - ray * c.nx;
          const rbCn = rbx * c.ny - rby * c.nx;
          const invSum = a.invM + b.invM + raCn * raCn * a.invI + rbCn * rbCn * b.invI;
          if (invSum <= 0) continue;
          let jn = -vn / invSum;
          // bouncy materials (pads) dominate: a pad returns the marble to its
          // drop height plus 25% (e^2 = 1.25), not the marble's own dull rest
          const e = a.rest > 0.9 || b.rest > 0.9 ? Math.max(a.rest, b.rest) : Math.min(a.rest, b.rest);
          if (vn < -80) jn += (-e * vn) / invSum;
          if (jn < 0) jn = 0;
          const px = c.nx * jn;
          const py = c.ny * jn;
          a.vx -= px * a.invM;
          a.vy -= py * a.invM;
          a.av -= (rax * py - ray * px) * a.invI;
          b.vx += px * b.invM;
          b.vy += py * b.invM;
          b.av += (rbx * py - rby * px) * b.invI;
          const tx = -c.ny;
          const ty = c.nx;
          const vt = rvx * tx + rvy * ty;
          const mu = Math.sqrt(a.fric * b.fric);
          let jt = -vt / invSum;
          const maxF = mu * jn;
          jt = Math.max(-maxF, Math.min(maxF, jt));
          const fx = tx * jt;
          const fy = ty * jt;
          a.vx -= fx * a.invM;
          a.vy -= fy * a.invM;
          a.av -= (rax * fy - ray * fx) * a.invI;
          b.vx += fx * b.invM;
          b.vy += fy * b.invM;
          b.av += (rbx * fy - rby * fx) * b.invI;
        }
      }
      for (const j of this.joints) this.solveJoint(j, h);
    }
    for (const b of bs) {
      if (b.dead) continue;
      if (b.isStatic || b.kinematic) continue;
      b.vy += this.gravity * h;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 1400) {
        b.vx *= 1400 / sp;
        b.vy *= 1400 / sp;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.av * h;
      b.av *= 1 - 0.5 * h;
    }
    for (const { a, b, cs } of this.contacts) {
      for (const c of cs) {
        const invSum = a.invM + b.invM;
        if (invSum <= 0) continue;
        const frac = c.hard === true ? 0.9 : 0.25;
        const corr = (Math.max(c.pen - 0.5, 0) / invSum) * frac;
        a.x -= c.nx * corr * a.invM;
        a.y -= c.ny * corr * a.invM;
        b.x += c.nx * corr * b.invM;
        b.y += c.ny * corr * b.invM;
      }
    }
    for (const b of bs) {
      if (b.dead || !b.kinematic) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.av * h;
    }
    for (const b of bs) {
      if (b.dead) continue;
      if (b.y > 4000 || b.x < -2000 || b.x > 6000) b.dead = true;
    }
  }

  private solveJoint(j: Revolute, h: number): void {
    const b = j.body;
    if (b.dead || b.isStatic) return;
    const [rx, ry] = rot(j.lx, j.ly, b.angle);
    const ax = b.x + rx;
    const ay = b.y + ry;
    const ex = ax - j.px;
    const ey = ay - j.py;
    const vpx = b.vx - b.av * ry;
    const vpy = b.vy + b.av * rx;
    const k11 = b.invM + ry * ry * b.invI;
    const k12 = -rx * ry * b.invI;
    const k22 = b.invM + rx * rx * b.invI;
    const det = k11 * k22 - k12 * k12;
    if (Math.abs(det) < 1e-9) return;
    const bx = -(vpx + (ex * 0.2) / h);
    const by = -(vpy + (ey * 0.2) / h);
    const ix = (k22 * bx - k12 * by) / det;
    const iy = (-k12 * bx + k11 * by) / det;
    b.vx += ix * b.invM;
    b.vy += iy * b.invM;
    b.av += (rx * iy - ry * ix) * b.invI;
    b.av *= 1 - j.damp;
  }

  /** Newly entered sensors (one fire per entry, plus a per-sensor cooldown so
   *  a bouncing marble cannot double-press the same cup). */
  pollSensors(now: number): Sensor[] {
    const entered: Sensor[] = [];
    for (const s of this.sensors) {
      let any = false;
      for (const b of this.bodies) {
        if (b.dead || b.isStatic || b.shape !== 'circle') continue;
        const d = Math.hypot(b.x - s.x, b.y - s.y);
        if (d < s.r) {
          any = true;
          s.inside.add(b.id);
        }
      }
      for (const id of [...s.inside]) {
        const b = this.bodies.find((bb) => bb.id === id);
        if (b === undefined || b.dead || Math.hypot(b.x - s.x, b.y - s.y) >= s.r) s.inside.delete(id);
      }
      if (any && !s.fired && now >= s.coolUntil) {
        s.fired = true;
        s.coolUntil = now + 2.5;
        entered.push(s);
      }
      if (!any) s.fired = false;
    }
    return entered;
  }
}