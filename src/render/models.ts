import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Farbpalette "Glut gegen Nebel"
export const C = {
  brick: 0x7a3b2a, brickD: 0x5c2c20, wood: 0x6b4a2e, woodL: 0x8a6440, woodD: 0x3f2b1a, roof: 0x3a2a24, roofS: 0x2b2a2e,
  stone: 0x6f6a62, stoneL: 0x8b857a, stoneD: 0x4a4640, iron: 0x3c3d40, ironL: 0x5b5d61, brass: 0xb8925a, copper: 0xb5652f,
  canvas: 0xb9a888, soil: 0x4b3a28, crop: 0x6e7f3a, coal: 0x1c1b1a, glass: 0x9fb8c0, white: 0xd8cfbf, red: 0x8e2b22,
  glow: 0xffa040, glowY: 0xffd27a, tesla: 0x9fd8ff, aeth: 0x7fc8ff, steam: 0xdedad2,
};

type Geo = THREE.BufferGeometry;

/** Sammelt Primitive mit Vertexfarben und verschmilzt sie zu einer Geometrie */
export class MB {
  parts: Geo[] = [];
  glow: Geo[] = [];
  chimneys: THREE.Vector3[] = [];
  private add(g: Geo, color: number, x: number, y: number, z: number, ry = 0, glow = false, rx = 0, rz = 0) {
    g = g.toNonIndexed();
    g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry);
    g.translate(x, y, z);
    const col = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    // leichte Helligkeitsvariation je Fläche für den handgemalten Eindruck
    for (let i = 0; i < n; i++) {
      const f = 1 + (((i / 3) | 0) * 0.37 % 1 - 0.5) * 0.06;
      arr[i * 3] = col.r * f; arr[i * 3 + 1] = col.g * f; arr[i * 3 + 2] = col.b * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    (glow ? this.glow : this.parts).push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, ry = 0, glow = false) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry, glow);
  }
  cyl(rt: number, rb: number, h: number, color: number, x = 0, y = 0, z = 0, seg = 8, glow = false, rx = 0, rz = 0) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y + h / 2, z, 0, glow, rx, rz);
  }
  hcyl(r: number, len: number, color: number, x: number, y: number, z: number, ry = 0, seg = 8) {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.rotateZ(Math.PI / 2);
    return this.add(g, color, x, y, z, ry);
  }
  cone(r: number, h: number, color: number, x = 0, y = 0, z = 0, seg = 8, glow = false) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y + h / 2, z, 0, glow);
  }
  sphere(r: number, color: number, x = 0, y = 0, z = 0, glow = false, sy = 1) {
    const g = new THREE.SphereGeometry(r, 8, 6); g.scale(1, sy, 1);
    return this.add(g, color, x, y, z, 0, glow);
  }
  /** Satteldach (Prisma) */
  roof(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, ry = 0) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return this.add(g, color, x, y, z, ry);
  }
  chimney(x: number, y: number, z: number, h = 0.6, r = 0.08, color = C.brickD) {
    this.cyl(r, r * 1.1, h, color, x, y, z, 6);
    this.chimneys.push(new THREE.Vector3(x, y + h, z));
    return this;
  }
  windows(w: number, h: number, d: number, y: number, n: number, x = 0, z = 0) {
    for (let i = 0; i < n; i++) {
      const px = x - w / 2 + (i + 0.5) * w / n;
      this.box(0.1, 0.12, 0.02, C.glowY, px, y, z + d / 2 + 0.01, 0, true);
      this.box(0.1, 0.12, 0.02, C.glowY, px, y, z - d / 2 - 0.01, 0, true);
    }
    return this;
  }
  build(): { geo: Geo; glow: Geo | null; chimneys: THREE.Vector3[] } {
    const geo = mergeGeometries(this.parts, false)!;
    geo.computeVertexNormals();
    const glow = this.glow.length ? mergeGeometries(this.glow, false) : null;
    return { geo, glow, chimneys: this.chimneys };
  }
}

export interface Model { geo: Geo; glow: Geo | null; chimneys: THREE.Vector3[]; turret?: { geo: Geo; glow: Geo | null; y: number }; light?: { r: number; i: number; y: number; color?: number } }

const cache = new Map<string, Model>();

export function getModel(id: string): Model {
  let m = cache.get(id);
  if (!m) { m = makeModel(id); cache.set(id, m); }
  return m;
}

function turret(fn: (t: MB) => void, y: number) {
  const t = new MB(); fn(t); const b = t.build();
  return { geo: b.geo, glow: b.glow, y };
}

