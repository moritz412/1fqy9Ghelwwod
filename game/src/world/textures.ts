// Prozedural erzeugte Texturen (Canvas). Keine fremden Assets, keine Lizenzfragen.
import * as THREE from 'three';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, amount: number, seed: number, size = 1) {
  const r = rng(seed);
  for (let i = 0; i < (w * h) / (size * size) * 0.5; i++) {
    const v = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${r() * amount})`;
    g.fillRect(r() * w, r() * h, size, size);
  }
}

function tex(c: HTMLCanvasElement, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Asphalt, 1 Wiederholung = 8 m. */
export function asphalt() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#4a4b4f'; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 256, 0.18, 1, 1);
  noise(g, 256, 256, 0.08, 2, 3);
  const r = rng(9);
  g.strokeStyle = 'rgba(20,20,22,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) { g.beginPath(); let x = r() * 256, y = r() * 256; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  return tex(c);
}

/** Berliner Gehweg: Granitplatten im Mittelband, Kleinsteinpflaster daneben. 1 Wdh. = 4 m. */
export function sidewalk() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#8f8c86'; g.fillRect(0, 0, 512, 512);
  const r = rng(3);
  // Mosaikpflaster überall
  for (let y = 0; y < 512; y += 9) for (let x = (y / 9) % 2 ? 4 : 0; x < 512; x += 9) {
    const v = 120 + r() * 40;
    g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
    g.fillRect(x + 1, y + 1, 7, 7);
  }
  // Granitplatten-Mittelband (quer zur Laufrichtung gibt es keine eindeutige Richtung, daher Rasterplatten)
  for (let y = 0; y < 512; y += 128) for (let x = 0; x < 512; x += 128) {
    if ((x / 128 + y / 128) % 2 === 1 && r() < 0.6) continue;
    const v = 165 + r() * 25;
    g.fillStyle = `rgb(${v},${v},${v - 4})`;
    g.fillRect(x + 2, y + 2, 124, 124);
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let k = 0; k < 120; k++) g.fillRect(x + 2 + r() * 124, y + 2 + r() * 124, 2, 2);
  }
  noise(g, 512, 512, 0.06, 4, 2);
  return tex(c);
}

export function cobbles(base = '#5c5a57') {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#3a3937'; g.fillRect(0, 0, 256, 256);
  const r = rng(5);
  for (let y = 0; y < 256; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < 256; x += 16) {
    g.fillStyle = base;
    g.globalAlpha = 0.7 + r() * 0.3;
    g.beginPath(); g.ellipse(x + 8, y + 8, 7, 6.5, 0, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  return tex(c);
}

export function grass() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#4f6b35'; g.fillRect(0, 0, 256, 256);
  const r = rng(6);
  for (let i = 0; i < 5000; i++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(40,70,25,0.5)` : `rgba(110,140,60,0.4)`; g.fillRect(r() * 256, r() * 256, 1, 3); }
  return tex(c);
}

export function dirt() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#5b4a39'; g.fillRect(0, 0, 128, 128);
  noise(g, 128, 128, 0.3, 7, 2);
  return tex(c);
}

export function bikeLane() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#8a4a3f'; g.fillRect(0, 0, 128, 128);
  noise(g, 128, 128, 0.15, 8, 1);
  return tex(c);
}

export interface FacadeSet { map: THREE.Texture; emissive: THREE.Texture; bayW: number; floorH: number; bays: number; floors: number }

/**
 * Fassadentextur über 4 Achsen × 4 Geschosse, damit beleuchtete Fenster nachts nicht im Takt wiederholt wirken.
 * Wand ist hell, die Gebäudefarbe kommt als Vertex-Farbe dazu.
 */
