// Echte Gebäudekörper (LoD2, Geoportal Berlin) mit prozeduralem Fassaden-Shader,
// Dächer und Gleisbett mit dem echten Luftbild (TrueDOP 2024), Stadtbahn-Viadukt aus bDOM/DGM1.
import * as THREE from 'three';
import type { Collision } from './collision';

export interface Lod2Meta { n: number; ni: number; vbytes: number; chunk: number; chunks: { c: [number, number]; o: [number, number]; v: number; nv: number; i: number; ni: number }[]; b: [number, number, number, number][] }
export interface RailMeta { nv: number; ni: number; seg: number[][] }
export interface AlkisB { f: number; s: string; a: string; fn: string }

export const AREA0: [number, number] = [-540, -330];
const TILE = 400, MARGIN = 40;

/** Gemeinsame Uniforms für alle Fassaden-/Bahn-Materialien. */
export const facadeUniforms = { uNight: { value: 0 }, uTime: { value: 0 } };

const MAIN = ['Kantstraße', 'Kurfürstendamm', 'Wilmersdorfer Straße', 'Joachimsthaler Straße', 'Uhlandstraße', 'Leibnizstraße', 'Savignyplatz', 'Hardenbergstraße', 'Budapester Straße', 'Tauentzienstraße', 'Bleibtreustraße', 'Knesebeckstraße', 'Fasanenstraße', 'Hardenbergplatz', 'Breitscheidplatz'];
// Berliner Putzfarben: Altbau warm gebrochen, Nachkrieg heller und kühler
const PLASTER_ALT = ['#d9c7a6', '#cdb894', '#e3d5bb', '#c9b49b', '#d6c2b0', '#bfae96', '#e6dcc8', '#c7b8a0', '#d1bea2', '#b9a58c', '#d8cdb9', '#cbbfae', '#d4b89a', '#c2b6a6'];
const PLASTER_NEU = ['#d9d6cf', '#cfcbc2', '#e3ded4', '#c6c3bc', '#d8d1c4', '#bdb9b1', '#e0dbd0', '#cac4b8', '#d5cdbf', '#b8b4ad'];
const OFFICE = ['#9aa3ab', '#b5b8b9', '#8f979e', '#c3c2bd', '#a7a9a6'];

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

const COMMON_VS = /* glsl */`
#ifdef USE_NB
attribute float aNb;
#endif
attribute vec4 aFac; attribute vec3 aCol;
varying vec4 vFac; varying vec3 vCol; varying vec3 vWP; varying vec3 vWN; varying float vNb;
`;
const COMMON_FS = /* glsl */`
uniform float uNight; uniform sampler2D uOrtho; uniform vec2 uOrthoO; uniform float uOrthoS;
varying vec4 vFac; varying vec3 vCol; varying vec3 vWP; varying vec3 vWN; varying float vNb;
float h21(vec2 p){ p = mod(p, 251.0); p = fract(p*vec2(0.1031, 0.1030) + 0.37); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vnoise(vec2 p){ p = mod(p, 1004.0); vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float gPx = 0.02;
float box(vec2 p, vec2 a, vec2 b){ vec2 s = clamp((p - a) / gPx + 0.5, 0.0, 1.0) * clamp((b - p) / gPx + 0.5, 0.0, 1.0); return s.x*s.y; }
float aa(float d, float w){ return clamp(0.5 - d / max(w, gPx), 0.0, 1.0); }
`;

/**
 * Fassade: u = Meter entlang der Wand, v = Meter über Gebäudeboden.
 * aFac: x Stil (0 Altbau, 1 Nachkrieg, 2 Büro, 3 Nebengebäude), y Seed, z Geschosshöhe, w Flags (1 Dach, 2 Laden-EG)
 */
