import * as THREE from 'three';
import { BMAP, ENEMIES, T } from '../data/defs';
import type { Building, Game } from '../sim/game';
import {
  getModel, wallGeo, wallPostGeo, pipeHubGeo, pipeArmGeo, wireGeo, mineGeo, geysirGeo, treeGeo, deadTreeGeo, rockGeo, ruinGeo,
  enemyGeo, unitGeo, airshipGeo, C,
} from './models';

const TILE_COLORS: Record<number, [number, number, number]> = {
  [T.GRASS]: [0x55, 0x5c, 0x3c], [T.FOREST]: [0x2f, 0x3b, 0x25], [T.ROCK]: [0x5a, 0x56, 0x50], [T.WATER]: [0x24, 0x3a, 0x44],
  [T.COAL]: [0x2a, 0x28, 0x26], [T.IRON]: [0x6a, 0x48, 0x34], [T.RUINS]: [0x4c, 0x47, 0x45], [T.DIRT]: [0x5e, 0x4c, 0x37], [T.CLIFF]: [0x3a, 0x38, 0x36],
};

const vertexShader = /* glsl */`
  varying vec3 vW;
  void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const terrainFrag = /* glsl */`
  uniform sampler2D tTiles; uniform sampler2D tVis; uniform float uSize; uniform float uTime; uniform float uDay;
  uniform vec3 uAmb; uniform vec3 uSun; uniform vec3 uFog; uniform vec4 uLights[24]; uniform vec3 uLightCol[24]; uniform int uLightN;
  uniform int uOverlay; uniform float uNebel; uniform vec3 uBg;
  varying vec3 vW;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  void main(){
    vec2 uv = vW.xz / uSize;
    vec4 tt = texture2D(tTiles, uv);
    vec3 col = tt.rgb;
    float type = floor(tt.a * 15.0 + 0.5);
    float d = n(vW.xz * 1.7) * 0.6 + n(vW.xz * 6.0) * 0.4;
    col *= 0.82 + d * 0.32;
    if (type == 3.0) { // Wasser
      float w = n(vW.xz * 2.0 + vec2(uTime*0.3, uTime*0.2));
      col = mix(col, vec3(0.20,0.33,0.38), w*0.4) + vec3(0.05,0.07,0.08) * pow(n(vW.xz*4.0 - uTime*0.5), 6.0) * 3.0;
    }
    vec4 v = texture2D(tVis, uv);
    vec3 lit = col * (uAmb + uSun);
    // warme Lichtinseln: Kern, Laternen, Leuchtfeuer
    vec3 warm = vec3(0.0);
    for (int i = 0; i < 24; i++) {
      if (i >= uLightN) break;
      vec4 L = uLights[i];
      float dd = distance(vW.xz, L.xy);
      float f = clamp(1.0 - dd / L.z, 0.0, 1.0);
      warm += uLightCol[i] * f * f * L.w;
    }
    warm = mix(warm, vec3(dot(warm, vec3(0.33))), 0.3);
    lit += col * warm * max(0.1, 1.15 - uDay) * 0.6;
    // Wärme-/Lärm-Overlays
    if (uOverlay == 1) lit = mix(lit, vec3(0.94,0.54,0.2), v.b * 0.35);
    if (uOverlay == 2) lit = mix(lit, vec3(0.76,0.23,0.18), clamp(v.a * 2.0, 0.0, 0.6));
    // Sicht: unerforscht dunkel, außer Sicht abgedunkelt
    float explored = v.r; float visible = v.g;
    float fogN = n(vW.xz * 0.15 + vec2(uTime*0.03, -uTime*0.02)) * 0.6 + n(vW.xz*0.5 - uTime*0.05) * 0.4;
    vec3 nebel = mix(uBg, vec3(0.30,0.42,0.22), 0.35 + 0.35*uNebel) * (0.55 + fogN*0.6);
    vec3 outC = mix(lit * 0.45 + nebel * 0.35, lit, visible);
    outC = mix(nebel * 0.7, outC, explored);
    gl_FragColor = vec4(outC, 1.0);
  }
`;
const fogFrag = /* glsl */`
  uniform sampler2D tVis; uniform float uSize; uniform float uTime; uniform float uNebel; uniform vec3 uBg;
  varying vec3 vW;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  void main(){
    vec2 uv = vW.xz / uSize;
    vec4 v = texture2D(tVis, uv);
    float f = n(vW.xz*0.12 + vec2(uTime*0.04, uTime*0.025)) * 0.55 + n(vW.xz*0.37 - vec2(uTime*0.07, 0.0)) * 0.45;
    float a = (1.0 - v.g) * (0.25 + 0.45 * f) * (0.55 + 0.45 * uNebel);
    a *= mix(1.0, 0.55, v.r);
    vec3 c = mix(uBg * 1.4, vec3(0.42,0.58,0.27), 0.25 + 0.45 * uNebel);
    gl_FragColor = vec4(c, a);
  }
