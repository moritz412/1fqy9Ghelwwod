// Dialogsystem: Graph aus Knoten mit Bedingungen und Effekten (Daten in content/dialogues.ts).

import { apply, evaluate, validateCondition, validateEffects, type Condition, type Effect } from './rules';
import type { GameState } from './state';

export interface Choice { text: string; cond?: Condition; effects?: Effect[]; next?: string; showLocked?: string }
export interface DNode {
  speaker?: string; // NPC-ID oder 'player'; leer = Sprecher des Dialogs
  text: string | string[]; // Liste = zufällige Variante
  effects?: Effect[];
  choices?: Choice[];
  next?: string;
  shop?: string; // öffnet Ladenliste, danach weiter mit next
  end?: boolean;
}
export interface Entry { cond?: Condition; node: string; prio: number }
export interface DialogueDef { id: string; npc: string; entries: Entry[]; nodes: Record<string, DNode> }

export interface View {
  speaker: string;
  text: string;
  choices: { text: string; enabled: boolean; hint?: string }[];
  shop?: string;
  end: boolean;
}

export class DialogueRunner {
  node: string | null = null;
  history: { speaker: string; text: string }[] = [];
  private visibleChoices: Choice[] = [];
  constructor(public def: DialogueDef, private s: GameState, private rnd: () => number = Math.random) {}

  start(): View | null {
    const entries = this.def.entries.filter(e => evaluate(e.cond, this.s)).sort((a, b) => b.prio - a.prio);
    if (!entries.length) return null;
    const rec = this.s.npc(this.def.npc);
    rec.met += 1;
    return this.enter(entries[0].node);
  }

  private enter(id: string): View {
    const n = this.def.nodes[id];
    if (!n) throw new Error(`Dialog ${this.def.id}: Knoten ${id} fehlt`);
    this.node = id;
    apply(n.effects, this.s);
    const text = Array.isArray(n.text) ? n.text[Math.floor(this.rnd() * n.text.length)] : n.text;
    const speaker = n.speaker ?? this.def.npc;
    this.history.push({ speaker, text });
    this.visibleChoices = (n.choices ?? []).filter(c => evaluate(c.cond, this.s) || c.showLocked);
    return {
      speaker,
      text,
      choices: this.visibleChoices.map(c => {
        const ok = evaluate(c.cond, this.s);
        return { text: c.text, enabled: ok, hint: ok ? undefined : c.showLocked };
      }),
      shop: n.shop,
      end: !n.choices?.length && !n.next && !n.shop,
    };
  }

  /** Weiter ohne Auswahl (Knoten mit next oder nach Laden). */
  advance(): View | null {
    const n = this.node ? this.def.nodes[this.node] : null;
    if (!n || !n.next) return null;
    return this.enter(n.next);
  }

  choose(i: number): View | null {
    const c = this.visibleChoices[i];
    if (!c || !evaluate(c.cond, this.s)) return null;
    this.history.push({ speaker: 'player', text: c.text });
    apply(c.effects, this.s);
    if (!c.next) return null;
    return this.enter(c.next);
  }
}

/** Strukturprüfung aller Dialoge: Verweise, Bedingungen, Effekte, Erreichbarkeit. */
export function validateDialogue(d: DialogueDef): string[] {
  const errs: string[] = [];
  const reach = new Set<string>();
  const stack = d.entries.map(e => e.node);
  d.entries.forEach((e, i) => validateCondition(e.cond, `${d.id}.entries[${i}]`, errs));
  while (stack.length) {
    const id = stack.pop()!;
    if (reach.has(id)) continue;
    reach.add(id);
    const n = d.nodes[id];
    if (!n) { errs.push(`${d.id}: Verweis auf fehlenden Knoten ${id}`); continue; }
    validateEffects(n.effects, `${d.id}.${id}`, errs);
    if (n.next) stack.push(n.next);
    for (const [i, c] of (n.choices ?? []).entries()) {
      validateCondition(c.cond, `${d.id}.${id}.choices[${i}]`, errs);
      validateEffects(c.effects, `${d.id}.${id}.choices[${i}]`, errs);
      if (c.next) stack.push(c.next);
    }
  }
  for (const id of Object.keys(d.nodes)) if (!reach.has(id)) errs.push(`${d.id}: Knoten ${id} ist unerreichbar`);
  return errs;
}