function makeModel(id: string): Model {
  const m = new MB();
  let tur: Model['turret'];
  let light: Model['light'];
  switch (id) {
    case 'kern': {
      m.cyl(1.45, 1.5, 0.3, C.stoneD); // Fundament
      m.cyl(1.25, 1.3, 0.12, C.brass, 0, 0.3);
      m.cyl(0.95, 1.05, 1.4, C.copper, 0, 0.42, 0, 12);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m.cyl(0.06, 0.06, 1.4, C.brass, Math.cos(a) * 1.0, 0.42, Math.sin(a) * 1.0, 5); }
      m.cyl(0.6, 0.95, 0.5, C.brass, 0, 1.82, 0, 12);
      m.cyl(0.25, 0.3, 0.3, C.iron, 0, 2.32, 0, 8);
      m.cyl(0.5, 0.5, 0.9, C.glow, 0, 0.6, 0, 12, true);
      for (const [x, z] of [[0.95, 0.95], [-0.95, 0.95], [0.95, -0.95]]) m.chimney(x, 0.3, z, 1.9, 0.12, C.iron);
      for (const [x, z] of [[-1.2, -0.6], [1.2, 0.4]]) m.hcyl(0.1, 0.6, C.copper, x, 0.5, z);
      light = { r: 14, i: 1.4, y: 1.2 };
      break;
    }
    case 'zelt':
      m.roof(0.9, 0.6, 0.9, C.canvas, 0, 0, 0);
      m.box(0.05, 0.62, 0.05, C.woodD, 0, 0, 0.47);
      m.box(0.16, 0.2, 0.02, C.glowY, 0, 0.02, 0.46, 0, true);
      break;
    case 'huette':
      m.box(1.6, 0.7, 1.4, C.wood);
      m.roof(1.8, 0.65, 1.6, C.roof, 0, 0.7, 0, Math.PI / 2);
      m.box(0.3, 0.45, 0.03, C.woodD, 0.3, 0, 0.71);
      m.windows(1.6, 0, 1.4, 0.35, 2, -0.2);
      m.chimney(-0.5, 0.9, -0.3, 0.6);
      break;
    case 'wohnhaus':
      m.box(1.7, 1.3, 1.5, C.brick);
      m.box(1.75, 0.08, 1.55, C.stoneL, 0, 0.62);
      m.roof(1.8, 0.7, 1.6, C.roofS, 0, 1.3, 0, Math.PI / 2);
      m.windows(1.7, 0, 1.5, 0.35, 3); m.windows(1.7, 0, 1.5, 0.95, 3);
      m.chimney(0.55, 1.3, 0.3, 0.7); m.chimney(-0.55, 1.3, -0.3, 0.7);
      break;
    case 'kaserne_wohn':
      m.box(2.7, 2.2, 2.4, C.brickD);
      for (let k = 0; k < 4; k++) m.windows(2.7, 0, 2.4, 0.3 + k * 0.5, 5);
      m.box(2.8, 0.15, 2.5, C.stone, 0, 2.2);
      m.chimney(0.9, 2.35, 0.8, 0.7); m.chimney(-0.9, 2.35, -0.8, 0.7); m.chimney(0, 2.35, 0, 0.8);
      break;
    case 'holzfaeller':
      m.box(1.1, 0.6, 0.9, C.woodL, -0.3, 0, -0.3);
      m.roof(1.25, 0.45, 1.05, C.roof, -0.3, 0.6, -0.3, Math.PI / 2);
      for (let i = 0; i < 4; i++) m.hcyl(0.1, 0.9, C.wood, 0.45, 0.1 + i * 0.12, 0.35 + (i % 2) * 0.1, Math.PI / 2);
      m.box(0.3, 0.3, 0.3, C.woodD, 0.5, 0, -0.5);
      break;
    case 'steinbruch':
      m.box(0.9, 0.5, 0.7, C.wood, -0.4, 0, 0.4);
      m.roof(1, 0.35, 0.8, C.roof, -0.4, 0.5, 0.4, Math.PI / 2);
      for (let i = 0; i < 5; i++) m.box(0.3, 0.25, 0.3, C.stoneL, 0.3 + (i % 2) * 0.35, (i > 2 ? 0.25 : 0), -0.4 + (i % 3) * 0.3);
      m.box(0.08, 1.3, 0.08, C.woodD, 0.6, 0, 0.6); m.box(0.9, 0.06, 0.06, C.woodD, 0.3, 1.3, 0.6);
      break;
    case 'jaeger':
      m.box(1.1, 0.55, 1, C.woodD, 0, 0, -0.2);
      m.roof(1.3, 0.5, 1.2, C.roof, 0, 0.55, -0.2, Math.PI / 2);
      m.box(0.05, 0.6, 0.05, C.woodD, -0.5, 0, 0.6); m.box(0.05, 0.6, 0.05, C.woodD, 0.5, 0, 0.6);
      m.box(1, 0.04, 0.04, C.woodD, 0, 0.6, 0.6);
      m.box(0.15, 0.25, 0.08, C.brickD, -0.2, 0.3, 0.6); m.box(0.15, 0.25, 0.08, C.brickD, 0.2, 0.3, 0.6);
      break;
    case 'feld':
      m.box(2.9, 0.06, 2.9, C.soil);
      for (let i = 0; i < 6; i++) m.box(2.6, 0.12, 0.22, C.crop, 0, 0.06, -1.2 + i * 0.48);
      for (const [x, z] of [[-1.45, -1.45], [1.45, -1.45], [-1.45, 1.45], [1.45, 1.45]]) m.box(0.06, 0.35, 0.06, C.woodD, x, 0, z);
      break;
    case 'fischer':
      m.box(1, 0.55, 0.9, C.wood, -0.3, 0, -0.3);
      m.roof(1.15, 0.4, 1.05, C.roof, -0.3, 0.55, -0.3, Math.PI / 2);
      m.box(0.4, 0.05, 1.2, C.woodL, 0.55, 0.12, 0.2);
      m.cyl(0.25, 0.25, 0.05, C.canvas, 0.3, 0.05, 0.6, 8);
      break;
    case 'brunnen':
      m.cyl(0.38, 0.4, 0.35, C.stone, 0, 0, 0, 10);
      m.cyl(0.28, 0.28, 0.05, 0x2a4a5a, 0, 0.32, 0, 10);
      m.box(0.05, 0.7, 0.05, C.woodD, -0.3, 0.35, 0); m.box(0.05, 0.7, 0.05, C.woodD, 0.3, 0.35, 0);
      m.roof(0.8, 0.25, 0.5, C.roof, 0, 1.0, 0);
      break;
    case 'kohlehaufen':
      m.cone(0.55, 0.5, C.coal, -0.3, 0, -0.2, 7); m.cone(0.45, 0.42, C.coal, 0.4, 0, 0.3, 7); m.cone(0.35, 0.3, 0x2a2622, 0.3, 0, -0.5, 6);
      m.box(0.5, 0.25, 0.35, C.woodD, -0.4, 0.05, 0.55); for (const x of [-0.6, -0.2]) m.cyl(0.08, 0.08, 0.04, C.iron, x, 0.02, 0.72, 6, false, Math.PI / 2);
      break;
    case 'kohlemine': case 'erzmine': {
      const ore = id === 'kohlemine' ? C.coal : 0x7a4a2a;
      m.box(1.6, 0.9, 1.3, id === 'kohlemine' ? C.brickD : C.stone, -0.5, 0, 0.5);
      m.roof(1.7, 0.45, 1.4, C.roofS, -0.5, 0.9, 0.5, Math.PI / 2);
      // Förderturm
      for (const [x, z] of [[0.4, -0.9], [1.1, -0.9], [0.4, -0.2], [1.1, -0.2]]) m.box(0.08, 1.9, 0.08, C.iron, x, 0, z);
      m.box(0.85, 0.08, 0.85, C.iron, 0.75, 1.9, -0.55);
      m.cyl(0.32, 0.32, 0.08, C.brass, 0.75, 2.0, -0.55, 12, false, Math.PI / 2);
      m.cone(0.45, 0.4, ore, -0.9, 0, -0.8, 7);
      m.chimney(-1.0, 0.9, 0.9, 1.1, 0.12);
      if (id === 'erzmine') { m.cyl(0.35, 0.45, 1.1, C.stoneD, 0.8, 0, 0.8, 8); m.cyl(0.2, 0.2, 0.1, C.glow, 0.8, 1.1, 0.8, 8, true); m.chimneys.push(new THREE.Vector3(0.8, 1.2, 0.8)); }
      m.windows(1.6, 0, 1.3, 0.45, 3, -0.5, 0.5);
      break;
    }
    case 'pumpwerk':
      m.box(1.3, 1.0, 1.1, C.brick, -0.2, 0, -0.2);
      m.roof(1.4, 0.4, 1.2, C.roofS, -0.2, 1.0, -0.2);
      m.cyl(0.4, 0.4, 0.1, C.iron, 0.65, 0.4, 0.5, 12, false, 0, Math.PI / 2);
      m.hcyl(0.1, 1.0, C.copper, 0.3, 0.2, 0.7, Math.PI / 2);
      m.chimney(-0.5, 1.0, -0.5, 0.8, 0.1);
      m.windows(1.3, 0, 1.1, 0.5, 2, -0.2, -0.2);
      break;
    case 'gewaechshaus':
      m.box(2.8, 0.15, 2.6, C.stoneD);
      m.box(2.6, 0.8, 2.4, C.glass, 0, 0.15);
      m.roof(2.7, 0.6, 2.5, 0xb3cdd2, 0, 0.95, 0, Math.PI / 2);
      for (let i = 0; i < 5; i++) m.box(0.04, 1.5, 2.45, C.brass, -1.3 + i * 0.65, 0.15, 0);
      for (let i = 0; i < 4; i++) m.box(2.2, 0.1, 0.25, C.crop, 0, 0.2, -0.9 + i * 0.6);
      m.box(2.0, 0.05, 1.8, C.glowY, 0, 0.3, 0, 0, true);
      break;
    case 'aetheritbohrer':
      m.box(1.6, 0.35, 1.6, C.iron);
      for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) m.box(0.08, 2.1, 0.08, C.ironL, x * 0.8, 0.35, z * 0.8);
      m.cone(0.25, 0.6, C.brass, 0, 0.35, 0, 6);
      m.cyl(0.2, 0.2, 0.4, C.aeth, 0, 1.2, 0, 8, true);
      m.box(0.9, 0.1, 0.9, C.brass, 0, 2.4);
      m.chimney(0.65, 0.35, 0.65, 0.8, 0.1, C.iron);
      light = { r: 4, i: 0.6, y: 1, color: C.aeth };
      break;
    case 'lager':
      m.box(1.8, 0.8, 1.4, C.woodL);
      m.roof(1.95, 0.55, 1.55, C.roof, 0, 0.8, 0, Math.PI / 2);
      for (let i = 0; i < 3; i++) m.box(0.3, 0.3, 0.3, C.wood, -0.6 + i * 0.4, 0, 0.85);
      m.box(0.6, 0.6, 0.03, C.woodD, 0, 0, 0.71);
      break;
    case 'werkstatt':
      m.box(1.7, 0.9, 1.4, C.brick);
      for (let i = 0; i < 3; i++) m.roof(0.58, 0.35, 1.45, C.roofS, -0.57 + i * 0.57, 0.9, 0, Math.PI / 2 * 0);
      m.chimney(0.6, 0.9, -0.5, 0.9);
      m.windows(1.7, 0, 1.4, 0.45, 3);
      m.cyl(0.25, 0.25, 0.06, C.brass, 0.86, 0.5, 0, 10, false, 0, Math.PI / 2);
      break;
    case 'stahlwerk':
      m.box(2.6, 1.3, 2.0, C.brickD, 0, 0, 0.3);
      m.roof(2.7, 0.6, 2.1, C.roofS, 0, 1.3, 0.3, Math.PI / 2);
      m.cyl(0.45, 0.55, 1.5, C.stoneD, -0.8, 0, -0.9, 8); m.cyl(0.25, 0.25, 0.12, C.glow, -0.8, 1.5, -0.9, 8, true);
      m.chimney(0.6, 0, -1.0, 2.6, 0.18); m.chimney(1.1, 0, -1.0, 2.2, 0.15);
      m.box(1.2, 0.3, 0.03, C.glow, 0, 0.2, 1.31, 0, true);
      m.chimneys.push(new THREE.Vector3(-0.8, 1.6, -0.9));
      light = { r: 4, i: 0.5, y: 1 };
      break;
    case 'apotheke':
      m.box(1.5, 0.95, 1.3, C.stoneL);
      m.roof(1.6, 0.5, 1.4, C.roof, 0, 0.95, 0, Math.PI / 2);
      m.box(0.4, 0.12, 0.03, C.white, 0, 0.7, 0.66); m.box(0.12, 0.4, 0.03, C.white, 0, 0.56, 0.665);
      m.windows(1.5, 0, 1.3, 0.4, 2);
      m.cyl(0.2, 0.25, 0.5, C.copper, 0.55, 0, 0.55, 8);
      break;
    case 'verstaerker':
      m.box(1.7, 0.2, 1.7, C.stoneD);
      m.sphere(0.6, C.copper, 0, 0.85, 0, false, 1.1);
      m.cyl(0.12, 0.12, 1.4, C.brass, 0.6, 0.2, 0.6, 6); m.cyl(0.12, 0.12, 1.4, C.brass, -0.6, 0.2, -0.6, 6);
      m.cyl(0.18, 0.18, 0.03, C.white, 0, 0.85, 0.66, 12, false, Math.PI / 2);
      m.box(0.6, 0.12, 0.6, C.glow, 0, 0.2, 0, 0, true);
      m.chimney(-0.6, 0.2, 0.6, 1.4, 0.09, C.iron);
      light = { r: 5, i: 0.6, y: 0.8 };
      break;
    case 'tor':
      m.box(0.24, 1.0, 1.0, C.stone, 0, 0, 0); // Torbogen-Pfeiler werden in der Instanzansicht ergänzt
      m.box(1.0, 0.25, 1.0, C.stone, 0, 0.95, 0);
      m.box(0.9, 0.85, 0.12, C.wood, 0, 0, 0);
      m.box(0.92, 0.06, 0.14, C.iron, 0, 0.25, 0); m.box(0.92, 0.06, 0.14, C.iron, 0, 0.6, 0);
      break;
    case 'ballista':
      for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) m.box(0.1, 1.2, 0.1, C.woodD, x, 0, z);
      m.box(0.9, 0.1, 0.9, C.wood, 0, 1.2);
      m.box(0.95, 0.2, 0.06, C.woodL, 0, 1.3, 0.45); m.box(0.95, 0.2, 0.06, C.woodL, 0, 1.3, -0.45);
      tur = turret(t => { t.box(0.12, 0.1, 0.8, C.woodL, 0, 0, 0); t.box(0.9, 0.06, 0.08, C.woodD, 0, 0.05, 0.2); t.box(0.04, 0.04, 0.6, C.iron, 0, 0.12, 0); }, 1.35);
      break;
    case 'wachturm':
      for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) m.box(0.09, 2.2, 0.09, C.woodD, x, 0, z);
      m.box(0.85, 0.08, 0.85, C.wood, 0, 2.2);
      m.roof(0.95, 0.45, 0.95, C.roof, 0, 2.7);
      for (const [x, z] of [[-0.4, 0], [0.4, 0]]) m.box(0.05, 0.5, 0.05, C.woodD, x, 2.25, z);
      m.sphere(0.1, C.glowY, 0, 2.45, 0, true);
      light = { r: 5, i: 0.5, y: 2.4 };
      break;
    case 'kanone':
      m.cyl(0.9, 1.0, 0.7, C.stone, 0, 0, 0, 10);
      m.cyl(0.95, 0.95, 0.08, C.brass, 0, 0.7, 0, 10);
      m.chimney(-0.6, 0.7, -0.6, 0.4, 0.08, C.iron);
      tur = turret(t => { t.box(0.6, 0.35, 0.6, C.iron, 0, 0, 0); t.hcyl(0.16, 1.2, C.ironL, 0.65, 0.25, 0); t.cyl(0.2, 0.2, 0.08, C.brass, 1.2, 0.25, 0, 8, false, 0, Math.PI / 2); }, 0.78);
      break;
    case 'gatling':
      m.box(1.6, 0.6, 1.6, C.ironL);
      m.box(1.7, 0.08, 1.7, C.brass, 0, 0.6);
      tur = turret(t => { t.cyl(0.35, 0.4, 0.4, C.iron, 0, 0, 0, 8); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; t.hcyl(0.04, 1.0, C.ironL, 0.65, 0.3 + Math.sin(a) * 0.1, Math.cos(a) * 0.1); } t.cyl(0.15, 0.15, 0.15, C.brass, 0.15, 0.22, 0, 8, false, 0, Math.PI / 2); }, 0.68);
      break;
    case 'flammenturm':
      m.cyl(0.4, 0.45, 1.3, C.iron, 0, 0, 0, 8);
      m.cyl(0.3, 0.3, 0.8, C.red, 0.25, 0, 0.25, 8);
      m.cyl(0.45, 0.45, 0.06, C.brass, 0, 1.3, 0, 8);
      m.sphere(0.07, C.glow, 0, 1.45, 0.3, true);
      tur = turret(t => { t.box(0.3, 0.25, 0.3, C.ironL, 0, 0, 0); t.hcyl(0.07, 0.6, C.copper, 0.4, 0.12, 0); }, 1.36);
      break;
    case 'moerser':
      m.cyl(1.0, 1.05, 0.4, C.stoneD, 0, 0, 0, 10);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; m.box(0.35, 0.3, 0.35, C.canvas, Math.cos(a) * 0.95, 0.4, Math.sin(a) * 0.95, a); }
      tur = turret(t => { t.box(0.6, 0.2, 0.6, C.iron, 0, 0, 0); t.cyl(0.28, 0.32, 0.8, C.ironL, 0.15, 0.1, 0, 10, false, 0, -0.7); t.cyl(0.32, 0.32, 0.08, C.brass, 0.15, 0.15, 0, 10, false, 0, -0.7); }, 0.4);
      break;
    case 'tesla':
      m.box(1.6, 0.3, 1.6, C.iron);
      m.cyl(0.25, 0.55, 2.0, C.copper, 0, 0.3, 0, 8);
      for (let k = 0; k < 6; k++) m.cyl(0.42 - k * 0.04, 0.42 - k * 0.04, 0.06, C.brass, 0, 0.5 + k * 0.28, 0, 10);
      m.sphere(0.4, C.tesla, 0, 2.6, 0, true);
      m.sphere(0.12, C.aeth, 0.6, 0.45, 0.6, true); m.sphere(0.12, C.aeth, -0.6, 0.45, -0.6, true);
      light = { r: 5, i: 0.7, y: 2.6, color: C.tesla };
      break;
    case 'leuchtfeuer':
      m.cyl(0.12, 0.15, 1.6, C.iron, 0, 0, 0, 6);
      m.cyl(0.35, 0.2, 0.3, C.brass, 0, 1.6, 0, 8);
      m.cone(0.25, 0.5, C.glow, 0, 1.75, 0, 7, true);
      light = { r: 9, i: 1.0, y: 1.9 };
      break;
    case 'kaserne':
      m.box(2.7, 0.9, 1.6, C.stone);
      m.roof(2.8, 0.5, 1.7, C.roofS, 0, 0.9, 0, 0);
      m.box(0.6, 0.6, 0.03, C.woodD, 0, 0, 0.81);
      m.box(0.05, 1.8, 0.05, C.woodD, 1.2, 0, 0.9); m.box(0.4, 0.28, 0.02, C.red, 1.42, 1.45, 0.9);
      m.windows(2.7, 0, 1.6, 0.45, 4);
      m.chimney(-1, 0.9, -0.4, 0.6);
      break;
    case 'luftschiffhafen':
      m.box(2.8, 0.2, 2.8, C.stoneD);
      for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) m.box(0.1, 3.0, 0.1, C.iron, x, 0.2, z);
      m.box(0.9, 0.1, 0.9, C.brass, 0, 3.2);
      m.sphere(1.0, 0x8c8a80, 1.0, 3.3, 0, false, 0.45);
      m.box(0.6, 0.25, 0.3, C.woodD, 1.0, 2.75, 0);
      m.sphere(0.07, C.glowY, 0, 3.35, 0, true);
      break;
    case 'lazarett':
      m.box(1.7, 0.9, 1.4, C.white);
      m.roof(1.8, 0.5, 1.5, C.red, 0, 0.9, 0, Math.PI / 2);
      m.windows(1.7, 0, 1.4, 0.45, 3);
      m.box(0.5, 0.5, 0.03, C.woodD, 0, 0, 0.71);
      break;
    case 'pub':
      m.box(1.6, 0.9, 1.4, C.woodL);
      m.box(1.65, 0.08, 1.45, C.woodD, 0, 0.45);
      m.roof(1.75, 0.55, 1.55, C.roof, 0, 0.9, 0, Math.PI / 2);
      m.box(0.04, 0.5, 0.04, C.woodD, 0.85, 0.6, 0.75); m.box(0.3, 0.22, 0.03, C.brass, 0.85, 0.75, 0.9);
      m.windows(1.6, 0, 1.4, 0.4, 3);
      m.chimney(-0.5, 0.9, 0.3, 0.6);
      light = { r: 3, i: 0.4, y: 0.6 };
      break;
    case 'kapelle':
      m.box(1.2, 1.0, 1.7, C.stoneL, 0, 0, 0.1);
      m.roof(1.3, 0.7, 1.8, C.roofS, 0, 1.0, 0.1);
      m.box(0.5, 1.9, 0.5, C.stoneL, 0, 0, -0.75);
      m.cone(0.38, 0.8, C.roofS, 0, 1.9, -0.75, 4);
      m.box(0.2, 0.35, 0.02, C.glowY, 0, 0.4, 0.96, 0, true);
      break;
    case 'kueche':
      m.box(1.6, 0.8, 1.4, C.stone);
      m.roof(1.7, 0.5, 1.5, C.roof, 0, 0.8, 0, Math.PI / 2);
      m.chimney(0.4, 0.8, 0, 1.0, 0.15); m.windows(1.6, 0, 1.4, 0.4, 2);
      break;
    case 'friedhof':
      m.box(2.9, 0.05, 2.9, 0x3e4a32);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) m.box(0.2, 0.3, 0.06, C.stoneL, -1 + i * 0.66, 0.05, -0.8 + j * 0.8);
      for (let i = 0; i < 12; i++) m.box(0.05, 0.35, 0.05, C.iron, -1.4 + i * 0.255, 0, 1.42);
      m.cone(0.35, 1.0, 0x23331f, 1.1, 0, -1.1, 6);
      break;
    case 'quarantaene':
      m.box(2.9, 0.04, 2.9, C.soil);
      for (let i = 0; i < 4; i++) { m.box(2.9, 0.4, 0.04, C.woodD, 0, 0, -1.45 + (i > 1 ? 2.9 : 0) * 0 + (i % 2) * 2.9); }
      m.box(0.04, 0.4, 2.9, C.woodD, -1.45, 0, 0); m.box(0.04, 0.4, 2.9, C.woodD, 1.45, 0, 0);
      m.roof(0.9, 0.6, 0.9, C.white, -0.6, 0, -0.5); m.roof(0.9, 0.6, 0.9, C.white, 0.6, 0, -0.5); m.roof(0.9, 0.6, 0.9, C.white, 0, 0, 0.6);
      break;
    case 'kontrollturm':
      m.box(1.4, 0.5, 1.4, C.iron);
      m.cyl(0.3, 0.45, 2.6, C.ironL, 0, 0.5, 0, 8);
      m.cyl(0.6, 0.6, 0.3, C.iron, 0, 3.1, 0, 8);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; m.cone(0.15, 0.3, C.brass, Math.cos(a) * 0.6, 3.1, Math.sin(a) * 0.6, 6); }
      m.cyl(0.62, 0.62, 0.06, C.glow, 0, 3.25, 0, 8, true);
      break;
    case 'automatenwerk':
      m.box(2.7, 1.4, 2.4, C.ironL);
      m.roof(2.8, 0.5, 2.5, C.roofS, 0, 1.4, 0, Math.PI / 2);
      m.cyl(0.6, 0.6, 0.12, C.brass, 0, 0.8, 1.22, 12, false, Math.PI / 2);
      m.chimney(1, 1.4, -0.8, 1.0, 0.15, C.iron); m.chimney(-1, 1.4, -0.8, 1.0, 0.15, C.iron);
      m.box(1.6, 0.2, 0.03, C.glow, 0, 0.3, 1.21, 0, true);
      break;
    case 'tempel':
      m.box(2.8, 0.3, 2.8, C.stoneL);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; m.cyl(0.1, 0.12, 1.4, C.stoneL, Math.cos(a) * 1.1, 0.3, Math.sin(a) * 1.1, 6); }
      m.cyl(1.25, 1.25, 0.15, C.stone, 0, 1.7, 0, 12);
      m.cyl(0.5, 0.6, 0.4, C.brass, 0, 0.3, 0, 10);
      m.cone(0.45, 1.0, C.glow, 0, 0.7, 0, 8, true);
      light = { r: 10, i: 1.2, y: 1.2 };
      break;
    case 'akademie':
      m.box(2.7, 1.1, 1.6, C.stoneL);
      m.box(2.75, 0.1, 1.65, C.brass, 0, 1.1);
      m.sphere(0.55, C.brass, 0, 1.2, 0, false, 0.8);
      for (let i = 0; i < 5; i++) m.cyl(0.07, 0.07, 1.0, C.white, -1.0 + i * 0.5, 0, 0.85, 6);
      m.windows(2.7, 0, 1.6, 0.55, 5);
      break;
    case 'labor':
      m.box(1.6, 0.9, 1.6, C.brick);
      m.sphere(0.6, C.glass, 0, 0.9, 0, false, 0.8);
      m.cyl(0.03, 0.03, 1.0, C.iron, 0.5, 0.9, 0.5, 4); m.sphere(0.08, C.tesla, 0.5, 1.95, 0.5, true);
      m.windows(1.6, 0, 1.6, 0.45, 2);
      m.chimney(-0.6, 0.9, -0.6, 0.6, 0.08, C.iron);
      break;
    default:
      m.box(0.8, 0.6, 0.8, C.stone);
  }
  const b = m.build();
  return { ...b, turret: tur, light };
}

