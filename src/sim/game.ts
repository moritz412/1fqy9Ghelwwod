import {
  BMAP, BuildingDef, Cost, DAY_SECONDS, EIDX, EMAP, ENEMIES, EnemyDef, FactionId, HERO, LMAP, PHASES, PhaseId,
  RES_LIST, Res, T, TICK_RATE, TMAP, UMAP, UnitDef, WaveDef, wavesFor, DIR_NAMES, RES_INFO,
} from '../data/defs';
import { generateMap, MapData } from './map';
import { Horde, ST_HUNT, ST_IDLE } from './horde';
import { RNG } from './rng';
import { EVENTS, PETITIONS, EventDef, PetitionDef } from '../data/events';

export interface Settings {
  mode: 'survival' | 'campaign';
  size: number; days: number; density: number; startPop: number; laws: boolean; seed: number;
  smartPause: boolean;
  /** Kartenstil der Kampagne */
  map?: string;
}
export const DEFAULT_SETTINGS: Settings = { mode: 'survival', size: 192, days: 80, density: 1, startPop: 80, laws: true, seed: 1891, smartPause: true };

export interface Building {
  id: number; type: string; x: number; y: number; w: number; h: number;
  hp: number; maxHp: number; built: number; // 0..1
  workers: number; guards: number; prio: number; // 0 pausiert, 1 normal, 2 hoch
  pressure: number; connected: boolean; covered: boolean; needF: number;
  infection: number; infected: number; cleanse: number;
  cd: number; queue: { unit: string; t: number }[];
  lastHit: number; fireT: number; angle: number;
  started: boolean;
}

export interface Unit {
  id: number; type: string; x: number; y: number; hp: number; maxHp: number;
  path: number[]; cd: number; sel: boolean; group: number; hold: boolean;
  angle: number; moving: boolean; fireT: number;
  /** Posten, zu dem die Einheit nach einer Verfolgung zurückkehrt */
  hx?: number; hy?: number; chase?: boolean;
}

export interface Fx { k: string; x: number; y: number; x2?: number; y2?: number; t: number; d: number; n?: number; pts?: number[] }
export interface Impact { x: number; y: number; t: number; aoe: number; dmg: number; kind: 'heavy' | 'energy' | 'fire' | 'pierce'; friendly?: boolean; wallHit?: boolean }
export interface Msg { id: number; text: string; kind: 'info' | 'warn' | 'danger' | 'good'; x?: number; y?: number; day: number; hour: number }
export interface Petition { def: string; text: string; deadline: number; accepted: boolean; baseline: number }
export interface Expedition { ruin: number; back: number; people: number }

export interface Mods {
  prod: number; food: number; sick: number; heal: number; unitCost: number; towerRate: number; heatSlow: number;
  research: number; coal: number; hpMult: number; nightWork: number; beaconR: number;
}

const DX4 = [1, -1, 0, 0], DY4 = [0, 0, 1, -1];

export class Game {
  settings: Settings;
  map: MapData;
  rng: RNG;
  size: number;
  tick = 0;
  day = 1; t = 0; // Sekunden im Tag
  hourInt = 6;
  speed = 1; paused = false; pauseReason = '';
  res: Record<Res, number>;
  resTrend: Record<Res, number>;
  private resHist: Record<Res, number[]>;
  cap = 400;
  people = { arbeiter: 0, ingenieure: 0, kinder: 0, krank: 0, automaten: 0 };
  hope = 60; unmut = 15; hopeTrend = 0; unmutTrend = 0;
  factions: Record<FactionId, number> = { arbeiter: 55, gilde: 55, wache: 55 };
  crisis: Record<FactionId, boolean> = { arbeiter: false, gilde: false, wache: false };
  buildings: Building[] = [];
  bById = new Map<number, Building>();
  occ: Int32Array;
  nextId = 1;
  units: Unit[] = [];
  horde: Horde;
  heat: Uint8Array; noise: Uint8Array; vis: Uint8Array; netDist: Int16Array; outside: Uint8Array;
  fx: Fx[] = [];
  impacts: Impact[] = [];
  msgs: Msg[] = []; msgId = 1;
  mods: Mods;
  laws = new Set<string>(); lawCooldown = 0; path: null | 'maschine' | 'flamme' = null; pathOffered = false;
  research = new Set<string>(); researching: string | null = null; researchProgress = 0; researchRate = 0;
  petitions: Petition[] = [];
  pendingEvents: { def: EventDef; ctx?: any }[] = [];
  firedEvents = new Set<string>();
  waves: WaveDef[]; waveIdx = 0; waveDir: number[] = []; waveAnnounced = false;
  waveActive = false; waveSpawnLeft = 0; waveSpawnTimer = 0; waveTimer = 0; wavePush = 0; waveSpawned = 0;
  stormDays: [number, number];
  overdrive = false; valveDefense = false; airshipReady = true; scoutsOut: Expedition[] = [];
  corePressure = 0; pressureSupply = 0; pressureDemand = 0; pressureRatio = 1;
  coreId = 0; core!: Building;
  netDirty = true; workDirty = true;
  homeless = 0; housing = 0; pop = 0; idle = 0; builders = 0; sickRatio = 0;
  hungry = false; thirsty = false; frozen = false;
  stats = { deaths: 0, born: 0, refugees: 0, wavesSurvived: 0, built: 0, peak: 0, breaches: 0 };
  lore = new Set<string>();
  over: null | { win: boolean; reason: string; text: string; score: number } = null;
  heroDeadUntil = -1;
  enemyHpMult = 1;
  listeners: ((type: string, data?: any) => void)[] = [];
  report: { day: number; lines: string[] } | null = null;
  dayStart: { pop: number; deaths: number; kills: number; res: Record<Res, number> } | null = null;
  autoSaveFlag = false;
  storm = false;
  lastBreachT = -999;

  constructor(settings: Settings) {
    this.settings = { ...settings };
    this.rng = new RNG(settings.seed * 7 + 3);
    this.map = generateMap(settings.size, settings.seed, settings.map ?? '');
    this.size = this.map.size;
    const N = this.size * this.size;
    this.occ = new Int32Array(N);
    this.heat = new Uint8Array(N);
    this.noise = new Uint8Array(N);
    this.vis = new Uint8Array(N);
    this.netDist = new Int16Array(N);
    this.outside = new Uint8Array(N);
    this.res = Object.fromEntries(RES_LIST.map(r => [r, 0])) as any;
    this.resTrend = Object.fromEntries(RES_LIST.map(r => [r, 0])) as any;
    this.resHist = Object.fromEntries(RES_LIST.map(r => [r, []])) as any;
    this.mods = this.computeMods();
    this.horde = new Horde(this);
    this.waves = wavesFor(settings.days);
    const sd = Math.round(settings.days * 0.5);
    this.stormDays = [sd, sd + 2];
    this.enemyHpMult = 0.85 + settings.density * 0.15;
  }

  /** Neue Partie aufsetzen */
  setup() {
    const c = Math.floor(this.size / 2);
    const core = this.place('kern', c - 1, c - 1, true)!;
    this.coreId = core.id; this.core = core;
    Object.assign(this.res, { holz: 220, stein: 90, nahrung: 260, wasser: 160, kohle: 140, eisen: 12, stahl: 0, bauteile: 0, medizin: 10, aetherit: 0 });
    const sp = this.settings.startPop;
    this.people.kinder = Math.round(sp * 0.2);
    this.people.ingenieure = Math.max(2, Math.round(sp * 0.06));
    this.people.arbeiter = sp - this.people.kinder - this.people.ingenieure;
    // Start-Zelte
    const spots = [[-4, -4], [-2, -4], [0, -4], [2, -4], [-4, 4], [-2, 4], [0, 4], [2, 4], [4, -2], [4, 0], [4, 2], [-4, 0]];
    for (const [dx, dy] of spots) this.place('zelt', c + dx, c + dy, true);
    // Kommandant
    this.spawnUnit(HERO, c + 0.5, c + 3.5);
    const sch = UMAP.schuetze;
    for (let k = 0; k < 3; k++) this.spawnUnit(sch, c - 1.5 + k * 1.5, c + 2.6);
    // Rohre zum Rand des Landeplatzes
    for (let i = 2; i <= 5; i++) this.place('rohr', c + i, c, true);
    // Streuner in der Ödmark
    const rng = this.rng;
    const groups = Math.round((this.size * this.size) / 900 * this.settings.density);
    for (let k = 0; k < groups; k++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(44, this.size * 0.48);
      const gx = c + Math.cos(a) * r, gy = c + Math.sin(a) * r;
      const n = rng.int(3, 10);
      for (let j = 0; j < n; j++) {
        const x = gx + rng.range(-3, 3), y = gy + rng.range(-3, 3);
        if (!this.walkable(x | 0, y | 0)) continue;
        this.horde.spawn(rng.chance(0.85) ? 0 : 1, x, y, ST_IDLE);
      }
    }
    // Ruinen haben eigene Wächter
    for (const r of this.map.ruins) for (let j = 0; j < 8; j++) {
      const x = r.x + rng.range(-4, 4), y = r.y + rng.range(-4, 4);
      if (this.walkable(x | 0, y | 0)) this.horde.spawn(rng.chance(0.7) ? 0 : 1, x, y, ST_IDLE);
    }
    this.recomputeNetwork();
    this.updateVisibility(true);
    this.assignWorkers();
    this.dayStart = { pop: this.popTotal(), deaths: 0, kills: 0, res: { ...this.res } };
    this.msg('Die Luftschiffe sind gelandet. Der Dampfkern glüht. Baut Unterkünfte, sichert Holz und Kohle.', 'good');
    this.msg(`Die ${this.waves[0].name} wird für Tag ${this.waves[0].day} erwartet.`, 'warn');
    this.t = 2;
  }

  on(fn: (type: string, data?: any) => void) { this.listeners.push(fn); }
  emit(type: string, data?: any) { for (const l of this.listeners) l(type, data); }

  def(b: Building): BuildingDef { return BMAP[b.type]; }
  popTotal() { return this.people.arbeiter + this.people.ingenieure + this.people.kinder + this.units.filter(u => u.type !== 'kommandant').length; }

  msg(text: string, kind: Msg['kind'] = 'info', x?: number, y?: number) {
    const m: Msg = { id: this.msgId++, text, kind, x, y, day: this.day, hour: this.hourInt };
    this.msgs.push(m);
    if (this.msgs.length > 120) this.msgs.shift();
    this.emit('msg', m);
  }

  requestPause(reason: string) {
    if (!this.settings.smartPause) return;
    this.paused = true; this.pauseReason = reason;
    this.emit('pause', reason);
  }

  // ---------- Zeit ----------
  phase(): PhaseId {
    for (const p of PHASES) if (this.t < p.end) return p.id;
    return 'nacht';
  }
  hour(): number {
    for (const p of PHASES) if (this.t < p.end) return (p.h0 + (this.t - p.start) / (p.end - p.start) * (p.h1 - p.h0)) % 24;
    return 6;
  }
  isDark() { const p = this.phase(); return p === 'nacht'; }
  isWork() { const p = this.phase(); return p === 'morgen' || p === 'tag'; }
  /** 0 = Nacht, 1 = voller Tag – für Beleuchtung */
  daylight(): number {
    const t = this.t;
    if (t < 20) return 0.45 + 0.55 * (t / 20);
    if (t < 120) return 1;
    if (t < 140) return 1 - 0.75 * ((t - 120) / 20);
    return 0.25 - 0.1 * Math.sin(Math.min(1, (t - 140) / 40) * Math.PI);
  }

  nextWave(): WaveDef | null { return this.waves[this.waveIdx] ?? null; }

  update(realDt: number) {
    if (this.over || this.paused) return;
    const steps = this.speed;
    this.acc = (this.acc ?? 0) + realDt * TICK_RATE * steps;
    let n = 0;
    while (this.acc >= 1 && n < 12) { this.simTick(1 / TICK_RATE); this.acc -= 1; n++; if (this.paused || this.over) { this.acc = 0; break; } }
    if (this.acc > 3) this.acc = 0;
  }
  acc = 0;

