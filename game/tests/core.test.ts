import { describe, expect, it } from 'vitest';
import { DialogueRunner, validateDialogue } from '../src/core/dialogue';
import { apply, evaluate } from '../src/core/rules';
import { GameState, migrate, newGame } from '../src/core/state';
import { DIALOGUES, OBJECTIVES, SHOPS } from '../src/content/dialogues';
import { ITEMS } from '../src/content/items';
import { KIOSK_HOURS, NPCS, whereIs } from '../src/content/npcs';
import { makeShift, payout } from '../src/content/shift';

const first = () => 0; // deterministische Textvariante

describe('Inhalte', () => {
  it('alle Dialoge sind gültig und vollständig erreichbar', () => {
    for (const d of Object.values(DIALOGUES)) expect(validateDialogue(d), d.id).toEqual([]);
  });
  it('alle referenzierten Gegenstände, Läden und Ziele existieren', () => {
    const json = JSON.stringify(DIALOGUES);
    for (const m of json.matchAll(/"item\.(?:add|remove|has)":\["([a-z_]+)"/g)) expect(ITEMS[m[1]], m[1]).toBeDefined();
    for (const m of json.matchAll(/"objective\.set":"([a-z_]+)"/g)) expect(OBJECTIVES[m[1]], m[1]).toBeDefined();
    for (const m of json.matchAll(/"shop":"([a-z_]+)"/g)) expect(SHOPS[m[1]], m[1]).toBeDefined();
    for (const s of Object.values(SHOPS)) for (const i of s.items) expect(ITEMS[i], i).toBeDefined();
    for (const n of Object.values(NPCS)) expect(DIALOGUES[n.dialogue], n.dialogue).toBeDefined();
  });
  it('Tagesabläufe decken jeden Zeitpunkt des Tages ab', () => {
    for (const n of Object.values(NPCS)) for (let m = 0; m < 1440; m += 5) expect(whereIs(n, m).place).toBeTruthy();
    expect(whereIs(NPCS.murat, 6 * 60).place).toBe('away');
    expect(whereIs(NPCS.murat, KIOSK_HOURS.open).place).toBe('kiosk');
    expect(whereIs(NPCS.hanne, 20 * 60).place).toBe('home');
    expect(whereIs(NPCS.hanne, 9 * 60).place).toBe('stairwell');
  });
});

describe('Regeln', () => {
  it('Zeitfenster über Mitternacht', () => {
    const s = new GameState();
    s.d.minutes = 23 * 60;
    expect(evaluate({ 'time.between': ['22:00', '07:00'] }, s)).toBe(true);
    s.d.minutes = 12 * 60;
    expect(evaluate({ 'time.between': ['22:00', '07:00'] }, s)).toBe(false);
  });
  it('unbekannte Bedingungen und Effekte sind Fehler', () => {
    const s = new GameState();
    expect(() => evaluate({ foo: 1 } as any, s)).toThrow();
    expect(() => apply([{ bar: 1 } as any], s)).toThrow();
  });
});

describe('Geld und Inventar', () => {
  it('Buchungen erhalten die Geldmenge und verhindern Überziehen', () => {
    const s = new GameState();
    const total = s.totalMoney();
    expect(s.transfer('player.cash', 'business.kantkiosk', 180, 'Kaffee')).toBe(true);
    expect(s.balance('player.cash')).toBe(1820);
    expect(s.transfer('player.cash', 'x', 999999, 'zu teuer')).toBe(false);
    expect(s.totalMoney()).toBe(total);
    expect(() => s.transfer('player.cash', 'x', 1.5, 'krumm')).toThrow();
  });
  it('Gegenstände hinzufügen und entfernen', () => {
    const s = new GameState();
    s.addItem('kaffee', 2);
    expect(s.removeItem('kaffee')).toBe(true);
    expect(s.count('kaffee')).toBe(1);
    expect(s.removeItem('kaffee', 5)).toBe(false);
    expect(() => s.addItem('gibtsnicht')).toThrow();
  });
});

describe('Dialoge spielen', () => {
  it('Erstbegegnung Hanne: Frage nach Arbeit setzt Hinweis auf Murat', () => {
    const s = new GameState();
    const r = new DialogueRunner(DIALOGUES.hanne, s, first);
    const v = r.start()!;
    expect(v.text).toContain('Kowalski');
    expect(v.choices).toHaveLength(4);
    r.choose(1);
    expect(s.flag('hint.job_murat')).toBe(true);
    expect(s.remembers('hanne', 'asked_for_work')).toBe(true);
  });
  it('Murat bietet nach dem Hinweis Arbeit an, danach nicht mehr', () => {
    const s = new GameState();
    s.setFlag('hint.job_murat');
    let v = new DialogueRunner(DIALOGUES.murat, s, first).start()!;
    expect(v.text).toContain('Kowalski schickt dich');
    v = new DialogueRunner(DIALOGUES.murat, s, first).start()!;
    expect(v.text).not.toContain('Kowalski schickt dich');
  });
  it('Nebenaufgabe Zeitung: Angebot → Besorgen → Abgeben → Belohnung', () => {
    const s = new GameState();
    s.npc('hanne').met = 1;
    s.changeRelation('hanne', 5);
    const cash = s.balance('player.cash');
    let r = new DialogueRunner(DIALOGUES.hanne, s, first);
    expect(r.start()!.text).toContain('Zeitung');
    r.choose(0);
    expect(s.flag('quest.zeitung')).toBe('active');
    expect(s.d.objective).toBe('obj_zeitung');
    r = new DialogueRunner(DIALOGUES.murat, s, first);
    expect(r.start()!.text).toContain('Kowalski');
    expect(s.count('zeitung')).toBe(1);
    r = new DialogueRunner(DIALOGUES.hanne, s, first);
    const v = r.start()!;
    expect(v.text).toContain('Zeitung');
    expect(s.count('zeitung')).toBe(0);
    expect(s.flag('quest.zeitung')).toBe('done');
    expect(s.balance('player.cash')).toBe(cash + 500);
    expect(s.relation('hanne')).toBeGreaterThanOrEqual(15);
    expect(s.d.objective).toBe('obj_explore');
  });
  it('Gegensprechanlage nachts reagiert anders', () => {
    const s = new GameState();
    s.d.minutes = 23 * 60;
    expect(new DialogueRunner(DIALOGUES.hanne_intercom, s, first).start()!.text).toContain('um diese Zeit');
  });
});

describe('Speichern', () => {
  it('Rundlauf erhält alle Daten', () => {
    const s = new GameState();
    s.addItem('mate');
    s.transfer('player.cash', 'business.kantkiosk', 250, 'Mate');
    s.changeRelation('murat', 7);
    s.remember('murat', 'bought_something');
    s.setFlag('quest.zeitung', 'active');
    s.advance(125);
    s.d.pos = [12.5, 0, -14];
    const t = GameState.deserialize(s.serialize());
    expect(t.d).toEqual(s.d);
  });
  it('ungültige und zu neue Spielstände werden abgelehnt', () => {
    expect(() => migrate(null)).toThrow();
    expect(() => migrate({ ...newGame(), version: 99 })).toThrow();
  });
});

describe('Aushilfsschicht Kantkiosk', () => {
  it('Schicht wird pünktlich angeboten, einmal pro Tag, verspätet mit Abzug', () => {
    const s = new GameState();
    s.setFlag('job.murat_accepted');
    s.d.minutes = 24 * 60 + 7 * 60; // Tag 2, 7:00
    let r = new DialogueRunner(DIALOGUES.murat, s, first);
    expect(r.start()!.text).toMatch(/Pünktlich|Kollege/);
    r.choose(0);
    expect(s.flag('job.shift_go')).toBe(true);
    expect(evaluate({ 'flag.today': 'job.shift' }, s)).toBe(true);
    expect(new DialogueRunner(DIALOGUES.murat, s, first).start()!.text).not.toMatch(/Pünktlich|Paletten/);
    s.d.minutes += 1440 + 30; // nächster Tag, 7:30
    expect(evaluate({ 'flag.today': 'job.shift' }, s)).toBe(false);
    const rel = s.relation('murat');
    r = new DialogueRunner(DIALOGUES.murat, s, first);
    expect(r.start()!.text).toContain('Sieben Uhr hab ich gesagt');
    expect(s.relation('murat')).toBe(rel - 2);
  });
  it('Schichtinhalt ist deterministisch und rechnerisch korrekt', () => {
    const a = makeShift(42), b = makeShift(42);
    expect(a).toEqual(b);
    for (let seed = 0; seed < 200; seed++) {
      const sh = makeShift(seed);
      expect(sh.stock).toHaveLength(3);
      for (const c of sh.customers) {
        expect(c.total).toBe(c.items.reduce((x, i) => x + ITEMS[i].price, 0));
        expect(c.paid).toBeGreaterThanOrEqual(c.total);
        expect(c.totalOptions).toContain(c.total);
        expect(c.changeOptions).toContain(c.paid - c.total);
        expect(new Set(c.totalOptions).size).toBe(3);
        expect(new Set(c.changeOptions).size).toBe(3);
        expect(c.changeOptions.every(x => x >= 0 && Number.isInteger(x))).toBe(true);
      }
    }
  });
  it('Lohn: Grundlohn plus Trinkgeld, Beziehung je nach Leistung', () => {
    expect(payout(13, 13)).toMatchObject({ wage: 2000, tips: 650, relation: 3 });
    expect(payout(3, 13).relation).toBe(-2);
  });
});
