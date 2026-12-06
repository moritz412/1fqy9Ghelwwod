// Wichtige NPCs (Stufe B) mit Tagesablauf. Alle Personen sind fiktiv.

export interface ScheduleBlock { from: string; to: string; place: string; spot: string; activity: string }
export interface NpcDef {
  id: string;
  name: string;
  age: number;
  job: string;
  home: string;
  personality: string;
  look: { skin: number; hair: number; top: number; bottom: number; height: number; build: number; hairStyle: 'short' | 'bun' | 'bald' | 'long' };
  dialogue: string;
  schedule: ScheduleBlock[];
}

export const NPCS: Record<string, NpcDef> = {
  hanne: {
    id: 'hanne',
    name: 'Hanne Kowalski',
    age: 71,
    job: 'Rentnerin, früher Schneiderin am Ku\'damm',
    home: 'Kantstraße 103, 2. OG',
    personality: 'neugierig, herzlich, direkt; weiß alles über das Haus',
    look: { skin: 0xe8c4a8, hair: 0xd8d4cc, top: 0x6b3f5a, bottom: 0x3b3b48, height: 0.94, build: 1.05, hairStyle: 'bun' },
    dialogue: 'hanne',
    schedule: [
      { from: '07:30', to: '10:30', place: 'stairwell', spot: 'mailboxes', activity: 'Post holen, mit Nachbarn reden' },
      { from: '10:30', to: '12:30', place: 'outside', spot: 'front103', activity: 'frische Luft vor dem Haus' },
      { from: '12:30', to: '15:00', place: 'home', spot: 'flat2og', activity: 'Mittag und Mittagsschlaf' },
      { from: '15:00', to: '18:30', place: 'outside', spot: 'front103', activity: 'Kaffee vor der Tür, Leute gucken' },
      { from: '18:30', to: '07:30', place: 'home', spot: 'flat2og', activity: 'Abend zu Hause' },
    ],
  },
  murat: {
    id: 'murat',
    name: 'Murat Aydın',
    age: 44,
    job: 'Inhaber des Kantkiosk',
    home: 'Leibnizstraße',
    personality: 'trocken, freundlich, hilfsbereit; hat für alles einen Spruch, aber keinen dummen',
    look: { skin: 0xc8956b, hair: 0x231a14, top: 0x2f5d50, bottom: 0x2a2a2e, height: 1.02, build: 1.12, hairStyle: 'short' },
    dialogue: 'murat',
    schedule: [
      { from: '07:00', to: '23:00', place: 'kiosk', spot: 'counter', activity: 'Laden' },
      { from: '23:00', to: '07:00', place: 'away', spot: '', activity: 'Feierabend' },
    ],
  },
};

function hm(s: string) { const [h, m] = s.split(':').map(Number); return h * 60 + m; }

/** Wo ist der NPC zur Minute des Tages? (gilt auch, wenn der Spieler nicht hinsieht) */
export function whereIs(npc: NpcDef, minuteOfDay: number): ScheduleBlock {
  for (const b of npc.schedule) {
    const a = hm(b.from), e = hm(b.to);
    const inside = a <= e ? minuteOfDay >= a && minuteOfDay < e : minuteOfDay >= a || minuteOfDay < e;
    if (inside) return b;
  }
  return npc.schedule[npc.schedule.length - 1];
}

export const KIOSK_HOURS = { open: 7 * 60, close: 23 * 60 };
