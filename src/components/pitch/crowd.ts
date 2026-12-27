/**
 * src/components/pitch/crowd.ts — Ambiente de estadio con Web Audio (sin archivos de sonido).
 * Ruido filtrado como murmullo de hinchada; sube con las ocasiones y estalla con los goles.
 */
export class Crowd {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private base = 0.035;

  get running() { return !!this.ctx; }

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return;
    const ctx = new AC();
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // ruido marrón suave
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    gain.gain.linearRampToValueAtTime(this.base, ctx.currentTime + 1.2);
    this.ctx = ctx; this.gain = gain; this.filter = filter;
  }

  stop() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.gain?.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 600);
    this.ctx = null; this.gain = null; this.filter = null;
  }

  /** Murmullo de fondo: 0 (tranquilo) … 1 (partido caliente) */
  setIntensity(x: number) {
    if (!this.ctx || !this.gain) return;
    const v = this.base * (0.8 + Math.max(0, Math.min(1, x)) * 1.6);
    this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gain.gain.linearRampToValueAtTime(v, this.ctx.currentTime + 0.8);
  }

  private swell(peak: number, up: number, down: number, freq: number) {
    if (!this.ctx || !this.gain || !this.filter) return;
    const t = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setValueAtTime(this.gain.gain.value, t);
    this.gain.gain.linearRampToValueAtTime(peak, t + up);
    this.gain.gain.linearRampToValueAtTime(this.base * 1.4, t + up + down);
    this.filter.frequency.cancelScheduledValues(t);
    this.filter.frequency.setValueAtTime(this.filter.frequency.value, t);
    this.filter.frequency.linearRampToValueAtTime(freq, t + up);
    this.filter.frequency.linearRampToValueAtTime(700, t + up + down);
  }

  /** Grito de gol */
  roar() { this.swell(0.32, 0.25, 3.2, 1500); }
  /** Ohhh: ocasión que pasa cerca */
  gasp() { this.swell(0.14, 0.2, 1.4, 1100); }
  /** Suspiro: remate fallado */
  groan() { this.swell(0.09, 0.3, 1.2, 450); }

  /** Silbato del árbitro */
  whistle(long = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 3100;
    const t = ctx.currentTime;
    const dur = long ? 0.9 : 0.4;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.03);
    g.gain.setValueAtTime(0.12, t + dur - 0.05);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Golpe de balón: remate o despeje */
  thud(strength = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.22 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.2);
  }

  /** Bombo de la hinchada tras un gol: ritmo de 8 golpes */
  drums() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.4;
    for (let i = 0; i < 8; i++) {
      const t = t0 + i * 0.38;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
      g.gain.setValueAtTime(i % 4 === 0 ? 0.26 : 0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.26);
    }
  }

  /** Doble silbato: falta o tarjeta */
  foul() {
    this.whistle(false);
    window.setTimeout(() => this.whistle(false), 260);
  }

  /** Pitido de penal: largo y con suspenso */
  penalty() {
    this.whistle(true);
    this.swell(0.06, 0.4, 2.5, 600);
  }
}
