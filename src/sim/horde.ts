import { ENEMIES, T } from '../data/defs';
import type { Game } from './game';

export const MAX_ENEMIES = 7000;
export const ST_IDLE = 0, ST_HUNT = 1;

const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];
const DC = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];

/** Binärer Min-Heap auf typisierten Arrays */
class Heap {
  idx: Int32Array; pri: Float32Array; n = 0;
  constructor(cap: number) { this.idx = new Int32Array(cap); this.pri = new Float32Array(cap); }
  push(i: number, p: number) {
    if (this.n >= this.idx.length) return;
    let k = this.n++;
    while (k > 0) {
      const par = (k - 1) >> 1;
      if (this.pri[par] <= p) break;
      this.idx[k] = this.idx[par]; this.pri[k] = this.pri[par]; k = par;
    }
    this.idx[k] = i; this.pri[k] = p;
  }
  pop(): number {
    const top = this.idx[0];
    const li = this.idx[--this.n], lp = this.pri[this.n];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.pri[c + 1] < this.pri[c]) c++;
      if (this.pri[c] >= lp) break;
      this.idx[k] = this.idx[c]; this.pri[k] = this.pri[c]; k = c;
    }
    this.idx[k] = li; this.pri[k] = lp;
    return top;
  }
  topPri() { return this.pri[0]; }
}

export class Horde {
  n = 0;
  x = new Float32Array(MAX_ENEMIES);
  y = new Float32Array(MAX_ENEMIES);
  hp = new Float32Array(MAX_ENEMIES);
  type = new Uint8Array(MAX_ENEMIES);
  state = new Uint8Array(MAX_ENEMIES);
  cd = new Float32Array(MAX_ENEMIES);
  wx = new Float32Array(MAX_ENEMIES); // Wander-/Flugziel
  wy = new Float32Array(MAX_ENEMIES);
  hx = new Float32Array(MAX_ENEMIES); // Revier-Mittelpunkt
  hy = new Float32Array(MAX_ENEMIES);
  ox = new Float32Array(MAX_ENEMIES); // Versatz im Feld
  oy = new Float32Array(MAX_ENEMIES);
  wave = new Uint8Array(MAX_ENEMIES);
  hitT = new Float32Array(MAX_ENEMIES); // Treffer-Aufblitzen
  facing = new Float32Array(MAX_ENEMIES);
  boost = new Float32Array(MAX_ENEMIES);
  uid = new Int32Array(MAX_ENEMIES);
  nextUid = 1;

  // Flowfield
  size: number;
  dist: Float32Array;
  dir: Uint8Array;
  cost: Float32Array;
  heap: Heap;
  dirty = true;
  flowTimer = 0;

  // räumliches Hashing
  cell = 2;
  cw: number;
  head: Int32Array;
  nextIn = new Int32Array(MAX_ENEMIES);

  killed = 0;
  killedByType = new Int32Array(ENEMIES.length);
  waveAlive = 0;
  breachReported = false;

  constructor(public g: Game) {
    const s = g.map.size;
    this.size = s;
    this.dist = new Float32Array(s * s);
    this.dir = new Uint8Array(s * s);
    this.cost = new Float32Array(s * s);
    this.heap = new Heap(s * s * 4);
    this.cw = Math.ceil(s / this.cell);
    this.head = new Int32Array(this.cw * this.cw); this.head.fill(-1);
  }

  spawn(t: number, x: number, y: number, state = ST_HUNT, wave = 0) {
    if (this.n >= MAX_ENEMIES) return -1;
    const i = this.n++;
    const d = ENEMIES[t];
    this.x[i] = x; this.y[i] = y; this.type[i] = t; this.state[i] = state;
    this.hp[i] = d.hp * this.g.enemyHpMult; this.cd[i] = Math.random();
    this.wx[i] = x; this.wy[i] = y; this.hx[i] = x; this.hy[i] = y;
    this.ox[i] = (Math.random() - 0.5) * 0.7; this.oy[i] = (Math.random() - 0.5) * 0.7;
    this.wave[i] = wave; this.hitT[i] = 0; this.facing[i] = Math.random() * 6.28; this.boost[i] = 0;
    this.uid[i] = this.nextUid++;
    return i;
  }