// ---------- Instanzierte Kleinteile ----------
export function wallGeo(kind: 'palisade' | 'steinmauer' | 'stahlwall'): { geo: Geo; glow: Geo | null } {
  const m = new MB();
  if (kind === 'palisade') {
    for (let i = 0; i < 4; i++) { m.cyl(0.11, 0.12, 0.9 + (i % 2) * 0.12, C.wood, -0.375 + i * 0.25, 0, 0, 6); m.cone(0.11, 0.18, C.woodL, -0.375 + i * 0.25, 0.9 + (i % 2) * 0.12, 0, 6); }
    m.box(1.0, 0.08, 0.12, C.woodD, 0, 0.55, 0.1);
  } else if (kind === 'steinmauer') {
    m.box(1.0, 1.0, 0.8, C.stone);
    m.box(0.3, 0.22, 0.8, C.stoneL, -0.32, 1.0, 0); m.box(0.3, 0.22, 0.8, C.stoneL, 0.32, 1.0, 0);
    m.box(1.02, 0.08, 0.82, C.stoneD, 0, 0.45, 0);
  } else {
    m.box(1.0, 1.3, 0.85, C.iron);
    m.box(1.02, 0.1, 0.87, C.brass, 0, 0.25); m.box(1.02, 0.1, 0.87, C.brass, 0, 1.0);
    m.box(0.35, 0.2, 0.85, C.ironL, -0.3, 1.3, 0); m.box(0.35, 0.2, 0.85, C.ironL, 0.3, 1.3, 0);
  }
  const b = m.build();
  return { geo: b.geo, glow: b.glow };
}
export function wallPostGeo(kind: 'palisade' | 'steinmauer' | 'stahlwall'): Geo {
  const m = new MB();
  if (kind === 'palisade') m.cyl(0.14, 0.15, 1.05, C.woodD, 0, 0, 0, 6);
  else if (kind === 'steinmauer') { m.box(0.95, 1.25, 0.95, C.stoneL); m.box(1.0, 0.1, 1.0, C.stoneD, 0, 1.25); }
  else { m.box(0.95, 1.55, 0.95, C.ironL); m.box(1.0, 0.1, 1.0, C.brass, 0, 1.55); }
  return m.build().geo;
}
export function pipeHubGeo() { const m = new MB(); m.cyl(0.14, 0.14, 0.22, C.copper, 0, 0.12, 0, 8); m.cyl(0.18, 0.18, 0.05, C.brass, 0, 0.2, 0, 8); return m.build().geo; }
export function pipeArmGeo() { const m = new MB(); m.hcyl(0.09, 1.0, C.copper, 0.5, 0.22, 0, 0, 6); m.cyl(0.04, 0.04, 0.22, C.iron, 0.5, 0, 0, 4); return m.build().geo; }
export function wireGeo() {
  const m = new MB();
  for (const [x, z] of [[-0.35, -0.35], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35]]) m.box(0.05, 0.45, 0.05, C.woodD, x, 0, z);
  m.box(1.0, 0.03, 0.03, C.ironL, 0, 0.2, 0, Math.PI / 4); m.box(1.0, 0.03, 0.03, C.ironL, 0, 0.35, 0, -Math.PI / 4);
  m.box(1.0, 0.03, 0.03, C.ironL, 0, 0.28, 0, Math.PI / 4); m.box(1.0, 0.03, 0.03, C.ironL, 0, 0.12, 0, -Math.PI / 4);
  return m.build().geo;
}
export function mineGeo() { const m = new MB(); m.cyl(0.22, 0.25, 0.08, C.iron, 0, 0, 0, 8); m.cyl(0.05, 0.05, 0.05, C.red, 0, 0.08, 0, 6); return m.build().geo; }
export function geysirGeo() { const m = new MB(); m.cyl(0.35, 0.45, 0.25, C.stoneD, 0, 0, 0, 8); m.cyl(0.15, 0.15, 0.35, C.copper, 0, 0.25, 0, 8); m.cyl(0.2, 0.2, 0.05, C.brass, 0, 0.6, 0, 8); return m.build().geo; }

