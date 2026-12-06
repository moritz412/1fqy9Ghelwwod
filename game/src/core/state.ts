// Weltzustand, Inventar, Konten (Ledger), Beziehungen und Erinnerungen.
// Reine Logik ohne Grafik: wird headless getestet (tests/core.test.ts).

import { ITEMS } from '../content/items';

export const SAVE_VERSION = 1;

export interface Memory { event: string; day: number; weight: number }
export interface NpcRecord { relation: number; met: number; memories: Memory[] }
export interface Txn { t: number; from: string; to: string; amount: number; text: string }

export interface SaveData {
  version: number;
  savedAt: number;
  minutes: number; // Spielzeit in Minuten seit Spielstart (Tag 0, 00:00)
  place: string; // 'outside' | Innenraum-ID
  pos: [number, number, number];
  heading: number;
  vitals: { hunger: number; thirst: number; energy: number };
  flags: Record<string, number | boolean | string>;
  inventory: Record<string, number>;
  accounts: Record<string, number>; // in Cent
  ledger: Txn[];
  npcs: Record<string, NpcRecord>;
  objective: string;
  containers: Record<string, Record<string, number>>;
  start: { doy: number; dow: number };
  outfit: string;
}

export function newGame(): SaveData {
  return {
    version: SAVE_VERSION,
    savedAt: 0,
    minutes: 8 * 60 + 30, // Tag 0, 08:30
    place: 'apartment',
    pos: [0, 0, 0],
    heading: 0,
    vitals: { hunger: 35, thirst: 30, energy: 80 },
    flags: {},
    inventory: { key_home: 1, wallet: 1, phone: 1 },
    accounts: { 'player.cash': 2000, 'player.bank': 34000, 'world': 0 },
    ledger: [],
    npcs: {},
    objective: 'obj_breakfast',
    containers: { fridge: { wasser: 2, stulle: 1 } },
    start: { doy: 340, dow: 1 },
    outfit: 'alltag',
  };
}

export type Listener = (what: string) => void;

export class GameState {
  d: SaveData;
  private listeners: Listener[] = [];
  constructor(d: SaveData = newGame()) { this.d = d; }

  on(l: Listener) { this.listeners.push(l); }
  emit(what: string) { for (const l of this.listeners) l(what); }

  // ---- Zeit
  get day() { return Math.floor(this.d.minutes / 1440); }
  get minuteOfDay() { return ((this.d.minutes % 1440) + 1440) % 1440; }
  get hour() { return this.minuteOfDay / 60; }
  get weekday() { return (this.d.start.dow + this.day) % 7; } // 0 = Sonntag
  get dayOfYear() { return ((this.d.start.doy - 1 + this.day) % 365) + 1; }
  advance(minutes: number) {
    this.d.minutes += minutes;
    const v = this.d.vitals;
    v.hunger = Math.min(100, v.hunger + minutes * 0.045);
    v.thirst = Math.min(100, v.thirst + minutes * 0.06);
    v.energy = Math.max(0, v.energy - minutes * 0.035);
  }

  // ---- Flags
  flag(key: string) { return this.d.flags[key]; }
  setFlag(key: string, v: number | boolean | string = true) { this.d.flags[key] = v; this.emit('flags'); }

  // ---- Inventar
  count(item: string) { return this.d.inventory[item] ?? 0; }
  addItem(item: string, n = 1) {
    if (!ITEMS[item]) throw new Error(`Unbekannter Gegenstand: ${item}`);
    this.d.inventory[item] = this.count(item) + n;
    this.emit('inventory');
  }
  removeItem(item: string, n = 1): boolean {
    if (this.count(item) < n) return false;
    const left = this.count(item) - n;
    if (left > 0) this.d.inventory[item] = left; else delete this.d.inventory[item];
    this.emit('inventory');
    return true;
  }

  // ---- Behälter (Kühlschrank)
  stored(c: string, item: string) { return this.d.containers[c]?.[item] ?? 0; }
  store(c: string, item: string): boolean {
    if (!this.removeItem(item)) return false;
    const box = (this.d.containers[c] ??= {});
    box[item] = (box[item] ?? 0) + 1;
    return true;
  }
  take(c: string, item: string): boolean {
    const box = this.d.containers[c];
    if (!box || !box[item]) return false;
    if (--box[item] === 0) delete box[item];
    this.addItem(item);
    return true;
  }

  // ---- Geld: jede Bewegung ist eine Buchung zwischen zwei Konten
  balance(acc: string) { return this.d.accounts[acc] ?? 0; }
  transfer(from: string, to: string, cents: number, text: string): boolean {
    if (cents <= 0 || !Number.isInteger(cents)) throw new Error('Betrag muss positive Ganzzahl in Cent sein');
    if (from.startsWith('player.') && this.balance(from) < cents) return false;
    this.d.accounts[from] = this.balance(from) - cents;
    this.d.accounts[to] = this.balance(to) + cents;
    this.d.ledger.push({ t: this.d.minutes, from, to, amount: cents, text });
    if (this.d.ledger.length > 200) this.d.ledger.splice(0, this.d.ledger.length - 200);
    this.emit('money');
    return true;
  }
  /** Summe aller Konten bleibt konstant, solange nur transfer() benutzt wird. */
  totalMoney() { return Object.values(this.d.accounts).reduce((a, b) => a + b, 0); }

  // ---- NPC-Beziehungen und Erinnerungen
  npc(id: string): NpcRecord {
    let r = this.d.npcs[id];
    if (!r) { r = { relation: 0, met: 0, memories: [] }; this.d.npcs[id] = r; }
    return r;
  }
  relation(id: string) { return this.d.npcs[id]?.relation ?? 0; }
  changeRelation(id: string, delta: number) {
    const r = this.npc(id);
    r.relation = Math.max(-100, Math.min(100, r.relation + delta));
    this.emit('relation');
  }
  remember(id: string, event: string, weight = 1) {
    const r = this.npc(id);
    r.memories.push({ event, day: this.day, weight });
    if (r.memories.length > 40) r.memories.shift();
  }
  remembers(id: string, event: string) {
    return (this.d.npcs[id]?.memories ?? []).some(m => m.event === event);
  }

  // ---- Speichern
  serialize(): string {
    this.d.savedAt = Date.now();
    return JSON.stringify(this.d);
  }
  static deserialize(s: string): GameState {
    const raw = JSON.parse(s);
    return new GameState(migrate(raw));
  }
}

export function migrate(raw: any): SaveData {
  if (typeof raw !== 'object' || raw === null || typeof raw.version !== 'number') throw new Error('Ungültiger Spielstand');
  if (raw.version > SAVE_VERSION) throw new Error('Spielstand stammt aus einer neueren Version');
  const base = newGame();
  // Version 1 ist die erste Version; spätere Migrationen hängen hier Schritte an.
  return { ...base, ...raw, vitals: { ...base.vitals, ...raw.vitals }, containers: { ...base.containers, ...raw.containers }, start: { ...base.start, ...raw.start }, version: SAVE_VERSION };
}

export function euro(cents: number) {
  return (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

export function clockText(minutes: number) {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
}

export const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