const FACADE_FS = /* glsl */`
vec3 fCol; float fGlass; vec3 fEmit; float fRough;
void facade(){
  float style = floor(vFac.x*255.0+0.5); float seed = vFac.y; float fh = vFac.z*8.0; float flags = floor(vFac.w*255.0+0.5);
  bool roof = mod(flags, 2.0) > 0.5; bool shop = mod(floor(flags/2.0), 2.0) > 0.5;
  bool party = mod(floor(flags/4.0), 2.0) > 0.5; bool cornice = mod(floor(flags/8.0), 2.0) > 0.5;
  vec3 n = normalize(vWN);
  fGlass = 0.0; fEmit = vec3(0.0); fRough = 0.9;
  if (roof || abs(n.y) > 0.6) {
    vec2 uv = (vWP.xz - uOrthoO) / uOrthoS;
    vec3 o = texture2D(uOrtho, vec2(uv.x, 1.0 - uv.y)).rgb;
    fCol = o * 1.05; fRough = 0.85; return;
  }
  vec2 t = normalize(vec2(-n.z, n.x));
  float u = mod(dot(vWP.xz, t), 2048.0) + seed * 3.0;
  float v = vWP.y;
  gPx = max(fwidth(u), fwidth(v)) * 1.2;
  float detail = 1.0 - smoothstep(0.04, 0.16, gPx);
  vec3 plaster = vCol;
  // Putzstruktur, leichte Verschmutzung nach unten und unter Gesimsen
  float nz = vnoise(vec2(u, v) * 1.7) * 0.06 * detail + vnoise(vec2(u, v) * 0.23) * 0.08;
  plaster *= 0.93 + nz - (1.0 - smoothstep(0.0, 6.0, v)) * 0.06;
  fCol = plaster;
  if (cornice) { fCol = vCol * 1.08; fRough = 0.85; return; }
  if (party) {
    // Brandwand: fensterlos, verwittert, Spuren alter Nachbarhäuser
    vec3 bw = mix(vCol * 0.78, vec3(0.6, 0.57, 0.52), 0.4);
    float streak = vnoise(vec2(u * 0.7, v * 0.08)) * 0.18 + vnoise(vec2(u, v) * 0.35) * 0.1;
    fCol = bw * (0.88 + streak);
    float old = step(vNb + 0.3, v) * (1.0 - step(vNb + 9.0, v)) * step(0.6, h21(vec2(floor(u / 9.0), seed)));
    fCol = mix(fCol, fCol * 0.86, old * 0.6);
    return;
  }
  float gfH = style < 0.5 ? 4.4 : style < 1.5 ? 3.0 : style < 2.5 ? 4.2 : 3.2;
  if (shop) gfH = max(gfH, 4.2);
  // ---------------- Erdgeschoss
  if (v < gfH) {
    float bw = shop ? 4.6 : (style < 0.5 ? 3.4 : 3.0);
    float bi = floor(u / bw); float bu = fract(u / bw) * bw;
    float r = h21(vec2(bi, seed * 91.0));
    vec3 sockel = mix(vec3(0.42, 0.40, 0.37), plaster * 0.72, 0.35);
    fCol = v < 0.6 ? sockel : plaster * (style < 0.5 ? 0.9 : 1.0);
    if (style < 0.5) { // Bossenquader im Altbau-EG
      float q = aa(0.48 - abs(fract(v / 0.42) - 0.5), 0.01);
      fCol *= 1.0 - (1.0 - q) * 0.22 * detail;
    }
    if (shop) {
      bool door = r < 0.22;
      vec2 a = vec2(0.35, 0.45), b = vec2(bw - 0.35, gfH - 0.75);
      if (door) { a = vec2(bw * 0.5 - 0.65, 0.05); b = vec2(bw * 0.5 + 0.65, 2.6); }
      float w = box(vec2(bu, v), a, b);
      float frame = box(vec2(bu, v), a - 0.08, b + 0.08) - w;
      // Werbeband über dem Schaufenster
      float band = box(vec2(bu, v), vec2(0.2, gfH - 0.68), vec2(bw - 0.2, gfH - 0.2));
      vec3 sign = mix(vec3(0.12, 0.13, 0.15), vec3(0.55, 0.12, 0.1), step(0.5, h21(vec2(bi * 3.1, seed)))) ;
      sign = mix(sign, vec3(0.1, 0.25, 0.35), step(0.75, h21(vec2(bi, seed * 7.0))));
      fCol = mix(fCol, sign, band * 0.9);
      fCol = mix(fCol, vec3(0.16, 0.16, 0.17), frame);
      if (w > 0.5) {
        // Ladeninneres: dunkler Raum mit Auslage, Spiegelung des Straßenraums oben
        vec2 lp = vec2(bu / bw, v / gfH);
        float goods = box(vec2(fract(bu * 0.8 + r), v), vec2(0.15, 0.5), vec2(0.75, 1.0 + r * 0.6)) * detail;
        float lampRow = 1.0 - smoothstep(0.0, 0.03, abs(v - (gfH - 1.05)));
        vec3 warm = mix(vec3(0.95, 0.8, 0.6), vec3(0.75, 0.85, 1.0), step(0.7, r));
        vec3 inside = vec3(0.07, 0.065, 0.06) + goods * mix(vec3(0.5, 0.35, 0.25), vec3(0.3, 0.4, 0.5), h21(vec2(floor(bu * 0.8 + r), bi))) * 0.22 + lampRow * warm * 0.4;
        float refl = smoothstep(0.35, 1.0, lp.y);
        fCol = mix(inside, vec3(0.5, 0.56, 0.62), refl * 0.35);
        fGlass = 1.0; fRough = 0.38;
        float open = mix(1.0, step(0.55, r) * 0.85 + 0.15, uNight);
        fEmit = (inside * 0.8 + warm * 0.03) * open * mix(0.06, 0.32, uNight) * (door ? 0.6 : 1.0);
      }
      return;
    }
    // Wohnhaus-EG: Hauseingang oder Fenster
    vec2 a = vec2(bw * 0.5 - 0.55, 1.3), b = vec2(bw * 0.5 + 0.55, gfH - 0.9);
    if (r < 0.12) { a = vec2(bw * 0.5 - 0.7, 0.05); b = vec2(bw * 0.5 + 0.7, 2.9); }
    float w = box(vec2(bu, v), a, b);
    float frame = box(vec2(bu, v), a - 0.1, b + 0.1) - w;
    fCol = mix(fCol, plaster * 1.12, frame);
    if (w > 0.5) { fCol = r < 0.12 ? vec3(0.28, 0.2, 0.14) : vec3(0.1, 0.11, 0.13); fGlass = r < 0.12 ? 0.0 : 1.0; fRough = 0.35;
      fEmit = vec3(1.0, 0.78, 0.5) * step(0.6, h21(vec2(bi, seed + 3.0))) * uNight * 0.7; }
    return;
  }
  // ---------------- Obergeschosse
  float fl = floor((v - gfH) / fh); float fv = v - gfH - fl * fh;
  float bw = style < 0.5 ? 3.35 : style < 1.5 ? 2.9 : style < 2.5 ? 1.55 : 5.0;
  float bi = floor(u / bw); float bu = fract(u / bw) * bw;
  float r = h21(vec2(bi, fl + seed * 17.0));
  vec2 ww = style < 0.5 ? vec2(1.25, min(2.35, fh * 0.64)) : style < 1.5 ? vec2(1.55, 1.45) : style < 2.5 ? vec2(1.36, fh - 0.95) : vec2(1.1, 0.9);
  float sill = style < 0.5 ? 0.82 : style < 1.5 ? 0.9 : 0.55;
  vec2 a = vec2((bw - ww.x) * 0.5, sill), b = a + ww;
  vec2 p = vec2(bu, fv);
  float w = box(p, a, b);
  // Gesimse: Stockwerksband, Altbau mit Profil
  if (style < 0.5) {
    float cg = smoothstep(0.0, 0.02, 0.16 - abs(fv - 0.08));
    fCol = mix(fCol, plaster * 1.1, cg);
    fCol *= 1.0 - smoothstep(0.0, 0.05, 0.05 - abs(fv - 0.2)) * 0.25; // Schattenkante unter dem Band
    // Fensterumrahmung (Stuck) und Verdachung
    float sur = box(p, a - vec2(0.16, 0.12), b + vec2(0.16, 0.12)) - box(p, a - 0.02, b + 0.02);
    fCol = mix(fCol, plaster * 1.14, sur);
    float ped = box(p, vec2(a.x - 0.26, b.y + 0.14), vec2(b.x + 0.26, b.y + 0.32));
    fCol = mix(fCol, plaster * 1.18, ped);
    fCol *= 1.0 - box(p, vec2(a.x - 0.26, b.y + 0.1), vec2(b.x + 0.26, b.y + 0.14)) * 0.35;
    // Balkon jedes zweite Feld ab dem 1. OG (Brüstung)
    if (h21(vec2(floor(bi / 2.0), seed)) > 0.72 && fl < 3.0 && mod(bi, 2.0) < 1.0) {
      float bal = box(p, vec2(a.x - 0.35, 0.0), vec2(b.x + 0.35, 1.0));
      float bars = mix(0.6, step(0.5, fract(bu * 9.0)), detail);
      fCol = mix(fCol, vec3(0.13, 0.13, 0.14), bal * mix(0.35, 1.0, bars) * step(0.08, fv) );
    }
  } else if (style < 1.5) {
    float sb = box(p, vec2(a.x - 0.05, a.y - 0.08), vec2(b.x + 0.05, a.y));
    fCol = mix(fCol, plaster * 0.82, sb);
  } else if (style < 2.5) {
    float sp = box(p, vec2(0.0, 0.0), vec2(bw, a.y)); // Brüstungsband
    fCol = mix(fCol, plaster * 0.85, sp);
  }
  if (w > 0.5) {
    vec2 q = (p - a) / ww; // 0..1 im Fenster
    // Rahmen, Kämpfer und Mittelpfosten
    float fr = 0.06 / ww.x;
    float mull = style < 0.5 ? max(aa(abs(q.x - 0.5) - fr * 0.6, 0.01), aa(abs(q.y - 0.72) - 0.02, 0.01)) : style < 1.5 ? aa(abs(q.x - 0.5) - fr * 0.5, 0.01) : 0.0;
    float edge = 1.0 - box(q, vec2(fr), vec2(1.0 - fr, 1.0 - fr * ww.x / ww.y));
    float frame = max(edge, mull);
    // Glas: Himmel spiegelt oben, unten dunkel; Vorhänge zufällig
    float sky = smoothstep(0.0, 1.0, q.y);
    vec3 glass = mix(vec3(0.07, 0.08, 0.1), vec3(0.42, 0.5, 0.6), sky * 0.55);
    if (style > 1.5 && style < 2.5) glass = mix(vec3(0.12, 0.17, 0.2), vec3(0.45, 0.55, 0.62), sky * 0.6);
    float curtain = step(0.55, r) * (0.6 + 0.4 * mix(0.5, step(0.5, fract(q.x * 7.0)), detail));
    glass = mix(glass, vec3(0.62, 0.58, 0.52), curtain * 0.35);
    vec3 frameC = style < 0.5 ? vec3(0.86, 0.85, 0.82) : style < 1.5 ? vec3(0.9) : vec3(0.22, 0.23, 0.25);
    // Laibung: Schatten oben/links (Fenster sitzt in der Wand)
    float reveal = (1.0 - smoothstep(0.0, 0.1, 1.0 - q.y)) * 0.6 + (1.0 - smoothstep(0.0, 0.05, q.x)) * 0.4;
    fCol = mix(glass * (1.0 - reveal * 0.6), frameC, frame);
    fGlass = 1.0 - frame; fRough = mix(0.3, 0.6, frame);
    // Licht in Wohnungen nachts (pro Fenster zufällig), Büros heller/kühler
    float on = step(0.5, h21(vec2(bi * 1.7 + fl, seed * 5.0))) * step(0.35, h21(vec2(bi + seed, fl * 2.3)));
    vec3 lamp = style > 1.5 && style < 2.5 ? vec3(0.85, 0.9, 1.0) : mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.85, 0.62), h21(vec2(bi, fl)));
    fEmit = lamp * on * (1.0 - frame) * uNight * (0.55 + 0.45 * curtain);
  }
}
`;

