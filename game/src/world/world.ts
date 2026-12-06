// Baut die Spielwelt aus den Pipeline-Daten (game/public/world/*.json).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Collision } from './collision';
import * as T from './textures';
import { buildLandmarks, buildStationHall, buildKiosk, type HallInfo } from './landmarks';
import { buildStations, type StationMeta, type Platform } from './station';
import { buildLod2, buildRail, loadBin, orthoGround, type Lod2Meta, type RailMeta } from './lod2';

export interface WorldData {
  meta: { area: [number, number, number, number]; counts: Record<string, number>; sources: string[] };
  ground: Record<string, { r: number[][]; m?: number }[]>;
  buildings: { r: number[][]; f: number; s: string; a: string; fn: string }[];
  lines: { marks: number[][]; curbs: number[][]; benches: number[][] };
  points: Record<string, number[][]>;
  streets: { segments: Segment[]; nodes: Record<string, [number, number, number]>; peds: number[][] };
  lod2?: Lod2Meta; rail?: RailMeta; station?: StationMeta; lod2Bin?: ArrayBuffer; railBin?: ArrayBuffer;
}
export interface Segment { id: number; n: string; c: string; d: string; a: string; b: string; w: [number, number]; p: number[] }

export async function loadWorld(onProgress: (f: number, label: string) => void): Promise<WorldData> {
  const files = ['meta', 'ground', 'buildings', 'lines', 'points', 'streets', 'lod2', 'rail', 'station'] as const;
  const bins = [['lod2Bin', 'lod2.bin'], ['railBin', 'rail.bin']] as const;
  const out: any = {};
  let done = 0;
  const total = files.length + bins.length;
  await Promise.all([
    ...files.map(async f => {
      const r = await fetch(`world/${f}.json`);
      if (!r.ok) throw new Error(`world/${f}.json: ${r.status}`);
      out[f] = await r.json();
      done++;
      onProgress(done / total, f);
    }),
    ...bins.map(async ([k, f]) => { out[k] = await loadBin(`world/${f}`); done++; onProgress(done / total, f); }),
  ]);
  return out as WorldData;
}

const CHUNK = 400;
const S = 0.1; // Dezimeter → Meter

class ChunkedBuilder {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  add(x: number, z: number, g: THREE.BufferGeometry) {
    const k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let a = this.parts.get(k);
    if (!a) this.parts.set(k, (a = []));
    a.push(g);
  }
  build(material: THREE.Material, group: THREE.Group, opts: { cast?: boolean; receive?: boolean; order?: number } = {}) {
    for (const geos of this.parts.values()) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, material);
      m.castShadow = !!opts.cast;
      m.receiveShadow = opts.receive ?? true;
      m.matrixAutoUpdate = false;
      if (opts.order !== undefined) m.renderOrder = opts.order;
      group.add(m);
      for (const g of geos) g.dispose();
    }
    this.parts.clear();
  }
}

function ringToV2(flat: number[]) {
  const v: THREE.Vector2[] = [];
  for (let i = 0; i < flat.length; i += 2) v.push(new THREE.Vector2(flat[i] * S, flat[i + 1] * S));
  return v;
}

