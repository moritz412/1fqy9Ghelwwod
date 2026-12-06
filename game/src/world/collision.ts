// 2D-Kollision in der Ebene (x/z): Wandsegmente und runde Hindernisse in einem Raster.

const CELL = 8;

export class Collision {
  private segs: number[] = []; // x1,z1,x2,z2
  private circles: number[] = []; // x,z,r
  private segGrid = new Map<number, number[]>();
  private circGrid = new Map<number, number[]>();

  private key(cx: number, cz: number) { return (cx + 4096) * 8192 + (cz + 4096); }

  addSegment(x1: number, z1: number, x2: number, z2: number) {
    const i = this.segs.length / 4;
    this.segs.push(x1, z1, x2, z2);
    const len = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.ceil(len / (CELL / 2)));
    const seen = new Set<number>();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const k = this.key(Math.floor((x1 + (x2 - x1) * t) / CELL), Math.floor((z1 + (z2 - z1) * t) / CELL));
      if (seen.has(k)) continue;
      seen.add(k);
      let a = this.segGrid.get(k);
      if (!a) this.segGrid.set(k, (a = []));
      a.push(i);
    }
  }

  addRing(flat: number[], scale = 0.1) {
    const n = flat.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.addSegment(flat[i * 2] * scale, flat[i * 2 + 1] * scale, flat[j * 2] * scale, flat[j * 2 + 1] * scale);
    }
  }

  addCircle(x: number, z: number, r: number) {
    const i = this.circles.length / 3;
    this.circles.push(x, z, r);
    const k = this.key(Math.floor(x / CELL), Math.floor(z / CELL));
    let a = this.circGrid.get(k);
    if (!a) this.circGrid.set(k, (a = []));
    a.push(i);
  }

  /** Verschiebt einen Kreis (Spieler) aus allen Hindernissen heraus. Gibt korrigierte Position zurück. */
  resolve(x: number, z: number, r: number): [number, number] {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const k = this.key(cx + dx, cz + dz);
        for (const i of this.segGrid.get(k) ?? []) {
          const x1 = this.segs[i * 4], z1 = this.segs[i * 4 + 1], x2 = this.segs[i * 4 + 2], z2 = this.segs[i * 4 + 3];
          const vx = x2 - x1, vz = z2 - z1;
          const L2 = vx * vx + vz * vz || 1e-9;
          let t = ((x - x1) * vx + (z - z1) * vz) / L2;
          t = Math.max(0, Math.min(1, t));
          const px = x1 + vx * t, pz = z1 + vz * t;
          const ddx = x - px, ddz = z - pz;
          const d = Math.hypot(ddx, ddz);
          if (d < r && d > 1e-6) { x = px + (ddx / d) * r; z = pz + (ddz / d) * r; moved = true; }
        }
        for (const i of this.circGrid.get(k) ?? []) {
          const ox = this.circles[i * 3], oz = this.circles[i * 3 + 1], rr = this.circles[i * 3 + 2] + r;
          const ddx = x - ox, ddz = z - oz, d = Math.hypot(ddx, ddz);
          if (d < rr && d > 1e-6) { x = ox + (ddx / d) * rr; z = oz + (ddz / d) * rr; moved = true; }
        }
      }
      if (!moved) break;
    }
    return [x, z];
  }

  /** Erster Schnitt der Strecke a→b mit einer Wand (0..1) oder 1, falls frei. Für die Kamera. */
  raycast(ax: number, az: number, bx: number, bz: number): number {
    let best = 1;
    const minx = Math.floor(Math.min(ax, bx) / CELL), maxx = Math.floor(Math.max(ax, bx) / CELL);
    const minz = Math.floor(Math.min(az, bz) / CELL), maxz = Math.floor(Math.max(az, bz) / CELL);
    const rx = bx - ax, rz = bz - az;
    for (let cx = minx; cx <= maxx; cx++) for (let cz = minz; cz <= maxz; cz++) {
      for (const i of this.segGrid.get(this.key(cx, cz)) ?? []) {
        const x1 = this.segs[i * 4], z1 = this.segs[i * 4 + 1];
        const sx = this.segs[i * 4 + 2] - x1, sz = this.segs[i * 4 + 3] - z1;
        const den = rx * sz - rz * sx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((x1 - ax) * sz - (z1 - az) * sx) / den;
        const u = ((x1 - ax) * rz - (z1 - az) * rx) / den;
        if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
    return best;
  }

  /** Nächstes Wandsegment zu einem Punkt (für Türen an Gebäudeeingängen). */
  nearestWall(x: number, z: number, maxD = 3): { px: number; pz: number; nx: number; nz: number; d: number } | null {
    let best: { px: number; pz: number; nx: number; nz: number; d: number } | null = null;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const i of this.segGrid.get(this.key(cx + dx, cz + dz)) ?? []) {
        const x1 = this.segs[i * 4], z1 = this.segs[i * 4 + 1], x2 = this.segs[i * 4 + 2], z2 = this.segs[i * 4 + 3];
        const vx = x2 - x1, vz = z2 - z1, L = Math.hypot(vx, vz);
        if (L < 0.8) continue;
        let t = ((x - x1) * vx + (z - z1) * vz) / (L * L);
        t = Math.max(0.05, Math.min(0.95, t));
        const px = x1 + vx * t, pz = z1 + vz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < maxD && (!best || d < best.d)) {
          let nx = -vz / L, nz = vx / L;
          if ((x - px) * nx + (z - pz) * nz < 0) { nx = -nx; nz = -nz; }
          best = { px, pz, nx, nz, d };
        }
      }
    }
    return best;
  }

  clear() {
    this.segs = []; this.circles = []; this.segGrid.clear(); this.circGrid.clear();
  }
}