function patch(m: THREE.MeshStandardMaterial, extraFs: string, body: string) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, facadeUniforms, (m as any).userData.uniforms ?? {});
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON_VS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvFac = aFac; vCol = aCol;\n#ifdef USE_NB\nvNb = aNb;\n#else\nvNb = 0.0;\n#endif\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON_FS + extraFs)
      .replace('#include <map_fragment>', body)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fEmit;');
  };
  m.customProgramCacheKey = () => 'lod2facade' + extraFs.length;
  if (extraFs === FACADE_FS) m.defines = { USE_NB: '' };
}

function orthoTex(url: string, aniso: number) {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Binärdaten laden: direkt als .bin oder (gehostete Version) als Base64-Text .bin.txt. */
export async function loadBin(url: string): Promise<ArrayBuffer> {
  try {
    const r = await fetch(url);
    const ct = r.headers.get('content-type') ?? '';
    if (r.ok && !ct.includes('html')) return await r.arrayBuffer();
  } catch { /* Fallback unten */ }
  const r = await fetch(url + '.txt');
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const bin = atob((await r.text()).trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** LoD2-Gebäude: eine Geometrie pro 400-m-Kachel, jede mit ihrer Luftbildkachel für die Dächer. */
export function buildLod2(group: THREE.Group, meta: Lod2Meta, buf: ArrayBuffer, alkis: AlkisB[], quality: 'low' | 'high', aniso: number, hide = new Set<number>()) {
  // Gebäudeattribute
  const nb = meta.b.length;
  const fac = new Uint8Array(nb * 4), col = new Uint8Array(nb * 3);
  for (let i = 0; i < nb; i++) {
    const [ai, hdm, rt] = meta.b[i];
    const A = ai >= 0 ? alkis[ai] : undefined;
    const h = hdm / 10;
    const floors = Math.max(1, A?.f ?? Math.round(h / 3.2));
    const flat = rt === 1000;
    const eaves = flat ? h : Math.max(3, h - Math.min(6, h * 0.22));
    const hs = hash(`${ai}:${i}:${A?.a ?? ''}`);
    let style: number;
    const s = A?.s ?? 'res';
    if (s === 'office' || s === 'store' || s === 'hotel' && floors > 7) style = 2;
    else if (s === 'garage' || s === 'parking' || s === 'low' || floors <= 1) style = 3;
    else {
      const fh = floors > 1 ? (eaves - 4.4) / (floors - 1) : 3.4;
      style = fh > 3.15 ? 0 : 1; // hohe Geschosse = Gründerzeit-Altbau
    }
    const gf = style === 0 ? 4.4 : style === 1 ? 3.0 : style === 2 ? 4.2 : 3.2;
    let fh = floors > 1 ? (eaves - gf) / (floors - 1) : 3.2;
    fh = Math.max(2.7, Math.min(style === 0 ? 4.4 : 3.9, fh));
    const onMain = MAIN.some(m => A?.a?.includes(m));
    const shop = s === 'mixed' || s === 'store' || s === 'hotel' || (onMain && (s === 'res' || s === 'office')) ;
    fac[i * 4] = style; fac[i * 4 + 1] = hs & 255; fac[i * 4 + 2] = Math.round(fh / 8 * 255); fac[i * 4 + 3] = (shop ? 2 : 0);
    const pal = style === 0 ? PLASTER_ALT : style === 2 ? OFFICE : PLASTER_NEU;
    const c = new THREE.Color(pal[(hs >>> 8) % pal.length]);
    col[i * 3] = c.r * 255; col[i * 3 + 1] = c.g * 255; col[i * 3 + 2] = c.b * 255;
  }
  const V = new DataView(buf);
  const idxAll = new Uint32Array(buf, meta.vbytes, meta.ni);
  const meshes: THREE.Mesh[] = [];
  for (const ch of meta.chunks) {
    const n = ch.nv;
    const pos = new Float32Array(n * 3), nrm = new Int8Array(n * 3), fa = new Uint8Array(n * 4), co = new Uint8Array(n * 3), nb = new Float32Array(n);
    const hidden = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const off = (ch.v + k) * 14;
      pos[k * 3] = ch.o[0] + V.getInt16(off, true) / 10;
      pos[k * 3 + 1] = V.getInt16(off + 2, true) / 10;
      pos[k * 3 + 2] = ch.o[1] + V.getInt16(off + 4, true) / 10;
      const b = V.getUint16(off + 6, true);
      if (hide.has(meta.b[b][0])) hidden[k] = 1;
      nrm[k * 3] = V.getInt8(off + 8); nrm[k * 3 + 1] = V.getInt8(off + 9); nrm[k * 3 + 2] = V.getInt8(off + 10);
      const fl = V.getInt8(off + 11);
      nb[k] = V.getUint16(off + 12, true) / 10;
      fa[k * 4] = fac[b * 4]; fa[k * 4 + 1] = fac[b * 4 + 1]; fa[k * 4 + 2] = fac[b * 4 + 2];
      fa[k * 4 + 3] = fac[b * 4 + 3] | (fl & 1) | ((fl & 2) ? 4 : 0) | ((fl & 4) ? 8 : 0);
      co[k * 3] = col[b * 3]; co[k * 3 + 1] = col[b * 3 + 1]; co[k * 3 + 2] = col[b * 3 + 2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
    g.setAttribute('aFac', new THREE.BufferAttribute(fa, 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(co, 3, true));
    g.setAttribute('aNb', new THREE.BufferAttribute(nb, 1));
    let ix = idxAll.slice(ch.i, ch.i + ch.ni);
    if (hide.size) { const keep: number[] = []; for (let t = 0; t < ix.length; t += 3) if (!hidden[ix[t]]) keep.push(ix[t], ix[t + 1], ix[t + 2]); ix = new Uint32Array(keep); }
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    const [cx, cz] = ch.c;
    const ox = AREA0[0] + cx * TILE - MARGIN, oz = AREA0[1] + cz * TILE - MARGIN;
    const inRange = cx >= 0 && cx < 8 && cz >= 0 && cz < 4;
    (m as any).userData.uniforms = { uOrtho: { value: inRange ? orthoTex(`world/ortho/o_${cx}_${cz}.jpg`, aniso) : null }, uOrthoO: { value: new THREE.Vector2(ox, oz) }, uOrthoS: { value: TILE + 2 * MARGIN } };
    if (!inRange) (m as any).userData.uniforms.uOrtho.value = new THREE.DataTexture(new Uint8Array([120, 110, 100, 255]), 1, 1);
    patch(m, FACADE_FS, 'facade(); diffuseColor.rgb *= fCol;');
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

const RAIL_FS = /* glsl */`
vec3 fCol; float fGlass; vec3 fEmit; float fRough;
void rail(){
  float kind = floor(vFac.w*255.0+0.5);
  vec3 n = normalize(vWN);
  fEmit = vec3(0.0); fRough = 0.9; fGlass = 0.0;
  if (kind < 0.5) { // Gleisbett aus dem Luftbild
    vec2 uv = (vWP.xz - uOrthoO) / uOrthoS;
    fCol = texture2D(uOrtho, vec2(uv.x, 1.0 - uv.y)).rgb * 1.08; fRough = 0.95; return;
  }
  vec2 t = normalize(vec2(-n.z, n.x));
  float u = dot(vWP.xz, t); float v = vWP.y;
  gPx = max(fwidth(u), fwidth(v)) * 1.2;
  float detail = 1.0 - smoothstep(0.02, 0.08, gPx);
  bool concrete = vWP.x < 400.0; // Charlottenburg: Betonbrücken (Lewishamstraße, Wilmersdorfer Str.)
  if (kind > 2.5) { // Brückenunterseite, bei Beton mit Lampenreihen
    if (concrete) {
      vec2 q = vWP.xz;
      float lampRow = aa(abs(fract(q.x / 3.0) - 0.5) - 0.06, 0.02) * aa(abs(fract(q.y / 6.0) - 0.5) - 0.03, 0.02);
      fCol = mix(vec3(0.34, 0.34, 0.33), vec3(1.0), lampRow);
      fEmit = vec3(1.0, 0.85, 0.6) * lampRow * (0.6 + 0.8 * uNight);
      return;
    }
    fCol = vec3(0.16, 0.19, 0.18); return;
  }
  if (kind > 1.5 && concrete) { // Betonüberbau: Fertigteilplatten mit Fugen, Gesims oben
    float joint = aa(abs(fract(u / 2.6) - 0.5) - 0.48, 0.015);
    float cap = step(v, 1.4) < 0.5 ? 0.0 : 0.0;
    fCol = vec3(0.62, 0.61, 0.58) * (0.85 + vnoise(vec2(u * 0.8, v * 3.0)) * 0.2) * (1.0 - joint * 0.35);
    // Schmutzfahnen und Graffiti-Reste
    fCol *= 1.0 - 0.18 * smoothstep(0.4, 1.0, vnoise(vec2(u * 0.15, 3.0))) * smoothstep(0.0, 0.8, fract(v));
    fRough = 0.85; return;
  }
  if (kind > 1.5) { // Stahlbrücke: Träger mit Nieten-/Pfostenraster
    float post = aa(abs(fract(u / 2.2) - 0.5) - 0.44, 0.02);
    fCol = mix(vec3(0.2, 0.3, 0.27), vec3(0.15, 0.22, 0.2), post);
    fCol *= 0.9 + vnoise(vec2(u, v) * 3.0) * 0.15; fRough = 0.55; return;
  }
  // Viadukt: Klinker mit Rundbögen (Stadtbahnbögen), Bögen alle 8 m
  float bu = fract(u / 8.0) * 8.0;
  float ht = max(v, 0.0);
  vec2 bc = vec2(4.0, 3.6);
  float rr = length(vec2(bu, ht) - bc);
  bool arch = (bu > 1.0 && bu < 7.0 && (ht < bc.y || rr < 3.0));
  float brickRow = floor(ht / 0.075);
  vec2 bp = vec2(u / 0.25 + mod(brickRow, 2.0) * 0.5, ht / 0.075);
  float mortar = max(aa(abs(fract(bp.x) - 0.5) - 0.46, 0.02), aa(abs(fract(bp.y) - 0.5) - 0.42, 0.04));
  vec3 brick = mix(vec3(0.55, 0.27, 0.18), vec3(0.42, 0.2, 0.14), h21(floor(bp)));
  brick = mix(brick, vec3(0.62, 0.58, 0.52), mortar * 0.6 * detail + 0.12 * (1.0 - detail));
  brick = mix(brick, vec3(0.5, 0.25, 0.17), 1.0 - detail);
  fCol = brick * (0.85 + vnoise(vec2(u, v) * 0.5) * 0.25);
  if (arch) {
    // Bogenöffnung: Ladenfront oder vermauerter Bogen
    float r = h21(vec2(floor(u / 8.0), 3.0));
    bool shop = r > 0.35;
    float ring = aa(abs(rr - 3.0) - 0.25, 0.03) * step(bc.y, ht);
    if (shop) {
      vec3 glass = mix(vec3(0.08, 0.09, 0.1), vec3(0.38, 0.44, 0.5), smoothstep(0.0, 5.0, ht) * 0.5);
      float mull = aa(abs(fract(bu / 1.5) - 0.5) - 0.47, 0.02);
      fCol = mix(glass, vec3(0.15), mull);
      fGlass = 1.0; fRough = 0.38;
      fEmit = vec3(1.0, 0.8, 0.55) * (0.4 + 0.6 * uNight) * (1.0 - mull) * step(ht, 3.2) * (0.3 + 0.7 * step(0.6, r));
    } else {
      fCol = brick * 0.7;
    }
    fCol = mix(fCol, vec3(0.5, 0.26, 0.17), ring);
  }
}
`;

/** Stadtbahn: Viadukt, Brücken, Gleisbett (Luftbild). Kollision der massiven Teile. */
export function buildRail(group: THREE.Group, meta: RailMeta, buf: ArrayBuffer, collision: Collision, aniso: number, hi?: { hi: [number, number][]; hiSize: number; hiMargin: number }): THREE.Mesh[] {
  const railMeshes: THREE.Mesh[] = [];
  const hiSet = new Set((hi?.hi ?? []).map(t => t.join(',')));
  const V = new DataView(buf);
  const n = meta.nv;
  const pos = new Float32Array(n * 3), nrm = new Int8Array(n * 3), fa = new Uint8Array(n * 4), co = new Uint8Array(n * 3);
  for (let k = 0; k < n; k++) {
    const off = k * 16;
    pos[k * 3] = V.getFloat32(off, true); pos[k * 3 + 1] = V.getFloat32(off + 4, true); pos[k * 3 + 2] = V.getFloat32(off + 8, true);
    nrm[k * 3] = V.getInt8(off + 12); nrm[k * 3 + 1] = V.getInt8(off + 13); nrm[k * 3 + 2] = V.getInt8(off + 14);
    fa[k * 4 + 3] = V.getInt8(off + 15);
  }
  const idx = new Uint32Array(buf, n * 16, meta.ni);
  // Dreiecke nach Luftbildkachel gruppieren
  const by = new Map<string, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    const cx = Math.floor((pos[a * 3] - AREA0[0]) / TILE), cz = Math.floor((pos[a * 3 + 2] - AREA0[1]) / TILE);
    const k = `${cx},${cz}`;
    let l = by.get(k); if (!l) by.set(k, (l = []));
    l.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
  g.setAttribute('aFac', new THREE.BufferAttribute(fa, 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(co, 3, true));
  for (const [k, l] of by) {
    const [cx, cz] = k.split(',').map(Number);
    const gi = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'aFac', 'aCol']) gi.setAttribute(name, g.getAttribute(name));
    gi.setIndex(l);
    gi.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const ok = cx >= 0 && cx < 8 && cz >= 0 && cz < 4;
    // Gleise: hochaufgelöstes Luftbild (0,2 m) entlang der Trasse, sonst die normale Kachel
    const useHi = hi && hiSet.has(k);
    const mg = useHi ? hi!.hiMargin : MARGIN, sz = useHi ? hi!.hiSize : TILE + 2 * MARGIN;
    (m as any).userData.uniforms = { uOrtho: { value: ok ? orthoTex(`world/ortho/${useHi ? 'r' : 'o'}_${cx}_${cz}.jpg`, aniso) : new THREE.DataTexture(new Uint8Array([110, 100, 90, 255]), 1, 1) }, uOrthoO: { value: new THREE.Vector2(AREA0[0] + cx * TILE - mg, AREA0[1] + cz * TILE - mg) }, uOrthoS: { value: sz } };
    patch(m, RAIL_FS, 'rail(); diffuseColor.rgb *= fCol;');
    m.customProgramCacheKey = () => 'rail';
    const mesh = new THREE.Mesh(gi, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    railMeshes.push(mesh);
  }
  for (const s of meta.seg) collision.addSegment(s[0], s[1], s[2], s[3]);
  return railMeshes;
}

/** Bodentextur aus dem Luftbild für Höfe und Freiflächen (unter den Straßenebenen). */
export function orthoGround(aniso: number) {
  const t = orthoTex('world/ortho/all.jpg', aniso);
  return t;
}
