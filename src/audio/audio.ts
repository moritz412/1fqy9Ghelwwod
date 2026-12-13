// Prozedurale, adaptive Musik und Klangeffekte (Web Audio API)
type Theme = 'menu' | 'day' | 'night' | 'wave' | 'final' | 'victory' | 'defeat' | 'none';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// d-Moll: Dm – Bb – F – A
const CHORDS = [[50, 53, 57], [46, 50, 53], [53, 57, 60], [45, 49, 52]];
const MELODY = [74, 72, 69, 70, 69, 65, 67, 69, 62, 65, 69, 72, 70, 69, 67, 64];

export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode; music!: GainNode; sfx!: GainNode; ui!: GainNode;
  layers: Record<string, GainNode> = {};
  vol = { music: 0.6, sfx: 0.8, ui: 0.7 };
  theme: Theme = 'none';
  intensity = [0, 0, 0, 0]; // Wellen-Schichten
  private nextNote = 0; private step = 0; private timer: any = null;
  private noiseBuf!: AudioBuffer;
  private last: Record<string, number> = {};
  private crowd!: GainNode; private crowdF!: BiquadFilterNode;
  private hum!: OscillatorNode; private humG!: GainNode;
  ok = false;

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AC();
    } catch { return; }
    const c = this.ctx!;
    this.master = c.createGain(); this.master.gain.value = 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.music = c.createGain(); this.sfx = c.createGain(); this.ui = c.createGain();
    this.music.connect(this.master); this.sfx.connect(this.master); this.ui.connect(this.master);
    // Hall für Musik
    const rev = c.createConvolver(); rev.buffer = this.impulse(2.6); const rg = c.createGain(); rg.gain.value = 0.35;
    this.music.connect(rev); rev.connect(rg); rg.connect(this.master);
    for (const k of ['cello', 'box', 'pizz', 'tick', 'pad', 'drone', 'heart', 'ost', 'perc', 'brass', 'choir', 'organ']) {
      const g = c.createGain(); g.gain.value = 0; g.connect(this.music); this.layers[k] = g;
    }
    // Rauschpuffer
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Rauschen der Masse
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    this.crowdF = c.createBiquadFilter(); this.crowdF.type = 'lowpass'; this.crowdF.frequency.value = 380;
    this.crowd = c.createGain(); this.crowd.gain.value = 0;
    n.connect(this.crowdF); this.crowdF.connect(this.crowd); this.crowd.connect(this.sfx); n.start();
    // Brummen des Kerns
    this.hum = c.createOscillator(); this.hum.type = 'sawtooth'; this.hum.frequency.value = 46;
    const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 140;
    this.humG = c.createGain(); this.humG.gain.value = 0;
    this.hum.connect(hf); hf.connect(this.humG); this.humG.connect(this.sfx); this.hum.start();
    this.applyVol();
    this.ok = true;
    this.nextNote = c.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 60);
  }

  applyVol() {
    if (!this.ctx) return;
    this.music.gain.value = this.vol.music * 0.55;
    this.sfx.gain.value = this.vol.sfx * 0.6;
    this.ui.gain.value = this.vol.ui * 0.5;
  }

  impulse(sec: number) {
    const c = this.ctx!, len = c.sampleRate * sec, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
    return b;
  }

  setTheme(t: Theme) {
    if (!this.ctx || t === this.theme) { this.theme = t; return; }
    this.theme = t;
    const want: Record<string, number> = { cello: 0, box: 0, pizz: 0, tick: 0, pad: 0, drone: 0, heart: 0, ost: 0, perc: 0, brass: 0, choir: 0, organ: 0 };
    if (t === 'menu') { want.cello = 0.8; want.box = 0.6; want.pad = 0.25; }
    if (t === 'day') { want.pizz = 0.55; want.tick = 0.35; want.pad = 0.35; want.box = 0.18; }
    if (t === 'night') { want.drone = 0.6; want.heart = 0.45; want.pad = 0.2; }
    if (t === 'wave' || t === 'final') { want.ost = 0.6; want.drone = 0.3; }
    if (t === 'final') { want.organ = 0.35; }
    if (t === 'victory') { want.box = 0.6; want.choir = 0.6; want.cello = 0.5; }
    if (t === 'defeat') { want.drone = 0.5; want.cello = 0.35; }
    const now = this.ctx.currentTime;
    for (const k in want) { const g = this.layers[k].gain; g.cancelScheduledValues(now); g.setTargetAtTime(want[k], now, 1.2); }
  }

  /** Wellen-Intensität: 0..4 Schichten (Ostinato, Percussion, Bläser, Chor) */
  setIntensity(level: number) {
    if (!this.ctx || (this.theme !== 'wave' && this.theme !== 'final')) return;
    const now = this.ctx.currentTime;
    this.layers.perc.gain.setTargetAtTime(level >= 2 ? 0.7 : 0, now, 0.8);
    this.layers.brass.gain.setTargetAtTime(level >= 3 ? 0.45 : 0, now, 1.2);
    this.layers.choir.gain.setTargetAtTime(level >= 4 ? 0.5 : 0, now, 1.2);
  }

  setAmbience(enemies: number, pressure: number, overdrive: boolean) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.crowd.gain.setTargetAtTime(Math.min(0.5, enemies / 600) * 0.9, now, 0.5);
    this.crowdF.frequency.setTargetAtTime(300 + Math.min(600, enemies), now, 0.5);
    this.humG.gain.setTargetAtTime(pressure > 0 ? 0.05 + (overdrive ? 0.06 : 0) : 0.0, now, 0.5);
    this.hum.frequency.setTargetAtTime(overdrive ? 62 : 46, now, 1);
  }

  // ---------- Sequenzer ----------
  private schedule() {
    const c = this.ctx!;
    const bpm = this.theme === 'wave' || this.theme === 'final' ? 132 : this.theme === 'menu' || this.theme === 'victory' ? 84 : this.theme === 'night' || this.theme === 'defeat' ? 60 : 96;
    const spb = 60 / bpm / 2; // Achtel
    while (this.nextNote < c.currentTime + 0.25) {
      this.playStep(this.step, this.nextNote, spb);
      this.nextNote += spb;
      this.step++;
    }
  }

  private playStep(s: number, t: number, spb: number) {
    const L = this.layers;
    const bar = Math.floor(s / 8), beat = s % 8;
    const chord = CHORDS[bar % 4];
    const waltz = this.theme === 'menu' || this.theme === 'victory';
    const barLen = waltz ? 6 : 8;
    const wbar = Math.floor(s / barLen), wbeat = s % barLen;
    const wchord = CHORDS[wbar % 4];
    if (L.cello.gain.value > 0.01) {
      if (waltz && wbeat === 0) this.tone(L.cello, midi(wchord[0] - 12), t, spb * 5.5, 'sawtooth', 0.22, 600, true);
      else if (!waltz && beat === 0) this.tone(L.cello, midi(chord[0] - 12), t, spb * 7.5, 'sawtooth', 0.18, 500, true);
      if (waltz && (wbeat === 2 || wbeat === 4)) for (const n of wchord) this.tone(L.cello, midi(n), t, spb * 1.4, 'triangle', 0.05, 1200);
    }
    if (L.box.gain.value > 0.01 && (waltz ? wbeat % 2 === 0 : beat % 2 === 0)) {
      const idx = waltz ? Math.floor(s / 2) % MELODY.length : (Math.floor(s / 2) * 3) % MELODY.length;
      if (!waltz && Math.random() < 0.4) return;
      this.bell(L.box, midi(MELODY[idx] + (this.theme === 'victory' ? 0 : 0)), t, 1.6, 0.12);
    }
    if (L.pizz.gain.value > 0.01) {
      const n = chord[[0, 1, 2, 1, 0, 2, 1, 2][beat]] + (beat > 3 ? 12 : 0);
      this.pluck(L.pizz, midi(n), t, 0.12);
    }
    if (L.tick.gain.value > 0.01) this.noiseHit(L.tick, t, 0.03, beat % 2 ? 5000 : 3200, 0.12, 'highpass');
    if (L.pad.gain.value > 0.01 && beat === 0) for (const n of chord) this.tone(L.pad, midi(n), t, spb * 8.2, 'square', 0.025, 900, false, 0.6);
    if (L.drone.gain.value > 0.01 && beat === 0 && bar % 2 === 0) { this.tone(L.drone, midi(38), t, spb * 16.5, 'sawtooth', 0.12, 220, false, 2); this.tone(L.drone, midi(45), t, spb * 16.5, 'sine', 0.08, 400, false, 2); }
    if (L.heart.gain.value > 0.01 && (beat === 0 || beat === 1)) this.thump(L.heart, t, beat === 0 ? 0.5 : 0.35, 55);
    if (L.organ.gain.value > 0.01 && beat === 0) for (const n of [...chord, chord[0] - 12]) this.tone(L.organ, midi(n), t, spb * 8.1, 'square', 0.03, 2200, false, 0.05);
    // Welle
    if (L.ost.gain.value > 0.01) {
      const n = chord[beat % 2 === 0 ? 0 : 2] + (beat >= 4 ? 12 : 0);
      this.tone(L.ost, midi(n), t, spb * 0.8, 'sawtooth', 0.07, 1800);
    }
    if (L.perc.gain.value > 0.01) {
      if (beat === 0 || beat === 3 || beat === 6) this.thump(L.perc, t, 0.8, 70);
      if (beat === 4) this.anvil(L.perc, t);
      if (beat % 2 === 1) this.noiseHit(L.perc, t, 0.05, 2500, 0.08, 'bandpass');
    }
    if (L.brass.gain.value > 0.01 && beat === 0) for (const n of chord) this.tone(L.brass, midi(n + 12), t, spb * 7, 'sawtooth', 0.05, 1400, false, 0.3);
    if (L.choir.gain.value > 0.01 && beat === 0) for (const n of chord) this.choir(L.choir, midi(n + 12), t, spb * 8);
  }

  private env(g: GainNode, t: number, a: number, d: number, peak: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private tone(out: AudioNode, f: number, t: number, dur: number, type: OscillatorType, vol: number, cutoff: number, vib = false, attack = 0.02) {
    const c = this.ctx!;
    const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    if (vib) { const l = c.createOscillator(); l.frequency.value = 5; const lg = c.createGain(); lg.gain.value = f * 0.006; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.1); }
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(attack, dur * 0.5));
    g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  private bell(out: AudioNode, f: number, t: number, dur: number, vol: number) {
    const c = this.ctx!;
    for (const [m, v] of [[1, 1], [2.01, 0.4], [3.98, 0.15]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const g = c.createGain(); this.env(g, t, 0.005, dur / m, vol * v);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.1);
    }
  }
  private pluck(out: AudioNode, f: number, t: number, vol: number) {
    const c = this.ctx!;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = c.createGain(); this.env(g, t, 0.004, 0.25, vol);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.35);
  }
  private noiseHit(out: AudioNode, t: number, dur: number, freq: number, vol: number, type: BiquadFilterType) {
    const c = this.ctx!;
    const n = c.createBufferSource(); n.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
    const g = c.createGain(); this.env(g, t, 0.002, dur, vol);
    n.connect(f); f.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + dur + 0.05);
  }
  private thump(out: AudioNode, t: number, vol: number, f0: number) {
    const c = this.ctx!;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0 * 2.2, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.12);
    const g = c.createGain(); this.env(g, t, 0.004, 0.4, vol);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.5);
  }
  private anvil(out: AudioNode, t: number) {
    const c = this.ctx!;
    for (const f of [1210, 1873, 2650, 3410]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = c.createGain(); this.env(g, t, 0.002, 0.5, 0.05);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.6);
    }
  }
  private choir(out: AudioNode, f: number, t: number, dur: number) {
    const c = this.ctx!;
    for (const det of [-6, 0, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 800; f1.Q.value = 4;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.6); g.gain.setValueAtTime(0.05, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f1); f1.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.1);
    }
  }

  // ---------- Effekte ----------
  play(name: string) {
    if (!this.ctx || !this.ok) return;
    const c = this.ctx, t = c.currentTime;
    const gap: Record<string, number> = { gatling: 0.07, ballista: 0.12, cannon: 0.15, boom: 0.12, tesla: 0.15, flame: 0.2, mortar: 0.2, click: 0.03, build: 0.08 };
    if (t - (this.last[name] ?? 0) < (gap[name] ?? 0.05)) return;
    this.last[name] = t;
    const S = this.sfx, U = this.ui;
    switch (name) {
      case 'click': this.noiseHit(U, t, 0.025, 2400, 0.5, 'bandpass'); this.thump(U, t, 0.15, 400); break;
      case 'gear': for (let i = 0; i < 3; i++) this.noiseHit(U, t + i * 0.04, 0.02, 3000, 0.3, 'bandpass'); break;
      case 'paper': this.noiseHit(U, t, 0.25, 1800, 0.25, 'highpass'); break;
      case 'build': this.noiseHit(S, t, 0.05, 900, 0.5, 'bandpass'); this.noiseHit(S, t + 0.12, 0.05, 1100, 0.4, 'bandpass'); break;
      case 'ballista': this.thump(S, t, 0.3, 120); this.noiseHit(S, t, 0.08, 600, 0.3, 'lowpass'); break;
      case 'gatling': this.noiseHit(S, t, 0.04, 1500, 0.25, 'bandpass'); break;
      case 'cannon': this.thump(S, t, 0.7, 45); this.noiseHit(S, t, 0.35, 400, 0.5, 'lowpass'); break;
      case 'mortar': this.thump(S, t, 0.6, 38); this.noiseHit(S, t, 0.3, 300, 0.4, 'lowpass'); break;
      case 'boom': this.thump(S, t, 0.8, 35); this.noiseHit(S, t, 0.6, 500, 0.6, 'lowpass'); break;
      case 'flame': this.noiseHit(S, t, 0.3, 700, 0.25, 'bandpass'); break;
      case 'tesla': {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(60, t + 0.3);
        const g = c.createGain(); this.env(g, t, 0.005, 0.3, 0.2);
        o.connect(g); g.connect(S); o.start(t); o.stop(t + 0.35);
        this.noiseHit(S, t, 0.25, 4000, 0.3, 'highpass');
        break;
      }
      case 'bell': {
        for (const [f, v] of [[220, 1], [440, 0.6], [550, 0.3], [660, 0.25], [880, 0.2], [1250, 0.12]]) {
          const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
          const g = c.createGain(); this.env(g, t, 0.005, 3.5 * (440 / f) ** 0.3, 0.2 * v);
          o.connect(g); g.connect(S); o.start(t); o.stop(t + 4);
        }
        break;
      }
      case 'siren': {
        this.play('bell');
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(180, t + 0.3); o.frequency.linearRampToValueAtTime(520, t + 1.6); o.frequency.linearRampToValueAtTime(260, t + 3.2);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + 0.3); g.gain.exponentialRampToValueAtTime(0.18, t + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
        o.connect(f); f.connect(g); g.connect(S); o.start(t + 0.3); o.stop(t + 3.5);
        break;
      }
      case 'alarm': for (let i = 0; i < 3; i++) this.tone(S, 880, t + i * 0.22, 0.15, 'square', 0.06, 2000); break;
      case 'scream': this.noiseHit(S, t, 0.6, 2200, 0.3, 'bandpass'); break;
      case 'good': this.bell(U, midi(74), t, 1.2, 0.2); this.bell(U, midi(81), t + 0.12, 1.2, 0.15); break;
    }
  }
}

export const audio = new Audio();
