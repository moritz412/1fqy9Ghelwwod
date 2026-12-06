// Innenräume (fiktiv): Wohnung Kantstraße 103 (3. OG), Treppenhaus, Kantkiosk.
import * as THREE from 'three';
import { Collision } from './collision';
import { label } from './textures';

export interface Spot { x: number; z: number; heading: number }
export interface Interactable { id: string; x: number; z: number; r: number }
export interface Interior {
  id: string;
  name: string;
  group: THREE.Group;
  collision: Collision;
  entry: Record<string, Spot>;
  spots: Record<string, Spot>;
  interact: Interactable[];
  windows: THREE.MeshBasicMaterial[];
  lights: THREE.Light[];
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rep: [number, number] = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const parquet = () => canvasTex(256, 256, g => {
  for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 64) {
    const off = (y / 32) % 2 ? 32 : 0;
    for (const [dx, w] of [[0, 64]] as const) {
      const v = 120 + Math.random() * 40;
      g.fillStyle = `rgb(${v + 40},${v},${v - 40})`; g.fillRect(x + off + dx, y, w, 32);
      g.strokeStyle = 'rgba(60,35,15,0.5)'; g.strokeRect(x + off + dx + 0.5, y + 0.5, w - 1, 31);
    }
  }
}, [3, 3]);
const terrazzo = () => canvasTex(256, 256, g => {
  g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) { g.fillStyle = ['#8a8274', '#d8d2c6', '#6e675c', '#a39a8b'][i % 4]; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 2 + Math.random() * 3); }
  g.fillStyle = 'rgba(50,40,30,0.35)'; for (let k = 0; k < 256; k += 64) { g.fillRect(k, 0, 2, 256); g.fillRect(0, k, 256, 2); }
}, [2, 2]);
const tiles = () => canvasTex(128, 128, g => {
  for (let y = 0; y < 128; y += 32) for (let x = 0; x < 128; x += 32) { g.fillStyle = (x + y) % 64 ? '#d8d4cc' : '#c4bfb5'; g.fillRect(x, y, 32, 32); }
  g.fillStyle = 'rgba(0,0,0,0.2)'; for (let k = 0; k < 128; k += 32) { g.fillRect(k, 0, 1, 128); g.fillRect(0, k, 128, 1); }
}, [4, 4]);

class RoomBuilder {
  group = new THREE.Group();
  collision = new Collision();
  windows: THREE.MeshBasicMaterial[] = [];
  lights: THREE.Light[] = [];
  private mats = new Map<number, THREE.MeshStandardMaterial>();
  constructor(public H: number) {}
  mat(c: number) { let m = this.mats.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }); this.mats.set(c, m); } return m; }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number | THREE.Material, solid = true, ry = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'number' ? this.mat(color) : color);
    m.position.set(x, y + h / 2, z); m.rotation.y = ry;
    m.castShadow = false; m.receiveShadow = true;
    this.group.add(m);
    if (solid) {
      const c = Math.cos(ry), s = Math.sin(ry), hw = w / 2, hd = d / 2;
      const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.collision.addSegment(pts[i][0], pts[i][1], pts[j][0], pts[j][1]); }
    }
    return m;
  }
  /** Wand von (x1,z1) nach (x2,z2) mit Öffnungen [von,bis] in Metern entlang der Wand. */
  wall(x1: number, z1: number, x2: number, z2: number, color: number, gaps: [number, number][] = [], windows: [number, number][] = []) {
    const L = Math.hypot(x2 - x1, z2 - z1), dx = (x2 - x1) / L, dz = (z2 - z1) / L;
    const ry = Math.atan2(dz, dx) * -1;
    let t = 0;
    const cuts = [...gaps.map(g => ({ g, door: true })), ...windows.map(g => ({ g, door: false }))].sort((a, b) => a.g[0] - b.g[0]);
    const seg = (a: number, b: number, y0: number, y1: number, solid: boolean) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      const cx = x1 + dx * (a + b) / 2, cz = z1 + dz * (a + b) / 2;
      this.box(b - a, y1 - y0, 0.16, cx, y0, cz, color, solid, ry);
    };
    for (const { g, door } of cuts) {
      seg(t, g[0], 0, this.H, true);
      if (door) seg(g[0], g[1], 2.3, this.H, false);
      else {
        seg(g[0], g[1], 0, 0.9, true); seg(g[0], g[1], 2.6, this.H, false);
        const wm = new THREE.MeshBasicMaterial({ color: 0xbcd6ee });
        this.windows.push(wm);
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(g[1] - g[0], 1.7), wm);
        pane.position.set(x1 + dx * (g[0] + g[1]) / 2, 1.75, z1 + dz * (g[0] + g[1]) / 2); pane.rotation.y = ry;
        this.group.add(pane);
        const frame = this.mat(0xf2efe8);
        for (const yy of [0.9, 2.55]) { const f = new THREE.Mesh(new THREE.BoxGeometry(g[1] - g[0], 0.06, 0.2), frame); f.position.set(pane.position.x, yy + 0.03, pane.position.z); f.rotation.y = ry; this.group.add(f); }
        const mid = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.7, 0.2), frame); mid.position.copy(pane.position); mid.rotation.y = ry; this.group.add(mid);
      }
      t = g[1];
    }
    seg(t, L, 0, this.H, true);
  }
  floor(x0: number, z0: number, x1: number, z1: number, map: THREE.Texture, ceiling = 0xf4f1ea) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map, roughness: 0.7 }));
    f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); f.receiveShadow = true;
    this.group.add(f);
    const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), this.mat(ceiling));
    c.rotation.x = Math.PI / 2; c.position.set((x0 + x1) / 2, this.H, (z0 + z1) / 2);
    this.group.add(c);
  }
  lamp(x: number, z: number, intensity = 6, color = 0xffe2b8) {
    const l = new THREE.PointLight(color, intensity * 4, 14, 1.2);
    l.position.set(x, this.H - 0.5, z);
    this.group.add(l); this.lights.push(l);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }));
    bulb.position.set(x, this.H - 0.45, z); this.group.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.4), this.mat(0x222222));
    cord.position.set(x, this.H - 0.2, z); this.group.add(cord);
  }
}