  remove(i: number) {
    const l = --this.n;
    if (i !== l) {
      this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.hp[i] = this.hp[l]; this.type[i] = this.type[l];
      this.state[i] = this.state[l]; this.cd[i] = this.cd[l]; this.wx[i] = this.wx[l]; this.wy[i] = this.wy[l]; this.hx[i] = this.hx[l]; this.hy[i] = this.hy[l];
      this.ox[i] = this.ox[l]; this.oy[i] = this.oy[l]; this.wave[i] = this.wave[l]; this.hitT[i] = this.hitT[l];
      this.facing[i] = this.facing[l]; this.boost[i] = this.boost[l]; this.uid[i] = this.uid[l];
    }
  }

  /** Schaden zufügen. kind bestimmt, wie stark Panzerung wirkt. */
  damage(i: number, dmg: number, kind: 'pierce' | 'heavy' | 'energy' | 'fire') {
    const d = ENEMIES[this.type[i]];
    const arm = d.armor ?? 0;
    const f = kind === 'heavy' ? 1 - arm * 0.2 : kind === 'pierce' ? 1 - arm : 1 - arm * 0.5;
    this.hp[i] -= dmg * f;
    this.hitT[i] = 0.15;
    if (this.state[i] === ST_IDLE) this.state[i] = ST_HUNT;
  }

