// Straßenverkehr auf dem amtlichen Straßennetz (Detailnetz Berlin): Spurfolge, IDM-Abstandsregelung,
// Einbahnstraßen, Ampelphasen, Bremsen vor dem Spieler.
import * as THREE from 'three';
import type { Segment, SignalHead } from '../world/world';

const S = 0.1;

interface Seg { src: Segment; pts: number[]; cum: number[]; len: number; drivable: boolean; offset: number; main: boolean }
interface Link { seg: number; dir: 1 | -1 }
type VType = 'compact' | 'sedan' | 'van' | 'taxi' | 'bus';
interface Car {
  seg: number; dir: 1 | -1; s: number; v: number; v0: number; type: VType; color: THREE.Color; len: number;
  next: Link | null; x: number; z: number; heading: number; blockedT: number; alive: boolean;
}

const TYPES: Record<VType, { w: number; h: number; l: number; cab: [number, number, number, number]; v0: number }> = {
  compact: { w: 1.7, h: 0.75, l: 3.9, cab: [1.55, 0.6, 1.9, -0.1], v0: 12.5 },
  sedan: { w: 1.82, h: 0.72, l: 4.7, cab: [1.62, 0.58, 2.3, -0.15], v0: 13.5 },
  van: { w: 1.95, h: 1.5, l: 5.2, cab: [1.85, 0.5, 1.2, 1.7], v0: 12 },
  taxi: { w: 1.82, h: 0.72, l: 4.8, cab: [1.62, 0.58, 2.3, -0.15], v0: 13.5 },
  bus: { w: 2.5, h: 3.9, l: 11.4, cab: [2.45, 0.9, 11.2, 0], v0: 11 },
};
const COLORS = [0x1d1f22, 0xe9e9e6, 0x8a8d91, 0x5b6066, 0x24395e, 0x6e1c22, 0x2f4a3a, 0xc9c3b2, 0x404448, 0x2e2e3a, 0x9aa4ad, 0x7b5a3a];

export class Traffic {
  segs: Seg[] = [];
  private byNode = new Map<string, Link[]>();
  cars: Car[] = [];
  private signalNodes: Record<string, number> = {};
  private time = 0;
  private parts: Record<string, THREE.InstancedMesh> = {};
  private dummy = new THREE.Object3D();
  private rnd: () => number;
  lightMaterial: THREE.MeshStandardMaterial;
  tailMaterial: THREE.MeshStandardMaterial;

