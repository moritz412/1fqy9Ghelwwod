// Spielstände in IndexedDB, Einstellungen und Archiv in localStorage
const DB = 'eisenwall', STORE = 'saves';
let memory: Record<string, any> = {};

function open(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}

export async function saveGame(slot: string, data: any): Promise<boolean> {
  memory[slot] = data;
  const db = await open();
  if (!db) return false;
  return new Promise((res) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(data, slot);
      tx.oncomplete = () => res(true);
      tx.onerror = () => res(false);
    } catch { res(false); }
  });
}

export async function loadGame(slot: string): Promise<any | null> {
  const db = await open();
  if (!db) return memory[slot] ?? null;
  return new Promise((res) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).get(slot);
      r.onsuccess = () => res(r.result ?? memory[slot] ?? null);
      r.onerror = () => res(memory[slot] ?? null);
    } catch { res(memory[slot] ?? null); }
  });
}

export async function hasSave(slot: string) { const s = await loadGame(slot); return s ? { day: s.day, savedAt: s.savedAt, settings: s.settings } : null; }

export interface Prefs { quality: number; music: number; sfx: number; ui: number; text: 's' | 'm' | 'l'; lefty: boolean; smartPause: boolean }
const DEF: Prefs = { quality: 1, music: 0.6, sfx: 0.8, ui: 0.7, text: 'm', lefty: false, smartPause: true };

export function loadPrefs(): Prefs {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem('ew_prefs') || '{}') }; } catch { return { ...DEF }; }
}
export function savePrefs(p: Prefs) { try { localStorage.setItem('ew_prefs', JSON.stringify(p)); } catch { /* ignorieren */ } }

export interface Meta { lore: string[]; enemies: string[]; hints: string[]; achievements: string[]; best: number }
export function loadMeta(): Meta {
  const d: Meta = { lore: [], enemies: [], hints: [], achievements: [], best: 0 };
  try { return { ...d, ...JSON.parse(localStorage.getItem('ew_meta') || '{}') }; } catch { return d; }
}
export function saveMeta(m: Meta) { try { localStorage.setItem('ew_meta', JSON.stringify(m)); } catch { /* ignorieren */ } }