export function buildApartment(): Interior {
  const r = new RoomBuilder(3.4);
  const wallC = 0xf1ece2;
  r.floor(-6, -8, 7, 0, parquet());
  // Außenwände
  r.wall(-6, -8, 7, -8, wallC, [], [[1.2, 2.6], [3.6, 5.0], [7.8, 9.2], [10.4, 11.8]]); // Straßenseite (Kantstraße)
  r.wall(-6, 0, 7, 0, wallC, [[5.4, 6.6]]); // Wohnungstür bei x=0
  r.wall(-6, -8, -6, 0, wallC, [], [[1.0, 2.2]]);
  r.wall(7, -8, 7, 0, wallC);
  // Innenwände
  r.wall(-1, -8, -1, 0, 0xe9e2d4, [[2.0, 3.0], [5.6, 6.6]]); // Flur links: Schlafzimmer / Küche
  r.wall(1, -8, 1, 0, 0xe9e2d4, [[2.6, 3.8], [6.6, 7.4]]); // Flur rechts: Wohnzimmer / Bad
  r.wall(-6, -3.5, -1, -3.5, 0xe9e2d4);
  r.wall(1, -2, 7, -2, 0xece6da);
  // Schlafzimmer
  r.box(1.6, 0.45, 2.1, -4.6, 0, -6.6, 0x6d5038); r.box(1.5, 0.2, 2.0, -4.6, 0.45, -6.6, 0xe8e4dc, false); r.box(1.5, 0.08, 1.2, -4.6, 0.65, -6.0, 0x5d7a9a, false);
  r.box(0.5, 0.12, 0.4, -4.6, 0.66, -7.4, 0xffffff, false);
  r.box(0.6, 2.2, 1.6, -5.65, 0, -4.4, 0x8a6a4a); // Kleiderschrank
  r.box(0.45, 0.5, 0.4, -3.4, 0, -7.6, 0x6d5038);
  // Wohnzimmer
  r.box(2.4, 0.42, 0.95, 4.0, 0, -7.3, 0x3f5a6b); r.box(2.4, 0.5, 0.25, 4.0, 0.42, -7.7, 0x3f5a6b, false); // Sofa
  r.box(1.1, 0.4, 0.6, 4.0, 0, -5.9, 0x7a5a3c);
  r.box(0.4, 2.3, 2.4, 6.75, 0, -5.0, 0x5c4532); // Bücherregal
  for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) r.box(0.25, 0.32, 0.12 + Math.random() * 0.1, 6.6, 0.15 + i * 0.55, -6 + k * 0.38, [0x8c2f39, 0x2b3a55, 0x3d5a40, 0xc9b28a, 0x6b4a2f][(i + k) % 5], false);
  r.box(1.4, 0.75, 0.8, 2.6, 0, -3.3, 0x6d5038); // Esstisch
  r.box(0.45, 0.9, 0.45, 2.0, 0, -2.6, 0x4a3828, false); r.box(0.45, 0.9, 0.45, 3.2, 0, -2.6, 0x4a3828, false);
  const plant = r.box(0.35, 0.4, 0.35, 1.5, 0, -7.6, 0xa0522d); void plant;
  const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), r.mat(0x3f7a35)); leaves.position.set(1.5, 0.85, -7.6); r.group.add(leaves);
  // Küche
  r.box(3.0, 0.9, 0.6, -3.6, 0, -0.35, 0xd9d4c8); r.box(3.0, 0.04, 0.62, -3.6, 0.9, -0.35, 0x3a3a3a, false);
  r.box(0.7, 1.85, 0.65, -5.6, 0, -1.0, 0xe8e8e8); // Kühlschrank
  r.box(0.8, 0.75, 0.8, -3.4, 0, -2.2, 0x8a6a4a);
  // Bad
  r.box(0.75, 0.55, 1.7, 6.5, 0, -1.0, 0xf4f4f4); r.box(0.5, 0.85, 0.4, 2.5, 0, -0.3, 0xf4f4f4);
  // Flur: Garderobe, Teppich
  r.box(0.3, 1.8, 0.9, -0.82, 0, -0.9, 0x6d5038);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 5), r.mat(0x7a2e2e)); rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.01, -4); r.group.add(rug);
  // Türblatt Wohnungstür (Innenseite)
  r.box(1.0, 2.3, 0.06, 0, 0, -0.06, 0x5a3e28, false);
  r.lamp(0, -4, 4); r.lamp(4, -5, 7); r.lamp(-3.5, -6, 5); r.lamp(-3.5, -1.8, 4); r.lamp(4, -1, 3);
  return {
    id: 'apartment', name: 'Deine Wohnung · Kantstraße 103, 3. OG', group: r.group, collision: r.collision, windows: r.windows, lights: r.lights,
    entry: { start: { x: -3.2, z: -5.5, heading: Math.PI / 2 }, stairwell: { x: 0, z: -1.0, heading: Math.PI } },
    spots: {},
    interact: [
      { id: 'apt_door', x: 0, z: -0.5, r: 1.1 },
      { id: 'apt_bed', x: -3.6, z: -6.6, r: 1.4 },
      { id: 'apt_wardrobe', x: -5.0, z: -4.4, r: 1.2 },
      { id: 'apt_fridge', x: -5.0, z: -1.2, r: 1.1 },
      { id: 'apt_window', x: 3.6, z: -7.4, r: 1.2 },
    ],
  };
}

