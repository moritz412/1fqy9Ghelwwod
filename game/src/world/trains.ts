// S-Bahn-Züge auf der Stadtbahn: fahren auf den aus Bahnflächen/Bahnsteigen abgeleiteten Gleisen
// (station.json "tracks"), halten an den Bahnsteigen. Rot-ockerfarbene Lackierung, generisches Fahrzeug.
import * as THREE from 'three';
import { facadeUniforms } from './lod2';

const CAR = 18.4, GAP = 0.9, CARS = 6;
const VMAX = 16, ACC = 0.9, DWELL = 25;

class Path {
  pts: THREE.Vector3[]; s: number[]; len: number;
  constructor(flat: number[]) {
    this.pts = [];
    for (let i = 0; i < flat.length; i += 3) this.pts.push(new THREE.Vector3(flat[i], flat[i + 1], flat[i + 2]));
    this.s = [0];
    for (let i = 1; i < this.pts.length; i++) this.s.push(this.s[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.len = this.s[this.s.length - 1];
  }
  at(s: number, out: THREE.Vector3) {
    s = Math.max(0, Math.min(this.len, s));
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    const t = (s - this.s[lo]) / Math.max(1e-6, this.s[hi] - this.s[lo]);
    return out.lerpVectors(this.pts[lo], this.pts[hi], t);
  }
  nearest(x: number, z: number) {
    let best = 0, bd = 1e18;
    this.pts.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } });
    return this.s[best];
  }
}

function carTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const x = c.getContext('2d')!;
  // Unterteil rot, Fensterband/Oberteil ocker, Dach grau (Textur auf Seitenflächen)
  x.fillStyle = '#b5322c'; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = '#d9a441'; x.fillRect(0, 0, 1024, 118);
  x.fillStyle = '#7d7f80'; x.fillRect(0, 0, 1024, 14);
  // Fenster
  for (let i = 0; i < 8; i++) {
    const wx = 40 + i * 122;
    x.fillStyle = '#1e2328'; x.fillRect(wx, 30, 96, 70);
    x.fillStyle = 'rgba(160,180,200,0.35)'; x.fillRect(wx, 30, 96, 26);
  }
  // Türen (3 je Seite)
  for (const dx of [150, 500, 850]) {
    x.fillStyle = '#9a2a25'; x.fillRect(dx - 40, 26, 80, 208);
    x.fillStyle = '#1e2328'; x.fillRect(dx - 34, 34, 30, 110); x.fillRect(dx + 4, 34, 30, 110);
    x.fillStyle = '#222'; x.fillRect(dx - 1, 26, 2, 208);
  }
  x.fillStyle = '#3a3a3a'; x.fillRect(0, 236, 1024, 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function carEmissive() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = '#ffe0a8';
  for (let i = 0; i < 8; i++) x.fillRect(40 + i * 122, 30, 96, 70);
  for (const dx of [150, 500, 850]) { x.fillRect(dx - 34, 34, 30, 110); x.fillRect(dx + 4, 34, 30, 110); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export interface Train { path: Path; s: number; v: number; dwell: number; stops: number[]; next: number; cars: THREE.Mesh[] }

export class Trains {
  group = new THREE.Group();
  trains: Train[] = [];
  private tmpA = new THREE.Vector3(); private tmpB = new THREE.Vector3();

  constructor(tracks: number[][], stations: { c: [number, number] }[], railY?: (x: number, z: number) => number | null) {
    if (!tracks?.length) return;
    // Höhe der Gleise an die tatsächliche Viaduktoberfläche anpassen
    if (railY) tracks = tracks.map(t => { const o = t.slice(); for (let i = 0; i < o.length; i += 3) { const y = railY(o[i], o[i + 2]); if (y !== null) o[i + 1] = y; } return o; });
    const side = carTexture(), em = carEmissive();
    const sideMat = new THREE.MeshStandardMaterial({ map: side, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.45, metalness: 0.2 });
    sideMat.onBeforeRender = () => { sideMat.emissiveIntensity = 0.15 + facadeUniforms.uNight.value * 0.6; };
    const roof = new THREE.MeshStandardMaterial({ color: 0x77797a, roughness: 0.6, metalness: 0.4 });
    const front = new THREE.MeshStandardMaterial({ color: 0xb5322c, roughness: 0.4 });
    const under = new THREE.MeshStandardMaterial({ color: 0x252525, roughness: 0.9 });
    const geo = new THREE.BoxGeometry(CAR, 3.1, 3.0).translate(0, 1.95, 0);
    // Box-Materialreihenfolge: +x, -x, +y, -y, +z, -z → Seiten sind ±z (Fahrzeuglängsachse = x)
    const mats = [front, front, roof, under, sideMat, sideMat];
    const bogie = new THREE.BoxGeometry(CAR - 2, 0.6, 2.4).translate(0, 0.45, 0);
    tracks.forEach((flat, ti) => {
      const path = new Path(ti === 1 ? reverse(flat) : flat);
      // je Bahnhof nur das längste Dach (wie beim Gleisbau), doppelte Halte entfernen
      const best = new Map<number, { c: [number, number]; L: number }>();
      for (const c of stations as { c: [number, number]; L: number }[]) { const k = Math.round(c.c[0] / 500); if (!best.has(k) || c.L > best.get(k)!.L) best.set(k, c); }
      const stops = [...best.values()].map(c => path.nearest(c.c[0], c.c[1]) + CARS * (CAR + GAP) / 2).filter(s => s > 60 && s < path.len - 20).sort((a, b) => a - b);
      for (let k = 0; k < 2; k++) {
        const cars: THREE.Mesh[] = [];
        for (let i = 0; i < CARS; i++) {
          const m = new THREE.Mesh(geo, mats);
          const u = new THREE.Mesh(bogie, under); m.add(u);
          m.castShadow = true;
          this.group.add(m); cars.push(m);
        }
        const s0 = (path.len * (k + 0.35 * ti)) / 2;
        this.trains.push({ path, s: s0 % path.len, v: VMAX * 0.6, dwell: 0, stops, next: stops.findIndex(s => s > s0), cars });
      }
    });
  }

  update(dt: number) {
    dt = Math.min(dt, 0.1);
    const trainLen = CARS * (CAR + GAP);
    for (const t of this.trains) {
      if (t.dwell > 0) { t.dwell -= dt; if (t.dwell <= 0) t.next = t.stops.findIndex(s => s > t.s + 5); }
      else {
        const stop = t.next >= 0 ? t.stops[t.next] : Infinity;
        const dist = stop - t.s;
        const vTarget = Math.min(VMAX, Math.sqrt(Math.max(0, 2 * ACC * Math.max(0, dist - 1))));
        t.v += Math.max(-ACC * 1.5 * dt, Math.min(ACC * dt, vTarget - t.v));
        t.s += Math.max(0, t.v) * dt;
        if (dist < 1.2 && t.v < 0.6) { t.v = 0; t.dwell = DWELL; }
        if (t.s > t.path.len + trainLen) { t.s = -10; t.v = VMAX * 0.6; t.next = t.stops.findIndex(s => s > 0); }
      }
      // Wagen entlang der Kurve: Spitze bei s, Wagen i dahinter
      for (let i = 0; i < t.cars.length; i++) {
        const sf = t.s - i * (CAR + GAP), sb = sf - CAR;
        const m = t.cars[i];
        const vis = sf > 0 && sb < t.path.len;
        m.visible = vis;
        if (!vis) continue;
        const a = t.path.at(sf, this.tmpA), b = t.path.at(sb, this.tmpB);
        m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.2, (a.z + b.z) / 2);
        m.rotation.set(0, Math.atan2(-(a.z - b.z), a.x - b.x), Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)), 'YZX');
      }
    }
  }
}

function reverse(flat: number[]) {
  const out: number[] = [];
  for (let i = flat.length - 3; i >= 0; i -= 3) out.push(flat[i], flat[i + 1], flat[i + 2]);
  return out;
}
