// HUD, Dialog- und Menüfenster, Laden, Smartphone.
import { DialogueRunner, type View } from '../core/dialogue';
import { apply } from '../core/rules';
import { clockText, euro, WEEKDAYS, type GameState } from '../core/state';
import { DIALOGUES, OBJECTIVES, SHOPS } from '../content/dialogues';
import { ITEMS } from '../content/items';
import { NPCS } from '../content/npcs';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export interface MapMarker { x: number; z: number; color: string; label: string; heading?: number }
export interface UIHooks {
  onModal: (open: boolean) => void;
  save: () => boolean;
  load: () => void;
  newGame: () => void;
  coin: () => void;
  mapMarkers: () => MapMarker[];
  settings: { get: () => Settings; set: (s: Settings) => void };
}
export interface Settings { quality: 'low' | 'high'; sens: number; sound: boolean }

export const POIS = ['Kantstraße', 'Stuttgarter Platz', 'Wilmersdorfer Straße', 'Savignyplatz', 'Kurfürstendamm', 'Adenauerplatz', 'Olivaer Platz', 'Joachimsthaler Straße', 'Breitscheidplatz', 'Tauentzienstraße', 'Fasanenstraße', 'Uhlandstraße'];

export class UI {
  modal = false;
  private toastT = 0;
  private bubbleT = 0;
  private dialogDone: (() => void) | null = null;
  private phoneTab = 'map';
  private map = { cx: 0, cz: 0, zoom: 1.6, drag: null as null | { x: number; y: number; cx: number; cz: number } };

  constructor(private s: () => GameState, private mapCanvas: HTMLCanvasElement, private area: [number, number, number, number], private hooks: UIHooks) {
    $('phonebtn').addEventListener('click', () => this.openPhone());
    $('pclose').addEventListener('click', () => this.closePhone());
  }

  setModal(open: boolean) { this.modal = open; this.hooks.onModal(open); $('controls').classList.toggle('hidden', open); }

  hud(street: string, inside: string | null) {
    const st = this.s();
    $('clock').textContent = clockText(st.d.minutes);
    $('date').textContent = `${WEEKDAYS[st.weekday]}, Tag ${st.day + 1}`;
    $('money').textContent = `Bar ${euro(st.balance('player.cash'))}`;
    $('street').textContent = inside ?? street;
    $('objtext').textContent = OBJECTIVES[st.d.objective] ?? '';
    const v = st.d.vitals;
    ($('v-hunger') as HTMLElement).style.width = `${100 - v.hunger}%`;
    ($('v-thirst') as HTMLElement).style.width = `${100 - v.thirst}%`;
    ($('v-energy') as HTMLElement).style.width = `${v.energy}%`;
    $('ptime').textContent = clockText(st.d.minutes);
  }