export function buildStairwell(): Interior {
  const r = new RoomBuilder(4.2);
  r.floor(-2.2, -7, 2.2, 0, terrazzo(), 0xe7e1d4);
  const wc = 0xd9cfba;
  r.wall(-2.2, 0, 2.2, 0, wc, [[1.6, 2.8]]); // Haustür
  r.wall(-2.2, -7, 2.2, -7, wc, [[1.4, 3.0]]); // Hoftür (verschlossen, Glas)
  r.wall(-2.2, -7, -2.2, 0, wc);
  r.wall(2.2, -7, 2.2, 0, wc);
  // Wandpaneele (Altbau-Treppenhaus)
  r.box(0.04, 1.2, 6.8, -2.1, 0, -3.5, 0x7a5a3c, false); r.box(0.04, 1.2, 6.8, 2.1, 0, -3.5, 0x7a5a3c, false);
  // Briefkästen
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) r.box(0.12, 0.3, 0.38, 2.04, 1.2 + k * 0.34, -1.4 - i * 0.42, 0x8f9498, false);
  // Treppe nach oben
  for (let i = 0; i < 9; i++) r.box(1.6, 0.18 * (i + 1), 0.3, -1.2, 0, -3.6 - i * 0.3, 0x8a6a4a, i > 0);
  r.box(0.06, 1.0, 2.8, -0.38, 0.9, -4.8, 0x3a2a1e, false);
  // Glastür zum Hof
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.3), new THREE.MeshBasicMaterial({ color: 0x9ab0a0, transparent: true, opacity: 0.6 }));
  glass.position.set(0, 1.15, -7.0); r.group.add(glass);
  r.box(1.6, 2.3, 0.05, 0, 0, -7.02, new THREE.MeshBasicMaterial({ visible: false }), true);
  r.box(1.1, 2.3, 0.06, 0, 0, 0.05, 0x5a3e28, false); // Haustür innen
  r.lamp(0, -2, 5); r.lamp(0, -5.5, 4);
  return {
    id: 'stairwell', name: 'Treppenhaus · Kantstraße 103', group: r.group, collision: r.collision, windows: r.windows, lights: r.lights,
    entry: { outside: { x: 0, z: -0.8, heading: Math.PI }, apartment: { x: 0.6, z: -4.4, heading: 0 } },
    spots: { mailboxes: { x: 1.2, z: -2.2, heading: -Math.PI / 2 } },
    interact: [
      { id: 'sw_door', x: 0, z: -0.4, r: 1.0 },
      { id: 'sw_mail', x: 1.6, z: -1.9, r: 1.0 },
      { id: 'sw_stairs', x: -1.0, z: -3.6, r: 1.1 },
    ],
  };
}