// ---------- Natur ----------
export function treeGeo() {
  const m = new MB();
  m.cyl(0.06, 0.09, 0.4, 0x3b2a1c, 0, 0, 0, 5);
  m.cone(0.42, 0.7, 0x22341f, 0, 0.3, 0, 6);
  m.cone(0.32, 0.55, 0x2a3f24, 0, 0.7, 0, 6);
  m.cone(0.2, 0.4, 0x30472a, 0, 1.05, 0, 6);
  return m.build().geo;
}
export function deadTreeGeo() {
  const m = new MB();
  m.cyl(0.05, 0.09, 1.1, 0x2e241b, 0, 0, 0, 5);
  m.cyl(0.03, 0.04, 0.5, 0x2e241b, 0.15, 0.6, 0, 4, false, 0, -0.7);
  m.cyl(0.03, 0.04, 0.4, 0x2e241b, -0.12, 0.75, 0, 4, false, 0, 0.8);
  return m.build().geo;
}
export function rockGeo(color = 0x5d5952) {
  const m = new MB();
  const g = new THREE.DodecahedronGeometry(0.45, 0); g.scale(1, 0.7, 1);
  (m as any).add(g, color, 0, 0.18, 0);
  const g2 = new THREE.DodecahedronGeometry(0.25, 0); g2.scale(1, 0.8, 1);
  (m as any).add(g2, color, 0.3, 0.1, 0.25);
  return m.build().geo;
}
export function ruinGeo() {
  const m = new MB();
  m.box(0.25, 0.9, 0.25, 0x5a524a, -0.25, 0, -0.2);
  m.box(0.7, 0.3, 0.2, 0x4f4842, 0.1, 0, 0.25);
  m.box(0.2, 0.5, 0.2, 0x5a524a, 0.3, 0, -0.3);
  m.sphere(0.08, C.aeth, 0, 0.05, 0, true);
  return m.build();
}