  toast(msg: string, secs = 3.5) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); this.toastT = secs; }
  bubble(msg: string, sx: number, sy: number) { const b = $('bubble'); b.textContent = msg; b.style.left = `${sx}px`; b.style.top = `${sy}px`; b.classList.add('show'); this.bubbleT = 2.6; }
  tick(dt: number) {
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('toast').classList.remove('show');
    if (this.bubbleT > 0 && (this.bubbleT -= dt) <= 0) $('bubble').classList.remove('show');
  }
  action(label: string | null) { const b = $('btn-action'); b.classList.toggle('hidden', !label); if (label) b.textContent = label; }

  // ------------------------------------------------------------------ Dialog
  talk(dialogId: string, onDone?: () => void) {
    const st = this.s();
    const runner = new DialogueRunner(DIALOGUES[dialogId], st);
    const v = runner.start();
    if (!v) return;
    this.dialogDone = onDone ?? null;
    this.setModal(true);
    $('dialog').classList.remove('hidden');
    this.showView(runner, v);
  }

  private nameOf(speaker: string) { return speaker === 'player' ? 'Du' : NPCS[speaker]?.name ?? speaker; }

  private showView(runner: DialogueRunner, v: View) {
    $('dname').textContent = this.nameOf(v.speaker);
    $('dtext').textContent = v.text;
    const box = $('dchoices');
    box.innerHTML = '';
    const add = (label: string, fn: () => void, enabled = true, hint?: string, num?: number) => {
      const b = document.createElement('button');
      b.innerHTML = `${num !== undefined ? `<span class="num">${num}</span>` : ''}${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}`;
      b.disabled = !enabled;
      b.addEventListener('click', fn);
      box.appendChild(b);
    };
    if (v.shop) {
      add('Einkaufen', () => this.openShop(v.shop!, () => { const n = runner.advance(); if (n) this.showView(runner, n); else this.closeDialog(); }));
      return;
    }
    if (v.choices.length) {
      v.choices.forEach((c, i) => add(c.text, () => { const n = runner.choose(i); if (n) this.showView(runner, n); else this.closeDialog(); }, c.enabled, c.hint, i + 1));
    } else {
      const n = runner.def.nodes[runner.node!];
      if (n.next) add('Weiter', () => { const x = runner.advance(); if (x) this.showView(runner, x); else this.closeDialog(); });
      else add('Ende', () => this.closeDialog());
    }
  }

  /** Einfaches Auswahlmenü im Dialogfenster (Bett, Schrank, Kühlschrank …). */
  menu(title: string, text: string, options: { label: string; fn?: () => void; disabled?: boolean }[]) {
    this.setModal(true);
    $('dialog').classList.remove('hidden');
    $('dname').textContent = title;
    $('dtext').textContent = text;
    const box = $('dchoices');
    box.innerHTML = '';
    options.forEach((o, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<span class="num">${i + 1}</span>${esc(o.label)}`;
      b.disabled = !!o.disabled;
      b.addEventListener('click', () => { this.closeDialog(); o.fn?.(); });
      box.appendChild(b);
    });
  }

  closeDialog() {
    $('dialog').classList.add('hidden');
    this.setModal(false);
    const d = this.dialogDone; this.dialogDone = null; d?.();
  }

  // ------------------------------------------------------------------ Laden
  openShop(shopId: string, onClose: () => void) {
    const shop = SHOPS[shopId];
    const st = this.s();
    const el = $('shop');
    el.classList.remove('hidden');
    let bought = 0;
    const render = () => {
      const cash = st.balance('player.cash'), bank = st.balance('player.bank');
      $('shopcard').innerHTML = `<h2>${esc(shop.name)}</h2><p style="margin:0;color:#9fb0c4">Bar ${euro(cash)} · Girokonto ${euro(bank)}</p>` +
        shop.items.map(id => { const it = ITEMS[id]; const can = cash >= it.price || bank >= it.price; return `<div class="row"><span class="ic">${it.icon}</span><span class="nm">${esc(it.name)}<small>${esc(it.desc)}</small></span><span class="pr">${euro(it.price)}</span><button class="sbtn" data-buy="${id}" ${can ? '' : 'disabled'}>Kaufen</button></div>`; }).join('') +
        `<div style="display:flex;justify-content:flex-end;padding-top:6px"><button class="sbtn alt" id="shopclose">Fertig</button></div>`;
      $('shopcard').querySelectorAll<HTMLButtonElement>('[data-buy]').forEach(b => b.addEventListener('click', () => {
        const id = b.dataset.buy!, it = ITEMS[id];
        const fromCash = st.balance('player.cash') >= it.price;
        const ok = st.transfer(fromCash ? 'player.cash' : 'player.bank', shop.account, it.price, `${shop.name}: ${it.name}${fromCash ? '' : ' (Karte)'}`);
        if (ok) { st.addItem(id); bought++; this.hooks.coin(); this.toast(`${it.name} gekauft${fromCash ? '' : ' (mit Karte)'}.`, 2); }
        render();
      }));
      $('shopclose').addEventListener('click', () => {
        el.classList.add('hidden');
        if (bought) {
          st.remember(shop.seller, 'bought_something');
          st.changeRelation(shop.seller, 1);
          if (st.d.objective === 'obj_breakfast') { st.d.objective = st.flag('quest.zeitung') === 'active' ? 'obj_zeitung' : 'obj_explore'; this.toast('Frühstück besorgt. Iss etwas über die Tasche im Smartphone.'); }
        }
        onClose();
      });
    };
    render();
  }

  // ------------------------------------------------------------------ Smartphone
  openPhone() {
    if (this.modal) return;
    this.setModal(true);
    $('phone').classList.remove('hidden');
    const st = this.s();
    const tabs: [string, string, string][] = [
      ['map', 'Karte', '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'],
      ['bag', 'Tasche', '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a3 3 0 016 0v2"/>'],
      ['contacts', 'Kontakte', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'],
      ['tasks', 'Aufgaben', '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'],
      ['bank', 'Bank', '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>'],
      ['save', 'Speichern', '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>'],
      ['settings', 'Optionen', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'],
      ['close', 'Zurück', '<path d="M15 6l-6 6 6 6"/>'],
    ];
    $('ptabs').innerHTML = tabs.map(([id, l, svg]) => `<button data-tab="${id}" class="${id === this.phoneTab ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>${l}</button>`).join('');
    $('ptabs').querySelectorAll<HTMLButtonElement>('button').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.tab === 'close') { this.closePhone(); return; }
      this.phoneTab = b.dataset.tab!;
      $('ptabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      this.renderApp(st);
    }));
    this.renderApp(st);
  }

  closePhone() { $('phone').classList.add('hidden'); this.setModal(false); }

  private renderApp(st: GameState) {
    const body = $('pbody');
    switch (this.phoneTab) {
      case 'map': return this.renderMap(body);
      case 'bag': {
        const items = Object.entries(st.d.inventory);
        body.innerHTML = `<div class="apph">Tasche</div>` + items.map(([id, n]) => {
          const it = ITEMS[id];
          return `<div class="row"><span class="ic">${it.icon}</span><span class="nm">${esc(it.name)}${n > 1 ? ` ×${n}` : ''}<small>${esc(it.desc)}</small></span>${it.use ? `<button class="sbtn" data-use="${id}">${esc(it.use.label)}</button>` : ''}</div>`;
        }).join('') + `<p style="color:#9fb0c4;font-size:13px">Bar ${euro(st.balance('player.cash'))}</p>`;
        body.querySelectorAll<HTMLButtonElement>('[data-use]').forEach(b => b.addEventListener('click', () => {
          const it = ITEMS[b.dataset.use!];
          if (!it.use) return;
          apply(it.use.effects, st);
          if (it.use.consume) st.removeItem(b.dataset.use!);
          this.toast(`${it.name}: ${it.use.label.toLowerCase()} – lecker.`, 2);
          this.renderApp(st);
        }));
        return;
      }
      case 'contacts': {
        const met = Object.entries(st.d.npcs).filter(([id, r]) => r.met > 0 && NPCS[id]);
        const memText: Record<string, string> = { asked_about_house: 'Hat dir vom Haus erzählt', asked_for_work: 'Du hast nach Arbeit gefragt', brought_newspaper: 'Du hast ihr die Zeitung gebracht', bought_something: 'Du hast bei ihm eingekauft', errand_for_hanne: 'Weiß, dass du für Frau Kowalski einkaufst', accepted_job: 'Du hilfst morgen um 7 Uhr beim Ausladen' };
        body.innerHTML = `<div class="apph">Kontakte</div>` + (met.length ? met.map(([id, r]) => {
          const n = NPCS[id];
          const mems = [...new Set(r.memories.map(m => memText[m.event]).filter(Boolean))];
          return `<div class="card"><h3>${esc(n.name)}</h3><p>${esc(n.job)} · ${n.age} Jahre</p><p>${esc(n.home)}</p><div class="bar"><i style="width:${(r.relation + 100) / 2}%"></i></div><p style="margin-top:6px">Beziehung ${r.relation > 0 ? '+' : ''}${r.relation}</p>${mems.length ? `<p style="margin-top:6px">${mems.map(esc).join(' · ')}</p>` : ''}</div>`;
        }).join('') : '<div class="card"><p>Noch niemanden kennengelernt. Sprich Leute an.</p></div>');
        return;
      }
      case 'tasks': {
        const z = st.flag('quest.zeitung');
        const visited = POIS.filter(p => st.flag(`visited.${p}`));
        body.innerHTML = `<div class="apph">Aufgaben</div><div class="card"><h3>Aktuelles Ziel</h3><p>${esc(OBJECTIVES[st.d.objective] ?? '–')}</p></div>` +
          (z ? `<div class="card"><h3>Eine Zeitung für Frau Kowalski</h3><p>${z === 'active' ? (st.count('zeitung') ? 'Zeitung dabei. Zurück zu Frau Kowalski (Treppenhaus, vor dem Haus oder klingeln).' : 'Hol eine Zeitung im Kantkiosk.') : z === 'done' ? 'Erledigt. Frau Kowalski war sehr dankbar.' : 'Abgelehnt.'}</p></div>` : '') +
          (st.flag('job.murat_accepted') ? `<div class="card"><h3>Aushilfe im Kantkiosk</h3><p>Murat erwartet dich morgens um 7 Uhr. (Die Schicht selbst kommt in der nächsten Ausbaustufe.)</p></div>` : '') +
          `<div class="card"><h3>Die Gegend erkunden</h3><p>${visited.length} von ${POIS.length} Orten besucht</p><div class="bar"><i style="width:${(visited.length / POIS.length) * 100}%"></i></div><p style="margin-top:8px">${POIS.map(p => `${st.flag(`visited.${p}`) ? '✓' : '·'} ${esc(p)}`).join('<br>')}</p></div>`;
        return;
      }
      case 'bank': {
        const rows = [...st.d.ledger].reverse().slice(0, 40).map(t => {
          const out = t.from.startsWith('player.'), into = t.to.startsWith('player.');
          if (!out && !into) return '';
          const sign = out && !into ? 'neg' : 'pos';
          return `<div><span>${clockText(t.t)} · ${esc(t.text)}</span><span class="${sign}">${sign === 'neg' ? '−' : '+'}${euro(t.amount)}</span></div>`;
        }).join('');
        body.innerHTML = `<div class="apph">Bank</div><div class="card"><h3>Girokonto</h3><p style="font-size:24px;color:#fff;font-weight:800">${euro(st.balance('player.bank'))}</p></div><div class="card"><h3>Bargeld</h3><p style="font-size:24px;color:#fff;font-weight:800">${euro(st.balance('player.cash'))}</p></div><div class="card ledger"><h3>Umsätze</h3>${rows || '<p>Noch keine Umsätze.</p>'}</div>`;
        return;
      }
      case 'save': {
        let when = 'kein Spielstand';
        try { const raw = localStorage.getItem('projectberlin.save1'); if (raw) when = new Date(JSON.parse(raw).savedAt).toLocaleString('de-DE'); } catch { when = 'Speicher nicht verfügbar'; }
        body.innerHTML = `<div class="apph">Speichern</div><div class="card"><p>Gespeichert wird in diesem Browser auf diesem Gerät. Automatisch beim Betreten und Verlassen von Gebäuden und alle zwei Minuten.</p><p style="margin-top:8px">Letzter Stand: ${esc(when)}</p></div><div class="seg"><button id="sv">Jetzt speichern</button><button id="ld">Letzten Stand laden</button><button id="ng">Neues Spiel …</button></div><p id="svmsg" style="color:#9fb0c4"></p>`;
        $('sv').addEventListener('click', () => { $('svmsg').textContent = this.hooks.save() ? 'Gespeichert.' : 'Speichern nicht möglich (privater Modus?).'; });
        $('ld').addEventListener('click', () => { this.closePhone(); this.hooks.load(); });
        $('ng').addEventListener('click', e => {
          const b = e.currentTarget as HTMLButtonElement;
          if (b.dataset.armed) { this.closePhone(); this.hooks.newGame(); } else { b.dataset.armed = '1'; b.textContent = 'Wirklich? Nochmal tippen'; }
        });
        return;
      }
      case 'settings': {
        const s = this.hooks.settings.get();
        const seg = (name: string, opts: [string, string][], cur: string) => `<div class="card"><h3>${name}</h3><div class="seg">${opts.map(([v, l]) => `<button data-k="${name}" data-v="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
        body.innerHTML = `<div class="apph">Optionen</div>` + seg('Grafik', [['low', 'Niedrig'], ['high', 'Hoch']], s.quality) + `<p style="color:#9fb0c4;font-size:13px;margin:-4px 0 10px">Grafik wirkt beim nächsten Start.</p>` +
          seg('Kamera', [['0.6', 'Langsam'], ['1', 'Normal'], ['1.5', 'Schnell']], String(s.sens)) + seg('Ton', [['on', 'An'], ['off', 'Aus']], s.sound ? 'on' : 'off');
        body.querySelectorAll<HTMLButtonElement>('[data-k]').forEach(b => b.addEventListener('click', () => {
          const n = { ...this.hooks.settings.get() };
          if (b.dataset.k === 'Grafik') n.quality = b.dataset.v as Settings['quality'];
          if (b.dataset.k === 'Kamera') n.sens = Number(b.dataset.v);
          if (b.dataset.k === 'Ton') n.sound = b.dataset.v === 'on';
          this.hooks.settings.set(n);
          this.renderApp(st);
        }));
        return;
      }
    }
  }

  private renderMap(body: HTMLElement) {
    body.innerHTML = `<div class="apph">Karte</div><div id="mapwrap"><canvas id="mapc"></canvas><div class="mapz"><button id="mz-in" aria-label="Hineinzoomen">+</button><button id="mz-out" aria-label="Herauszoomen">−</button><button id="mz-me" aria-label="Zentrieren">◎</button></div></div>`;
    const cv = $('mapc') as HTMLCanvasElement;
    const me = this.hooks.mapMarkers()[0];
    if (me && !this.map.drag) { this.map.cx = me.x; this.map.cz = me.z; }
    const draw = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = r.width * dpr; cv.height = r.height * dpr;
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#ded9cf'; g.fillRect(0, 0, r.width, r.height);
      const z = this.map.zoom;
      const sx = this.map.cx - this.area[0] - r.width / 2 / z, sz = this.map.cz - this.area[1] - r.height / 2 / z;
      g.imageSmoothingEnabled = true;
      g.drawImage(this.mapCanvas, sx, sz, r.width / z, r.height / z, 0, 0, r.width, r.height);
      for (const m of this.hooks.mapMarkers()) {
        const px = (m.x - this.area[0] - sx) * z, py = (m.z - this.area[1] - sz) * z;
        if (m.heading !== undefined) {
          g.save(); g.translate(px, py); g.rotate(-m.heading + Math.PI);
          g.fillStyle = m.color; g.strokeStyle = '#fff'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke(); g.restore();
        } else {
          g.fillStyle = m.color; g.strokeStyle = '#fff'; g.lineWidth = 2;
          g.beginPath(); g.arc(px, py, 6, 0, 7); g.fill(); g.stroke();
          g.font = 'bold 12px Arial'; g.fillStyle = '#111'; g.textAlign = 'left'; g.fillText(m.label, px + 9, py + 4);
        }
      }
    };
    draw();
    $('mz-in').addEventListener('click', () => { this.map.zoom = Math.min(6, this.map.zoom * 1.4); draw(); });
    $('mz-out').addEventListener('click', () => { this.map.zoom = Math.max(0.35, this.map.zoom / 1.4); draw(); });
    $('mz-me').addEventListener('click', () => { const m = this.hooks.mapMarkers()[0]; if (m) { this.map.cx = m.x; this.map.cz = m.z; } draw(); });
    const down = (x: number, y: number) => { this.map.drag = { x, y, cx: this.map.cx, cz: this.map.cz }; };
    const move = (x: number, y: number) => { const d = this.map.drag; if (!d) return; this.map.cx = d.cx - (x - d.x) / this.map.zoom; this.map.cz = d.cz - (y - d.y) / this.map.zoom; draw(); };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); down(e.clientX, e.clientY); });
    cv.addEventListener('pointermove', e => move(e.clientX, e.clientY));
    cv.addEventListener('pointerup', () => { this.map.drag = null; });
  }
}