/** Flaches Polygon (mit Löchern) in Höhe y, Weltkoordinaten-UV mit Maßstab uvScale (m pro Wiederholung). */
function flatPolygon(rings: number[][], y: number, uvScale: number, color?: THREE.Color): THREE.BufferGeometry | null {
  const contour = ringToV2(rings[0]);
  const holes = rings.slice(1).map(ringToV2);
  if (contour.length < 3) return null;
  let tris: number[][];
  try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch { return null; }
  if (!tris.length) return null;
  const all = contour.concat(...holes);
  const pos = new Float32Array(all.length * 3), uv = new Float32Array(all.length * 2), nor = new Float32Array(all.length * 3);
  all.forEach((p, i) => { pos[i * 3] = p.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = p.y; uv[i * 2] = p.x / uvScale; uv[i * 2 + 1] = -p.y / uvScale; nor[i * 3 + 1] = 1; });
  const idx: number[] = [];
  for (const [a, b, c] of tris) {
    const ny = (all[b].y - all[a].y) * (all[c].x - all[a].x) - (all[b].x - all[a].x) * (all[c].y - all[a].y);
    if (ny >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (color) {
    const col = new Float32Array(all.length * 3);
    for (let i = 0; i < all.length; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  g.setIndex(idx);
  return g;
}

/** Senkrechte Wand entlang eines Rings mit Fassaden-UV. */
function wallRing(flat: number[], y0: number, y1: number, outer: boolean, bayLen: number, texH: number, vBase: number, uOff: number, color: THREE.Color): THREE.BufferGeometry {
  const n = flat.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += flat[i * 2] * flat[j * 2 + 1] - flat[j * 2] * flat[i * 2 + 1]; }
  const sign = (area > 0) === outer ? 1 : -1;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  let acc = uOff;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x1 = flat[i * 2] * S, z1 = flat[i * 2 + 1] * S, x2 = flat[j * 2] * S, z2 = flat[j * 2 + 1] * S;
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.05) continue;
    const nx = (sign * (z2 - z1)) / len, nz = (sign * -(x2 - x1)) / len;
    const b = pos.length / 3;
    const u1 = acc / bayLen, u2 = (acc + len) / bayLen;
    pos.push(x1, y0, z1, x2, y0, z2, x2, y1, z2, x1, y1, z1);
    for (let k = 0; k < 4; k++) { nor.push(nx, 0, nz); col.push(color.r, color.g, color.b); }
    const v0 = (y0 - vBase) / texH, v1 = (y1 - vBase) / texH;
    uv.push(u1, v0, u2, v0, u2, v1, u1, v1);
    // Wicklung passend zur Normalen
    const cx = -(z2 - z1), cz = x2 - x1; // Kreuzprodukt-Richtung für (b0,b1,t1)
    if (cx * nx + cz * nz > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    acc += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Schmales Band (Markierung) oder senkrechte Kante (Bordstein) entlang einer Linie. */
function strip(flat: number[], y: number, width: number, vertical = false, h = 0): THREE.BufferGeometry | null {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let i = 0; i + 3 < flat.length; i += 2) {
    const x1 = flat[i] * S, z1 = flat[i + 1] * S, x2 = flat[i + 2] * S, z2 = flat[i + 3] * S;
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.01) continue;
    const b = pos.length / 3;
    if (vertical) {
      pos.push(x1, 0, z1, x2, 0, z2, x2, h, z2, x1, h, z1);
      const nx = -(z2 - z1) / len, nz = (x2 - x1) / len;
      for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
    } else {
      const ox = (-(z2 - z1) / len) * width / 2, oz = ((x2 - x1) / len) * width / 2;
      pos.push(x1 - ox, y, z1 - oz, x2 - ox, y, z2 - oz, x2 + ox, y, z2 + oz, x1 + ox, y, z1 + oz);
      for (let k = 0; k < 4; k++) nor.push(0, 1, 0);
    }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

const FACADE_COLORS = ['#efe6d2', '#e8d9b5', '#dccbb0', '#d9c3a5', '#e6d8c8', '#cfd2c6', '#e3cfc0', '#d6c8b0', '#f2eee6', '#c9b9a6', '#d8c2a8', '#bfc6c0', '#e9d1b0', '#d3c0b4', '#c8cdd3'];
const MAIN_STREETS = ['Kantstraße', 'Kurfürstendamm', 'Wilmersdorfer', 'Tauentzien', 'Joachimsthaler', 'Uhlandstraße', 'Leibnizstraße', 'Kaiser-Friedrich', 'Stuttgarter Platz', 'Savignyplatz', 'Budapester', 'Hardenberg', 'Olivaer Platz', 'Adenauerplatz', 'Breitscheidplatz', 'Lietzenburger'];

export interface Built {
  group: THREE.Group;
  collision: Collision;
  heightAt: (x: number, z: number) => number;
  mapCanvas: HTMLCanvasElement;
  nightMaterials: { m: THREE.MeshStandardMaterial; max: number }[];
  glowMaterial: THREE.MeshBasicMaterial;
  lampHeadMaterial: THREE.MeshStandardMaterial;
  signals: SignalHead[];
  buildings: WorldData['buildings'];
  streetNameAt: (x: number, z: number) => string;
  area: [number, number, number, number];
  platforms: Platform[];
  stationStairs: { x: number; z: number } | null;
  railY: (x: number, z: number) => number | null;
}
export interface SignalHead { node: string; axis: number; mesh: THREE.InstancedMesh; index: number }

export function buildWorld(data: WorldData, quality: 'low' | 'high'): Built {
  const group = new THREE.Group();
  group.name = 'world';
  const collision = new Collision();
  const area = data.meta.area;
  const nightMaterials: Built['nightMaterials'] = [];

  // ------------------------------------------------------------ Grundfläche (Hinterhöfe, Lücken)
  const aniso = quality === 'high' ? 8 : 4;
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(area[2] - area[0] + 1200, area[3] - area[1] + 1200), new THREE.MeshStandardMaterial({ color: 0x55524c, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.set((area[0] + area[2]) / 2, -0.05, (area[1] + area[3]) / 2);
  group.add(outer);
  // Höfe, Freiflächen, Gleisvorfeld: echtes Luftbild (TrueDOP 2024) unter den Straßenebenen
  const base = new THREE.Mesh(new THREE.PlaneGeometry(area[2] - area[0], area[3] - area[1]), new THREE.MeshStandardMaterial({ map: orthoGround(aniso), roughness: 1 }));
  base.rotation.x = -Math.PI / 2;
  base.position.set((area[0] + area[2]) / 2, -0.02, (area[1] + area[3]) / 2);
  base.receiveShadow = true;
  // Detail: Gehwegplatten/Granit auf Freiflächen, Luftbild nur noch als Farbe (sonst unscharf und zu hell)
  (base.material as THREE.MeshStandardMaterial).onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGP = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vGP;
float gh(vec2 p){ p = mod(p, 251.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 o = diffuseColor.rgb;
  float lum = dot(o, vec3(0.3, 0.55, 0.15));
  vec3 base = mix(vec3(0.34, 0.335, 0.32), vec3(0.5, 0.49, 0.46), smoothstep(0.25, 0.85, lum));
  bool green = o.g > o.r * 1.08 && o.g > o.b * 1.05;
  vec2 q = mod(vGP, 2048.0);
  float row = floor(q.y / 0.6);
  vec2 sl = vec2(q.x / 0.9 + mod(row, 2.0) * 0.5, q.y / 0.6);
  vec2 f = fract(sl); vec2 w = fwidth(sl) * 1.2;
  float joint = max(1.0 - smoothstep(0.0, 0.04 + w.x, min(f.x, 1.0 - f.x)), 1.0 - smoothstep(0.0, 0.05 + w.y, min(f.y, 1.0 - f.y)));
  float fade = 1.0 - smoothstep(0.05, 0.4, max(w.x, w.y));
  float slab = 0.92 + gh(floor(sl)) * 0.14;
  vec3 pav = base * mix(1.0, slab, fade) * (1.0 - joint * 0.35 * fade);
  diffuseColor.rgb = green ? o * 0.9 : mix(o, pav, 0.75);
}`);
  };
  group.add(base);

  // ------------------------------------------------------------ Bodenflächen
  const layers: { key: string; y: number; uv: number; mat: THREE.Material; colorBy?: (m: number) => THREE.Color }[] = [
    { key: 'road', y: 0, uv: 8, mat: new THREE.MeshStandardMaterial({ map: T.asphalt(), roughness: 0.92 }) },
    { key: 'parking', y: 0.015, uv: 3, mat: new THREE.MeshStandardMaterial({ map: T.cobbles('#5b5955'), roughness: 0.95 }) },
    { key: 'markarea', y: 0.025, uv: 4, mat: new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.7 }) },
    { key: 'sidewalk', y: 0.13, uv: 4, mat: new THREE.MeshStandardMaterial({ map: T.sidewalk(), roughness: 0.9, vertexColors: true }), colorBy: m => new THREE.Color(m === 7 ? 0xcfcac0 : m === 6 ? 0xb8b6b0 : m === 10 ? 0xc9b9a3 : 0xffffff) },
    { key: 'bike', y: 0.135, uv: 3, mat: new THREE.MeshStandardMaterial({ map: T.bikeLane(), roughness: 0.9 }) },
    { key: 'green', y: 0.14, uv: 3, mat: new THREE.MeshStandardMaterial({ map: T.grass(), roughness: 1 }) },
    { key: 'treepit', y: 0.145, uv: 2, mat: new THREE.MeshStandardMaterial({ map: T.dirt(), roughness: 1 }) },
    { key: 'subway', y: 0.15, uv: 0.6, mat: new THREE.MeshStandardMaterial({ map: T.stairs(), roughness: 0.9 }) },
    { key: 'fountain', y: 0.5, uv: 2, mat: new THREE.MeshStandardMaterial({ color: 0x3e6f86, roughness: 0.15, metalness: 0.2 }) },
  ];
  for (const L of layers) {
    const cb = new ChunkedBuilder();
    for (const it of data.ground[L.key] ?? []) {
      const g = flatPolygon(it.r, L.y, L.uv, L.colorBy ? L.colorBy(it.m ?? 0) : undefined);
      if (g) cb.add(it.r[0][0] * S, it.r[0][1] * S, g);
    }
    cb.build(L.mat, group, { receive: true });
  }

  // Bordsteine und Markierungen
  {
    const cb = new ChunkedBuilder();
    for (const l of data.lines.curbs) { const g = strip(l, 0, 0, true, 0.14); if (g) cb.add(l[0] * S, l[1] * S, g); }
    cb.build(new THREE.MeshStandardMaterial({ color: 0x9c9a95, roughness: 0.8, side: THREE.DoubleSide }), group);
    const mb = new ChunkedBuilder();
    for (const l of data.lines.marks) { const g = strip(l, 0.03, 0.14); if (g) mb.add(l[0] * S, l[1] * S, g); }
    mb.build(new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }), group);
  }

  // ------------------------------------------------------------ Gebäude
  const sets = {
    altbauA: T.facade('altbau', 11), altbauB: T.facade('altbau', 23), nachkrieg: T.facade('nachkrieg', 31),
    office: T.facade('office', 41), plain: T.facade('plain', 51),
  };
  const grounds = { shop: T.groundFloor('shop', 61), res: T.groundFloor('res', 71) };
  const mkMat = (f: T.FacadeSet, max: number) => {
    const m = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, vertexColors: true, roughness: 0.85 });
    nightMaterials.push({ m, max });
    return m;
  };
  const upperB: Record<string, ChunkedBuilder> = {}, groundB: Record<string, ChunkedBuilder> = {};
  for (const k of Object.keys(sets)) upperB[k] = new ChunkedBuilder();
  for (const k of Object.keys(grounds)) groundB[k] = new ChunkedBuilder();
  const roofB = new ChunkedBuilder();
  const GF = 4.2;
  const platforms: Platform[] = [];
  let stationStairs: HallInfo | null = null;
  let railYFn: (x: number, z: number) => number | null = () => null;
  if (data.lod2 && data.lod2Bin) {
    for (const b of data.buildings) b.r.forEach(ring => collision.addRing(ring));
    buildLod2(group, data.lod2, data.lod2Bin, data.buildings, quality, aniso, new Set([data.buildings.findIndex(b => b.a === 'Stuttgarter Platz 36')]));
    buildLandmarks(group, data.buildings, new Map(data.lod2.b.map(b => [b[0], b[1] / 10])), aniso);
    stationStairs = buildStationHall(group, data.buildings, aniso);
    const railMeshes = data.rail && data.railBin ? buildRail(group, data.rail, data.railBin, collision, aniso, data.station) : [];
    // Gleisoberkante unter einem Punkt (Strahl von oben auf das Viadukt)
    const rc = new THREE.Raycaster(); const down = new THREE.Vector3(0, -1, 0);
    group.updateMatrixWorld(true);
    const railY = (x: number, z: number) => { rc.set(new THREE.Vector3(x, 40, z), down); const h = rc.intersectObjects(railMeshes, false)[0]; return h ? h.point.y : null; };
    railYFn = railY;
    if (data.station) platforms.push(...buildStations(group, data.station, aniso, railY));
  } else for (const b of data.buildings) {
    const h0 = hash(b.a + b.r[0][0] + ',' + b.r[0][1]);
    const color = new THREE.Color(FACADE_COLORS[h0 % FACADE_COLORS.length]);
    let up: keyof typeof sets;
    if (b.s === 'office' || b.s === 'store') { up = 'office'; color.set(['#d8dade', '#c9ccd1', '#e2e0da', '#bfc3c8'][h0 % 4]); }
    else if (b.s === 'garage' || b.s === 'parking' || b.s === 'low') up = 'plain';
    else up = h0 % 4 === 0 ? 'nachkrieg' : h0 % 2 ? 'altbauA' : 'altbauB';
    const onMain = MAIN_STREETS.some(s => b.a.includes(s));
    const gk: keyof typeof grounds = (b.s === 'mixed' || b.s === 'office' || b.s === 'hotel' || b.s === 'store' || (onMain && b.s === 'res')) ? 'shop' : 'res';
    const floors = Math.max(1, b.f);
    const set = sets[up];
    const top = floors === 1 ? (b.s === 'garage' ? 3 : 4.2) : GF + (floors - 1) * set.floorH;
    const uOff = (h0 % 7) * 3.7;
    const x0 = b.r[0][0] * S, z0 = b.r[0][1] * S;
    b.r.forEach((ring, ri) => {
      const outer = ri === 0;
      if (floors === 1 && (b.s === 'garage' || b.s === 'parking' || b.s === 'low')) {
        upperB.plain.add(x0, z0, wallRing(ring, 0, top, outer, set.bayW * set.bays, set.floorH * set.floors, 0, uOff, color));
      } else {
        const g = grounds[gk];
        groundB[gk].add(x0, z0, wallRing(ring, 0, Math.min(GF, top), outer, g.bayW * g.bays, GF, 0, uOff, color));
        if (top > GF) upperB[up].add(x0, z0, wallRing(ring, GF, top, outer, set.bayW * set.bays, set.floorH * set.floors, GF, uOff, color));
      }
      collision.addRing(ring);
    });
    const roofC = new THREE.Color(up === 'office' ? 0x56585c : 0x7a6a60);
    const rg = flatPolygon(b.r, top, 6, roofC);
    if (rg) roofB.add(x0, z0, rg);
  }
  for (const k of Object.keys(sets) as (keyof typeof sets)[]) upperB[k].build(mkMat(sets[k], k === 'office' ? 0.75 : 0.65), group, { cast: true, receive: true });
  for (const k of Object.keys(grounds) as (keyof typeof grounds)[]) groundB[k].build(mkMat(grounds[k], k === 'shop' ? 0.55 : 0.5), group, { cast: true, receive: true });
  roofB.build(new THREE.MeshStandardMaterial({ map: T.roof(), vertexColors: true, roughness: 0.95 }), group, { cast: true });

  // ------------------------------------------------------------ Instanzen-Helfer
  const dummy = new THREE.Object3D();
  type Inst = { x: number; y: number; z: number; ry?: number; sx?: number; sy?: number; sz?: number; color?: THREE.Color };
  /** Große Instanzmengen nach Kacheln aufteilen, damit Sichtkegel- und Schatten-Culling greifen. */
  const instChunked = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Inst[], cast = false) => {
    const by = new Map<string, Inst[]>();
    for (const it of list) { const k = `${Math.floor(it.x / 400)},${Math.floor(it.z / 400)}`; let a = by.get(k); if (!a) by.set(k, (a = [])); a.push(it); }
    for (const part of by.values()) inst(geo, mat, part, cast);
  };
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Inst[], cast = false) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.ry ?? 0, 0);
      dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (it.color) m.setColorAt(i, it.color);
    });
    m.castShadow = cast;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    group.add(m);
    return m;
  };
  const P = data.points;

  // Bäume
  const GENUS_COL = [0x5d8a3a, 0x557f36, 0x6c9645, 0x4f7a33, 0x5f8239, 0x789a4b, 0x7f9f55, 0x60873e, 0x6d8c42, 0x628a40];
  const trunks: any[] = [], crowns: any[] = [];
  for (const t of P.trees) {
    const x = t[0] * S, z = t[1] * S, h = t[2] * S, c = t[3] * S;
    const r = (hash(`${t[0]},${t[1]}`) % 100) / 100;
    trunks.push({ x, y: 0, z, sx: 0.6 + c * 0.04, sy: h * 0.45, sz: 0.6 + c * 0.04 });
    const col = new THREE.Color(GENUS_COL[t[4]] ?? 0x5a7d3c).offsetHSL(0, 0, (r - 0.5) * 0.08);
    crowns.push({ x, y: h * 0.66, z, ry: r * 6, sx: c * 0.52, sy: Math.min(h * 0.36, c * 0.55), sz: c * 0.52, color: col });
    collision.addCircle(x, z, 0.28);
  }
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1, 6); trunkGeo.translate(0, 0.5, 0);
  instChunked(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a3c30, roughness: 1 }), trunks, quality === 'high');
  // Krone: dunkler Kern (Volumen) und gekreuzte Blattbüschel mit Alphatest; Normalen kugelförmig für weiches Licht
  const crownGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const rr = (i: number) => ((Math.sin(i * 91.7) * 43758.5453) % 1 + 1) % 1;
    for (let i = 0; i < 20; i++) {
      const q = new THREE.PlaneGeometry(1.2, 1.2);
      const th = rr(i) * Math.PI * 2, ph = Math.acos(2 * rr(i + 30) - 1);
      const cx = Math.sin(ph) * Math.cos(th) * 0.55, cy = Math.cos(ph) * 0.42, cz = Math.sin(ph) * Math.sin(th) * 0.55;
      q.rotateX(rr(i + 7) * Math.PI); q.rotateY(rr(i + 13) * Math.PI); q.rotateZ(rr(i + 19) * Math.PI);
      q.translate(cx, cy, cz);
      parts.push(q);
    }
    const g = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p))!;
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i) + 0.15, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    return g;
  })();
  const leafTex = T.leaves();
  instChunked(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }), crowns, quality === 'high');

  // Laternen (regelbasiert erzeugt, siehe Pipeline)
  const lampPoles: any[] = [], lampHeads: any[] = [], glows: any[] = [];
  for (const l of P.lamps) {
    const x = l[0] * S, z = l[1] * S, dx = l[2] * S, dz = l[3] * S;
    const ry = Math.atan2(dx, dz);
    lampPoles.push({ x, y: 0, z, ry });
    lampHeads.push({ x: x + dx * 1.2, y: 7.0, z: z + dz * 1.2, ry });
    glows.push({ x: x + dx * 1.2, y: 0.16, z: z + dz * 1.2 });
    collision.addCircle(x, z, 0.15);
  }
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.1, 7.2, 6).translate(0, 3.6, 0),
    new THREE.BoxGeometry(0.06, 0.06, 1.3).translate(0, 7.15, 0.6),
  ])!;
  instChunked(poleGeo, new THREE.MeshStandardMaterial({ color: 0x3a4440, roughness: 0.6, metalness: 0.4 }), lampPoles, quality === 'high');
  const lampHeadMaterial = new THREE.MeshStandardMaterial({ color: 0x777777, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0 });
  instChunked(new THREE.BoxGeometry(0.5, 0.14, 0.8), lampHeadMaterial, lampHeads);
  const glowMaterial = new THREE.MeshBasicMaterial({ map: T.glow(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowGeo = new THREE.PlaneGeometry(13, 13); glowGeo.rotateX(-Math.PI / 2);
  instChunked(glowGeo, glowMaterial, glows);
  group.children.forEach(c => { if ((c as THREE.Mesh).material === glowMaterial) { c.receiveShadow = false; c.renderOrder = 2; } });

  // Ampeln: Mast + Signalgeber, Farbe pro Frame aus der Ampelsteuerung
  const signals: SignalHead[] = [];
  {
    const nodes = Object.entries(data.streets.nodes).filter(([, n]) => n[2] === 1);
    const poles: any[] = [], heads: any[] = [];
    const headRefs: { node: string; axis: number }[] = [];
    for (const m of P.lsa) {
      const x = m[0] * S, z = m[1] * S;
      let best: [string, number, number, number] | null = null;
      for (const [id, n] of nodes) {
        const d = Math.hypot(n[0] * S - x, n[1] * S - z);
        if (d < 30 && (!best || d < best[1])) best = [id, d, n[0] * S, n[1] * S];
      }
      poles.push({ x, y: 0, z });
      collision.addCircle(x, z, 0.12);
      if (!best) continue;
      // Signalgeber zeigt auf die Kreuzung; Achse = Richtung der Annäherung
      const ang = Math.atan2(best[2] - x, best[3] - z);
      const axis = Math.abs(Math.cos(ang)) > Math.abs(Math.sin(ang)) ? 0 : 1;
      heads.push({ x, y: 2.7, z, ry: ang + Math.PI });
      headRefs.push({ node: best[0], axis });
    }
    inst(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6).translate(0, 1.7, 0), new THREE.MeshStandardMaterial({ color: 0x4a4d50, metalness: 0.5, roughness: 0.5 }), poles);
    inst(new THREE.BoxGeometry(0.3, 0.9, 0.22), new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.6 }), heads);
    const lightGeo = new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0, 0.13);
    const lights = inst(lightGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), heads.map(h => ({ ...h, color: new THREE.Color(0xff2a1a) })));
    if (lights) headRefs.forEach((r, i) => signals.push({ node: r.node, axis: r.axis, mesh: lights, index: i }));
  }

  // Litfaßsäulen
  const colList = P.columns.map(c => ({ x: c[0] * S, y: 0, z: c[1] * S }));
  colList.forEach(c => collision.addCircle(c.x, c.z, 0.65));
  const posterMat = new THREE.MeshStandardMaterial({ map: T.posters(), roughness: 0.8 });
  inst(new THREE.CylinderGeometry(0.6, 0.6, 2.6, 16, 1, true).translate(0, 1.6, 0), posterMat, colList, true);
  inst(mergeGeometries([new THREE.CylinderGeometry(0.66, 0.66, 0.3, 16).translate(0, 0.15, 0), new THREE.CylinderGeometry(0.7, 0.62, 0.35, 16).translate(0, 3.05, 0), new THREE.SphereGeometry(0.25, 8, 6).translate(0, 3.3, 0)])!, new THREE.MeshStandardMaterial({ color: 0x24453a, roughness: 0.6 }), colList, true);

  // Mülleimer (BSR-orange), Poller, Fahrradständer, Briefkästen, Telefonstelen, Uhren
  inst(new THREE.CylinderGeometry(0.22, 0.2, 0.55, 10).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ color: 0xee7f1a, roughness: 0.5 }), P.bins.map(b => ({ x: b[0] * S, y: 0, z: b[1] * S })));
  const bol = P.bollards.map(b => ({ x: b[0] * S, y: 0.13, z: b[1] * S }));
  bol.forEach(b => collision.addCircle(b.x, b.z, 0.09));
  instChunked(new THREE.CylinderGeometry(0.07, 0.08, 0.85, 6).translate(0, 0.42, 0), new THREE.MeshStandardMaterial({ color: 0x3b3d3f, roughness: 0.5, metalness: 0.4 }), bol);
  inst(new THREE.TorusGeometry(0.4, 0.03, 4, 10, Math.PI).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.7, roughness: 0.3 }), P.racks.map(b => ({ x: b[0] * S, y: 0.13, z: b[1] * S, ry: (hash(String(b[0])) % 4) * Math.PI / 4 })));
  inst(new THREE.BoxGeometry(0.45, 0.7, 0.35).translate(0, 0.85, 0), new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.5 }), P.mailboxes.map(b => ({ x: b[0] * S, y: 0.13, z: b[1] * S })));
  inst(new THREE.BoxGeometry(0.35, 2.1, 0.25).translate(0, 1.05, 0), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.3 }), P.phones.map(b => ({ x: b[0] * S, y: 0.13, z: b[1] * S })));
  const clocks = P.clocks.map(b => ({ x: b[0] * S, y: 0.13, z: b[1] * S }));
  clocks.forEach(c => collision.addCircle(c.x, c.z, 0.12));
  inst(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 8).translate(0, 1.7, 0), new THREE.MeshStandardMaterial({ color: 0x2f3a35, metalness: 0.5, roughness: 0.4 }), clocks);
  inst(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 20).rotateX(Math.PI / 2).translate(0, 3.6, 0), new THREE.MeshStandardMaterial({ color: 0xf4f4ee, emissive: new THREE.Color(0x222222) }), clocks);

  // Bänke (aus Linien)
  const benches: any[] = [];
  for (const l of data.lines.benches) {
    const x1 = l[0] * S, z1 = l[1] * S, x2 = l[l.length - 2] * S, z2 = l[l.length - 1] * S;
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.5) continue;
    benches.push({ x: (x1 + x2) / 2, y: 0.13, z: (z1 + z2) / 2, ry: Math.atan2(x2 - x1, z2 - z1), sz: len });
  }
  inst(mergeGeometries([new THREE.BoxGeometry(0.45, 0.06, 1).translate(0, 0.45, 0), new THREE.BoxGeometry(0.06, 0.4, 1).translate(-0.2, 0.7, 0), new THREE.BoxGeometry(0.4, 0.45, 0.06).translate(0, 0.22, 0.45), new THREE.BoxGeometry(0.4, 0.45, 0.06).translate(0, 0.22, -0.45)])!, new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.8 }), benches, true);

  // ------------------------------------------------------------ Straßennetz-Index (für Straßennamen und Schilder)
  const segIndex = new Map<number, number[]>();
  const SC = 30;
  data.streets.segments.forEach((s, i) => {
    for (let k = 0; k < s.p.length; k += 2) {
      const key = Math.floor(s.p[k] * S / SC) * 10000 + Math.floor(s.p[k + 1] * S / SC);
      let a = segIndex.get(key); if (!a) segIndex.set(key, (a = [])); if (!a.includes(i)) a.push(i);
    }
  });
  const nearestSeg = (x: number, z: number): { seg: Segment; d: number; dirx: number; dirz: number } | null => {
    let best: { seg: Segment; d: number; dirx: number; dirz: number } | null = null;
    const cx = Math.floor(x / SC), cz = Math.floor(z / SC);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      for (const i of segIndex.get((cx + dx) * 10000 + (cz + dz)) ?? []) {
        const s = data.streets.segments[i];
        for (let k = 0; k + 3 < s.p.length; k += 2) {
          const x1 = s.p[k] * S, z1 = s.p[k + 1] * S, x2 = s.p[k + 2] * S, z2 = s.p[k + 3] * S;
          const vx = x2 - x1, vz = z2 - z1, L2 = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((x - x1) * vx + (z - z1) * vz) / L2));
          const d = Math.hypot(x - (x1 + vx * t), z - (z1 + vz * t));
          if (!best || d < best.d) { const L = Math.sqrt(L2); best = { seg: s, d, dirx: vx / L, dirz: vz / L }; }
        }
      }
    }
    return best;
  };
  const streetNameAt = (x: number, z: number) => { const n = nearestSeg(x, z); return n && n.d < 45 ? n.seg.n : ''; };

  // ------------------------------------------------------------ Verkehrszeichen (Atlas, eine Geometrie)
  {
    const names = new Map<string, number>();
    const signList: { x: number; z: number; code: number; name?: string; dirx: number; dirz: number }[] = [];
    for (const s of P.signs) {
      const x = s[0] * S, z = s[1] * S;
      const n = nearestSeg(x, z);
      if (!n) continue;
      const item = { x, z, code: s[2], dirx: n.dirx, dirz: n.dirz, name: s[2] === 437 ? n.seg.n : undefined };
      if (item.name && !names.has(item.name)) names.set(item.name, names.size);
      signList.push(item);
      collision.addCircle(x, z, 0.07);
    }
    const SIGN_CELLS = [283, 286, 314, 315, 205, 306, 274, 222, 220, 245, 1000, 237, 240, 241, 350, 0];
    const atlas = document.createElement('canvas'); atlas.width = 1024; atlas.height = 1024;
    const g = atlas.getContext('2d')!;
    g.fillStyle = '#888'; g.fillRect(0, 0, 1024, 1024);
    const cell = (i: number) => [(i % 8) * 128, Math.floor(i / 8) * 128] as const;
    SIGN_CELLS.forEach((code, i) => {
      const [x, y] = cell(i);
      const cx = x + 64, cy = y + 64;
      const disc = (fill: string, ring?: string) => { g.fillStyle = ring ?? fill; g.beginPath(); g.arc(cx, cy, 60, 0, 7); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, ring ? 48 : 60, 0, 7); g.fill(); };
      g.lineWidth = 12;
      switch (code) {
        case 283: case 286: disc('#1a4d9a', '#d21f1f'); g.strokeStyle = '#d21f1f'; g.beginPath(); g.moveTo(cx - 34, cy - 34); g.lineTo(cx + 34, cy + 34); if (code === 283) { g.moveTo(cx + 34, cy - 34); g.lineTo(cx - 34, cy + 34); } g.stroke(); break;
        case 314: case 315: g.fillStyle = '#1a4d9a'; g.fillRect(x + 6, y + 6, 116, 116); g.fillStyle = '#fff'; g.font = 'bold 90px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', cx, cy + 4); break;
        case 205: g.fillStyle = '#d21f1f'; g.beginPath(); g.moveTo(x + 4, y + 10); g.lineTo(x + 124, y + 10); g.lineTo(cx, y + 120); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + 26, y + 22); g.lineTo(x + 102, y + 22); g.lineTo(cx, y + 92); g.fill(); break;
        case 306: g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4); g.fillStyle = '#fff'; g.fillRect(-44, -44, 88, 88); g.fillStyle = '#f2c200'; g.fillRect(-30, -30, 60, 60); g.restore(); break;
        case 274: disc('#fff', '#d21f1f'); g.fillStyle = '#111'; g.font = 'bold 56px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('30', cx, cy + 3); break;
        case 1000: g.fillStyle = '#fff'; g.fillRect(x + 4, y + 34, 120, 60); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(x + 8, y + 38, 112, 52); break;
        case 350: g.fillStyle = '#1a4d9a'; g.fillRect(x + 6, y + 6, 116, 116); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, y + 18); g.lineTo(x + 112, y + 110); g.lineTo(x + 16, y + 110); g.fill(); break;
        case 0: g.fillStyle = '#e8e8e8'; g.fillRect(x + 10, y + 10, 108, 108); break;
        default: disc('#1a4d9a'); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 18, 0, 7); g.fill();
      }
    });
    // Straßennamensschilder: weiß, schwarze Schrift (Berliner Stil), Zeilen ab y=256
    const nameRows = [...names.keys()];
    nameRows.forEach((n, i) => {
      const y = 256 + i * 24;
      if (y + 24 > 1024) return;
      g.fillStyle = '#f7f7f2'; g.fillRect(0, y + 1, 1024, 22);
      g.strokeStyle = '#111'; g.lineWidth = 2; g.strokeRect(3, y + 3, 1018, 18);
      g.fillStyle = '#111'; g.font = 'bold 17px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n, 512, y + 13);
    });
    const atlasTex = new THREE.CanvasTexture(atlas); atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.anisotropy = 4;
    const plates: THREE.BufferGeometry[] = [];
    const poleList: any[] = [];
    for (const s of signList) {
      let u0: number, v0: number, u1: number, v1: number, w: number, h: number, y: number;
      let fx: number, fz: number; // Normale der Tafel
      if (s.name !== undefined) {
        const row = names.get(s.name)!;
        const py = 256 + row * 24;
        if (py + 24 > 1024) continue;
        u0 = 0; u1 = 1; v1 = 1 - py / 1024; v0 = 1 - (py + 24) / 1024; w = 1.9; h = 0.32; y = 2.6;
        fx = -s.dirz; fz = s.dirx; // parallel zur Straße
      } else {
        let i = SIGN_CELLS.indexOf(s.code); if (i < 0) i = SIGN_CELLS.indexOf(0);
        const [cx, cy] = cell(i);
        u0 = cx / 1024; u1 = (cx + 128) / 1024; v1 = 1 - cy / 1024; v0 = 1 - (cy + 128) / 1024; w = 0.62; h = 0.62; y = 2.2;
        fx = s.dirx; fz = s.dirz; // quer zur Fahrtrichtung
      }
      const pg = new THREE.PlaneGeometry(w, h);
      const uv = pg.attributes.uv as THREE.BufferAttribute;
      uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
      pg.rotateY(Math.atan2(fx, fz));
      pg.translate(s.x, y, s.z);
      plates.push(pg);
      poleList.push({ x: s.x, y: 0.13, z: s.z });
    }
    if (plates.length) {
      const m = new THREE.Mesh(mergeGeometries(plates)!, new THREE.MeshStandardMaterial({ map: atlasTex, side: THREE.DoubleSide, roughness: 0.5 }));
      group.add(m);
    }
    inst(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 5).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: 0x8b8f93, metalness: 0.6, roughness: 0.4 }), poleList);
  }

  // ------------------------------------------------------------ U-Bahn-Zugänge und Wartehallen
  {
    const rail: THREE.BufferGeometry[] = [], uSigns: any[] = [];
    for (const it of data.ground.subway ?? []) {
      const r = it.r[0];
      const g = strip([...r, r[0], r[1]], 0, 0, true, 1.1);
      if (g) { g.translate(0, 0.13, 0); rail.push(g); }
      collision.addRing(r);
      uSigns.push({ x: r[0] * S, y: 0.13, z: r[1] * S });
    }
    if (rail.length) group.add(new THREE.Mesh(mergeGeometries(rail)!, new THREE.MeshStandardMaterial({ color: 0x55606a, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide })));
    const uTex = T.label('U', '#1450a0', '#ffffff', 128, 128, 'bold 104px Helvetica, Arial, sans-serif');
    inst(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ color: 0x777777 }), uSigns);
    inst(new THREE.BoxGeometry(0.55, 0.55, 0.55).translate(0, 2.6, 0), new THREE.MeshStandardMaterial({ map: uTex, emissiveMap: uTex, emissive: new THREE.Color(0x666666) }), uSigns);
    const shel: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
    for (const it of data.ground.shelter ?? []) {
      const r = it.r[0];
      const g = strip([...r, r[0], r[1]], 0, 0, true, 2.4); if (g) { g.translate(0, 0.13, 0); shel.push(g); }
      const rg = flatPolygon(it.r, 2.55, 2); if (rg) roofs.push(rg);
    }
    if (shel.length) group.add(new THREE.Mesh(mergeGeometries(shel)!, new THREE.MeshStandardMaterial({ color: 0xbfd6e0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })));
    if (roofs.length) group.add(new THREE.Mesh(mergeGeometries(roofs)!, new THREE.MeshStandardMaterial({ color: 0x3a3f44, side: THREE.DoubleSide })));
  }

  // ------------------------------------------------------------ Höhenkarte (Gehwegniveau) und Kartenbild
  const W = Math.ceil(area[2] - area[0]), H = Math.ceil(area[3] - area[1]);
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H;
  const hg = hc.getContext('2d')!;
  hg.fillStyle = '#000'; hg.fillRect(0, 0, W, H);
  const pathOf = (g: CanvasRenderingContext2D, rings: number[][]) => {
    g.beginPath();
    for (const r of rings) { for (let i = 0; i < r.length; i += 2) { const px = r[i] * S - area[0], pz = r[i + 1] * S - area[1]; if (i === 0) g.moveTo(px, pz); else g.lineTo(px, pz); } g.closePath(); }
  };
  hg.fillStyle = '#fff';
  for (const k of ['sidewalk', 'bike', 'green', 'treepit']) for (const it of data.ground[k] ?? []) { pathOf(hg, it.r); hg.fill('evenodd'); }
  const hdata = hg.getImageData(0, 0, W, H).data;
  const heightAt = (x: number, z: number) => {
    const px = Math.floor(x - area[0]), pz = Math.floor(z - area[1]);
    if (px < 0 || pz < 0 || px >= W || pz >= H) return 0;
    return hdata[(pz * W + px) * 4] > 127 ? 0.13 : 0;
  };

  // Gelber Kiosk: auf dem Gehweg vor dem Empfangsgebäude (erste freie Gehwegstelle entlang der Frontnormale)
  if (stationStairs) {
    const f = stationStairs.front;
    // Vorplatz (kein eigener Gehweg-Layer): fester Platz vor dem Ostteil der Front
    const t = 0.62, d = 10;
    const x = f.a[0] + (f.b[0] - f.a[0]) * t + f.nx * d, z = f.a[1] + (f.b[1] - f.a[1]) * t + f.nz * d;
    buildKiosk(group, collision, x, z, Math.atan2(f.nx, f.nz), heightAt(x, z), aniso);
  }

  const mapCanvas = document.createElement('canvas'); mapCanvas.width = W; mapCanvas.height = H;
  const mg = mapCanvas.getContext('2d')!;
  mg.fillStyle = '#ded9cf'; mg.fillRect(0, 0, W, H);
  const fillLayer = (k: string, col: string) => { mg.fillStyle = col; for (const it of data.ground[k] ?? []) { pathOf(mg, it.r); mg.fill('evenodd'); } };
  fillLayer('sidewalk', '#f2efe8'); fillLayer('green', '#b9d39a'); fillLayer('road', '#ffffff'); fillLayer('parking', '#f4f1ea'); fillLayer('bike', '#efc6bb');
  mg.fillStyle = '#c9b9a6'; mg.strokeStyle = '#ad9c88'; mg.lineWidth = 0.6;
  for (const b of data.buildings) { pathOf(mg, b.r); mg.fill('evenodd'); mg.stroke(); }
  // Straßennamen
  mg.fillStyle = '#3c3a36'; mg.font = 'bold 11px Arial, Helvetica, sans-serif'; mg.textAlign = 'center'; mg.textBaseline = 'middle';
  const labeled = new Map<string, number[]>();
  for (const s of data.streets.segments) {
    if (!s.n) continue;
    const len = s.p.length / 2;
    if (len < 2) continue;
    const m = Math.floor(len / 2) - 1;
    const x1 = s.p[m * 2] * S, z1 = s.p[m * 2 + 1] * S, x2 = s.p[m * 2 + 2] * S, z2 = s.p[m * 2 + 3] * S;
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    const prev = labeled.get(s.n) ?? [];
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    if (segLen < 25 || prev.some((v, i) => i % 2 === 0 && Math.hypot(v - cx, prev[i + 1] - cz) < 260)) continue;
    prev.push(cx, cz); labeled.set(s.n, prev);
    let ang = Math.atan2(z2 - z1, x2 - x1);
    if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    mg.save(); mg.translate(cx - area[0], cz - area[1]); mg.rotate(ang);
    mg.fillStyle = 'rgba(255,255,255,0.85)'; const tw = mg.measureText(s.n).width; mg.fillRect(-tw / 2 - 3, -7, tw + 6, 14);
    mg.fillStyle = '#3c3a36'; mg.fillText(s.n, 0, 0); mg.restore();
  }

  return {
    platforms, stationStairs, railY: (x: number, z: number) => railYFn(x, z), group, collision, heightAt, mapCanvas, nightMaterials, glowMaterial, lampHeadMaterial, signals,
    buildings: data.buildings, streetNameAt, area,
  };
}
