// Passanten (NPC-Stufe C): laufen auf Gehwegpfaden, Dichte nach Uhrzeit, weichen dem Spieler aus.
import { randomLook, type Look, type Pose } from '../world/humans';

interface Path { pts: number[]; cum: number[]; len: number; cx: number; cz: number }
export interface Ped { path: number; s: number; dir: 1 | -1; speed: number; lat: number; look: Look; pose: Pose; alive: boolean; pause: number; barkCd: number }

/** Relative Fußgängerdichte nach Stunde (0–24), grob nach Berliner Innenstadt-Tagesgang. */
export function pedDensity(hour: number, weekday: number): number {
  const curve = [0.12, 0.08, 0.06, 0.05, 0.05, 0.08, 0.2, 0.45, 0.7, 0.62, 0.6, 0.7, 0.85, 0.85, 0.75, 0.75, 0.82, 0.95, 1.0, 0.9, 0.75, 0.55, 0.4, 0.22, 0.12];
  const h = Math.floor(hour) % 24, f = hour - Math.floor(hour);
  let d = curve[h] * (1 - f) + curve[h + 1] * f;
  if (weekday === 0) d *= hour < 11 ? 0.5 : 0.85; // Sonntag
  if (weekday === 6 && hour > 21) d *= 1.3; // Samstagnacht
  return Math.min(1, d);
}

export class Pedestrians {
  paths: Path[] = [];
  peds: Ped[] = [];
  private rnd: () => number;
  constructor(raw: number[][], private max: number, private heightAt: (x: number, z: number) => number, seed = 11) {
    let s = seed;
    this.rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (const r of raw) {
      const pts = r.map(v => v * 0.1);
      const cum = [0];
      for (let k = 2; k < pts.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]));
      const n = pts.length / 2;
      this.paths.push({ pts, cum, len: cum[cum.length - 1], cx: pts[Math.floor(n / 2) * 2], cz: pts[Math.floor(n / 2) * 2 + 1] });
    }
  }

  private at(p: Path, s: number): [number, number, number, number] {
    let k = 0;
    while (k < p.cum.length - 2 && p.cum[k + 1] < s) k++;
    const t = Math.max(0, Math.min(1, (s - p.cum[k]) / ((p.cum[k + 1] - p.cum[k]) || 1)));
    const x1 = p.pts[k * 2], z1 = p.pts[k * 2 + 1], x2 = p.pts[k * 2 + 2], z2 = p.pts[k * 2 + 3];
    const L = Math.hypot(x2 - x1, z2 - z1) || 1;
    return [x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, (x2 - x1) / L, (z2 - z1) / L];
  }

  private spawn(px: number, pz: number, minD: number, maxD: number) {
    for (let a = 0; a < 20; a++) {
      const i = Math.floor(this.rnd() * this.paths.length);
      const p = this.paths[i];
      const d = Math.hypot(p.cx - px, p.cz - pz);
      if (d < minD || d > maxD) continue;
      const ped: Ped = {
        path: i, s: this.rnd() * p.len, dir: this.rnd() < 0.5 ? 1 : -1, speed: 1.15 + this.rnd() * 0.45, lat: (this.rnd() - 0.5) * 1.6,
        look: randomLook(this.rnd), pose: { x: 0, y: 0, z: 0, heading: 0, phase: this.rnd() * 6, speed: 0, mode: 'walk' }, alive: true, pause: 0, barkCd: 0,
      };
      const free = this.peds.findIndex(q => !q.alive);
      if (free >= 0) this.peds[free] = ped; else this.peds.push(ped);
      return;
    }
  }

  /** Rückgabe: Passant, der den Spieler gerade angesprochen/angerempelt hat (für einen Zuruf). */
  update(dt: number, px: number, pz: number, density: number, playerOutside: boolean): Ped | null {
    let bumped: Ped | null = null;
    const target = playerOutside ? Math.round(this.max * density) : 0;
    for (const q of this.peds) if (q.alive && Math.hypot(q.pose.x - px, q.pose.z - pz) > 140) q.alive = false;
    let n = this.peds.filter(q => q.alive).length;
    let k = 0;
    while (n < target && k++ < 6) { this.spawn(px, pz, this.peds.length < 3 ? 4 : 22, 110); n = this.peds.filter(q => q.alive).length; }
    if (n > target + 3) { const far = this.peds.filter(q => q.alive).sort((a, b) => Math.hypot(b.pose.x - px, b.pose.z - pz) - Math.hypot(a.pose.x - px, a.pose.z - pz))[0]; if (far) far.alive = false; }

    for (const q of this.peds) {
      if (!q.alive) continue;
      const p = this.paths[q.path];
      q.barkCd = Math.max(0, q.barkCd - dt);
      if (q.pause > 0) { q.pause -= dt; q.pose.mode = 'idle'; q.pose.speed = 0; q.pose.phase += dt * 3; continue; }
      // Ausweichen vor dem Spieler
      const [bx, bz, tx, tz] = this.at(p, q.s);
      const fx = tx * q.dir, fz = tz * q.dir;
      const rx = px - q.pose.x, rz = pz - q.pose.z;
      const ahead = rx * fx + rz * fz, side = -rx * fz + rz * fx;
      let speed = q.speed;
      if (ahead > 0 && ahead < 2.5 && Math.abs(side) < 1.0) {
        q.lat += (side > 0 ? -1 : 1) * dt * 1.8;
        q.lat = Math.max(-1.6, Math.min(1.6, q.lat));
        if (ahead < 0.9) { speed = 0; if (q.barkCd === 0) { bumped = q; q.barkCd = 12; } }
      }
      q.s += speed * dt * q.dir;
      if (q.s > p.len || q.s < 0) {
        q.dir = (q.dir * -1) as 1 | -1;
        q.s = Math.max(0, Math.min(p.len, q.s));
        if (this.rnd() < 0.35) q.pause = 2 + this.rnd() * 6;
      } else if (this.rnd() < dt * 0.01) q.pause = 2 + this.rnd() * 5;
      const x = bx - tz * q.lat, z = bz + tx * q.lat;
      q.pose.x = x; q.pose.z = z;
      q.pose.y = this.heightAt(x, z);
      const h = Math.atan2(fx, fz);
      let dh = h - q.pose.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      q.pose.heading += dh * Math.min(1, dt * 5);
      q.pose.speed = speed;
      q.pose.mode = speed > 0 ? 'walk' : 'idle';
      q.pose.phase += dt * speed * 4.2;
    }
    return bumped;
  }

  nearest(px: number, pz: number, maxD: number): Ped | null {
    let best: Ped | null = null, bd = maxD;
    for (const q of this.peds) { if (!q.alive) continue; const d = Math.hypot(q.pose.x - px, q.pose.z - pz); if (d < bd) { bd = d; best = q; } }
    return best;
  }
}
