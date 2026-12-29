// All-synth WebAudio: wooden clacks, dings, honks and whistles. No samples.

let ac: AudioContext | null = null;
let master: GainNode | null = null;

function ctx(): AudioContext | null {
  if (ac === null) {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC === undefined) return null;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0.5;
      master.connect(ac.destination);
    } catch {
      return null;
    }
  }
  return ac;
}

/** Call from a user gesture so browsers let us make sound. */
export function unlock(): void {
  const c = ctx();
  if (c !== null && c.state === 'suspended') void c.resume();
}

function env(g: GainNode, t: number, peak: number, attack: number, dur: number): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.005): void {
  const c = ctx();
  if (c === null || master === null) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, peak, attack, dur);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, peak: number, filterHz: number): void {
  const c = ctx();
  if (c === null || master === null) return;
  const t = c.currentTime;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = filterHz;
  f.Q.value = 1.2;
  const g = c.createGain();
  env(g, t, peak, 0.002, dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t);
}

/** Marble lands in the correct cup: bright two-note ding. */
export function ding(): void {
  tone('sine', 880, 880, 0.16, 0.25);
  tone('sine', 1318.5, 1318.5, 0.22, 0.18);
}

/** Wrong cup or too fast: comedic honk (two descending saw blats). */
export function honk(): void {
  tone('sawtooth', 233, 196, 0.14, 0.22);
  window.setTimeout(() => tone('sawtooth', 196, 147, 0.22, 0.2), 130);
}

/** Steam whistle for the grand finale. */
export function whistle(): void {
  tone('sine', 1150, 1500, 0.12, 0.12, 0.02);
  window.setTimeout(() => tone('sine', 1500, 1250, 0.35, 0.12, 0.02), 120);
}

/** Wood-on-wood clack (marble impacts, part pops). */
export function clack(pitch = 1): void {
  noise(0.06, 0.3 * pitch, 900 * pitch);
  tone('triangle', 220 * pitch, 90 * pitch, 0.07, 0.12 * pitch);
}

/** Little pop for confetti / part appearances. */
export function pop(): void {
  tone('triangle', 520, 120, 0.12, 0.16);
  noise(0.05, 0.12, 2400);
}

/** Marble released from the hopper. */
export function release(): void {
  clack(0.8);
  tone('sine', 300, 520, 0.1, 0.1);
}