// ---------- Figuren ----------
export function enemyGeo(kind: string): { body: Geo; glow: Geo } {
  const b = new MB(); const g = new MB();
  const dark = 0x1e221a, dark2 = 0x262a20, vein = 0x9be05a;
  if (kind === 'kraehe') {
    b.sphere(0.25, dark, 0, 0.9, 0, false, 0.6);
    b.box(1.1, 0.04, 0.35, dark2, 0, 0.92, 0);
    b.cone(0.1, 0.3, dark, 0.3, 0.9, 0, 4);
    g.sphere(0.05, vein, 0.2, 0.98, 0.08, true); g.sphere(0.05, vein, 0.2, 0.98, -0.08, true);
    g.box(0.8, 0.02, 0.05, vein, 0, 0.95, 0, 0, true);
  } else if (kind === 'koloss') {
    b.sphere(0.9, dark, 0, 1.2, 0, false, 1.1);
    b.sphere(0.6, dark2, 0.3, 2.0, 0, false, 0.9);
    b.cyl(0.25, 0.3, 1.0, dark, -0.3, 0, 0.45, 6); b.cyl(0.25, 0.3, 1.0, dark, -0.3, 0, -0.45, 6);
    b.cyl(0.2, 0.28, 1.2, dark2, 0.5, 0.6, 0.8, 6, false, 0.6); b.cyl(0.2, 0.28, 1.2, dark2, 0.5, 0.6, -0.8, 6, false, -0.6);
    for (let i = 0; i < 10; i++) { const a = i * 2.4, h = 0.7 + (i % 4) * 0.35; g.sphere(0.12 + (i % 3) * 0.05, vein, Math.cos(a) * 0.8, h, Math.sin(a) * 0.8, true); }
    g.sphere(0.1, 0xe8ff9a, 0.75, 2.1, 0.15, true); g.sphere(0.1, 0xe8ff9a, 0.75, 2.1, -0.15, true);
  } else {
    const hunch = kind === 'laeufer' ? 0.55 : kind === 'brecher' ? 0.15 : 0.35;
    const wide = kind === 'brecher' ? 1.6 : kind === 'spucker' ? 1.2 : 1;
    b.cyl(0.07 * wide, 0.08, 0.5, dark, 0, 0, 0.1, 5); b.cyl(0.07 * wide, 0.08, 0.5, dark, 0, 0, -0.1, 5);
    const tg = new THREE.BoxGeometry(0.3 * wide, 0.55, 0.38 * wide); tg.rotateZ(-hunch); tg.translate(0.05, 0.75, 0);
    (b as any).add(tg, dark2, 0, 0, 0);
    b.sphere(0.14 * (kind === 'spucker' ? 1.4 : 1), dark, 0.22 + hunch * 0.2, 1.05, 0, false, kind === 'spucker' ? 1.2 : 1);
    b.cyl(0.05 * wide, 0.06, 0.55, dark, 0.2, 0.45, 0.22 * wide, 5, false, 0, -0.9 - hunch);
    b.cyl(0.05 * wide, 0.06, 0.55, dark, 0.2, 0.45, -0.22 * wide, 5, false, 0, -0.7 - hunch);
    if (kind === 'brecher') { b.box(0.15, 0.6, 0.55, 0x3a342c, 0.3, 0.5, 0); }
    if (kind === 'spucker') { g.sphere(0.12, 0xc4f060, 0.1, 0.8, 0.15, true); g.sphere(0.1, 0xc4f060, 0.05, 0.95, -0.12, true); }
    if (kind === 'schreier') { g.sphere(0.07, 0xf0ff9a, 0.4, 1.05, 0, true); }
    g.sphere(0.035, 0xd8ff8a, 0.32 + hunch * 0.2, 1.08, 0.06, true); g.sphere(0.035, 0xd8ff8a, 0.32 + hunch * 0.2, 1.08, -0.06, true);
    g.box(0.03, 0.4, 0.03, vein, 0.1, 0.6, 0.12, 0, true); g.box(0.03, 0.35, 0.03, vein, 0.05, 0.62, -0.1, 0, true);
  }
  return { body: b.build().geo, glow: g.glow.length ? mergeGeometries(g.glow, false)! : new THREE.BufferGeometry() };
}

