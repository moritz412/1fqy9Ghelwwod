// Synthetisierte Geräusche (Web Audio): Stadtrauschen, Schritte, Hupe, Tür. Keine Audiodateien.
export class Sound {
  ctx: AudioContext | null = null;
  private ambient: GainNode | null = null;
  private master: GainNode | null = null;
  enabled = true;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AC();
    } catch { this.ctx = null; return; }
    const ctx = this.ctx!;
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 0.8 : 0; this.master.connect(ctx.destination);
    // Braunes Rauschen als Verkehrsrauschen
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    this.ambient = ctx.createGain(); this.ambient.gain.value = 0;
    src.connect(lp).connect(this.ambient).connect(this.master);
    src.start();
  }

  setEnabled(on: boolean) { this.enabled = on; if (this.master) this.master.gain.value = on ? 0.8 : 0; }

  /** level 0..1: Stärke des Stadtrauschens (draußen, Tageszeit). */
  setAmbient(level: number) { if (this.ambient && this.ctx) this.ambient.gain.setTargetAtTime(level * 0.35, this.ctx.currentTime, 0.5); }

  private blip(freq: number, dur: number, type: OscillatorType, vol: number, freq2?: number) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  step(soft: boolean) { this.blip(soft ? 90 : 140, 0.07, 'triangle', soft ? 0.05 : 0.08, 60); }
  honk() { this.blip(410, 0.35, 'square', 0.05); this.blip(520, 0.35, 'square', 0.04); }
  door() { this.blip(180, 0.12, 'sawtooth', 0.06, 70); setTimeout(() => this.blip(120, 0.15, 'triangle', 0.07, 60), 120); }
  coin() { this.blip(1200, 0.08, 'sine', 0.07); setTimeout(() => this.blip(1600, 0.12, 'sine', 0.06), 70); }
  bell() { this.blip(880, 0.3, 'sine', 0.08); setTimeout(() => this.blip(660, 0.4, 'sine', 0.08), 260); }
}