export function facade(style: 'altbau' | 'nachkrieg' | 'office' | 'plain', seed: number): FacadeSet {
  const bays = 4, floors = 4;
  const bw = 128, fh = style === 'office' ? 104 : 116; // px pro Achse / Geschoss
  const W = bw * bays, H = fh * floors;
  const [c, g] = canvas(W, H);
  const [ce, ge] = canvas(W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  const r = rng(seed);
  g.fillStyle = '#e9e4da'; g.fillRect(0, 0, W, H);
  noise(g, W, H, 0.07, seed, 2);
  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    if (style === 'altbau') {
      // Gesimsband
      g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y0 + fh - 8, W, 3);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y0 + fh - 5, W, 4);
    }
    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      let wx: number, wy: number, ww: number, wh: number;
      if (style === 'office') { wx = x0 + 6; wy = y0 + 14; ww = bw - 12; wh = fh - 34; }
      else if (style === 'nachkrieg') { wx = x0 + 22; wy = y0 + 30; ww = bw - 44; wh = fh - 58; }
      else { wx = x0 + 36; wy = y0 + 18; ww = bw - 72; wh = fh - 40; }
      if (style === 'altbau') {
        // Fensterverdachung und Faschen
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(wx - 7, wy + wh + 7, ww + 14, 3);
        g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(wx - 12, wy - 14, ww + 24, 5);
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(wx - 12, wy - 18, ww + 24, 4);
        if (f % 2 === 1 && b % 3 === 1) { // Balkon
          g.fillStyle = 'rgba(40,40,40,0.75)'; g.fillRect(wx - 14, wy + wh - 26, ww + 28, 3);
          for (let k = wx - 14; k < wx + ww + 14; k += 5) g.fillRect(k, wy + wh - 26, 1.5, 26);
        }
      }
      // Glas
      const lit = r() < (style === 'office' ? 0.3 : 0.42);
      const tint = 30 + r() * 30;
      g.fillStyle = `rgb(${tint},${tint + 8},${tint + 16})`;
      g.fillRect(wx, wy, ww, wh);
      // Spiegelung
      const grd = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
      grd.addColorStop(0, 'rgba(180,200,220,0.35)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.05)'); grd.addColorStop(1, 'rgba(140,160,190,0.25)');
      g.fillStyle = grd; g.fillRect(wx, wy, ww, wh);
      // Rahmen und Sprossen
      g.fillStyle = style === 'office' ? '#3a3d42' : '#f4f1ea';
      g.fillRect(wx, wy, ww, 3); g.fillRect(wx, wy + wh - 3, ww, 3); g.fillRect(wx, wy, 3, wh); g.fillRect(wx + ww - 3, wy, 3, wh);
      g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      if (style === 'altbau') g.fillRect(wx, wy + wh * 0.3, ww, 3);
      // Fensterbank
      if (style !== 'office') { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(wx - 3, wy + wh, ww + 6, 4); }
      if (lit) {
        const warm = r();
        ge.fillStyle = warm < 0.75 ? `rgb(255,${190 + warm * 40},${110 + warm * 60})` : 'rgb(190,210,255)';
        ge.globalAlpha = 0.55 + r() * 0.45;
        ge.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        ge.globalAlpha = 1;
        // Gardinen
        ge.fillStyle = 'rgba(0,0,0,0.35)';
        if (r() < 0.6) { ge.fillRect(wx + 3, wy + 3, ww * 0.22, wh - 6); ge.fillRect(wx + ww * 0.78 - 3, wy + 3, ww * 0.22, wh - 6); }
      }
    }
  }
  return { map: tex(c), emissive: tex(ce), bayW: style === 'office' ? 3.2 : 3.8, floorH: style === 'office' ? 3.3 : 3.6, bays, floors };
}

