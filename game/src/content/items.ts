// Gegenstände als Daten. Preise in Cent. Wirkung über Effekte (siehe core/rules.ts).
import type { Effect } from '../core/rules';

export interface ItemDef {
  name: string;
  desc: string;
  cat: 'Schlüssel' | 'Dokument' | 'Lebensmittel' | 'Getränk' | 'Elektronik' | 'Sonstiges';
  icon: string; // kurzes Symbol für die Inventarliste
  price: number;
  sell: number;
  use?: { label: string; effects: Effect[]; consume: boolean };
}

export const ITEMS: Record<string, ItemDef> = {
  key_home: { name: 'Wohnungsschlüssel', desc: 'Haustür und Wohnung, Kantstraße 103.', cat: 'Schlüssel', icon: '🔑', price: 0, sell: 0 },
  wallet: { name: 'Portemonnaie', desc: 'Bargeld und EC-Karte.', cat: 'Sonstiges', icon: '👛', price: 0, sell: 0 },
  phone: { name: 'Smartphone', desc: 'Karte, Kontakte, Bank. Akku reicht ewig.', cat: 'Elektronik', icon: '📱', price: 0, sell: 0 },
  letter_welcome: {
    name: 'Brief der Hausverwaltung', cat: 'Dokument', icon: '✉️', price: 0, sell: 0,
    desc: '„Willkommen in der Kantstraße 103! Bei Fragen wenden Sie sich gern an Frau Kowalski (2. OG), die gute Seele des Hauses. Die Hausverwaltung."',
  },
  schrippe: { name: 'Schrippe', desc: 'Frisches Brötchen. Mehr braucht der Morgen nicht.', cat: 'Lebensmittel', icon: '🥖', price: 60, sell: 0, use: { label: 'Essen', effects: [{ 'vital.change': { stat: 'hunger', delta: -18 } }], consume: true } },
  kaffee: { name: 'Kaffee to go', desc: 'Filterkaffee, schwarz. Ehrlich.', cat: 'Getränk', icon: '☕', price: 180, sell: 0, use: { label: 'Trinken', effects: [{ 'vital.change': { stat: 'thirst', delta: -15 } }, { 'vital.change': { stat: 'energy', delta: 20 } }], consume: true } },
  mate: { name: 'Mate-Limonade', desc: 'Koffein mit Kohlensäure. Berliner Grundnahrungsmittel.', cat: 'Getränk', icon: '🧃', price: 250, sell: 0, use: { label: 'Trinken', effects: [{ 'vital.change': { stat: 'thirst', delta: -30 } }, { 'vital.change': { stat: 'energy', delta: 12 } }], consume: true } },
  wasser: { name: 'Wasser, still', desc: '0,5 Liter.', cat: 'Getränk', icon: '💧', price: 120, sell: 0, use: { label: 'Trinken', effects: [{ 'vital.change': { stat: 'thirst', delta: -35 } }], consume: true } },
  stulle: { name: 'Belegte Stulle', desc: 'Käse, Gurke, ordentlich Butter.', cat: 'Lebensmittel', icon: '🥪', price: 350, sell: 0, use: { label: 'Essen', effects: [{ 'vital.change': { stat: 'hunger', delta: -40 } }], consume: true } },
  zeitung: { name: 'Tageszeitung', desc: 'Lokalteil: Diskussion um die Radspur auf der Kantstraße. Wie immer.', cat: 'Dokument', icon: '📰', price: 220, sell: 0 },
  blumen: { name: 'Blumenstrauß', desc: 'Kleiner Strauß Tulpen.', cat: 'Sonstiges', icon: '💐', price: 690, sell: 0 },
};
