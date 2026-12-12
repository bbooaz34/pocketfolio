import type { Season } from './palettes.ts';

/**
 * Optional ambience, generated with Web Audio (no files): a soft breeze and
 * sparse wind-chime notes in a pentatonic scale per season. Muted by default;
 * the AudioContext is only created after the person turns sound on.
 */
const SCALES: Record<Season, number[]> = {
  spring: [659.25, 739.99, 880.0, 987.77, 1108.73, 1318.51],
  summer: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
  autumn: [392.0, 440.0, 493.88, 587.33, 659.25, 783.99],
};

/** Hijaz (Phrygian dominant) on D: the chimes of the Israeli version. */
export const HIJAZ = [587.33, 622.25, 739.99, 783.99, 880.0, 932.33, 1046.5, 1174.66];

export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private breeze: GainNode | null = null;
  private timer = 0;
  private season: Season = 'autumn';
  private scale: number[] | null = null;
  private on = false;

  get enabled() {
    return this.on;
  }

  start() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!this.ctx) {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.startBreeze();
    }
    this.on = true;
    void this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master!.gain.cancelScheduledValues(t);
    this.master!.gain.setTargetAtTime(0.55, t, 0.25);
    this.chime();
    this.schedule();
  }

  stop() {
    this.on = false;
    window.clearTimeout(this.timer);
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.15);
  }

  setSeason(season: Season) {
    const changed = season !== this.season;
    this.season = season;
    if (changed && this.on) this.chime(2);
    if (this.breeze && this.ctx) {
      this.breeze.gain.setTargetAtTime(season === 'autumn' ? 0.07 : 0.045, this.ctx.currentTime, 0.5);
    }
  }

  /** Use a fixed scale instead of the season's. */
  setScale(notes: number[]) {
    this.scale = notes;
  }

  /** A soft rising (to the QR) or falling (back to the tree) whoosh. */
  whoosh(up: boolean) {
    if (!this.on || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 1.4);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    const t = ctx.currentTime;
    filter.frequency.setValueAtTime(up ? 260 : 1600, t);
    filter.frequency.exponentialRampToValueAtTime(up ? 1600 : 260, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.35);
    g.gain.linearRampToValueAtTime(0, t + 1.35);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 1.4);
  }

  dispose() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private schedule() {
    window.clearTimeout(this.timer);
    if (!this.on) return;
    this.timer = window.setTimeout(() => {
      this.chime(Math.random() < 0.3 ? 2 : 1);
      this.schedule();
    }, 2200 + Math.random() * 3800);
  }

  private chime(notes = 1) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const scale = this.scale ?? SCALES[this.season];
    for (let n = 0; n < notes; n++) {
      const f = scale[Math.floor(Math.random() * scale.length)];
      const t = ctx.currentTime + n * 0.18;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      g.connect(this.master);
      for (const [mult, amp] of [
        [1, 1],
        [2.76, 0.25],
        [5.4, 0.08],
      ]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * mult;
        const og = ctx.createGain();
        og.gain.value = amp;
        o.connect(og).connect(g);
        o.start(t);
        o.stop(t + 2.7);
      }
    }
  }

  private startBreeze() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 3);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(lp.frequency);
    src.connect(lp).connect(g).connect(this.master!);
    src.start();
    lfo.start();
    this.breeze = g;
  }
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    // brown-ish noise: softer than white
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.2;
  }
  return buf;
}