export function unitGeo(kind: string): { geo: Geo; glow: Geo | null } {
  const m = new MB();
  const coat = kind === 'kommandant' ? 0x3a2c22 : kind === 'dampfritter' ? C.ironL : 0x3e3a2e;
  if (kind === 'dampfritter') {
    m.cyl(0.12, 0.15, 0.6, C.iron, 0, 0, 0.2, 6); m.cyl(0.12, 0.15, 0.6, C.iron, 0, 0, -0.2, 6);
    m.box(0.6, 0.6, 0.7, C.ironL, 0, 0.6, 0);
    m.box(0.62, 0.08, 0.72, C.brass, 0, 0.95, 0);
    m.cyl(0.1, 0.1, 0.5, C.iron, -0.2, 1.2, 0.2, 6); m.chimneys.push(new THREE.Vector3(-0.2, 1.7, 0.2));
    m.box(0.35, 0.12, 0.12, C.iron, 0.4, 0.75, 0.42); m.box(0.35, 0.12, 0.12, C.iron, 0.4, 0.75, -0.42);
    m.box(0.12, 0.08, 0.3, C.glow, 0.31, 0.95, 0, 0, true);
  } else {
    m.cyl(0.05, 0.06, 0.4, 0x2a2520, 0, 0, 0.07, 5); m.cyl(0.05, 0.06, 0.4, 0x2a2520, 0, 0, -0.07, 5);
    m.box(0.22, 0.42, 0.3, coat, 0, 0.4, 0);
    m.sphere(0.1, 0xc9a07a, 0, 0.92, 0);
    m.cyl(0.13, 0.12, 0.07, kind === 'kommandant' ? C.brass : C.brass, 0, 0.98, 0, 8);
    if (kind === 'kommandant') { m.box(0.06, 0.5, 0.32, 0x8e2b22, -0.13, 0.32, 0); }
    if (kind === 'flammentraeger') { m.cyl(0.08, 0.08, 0.35, C.red, -0.15, 0.45, 0, 6); m.hcyl(0.03, 0.4, C.copper, 0.2, 0.55, 0.12); m.sphere(0.03, C.glow, 0.4, 0.55, 0.12, true); }
    else if (kind === 'grenadier') { m.box(0.1, 0.15, 0.15, C.woodD, 0, 0.45, 0.17); m.hcyl(0.025, 0.45, C.iron, 0.2, 0.6, 0.12); }
    else m.hcyl(0.025, 0.55, C.iron, 0.25, 0.6, 0.12);
  }
  const b = m.build();
  return { geo: b.geo, glow: b.glow };
}

export function airshipGeo() {
  const m = new MB();
  m.sphere(1.4, 0x8c8a80, 0, 0, 0, false, 0.38);
  for (let i = -2; i <= 2; i++) m.box(0.04, 1.08, 1.08, C.brass, i * 0.5, -0.54, 0);
  m.box(0.9, 0.3, 0.35, C.woodD, 0, -0.75, 0);
  m.box(0.5, 0.05, 0.5, 0x6e6c64, -1.25, 0, 0);
  m.box(0.5, 0.5, 0.05, 0x6e6c64, -1.25, -0.25, 0);
  m.box(0.2, 0.05, 0.03, C.glowY, 0, -0.65, 0.18, 0, true);
  return m.build();
}
