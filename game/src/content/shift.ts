// Aushilfsschicht im Kantkiosk: Ware einräumen, kassieren, Wechselgeld geben.
// Reine Logik (deterministisch über den Seed), damit sie testbar ist; die Oberfläche steckt in main.ts.

import { ITEMS } from './items';
import { SHOPS } from './dialogues';

export interface Stock { what: string; options: string[]; correct: number }
export interface Customer { name: string; line: string; items: string[]; total: number; paid: number; totalOptions: number[]; changeOptions: number[] }
export interface Shift { stock: Stock[]; customers: Customer[] }

export const SHIFT = { start: '06:45', lateAfter: '07:15', end: '10:00', baseWage: 2000, tipPerCorrect: 50, minutesPerCustomer: 7, minutesStock: 25 };

const PLACES = ['Getränkekühlschrank', 'Regal hinten links', 'Zeitungsständer', 'Hinter die Theke'];
const STOCK: { what: string; place: number }[] = [
  { what: 'Palette Mineralwasser', place: 0 },
  { what: 'Kiste Mate', place: 0 },
  { what: 'Stapel Morgenzeitungen', place: 2 },
  { what: 'Karton Kaugummi und Feuerzeuge', place: 3 },
  { what: 'Karton Chips und Kekse', place: 1 },
];
const NAMES = ['Frau mit Hund', 'Bauarbeiter', 'Student mit Kopfhörern', 'Taxifahrer', 'Ältere Dame', 'Frau im Anzug', 'Paketbote', 'Mann mit Fahrradhelm'];
const LINES = ['Moin. Einmal {i}, bitte.', 'Ich hätte gern {i}.', '{i}. Und schnell, mein Bus kommt.', 'Guten Morgen! {i}, bitte.', 'Einmal {i}. Ach, und danke.'];

/** Kleiner deterministischer Zufall (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function shuffleIn(correct: number, wrong: number[], r: () => number): number[] {
  const set = [correct];
  for (const w of wrong) if (w >= 0 && !set.includes(w) && set.length < 3) set.push(w);
  for (let k = 1; set.length < 3; k++) if (!set.includes(correct + k * 20)) set.push(correct + k * 20);
  const out = set.slice(0, 3);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function makeShift(seed: number, customers = 5): Shift {
  const r = rng(seed);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const stockOrder = [...STOCK].sort(() => r() - 0.5).slice(0, 3);
  const stock = stockOrder.map(s => ({ what: s.what, options: PLACES, correct: s.place }));
  const goods = SHOPS.kiosk.items.filter(i => i !== 'blumen');
  const list: Customer[] = [];
  for (let c = 0; c < customers; c++) {
    const n = 1 + Math.floor(r() * 3);
    const items: string[] = [];
    for (let k = 0; k < n; k++) items.push(pick(goods));
    const total = items.reduce((a, i) => a + ITEMS[i].price, 0);
    const notes = [500, 1000, 2000, 5000].filter(x => x >= total);
    const paid = total % 500 === 0 && r() < 0.3 ? total : notes[Math.min(notes.length - 1, Math.floor(r() * 2))];
    const change = paid - total;
    const totalOptions = shuffleIn(total, [total + 50, total - 40, total + 100, total - 10], r);
    const changeOptions = shuffleIn(change, [change + 100, change - 50, change + 50, change + 10], r);
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i, (counts.get(i) ?? 0) + 1);
    const names = [...counts].map(([i, n]) => (n > 1 ? `${n}× ` : '') + ITEMS[i].name);
    const named = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' und ' + names[names.length - 1];
    list.push({ name: pick(NAMES), line: pick(LINES).replace('{i}', named), items, total, paid, totalOptions, changeOptions });
  }
  return { stock, customers: list };
}

/** Lohn und Bewertung nach der Schicht. `correct` zählt richtige Antworten, `possible` alle Fragen. */
export function payout(correct: number, possible: number) {
  const ratio = possible ? correct / possible : 0;
  const tips = correct * SHIFT.tipPerCorrect;
  const relation = ratio >= 0.85 ? 3 : ratio >= 0.6 ? 1 : -2;
  const verdict = ratio >= 0.85 ? 'Sauber. Du kannst wiederkommen, wann du willst.' : ratio >= 0.6 ? 'Geht so. Morgen weniger träumen.' : 'Puh. Ich zähl die Kasse lieber noch mal nach.';
  return { wage: SHIFT.baseWage, tips, relation, verdict };
}
