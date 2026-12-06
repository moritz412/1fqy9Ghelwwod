// Gemeinsame Bedingungs- und Effektsprache für Dialoge, Ziele und Ereignisse
// (siehe docs/03_Spielarchitektur.md §4). Unbekannte Schlüssel sind ein Fehler.

import type { GameState } from './state';

export type Condition =
  | { all: Condition[] } | { any: Condition[] } | { not: Condition }
  | { flag: string } | { 'flag.eq': [string, number | string | boolean] }
  | { 'time.between': [string, string] }
  | { 'relation.atLeast': [string, number] } | { 'relation.below': [string, number] }
  | { 'item.has': [string, number?] }
  | { 'money.atLeast': number }
  | { 'npc.met': string } | { 'npc.remembers': [string, string] }
  | { 'vital.above': [string, number] }
  | { 'flag.today': string };

export type Effect =
  | { 'flag.set': [string, (number | string | boolean)?] }
  | { 'flag.today': string }
  | { 'relation.change': [string, number] }
  | { 'memory.add': [string, string, number?] }
  | { 'item.add': [string, number?] } | { 'item.remove': [string, number?] }
  | { 'objective.set': string }
  | { 'vital.change': { stat: 'hunger' | 'thirst' | 'energy'; delta: number } }
  | { 'time.advance': number }
  | { 'money.transfer': [string, string, number, string] };

function hm(s: string) {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

export function evaluate(c: Condition | undefined, s: GameState): boolean {
  if (!c) return true;
  const k = Object.keys(c)[0];
  const v: any = (c as any)[k];
  switch (k) {
    case 'all': return (v as Condition[]).every(x => evaluate(x, s));
    case 'any': return (v as Condition[]).some(x => evaluate(x, s));
    case 'not': return !evaluate(v, s);
    case 'flag': return !!s.flag(v);
    case 'flag.eq': return s.flag(v[0]) === v[1];
    case 'time.between': {
      const t = s.minuteOfDay, a = hm(v[0]), b = hm(v[1]);
      return a <= b ? t >= a && t < b : t >= a || t < b;
    }
    case 'relation.atLeast': return s.relation(v[0]) >= v[1];
    case 'relation.below': return s.relation(v[0]) < v[1];
    case 'item.has': return s.count(v[0]) >= (v[1] ?? 1);
    case 'money.atLeast': return s.balance('player.cash') >= v;
    case 'npc.met': return (s.d.npcs[v]?.met ?? 0) > 0;
    case 'npc.remembers': return s.remembers(v[0], v[1]);
    case 'vital.above': return (s.d.vitals as any)[v[0]] > v[1];
    case 'flag.today': return s.flag(v) === s.day;
    default: throw new Error(`Unbekannte Bedingung: ${k}`);
  }
}

export function apply(effects: Effect[] | undefined, s: GameState) {
  for (const e of effects ?? []) {
    const k = Object.keys(e)[0];
    const v: any = (e as any)[k];
    switch (k) {
      case 'flag.set': s.setFlag(v[0], v[1] ?? true); break;
      case 'flag.today': s.setFlag(v, s.day); break;
      case 'relation.change': s.changeRelation(v[0], v[1]); break;
      case 'memory.add': s.remember(v[0], v[1], v[2] ?? 1); break;
      case 'item.add': s.addItem(v[0], v[1] ?? 1); break;
      case 'item.remove': s.removeItem(v[0], v[1] ?? 1); break;
      case 'objective.set': s.d.objective = v; s.emit('objective'); break;
      case 'vital.change': {
        const vt = s.d.vitals as any;
        vt[v.stat] = Math.max(0, Math.min(100, vt[v.stat] + v.delta));
        s.emit('vitals');
        break;
      }
      case 'time.advance': s.advance(v); break;
      case 'money.transfer': s.transfer(v[0], v[1], v[2], v[3]); break;
      default: throw new Error(`Unbekannter Effekt: ${k}`);
    }
  }
}

const COND_KEYS = new Set(['all', 'any', 'not', 'flag', 'flag.eq', 'time.between', 'relation.atLeast', 'relation.below', 'item.has', 'money.atLeast', 'npc.met', 'npc.remembers', 'vital.above', 'flag.today']);
const EFFECT_KEYS = new Set(['flag.set', 'relation.change', 'memory.add', 'item.add', 'item.remove', 'objective.set', 'vital.change', 'time.advance', 'money.transfer', 'flag.today']);

/** Prüft Inhalte beim Laden und in den Tests. Gibt Fehlertexte zurück. */
export function validateCondition(c: any, where: string, errs: string[]) {
  if (c === undefined) return;
  const keys = Object.keys(c ?? {});
  if (keys.length !== 1 || !COND_KEYS.has(keys[0])) { errs.push(`${where}: ungültige Bedingung ${JSON.stringify(c)}`); return; }
  const v = c[keys[0]];
  if (keys[0] === 'all' || keys[0] === 'any') (v as any[]).forEach((x, i) => validateCondition(x, `${where}.${keys[0]}[${i}]`, errs));
  if (keys[0] === 'not') validateCondition(v, `${where}.not`, errs);
}
export function validateEffects(es: any, where: string, errs: string[]) {
  for (const e of es ?? []) {
    const keys = Object.keys(e ?? {});
    if (keys.length !== 1 || !EFFECT_KEYS.has(keys[0])) errs.push(`${where}: ungültiger Effekt ${JSON.stringify(e)}`);
  }
}
