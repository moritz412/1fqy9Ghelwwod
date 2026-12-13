import { T } from '../data/defs';
import { RNG, makeNoise } from './rng';

export interface MapData {
  size: number;
  tiles: Uint8Array;
  height: Float32Array; // nur optisch
  seed: number;
  ruins: { x: number; y: number; looted: boolean }[];
}

/** Erzeugt eine Karte der Ödmark. Mitte ist der Landeplatz. */
export function generateMap(size: number, seed: number, style = ''): MapData {
  const rng = new RNG(seed);
  const n1 = makeNoise(seed), n2 = makeNoise(seed + 17), n3 = makeNoise(seed + 91), n4 = makeNoise(seed + 333);
  const tiles = new Uint8Array(size * size);
  const height = new Float32Array(size * size);
  const c = size / 2;
  const sc = 128 / size; // Strukturgröße unabhängig von Kartengröße

  // Fluss: geschwungene Linie quer über die Karte, nicht durch die Mitte
  const riverSide = rng.chance(0.5) ? 1 : -1;
  const riverOff = style === 'bruecke' ? riverSide * 13 : riverSide * rng.range(22, 34) * (size / 192);
  const riverAmp = rng.range(6, 14);
  const riverFreq = rng.range(0.02, 0.04);
  const vertical = rng.chance(0.5);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = x - c, dy = y - c;
      const dc = Math.hypot(dx, dy);
      const forest = n1(x * 0.06 * sc + 3, y * 0.06 * sc + 7, 4);
      const rock = n2(x * 0.08 * sc, y * 0.08 * sc, 3);
      const wet = n3(x * 0.05 * sc, y * 0.05 * sc, 3);
      height[i] = (n4(x * 0.03, y * 0.03, 3) - 0.5) * 1.2;
      let t: number = T.GRASS;
      if (n4(x * 0.11, y * 0.11, 2) > 0.62) t = T.DIRT;
      if (forest > 0.56) t = T.FOREST;
      if (rock > 0.68) t = T.ROCK;
      if (wet > 0.74) t = T.WATER;
      // Fluss
      const along = vertical ? y : x, across = vertical ? x - c : y - c;
      const rc = riverOff + Math.sin(along * riverFreq + seed) * riverAmp + Math.sin(along * riverFreq * 2.7) * riverAmp * 0.3;
      const rw = 1.8 + n3(along * 0.05, 1) * 2.2;
      if (Math.abs(across - rc) < rw) t = T.WATER;
      // Klippen am Kartenrand für Struktur
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      if (edge < 2) t = T.ROCK;
      // Landeplatz frei halten
      if (dc < 9) t = dc < 6 ? T.DIRT : T.GRASS;
      tiles[i] = t;
    }
  }

  // Ressourcen-Vorkommen: Kohle nahe dem Start, Eisen mittel, Ruinen fern
  const stamp = (cx: number, cy: number, r: number, t: number, prob = 0.9) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 2 || y < 2 || x >= size - 2 || y >= size - 2) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r && rng.chance(prob * (1 - d / (r + 1)) + 0.25)) {
          const i = y * size + x;
          if (tiles[i] !== T.WATER) tiles[i] = t;
        }
      }
  };
  const ringPoint = (rMin: number, rMax: number) => {
    for (let k = 0; k < 200; k++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(rMin, rMax);
      const x = Math.round(c + Math.cos(a) * r), y = Math.round(c + Math.sin(a) * r);
      if (x > 6 && y > 6 && x < size - 6 && y < size - 6 && tiles[y * size + x] !== T.WATER) return { x, y };
    }
    return { x: Math.round(c + rMin), y: Math.round(c) };
  };
  const s = size / 192;
  // Garantierte Startressourcen
  { const p = ringPoint(11, 15); stamp(p.x, p.y, 2.2, T.COAL); }
  { const p = ringPoint(12, 17); stamp(p.x, p.y, 4.5, T.FOREST, 1); }
  { const p = ringPoint(12, 17); stamp(p.x, p.y, 3, T.ROCK, 1); }
  { const p = ringPoint(14, 20); stamp(p.x, p.y, 2.5, T.WATER, 1); }
  for (let k = 0; k < Math.round(5 * s * s); k++) { const p = ringPoint(20, size * 0.45); stamp(p.x, p.y, rng.range(2, 3.5), T.COAL); }
  { const p = ringPoint(18, 26); stamp(p.x, p.y, 2.5, T.IRON); }
  for (let k = 0; k < Math.round(5 * s * s); k++) { const p = ringPoint(26, size * 0.46); stamp(p.x, p.y, rng.range(2, 3.2), T.IRON); }
  const ruins: MapData['ruins'] = [];
  for (let k = 0; k < Math.round(7 * s * s); k++) {
    const p = ringPoint(size * 0.22, size * 0.46);
    stamp(p.x, p.y, rng.range(2.5, 4), T.RUINS, 0.8);
    ruins.push({ x: p.x, y: p.y, looted: false });
  }
  // ---------- Kartenstile der Kampagne ----------
  const set = (x: number, y: number, t: number) => { if (x >= 2 && y >= 2 && x < size - 2 && y < size - 2) tiles[y * size + x] = t; };
  if (style === 'plateau') {
    // Klippenring mit vier Rampen: natürliche Engpässe
    const R = size * 0.27;
    const ramps = [0, 1, 2, 3].map(k => k * Math.PI / 2 + rng.range(-0.5, 0.5));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d < R - 1.2 || d > R + 1.8) continue;
      const a = Math.atan2(y - c, x - c);
      const onRamp = ramps.some(r => Math.abs(Math.atan2(Math.sin(a - r), Math.cos(a - r))) * d < 2.6);
      set(x, y, onRamp ? T.DIRT : T.CLIFF);
    }
  }
  if (style === 'kohletal') {
    // Tal mit Klippenwänden, weite Kohleflöze, wenig Wasser
    const vert = rng.chance(0.5);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const across = vert ? x - c : y - c, along = vert ? y : x;
      const wall = size * 0.2 + Math.sin(along * 0.05 + seed) * 4;
      const gap = Math.sin(along * 0.09 + seed * 0.3) > 0.82;
      if (Math.abs(Math.abs(across) - wall) < 1.6 && !gap) set(x, y, T.CLIFF);
      const i = y * size + x;
    }
    for (let k = 0; k < Math.round(8 * s * s); k++) { const p = ringPoint(14, size * 0.3); stamp(p.x, p.y, rng.range(2.5, 4), T.COAL); }
  }
  if (style === 'bruecke') {
    // Furten über den Fluss
    for (let k = 0; k < 3; k++) {
      const along = Math.round(c + (k - 1) * size * 0.3);
      for (let a = -2; a <= 2; a++) for (let off = -12; off <= 12; off++) {
        const rc = riverOff + Math.sin((along + a) * riverFreq + seed) * riverAmp + Math.sin((along + a) * riverFreq * 2.7) * riverAmp * 0.3;
        const acr = Math.round(c + rc + off * 0.5);
        const [x, y] = vertical ? [acr, along + a] : [along + a, acr];
        if (tiles[y * size + x] === T.WATER) set(x, y, T.DIRT);
      }
    }
  }
  if (style === 'stadt') {
    // Straßenraster und viele Ruinen voller Aetherit
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d < 18) continue;
      if ((x % 16 === 0 || y % 16 === 0) && tiles[y * size + x] !== T.WATER) set(x, y, T.DIRT);
    }
    for (let k = 0; k < Math.round(10 * s * s); k++) {
      const p = ringPoint(size * 0.14, size * 0.46);
      stamp(p.x, p.y, rng.range(2.5, 4.5), T.RUINS, 0.85);
      ruins.push({ x: p.x, y: p.y, looted: false });
    }
  }
  if (style) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (Math.hypot(x - c, y - c) < 9) tiles[y * size + x] = Math.hypot(x - c, y - c) < 6 ? T.DIRT : T.GRASS;
  return { size, tiles, height, seed, ruins };
}

export function tileAt(m: MapData, x: number, y: number) {
  if (x < 0 || y < 0 || x >= m.size || y >= m.size) return T.CLIFF;
  return m.tiles[y * m.size + x];
}