export function buildKiosk(): Interior {
  const r = new RoomBuilder(3.2);
  r.floor(-3, -7, 3, 0, tiles(), 0xeceae4);
  const wc = 0xe6e2d8;
  r.wall(-3, 0, 3, 0, wc, [[2.4, 3.6]], [[0.4, 2.0], [4.0, 5.6]]);
  r.wall(-3, -7, 3, -7, wc);
  r.wall(-3, -7, -3, 0, wc);
  r.wall(3, -7, 3, 0, wc);
  // Regale mit Waren
  const prod = [0xd93030, 0x2a63b8, 0xf2c200, 0x2f9e44, 0xe67e22, 0x8e44ad, 0xffffff, 0x1a1a1a];
  for (const side of [-1, 1]) {
    r.box(0.5, 2.0, 4.2, side * 2.72, 0, -3.0, 0x9a9a96);
    for (let lvl = 0; lvl < 4; lvl++) for (let k = 0; k < 10; k++) r.box(0.3, 0.28, 0.3, side * 2.6, 0.2 + lvl * 0.48, -4.9 + k * 0.42, prod[(lvl * 3 + k + (side > 0 ? 2 : 0)) % prod.length], false);
  }
  // Getränkekühlschrank (leuchtet)
  const fridgeMat = new THREE.MeshStandardMaterial({ color: 0xdfefff, emissive: new THREE.Color(0x9fc8ff), emissiveIntensity: 0.7 });
  r.box(1.8, 2.1, 0.7, -1.4, 0, -6.6, fridgeMat);
  for (let lvl = 0; lvl < 4; lvl++) for (let k = 0; k < 7; k++) r.box(0.16, 0.3, 0.16, -2.1 + k * 0.23, 0.2 + lvl * 0.48, -6.2, prod[(lvl + k) % prod.length], false);
  // Theke, Kasse, Zeitungsständer
  r.box(3.2, 1.05, 0.75, 0.6, 0, -4.6, 0x7a5a3c); r.box(3.3, 0.05, 0.85, 0.6, 1.05, -4.6, 0x2b2b2b, false);
  r.box(0.4, 0.25, 0.35, 1.5, 1.1, -4.6, 0x333333, false);
  r.box(0.9, 1.1, 0.4, 2.2, 0, -0.9, 0x555555); for (let k = 0; k < 4; k++) r.box(0.8, 0.02, 0.32, 2.2, 0.4 + k * 0.2, -0.9, 0xf4f1ea, false);
  // Zigaretten/Süßes hinter der Theke
  r.box(2.6, 1.4, 0.3, 0.6, 1.2, -6.85, 0x444444, false);
  r.lamp(0, -2, 5, 0xf4f8ff); r.lamp(0, -5, 5, 0xf4f8ff);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshBasicMaterial({ map: label('KANTKIOSK', '#1f4d3f', '#f2e6c8') }));
  sign.position.set(0.6, 2.75, -6.95); r.group.add(sign);
  return {
    id: 'kiosk', name: 'Kantkiosk', group: r.group, collision: r.collision, windows: r.windows, lights: r.lights,
    entry: { outside: { x: 0, z: -0.9, heading: Math.PI } },
    spots: { counter: { x: 0.6, z: -5.6, heading: 0 } },
    interact: [{ id: 'kiosk_door', x: 0, z: -0.4, r: 1.0 }],
  };
}