  constructor(segments: Segment[], nodes: Record<string, [number, number, number]>, private max: number, group: THREE.Object3D, shadows: boolean, seed = 7) {
    let s = seed;
    this.rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (const [id, n] of Object.entries(nodes)) if (n[2]) this.signalNodes[id] = (Number(id) % 40);
    segments.forEach((src, i) => {
      const pts = src.p.map(v => v * S);
      const cum = [0];
      for (let k = 2; k < pts.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]));
      const len = cum[cum.length - 1];
      const [w0, w1] = src.w;
      const drivable = !(w0 === 0 && w1 === 3) && len > 4 && w1 - w0 > 2.2;
      const offset = src.d === 'B' ? w0 + Math.min(1.75, (w1 - w0) / 2) : (w0 > 1 ? w0 + (w1 - w0) / 2 : 0);
      this.segs.push({ src, pts, cum, len, drivable, offset, main: ['II', 'III', 'IV'].includes(src.c) });
      if (!drivable) return;
      if (src.d !== 'G') this.link(src.a, { seg: i, dir: 1 });
      if (src.d !== 'R') this.link(src.b, { seg: i, dir: -1 });
    });

    const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.3, ...o });
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const mk = (name: string, geo: THREE.BufferGeometry, m: THREE.Material, n = max) => {
      const im = new THREE.InstancedMesh(geo, m, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = shadows && (name === 'body' || name === 'cab');
      im.frustumCulled = false;
      im.count = 0;
      group.add(im);
      this.parts[name] = im;
    };
    mk('body', unit, mat(0xffffff, { metalness: 0.5, roughness: 0.35 }));
    mk('cab', unit, mat(0x1a2028, { metalness: 0.8, roughness: 0.15 }));
    mk('wheel', new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10).rotateZ(Math.PI / 2), mat(0x151515, { roughness: 0.9, metalness: 0 }), max * 4);
    this.lightMaterial = mat(0xffffff, { emissive: new THREE.Color(0xfff2d0), emissiveIntensity: 0.2 });
    this.tailMaterial = mat(0x550000, { emissive: new THREE.Color(0xff1a10), emissiveIntensity: 0.3 });
    mk('head', unit, this.lightMaterial, max * 2);
    mk('tail', unit, this.tailMaterial, max * 2);
    mk('sign', unit, mat(0xf2c200, { emissive: new THREE.Color(0x553f00) }));
  }

  private link(node: string, l: Link) { let a = this.byNode.get(node); if (!a) this.byNode.set(node, (a = [])); a.push(l); }

  /** Position und Richtung auf einem Abschnitt (s ab Einfahrt). */
  at(segI: number, dir: 1 | -1, s: number): [number, number, number, number] {
    const g = this.segs[segI];
    const d = dir === 1 ? s : g.len - s;
    let k = 0;
    while (k < g.cum.length - 2 && g.cum[k + 1] < d) k++;
    const t = Math.max(0, Math.min(1, (d - g.cum[k]) / ((g.cum[k + 1] - g.cum[k]) || 1)));
    const x1 = g.pts[k * 2], z1 = g.pts[k * 2 + 1], x2 = g.pts[k * 2 + 2], z2 = g.pts[k * 2 + 3];
    let tx = x2 - x1, tz = z2 - z1;
    const L = Math.hypot(tx, tz) || 1;
    tx = (tx / L) * dir; tz = (tz / L) * dir;
    const x = x1 + (x2 - x1) * t - tz * g.offset, z = z1 + (z2 - z1) * t + tx * g.offset;
    return [x, z, tx, tz];
  }

  private endNode(c: { seg: number; dir: 1 | -1 }) { const g = this.segs[c.seg].src; return c.dir === 1 ? g.b : g.a; }

  private chooseNext(c: Car): Link | null {
    const node = this.endNode(c);
    const opts = (this.byNode.get(node) ?? []).filter(l => l.seg !== c.seg);
    if (!opts.length) return (this.byNode.get(node) ?? []).find(l => l.seg === c.seg) ?? null; // Sackgasse: wenden
    if (c.type === 'bus') { const m = opts.filter(o => this.segs[o.seg].main); if (m.length) return m[Math.floor(this.rnd() * m.length)]; }
    // Hauptstraßen bevorzugen, geradeaus bevorzugen
    const [, , tx, tz] = this.at(c.seg, c.dir, this.segs[c.seg].len - 0.5);
    let best: Link | null = null, bestW = -1;
    for (const o of opts) {
      const [, , ox, oz] = this.at(o.seg, o.dir, 0.5);
      const straight = tx * ox + tz * oz;
      const w = (this.segs[o.seg].main ? 2 : 1) * (1.2 + straight) * (0.4 + this.rnd());
      if (w > bestW) { bestW = w; best = o; }
    }
    return best;
  }

  /** Ampelzustand für eine Achse an einem Knoten: 0 grün, 1 gelb, 2 rot. */
  signalState(node: string, axis: number): number {
    const off = this.signalNodes[node];
    if (off === undefined) return 0;
    const t = (this.time + off) % 40;
    const tt = axis === 0 ? t : (t + 20) % 40;
    return tt < 17 ? 0 : tt < 20 ? 1 : 2;
  }

  private spawn(px: number, pz: number, minD: number, maxD: number): boolean {
    for (let attempt = 0; attempt < 25; attempt++) {
      const i = Math.floor(this.rnd() * this.segs.length);
      const g = this.segs[i];
      if (!g.drivable) continue;
      const mx = g.pts[Math.floor(g.pts.length / 4) * 2], mz = g.pts[Math.floor(g.pts.length / 4) * 2 + 1];
      const d = Math.hypot(mx - px, mz - pz);
      if (d < minD || d > maxD) continue;
      const dir: 1 | -1 = g.src.d === 'R' ? 1 : g.src.d === 'G' ? -1 : this.rnd() < 0.5 ? 1 : -1;
      const s = this.rnd() * g.len;
      if (this.cars.some(c => c.alive && c.seg === i && c.dir === dir && Math.abs(c.s - s) < 14)) continue;
      const r = this.rnd();
      let type: VType = r < 0.12 ? 'taxi' : r < 0.27 ? 'van' : r < 0.55 ? 'compact' : 'sedan';
      if (g.main && this.rnd() < 0.06) type = 'bus';
      const color = new THREE.Color(type === 'taxi' ? 0xefe6c4 : type === 'bus' ? 0xf2c200 : COLORS[Math.floor(this.rnd() * COLORS.length)]);
      const car: Car = { seg: i, dir, s, v: 6, v0: TYPES[type].v0 * (0.85 + this.rnd() * 0.25), type, color, len: TYPES[type].l, next: null, x: 0, z: 0, heading: 0, blockedT: 0, alive: true };
      car.next = this.chooseNext(car);
      const free = this.cars.findIndex(c => !c.alive);
      if (free >= 0) this.cars[free] = car; else this.cars.push(car);
      return true;
    }
    return false;
  }

  /** Simulationsschritt. px/pz: Spieler. Rückgabe: Hupe ausgelöst? */
  update(dt: number, px: number, pz: number, density: number, signals: SignalHead[]): boolean {
    this.time += dt;
    let honk = false;
    const target = Math.round(this.max * density);
    const alive = this.cars.filter(c => c.alive);
    for (const c of alive) if (Math.hypot(c.x - px, c.z - pz) > 340) c.alive = false;
    let n = this.cars.filter(c => c.alive).length;
    let spawns = 0;
    while (n < target && spawns < 4) { if (this.spawn(px, pz, n < target / 2 && this.time < 1 ? 15 : 110, 300)) n++; spawns++; }
    while (n > target + 2) { const far = this.cars.filter(c => c.alive).sort((a, b) => Math.hypot(b.x - px, b.z - pz) - Math.hypot(a.x - px, a.z - pz))[0]; far.alive = false; n--; }

    // Fahrzeuge je Abschnitt/Richtung sortieren
    const lanes = new Map<string, Car[]>();
    for (const c of this.cars) if (c.alive) { const k = c.seg * 2 + (c.dir === 1 ? 0 : 1); const a = lanes.get(String(k)) ?? []; a.push(c); lanes.set(String(k), a); }
    for (const a of lanes.values()) a.sort((x, y) => x.s - y.s);
    const laneOf = (l: Link) => lanes.get(String(l.seg * 2 + (l.dir === 1 ? 0 : 1))) ?? [];

    for (const c of this.cars) {
      if (!c.alive) continue;
      const g = this.segs[c.seg];
      // Abstand zum Vordermann
      let gap = 1e9, vLead = c.v0;
      const lane = laneOf(c);
      const idx = lane.indexOf(c);
      if (idx >= 0 && idx < lane.length - 1) { const l = lane[idx + 1]; gap = l.s - c.s - (l.len + c.len) / 2; vLead = l.v; }
      else if (c.next) {
        const nl = laneOf(c.next);
        if (nl.length) { const l = nl[0]; gap = g.len - c.s + l.s - (l.len + c.len) / 2; vLead = l.v; }
      }
      // Ampel
      const node = this.endNode(c);
      const toEnd = g.len - c.s;
      if (this.signalNodes[node] !== undefined && toEnd > 6) {
        const [, , tx, tz] = this.at(c.seg, c.dir, g.len - 0.5);
        const axis = Math.abs(tx) > Math.abs(tz) ? 0 : 1;
        const st = this.signalState(node, axis);
        const stopAt = toEnd - 11 - c.len / 2;
        if ((st === 2 || (st === 1 && stopAt > 6)) && stopAt > -1 && stopAt < gap) { gap = Math.max(0.1, stopAt); vLead = 0; }
      }
      // Spieler auf der Fahrbahn
      const [, , fx, fz] = this.at(c.seg, c.dir, Math.min(g.len, c.s));
      const rx = px - c.x, rz = pz - c.z;
      const ahead = rx * fx + rz * fz, lat = Math.abs(-rx * fz + rz * fx);
      if (ahead > 0 && ahead < 30 && lat < 1.7) {
        const pg = ahead - c.len / 2 - 1.2;
        if (pg < gap) { gap = Math.max(0.05, pg); vLead = 0; }
        if (pg < 8 && c.v < 1) { c.blockedT += dt; if (c.blockedT > 2.5) { honk = true; c.blockedT = -4; } }
      } else c.blockedT = Math.max(0, c.blockedT - dt);
      // IDM
      const v0 = g.main ? c.v0 : c.v0 * 0.75;
      const a = 2.0, b = 3.0, s0 = 2.2, T = 1.3;
      const sStar = s0 + Math.max(0, c.v * T + (c.v * (c.v - vLead)) / (2 * Math.sqrt(a * b)));
      let acc = a * (1 - Math.pow(c.v / v0, 4) - Math.pow(sStar / Math.max(gap, 0.1), 2));
      acc = Math.max(-9, acc);
      c.v = Math.max(0, c.v + acc * dt);
      if (gap < 0.3) c.v = 0;
      c.s += c.v * dt;
      // Abschnittswechsel
      if (c.s >= g.len) {
        if (!c.next) { c.alive = false; continue; }
        c.s -= g.len;
        c.seg = c.next.seg; c.dir = c.next.dir;
        c.next = this.chooseNext(c);
      }
      const [x, z, tx, tz] = this.at(c.seg, c.dir, Math.min(c.s, this.segs[c.seg].len));
      const h = Math.atan2(tx, tz);
      let dh = h - c.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      c.heading += dh * Math.min(1, dt * 6);
      c.x = x; c.z = z;
    }

    // Ampelfarben
    for (const sg of signals) {
      const st = this.signalState(sg.node, sg.axis);
      sg.mesh.setColorAt(sg.index, this.tmpColor.set(st === 0 ? 0x22ff55 : st === 1 ? 0xffb300 : 0xff2a1a));
    }
    if (signals.length && signals[0].mesh.instanceColor) signals[0].mesh.instanceColor.needsUpdate = true;
    this.render();
    return honk;
  }
  private tmpColor = new THREE.Color();

  private render() {
    let n = 0, w = 0, l = 0, sg = 0;
    const D = this.dummy;
    const put = (name: string, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, _c: null, col?: THREE.Color) => {
      D.position.set(x, y, z); D.scale.set(sx, sy, sz); D.updateMatrix();
      D.matrix.premultiply(this.carMatrix);
      this.parts[name].setMatrixAt(i, D.matrix);
      if (col) this.parts[name].setColorAt(i, col);
    };
    for (const c of this.cars) {
      if (!c.alive) continue;
      const t = TYPES[c.type];
      this.carMatrix.makeRotationY(c.heading).setPosition(c.x, 0, c.z);
      const by = c.type === 'bus' ? 0.35 : 0.3;
      put('body', n, 0, by + t.h / 2, 0, t.w, t.h, t.l, null, c.color);
      const [cw, ch, cl, cz] = t.cab;
      if (c.type === 'bus') put('cab', n, 0, by + 0.9, 0, cw, ch, cl, null);
      else put('cab', n, 0, by + t.h + ch / 2 - 0.02, cz, cw, ch, cl, null);
      if (c.type === 'bus') { put('cab', n, 0, by + 2.7, 0, cw, ch, cl, null); }
      const wz = t.l / 2 - 0.85;
      for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) put('wheel', w++, sx * (t.w / 2 - 0.12), 0.33, sz * wz, 1, 1, 1, null);
      put('head', l, -t.w / 2 + 0.3, by + 0.35, t.l / 2 + 0.01, 0.35, 0.14, 0.04, null);
      put('tail', l, -t.w / 2 + 0.25, by + 0.4, -t.l / 2 - 0.01, 0.3, 0.14, 0.04, null);
      l++;
      put('head', l, t.w / 2 - 0.3, by + 0.35, t.l / 2 + 0.01, 0.35, 0.14, 0.04, null);
      put('tail', l, t.w / 2 - 0.25, by + 0.4, -t.l / 2 - 0.01, 0.3, 0.14, 0.04, null);
      l++;
      if (c.type === 'taxi') put('sign', sg++, 0, by + t.h + 0.62, -0.2, 0.5, 0.16, 0.22, null);
      n++;
    }
    this.parts.body.count = n; this.parts.cab.count = n; this.parts.wheel.count = w; this.parts.head.count = l; this.parts.tail.count = l; this.parts.sign.count = sg;
    for (const p of Object.values(this.parts)) { p.instanceMatrix.needsUpdate = true; if (p.instanceColor) p.instanceColor.needsUpdate = true; }
  }
  private carMatrix = new THREE.Matrix4();

  /** Fahrzeuge als Hindernisse für den Spieler (Mittelpunkt, Halbmaße, Richtung). */
  obstacles() {
    return this.cars.filter(c => c.alive).map(c => ({ x: c.x, z: c.z, hw: TYPES[c.type].w / 2, hl: TYPES[c.type].l / 2, heading: c.heading }));
  }
}
