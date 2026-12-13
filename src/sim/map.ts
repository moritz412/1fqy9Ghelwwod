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
export function generateMap(size: number, seed: number): MapData {
  const rng = new RNG(seed);
  const n1 = makeNoise(seed), n2 = makeNoise(seed + 17), n3 = makeNoise(seed + 91), n4 = makeNoise(seed + 333);
  const tiles = new Uint8Array(size * size);
  const height = new Float32Array(size * size);
  const c = size / 2;
  const sc = 128 / size; // Strukturgröße unabhängig von Kartengröße

  // Fluss: geschwungene Linie quer über die Karte, nicht durch die Mitte
  const riverSide = rng.chance(0.5) ? 1 : -1;
  const riverOff = riverSide * rng.range(22, 34) * (size / 192);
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
  // Ufer-Wiese um Wasser in Startnähe (Brunnen/Fischer)
  return { size, tiles, height, seed, ruins };
}

export function tileAt(m: MapData, x: number, y: number) {
  if (x < 0 || y < 0 || x >= m.size || y >= m.size) return T.CLIFF;
  return m.tiles[y * m.size + x];
}