  simTick(dt: number) {
    this.tick++;
    // Zeit vorrücken (Wellennacht dauert, bis die Welle gebrochen ist)
    const prevPhase = this.phase();
    let advance = true;
    if (this.waveActive && this.t >= DAY_SECONDS - 0.2) {
      const w = this.nextWave();
      const maxT = w?.final ? 360 : 160;
      if ((this.waveSpawnLeft > 0 || this.horde.waveAlive > Math.max(3, this.waveSpawned * 0.04)) && this.waveTimer < maxT) advance = false;
    }
    if (advance) this.t += dt;
    if (this.t >= DAY_SECONDS) { this.t -= DAY_SECONDS; this.newDay(); if (this.over) return; }
    const ph = this.phase();
    if (ph !== prevPhase) this.onPhase(ph);
    const h = Math.floor(this.hour());
    if (h !== this.hourInt) { this.hourInt = h; this.hourly(); }

    if (this.netDirty) { this.recomputeNetwork(); this.netDirty = false; }
    if (this.workDirty || this.tick % 10 === 0) { this.assignWorkers(); this.workDirty = false; }
    if (this.tick % 5 === 0) this.updateVisibility(false);

    this.construction(dt);
    if (this.isWork() || this.mods.nightWork > 0) this.production(dt);
    this.researchTick(dt);
    this.towers(dt);
    this.unitsStep(dt);
    this.horde.step(dt);
    this.impactsStep(dt);
    this.infectionStep(dt);
    this.waveStep(dt);
    this.trainingStep(dt);
    // Effekte altern
    for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; f.t += dt; if (f.t >= f.d) this.fx.splice(i, 1); }
    if (this.fx.length > 600) this.fx.splice(0, this.fx.length - 600);
    // Kern zerstört?
    if (this.core.hp <= 0) this.defeat('kern');
  }

  onPhase(ph: PhaseId) {
    if (ph === 'daemmerung') {
      this.emit('bell');
      const w = this.nextWave();
      if (w && w.day === this.day) this.startWave();
      else this.msg('Die Glocke läutet. Truppen auf die Posten!', 'info');
    }
    if (ph === 'nacht') {
      if (!this.waveActive && this.day >= 4) this.nightRaid();
      this.emit('night');
    }
    if (ph === 'tag') this.emit('day');
  }

  // ---------- Tageswechsel ----------
  newDay() {
    // Überdruck-Folgen
    if (this.overdrive) {
      this.overdrive = false;
      const risk = this.research.has('kern2') ? 0.5 : 1;
      const r = this.rng.next();
      if (r < 0.06 * risk) {
        this.core.hp -= this.core.maxHp * 0.25;
        this.msg('Explosion im Dampfkern! Der Kessel hat schwer gelitten.', 'danger', this.core.x + 1, this.core.y + 1);
        this.fx.push({ k: 'boom', x: this.core.x + 1.5, y: this.core.y + 1.5, t: 0, d: 1.5, n: 4 });
        this.hope -= 6;
      } else if (r < 0.3 * risk) {
        const near = this.buildings.filter(b => b.id !== this.coreId && !this.def(b).wall && Math.hypot(b.x - this.core.x, b.y - this.core.y) < 14);
        const b = near.length ? this.rng.pick(near) : null;
        if (b) { b.hp -= b.maxHp * 0.4; this.msg(`Ein Rohr ist geplatzt: ${this.def(b).name} in Brand.`, 'warn', b.x, b.y); this.fx.push({ k: 'fire', x: b.x + b.w / 2, y: b.y + b.h / 2, t: 0, d: 6 }); }
      } else this.msg('Der Kern hat den Überdruck gehalten.', 'info');
    }
    if (this.waveActive && !this.endWaveIfDone()) this.msg('Die Welle tobt weiter – sie ist noch nicht gebrochen.', 'danger');
    if (this.over) return;
    this.day++;
    this.airshipReady = true;
    this.lawCooldown = Math.max(0, this.lawCooldown);
    this.storm = this.day >= this.stormDays[0] && this.day <= this.stormDays[1];
    if (this.day === this.stormDays[0]) this.msg('Ein Nebelsturm zieht auf: drei Nächte mit eingeschränkter Sicht.', 'warn');

    // Geburten und Heranwachsen
    if (this.hope > 45 && this.housing > this.popTotal()) {
      const births = Math.floor(this.popTotal() / 40 * (this.hope / 100) + this.rng.next());
      if (births > 0) { this.people.kinder += births; this.stats.born += births; }
    }
    if (this.day % 6 === 0 && this.people.kinder > 0) {
      const grow = Math.max(1, Math.round(this.people.kinder * 0.12));
      this.people.kinder -= grow; this.people.arbeiter += grow;
    }

    // Wellenankündigung
    const w = this.nextWave();
    if (w && !this.waveAnnounced && this.day >= w.day - 2) {
      this.waveAnnounced = true;
      const dirs = [0, 1, 2, 3].sort(() => this.rng.next() - 0.5).slice(0, Math.min(4, w.dirs));
      this.waveDir = w.final ? [0, 1, 2, 3] : dirs;
      const scouts = this.count('wachturm') > 0 || this.scoutsOut.length > 0 || this.count('luftschiffhafen') > 0;
      const types = scouts ? ' Späher melden: ' + Object.keys(w.mix).map(k => EMAP[k].name).join(', ') + '.' : ' Ein Wachturm würde mehr verraten.';
      this.msg(`${w.name} in ${w.day - this.day} Tagen aus ${this.waveDir.map(d => DIR_NAMES[d]).join(' und ')}.${types}`, 'danger');
      this.emit('waveWarn', w);
    }

    // Petitionen auswerten
    for (const p of [...this.petitions]) {
      if (this.day >= p.deadline) this.resolvePetition(p, false);
    }

    // Bericht
    const ds = this.dayStart!;
    const lines: string[] = [];
    const deaths = this.stats.deaths - ds.deaths;
    const kills = this.horde.killed - ds.kills;
    lines.push(`Bevölkerung: ${this.popTotal()} (${deaths > 0 ? deaths + ' Tote' : 'keine Toten'})`);
    if (kills) lines.push(`Befallene vernichtet: ${kills}`);
    const deltas = RES_LIST.filter(r => Math.abs(this.res[r] - ds.res[r]) >= 1).map(r => `${RES_INFO[r].name} ${this.res[r] - ds.res[r] >= 0 ? '+' : ''}${Math.round(this.res[r] - ds.res[r])}`);
    if (deltas.length) lines.push(deltas.join(' · '));
    if (this.homeless > 0) lines.push(`${this.homeless} Menschen ohne Dach.`);
    if (this.people.krank >= 1) lines.push(`${Math.round(this.people.krank)} Kranke.`);
    if (this.hungry) lines.push('Die Vorräte sind leer – Hunger!');
    const nw = this.nextWave();
    if (nw) lines.push(nw.day - this.day <= 0 ? `${nw.name} heute Nacht!` : `${nw.name} in ${nw.day - this.day} Tagen.`);
    this.report = { day: this.day, lines };
    this.dayStart = { pop: this.popTotal(), deaths: this.stats.deaths, kills: this.horde.killed, res: { ...this.res } };

    // Pfadwahl
    const pathDay = Math.round(this.settings.days * 30 / 80);
    if (!this.pathOffered && this.day >= pathDay && this.settings.laws) {
      this.pathOffered = true;
      const ev = EVENTS.find(e => e.id === 'pfad');
      if (ev) this.pendingEvents.push({ def: ev });
    } else if (this.day > 2 && this.rng.chance(0.55)) this.rollEvent();
    // Petitionen
    if (this.settings.laws && this.day > 2 && this.petitions.length < 2 && this.rng.chance(0.4)) this.newPetition();

    this.autoSaveFlag = true;
    this.emit('morning', this.report);
    if (this.pendingEvents.length) this.requestPause('Ereignis');
  }

  count(type: string, onlyBuilt = true) { let n = 0; for (const b of this.buildings) if (b.type === type && (!onlyBuilt || b.built >= 1)) n++; return n; }

  // ---------- stündlich ----------
  hourly() {
    const m = this.mods = this.computeMods();
    const pop = this.popTotal();
    const P = this.people;
    // Verbrauch
    const food = (pop - 0) / 24 * m.food * (this.count('kueche') > 0 && this.laws.has('kuechen') ? 0.8 : 1);
    const water = pop * 0.5 / 24;
    this.hungry = !this.spend('nahrung', food);
    this.thirsty = !this.spend('wasser', water);
    // Kern
    const coalUse = (1.5 * (this.overdrive ? 2.5 : 1)) * m.coal;
    this.frozen = !this.spend('kohle', coalUse);
    for (const b of this.buildings) {
      const d = this.def(b);
      if (b.built < 1 || !d.upkeep) continue;
      for (const k in d.upkeep) this.spend(k as Res, (d.upkeep as any)[k]);
    }
    if (this.frozen) this.netDirty = true;

    // Gesundheit
    const homelessR = pop ? this.homeless / pop : 0;
    let sickIn = pop * 0.0006 + this.homeless * 0.004 * (this.isDark() ? 2 : 1);
    if (this.hungry) sickIn += pop * 0.01;
    if (this.thirsty) sickIn += pop * 0.008;
    sickIn *= m.sick;
    if (this.laws.has('quarantaene') && this.count('quarantaene') > 0) sickIn *= 0.5;
    let heal = 0;
    for (const b of this.buildings) {
      const d = this.def(b);
      if (b.built < 1 || !d.heal) continue;
      const staff = d.workers ? b.workers / d.workers : 1;
      let h = d.heal * staff;
      if (this.res.medizin >= 0.25 && h > 0) { this.res.medizin -= 0.25; h *= 2; }
      heal += h;
    }
    heal *= m.heal;
    P.krank = Math.max(0, Math.min(P.arbeiter + P.ingenieure, P.krank + sickIn - heal));
    // Sterben
    let deaths = 0;
    const dieP = P.krank * 0.0035 + (this.hungry ? pop * 0.002 : 0);
    deaths += Math.floor(dieP + this.rng.next() * (dieP % 1 > 0 ? 1 : 0) * 0.999);
    if (this.laws.has('heilung') && heal > 0 && this.rng.chance(0.05)) deaths++;
    if (deaths > 0) this.killPeople(deaths, 'Krankheit');

    // Hoffnung & Unmut
    let dh = 0, du = 0;
    dh += 0.02;
    if (this.hungry) { dh -= 1.0; du += 0.6; }
    if (this.thirsty) { dh -= 0.6; du += 0.4; }
    if (this.day > 2) { dh -= homelessR * 1.2; du += homelessR * 1.5; }
    dh -= (P.krank / Math.max(1, pop)) * 1.2;
    for (const b of this.buildings) {
      const d = this.def(b);
      if (b.built < 1) continue;
      const staff = d.workers ? b.workers / d.workers : (d.guards ? Math.min(1, b.guards / d.guards) : 1);
      if (d.hope) dh += d.hope * staff;
      if (d.unmut) du += d.unmut * staff;
    }
    if (this.laws.has('notschichten')) du += 0.3;
    if (this.laws.has('schichtruhe')) du -= 0.1;
    if (this.laws.has('kinderarbeit')) du += 0.05;
    if (this.laws.has('feste')) dh += 0.12;
    if (this.laws.has('kampfaren')) du -= 0.2;
    if (this.laws.has('f_bussgang')) du -= 0.5;
    if (this.laws.has('m_effizienz')) dh -= 0.1;
    if (this.laws.has('rationierung_kohle')) du += 0.06;
    if (this.laws.has('notrationen')) du += 0.05;
    if (this.laws.has('m_ueberwachung') && du > 0) du *= 0.7;
    if (this.frozen) { dh -= 0.5; du += 0.3; }
    if (this.crisis.arbeiter) du += 0.3;
    if (this.laws.has('m_neue_ordnung')) { du = Math.min(0, du); this.hope = 30; dh = 0; }
    if (this.laws.has('f_glaubensstaat')) dh = Math.max(0, dh);
    this.hope = clamp(this.hope + dh, 0, 100);
    this.unmut = clamp(this.unmut + du, 0, 100);
    this.hopeTrend = dh; this.unmutTrend = du;

    // Fraktionen
    const F = this.factions;
    const fd = { arbeiter: 0, gilde: 0, wache: 0 } as Record<FactionId, number>;
    fd.arbeiter += (!this.hungry && this.homeless === 0) ? 0.15 : -0.35;
    if (this.laws.has('notschichten')) fd.arbeiter -= 0.2;
    if (this.laws.has('kinderarbeit')) fd.arbeiter -= 0.1;
    if (this.count('pub') > 0) fd.arbeiter += 0.05;
    fd.gilde += this.researching ? 0.12 : -0.15;
    fd.gilde += Math.min(0.15, P.ingenieure * 0.01);
    const towers = this.buildings.filter(b => this.def(b).tower && b.built >= 1).length;
    fd.wache += towers >= 4 ? 0.1 : -0.1;
    fd.wache += Math.min(0.15, this.units.length * 0.02);
    if (this.tick - this.lastBreachT < 600) fd.wache -= 0.3;
    for (const k of ['arbeiter', 'gilde', 'wache'] as FactionId[]) {
      F[k] = clamp(F[k] + fd[k], 0, 100);
      const was = this.crisis[k];
      this.crisis[k] = F[k] < 20;
      if (this.crisis[k] && !was) {
        const t = { arbeiter: 'Der Arbeiterbund streikt! Die Produktion bricht ein.', gilde: 'Die Ingenieursgilde sabotiert die Forschung!', wache: 'Meuterei im Wachkorps! Die Türme feuern zögerlich.' }[k];
        this.msg(t, 'danger');
      } else if (!this.crisis[k] && was) this.msg(`${k === 'arbeiter' ? 'Der Arbeiterbund' : k === 'gilde' ? 'Die Ingenieursgilde' : 'Das Wachkorps'} lenkt ein.`, 'good');
    }

    // Gesetze
    if (this.lawCooldown > 0) this.lawCooldown--;
    // Ingenieure ausbilden
    if (this.count('akademie') > 0 && this.hourInt === 12 && P.arbeiter > 10 && this.day % 2 === 0) {
      P.arbeiter--; P.ingenieure++;
      this.msg('Die Akademie hat einen neuen Ingenieur ausgebildet.', 'good');
    }
    // Automaten
    if (this.count('automatenwerk') > 0 && this.hourInt === 10) {
      const max = this.count('automatenwerk') * 12;
      if (P.automaten < max && this.res.stahl >= 4 && this.res.bauteile >= 3) { this.res.stahl -= 4; this.res.bauteile -= 3; P.automaten += 2; this.workDirty = true; }
    }
    this.checkPetitions();
    if (this.waveActive && this.hourInt >= 7 && this.hourInt < 18) this.endWaveIfDone();
    // Expeditionen
    for (const e of [...this.scoutsOut]) if (this.day * 24 + this.hourInt >= e.back) this.expeditionReturns(e);

    for (const r of RES_LIST) if (this.res[r] < 0) this.res[r] = 0;
    // Trends
    for (const r of RES_LIST) {
      const h = this.resHist[r];
      h.push(this.res[r]);
      if (h.length > 6) h.shift();
      this.resTrend[r] = h.length > 1 ? (h[h.length - 1] - h[0]) / (h.length - 1) : 0;
    }
    this.pop = this.popTotal();
    this.stats.peak = Math.max(this.stats.peak, this.pop);

    // Niederlagen
    if (this.unmut >= 100) this.defeat('unmut');
    else if (this.hope <= 0) this.defeat('hoffnung');
    else if (this.popTotal() <= 0) this.defeat('tot');
  }

  spend(r: Res, n: number): boolean {
    if (this.res[r] >= n) { this.res[r] -= n; return true; }
    this.res[r] = 0; return false;
  }
  canAfford(c: Cost, mult = 1) { for (const k in c) if (this.res[k as Res] < (c as any)[k] * mult) return false; return true; }
  pay(c: Cost, mult = 1) { for (const k in c) this.res[k as Res] -= (c as any)[k] * mult; }
  refund(c: Cost, f: number) { for (const k in c) this.res[k as Res] += (c as any)[k] * f; }

  killPeople(n: number, why: string) {
    const P = this.people;
    let left = n;
    const take = (k: 'arbeiter' | 'kinder' | 'ingenieure') => { const t = Math.min(left, P[k]); P[k] -= t; left -= t; };
    take('arbeiter'); take('kinder'); take('ingenieure');
    const died = n - left;
    if (died <= 0) return;
    P.krank = Math.min(P.krank, P.arbeiter + P.ingenieure);
    this.stats.deaths += died;
    const per = this.laws.has('friedhof') ? 0.6 : this.laws.has('verbrennung') ? 0.9 : 1.2;
    this.hope = clamp(this.hope - died * per, 0, 100);
    this.workDirty = true;
    if (why !== 'silent') this.msg(`${died} ${died === 1 ? 'Kolonist ist' : 'Kolonisten sind'} gestorben (${why}).`, 'danger');
  }

  computeMods(): Mods {
    const L = this.laws ?? new Set();
    const m: Mods = { prod: 1, food: 1, sick: 1, heal: 1, unitCost: 1, towerRate: 1, heatSlow: 0.55, research: 1, coal: 1, hpMult: 1, nightWork: 0, beaconR: 6 };
    if (L.has('notschichten')) { m.prod *= 1.4; m.sick *= 1.5; m.nightWork = 0.5; }
    if (L.has('schichtruhe')) { m.prod *= 0.9; m.sick *= 0.6; }
    if (L.has('kinderwacht')) m.heal *= 1.5;
    if (L.has('heilung')) m.heal *= 1.6;
    if (L.has('notrationen')) { m.food *= 0.75; m.sick *= 1.3; }
    if (L.has('feste')) m.food *= 1.1;
    if (L.has('wehrpflicht')) { m.unitCost = 0.5; m.towerRate *= 1.2; m.prod *= 0.9; }
    if (L.has('milizen')) m.hpMult = 1.25;
    if (L.has('rationierung_kohle')) m.coal = 0.8;
    if (L.has('m_effizienz')) m.prod *= 1.2;
    if (L.has('m_neue_ordnung')) m.prod *= 1.3;
    if (L.has('f_wachfeuer')) { m.heatSlow = 0.45; m.beaconR = 12; }
    if (L.has('f_glaubensstaat')) { m.research *= 0.5; m.towerRate *= 1.3; }
    if (this.crisis?.arbeiter) m.prod *= 0.55;
    else if (this.factions && this.factions.arbeiter > 70) m.prod *= 1.1;
    if (this.crisis?.gilde) m.research *= 0.2;
    else if (this.factions && this.factions.gilde > 70) m.research *= 1.25;
    if (this.crisis?.wache) m.towerRate *= 0.7;
    else if (this.factions && this.factions.wache > 70) m.towerRate *= 1.1;
    return m;
  }

  // ---------- Bauen ----------
  inBounds(x: number, y: number) { return x >= 0 && y >= 0 && x < this.size && y < this.size; }
  walkable(x: number, y: number) {
    if (!this.inBounds(x, y)) return false;
    const t = this.map.tiles[y * this.size + x];
    return t !== T.WATER && t !== T.CLIFF;
  }

  canPlace(type: string, x: number, y: number): { ok: boolean; reason?: string } {
    const d = BMAP[type];
    if (!d) return { ok: false, reason: 'Unbekannt' };
    if (d.unlock && !this.research.has(d.unlock)) return { ok: false, reason: 'Erfordert Forschung: ' + TMAP[d.unlock].name };
    if (d.law && !this.laws.has(d.law)) return { ok: false, reason: 'Erfordert Gesetz: ' + LMAP[d.law].name };
    if (d.path && this.path !== d.path) return { ok: false, reason: 'Nur auf dem Pfad der ' + (d.path === 'maschine' ? 'Maschine' : 'Flamme') };
    if (d.path === 'maschine' && !this.laws.has('m_automaten')) return { ok: false, reason: 'Erfordert Gesetz: Dampf-Automaten' };
    if (d.path === 'flamme' && !this.laws.has('f_prediger')) return { ok: false, reason: 'Erfordert Gesetz: Prediger der Flamme' };
    if (d.maxCount && this.count(type, false) >= d.maxCount) return { ok: false, reason: 'Maximal ' + d.maxCount };
    for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) {
      const tx = x + i, ty = y + j;
      if (!this.inBounds(tx, ty) || tx < 2 || ty < 2 || tx >= this.size - 2 || ty >= this.size - 2) return { ok: false, reason: 'Außerhalb der Karte' };
      const k = ty * this.size + tx;
      const t = this.map.tiles[k];
      if (t === T.WATER || t === T.CLIFF) return { ok: false, reason: 'Kein Baugrund' };
      if (t === T.FOREST && !d.line && d.w * d.h > 1 && d.need !== 'forest') return { ok: false, reason: 'Wald im Weg' };
      if (t === T.ROCK && !d.line) return { ok: false, reason: 'Fels im Weg' };
      if (this.occ[k]) return { ok: false, reason: 'Belegt' };
      if (!(this.vis[k] & 1)) return { ok: false, reason: 'Unerforscht' };
    }
    // Ressourcen-Nähe
    if (d.need) {
      const f = this.needFactor(d, x, y);
      if (f <= 0) return { ok: false, reason: needText(d.need) };
    }
    return { ok: true };
  }

  needFactor(d: BuildingDef, x: number, y: number): number {
    if (!d.need) return 1;
    const tt = { forest: T.FOREST, rock: T.ROCK, coal: T.COAL, iron: T.IRON, ruins: T.RUINS, water: T.WATER }[d.need];
    const r = d.needRadius ?? 3;
    const cx = x + d.w / 2, cy = y + d.h / 2;
    let n = 0;
    for (let j = Math.floor(cy - r - 1); j <= cy + r; j++) for (let i = Math.floor(cx - r - 1); i <= cx + r; i++) {
      if (!this.inBounds(i, j)) continue;
      if (Math.hypot(i + 0.5 - cx, j + 0.5 - cy) > r + d.w / 2) continue;
      if (this.map.tiles[j * this.size + i] === tt) n++;
    }
    const need = d.needCount ?? 4;
    if (n < Math.max(1, need * 0.25)) return 0;
    return Math.min(1, n / need);
  }

  place(type: string, x: number, y: number, free = false): Building | null {
    const d = BMAP[type];
    if (!free) {
      const c = this.canPlace(type, x, y);
      if (!c.ok) return null;
      if (!this.canAfford(d.cost)) return null;
      this.pay(d.cost);
    }
    const b: Building = {
      id: this.nextId++, type, x, y, w: d.w, h: d.h, hp: d.hp * (free ? 1 : 0.15) * this.mods.hpMult, maxHp: d.hp * this.mods.hpMult,
      built: free ? 1 : 0, workers: 0, guards: 0, prio: 1, pressure: 0, connected: false, covered: true, needF: 1,
      infection: 0, infected: -1, cleanse: 0, cd: 0, queue: [], lastHit: -999, fireT: 0, angle: 0, started: free,
    };
    b.needF = this.needFactor(d, x, y);
    this.buildings.push(b); this.bById.set(b.id, b);
    for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) this.occ[(y + j) * this.size + x + i] = b.id;
    this.netDirty = true; this.workDirty = true; this.horde.dirty = true;
    this.emit('build', b);
    return b;
  }

  /** Linie von Kacheln: folgt dem Finger, auch schräg, aber 4-fach verbunden (keine Diagonal-Lücken) */
  lineTiles(x0: number, y0: number, x1: number, y1: number): [number, number][] {
    const pts: [number, number][] = [[x0, y0]];
    let x = x0, y = y0;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x1 >= x0 ? 1 : -1, sy = y1 >= y0 ? 1 : -1;
    // Nahezu achsparallel: gerade ziehen
    if (dy <= 1 && dx > 3) { for (let i = 1; i <= dx; i++) pts.push([x0 + i * sx, y0]); return pts; }
    if (dx <= 1 && dy > 3) { for (let j = 1; j <= dy; j++) pts.push([x0, y0 + j * sy]); return pts; }
    let err = 0;
    const n = dx + dy;
    for (let k = 0; k < n; k++) {
      // Schritt in die Achse, die den Fehler kleiner hält
      const ex = Math.abs(err + dy), ey = Math.abs(err - dx);
      if (ex < ey) { x += sx; err += dy; } else { y += sy; err -= dx; }
      pts.push([x, y]);
    }
    return pts;
  }

  placeLine(type: string, pts: [number, number][]): number {
    let n = 0;
    for (const [x, y] of pts) if (this.place(type, x, y)) n++;
    if (n) this.emit('placed', type);
    return n;
  }

  removeBuilding(b: Building) {
    const d = this.def(b);
    for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) {
      const k = (b.y + j) * this.size + b.x + i;
      if (this.occ[k] === b.id) this.occ[k] = 0;
    }
    const idx = this.buildings.indexOf(b);
    if (idx >= 0) this.buildings.splice(idx, 1);
    this.bById.delete(b.id);
    this.netDirty = true; this.workDirty = true; this.horde.dirty = true;
    this.emit('remove', b);
  }

  demolish(b: Building) {
    if (b.id === this.coreId) return;
    const d = this.def(b);
    if (!b.started || b.built < 0.05) this.refund(d.cost, 1); // Rückgängig
    else this.refund(d.cost, 0.5 * (b.hp / b.maxHp));
    if (b.infected >= 0) { this.msg(`${d.name} niedergebrannt. Die Befallenen darin sind verbrannt.`, 'warn', b.x, b.y); this.killPeople(Math.round(this.occupants(b) * 0.5), 'silent'); this.fx.push({ k: 'fire', x: b.x + b.w / 2, y: b.y + b.h / 2, t: 0, d: 5 }); }
    this.removeBuilding(b);
  }

  repair(b: Building) {
    const d = this.def(b);
    const miss = 1 - b.hp / b.maxHp;
    if (miss <= 0.01) return false;
    const c: Cost = {};
    for (const k in d.cost) (c as any)[k] = Math.ceil((d.cost as any)[k] * miss * 0.5);
    if (!this.canAfford(c)) { this.msg('Nicht genug Material für die Reparatur.', 'warn'); return false; }
    this.pay(c); b.hp = b.maxHp; return true;
  }

  construction(dt: number) {
    let sites = 0;
    for (const b of this.buildings) if (b.built < 1) sites++;
    if (!sites) return;
    const crew = Math.max(2, this.builders);
    const speed = Math.min(1.5, Math.max(0.15, crew / (sites * 2)));
    for (const b of this.buildings) {
      if (b.built >= 1) continue;
      const d = this.def(b);
      b.started = true;
      const add = dt / Math.max(0.5, d.buildTime) * speed;
      b.built = Math.min(1, b.built + add);
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * add * 0.85);
      if (b.built >= 1) {
        this.stats.built++;
        this.netDirty = true; this.workDirty = true; this.horde.dirty = true;
        this.emit('finished', b);
      }
    }
  }

  // ---------- Netzwerk: Druck, Wärme, Lärm, Lager, Innenraum ----------
  recomputeNetwork() {
    const s = this.size, N = s * s;
    const nd = this.netDist;
    nd.fill(-1);
    const core = this.core ?? this.buildings.find(b => b.type === 'kern');
    if (!core) return;
    // 0-1-BFS über Rohre, Kern und Verstärker
    const dq = new Int32Array(N * 2); let h = N, tl = N;
    const isNet = (k: number) => {
      const id = this.occ[k]; if (!id) return 0;
      const b = this.bById.get(id)!; if (b.built < 1) return 0;
      const d = this.def(b);
      return d.pipe ? 1 : d.booster ? 2 : d.core ? 3 : 0;
    };
    const coreTiles: number[] = [];
    for (let j = 0; j < core.h; j++) for (let i = 0; i < core.w; i++) coreTiles.push((core.y + j) * s + core.x + i);
    for (const k of coreTiles) { nd[k] = 0; dq[tl++] = k; }
    while (h < tl) {
      const k = dq[h++];
      const x = k % s, y = (k / s) | 0;
      for (let q = 0; q < 4; q++) {
        const nx = x + DX4[q], ny = y + DY4[q];
        if (!this.inBounds(nx, ny)) continue;
        const nk = ny * s + nx;
        const t = isNet(nk);
        if (!t) continue;
        const nv = t >= 2 ? 0 : nd[k] + 1;
        if (nd[nk] === -1 || nv < nd[nk]) {
          nd[nk] = nv;
          if (nv === 0) dq[--h] = nk; else dq[tl++] = nk;
        }
      }
    }
    // Versorgung
    const R = this.research;
    let supply = 60 + (R.has('kern1') ? 60 : 0) + (R.has('kern2') ? 80 : 0);
    if (this.overdrive) supply *= 1.6;
    if (this.frozen || this.res.kohle <= 0) supply = 0;
    let boosters = 0;
    for (const b of this.buildings) if (b.built >= 1 && this.def(b).booster && nd[b.y * s + b.x] >= 0) boosters++;
    supply += boosters * 15 * (supply > 0 ? 1 : 0);
    this.corePressure = supply;
    // Bedarf und Anschluss
    let demand = 0;
    for (const b of this.buildings) {
      const d = this.def(b);
      b.connected = false;
      if (!d.pressure && !d.tower?.needsPressure) continue;
      if (b.built < 1) continue;
      let best = 999;
      for (let j = -1; j <= b.h; j++) for (let i = -1; i <= b.w; i++) {
        if ((i === -1 || i === b.w) && (j === -1 || j === b.h)) continue;
        if (i >= 0 && i < b.w && j >= 0 && j < b.h) continue;
        const tx = b.x + i, ty = b.y + j;
        if (!this.inBounds(tx, ty)) continue;
        const v = nd[ty * s + tx];
        if (v >= 0 && v < best) best = v;
      }
      if (best < 999) {
        b.connected = true;
        (b as any)._nd = best;
        const isProd = !d.tower && !d.trap && !d.airship;
        if (!(this.valveDefense && isProd)) demand += (d.pressure ?? d.tower!.needsPressure!);
      }
    }
    this.pressureSupply = supply; this.pressureDemand = demand;
    this.pressureRatio = demand > 0 ? Math.min(1, supply / demand) : (supply > 0 ? 1 : 0);
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!b.connected) { b.pressure = 0; continue; }
      const isProd = !d.tower && !d.trap && !d.airship;
      if (this.valveDefense && isProd) { b.pressure = 0; continue; }
      const distF = Math.max(0.25, 1 - ((b as any)._nd ?? 0) / 48);
      b.pressure = this.pressureRatio * distF * (this.valveDefense && !isProd ? 1.3 : 1);
    }
    // Wärme
    this.heat.fill(0);
    const stampHeat = (cx: number, cy: number, r: number) => {
      for (let j = Math.floor(cy - r); j <= cy + r; j++) for (let i = Math.floor(cx - r); i <= cx + r; i++) {
        if (!this.inBounds(i, j)) continue;
        if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 <= r * r) this.heat[j * s + i] = 1;
      }
    };
    if (supply > 0) {
      stampHeat(core.x + 1.5, core.y + 1.5, 8 + (R.has('kern1') ? 3 : 0) + (this.overdrive ? 3 : 0));
      for (let k = 0; k < N; k++) if (nd[k] >= 0 && nd[k] < 30) { const x = k % s, y = (k / s) | 0; stampHeat(x + 0.5, y + 0.5, 1.5); }
    }
    for (const b of this.buildings) {
      const d = this.def(b);
      if (b.built < 1) continue;
      if (d.booster && supply > 0) stampHeat(b.x + 1, b.y + 1, 5);
      if (d.beacon && this.res.kohle > 0) stampHeat(b.x + b.w / 2, b.y + b.h / 2, d.id === 'tempel' ? 8 : this.mods.beaconR * 0.7);
    }
    // Lärm
    this.noise.fill(0);
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!d.noise || b.built < 1) continue;
      const r = d.noise * 2.4;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      for (let j = Math.floor(cy - r); j <= cy + r; j++) for (let i = Math.floor(cx - r); i <= cx + r; i++) {
        if (!this.inBounds(i, j)) continue;
        if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 <= r * r) { const k = j * s + i; this.noise[k] = Math.min(255, this.noise[k] + d.noise); }
      }
    }
    // Lager-Abdeckung und Kapazität
    const stores = this.buildings.filter(b => this.def(b).storage && b.built >= 1);
    this.cap = stores.reduce((a, b) => a + this.def(b).storage!, 0);
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!d.produce) { b.covered = true; continue; }
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      b.covered = stores.some(st => Math.hypot(st.x + st.w / 2 - cx, st.y + st.h / 2 - cy) <= this.def(st).storageRadius!);
    }
    // Außenbereich (Flutfüllung vom Kartenrand)
    const out = this.outside; out.fill(0);
    const q = new Int32Array(N); let qh = 0, qt = 0;
    const blocked = (k: number) => {
      const id = this.occ[k];
      if (!id) return false;
      const d = this.def(this.bById.get(id)!);
      return !d.pipe && !d.trap;
    };
    for (let i = 0; i < s; i++) for (const k of [i, (s - 1) * s + i, i * s, i * s + s - 1]) if (!out[k] && !blocked(k)) { out[k] = 1; q[qt++] = k; }
    while (qh < qt) {
      const k = q[qh++]; const x = k % s, y = (k / s) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d], ny = y + DY4[d];
        if (!this.inBounds(nx, ny)) continue;
        const nk = ny * s + nx;
        if (out[nk] || blocked(nk)) continue;
        out[nk] = 1; q[qt++] = nk;
      }
    }
    // Wohnraum
    let housing = 0;
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!d.housing || b.built < 1 || b.infected >= 0) continue;
      housing += d.housing * (d.pressure && b.pressure < 0.3 ? 0.5 : 1);
    }
    this.housing = Math.floor(housing);
    this.homeless = Math.max(0, this.popTotal() - this.housing);
    this.emit('network');
  }

  insideWalls(tx: number, ty: number) { return !this.outside[ty * this.size + tx] && !this.occ[ty * this.size + tx]; }

  // ---------- Arbeitskraft ----------
  assignWorkers() {
    const P = this.people;
    const healthyFrac = (P.arbeiter + P.ingenieure) > 0 ? 1 - P.krank / (P.arbeiter + P.ingenieure) : 0;
    let free = Math.floor(P.arbeiter * healthyFrac) + P.automaten + (this.laws.has('kinderarbeit') ? Math.floor(P.kinder * 0.7) : 0);
    let eng = Math.floor(P.ingenieure * healthyFrac);
    for (const e of this.scoutsOut) free -= e.people;
    free = Math.max(0, free);
    const list = this.buildings.filter(b => b.built >= 1 && b.infected < 0);
    for (const b of list) { b.workers = 0; b.guards = 0; }
    // Wachen zuerst (Verteidigung)
    const byPrio = (a: Building, b: Building) => b.prio - a.prio || a.id - b.id;
    const guardList = list.filter(b => this.def(b).guards).sort(byPrio);
    for (const b of guardList) {
      if (b.prio === 0) continue;
      const n = Math.min(this.def(b).guards!, free);
      b.guards = n; free -= n;
    }
    // Forschung mit Ingenieuren
    const resList = list.filter(b => this.def(b).research).sort(byPrio);
    for (const b of resList) {
      if (b.prio === 0) continue;
      const n = Math.min(this.def(b).workers!, eng);
      b.workers = n; eng -= n;
    }
    free += eng; // übrige Ingenieure helfen überall
    const workList = list.filter(b => this.def(b).workers && !this.def(b).research).sort(byPrio);
    for (const b of workList) {
      if (b.prio === 0) continue;
      const n = Math.min(this.def(b).workers!, free);
      b.workers = n; free -= n;
    }
    this.idle = free;
    this.builders = free;
    this.sickRatio = 1 - healthyFrac;
    this.homeless = Math.max(0, this.popTotal() - this.housing);
  }

  occupants(b: Building) {
    const d = this.def(b);
    let n = b.workers + b.guards;
    if (d.housing) n += Math.round(d.housing * Math.min(1, this.popTotal() / Math.max(1, this.housing)));
    return n;
  }

  // ---------- Produktion ----------
  production(dt: number) {
    const m = this.mods;
    const work = this.isWork() ? 1 : m.nightWork;
    const f0 = dt / 10 * work * m.prod; // 1 Arbeitsstunde = 10 s
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!d.produce || b.built < 1 || b.infected >= 0 || !d.workers) continue;
      let eff = b.workers / d.workers * b.needF * (b.covered ? 1 : 0.6);
      if (d.pressure) eff *= b.pressure;
      if (eff <= 0) continue;
      // Eingänge prüfen
      if (d.consume) {
        for (const k in d.consume) {
          const need = (d.consume as any)[k] * f0 * eff;
          const have = this.res[k as Res];
          if (have < need) eff *= have / need;
        }
        for (const k in d.consume) this.res[k as Res] = Math.max(0, this.res[k as Res] - (d.consume as any)[k] * f0 * eff);
      }
      for (const k in d.produce) {
        const r = k as Res;
        const cap = r === 'aetherit' ? 200 : r === 'nahrung' ? this.cap * 1.5 : this.cap;
        this.res[r] = Math.min(cap, this.res[r] + (d.produce as any)[k] * f0 * eff);
      }
    }
  }

  researchTick(dt: number) {
    let rate = 0;
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!d.research || b.built < 1) continue;
      let r = d.research * b.workers;
      if (d.pressure) r *= Math.max(0.2, b.pressure);
      rate += r;
    }
    rate *= this.mods.research;
    this.researchRate = rate; // Punkte pro Arbeitsstunde
    if (!this.researching || !this.isWork()) return;
    this.researchProgress += rate * dt / 10;
    const t = TMAP[this.researching];
    if (this.researchProgress >= t.cost) {
      this.research.add(t.id);
      this.msg(`Forschung abgeschlossen: ${t.name}.`, 'good');
      this.researching = null; this.researchProgress = 0;
      this.factions.gilde = Math.min(100, this.factions.gilde + 3);
      this.netDirty = true;
      this.emit('research', t);
    }
  }

  startResearch(id: string): string | null {
    const t = TMAP[id];
    if (!t || this.research.has(id)) return 'Bereits erforscht';
    if (this.researching === id) return null;
    if (!t.req.every(r => this.research.has(r))) return 'Voraussetzungen fehlen';
    if (t.res && !this.canAfford(t.res)) return 'Material fehlt';
    if (this.researching) { const old = TMAP[this.researching]; if (old.res) this.refund(old.res, 1); }
    if (t.res) this.pay(t.res);
    this.researching = id; this.researchProgress = 0;
    return null;
  }

  // ---------- Türme ----------
  towers(dt: number) {
    const H = this.horde;
    const dark = this.isDark();
    for (const b of this.buildings) {
      const d = this.def(b);
      if (b.fireT > 0) b.fireT -= dt;
      // Fallen: Geysir
      if (d.trap === 'geysir' && b.built >= 1) {
        b.cd -= dt;
        if (b.cd <= 0 && b.pressure > 0.1) {
          let hit = false;
          H.query(b.x + 0.5, b.y + 0.5, 1.6, (i) => {
            if (EMAP[ENEMIES[H.type[i]].id].air) return;
            const dx = H.x[i] - b.x - 0.5, dy = H.y[i] - b.y - 0.5, dd = Math.hypot(dx, dy) + 0.01;
            const push = ENEMIES[H.type[i]].boss ? 0.5 : 3;
            const nx = H.x[i] + dx / dd * push, ny = H.y[i] + dy / dd * push;
            if (this.walkable(nx | 0, ny | 0) && !this.occ[(ny | 0) * this.size + (nx | 0)]) { H.x[i] = nx; H.y[i] = ny; }
            H.damage(i, 18, 'heavy'); hit = true;
          });
          if (hit) { b.cd = 3; this.fx.push({ k: 'steam', x: b.x + 0.5, y: b.y + 0.5, t: 0, d: 0.8 }); }
        }
        continue;
      }
      const td = d.tower;
      if (!td || b.built < 1 || b.infected >= 0) continue;
      const crew = d.guards ? b.guards / d.guards : 1;
      if (crew <= 0) continue;
      let rateMult = crew * this.mods.towerRate;
      if (td.needsPressure) rateMult *= b.pressure > 0.05 ? Math.min(1.3, 0.35 + b.pressure * 0.65) : 0.25;
      if (this.overdrive && td.needsPressure) rateMult *= 1.35;
      const hero = this.units.find(u => u.type === 'kommandant');
      if (hero && Math.hypot(hero.x - b.x, hero.y - b.y) < 7) rateMult *= 1.25;
      b.cd -= dt * rateMult;
      if (b.cd > 0) continue;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      let range = td.range;
      if (dark && !this.heat[b.y * this.size + b.x]) range *= this.storm ? 0.75 : 0.9;
      const tgt = H.nearest(cx, cy, range, td.minRange ?? 0, !!td.air);
      if (tgt < 0) {
        // Flammenturm säubert ohne Ziel auch Gebäude
        if (td.flame) this.cleanseNear(cx, cy, td.range, dt * 4);
        b.cd = 0.2; continue;
      }
      const ex = H.x[tgt], ey = H.y[tgt];
      b.angle = Math.atan2(ey - cy, ex - cx);
      b.fireT = 0.12;
      b.cd = td.rate;
      this.fire(td.proj, cx, cy, ex, ey, td.dmg, td.aoe ?? 0, td.chain ?? 0, tgt);
      if (td.flame) this.cleanseNear(cx, cy, td.range, td.rate * 6);
    }
  }

  fire(proj: string, x: number, y: number, ex: number, ey: number, dmg: number, aoe: number, chain: number, tgt: number, friendly = false) {
    const H = this.horde;
    switch (proj) {
      case 'bolt': case 'bullet':
        H.damage(tgt, dmg, 'pierce');
        this.fx.push({ k: proj, x, y, x2: ex, y2: ey, t: 0, d: proj === 'bolt' ? 0.25 : 0.08 });
        this.emit('sfx', proj === 'bolt' ? 'ballista' : 'gatling');
        break;
      case 'shell': {
        const tt = 0.35;
        this.impacts.push({ x: ex, y: ey, t: tt, aoe, dmg, kind: 'heavy', friendly, wallHit: friendly });
        this.fx.push({ k: 'shell', x, y, x2: ex, y2: ey, t: 0, d: tt });
        this.emit('sfx', 'cannon');
        break;
      }
      case 'mortar': {
        const tt = 1.4;
        this.impacts.push({ x: ex, y: ey, t: tt, aoe, dmg, kind: 'heavy' });
        this.fx.push({ k: 'mortar', x, y, x2: ex, y2: ey, t: 0, d: tt });
        this.emit('sfx', 'mortar');
        break;
      }
      case 'flame':
        H.query(ex, ey, aoe, (i) => { H.damage(i, dmg, 'fire'); });
        this.fx.push({ k: 'flame', x, y, x2: ex, y2: ey, t: 0, d: 0.3 });
        if (this.tick % 4 === 0) this.emit('sfx', 'flame');
        break;
      case 'tesla': {
        const hit = new Set<number>([H.uid[tgt]]);
        const pts = [x, y, ex, ey];
        H.damage(tgt, dmg, 'energy');
        let cur = tgt;
        for (let c = 1; c < chain; c++) {
          let best = -1, bd = 9;
          H.query(H.x[cur], H.y[cur], 3, (i, d2) => { if (!hit.has(H.uid[i]) && H.hp[i] > 0 && d2 < bd) { bd = d2; best = i; } });
          if (best < 0) break;
          hit.add(H.uid[best]); H.damage(best, dmg * 0.85, 'energy');
          pts.push(H.x[best], H.y[best]); cur = best;
        }
        this.fx.push({ k: 'tesla', x, y, t: 0, d: 0.35, pts });
        this.emit('sfx', 'tesla');
        break;
      }
    }
  }

  impactsStep(dt: number) {
    const H = this.horde;
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const m = this.impacts[i];
      m.t -= dt;
      if (m.t > 0) continue;
      this.impacts.splice(i, 1);
      H.query(m.x, m.y, m.aoe, (j, d2) => { H.damage(j, m.dmg * (1 - Math.sqrt(d2) / (m.aoe + 0.5) * 0.5), m.kind); });
      this.fx.push({ k: 'boom', x: m.x, y: m.y, t: 0, d: 0.6, n: m.aoe });
      if (m.wallHit) {
        // Grenadiere beschädigen eigene Mauern
        const r = Math.ceil(m.aoe);
        for (let yy = Math.floor(m.y - r); yy <= m.y + r; yy++) for (let xx = Math.floor(m.x - r); xx <= m.x + r; xx++) {
          if (!this.inBounds(xx, yy)) continue;
          const id = this.occ[yy * this.size + xx]; if (!id) continue;
          const b = this.bById.get(id)!;
          if (this.def(b).wall && Math.hypot(xx + 0.5 - m.x, yy + 0.5 - m.y) <= m.aoe) this.hitBuilding(b, m.dmg * 0.25);
        }
      }
      if (m.aoe >= 2.5) this.emit('sfx', 'boom');
    }
  }

  triggerMine(b: Building) {
    if (b.built < 1 || b.hp <= 0) return;
    b.hp = 0;
    this.impacts.push({ x: b.x + 0.5, y: b.y + 0.5, t: 0, aoe: 2.6, dmg: 260, kind: 'heavy' });
    this.removeBuilding(b);
    this.emit('sfx', 'boom');
  }

  cleanseNear(x: number, y: number, r: number, amount: number) {
    for (const b of this.buildings) {
      if (b.infected < 0 && b.infection <= 0) continue;
      if (Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y) > r + 1.5) continue;
      b.infection = Math.max(0, b.infection - amount * 5);
      if (b.infected >= 0) { b.cleanse += amount; if (b.cleanse >= 6) { b.infected = -1; b.cleanse = 0; b.infection = 0; b.hp *= 0.7; this.msg(`${this.def(b).name} wurde ausgebrannt und gesäubert.`, 'good', b.x, b.y); this.workDirty = true; this.netDirty = true; } }
    }
  }

  // ---------- Gegner treffen Gebäude ----------
  hitBuilding(b: Building, dmg: number) {
    b.hp -= dmg; b.lastHit = this.tick;
    if (b.hp <= 0) this.destroyBuilding(b);
  }

  enemyHitsBuilding(b: Building, dmg: number, d: EnemyDef, ei: number) {
    if (!this.bById.has(b.id)) return;
    const bd = this.def(b);
    const mult = bd.wall ? (d.wallDmg ?? 1) : 1;
    b.hp -= dmg * mult;
    b.lastHit = this.tick;
    if (this.laws.has('milizen') && !bd.wall && (bd.housing || bd.workers)) this.horde.damage(ei, 4, 'pierce');
    if (!bd.wall && !bd.tower && b.id !== this.coreId && this.occupants(b) > 0 && b.infected < 0) {
      b.infection += dmg * 0.7;
      if (b.infection >= Math.min(110, b.maxHp * 0.5)) this.infect(b);
    }
    if (b.id === this.coreId && this.tick % 30 === 0) this.msg('Der Dampfkern wird angegriffen!', 'danger', b.x + 1, b.y + 1);
    if (b.hp <= 0) this.destroyBuilding(b, true);
  }

  infect(b: Building) {
    if (b.infected >= 0) return;
    b.infected = 24;
    this.msg(`Infektion! ${this.def(b).name} ist befallen. Ausbrennen, Medizin oder abreißen!`, 'danger', b.x, b.y);
    this.workDirty = true; this.netDirty = true;
    this.requestPause('Infektion in der Kolonie');
    this.emit('sfx', 'alarm');
  }

  cureWithMedicine(b: Building) {
    if (b.infected < 0) return false;
    if (this.res.medizin < 8) { this.msg('Zu wenig Medizin (8 nötig).', 'warn'); return false; }
    this.res.medizin -= 8; b.infected = -1; b.infection = 0; b.cleanse = 0;
    this.msg(`${this.def(b).name} wurde mit Medizin gerettet.`, 'good', b.x, b.y);
    this.workDirty = true; this.netDirty = true;
    return true;
  }

  infectionStep(dt: number) {
    for (const b of [...this.buildings]) {
      if (b.infected < 0) { if (b.infection > 0) b.infection = Math.max(0, b.infection - dt * 0.5); continue; }
      b.infected -= dt;
      // Flammenträger in der Nähe säubern
      for (const u of this.units) if (u.type === 'flammentraeger' && Math.hypot(u.x - b.x - b.w / 2, u.y - b.y - b.h / 2) < 3.5) { b.cleanse += dt; u.fireT = 0.2; if (this.tick % 3 === 0) this.fx.push({ k: 'flame', x: u.x, y: u.y, x2: b.x + b.w / 2, y2: b.y + b.h / 2, t: 0, d: 0.3 }); }
      if (b.cleanse >= 6) { b.infected = -1; b.cleanse = 0; b.infection = 0; this.msg(`${this.def(b).name} wurde gesäubert.`, 'good', b.x, b.y); this.workDirty = true; this.netDirty = true; continue; }
      if (b.infected <= 0) this.destroyBuilding(b, true, true);
    }
  }

  destroyBuilding(b: Building, byEnemy = false, burst = false) {
    if (!this.bById.has(b.id)) return;
    const d = this.def(b);
    if (b.id === this.coreId) { b.hp = 0; return; }
    const occ = this.occupants(b);
    this.removeBuilding(b);
    this.fx.push({ k: 'collapse', x: b.x + b.w / 2, y: b.y + b.h / 2, t: 0, d: 1.2, n: Math.max(b.w, b.h) });
    if (byEnemy && occ > 0 && !d.wall) {
      const n = Math.min(Math.ceil(occ * 0.6), 20);
      this.killPeople(n, 'silent');
      for (let k = 0; k < n; k++) this.horde.spawn(this.rng.chance(0.8) ? 0 : 1, b.x + this.rng.range(0, b.w), b.y + this.rng.range(0, b.h), ST_HUNT, 1);
      this.msg(`${d.name} ist gefallen. ${n} Kolonisten wurden zu Befallenen!`, 'danger', b.x, b.y);
      this.requestPause('Gebäude überrannt');
      this.emit('sfx', 'alarm');
    } else if (byEnemy) {
      if (d.wall) { if (this.tick % 20 === 0) this.msg(`${d.name} durchbrochen!`, 'danger', b.x, b.y); }
      else this.msg(`${d.name} zerstört.`, 'warn', b.x, b.y);
    }
    void burst;
  }

  buildingInRadius(x: number, y: number, r: number): Building | null {
    let best: Building | null = null, bd = r * r;
    // Abtastung im Raster
    const s = this.size, ri = Math.ceil(r);
    for (let j = -ri; j <= ri; j += 1) for (let i = -ri; i <= ri; i += 1) {
      const tx = (x + i) | 0, ty = (y + j) | 0;
      if (!this.inBounds(tx, ty)) continue;
      const id = this.occ[ty * s + tx]; if (!id) continue;
      const d2 = i * i + j * j;
      if (d2 >= bd) continue;
      const b = this.bById.get(id)!; const d = this.def(b);
      if (d.wall || d.pipe || d.trap) continue;
      best = b; bd = d2;
    }
    return best;
  }

  nearestBuilding(x: number, y: number, walls: boolean): Building | null {
    let best: Building | null = null, bd = Infinity;
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!walls && (d.wall || d.pipe || d.trap)) continue;
      const dd = (b.x + b.w / 2 - x) ** 2 + (b.y + b.h / 2 - y) ** 2;
      if (dd < bd) { bd = dd; best = b; }
    }
    return best;
  }

  spitAt(i: number, b: Building) {
    const H = this.horde;
    const tx = b.x + b.w / 2, ty = b.y + b.h / 2;
    this.fx.push({ k: 'spit', x: H.x[i], y: H.y[i], x2: tx, y2: ty, t: 0, d: 0.9 });
    const d = this.def(b);
    b.hp -= 10; b.lastHit = this.tick;
    if (!d.wall && !d.tower && b.id !== this.coreId && this.occupants(b) > 0) { b.infection += 14; if (b.infection >= Math.min(110, b.maxHp * 0.5)) this.infect(b); }
    if (b.hp <= 0) this.destroyBuilding(b, true);
  }

  nightDrift(x: number, y: number) {
    if (!this.isDark()) return false;
    const c = this.size / 2;
    const d = Math.hypot(x - c, y - c);
    if (this.day < 3) return false;
    return d < 30 + this.colonyRadius() && this.rng.chance(0.0012 * (this.day / 12 + 1));
  }

  onBreach(x: number, y: number) {
    this.stats.breaches++;
    this.lastBreachT = this.tick;
    this.msg('Durchbruch! Befallene sind innerhalb der Mauern!', 'danger', x, y);
    this.requestPause('Mauerdurchbruch');
    this.emit('breach');
  }

  onEnemyDeath(x: number, y: number, t: number) {
    if (ENEMIES[t].boss) { this.msg('Ein Koloss ist gefallen!', 'good', x, y); this.hope = Math.min(100, this.hope + 3); }
    if (this.fx.length < 500) this.fx.push({ k: 'death', x, y, t: 0, d: 0.7 });
  }

  // ---------- Einheiten ----------
  spawnUnit(def: UnitDef, x: number, y: number): Unit {
    const u: Unit = { id: this.nextId++, type: def.id, x, y, hp: def.hp, maxHp: def.hp, path: [], cd: 0, sel: false, group: 0, hold: false, angle: 0, moving: false, fireT: 0 };
    this.units.push(u);
    return u;
  }
  udef(u: Unit): UnitDef { return u.type === 'kommandant' ? HERO : UMAP[u.type]; }

  unitNear(x: number, y: number, r: number): Unit | null {
    for (const u of this.units) if (Math.abs(u.x - x) < r && Math.abs(u.y - y) < r) return u;
    return null;
  }

  enemyHitsUnit(u: Unit, dmg: number, _t: number) {
    const d = this.udef(u);
    u.hp -= dmg * (1 - (d.armor ?? 0));
    if (u.hp <= 0) {
      this.units.splice(this.units.indexOf(u), 1);
      if (u.type === 'kommandant') {
        this.msg('Der Kommandant ist gefallen! Die Kolonie verliert ihren Halt.', 'danger', u.x, u.y);
        this.hope = Math.max(0, this.hope - 18); this.heroDeadUntil = this.day + 2;
        this.factions.wache = Math.max(0, this.factions.wache - 15);
      } else {
        this.stats.deaths++;
        this.hope = Math.max(0, this.hope - 0.8);
        this.msg(`${d.name} gefallen.`, 'warn', u.x, u.y);
        // Gefallene erheben sich
        this.horde.spawn(EIDX.schlurfer, u.x, u.y, ST_HUNT, 1);
      }
    }
  }

  passableForUnits(k: number) {
    const t = this.map.tiles[k];
    if (t === T.WATER || t === T.CLIFF) return false;
    const id = this.occ[k]; if (!id) return true;
    const d = this.def(this.bById.get(id)!);
    return !!(d.pipe || d.trap || d.gate);
  }

  findPath(sx: number, sy: number, tx: number, ty: number): number[] {
    const s = this.size;
    const start = (sy | 0) * s + (sx | 0);
    let goal = (ty | 0) * s + (tx | 0);
    if (!this.inBounds(tx | 0, ty | 0)) return [];
    if (!this.passableForUnits(goal)) {
      // nächstes freies Feld suchen
      let found = -1;
      for (let r = 1; r < 4 && found < 0; r++) for (let j = -r; j <= r && found < 0; j++) for (let i = -r; i <= r; i++) {
        const x = (tx | 0) + i, y = (ty | 0) + j;
        if (this.inBounds(x, y) && this.passableForUnits(y * s + x)) { found = y * s + x; break; }
      }
      if (found < 0) return [];
      goal = found;
    }
    const open = new Map<number, number>();
    const g = new Map<number, number>([[start, 0]]);
    const from = new Map<number, number>();
    const gx = goal % s, gy = (goal / s) | 0;
    const hf = (k: number) => Math.hypot(k % s - gx, ((k / s) | 0) - gy);
    open.set(start, hf(start));
    let iter = 0;
    while (open.size && iter++ < 6000) {
      let cur = -1, cf = Infinity;
      for (const [k, f] of open) if (f < cf) { cf = f; cur = k; }
      if (cur === goal) break;
      open.delete(cur);
      const cx = cur % s, cy = (cur / s) | 0;
      for (let q = 0; q < 8; q++) {
        const nx = cx + [1, 1, 0, -1, -1, -1, 0, 1][q], ny = cy + [0, 1, 1, 1, 0, -1, -1, -1][q];
        if (!this.inBounds(nx, ny)) continue;
        const nk = ny * s + nx;
        if (!this.passableForUnits(nk)) continue;
        if (q & 1 && (!this.passableForUnits(cy * s + nx) || !this.passableForUnits(ny * s + cx))) continue;
        const ng = g.get(cur)! + (q & 1 ? 1.414 : 1);
        if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); from.set(nk, cur); open.set(nk, ng + hf(nk)); }
      }
    }
    if (!from.has(goal)) return [];
    const path: number[] = [];
    for (let k = goal; k !== start; k = from.get(k)!) path.push(k);
    return path.reverse();
  }

  orderMove(units: Unit[], tx: number, ty: number) {
    const n = units.length;
    units.forEach((u, i) => {
      const a = i / Math.max(1, n) * Math.PI * 2, r = n > 1 ? 0.8 + Math.floor(i / 8) * 0.8 : 0;
      const px = tx + Math.cos(a) * r, py = ty + Math.sin(a) * r;
      u.path = this.findPath(u.x, u.y, px, py);
      u.hold = false; u.hx = px; u.hy = py; u.chase = false;
    });
  }

  unitsStep(dt: number) {
    const H = this.horde, s = this.size;
    for (const u of this.units) {
      const d = this.udef(u);
      u.cd -= dt; if (u.fireT > 0) u.fireT -= dt;
      u.moving = false;
      if (u.path.length) {
        const k = u.path[0];
        const tx = k % s + 0.5, ty = ((k / s) | 0) + 0.5;
        const dx = tx - u.x, dy = ty - u.y, dd = Math.hypot(dx, dy);
        const sp = d.speed * (this.heat[(u.y | 0) * s + (u.x | 0)] ? 1.1 : 1);
        if (dd < 0.1) u.path.shift();
        else { const st = Math.min(dd, sp * dt); u.x += dx / dd * st; u.y += dy / dd * st; u.angle = Math.atan2(dy, dx); u.moving = true; }
        if (u.path.length > 2 && !u.chase) continue; // im Marsch nicht feuern
      }
      // Selbstständig verteidigen: nahe Befallene verfolgen, danach zum Posten zurück
      if (!u.hold && ((this.tick + u.id) % 10) === 0 && (!u.path.length || u.chase)) {
        if (u.hx === undefined) { u.hx = u.x; u.hy = u.y; }
        const air = !!d.air || !!d.flame;
        if (H.nearest(u.x, u.y, d.range * 0.9, 0, air) < 0) {
          const far = H.nearest(u.hx, u.hy!, d.range + 7, 0, air);
          if (far >= 0) { u.path = this.findPath(u.x, u.y, H.x[far], H.y[far]).slice(0, 6); u.chase = true; }
          else if (Math.hypot(u.x - u.hx, u.y - u.hy!) > 1.5) { u.path = this.findPath(u.x, u.y, u.hx, u.hy!); u.chase = false; }
        } else if (u.chase) u.path = [];
      }
      if (u.cd > 0) continue;
      const tgt = H.nearest(u.x, u.y, d.range, 0, !!d.air || !!d.flame);
      if (tgt < 0) continue;
      const ex = H.x[tgt], ey = H.y[tgt];
      u.angle = Math.atan2(ey - u.y, ex - u.x);
      u.fireT = 0.12;
      let rate = d.rate;
      const hero = this.units.find(x => x.type === 'kommandant');
      if (hero && hero !== u && Math.hypot(hero.x - u.x, hero.y - u.y) < 7) rate /= 1.25;
      if (this.laws.has('f_glaubensstaat')) rate /= 1.3;
      u.cd = rate;
      if (d.flame) this.fire('flame', u.x, u.y, ex, ey, d.dmg, d.aoe ?? 1, 0, tgt);
      else if (d.aoe) this.fire('shell', u.x, u.y, ex, ey, d.dmg, d.aoe, 0, tgt, u.type === 'grenadier');
      else this.fire('bullet', u.x, u.y, ex, ey, d.dmg, 0, 0, tgt);
    }
    // Kommandant kehrt zurück
    if (this.heroDeadUntil > 0 && this.day >= this.heroDeadUntil && !this.units.some(u => u.type === 'kommandant')) {
      this.heroDeadUntil = -1;
      this.spawnUnit(HERO, this.core.x + 1.5, this.core.y + 4);
      this.msg('Ein neuer Kommandant hat das Kommando übernommen.', 'good');
    }
  }

  train(b: Building, unitId: string): string | null {
    const d = UMAP[unitId];
    if (!d) return 'Unbekannt';
    if (d.unlock && !this.research.has(d.unlock)) return 'Erfordert ' + TMAP[d.unlock].name;
    if (this.people.arbeiter - Math.ceil(this.people.krank) < 1) return 'Keine gesunden Arbeiter';
    const m = this.mods.unitCost;
    if (!this.canAfford(d.cost, m)) return 'Material fehlt';
    this.pay(d.cost, m);
    this.people.arbeiter--; this.workDirty = true;
    b.queue.push({ unit: unitId, t: d.trainTime });
    return null;
  }

  trainingStep(dt: number) {
    for (const b of this.buildings) {
      if (!b.queue.length || b.built < 1) continue;
      const q = b.queue[0];
      q.t -= dt;
      if (q.t <= 0) {
        b.queue.shift();
        const u = this.spawnUnit(UMAP[q.unit], b.x + b.w / 2, b.y + b.h + 0.6);
        u.path = this.findPath(u.x, u.y, u.x, u.y + 1);
        this.msg(`${UMAP[q.unit].name} ausgebildet.`, 'info', u.x, u.y);
      }
    }
  }

  airshipStrike(x: number, y: number): string | null {
    if (!this.count('luftschiffhafen')) return 'Kein Luftschiffmast';
    if (!this.airshipReady) return 'Das Luftschiff ist heute schon geflogen';
    this.airshipReady = false;
    for (let k = 0; k < 9; k++) {
      const a = this.rng.range(0, 6.28), r = this.rng.range(0, 4);
      this.impacts.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, t: 1.2 + k * 0.25, aoe: 2.4, dmg: 160, kind: 'heavy' });
    }
    this.fx.push({ k: 'airship', x: this.core.x, y: this.core.y, x2: x, y2: y, t: 0, d: 4 });
    this.msg('Das Luftschiff wirft seine Bomben!', 'good', x, y);
    return null;
  }

  sendScouts(): string | null {
    if (this.scoutsOut.length >= 2) return 'Alle Späher sind unterwegs';
    if (this.idle < 3) return 'Zu wenige freie Arbeiter (3 nötig)';
    const c = this.size / 2;
    const cands = this.map.ruins.map((r, i) => ({ r, i })).filter(o => !o.r.looted && !this.scoutsOut.some(e => e.ruin === o.i));
    if (!cands.length) return 'Alle Ruinen sind erkundet';
    cands.sort((a, b) => Math.hypot(a.r.x - c, a.r.y - c) - Math.hypot(b.r.x - c, b.r.y - c));
    const t = cands[0];
    const dist = Math.hypot(t.r.x - c, t.r.y - c);
    const hours = Math.round(8 + dist / 3);
    this.scoutsOut.push({ ruin: t.i, back: this.day * 24 + this.hourInt + hours, people: 3 });
    this.workDirty = true;
    this.msg(`Drei Späher brechen zu den Ruinen im ${dirName(t.r.x - c, t.r.y - c)} auf. Rückkehr in ${hours} Stunden.`, 'info');
    return null;
  }

  expeditionReturns(e: Expedition) {
    this.scoutsOut.splice(this.scoutsOut.indexOf(e), 1);
    const r = this.map.ruins[e.ruin];
    r.looted = true;
    // Sicht aufdecken
    const s = this.size;
    for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
      const x = r.x + i, y = r.y + j;
      if (this.inBounds(x, y) && i * i + j * j <= 81) this.vis[y * s + x] |= 1;
    }
    const lost = this.rng.chance(0.15) ? 1 : 0;
    if (lost) this.killPeople(1, 'Expedition');
    const loot: Cost = {};
    const add = (k: Res, n: number) => { (loot as any)[k] = n; this.res[k] += n; };
    add('eisen', this.rng.int(10, 30));
    if (this.rng.chance(0.6)) add('bauteile', this.rng.int(5, 15));
    if (this.rng.chance(0.5)) add('aetherit', this.rng.int(3, 8));
    if (this.rng.chance(0.4)) add('medizin', this.rng.int(5, 12));
    let surv = 0;
    if (this.rng.chance(0.45)) { surv = this.rng.int(2, 7); this.people.arbeiter += surv; this.stats.refugees += surv; }
    const loreIds = ['tagebuch_ingenieur', 'zeitung_neuostend', 'blaupause_kern', 'brief_kaiser', 'tagebuch_kind', 'funk_kolonie', 'bericht_nebel', 'blaupause_tesla'];
    const fresh = loreIds.filter(l => !this.lore.has(l));
    let loreTxt = '';
    if (fresh.length) { const l = this.rng.pick(fresh); this.lore.add(l); loreTxt = ' Ein Archivfund wurde geborgen.'; this.emit('lore', l); }
    const lootTxt = Object.entries(loot).map(([k, v]) => `${v} ${RES_INFO[k as Res].name}`).join(', ');
    this.msg(`Die Späher sind zurück${lost ? ' – einer fehlt' : ''}: ${lootTxt}${surv ? `, ${surv} Überlebende` : ''}.${loreTxt}`, 'good', r.x, r.y);
    this.workDirty = true;
  }

  // ---------- Sicht ----------
  updateVisibility(full: boolean) {
    const s = this.size, V = this.vis;
    for (let k = 0; k < V.length; k++) V[k] &= 1;
    const dark = this.isDark();
    const f = (dark ? 0.7 : 1) * (this.storm ? 0.5 : 1);
    const stamp = (cx: number, cy: number, r: number) => {
      const r2 = r * r;
      for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(s - 1, cy + r); j++)
        for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(s - 1, cx + r); i++)
          if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 <= r2) V[j * s + i] = 3;
    };
    for (const b of this.buildings) {
      const d = this.def(b);
      if (!d.sight) continue;
      const full = d.id === 'wachturm' || d.beacon;
      const r = d.beacon ? Math.max(d.sight, this.mods.beaconR + 4) : d.sight;
      stamp(b.x + b.w / 2, b.y + b.h / 2, r * (full ? 1 : f));
    }
    for (const u of this.units) stamp(u.x, u.y, 7 * f);
    void full;
  }

  // ---------- Wellen ----------
  startWave() {
    const w = this.nextWave();
    if (!w) return;
    if (!this.waveAnnounced) { this.waveDir = w.final ? [0, 1, 2, 3] : [this.rng.int(0, 3)]; }
    this.waveActive = true;
    this.waveTimer = 0; this.wavePush = 0; this.waveSpawned = 0;
    const total = Math.round(w.size * this.settings.density);
    this.waveSpawnLeft = total;
    this.waveSpawnTimer = 0;
    this.msg(`${w.name}! Sie kommen aus ${this.waveDir.map(d => DIR_NAMES[d]).join(', ')}.`, 'danger');
    this.emit('waveStart', w);
    this.requestPause(w.name + ' beginnt');
  }

  /** Welle gilt als gebrochen, wenn es hell ist und höchstens 15 % der Angreifer leben */
  endWaveIfDone(): boolean {
    if (!this.waveActive || this.waveSpawnLeft > 0) return false;
    const w = this.nextWave()!;
    if (w.final && this.wavePush < 2) return false;
    if (this.isDark() || this.phase() === 'daemmerung') return false;
    const H = this.horde;
    let alive = 0; for (let i = 0; i < H.n; i++) if (H.wave[i]) alive++;
    if (alive > Math.max(6, w.size * this.settings.density * 0.15)) return false;
    this.waveActive = false;
    this.stats.wavesSurvived++;
    this.hope = Math.min(100, this.hope + 8);
    this.factions.wache = Math.min(100, this.factions.wache + 8);
    // Überlebende ziehen sich in den Nebel zurück: Unsichtbare verschwinden, Sichtbare werden zu Streunern am Rand
    for (let i = H.n - 1; i >= 0; i--) if (H.wave[i]) {
      const k = (H.y[i] | 0) * this.size + (H.x[i] | 0);
      if (!(this.vis[k] & 2)) H.remove(i);
      else { H.wave[i] = 0; }
    }
    if (w.final) { this.victory(); return true; }
    this.msg(`${w.name} überstanden. Die Kolonie atmet auf.`, 'good');
    this.emit('waveEnd', w);
    this.waveIdx++; this.waveAnnounced = false; this.horde.breachReported = false;
    return true;
  }

  colonyRadius() {
    const cx = this.core.x + 1.5, cy = this.core.y + 1.5;
    let r = 10;
    for (const b of this.buildings) { const d = Math.hypot(b.x - cx, b.y - cy); if (d > r) r = d; }
    return r;
  }

  spawnPoint(dir: number, dist: number): [number, number] {
    const c = this.core.x + 1.5, cy = this.core.y + 1.5;
    const base = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][dir];
    for (let k = 0; k < 30; k++) {
      const a = base + this.rng.range(-0.45, 0.45);
      const r = dist + this.rng.range(-3, 6);
      const x = Math.min(this.size - 4, Math.max(3, c + Math.cos(a) * r));
      const y = Math.min(this.size - 4, Math.max(3, cy + Math.sin(a) * r));
      if (this.walkable(x | 0, y | 0) && !this.occ[(y | 0) * this.size + (x | 0)] && this.horde.dist[(y | 0) * this.size + (x | 0)] < Infinity) return [x, y];
    }
    return [c, 4];
  }

  waveStep(dt: number) {
    if (!this.waveActive) return;
    this.waveTimer += dt;
    const w = this.nextWave()!;
    if (this.waveSpawnLeft <= 0) {
      // Große Flut: weitere Schübe
      if (w.final && this.wavePush < 2 && this.waveTimer > 120 * (this.wavePush + 1)) {
        this.wavePush++;
        this.waveSpawnLeft = Math.round(w.size * this.settings.density * (0.35 + this.wavePush * 0.15));
        this.msg(`Der ${this.wavePush + 1}. Schub der Großen Flut!`, 'danger');
        this.emit('waveStart', w);
      }
      return;
    }
    this.waveSpawnTimer -= dt;
    if (this.waveSpawnTimer > 0) return;
    this.waveSpawnTimer = 0.5;
    const dist = Math.min(this.size * 0.45, this.colonyRadius() + 40);
    const batch = Math.min(this.waveSpawnLeft, Math.max(4, Math.round(w.size * this.settings.density / 70)));
    const types = Object.entries(w.mix) as [string, number][];
    for (let k = 0; k < batch; k++) {
      let r = this.rng.next(), t = 'schlurfer';
      for (const [id, p] of types) { if (r < p) { t = id; break; } r -= p; }
      const dir = this.rng.pick(this.waveDir);
      const [x, y] = this.spawnPoint(dir, dist);
      this.horde.spawn(EIDX[t], x, y, ST_HUNT, 1);
    }
    // Kolosse garantiert
    if (w.mix.koloss && this.waveSpawned === 0) {
      const n = w.final ? 3 : 1;
      for (let k = 0; k < n; k++) { const [x, y] = this.spawnPoint(this.waveDir[k % this.waveDir.length], dist); this.horde.spawn(EIDX.koloss, x, y, ST_HUNT, 1); }
      this.msg('Ein Koloss walzt heran!', 'danger');
    }
    this.waveSpawnLeft -= batch; this.waveSpawned += batch;
  }

  nightRaid() {
    const n = Math.round((1 + this.day * 0.6) * this.settings.density);
    const dir = this.rng.int(0, 3);
    const dist = Math.min(this.size * 0.45, this.colonyRadius() + 28);
    for (let k = 0; k < n; k++) {
      const [x, y] = this.spawnPoint(dir, dist);
      const t = this.day > 20 && this.rng.chance(0.2) ? EIDX.laeufer : this.day > 35 && this.rng.chance(0.05) ? EIDX.spucker : EIDX.schlurfer;
      this.horde.spawn(t, x, y, ST_HUNT, 0);
    }
    // Nebel bringt neue Streuner an den Rand
    const c = this.size / 2;
    for (let k = 0; k < Math.round(10 * this.settings.density); k++) {
      const a = this.rng.range(0, 6.28), r = this.size * 0.45;
      const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r;
      if (this.walkable(x | 0, y | 0)) this.horde.spawn(0, x, y, ST_IDLE);
    }
  }

  // ---------- Gesetze ----------
  lawState(id: string): { ok: boolean; reason?: string } {
    const l = LMAP[id];
    if (!this.settings.laws) return { ok: false, reason: 'Gesetzbuch deaktiviert' };
    if (this.laws.has(id)) return { ok: false, reason: 'Erlassen' };
    if (l.excl && this.laws.has(l.excl)) return { ok: false, reason: 'Gesperrt durch ' + LMAP[l.excl].name };
    if (l.path && this.path !== l.path) return { ok: false, reason: l.path === 'maschine' ? 'Pfad der Maschine' : 'Pfad der Flamme' };
    if (l.req && !l.req.every(r => this.laws.has(r))) return { ok: false, reason: 'Erfordert ' + l.req.map(r => LMAP[r].name).join(', ') };
    if (this.lawCooldown > 0) return { ok: false, reason: `Nächstes Gesetz in ${this.lawCooldown} h` };
    return { ok: true };
  }

  enact(id: string): string | null {
    const st = this.lawState(id);
    if (!st.ok) return st.reason!;
    const l = LMAP[id];
    this.laws.add(id);
    this.lawCooldown = 12;
    if (l.hope) this.hope = clamp(this.hope + l.hope, 0, 100);
    if (l.unmut) this.unmut = clamp(this.unmut + l.unmut, 0, 100);
    if (l.faction) for (const k in l.faction) this.factions[k as FactionId] = clamp(this.factions[k as FactionId] + (l.faction as any)[k], 0, 100);
    this.mods = this.computeMods();
    if (id === 'milizen') for (const b of this.buildings) { b.maxHp *= 1.25; b.hp *= 1.25; }
    this.msg(`Gesetz erlassen: ${l.name}.`, l.grenz ? 'danger' : 'info');
    this.workDirty = true; this.netDirty = true;
    this.emit('law', l);
    return null;
  }

  choosePath(p: 'maschine' | 'flamme') {
    this.path = p;
    this.msg(p === 'maschine' ? 'Die Kolonie folgt dem Pfad der Maschine.' : 'Die Kolonie folgt dem Pfad der Flamme.', 'info');
    if (p === 'maschine') this.factions.gilde = clamp(this.factions.gilde + 10, 0, 100);
    else this.hope = clamp(this.hope + 5, 0, 100);
  }

  // ---------- Petitionen & Ereignisse ----------
  newPetition() {
    const pool = PETITIONS.filter(p => !this.petitions.some(q => q.def === p.id) && (!p.when || p.when(this)));
    if (!pool.length) return;
    const p = this.rng.pick(pool);
    this.pendingEvents.push({ def: petitionEvent(p), ctx: { petition: p.id } });
  }

  acceptPetition(id: string) {
    const p = PETITIONS.find(x => x.id === id)!;
    this.petitions.push({ def: id, text: p.text, deadline: this.day + p.days, accepted: true, baseline: p.baseline ? p.baseline(this) : 0 });
    this.hope = clamp(this.hope + 3, 0, 100);
    this.msg(`Versprechen gegeben: ${p.text} (bis Tag ${this.day + p.days})`, 'info');
  }

  checkPetitions() {
    for (const pet of [...this.petitions]) {
      const p = PETITIONS.find(x => x.id === pet.def)!;
      if (p.done(this, pet.baseline)) this.resolvePetition(pet, true);
    }
  }

  resolvePetition(pet: Petition, ok: boolean) {
    this.petitions.splice(this.petitions.indexOf(pet), 1);
    if (ok) { this.hope = clamp(this.hope + 8, 0, 100); this.unmut = clamp(this.unmut - 5, 0, 100); this.factions.arbeiter = clamp(this.factions.arbeiter + 5, 0, 100); this.msg(`Versprechen gehalten: ${pet.text}`, 'good'); }
    else { this.hope = clamp(this.hope - 12, 0, 100); this.unmut = clamp(this.unmut + 8, 0, 100); this.factions.arbeiter = clamp(this.factions.arbeiter - 8, 0, 100); this.msg(`Versprechen gebrochen: ${pet.text}`, 'danger'); }
  }

  rollEvent() {
    const pool = EVENTS.filter(e => e.id !== 'pfad' && (!e.once || !this.firedEvents.has(e.id)) && (!e.minDay || this.day >= e.minDay) && (!e.when || e.when(this)));
    if (!pool.length) return;
    const e = this.rng.pick(pool);
    this.firedEvents.add(e.id);
    this.pendingEvents.push({ def: e });
  }

  resolveEvent(idx: number, choice: number) {
    const pe = this.pendingEvents[idx];
    if (!pe) return '';
    this.pendingEvents.splice(idx, 1);
    const opt = pe.def.options[choice];
    const res = opt.apply(this, pe.ctx) || opt.result || '';
    this.workDirty = true; this.netDirty = true;
    return res;
  }

  // ---------- Ende ----------
  score() {
    const s = this.settings;
    const base = this.day * 100 + this.horde.killed * 2 + this.popTotal() * 25 + this.stats.wavesSurvived * 500;
    const diff = s.density * (s.laws ? 1 : 1.15) * (80 / s.startPop) ** 0.5 * (s.size / 192) ** 0.3;
    return Math.round(base * diff);
  }

  victory() {
    const pathEnd = this.path === 'maschine'
      ? (this.laws.has('m_neue_ordnung') ? 'Eisenwall steht – eine Maschine aus Menschen. Niemand klagt mehr, und niemand lacht.' : 'Eisenwall steht. Die Automaten stampfen, und die Menschen haben gelernt, mit ihnen Schritt zu halten.')
      : this.path === 'flamme'
        ? (this.laws.has('f_glaubensstaat') ? 'Eisenwall steht – ein Tempel aus Glut. Die Flamme hat euch gerettet, und sie verlangt Gehorsam.' : 'Eisenwall steht. Die Leuchtfeuer brennen, und die Lieder der Prediger tragen durch die Nacht.')
        : 'Eisenwall steht. Ihr habt keinen Pfad gewählt – nur das Überleben.';
    this.over = { win: true, reason: 'sieg', text: `Tag ${this.day}: Die Große Flut ist gebrochen. Der Nebel weicht im Morgengrauen. ${pathEnd}`, score: this.score() };
    this.emit('over', this.over);
  }

  defeat(reason: string) {
    if (this.over) return;
    const texts: Record<string, string> = {
      kern: 'Der Dampfkern ist erloschen. Kälte kroch durch die Gassen, dann kam der Nebel. Die letzte Logbuchzeile bricht mitten im Satz ab.',
      unmut: 'Das Volk hat dich gestürzt. Sie schleiften dich vor die Mauern – in den Nebel, den du bekämpfen wolltest.',
      hoffnung: 'Die Hoffnung ist erloschen. Im Morgengrauen packten die Kolonisten ihre Bündel und zogen ohne dich in die Ödmark.',
      tot: 'Niemand ist mehr übrig, um das Logbuch zu führen.',
    };
    this.over = { win: false, reason, text: texts[reason] ?? 'Die Kolonie ist gefallen.', score: this.score() };
    this.emit('over', this.over);
  }

  // ---------- Speichern ----------
  serialize() {
    const H = this.horde;
    const n = H.n;
    return {
      v: 1, settings: this.settings, day: this.day, t: this.t, tick: this.tick, hourInt: this.hourInt, speed: this.speed,
      res: this.res, people: this.people, hope: this.hope, unmut: this.unmut, factions: this.factions, crisis: this.crisis,
      buildings: this.buildings.map(b => ({ ...b, queue: [...b.queue] })), nextId: this.nextId,
      units: this.units.map(u => ({ ...u, path: [] })),
      horde: { n, x: H.x.slice(0, n), y: H.y.slice(0, n), hp: H.hp.slice(0, n), type: H.type.slice(0, n), state: H.state.slice(0, n), wave: H.wave.slice(0, n), killed: H.killed, killedByType: Array.from(H.killedByType) },
      vis: this.vis.slice(), ruins: this.map.ruins,
      laws: [...this.laws], lawCooldown: this.lawCooldown, path: this.path, pathOffered: this.pathOffered,
      research: [...this.research], researching: this.researching, researchProgress: this.researchProgress,
      petitions: this.petitions, pending: this.pendingEvents.map(p => ({ id: p.def.id, ctx: p.ctx })), fired: [...this.firedEvents],
      waveIdx: this.waveIdx, waveDir: this.waveDir, waveAnnounced: this.waveAnnounced, waveActive: this.waveActive, waveSpawnLeft: this.waveSpawnLeft, waveTimer: this.waveTimer, wavePush: this.wavePush, waveSpawned: this.waveSpawned,
      overdrive: this.overdrive, valveDefense: this.valveDefense, airshipReady: this.airshipReady, scoutsOut: this.scoutsOut,
      stats: this.stats, lore: [...this.lore], heroDeadUntil: this.heroDeadUntil, msgs: this.msgs.slice(-40), msgId: this.msgId,
      savedAt: Date.now(),
    };
  }

  static deserialize(s: any): Game {
    const g = new Game(s.settings);
    Object.assign(g, {
      day: s.day, t: s.t, tick: s.tick, hourInt: s.hourInt, speed: s.speed ?? 1, hope: s.hope, unmut: s.unmut, nextId: s.nextId,
      lawCooldown: s.lawCooldown, path: s.path, pathOffered: s.pathOffered, researching: s.researching, researchProgress: s.researchProgress,
      waveIdx: s.waveIdx, waveDir: s.waveDir, waveAnnounced: s.waveAnnounced, waveActive: s.waveActive, waveSpawnLeft: s.waveSpawnLeft,
      waveTimer: s.waveTimer, wavePush: s.wavePush, waveSpawned: s.waveSpawned, overdrive: s.overdrive, valveDefense: s.valveDefense,
      airshipReady: s.airshipReady, scoutsOut: s.scoutsOut, heroDeadUntil: s.heroDeadUntil, msgId: s.msgId,
    });
    Object.assign(g.res, s.res); Object.assign(g.people, s.people); Object.assign(g.factions, s.factions); Object.assign(g.crisis, s.crisis);
    Object.assign(g.stats, s.stats);
    g.msgs = s.msgs ?? [];
    g.map.ruins = s.ruins;
    for (const b of s.buildings) {
      const bb: Building = { ...b };
      g.buildings.push(bb); g.bById.set(bb.id, bb);
      const d = BMAP[bb.type];
      for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) g.occ[(bb.y + j) * g.size + bb.x + i] = bb.id;
      if (d.core) { g.core = bb; g.coreId = bb.id; }
    }
    g.units = s.units.map((u: Unit) => ({ ...u, path: [] }));
    const H = g.horde;
    for (let i = 0; i < s.horde.n; i++) H.spawn(s.horde.type[i], s.horde.x[i], s.horde.y[i], s.horde.state[i], s.horde.wave[i]);
    for (let i = 0; i < s.horde.n; i++) H.hp[i] = s.horde.hp[i];
    H.killed = s.horde.killed; s.horde.killedByType?.forEach((v: number, i: number) => H.killedByType[i] = v);
    g.vis.set(s.vis);
    g.laws = new Set(s.laws); g.research = new Set(s.research); g.firedEvents = new Set(s.fired); g.lore = new Set(s.lore);
    g.petitions = s.petitions;
    g.pendingEvents = (s.pending ?? []).map((p: any) => {
      const def = EVENTS.find(e => e.id === p.id) ?? (p.ctx?.petition ? petitionEvent(PETITIONS.find(x => x.id === p.ctx.petition)!) : null);
      return def ? { def, ctx: p.ctx } : null;
    }).filter(Boolean);
    g.storm = g.day >= g.stormDays[0] && g.day <= g.stormDays[1];
    g.mods = g.computeMods();
    g.recomputeNetwork();
    g.assignWorkers();
    g.updateVisibility(true);
    g.dayStart = { pop: g.popTotal(), deaths: g.stats.deaths, kills: H.killed, res: { ...g.res } };
    return g;
  }
}