`;

// Partikel
const MAXP = 5000;
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; r: number; g: number; b: number; a: number; grow: number }

class Particles {
  pts: P[] = [];
  geo = new THREE.BufferGeometry();
  pos = new Float32Array(MAXP * 3); col = new Float32Array(MAXP * 4); siz = new Float32Array(MAXP);
  obj: THREE.Points;
  constructor(additive: boolean) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.siz, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 300 } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; uniform float uScale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float a = smoothstep(0.5, 0.1, d); gl_FragColor = vec4(vC.rgb, vC.a * a); }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.obj = new THREE.Points(this.geo, mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = additive ? 12 : 11;
  }
  add(p: Partial<P> & { x: number; y: number; z: number }) {
    if (this.pts.length >= MAXP) return;
    this.pts.push({ vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.3, r: 1, g: 1, b: 1, a: 1, grow: 0, ...p });
  }
  update(dt: number) {
    const ps = this.pts;
    let k = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      ps[k++] = p;
      const j = k - 1;
      this.pos[j * 3] = p.x; this.pos[j * 3 + 1] = p.y; this.pos[j * 3 + 2] = p.z;
      const fade = 1 - p.life / p.max;
      this.col[j * 4] = p.r; this.col[j * 4 + 1] = p.g; this.col[j * 4 + 2] = p.b; this.col[j * 4 + 3] = p.a * fade;
      this.siz[j] = p.size;
    }
    ps.length = k;
    this.geo.setDrawRange(0, k);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
  }
}

export type Overlay = 0 | 1 | 2 | 3; // aus, Druck/Wärme, Lärm, Reichweiten

export class Renderer {
  gl: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  g!: Game;
  size = 0;
  cam = { x: 96, z: 96, yaw: Math.PI / 4, yawT: Math.PI / 4, dist: 38, distT: 38, pitch: 0.95, shake: 0 };
  terrainMat!: THREE.ShaderMaterial; fogMat!: THREE.ShaderMaterial;
  tileTex!: THREE.DataTexture; visTex!: THREE.DataTexture; visData!: Uint8Array;
  hemi = new THREE.HemisphereLight(0xcfd8e0, 0x3a3226, 0.8);
  sun = new THREE.DirectionalLight(0xfff0d8, 1.0);
  coreLight = new THREE.PointLight(0xff9a40, 2, 18, 1.5);
  world = new THREE.Group();
  bObjs = new Map<number, THREE.Group>();
  instDirty = true;
  inst: Record<string, THREE.InstancedMesh> = {};
  enemyMeshes: { body: THREE.InstancedMesh; glow: THREE.InstancedMesh }[] = [];
  unitObjs = new Map<number, THREE.Group>();
  matBody = new THREE.MeshLambertMaterial({ vertexColors: true });
  matGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  matGhostOk = new THREE.MeshBasicMaterial({ color: 0xb8925a, transparent: true, opacity: 0.55, depthWrite: false });
  matGhostBad = new THREE.MeshBasicMaterial({ color: 0xc23b2e, transparent: true, opacity: 0.55, depthWrite: false });
  smoke = new Particles(false); glowP = new Particles(true);
  lines: THREE.LineSegments; linePos = new Float32Array(6000 * 6); lineCol = new Float32Array(6000 * 6);
  ghost = new THREE.Group(); ghostKey = '';
  rings = new THREE.Group();
  selRing: THREE.Mesh;
  overlay: Overlay = 0;
  time = 0;
  quality = 1; // 0 niedrig, 1 mittel, 2 hoch
  lastFx = new WeakSet<object>();
  airship: THREE.Group | null = null;
  selected: Building | null = null;
  pulse = 0;
  menuMode = false;
  visTimer = 0;

  constructor(public canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 600);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.coreLight, this.world, this.ghost, this.rings);
    this.scene.add(this.smoke.obj, this.glowP.obj);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    lg.setAttribute('color', new THREE.BufferAttribute(this.lineCol, 3));
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lines.frustumCulled = false; this.lines.renderOrder = 13;
    this.scene.add(this.lines);
    const rg = new THREE.RingGeometry(0.9, 1.05, 48); rg.rotateX(-Math.PI / 2);
    this.selRing = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xb8925a, transparent: true, opacity: 0.9, depthWrite: false }));
    this.selRing.visible = false; this.selRing.renderOrder = 5;
    this.scene.add(this.selRing);
    this.setQuality(1);
    this.resize();
  }

  setQuality(q: number) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.gl.setPixelRatio(Math.min(dpr, q === 2 ? 2 : q === 1 ? 1.5 : 1));
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pm = (this.smoke.obj.material as THREE.ShaderMaterial).uniforms.uScale;
    pm.value = h * this.gl.getPixelRatio() * 0.9;
    (this.glowP.obj.material as THREE.ShaderMaterial).uniforms.uScale.value = pm.value;
  }

  /** Neue Partie an den Renderer binden */
  attach(g: Game) {
    this.g = g;
    this.size = g.size;
    // altes aufräumen
    this.world.clear(); this.bObjs.clear(); this.unitObjs.clear(); this.inst = {}; this.enemyMeshes = [];
    const s = g.size;
    // Kachelfarben
    const td = new Uint8Array(s * s * 4);
    for (let i = 0; i < s * s; i++) {
      const t = g.map.tiles[i];
      const c = TILE_COLORS[t] ?? TILE_COLORS[0];
      const hv = (g.map.height[i] * 18) | 0;
      td[i * 4] = clampB(c[0] + hv); td[i * 4 + 1] = clampB(c[1] + hv); td[i * 4 + 2] = clampB(c[2] + hv * 0.6);
      td[i * 4 + 3] = t * 17;
    }
    this.tileTex = new THREE.DataTexture(td, s, s, THREE.RGBAFormat);
    this.tileTex.magFilter = THREE.LinearFilter; this.tileTex.minFilter = THREE.LinearFilter;
    this.tileTex.needsUpdate = true;
    this.visData = new Uint8Array(s * s * 4);
    this.visTex = new THREE.DataTexture(this.visData as any, s, s, THREE.RGBAFormat);
    this.visTex.magFilter = THREE.LinearFilter; this.visTex.minFilter = THREE.LinearFilter;
    const lights = Array.from({ length: 24 }, () => new THREE.Vector4());
    const lightCols = Array.from({ length: 24 }, () => new THREE.Color());
    this.terrainMat = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: terrainFrag,
      uniforms: {
        tTiles: { value: this.tileTex }, tVis: { value: this.visTex }, uSize: { value: s }, uTime: { value: 0 }, uDay: { value: 1 },
        uAmb: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uBg: { value: new THREE.Color() },
        uLights: { value: lights }, uLightCol: { value: lightCols }, uLightN: { value: 0 }, uOverlay: { value: 0 }, uNebel: { value: 0 },
      },
    });
    const tg = new THREE.PlaneGeometry(s, s, 1, 1); tg.rotateX(-Math.PI / 2); tg.translate(s / 2, 0, s / 2);
    const terrain = new THREE.Mesh(tg, this.terrainMat);
    terrain.renderOrder = 0;
    this.world.add(terrain);
    // Rand-Rahmen unterhalb
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(s + 40, 2, s + 40), new THREE.MeshBasicMaterial({ color: 0x0e1210 }));
    skirt.position.set(s / 2, -1.05, s / 2);
    this.world.add(skirt);
    this.fogMat = new THREE.ShaderMaterial({
      vertexShader, fragmentShader: fogFrag, transparent: true, depthWrite: false,
      uniforms: { tVis: { value: this.visTex }, uSize: { value: s }, uTime: { value: 0 }, uNebel: { value: 0 }, uBg: { value: new THREE.Color() } },
    });
    const fg = new THREE.PlaneGeometry(s, s, 1, 1); fg.rotateX(-Math.PI / 2); fg.translate(s / 2, 1.3, s / 2);
    const fog = new THREE.Mesh(fg, this.fogMat); fog.renderOrder = 10;
    this.world.add(fog);
    this.buildNature();
    // Gegner-Instanzen
    for (const e of ENEMIES) {
      const geo = enemyGeo(e.id);
      const cap = e.boss ? 60 : 7000;
      const body = new THREE.InstancedMesh(geo.body, this.matBody, cap);
      const glow = new THREE.InstancedMesh(geo.glow, this.matGlow, cap);
      body.count = 0; glow.count = 0; body.frustumCulled = false; glow.frustumCulled = false;
      this.world.add(body, glow);
      this.enemyMeshes.push({ body, glow });
    }
    for (const b of g.buildings) this.addBuilding(b);
    this.instDirty = true;
    this.cam.x = g.core.x + 1.5; this.cam.z = g.core.y + 1.5;
    this.updateVis();
  }

  buildNature() {
    const g = this.g, s = this.size;
    const trees: number[] = [], dead: number[] = [], rocks: number[] = [], cliffs: number[] = [], coal: number[] = [], iron: number[] = [], ruins: number[] = [];
    const rnd = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < s * s; i++) {
      const t = g.map.tiles[i];
      if (t === T.FOREST) { trees.push(i); if (rnd(i, 3) < 0.35) trees.push(-i - 1); }
      else if (t === T.ROCK && rnd(i, 1) < 0.75) rocks.push(i);
      else if (t === T.CLIFF) cliffs.push(i);
      else if (t === T.COAL && rnd(i, 2) < 0.6) coal.push(i);
      else if (t === T.IRON && rnd(i, 2) < 0.6) iron.push(i);
      else if (t === T.RUINS && rnd(i, 4) < 0.35) ruins.push(i);
      else if ((t === T.GRASS || t === T.DIRT) && rnd(i, 5) < 0.012) dead.push(i);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const mk = (list: number[], geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number]) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      list.forEach((v, n) => {
        const i = v < 0 ? -v - 1 : v; const k = v < 0 ? 7 : 0;
        const x = i % s, y = (i / s) | 0;
        p.set(x + 0.2 + rnd(i, 10 + k) * 0.6, 0, y + 0.2 + rnd(i, 11 + k) * 0.6);
        q.setFromAxisAngle(up, rnd(i, 12 + k) * 6.28);
        const f = scale[0] + rnd(i, 13 + k) * (scale[1] - scale[0]);
        sc.set(f, f * (0.85 + rnd(i, 14) * 0.35), f);
        im.setMatrixAt(n, m.compose(p, q, sc));
      });
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      this.world.add(im);
      return im;
    };
    this.inst.trees = mk(trees, treeGeo(), this.matBody, [0.8, 1.35]);
    mk(dead, deadTreeGeo(), this.matBody, [0.7, 1.1]);
    mk(rocks, rockGeo(), this.matBody, [0.7, 1.3]);
    mk(cliffs, rockGeo(0x4a4640), this.matBody, [1.5, 2.3]);
    mk(coal, rockGeo(0x1f1e1c), this.matBody, [0.5, 0.9]);
    mk(iron, rockGeo(0x6e4630), this.matBody, [0.5, 0.9]);
    const rg = ruinGeo();
    mk(ruins, rg.geo, this.matBody, [0.8, 1.4]);
    if (rg.glow) mk(ruins, rg.glow, this.matGlow, [0.8, 1.4]);
  }

  // ---------- Gebäude ----------
  static INST_TYPES = ['palisade', 'steinmauer', 'stahlwall', 'rohr', 'draht', 'mine', 'geysir'];

  addBuilding(b: Building) {
    if (Renderer.INST_TYPES.includes(b.type)) { this.instDirty = true; return; }
    const d = BMAP[b.type];
    const model = getModel(b.type);
    const grp = new THREE.Group();
    const body = new THREE.Mesh(model.geo, this.matBody);
    grp.add(body);
    if (model.glow) grp.add(new THREE.Mesh(model.glow, this.matGlow));
    if (model.turret) {
      const t = new THREE.Group();
      t.add(new THREE.Mesh(model.turret.geo, this.matBody));
      if (model.turret.glow) t.add(new THREE.Mesh(model.turret.glow, this.matGlow));
      t.position.y = model.turret.y;
      t.name = 'turret';
      grp.add(t);
    }
    // Gerüst für Baustellen
    const sc = new THREE.Mesh(new THREE.BoxGeometry(d.w * 0.95, 1, d.h * 0.95), new THREE.MeshBasicMaterial({ color: 0x8a6440, wireframe: true, transparent: true, opacity: 0.6 }));
    sc.position.y = 0.5; sc.name = 'scaffold';
    grp.add(sc);
    // Infektionsschimmer
    const inf = new THREE.Mesh(new THREE.BoxGeometry(d.w * 1.02, 1.5, d.h * 1.02), new THREE.MeshBasicMaterial({ color: 0x8bc34a, transparent: true, opacity: 0.0, depthWrite: false }));
    inf.position.y = 0.75; inf.name = 'infect'; inf.visible = false;
    grp.add(inf);
    grp.position.set(b.x + d.w / 2, 0, b.y + d.h / 2);
    const rot = ((b.x * 7 + b.y * 13) % 4) * Math.PI / 2;
    if (d.w === d.h && !model.turret && b.type !== 'kern') body.rotation.y = rot;
    grp.userData = { b, chimneys: model.chimneys, rot: body.rotation.y };
    this.world.add(grp);
    this.bObjs.set(b.id, grp);
  }

  removeBuilding(b: Building) {
    if (Renderer.INST_TYPES.includes(b.type)) { this.instDirty = true; return; }
    const o = this.bObjs.get(b.id);
    if (o) { this.world.remove(o); this.bObjs.delete(b.id); }
    if (this.selected === b) this.selected = null;
  }

  rebuildInstances() {
    const g = this.g, s = this.size;
    for (const k of Object.keys(this.inst)) if (k.startsWith('w_')) { this.world.remove(this.inst[k]); this.inst[k].dispose(); delete this.inst[k]; }
    const groups: Record<string, Building[]> = {};
    for (const b of g.buildings) if (Renderer.INST_TYPES.includes(b.type)) (groups[b.type] ??= []).push(b);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    const same = (x: number, y: number, types: string[]) => {
      if (!g.inBounds(x, y)) return false;
      const id = g.occ[y * s + x]; if (!id) return false;
      const o = g.bById.get(id)!; return types.includes(o.type) || (types[0] === '*wall' && !!BMAP[o.type].wall);
    };
    const add = (key: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y: number; r: number; h: number }[]) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => { p.set(o.x, 0, o.y); q.setFromAxisAngle(up, o.r); sc.set(1, o.h, 1); im.setMatrixAt(i, m.compose(p, q, sc)); });
      im.instanceMatrix.needsUpdate = true;
      this.world.add(im); this.inst['w_' + key] = im;
    };
    for (const kind of ['palisade', 'steinmauer', 'stahlwall'] as const) {
      const list = groups[kind] ?? [];
      const segs: { x: number; y: number; r: number; h: number }[] = [], posts: typeof segs = [];
      for (const b of list) {
        const h = 0.25 + 0.75 * b.built;
        const e = same(b.x + 1, b.y, ['*wall']) || same(b.x - 1, b.y, ['*wall']);
        const n = same(b.x, b.y + 1, ['*wall']) || same(b.x, b.y - 1, ['*wall']);
        if (e && n) posts.push({ x: b.x + 0.5, y: b.y + 0.5, r: 0, h });
        else segs.push({ x: b.x + 0.5, y: b.y + 0.5, r: n && !e ? Math.PI / 2 : 0, h });
        if (!e && !n) posts.push({ x: b.x + 0.5, y: b.y + 0.5, r: 0, h: h * 0.9 });
      }
      const wg = wallGeo(kind);
      add(kind, wg.geo, this.matBody, segs);
      add(kind + '_p', wallPostGeo(kind), this.matBody, posts);
    }
    // Rohre: Nabe plus Arme in verbundene Richtungen
    const pipes = groups.rohr ?? [];
    const hubs: { x: number; y: number; r: number; h: number }[] = [], arms: typeof hubs = [];
    for (const b of pipes) {
      hubs.push({ x: b.x + 0.5, y: b.y + 0.5, r: 0, h: 1 });
      const conn = (x: number, y: number) => { if (!g.inBounds(x, y)) return false; const id = g.occ[y * s + x]; if (!id) return false; const o = g.bById.get(id)!; const d = BMAP[o.type]; return !!(d.pipe || d.booster || d.core || d.pressure || d.tower?.needsPressure); };
      if (conn(b.x + 1, b.y)) arms.push({ x: b.x + 0.5, y: b.y + 0.5, r: 0, h: 1 });
      if (conn(b.x, b.y + 1)) arms.push({ x: b.x + 0.5, y: b.y + 0.5, r: -Math.PI / 2, h: 1 });
      const o1 = g.bById.get(g.occ[b.y * s + b.x - 1]); if (o1 && !BMAP[o1.type].pipe && conn(b.x - 1, b.y)) arms.push({ x: b.x + 0.5, y: b.y + 0.5, r: Math.PI, h: 1 });
      const o2 = g.bById.get(g.occ[(b.y - 1) * s + b.x]); if (o2 && !BMAP[o2.type].pipe && conn(b.x, b.y - 1)) arms.push({ x: b.x + 0.5, y: b.y + 0.5, r: Math.PI / 2, h: 1 });
    }
    add('hub', pipeHubGeo(), this.matBody, hubs);
    add('arm', pipeArmGeo(), this.matBody, arms);
    const simple = (type: string, geo: THREE.BufferGeometry) => add(type, geo, this.matBody, (groups[type] ?? []).map(b => ({ x: b.x + 0.5, y: b.y + 0.5, r: (b.x + b.y) % 2 ? 0 : Math.PI / 2, h: 0.3 + 0.7 * b.built })));
    simple('draht', wireGeo()); simple('mine', mineGeo()); simple('geysir', geysirGeo());
    this.instDirty = false;
  }

  // ---------- Geist (Bauvorschau) ----------
  setGhost(type: string | null, tiles: [number, number][], okList: boolean[]) {
    this.ghost.clear();
    this.rings.clear();
    if (!type) return;
    const d = BMAP[type];
    const model = getModel(type);
    tiles.forEach(([x, y], i) => {
      const mat = okList[i] ? this.matGhostOk : this.matGhostBad;
      let mesh: THREE.Mesh;
      if (Renderer.INST_TYPES.includes(type)) {
        const geo = d.wall ? wallGeo(type as any).geo : type === 'rohr' ? pipeHubGeo() : type === 'draht' ? wireGeo() : type === 'mine' ? mineGeo() : geysirGeo();
        mesh = new THREE.Mesh(geo, mat);
      } else mesh = new THREE.Mesh(model.geo, mat);
      mesh.position.set(x + d.w / 2, 0.02, y + d.h / 2);
      this.ghost.add(mesh);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: okList[i] ? 0xb8925a : 0xc23b2e, transparent: true, opacity: 0.25, depthWrite: false }));
      pad.position.set(x + d.w / 2, 0.03, y + d.h / 2);
      this.ghost.add(pad);
    });
    // Reichweite / Lagerradius / Bedarfsradius
    if (tiles.length === 1) {
      const [x, y] = tiles[0];
      const cx = x + d.w / 2, cy = y + d.h / 2;
      if (d.tower) { this.ring(cx, cy, d.tower.range, 0xf08a32); if (d.tower.minRange) this.ring(cx, cy, d.tower.minRange, 0xc23b2e); }
      if (d.storageRadius) this.ring(cx, cy, d.storageRadius, 0xb8925a);
      if (d.need && d.needRadius) this.ring(cx, cy, d.needRadius + d.w / 2, 0xb5652f);
      if (d.id === 'wachturm' || d.beacon) this.ring(cx, cy, d.beacon ? this.g.mods.beaconR : d.sight!, 0xece4d3);
      if (d.noise && d.noise >= 3) this.ring(cx, cy, d.noise * 2.4, 0xc23b2e, 0.25);
    }
  }

  ring(x: number, y: number, r: number, color: number, op = 0.6) {
    const g = new THREE.RingGeometry(Math.max(0.1, r - 0.08), r + 0.08, 64); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
    m.position.set(x, 0.06, y); m.renderOrder = 6;
    this.rings.add(m);
  }

  showRanges() {
    // Overlay 3: alle Turmreichweiten
    for (const b of this.g.buildings) {
      const d = BMAP[b.type];
      if (d.tower) this.ring(b.x + d.w / 2, b.y + d.h / 2, d.tower.range, 0xf08a32, 0.35);
    }
  }

  // ---------- Sicht-Textur ----------
  updateVis() {
    const g = this.g, s = this.size, V = this.visData;
    for (let i = 0; i < s * s; i++) {
      const v = g.vis[i];
      V[i * 4] = v & 1 ? 255 : 0;
      V[i * 4 + 1] = v & 2 ? 255 : 0;
      V[i * 4 + 2] = g.heat[i] ? 255 : 0;
      V[i * 4 + 3] = Math.min(255, g.noise[i] * 25);
    }
    this.visTex.needsUpdate = true;
  }

  // ---------- Kamera ----------
  applyCamera(dt: number) {
    const c = this.cam;
    const k = 1 - Math.pow(0.0005, dt);
    c.dist += (c.distT - c.dist) * k;
    let dy = c.yawT - c.yaw;
    c.yaw += dy * k;
    const s = this.size;
    c.x = Math.min(s - 4, Math.max(4, c.x)); c.z = Math.min(s - 4, Math.max(4, c.z));
    const pitch = c.pitch + (c.dist < 22 ? (22 - c.dist) * -0.012 : 0);
    const off = new THREE.Vector3(Math.sin(c.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(c.yaw) * Math.cos(pitch)).multiplyScalar(c.dist);
    let sx = 0, sz = 0;
    if (c.shake > 0) { c.shake -= dt; sx = (Math.random() - 0.5) * c.shake * 0.8; sz = (Math.random() - 0.5) * c.shake * 0.8; }
    this.camera.position.set(c.x + off.x + sx, off.y, c.z + off.z + sz);
    this.camera.lookAt(c.x + sx, 0, c.z + sz);
    this.sun.position.set(c.x + 30, 60, c.z + 20); this.sun.target.position.set(c.x, 0, c.z);
  }

  /** Bildschirm -> Kachelkoordinate */
  pick(px: number, py: number): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((px - r.left) / r.width) * 2 - 1, ny = -((py - r.top) / r.height) * 2 + 1;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (Math.abs(d.y) < 1e-5) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, y: o.z + d.z * t };
  }

  /** Welt -> Bildschirm */
  project(x: number, y: number, h = 0) {
    const v = new THREE.Vector3(x, h, y).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, vis: v.z < 1 };
  }

  // ---------- Frame ----------
  render(dt: number) {
    const g = this.g;
    if (!g) { this.gl.render(this.scene, this.camera); return; }
    this.time += dt;
    this.pulse += dt;
    if (this.instDirty) this.rebuildInstances();
    this.applyCamera(dt);
    this.visTimer -= dt;
    if (this.visTimer <= 0) { this.updateVis(); this.visTimer = 0.25; }

    // Tageslicht
    const day = g.daylight();
    const t = g.t;
    const dusk = t > 110 && t < 150 ? Math.sin((t - 110) / 40 * Math.PI) : 0;
    const dawn = t < 25 ? Math.sin(t / 25 * Math.PI) : 0;
    const nebel = (g.waveActive ? 1 : 0) * 0.8 + (g.isDark() ? 0.5 : 0) + (g.storm ? 0.5 : 0);
    const bg = new THREE.Color().setRGB(0.05 + 0.25 * day + 0.25 * dusk + 0.12 * dawn, 0.06 + 0.25 * day + 0.12 * dusk + 0.1 * dawn, 0.08 + 0.27 * day + 0.03 * dusk + 0.05 * dawn);
    if (g.waveActive) bg.lerp(new THREE.Color(0x1d2a14), 0.35);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, this.cam.dist * 1.6, this.cam.dist * 4 + 40);
    const amb = new THREE.Color().setRGB(0.17 + 0.42 * day, 0.18 + 0.42 * day, 0.24 + 0.36 * day);
    const sunC = new THREE.Color().setRGB(0.6 * day + 0.5 * dusk + 0.3 * dawn, 0.55 * day + 0.25 * dusk + 0.22 * dawn, 0.45 * day + 0.08 * dusk + 0.1 * dawn);
    this.hemi.intensity = 0.35 + 0.7 * day; this.hemi.color.setRGB(0.6 + 0.3 * day, 0.65 + 0.3 * day, 0.8 + 0.15 * day);
    this.sun.intensity = 0.25 + 1.1 * day; this.sun.color.copy(sunC).multiplyScalar(1.5).addScalar(0.15);
    const U = this.terrainMat.uniforms;
    U.uTime.value = this.time; U.uDay.value = day; U.uAmb.value.copy(amb); U.uSun.value.copy(sunC); U.uBg.value.copy(bg); U.uNebel.value = Math.min(1, nebel);
    U.uOverlay.value = this.overlay === 1 || this.overlay === 2 ? this.overlay : 0;
    this.fogMat.uniforms.uTime.value = this.time; this.fogMat.uniforms.uNebel.value = Math.min(1, nebel); this.fogMat.uniforms.uBg.value.copy(bg);
    // Kernlicht
    const core = g.core;
    const press = g.pressureSupply > 0 ? 1 : 0.2;
    this.coreLight.position.set(core.x + 1.5, 2.2, core.y + 1.5);
    this.coreLight.intensity = (1.2 + 0.25 * Math.sin(this.time * 3.1) + (g.overdrive ? 1 : 0)) * press * Math.max(0.2, 1.4 - day) * 2;
    this.coreLight.distance = 18 + (g.overdrive ? 6 : 0);

    // Lichtquellen sammeln
    const lights: { x: number; z: number; r: number; i: number; c: number; d: number }[] = [];
    for (const b of g.buildings) {
      const m = getModel(b.type).light;
      if (b.built < 1) continue;
      const d = BMAP[b.type];
      let r = m?.r ?? 0, i = m?.i ?? 0;
      if (d.beacon && b.type === 'leuchtfeuer') r = g.mods.beaconR + 3;
      if (!m && (d.housing || d.workers) && !d.wall) { r = 2.4; i = 0.35; }
      if (!r) continue;
      if (b.type === 'kern') { i *= press * (g.overdrive ? 1.4 : 1); r += g.overdrive ? 4 : 0; }
      const dx = b.x - this.cam.x, dz = b.y - this.cam.z;
      lights.push({ x: b.x + b.w / 2, z: b.y + b.h / 2, r, i, c: m?.color ?? 0xffa050, d: dx * dx + dz * dz - (b.type === 'kern' ? 1e6 : 0) });
    }
    lights.sort((a, b) => a.d - b.d);
    const n = Math.min(24, lights.length);
    for (let k = 0; k < n; k++) { const L = lights[k]; U.uLights.value[k].set(L.x, L.z, L.r, L.i); U.uLightCol.value[k].setHex(L.c).convertSRGBToLinear(); }
    U.uLightN.value = n;

    this.updateBuildings(dt, day);
    this.updateEnemies();
    this.updateUnits(dt);
    this.updateFx(dt);
    this.smoke.update(dt); this.glowP.update(dt);

    // Auswahlring
    if (this.selected && g.bById.has(this.selected.id)) {
      const b = this.selected, d = BMAP[b.type];
      this.selRing.visible = true;
      this.selRing.position.set(b.x + d.w / 2, 0.05, b.y + d.h / 2);
      const r = Math.max(d.w, d.h) * 0.75;
      this.selRing.scale.set(r, 1, r);
    } else this.selRing.visible = false;

    this.gl.render(this.scene, this.camera);
  }

  updateBuildings(dt: number, day: number) {
    const g = this.g;
    const smokeRate = this.quality === 0 ? 0.3 : this.quality === 1 ? 0.6 : 1;
    for (const [id, o] of this.bObjs) {
      const b = g.bById.get(id);
      if (!b) continue;
      const d = BMAP[b.type];
      const sc = o.getObjectByName('scaffold')!;
      const building = b.built < 1;
      sc.visible = building;
      const prog = building ? 0.15 + 0.85 * b.built : 1;
      o.children[0].scale.y = prog;
      if (o.children[1] && o.children[1].name === '') o.children[1].scale.y = prog;
      const tur = o.getObjectByName('turret');
      if (tur) {
        tur.visible = !building;
        const target = -b.angle;
        let diff = target - tur.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        tur.rotation.y += diff * Math.min(1, dt * 10);
        if (b.fireT > 0.08 && d.tower) this.muzzle(b, d.tower.proj);
      }
      // Infektion
      const inf = o.getObjectByName('infect') as THREE.Mesh;
      if (b.infected >= 0 || b.infection > 5) {
        inf.visible = true;
        (inf.material as THREE.MeshBasicMaterial).opacity = (b.infected >= 0 ? 0.35 : 0.12) + 0.15 * Math.sin(this.time * 6);
        if (Math.random() < dt * 8) this.glowP.add({ x: b.x + Math.random() * b.w, y: 0.3 + Math.random(), z: b.y + Math.random() * b.h, vy: 0.4, life: 0, max: 1.2, size: 0.25, r: 0.5, g: 0.8, b: 0.2, a: 0.7 });
      } else inf.visible = false;
      // Rauch aus Schornsteinen
      const ch = o.userData.chimneys as THREE.Vector3[];
      const working = b.workers > 0 || d.core || d.booster || (d.housing && !day) || d.housing;
      if (!building && ch && working && Math.random() < dt * 3 * smokeRate * ch.length) {
        const c = ch[(Math.random() * ch.length) | 0];
        const rot = o.userData.rot as number;
        const cx = c.x * Math.cos(rot) + c.z * Math.sin(rot), cz = -c.x * Math.sin(rot) + c.z * Math.cos(rot);
        this.smoke.add({ x: o.position.x + cx, y: c.y + 0.05, z: o.position.z + cz, vx: 0.25 + Math.random() * 0.1, vy: 0.7, vz: 0.1, life: 0, max: 3.5, size: 0.25, grow: 0.35, r: 0.35, g: 0.33, b: 0.32, a: 0.5 });
      }
      // Kern pulsiert
      if (d.core && Math.random() < dt * 4) this.glowP.add({ x: o.position.x + (Math.random() - 0.5), y: 1.0 + Math.random() * 0.5, z: o.position.z + (Math.random() - 0.5), vy: 0.6, life: 0, max: 1, size: 0.15, r: 1, g: 0.6, b: 0.2, a: g.pressureSupply > 0 ? 0.9 : 0.2 });
      // Leuchtfeuer flackern
      if (d.beacon && !building && Math.random() < dt * 10) this.glowP.add({ x: o.position.x + (Math.random() - 0.5) * 0.3, y: d.id === 'tempel' ? 1.3 : 2.0, z: o.position.z + (Math.random() - 0.5) * 0.3, vy: 1.1, life: 0, max: 0.6, size: 0.35, r: 1, g: 0.55, b: 0.15, a: 0.9 });
      // beschädigt: Rauch
      if (b.hp < b.maxHp * 0.5 && !building && Math.random() < dt * 2) this.smoke.add({ x: o.position.x, y: 0.8, z: o.position.z, vy: 0.6, vx: 0.2, life: 0, max: 2.5, size: 0.4, grow: 0.4, r: 0.15, g: 0.14, b: 0.13, a: 0.6 });
    }
    // Instanzierte Mauern bei Bauänderungen
    void day;
  }

  muzzle(b: Building, proj: string) {
    const d = BMAP[b.type];
    const cx = b.x + d.w / 2, cy = b.y + d.h / 2;
    const r = d.w * 0.6;
    const x = cx + Math.cos(b.angle) * r, z = cy + Math.sin(b.angle) * r;
    if (proj === 'shell' || proj === 'mortar') {
      this.glowP.add({ x, y: 1.0, z, life: 0, max: 0.15, size: 0.9, r: 1, g: 0.7, b: 0.3, a: 1 });
      this.smoke.add({ x, y: 1.0, z, vy: 0.4, life: 0, max: 1.5, size: 0.5, grow: 0.8, r: 0.6, g: 0.58, b: 0.55, a: 0.5 });
    } else if (proj === 'bullet') this.glowP.add({ x, y: 0.9, z, life: 0, max: 0.06, size: 0.35, r: 1, g: 0.85, b: 0.4, a: 1 });
  }

  updateEnemies() {
    const g = this.g, H = g.horde, s = this.size;
    const counts = new Array(ENEMIES.length).fill(0);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
    const tm = this.time;
    for (let i = 0; i < H.n; i++) {
      const tx = H.x[i] | 0, ty = H.y[i] | 0;
      if (tx < 0 || ty < 0 || tx >= s || ty >= s) continue;
      if (!(g.vis[ty * s + tx] & 2)) continue;
      const t = H.type[i];
      const d = ENEMIES[t];
      const k = counts[t]++;
      const mesh = this.enemyMeshes[t];
      if (k >= mesh.body.instanceMatrix.count) continue;
      const ph = tm * (d.speed * 6) + i * 1.7;
      const bob = d.air ? 0.4 + Math.sin(ph) * 0.15 : Math.abs(Math.sin(ph)) * 0.06;
      p.set(H.x[i], bob, H.y[i]);
      e.set(0, -H.facing[i], Math.sin(ph) * 0.08 * (d.air ? 3 : 1));
      q.setFromEuler(e);
      const f = d.size / 0.38 * (H.hitT[i] > 0 ? 1.12 : 1) * (d.air ? 0.8 : 1);
      sc.set(f, f, f);
      m.compose(p, q, sc);
      mesh.body.setMatrixAt(k, m); mesh.glow.setMatrixAt(k, m);
    }
    for (let t = 0; t < ENEMIES.length; t++) {
      const mesh = this.enemyMeshes[t];
      mesh.body.count = counts[t]; mesh.glow.count = counts[t];
      mesh.body.instanceMatrix.needsUpdate = true; mesh.glow.instanceMatrix.needsUpdate = true;
    }
  }

  updateUnits(dt: number) {
    const g = this.g;
    const alive = new Set<number>();
    for (const u of g.units) {
      alive.add(u.id);
      let o = this.unitObjs.get(u.id);
      if (!o) {
        o = new THREE.Group();
        const geo = unitGeo(u.type);
        o.add(new THREE.Mesh(geo.geo, this.matBody));
        if (geo.glow) o.add(new THREE.Mesh(geo.glow, this.matGlow));
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.45, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xb8925a, transparent: true, opacity: 0.9, depthWrite: false }));
        ring.position.y = 0.04; ring.name = 'sel'; o.add(ring);
        const hp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.06), new THREE.MeshBasicMaterial({ color: 0xf08a32, depthTest: false }));
        hp.name = 'hp'; hp.position.y = 1.4; hp.renderOrder = 20; o.add(hp);
        if (u.type === 'kommandant') o.scale.setScalar(1.15);
        this.world.add(o); this.unitObjs.set(u.id, o);
      }
      o.position.set(u.x, u.moving ? Math.abs(Math.sin(this.time * 10 + u.id)) * 0.05 : 0, u.y);
      o.rotation.y = -u.angle;
      o.getObjectByName('sel')!.visible = u.sel;
      const hp = o.getObjectByName('hp')!;
      hp.visible = u.hp < u.maxHp;
      hp.scale.x = Math.max(0.01, u.hp / u.maxHp);
      hp.quaternion.copy(this.camera.quaternion);
      hp.rotation.y = hp.rotation.y; // Billboard über Quaternion
      if (u.fireT > 0.08) this.glowP.add({ x: u.x + Math.cos(u.angle) * 0.45, y: 0.6, z: u.y + Math.sin(u.angle) * 0.45, life: 0, max: 0.07, size: 0.3, r: 1, g: 0.8, b: 0.4, a: 1 });
      if (u.type === 'dampfritter' && Math.random() < dt * 3) this.smoke.add({ x: u.x, y: 1.6, z: u.y, vy: 0.6, life: 0, max: 1.5, size: 0.2, grow: 0.3, r: 0.8, g: 0.8, b: 0.78, a: 0.5 });
    }
    for (const [id, o] of this.unitObjs) if (!alive.has(id)) {
      this.world.remove(o); this.unitObjs.delete(id);
      for (let k = 0; k < 8; k++) this.smoke.add({ x: o.position.x, y: 0.3, z: o.position.z, vx: (Math.random() - 0.5), vy: 0.5, vz: (Math.random() - 0.5), life: 0, max: 1, size: 0.3, grow: 0.3, r: 0.3, g: 0.3, b: 0.3, a: 0.6 });
    }
  }

  updateFx(dt: number) {
    const g = this.g;
    let L = 0;
    const lp = this.linePos, lc = this.lineCol;
    const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, r: number, gg: number, b: number) => {
      if (L >= 6000) return;
      lp.set([x1, y1, z1, x2, y2, z2], L * 6); lc.set([r, gg, b, r, gg, b], L * 6); L++;
    };
    for (const f of g.fx) {
      const k = f.t / f.d;
      const isNew = !this.lastFx.has(f);
      if (isNew) this.lastFx.add(f);
      switch (f.k) {
        case 'bolt': {
          const x = f.x + (f.x2! - f.x) * k, z = f.y + (f.y2! - f.y) * k;
          const dx = (f.x2! - f.x), dz = (f.y2! - f.y), dd = Math.hypot(dx, dz) || 1;
          seg(x, 1.3, z, x - dx / dd * 0.6, 1.3, z - dz / dd * 0.6, 0.8, 0.6, 0.35);
          break;
        }
        case 'bullet': {
          const x = f.x + (f.x2! - f.x) * k, z = f.y + (f.y2! - f.y) * k;
          seg(x, 0.8, z, x + (f.x2! - f.x) * 0.15, 0.7, z + (f.y2! - f.y) * 0.15, 1, 0.85, 0.4);
          break;
        }
        case 'shell': case 'mortar': {
          const x = f.x + (f.x2! - f.x) * k, z = f.y + (f.y2! - f.y) * k;
          const h = (f.k === 'mortar' ? 9 : 1.2) * Math.sin(k * Math.PI) + 0.8;
          this.glowP.add({ x, y: h, z, life: 0, max: 0.05, size: f.k === 'mortar' ? 0.5 : 0.3, r: 1, g: 0.7, b: 0.3, a: 1 });
          if (f.k === 'mortar' && Math.random() < 0.5) this.smoke.add({ x, y: h, z, life: 0, max: 0.8, size: 0.2, grow: 0.3, r: 0.5, g: 0.5, b: 0.5, a: 0.4 });
          break;
        }
        case 'flame': {
          if (Math.random() < 0.7) for (let n = 0; n < 3; n++) {
            const j = Math.random();
            this.glowP.add({ x: f.x + (f.x2! - f.x) * j, y: 0.8 + Math.random() * 0.3, z: f.y + (f.y2! - f.y) * j, vx: (Math.random() - 0.5), vy: 0.8, vz: (Math.random() - 0.5), life: 0, max: 0.35, size: 0.5 + j * 0.6, r: 1, g: 0.45 + Math.random() * 0.25, b: 0.1, a: 0.85 });
          }
          break;
        }
        case 'tesla': {
          if (Math.random() < 0.8) {
            const p = f.pts!;
            for (let n = 0; n + 3 < p.length; n += 2) {
              const sx = p[n], sz = p[n + 1], ex = p[n + 2], ez = p[n + 3];
              let px = sx, pz = sz, py = n === 0 ? 2.6 : 0.6;
              for (let s2 = 1; s2 <= 5; s2++) {
                const tt = s2 / 5;
                const nx = sx + (ex - sx) * tt + (s2 < 5 ? (Math.random() - 0.5) * 0.6 : 0);
                const nz = sz + (ez - sz) * tt + (s2 < 5 ? (Math.random() - 0.5) * 0.6 : 0);
                const ny = (n === 0 ? 2.6 + (0.6 - 2.6) * tt : 0.6) + (s2 < 5 ? (Math.random() - 0.5) * 0.4 : 0);
                seg(px, py, pz, nx, ny, nz, 0.7, 0.85, 1); px = nx; py = ny; pz = nz;
              }
              if (isNew) this.glowP.add({ x: ex, y: 0.6, z: ez, life: 0, max: 0.3, size: 0.9, r: 0.6, g: 0.8, b: 1, a: 1 });
            }
          }
          break;
        }
        case 'spit': {
          const x = f.x + (f.x2! - f.x) * k, z = f.y + (f.y2! - f.y) * k;
          this.glowP.add({ x, y: 0.8 + Math.sin(k * Math.PI) * 3, z, life: 0, max: 0.08, size: 0.4, r: 0.6, g: 0.9, b: 0.25, a: 1 });
          break;
        }
        case 'boom': {
          if (isNew) {
            const n = f.n ?? 1;
            this.glowP.add({ x: f.x, y: 0.5, z: f.y, life: 0, max: 0.25, size: 2 + n * 1.2, r: 1, g: 0.65, b: 0.25, a: 1 });
            for (let i = 0; i < 6 + n * 3; i++) {
              const a = Math.random() * 6.28, v = Math.random() * 2 + 1;
              this.glowP.add({ x: f.x, y: 0.4, z: f.y, vx: Math.cos(a) * v, vy: Math.random() * 3, vz: Math.sin(a) * v, life: 0, max: 0.4, size: 0.25, r: 1, g: 0.7, b: 0.3, a: 1 });
              this.smoke.add({ x: f.x + Math.cos(a) * 0.5, y: 0.4, z: f.y + Math.sin(a) * 0.5, vx: Math.cos(a) * 0.4, vy: 0.6, vz: Math.sin(a) * 0.4, life: 0, max: 1.6, size: 0.6, grow: 0.8, r: 0.25, g: 0.23, b: 0.2, a: 0.6 });
            }
            if (n >= 2.5) this.cam.shake = Math.max(this.cam.shake, 0.25);
          }
          break;
        }
        case 'death':
          if (isNew) for (let i = 0; i < 3; i++) this.glowP.add({ x: f.x, y: 0.4, z: f.y, vx: (Math.random() - 0.5), vy: 0.6, vz: (Math.random() - 0.5), life: 0, max: 0.7, size: 0.3, r: 0.45, g: 0.75, b: 0.2, a: 0.7 });
          break;
        case 'collapse':
          if (isNew) for (let i = 0; i < 12; i++) this.smoke.add({ x: f.x + (Math.random() - 0.5) * (f.n ?? 1), y: 0.3, z: f.y + (Math.random() - 0.5) * (f.n ?? 1), vx: (Math.random() - 0.5), vy: 0.8, vz: (Math.random() - 0.5), life: 0, max: 2, size: 0.6, grow: 0.6, r: 0.4, g: 0.36, b: 0.3, a: 0.7 });
          break;
        case 'steam':
          if (isNew) for (let i = 0; i < 8; i++) this.smoke.add({ x: f.x, y: 0.4, z: f.y, vx: (Math.random() - 0.5) * 2, vy: 2, vz: (Math.random() - 0.5) * 2, life: 0, max: 1, size: 0.4, grow: 0.8, r: 0.9, g: 0.9, b: 0.88, a: 0.6 });
          break;
        case 'fire':
          if (Math.random() < 0.6) this.glowP.add({ x: f.x + (Math.random() - 0.5), y: 0.5, z: f.y + (Math.random() - 0.5), vy: 1.2, life: 0, max: 0.7, size: 0.6, r: 1, g: 0.5, b: 0.15, a: 0.9 });
          break;
        case 'scream':
          if (isNew) this.glowP.add({ x: f.x, y: 0.6, z: f.y, life: 0, max: 0.8, size: 1, grow: 8, r: 0.9, g: 1, b: 0.5, a: 0.35 });
          break;
        case 'airship': {
          if (!this.airship) {
            const a = airshipGeo();
            this.airship = new THREE.Group();
            this.airship.add(new THREE.Mesh(a.geo, this.matBody));
            if (a.glow) this.airship.add(new THREE.Mesh(a.glow, this.matGlow));
            this.world.add(this.airship);
          }
          const kk = k < 0.5 ? k * 2 : 2 - k * 2;
          const x = f.x + (f.x2! - f.x) * kk, z = f.y + (f.y2! - f.y) * kk;
          this.airship.position.set(x, 9, z);
          this.airship.rotation.y = -Math.atan2(f.y2! - f.y, f.x2! - f.x) + (k > 0.5 ? Math.PI : 0);
          this.airship.visible = true;
          if (f.t + dt >= f.d) this.airship.visible = false;
          break;
        }
      }
    }
    this.lines.geometry.setDrawRange(0, L * 2);
    (this.lines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.lines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}

function clampB(v: number) { return Math.max(0, Math.min(255, v)); }
export { C };
