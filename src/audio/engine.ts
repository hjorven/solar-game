// Web Audio, generated sounds only (03 §7.7). Starts after the first user input.
export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  fx!: GainNode;
  music!: GainNode;
  private fxVol = 0.6;
  private musicVol = 0.6;
  private muted = false;
  private droneNodes: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private pluckStep = 0;
  private lastPluck = 0;
  private plucksThisSecond: number[] = [];

  private noiseBuf: AudioBuffer | null = null;

  /** call from a user gesture (pointerdown, pointerup, touchend, click, keydown: iOS needs one of the later ones) */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
      return;
    }
    // iOS 17+: play even with the ring/silent switch on, like a game (plan 4.6)
    try {
      const as = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (as) as.type = "playback";
    } catch {
      /* not supported */
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.fx = c.createGain();
    this.music = c.createGain();
    this.fx.connect(this.master);
    this.music.connect(this.master);
    this.apply();
    this.startDrone();
  }

  setVolumes(fx: number, music: number, muted: boolean): void {
    this.fxVol = fx;
    this.musicVol = music;
    this.muted = muted;
    this.apply();
  }
  private apply(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.05);
    this.fx.gain.setTargetAtTime(this.fxVol * 0.5, t, 0.05);
    this.music.gain.setTargetAtTime(this.musicVol * 0.25, t, 0.2);
  }
  suspend(): void {
    void this.ctx?.suspend();
  }
  /** after an app switch iOS leaves the context "interrupted": resume from every state except running */
  resume(): void {
    if (this.ctx && this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }

  /** radio static, 120 ms, at the start of every radio line (plan 4.6) */
  radio(): void {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.noiseBuf) {
      const len = Math.round(c.sampleRate * 0.12);
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const n = c.createBufferSource();
    n.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2200;
    f.Q.value = 0.8;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    n.connect(f);
    f.connect(g);
    g.connect(this.fx);
    n.start(t);
    n.stop(t + 0.13);
  }

  /** soft teleprinter stroke (every 3 characters while a radio line types) */
  key(): void {
    if (!this.ctx) return;
    this.tone(3200 + Math.random() * 300, "square", 0.012, 0.001, 0.012, this.fx);
  }

  private env(g: GainNode, t: number, a: number, peak: number, d: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private tone(freq: number, type: OscillatorType, peak: number, a: number, d: number, bus: GainNode, when = 0): void {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.connect(g);
    g.connect(bus);
    this.env(g, t, a, peak, d);
    o.start(t);
    o.stop(t + a + d + 0.05);
  }

  // pentatonic C D E G A
  private penta(step: number, base = 261.63): number {
    const st = [0, 2, 4, 7, 9];
    const oct = Math.floor(step / 5);
    return base * 2 ** ((st[step % 5] + 12 * oct) / 12);
  }

  click(): void {
    if (!this.ctx) return;
    this.tone(1800 + Math.random() * 400, "square", 0.05, 0.002, 0.03, this.fx);
  }

  /** own purchase: rising pentatonic pluck within 2 s, max 12 per second */
  pluck(): void {
    if (!this.ctx) return;
    const now = performance.now();
    this.plucksThisSecond = this.plucksThisSecond.filter((x) => now - x < 1000);
    if (this.plucksThisSecond.length >= 12) return;
    this.plucksThisSecond.push(now);
    this.pluckStep = now - this.lastPluck < 2000 ? Math.min(this.pluckStep + 1, 12) : 0;
    this.lastPluck = now;
    this.tone(this.penta(this.pluckStep), "triangle", 0.35, 0.004, 0.35, this.fx);
  }

  chord(base = 392, notes = [0, 4, 7]): void {
    if (!this.ctx) return;
    notes.forEach((n, i) => this.tone(base * 2 ** (n / 12), "triangle", 0.18, 0.01, 0.9, this.fx, i * 0.04));
  }
  twoTone(): void {
    if (!this.ctx) return;
    this.tone(659, "sine", 0.2, 0.01, 0.3, this.fx);
    this.tone(988, "sine", 0.2, 0.01, 0.4, this.fx, 0.12);
  }
  shimmer(): void {
    if (!this.ctx) return;
    for (let i = 0; i < 5; i++) this.tone(1200 + i * 330, "sine", 0.05, 0.05, 0.8, this.fx, i * 0.05);
  }

  /** ring: sine + three inharmonic partials, 3 s decay, low */
  bell(): void {
    if (!this.ctx) return;
    const f = 130.8;
    const parts: [number, number][] = [
      [1, 0.35],
      [2.76, 0.12],
      [5.4, 0.06],
      [8.93, 0.03],
    ];
    for (const [m, a] of parts) this.tone(f * m, "sine", a, 0.005, 3, this.fx);
  }

  single(): void {
    if (!this.ctx) return;
    this.tone(523.25, "sine", 0.3, 0.02, 2.5, this.fx);
  }

  private startDrone(): void {
    const c = this.ctx!;
    const gain = c.createGain();
    gain.gain.value = 0.5;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    filter.connect(gain);
    gain.connect(this.music);
    for (const f of [55, 55.4]) {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = c.createGain();
      g.gain.value = 0.4;
      o.connect(g);
      g.connect(filter);
      o.start();
    }
    // filtered noise
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3;
    }
    const n = c.createBufferSource();
    n.buffer = buf;
    n.loop = true;
    const ng = c.createGain();
    ng.gain.value = 0.25;
    n.connect(ng);
    ng.connect(filter);
    n.start();
    this.droneNodes = { gain, filter };
  }

  /** brightness 0..1 of the sun: filter follows, volume falls to silence in the final act */
  setBrightness(b: number): void {
    if (!this.ctx || !this.droneNodes) return;
    const t = this.ctx.currentTime;
    this.droneNodes.filter.frequency.setTargetAtTime(150 + 900 * b, t, 0.5);
    this.droneNodes.gain.gain.setTargetAtTime(0.5 * Math.max(0, Math.min(1, b)), t, 0.5);
  }
}

export function vibrate(ms: number, enabled: boolean): void {
  if (!enabled) return;
  try {
    (navigator as Navigator & { vibrate?: (p: number) => boolean }).vibrate?.(ms);
  } catch {
    /* not available (iOS Safari, Firefox) */
  }
}