  // ---------- Flowfield ----------
  rebuildFlow() {
    const g = this.g, s = this.size, N = s * s;
    const { cost, dist, dir, heap } = this;
    const tiles = g.map.tiles;
    heap.n = 0;
    for (let i = 0; i < N; i++) {
      const t = tiles[i];
      let c = t === T.WATER || t === T.CLIFF ? Infinity : t === T.FOREST ? 1.5 : t === T.ROCK ? 2.5 : 1;
      dist[i] = Infinity; dir[i] = 255;
      const bid = g.occ[i];
      if (bid) {
        const b = g.bById.get(bid);
        if (b) {
          const def = g.def(b);
          if (def.wall) c = 4 + b.hp / 35;
          else if (def.pipe || def.trap) c = c; // begehbar
          else { dist[i] = 0; heap.push(i, 0); c = 1; }
        }
      }
      cost[i] = c;
    }
    while (heap.n > 0) {
      const p = heap.topPri();
      const i = heap.pop();
      if (p > dist[i]) continue;
      const x = i % s, y = (i / s) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = x + DX[k], ny = y + DY[k];
        if (nx < 0 || ny < 0 || nx >= s || ny >= s) continue;
        const j = ny * s + nx;
        // Diagonalen nicht durch Ecken schneiden
        if (k & 1) {
          if (cost[y * s + nx] === Infinity || cost[ny * s + x] === Infinity) continue;
          if (cost[y * s + nx] > 3 || cost[ny * s + x] > 3) continue;
        }
        const nd = p + cost[j] * DC[k];
        if (nd < dist[j]) { dist[j] = nd; dir[j] = (k + 4) & 7; heap.push(j, nd); }
      }
    }
    this.dirty = false;
  }

  buildHash() {
    this.head.fill(-1);
    const cs = this.cell, cw = this.cw;
    for (let i = 0; i < this.n; i++) {
      const cx = Math.min(cw - 1, Math.max(0, (this.x[i] / cs) | 0));
      const cy = Math.min(cw - 1, Math.max(0, (this.y[i] / cs) | 0));
      const c = cy * cw + cx;
      this.nextIn[i] = this.head[c]; this.head[c] = i;
    }
  }

  /** Ruft cb für jeden Gegner im Radius auf; cb liefert true zum Abbrechen */
  query(x: number, y: number, r: number, cb: (i: number, d2: number) => boolean | void) {
    const cs = this.cell, cw = this.cw;
    const x0 = Math.max(0, ((x - r) / cs) | 0), x1 = Math.min(cw - 1, ((x + r) / cs) | 0);
    const y0 = Math.max(0, ((y - r) / cs) | 0), y1 = Math.min(cw - 1, ((y + r) / cs) | 0);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      for (let i = this.head[cy * cw + cx]; i !== -1; i = this.nextIn[i]) {
        const dx = this.x[i] - x, dy = this.y[i] - y, d2 = dx * dx + dy * dy;
        if (d2 <= r2 && cb(i, d2)) return;
      }
    }
  }

  nearest(x: number, y: number, r: number, minR = 0, air = true): number {
    let best = -1, bd = Infinity, prio = false;
    const mr2 = minR * minR;
    this.query(x, y, r, (i, d2) => {
      if (d2 < mr2) return;
      const d = ENEMIES[this.type[i]];
      if (d.air && !air) return;
      if (this.hp[i] <= 0) return;
      const isP = !!d.scream || !!d.boss;
      if ((isP && !prio) || (isP === prio && d2 < bd)) { bd = d2; best = i; prio = isP; }
    });
    return best;
  }

  // ---------- Simulation ----------
  step(dt: number) {
    const g = this.g, s = this.size;
    this.flowTimer -= dt;
    if (this.dirty && this.flowTimer <= 0) { this.rebuildFlow(); this.flowTimer = 0.5; }
    this.buildHash();
    const tiles = g.map.tiles;
    let waveAlive = 0;
    const night = g.isDark();
    const wakeRadius = night ? 11 : 7;

    for (let i = 0; i < this.n; i++) {
      if (this.hp[i] <= 0) continue;
      const d = ENEMIES[this.type[i]];
      if (this.wave[i]) waveAlive++;
      if (this.hitT[i] > 0) this.hitT[i] -= dt;
      this.cd[i] -= dt;
      let x = this.x[i], y = this.y[i];
      const tx = Math.min(s - 1, Math.max(0, x | 0)), ty = Math.min(s - 1, Math.max(0, y | 0));
      const ti = ty * s + tx;

      let spd = d.speed;
      if (!d.air) {
        if (g.heat[ti]) spd *= g.mods.heatSlow;
        if (tiles[ti] === T.FOREST) spd *= 0.8;
        const ob = g.occ[ti];
        if (ob) {
          const b = g.bById.get(ob);
          if (b && b.built >= 1) {
            const bd = g.def(b);
            if (bd.trap === 'draht') spd *= 0.35;
            else if (bd.trap === 'mine') g.triggerMine(b);
          }
        }
      }
      if (this.boost[i] > 0) { spd *= 1.35; this.boost[i] -= dt; }

      if (this.state[i] === ST_IDLE) {
        // wandern, aufwachen bei Lärm oder Nähe
        if (((i + g.tick) & 7) === 0) {
          if (g.noise[ti] > 0 || this.dist[ti] < wakeRadius || g.nightDrift(x, y)) this.state[i] = ST_HUNT;
        }
        const wdx = this.wx[i] - x, wdy = this.wy[i] - y, wd = Math.hypot(wdx, wdy);
        if (wd < 0.3 || this.cd[i] < -6) {
          this.wx[i] = Math.min(s - 3, Math.max(3, this.hx[i] + (Math.random() - 0.5) * 14));
          this.wy[i] = Math.min(s - 3, Math.max(3, this.hy[i] + (Math.random() - 0.5) * 14));
          this.cd[i] = Math.random() * 3;
        } else {
          const v = spd * 0.3 * dt / wd;
          const nx = x + wdx * v, ny = y + wdy * v;
          const nt = tiles[(ny | 0) * s + (nx | 0)];
          if (nt !== T.WATER && nt !== T.CLIFF && !g.occ[(ny | 0) * s + (nx | 0)]) { x = nx; y = ny; this.facing[i] = Math.atan2(wdy, wdx); }
          else { this.wx[i] = x; this.wy[i] = y; }
        }
      } else if (d.air) {
        // Nebelkrähen: direkt zum Ziel, über Mauern hinweg
        if (((i + g.tick) & 15) === 0 || (this.wx[i] === 0 && this.wy[i] === 0)) {
          const b = g.nearestBuilding(x, y, false);
          if (b) { this.wx[i] = b.x + b.w / 2; this.wy[i] = b.y + b.h / 2; }
        }
        const dx = this.wx[i] - x, dy = this.wy[i] - y, dd = Math.hypot(dx, dy);
        this.facing[i] = Math.atan2(dy, dx);
        if (dd > 0.7) { x += dx / dd * spd * dt; y += dy / dd * spd * dt; }
        else if (this.cd[i] <= 0) {
          const bid = g.occ[(this.wy[i] | 0) * s + (this.wx[i] | 0)];
          const b = bid ? g.bById.get(bid) : undefined;
          if (b) g.enemyHitsBuilding(b, d.dmg, d, i);
          this.cd[i] = d.rate;
        }
      } else {
        // Spucker: aus Distanz Sporen schießen
        if (d.spit && this.cd[i] <= 0 && ((i + g.tick) & 3) === 0) {
          const tb = g.buildingInRadius(x, y, d.spit);
          if (tb) {
            g.spitAt(i, tb);
            this.cd[i] = d.rate;
          }
        }
        // Schreier: lockt an und beschleunigt
        if (d.scream && ((i + g.tick) % 50) === 0) {
          this.query(x, y, 18, (j) => { if (this.state[j] === ST_IDLE) this.state[j] = ST_HUNT; });
          this.query(x, y, 5, (j) => { this.boost[j] = 3; });
          g.fx.push({ k: 'scream', x, y, t: 0, d: 0.8 });
        }
        // Angriff auf nahe Einheiten
        let busy = false;
        if (g.units.length && this.cd[i] <= 0) {
          const u = g.unitNear(x, y, 0.9 + d.size);
          if (u) { g.enemyHitsUnit(u, d.dmg, this.type[i]); this.cd[i] = d.rate; busy = true; }
        }
        const k = this.dir[ti];
        if (!busy && k !== 255) {
          const nx = tx + DX[k], ny = ty + DY[k];
          const ni = ny * s + nx;
          const ob = g.occ[ni];
          const ob2 = ob ? g.bById.get(ob) : undefined;
          const blocking = ob2 && !g.def(ob2).pipe && !g.def(ob2).trap && !(g.def(ob2).gate && false);
          const tcx = nx + 0.5 + (blocking ? 0 : this.ox[i]), tcy = ny + 0.5 + (blocking ? 0 : this.oy[i]);
          const dx = tcx - x, dy = tcy - y, dd = Math.hypot(dx, dy);
          if (blocking) {
            // Gebäude/Mauer: angreifen, sobald am Rand
            if (dd < 0.95 + d.size * 0.5) {
              if (this.cd[i] <= 0) { g.enemyHitsBuilding(ob2!, d.dmg, d, i); this.cd[i] = d.rate; }
              this.facing[i] = Math.atan2(dy, dx);
            } else { x += dx / dd * spd * dt; y += dy / dd * spd * dt; this.facing[i] = Math.atan2(dy, dx); }
          } else if (dd > 0.01) {
            const st = Math.min(dd, spd * dt);
            x += dx / dd * st; y += dy / dd * st;
            this.facing[i] = Math.atan2(dy, dx);
          }
        } else if (!busy && k === 255 && this.dist[ti] === 0) {
          // steht in einem Zielgebäude (z. B. nach Zerstörung): weiter
        }
        // leichte Trennung, damit die Masse nicht in einem Punkt klebt
        if (((i + g.tick) & 3) === 0) {
          let px = 0, py = 0, c = 0;
          this.query(x, y, 0.45, (j, d2) => {
            if (j === i) return;
            const dx = x - this.x[j], dy = y - this.y[j];
            const inv = 1 / (Math.sqrt(d2) + 0.05);
            px += dx * inv; py += dy * inv;
            return ++c > 4;
          });
          if (c) {
            const nx = x + px * 0.04, ny = y + py * 0.04;
            const nt = (ny | 0) * s + (nx | 0);
            if (this.cost[nt] < 3 && !(g.occ[nt] && !g.def(g.bById.get(g.occ[nt])!).trap && !g.def(g.bById.get(g.occ[nt])!).pipe)) { x = nx; y = ny; }
          }
        }
        // Durchbruch erkennen
        if (this.wave[i] && !this.breachReported && g.insideWalls(tx, ty)) {
          this.breachReported = true;
          g.onBreach(x, y);
        }
      }
      this.x[i] = x; this.y[i] = y;
    }
    this.waveAlive = waveAlive;

    // Tote entfernen
    for (let i = this.n - 1; i >= 0; i--) {
      if (this.hp[i] <= 0) {
        this.killed++; this.killedByType[this.type[i]]++;
        g.onEnemyDeath(this.x[i], this.y[i], this.type[i]);
        this.remove(i);
      }
    }
  }
}