export function petitionEvent(p: PetitionDef): EventDef {
  return {
    id: 'petition_' + p.id, title: 'Petition', art: 'petition',
    text: p.plea,
    options: [
      { label: 'Versprechen geben', hint: '+ Hoffnung, muss geliefert werden', apply: (g) => { g.acceptPetition(p.id); return ''; } },
      { label: 'Ablehnen', hint: '+ Unmut', apply: (g) => { g.unmut = clamp(g.unmut + 4, 0, 100); g.factions.arbeiter = clamp(g.factions.arbeiter - 3, 0, 100); return 'Die Bittsteller ziehen murrend ab.'; } },
    ],
  };
}

export function clamp(v: number, a: number, b: number) { return v < a ? a : v > b ? b : v; }
function needText(n: string) {
  return { forest: 'Zu wenig Wald in Reichweite', rock: 'Zu wenig Fels in Reichweite', coal: 'Muss an einem Kohleflöz stehen', iron: 'Muss an Eisenerz stehen', ruins: 'Muss an Kraterruinen stehen', water: 'Muss am Ufer stehen' }[n] ?? 'Standort ungeeignet';
}
export function dirName(dx: number, dy: number) {
  const a = Math.atan2(dy, dx);
  const names = ['Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten', 'Norden', 'Nordosten'];
  return names[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
// Ungenutzte Importe vermeiden Warnungen
void ST_HUNT;