/** Erdgeschoss-Zone: Läden mit Schaufenstern oder Altbau-Sockel. Eine Wdh. = 4 Achsen à 4 m, Höhe 4,2 m. */
export function groundFloor(kind: 'shop' | 'res', seed: number): FacadeSet {
  const W = 512, H = 134;
  const [c, g] = canvas(W, H);
  const [ce, ge] = canvas(W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  const r = rng(seed);
  g.fillStyle = kind === 'shop' ? '#d9d3c8' : '#cfc7b8'; g.fillRect(0, 0, W, H);
  noise(g, W, H, 0.1, seed, 2);
  // Sockel
  g.fillStyle = 'rgba(60,55,50,0.55)'; g.fillRect(0, H - 14, W, 14);
  for (let b = 0; b < 4; b++) {
    const x0 = b * 128;
    if (kind === 'shop') {
      const awn = r() < 0.4;
      const hue = Math.floor(r() * 360);
      g.fillStyle = '#2b2d31'; g.fillRect(x0 + 8, 30, 112, H - 44);
      const grd = g.createLinearGradient(x0, 30, x0 + 112, H);
      grd.addColorStop(0, 'rgba(200,215,230,0.45)'); grd.addColorStop(1, 'rgba(60,70,80,0.1)');
      g.fillStyle = grd; g.fillRect(x0 + 12, 34, 104, H - 52);
      // Ladenschild
      g.fillStyle = `hsl(${hue},35%,${25 + r() * 20}%)`; g.fillRect(x0 + 8, 10, 112, 16);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      for (let k = 0; k < 5; k++) g.fillRect(x0 + 24 + k * 16, 15, 10, 6);
      if (awn) { g.fillStyle = `hsl(${hue},45%,40%)`; g.fillRect(x0 + 4, 26, 120, 6); }
      // Auslage
      for (let k = 0; k < 6; k++) { g.fillStyle = `hsla(${Math.floor(r() * 360)},40%,55%,0.6)`; g.fillRect(x0 + 18 + k * 16, H - 40 - r() * 20, 10, 18); }
      ge.fillStyle = `rgba(255,${190 + r() * 40},${130 + r() * 60},${0.35 + r() * 0.35})`;
      ge.fillRect(x0 + 12, 34, 104, H - 52);
      ge.fillStyle = 'rgba(255,250,235,0.55)'; ge.fillRect(x0 + 8, 10, 112, 16);
    } else {
      const wx = x0 + 36, wy = 34, ww = 56, wh = 70;
      g.fillStyle = 'rgba(0,0,0,0.12)';
      for (let y = 6; y < H - 14; y += 14) g.fillRect(0, y, W, 2); // Rustika-Fugen
      g.fillStyle = '#2e3236'; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = '#eeeae2'; g.fillRect(wx, wy, ww, 3); g.fillRect(wx, wy + wh - 3, ww, 3); g.fillRect(wx + ww / 2 - 1, wy, 3, wh);
      if (r() < 0.35) { ge.fillStyle = 'rgba(255,215,150,0.7)'; ge.fillRect(wx + 3, wy + 3, ww - 6, wh - 6); }
    }
  }
  return { map: tex(c), emissive: tex(ce), bayW: 4, floorH: 4.2, bays: 4, floors: 1 };
}

export function roof() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#6e5c52'; g.fillRect(0, 0, 128, 128);
  noise(g, 128, 128, 0.2, 11, 2);
  g.fillStyle = 'rgba(0,0,0,0.15)';
  for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 128, 1);
  return tex(c);
}

/** Treppenstufen (U-Bahn-Zugang). */
export function stairs() {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#4a4a4c'; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 16) { g.fillStyle = '#6a6a6c'; g.fillRect(0, y, 64, 4); g.fillStyle = '#2c2c2e'; g.fillRect(0, y + 12, 64, 4); }
  return tex(c);
}

/** Runder Lichtfleck für Laternenlicht auf dem Boden. */
export function glow() {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,214,150,0.9)');
  grd.addColorStop(0.4, 'rgba(255,190,120,0.35)');
  grd.addColorStop(1, 'rgba(255,170,100,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c, false);
}

/** Litfaßsäule: bunte Plakate. */
export function posters() {
  const [c, g] = canvas(256, 128);
  const r = rng(21);
  g.fillStyle = '#ddd'; g.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 42) {
    g.fillStyle = `hsl(${Math.floor(r() * 360)},55%,${35 + r() * 30}%)`; g.fillRect(x + 2, 4, 38, 120);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(x + 6, 12 + r() * 20, 30, 6); g.fillRect(x + 6, 70, 24, 4);
  }
  return tex(c, true);
}

/** Text auf Schild (z. B. Ladenname, Hausnummer). */
export function label(text: string, bg: string, fg: string, w = 512, h = 96, font = 'bold 60px Helvetica, Arial, sans-serif') {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  return tex(c, false);
}

/** Blattbüschel mit Transparenz für Baumkronen (Graustufen, Farbe kommt pro Baum). */
export function leaves() {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  const r = rng(77);
  // Zweige
  g.strokeStyle = 'rgba(70,58,45,1)'; g.lineWidth = 2;
  for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(128, 128); const a = r() * Math.PI * 2; g.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100); g.stroke(); }
  // Blätter: viele kleine Ellipsen, innen dunkler, außen heller; Rand ausgefranst
  for (let i = 0; i < 1400; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * 118;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
    const l = 150 + (d / 118) * 70 + (r() - 0.5) * 60 - (y - 128) * 0.2;
    g.fillStyle = `rgb(${l | 0},${l | 0},${l | 0})`;
    g.save(); g.translate(x, y); g.rotate(r() * Math.PI);
    g.beginPath(); g.ellipse(0, 0, 3 + r() * 4, 1.8 + r() * 2.2, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  const t = tex(c, false);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
