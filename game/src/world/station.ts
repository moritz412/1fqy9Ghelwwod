// Bahnsteige und Bahnsteigdächer der Stadtbahnhöfe (Lage/Höhe aus bDOM, siehe tools/geopipeline/build_station.py).
import * as THREE from 'three';
import { facadeUniforms } from './lod2';

export interface StationMeta {
  canopies: { c: [number, number]; d: [number, number]; L: number; W: number; roof: number; deck: number }[];
  hi: [number, number][]; hiSize: number; hiMargin: number; tracks?: number[][];
}

export interface Platform { x: number; z: number; dx: number; dz: number; len: number; w: number; top: number; name: string; main: boolean }

export function stationName(x: number) {
  if (x < 400) return 'Charlottenburg';
  if (x < 1500) return 'Savignyplatz';
  return 'Zoologischer Garten';
}

function platformTex(aniso: number) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#8d8a84'; x.fillRect(0, 0, 64, 512);
  for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)'; x.fillRect(Math.random() * 64, Math.random() * 512, 2, 2); }
  // Plattenfugen quer
  x.fillStyle = 'rgba(0,0,0,0.18)'; for (let v = 0; v < 512; v += 32) x.fillRect(0, v, 64, 1);
  // Kanten (Breite = 512 px = Bahnsteigbreite): Kantenstein hell, weiße Linie, Rillenplatten
  const edge = (y: number, dir: number) => {
    x.fillStyle = '#c9c4b8'; x.fillRect(0, y, 64, dir * 18);
    x.fillStyle = '#f2f2ee'; x.fillRect(0, y + dir * 40, 64, dir * 5);
    x.fillStyle = '#d9d3c2'; x.fillRect(0, y + dir * 50, 64, dir * 18);
    x.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < 64; k += 4) x.fillRect(k, Math.min(y + dir * 50, y + dir * 68), 1, 18);
  };
  edge(0, 1); edge(512, -1);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stairTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 16; i++) { const g = 40 + i * 6; x.fillStyle = `rgb(${g},${g},${g - 4})`; x.fillRect(i * 16, 0, 16, 96); x.fillStyle = '#d8c060'; x.fillRect(i * 16, 0, 2, 96); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function signTex(text: string) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
  const x = c.getContext('2d')!;
  x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 1024, 160);
  x.fillStyle = '#1b3a6b'; x.fillRect(0, 0, 1024, 12); x.fillRect(0, 148, 1024, 12);
  x.fillStyle = '#1b3a6b'; x.font = 'bold 96px Helvetica, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 512, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildStations(group: THREE.Group, meta: StationMeta, aniso: number, railY?: (x: number, z: number) => number | null): Platform[] {
  const platforms: Platform[] = [];
  const best = new Map<number, number>();
  meta.canopies.forEach((c, i) => { const k = Math.round(c.c[0] / 500); if (!best.has(k) || c.L > meta.canopies[best.get(k)!].L) best.set(k, i); });
  const mainSet = new Set(best.values());
  const pTex = platformTex(aniso);
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x6f6b66, roughness: 0.9 });
  const roofTop = new THREE.MeshStandardMaterial({ color: 0x5d6360, roughness: 0.7, metalness: 0.3 });
  const roofUnder = new THREE.MeshStandardMaterial({ color: 0xcfd2cf, roughness: 0.8, emissive: 0xfff2d8, emissiveIntensity: 0 });
  roofUnder.onBeforeRender = () => { roofUnder.emissiveIntensity = facadeUniforms.uNight.value * 0.35; };
  const fascia = new THREE.MeshStandardMaterial({ color: 0x2f4a42, roughness: 0.5, metalness: 0.4 });
  const colMat = new THREE.MeshStandardMaterial({ color: 0x2f4a42, roughness: 0.5, metalness: 0.5 });
  const cols: THREE.Matrix4[] = [];
  const m4 = new THREE.Object3D();
  for (const cp of meta.canopies) {
    const ang = Math.atan2(-cp.d[1], cp.d[0]);
    const pw = Math.min(cp.W, 10), pl = cp.L + 16;
    // Bahnsteighöhe 0,96 m über der tatsächlichen Gleisoberfläche (Median entlang der Achse)
    const ys: number[] = [];
    if (railY) for (let u = -(cp.L + 16) / 2; u <= (cp.L + 16) / 2; u += 6) for (const w of [-1, 0, 1]) {
      const y = railY(cp.c[0] + cp.d[0] * u - cp.d[1] * w * 3, cp.c[1] + cp.d[1] * u + cp.d[0] * w * 3); if (y !== null) ys.push(y);
    }
    ys.sort((a, b) => a - b);
    const deckY = ys.length > 4 ? ys[Math.floor(ys.length * 0.75)] : cp.deck;
    const top = deckY + 0.96;
    cp.roof = Math.max(cp.roof, top + 3.4);
    platforms.push({ x: cp.c[0], z: cp.c[1], dx: cp.d[0], dz: cp.d[1], len: pl, w: pw, top, name: stationName(cp.c[0]), main: mainSet.has(meta.canopies.indexOf(cp)) });
    const root = new THREE.Group();
    root.position.set(cp.c[0], 0, cp.c[1]);
    root.rotation.y = ang;
    // Bahnsteig: Oberseite mit Kanten-Textur, Seiten dunkler Beton
    const tex = pTex.clone(); tex.repeat.set(pl / 4, 1); tex.needsUpdate = true;
    const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const plat = new THREE.Mesh(new THREE.BoxGeometry(pl, 1.6, pw), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    // Box-UV der Oberseite: u entlang x, v entlang z → Textur ist hochkant (v = Breite)
    plat.position.y = top - 0.8;
    plat.receiveShadow = true; plat.castShadow = true;
    root.add(plat);
    // Dach: flaches Satteldach (Schmetterling umgekehrt), Untersicht hell mit Lichtbändern
    const rl = cp.L, rw = cp.W;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(rl, 0.25, rw), [fascia, fascia, roofTop, roofUnder, fascia, fascia]);
    slab.position.y = cp.roof - 0.2;
    slab.castShadow = true; slab.receiveShadow = true;
    root.add(slab);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(rl, 0.5, 0.12), fascia);
    for (const s of [-1, 1]) { const e = edge.clone(); e.position.set(0, cp.roof - 0.45, s * rw / 2); root.add(e); }
    // Stützen in Bahnsteigmitte, Querträger
    const n = Math.max(2, Math.round(rl / 12));
    for (let i = 0; i < n; i++) {
      const u = -rl / 2 + (i + 0.5) * (rl / n);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, rw - 0.3), fascia);
      beam.position.set(u, cp.roof - 0.5, 0); root.add(beam);
      root.updateMatrixWorld(true);
      const p = new THREE.Vector3(u, 0, 0).applyMatrix4(root.matrixWorld);
      m4.position.set(p.x, top, p.z); m4.scale.set(1, cp.roof - 0.5 - top, 1); m4.updateMatrix(); cols.push(m4.matrix.clone());
    }
    // Stationsschilder unter dem Dach, beidseitig lesbar
    const name = stationName(cp.c[0]);
    const sm = new THREE.MeshStandardMaterial({ map: signTex(name), roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex(name), emissiveIntensity: 0 });
    sm.onBeforeRender = () => { sm.emissiveIntensity = facadeUniforms.uNight.value * 0.5; };
    for (const u of [-rl * 0.3, rl * 0.3]) for (const s of [-1, 1]) {
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.5), sm);
      sg.position.set(u, top + 2.7, s * (pw / 2 - 1.6));
      sg.rotation.y = s > 0 ? 0 : Math.PI;
      root.add(sg);
    }
    // Treppenabgang (Öffnung mit Geländer) bei u = -12 % der Bahnsteiglänge
    const stairU = -pl * 0.12;
    const hole = new THREE.Mesh(new THREE.BoxGeometry(6, 0.02, 2.2), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.9 }));
    hole.position.set(stairU, top + 0.012, 0); root.add(hole);
    const steps = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.0), new THREE.MeshStandardMaterial({ map: stairTex(), roughness: 0.9 }));
    steps.rotation.x = -Math.PI / 2; steps.position.set(stairU, top + 0.025, 0); root.add(steps);
    const railM = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.7, roughness: 0.35 });
    for (const sgn of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 0.06), railM); r.position.set(stairU, top + 1.0, sgn * 1.15); root.add(r);
      for (const k of [-3, 0, 3]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), railM); post.position.set(stairU + k * 0.95, top + 0.5, sgn * 1.15); root.add(post); } }
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 2.3), railM); back.position.set(stairU + 3, top + 0.5, 0); root.add(back);
    // Bänke
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.5), new THREE.MeshStandardMaterial({ color: 0x8a3b2a, roughness: 0.6 }));
    for (let i = 0; i < n; i += 2) { const b = bench.clone(); b.position.set(-rl / 2 + (i + 0.5) * (rl / n) + 2.5, top + 0.225, 0); root.add(b); }
    group.add(root);
  }
  const colGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 10).translate(0, 0.5, 0);
  const im = new THREE.InstancedMesh(colGeo, colMat, cols.length);
  cols.forEach((m, i) => im.setMatrixAt(i, m));
  im.castShadow = true;
  group.add(im);
  return platforms;
}
