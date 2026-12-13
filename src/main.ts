import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-800.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-400-italic.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './style.css';
import { BMAP, ENEMIES } from './data/defs';
import { LORE } from './data/events';
import { Game, Settings, Building, Unit, DEFAULT_SETTINGS } from './sim/game';
import { Renderer } from './render/renderer';
import { Hud, AppApi } from './ui/hud';
import { Input } from './ui/input';
import { Menu, LOAD_LINES, CAMPAIGN } from './ui/menu';
import { audio } from './audio/audio';
import { saveGame, loadGame, hasSave, loadPrefs, savePrefs, loadMeta, saveMeta, Prefs, Meta } from './save';
import { icon } from './ui/icons';

class App implements AppApi {
  g: Game | null = null;
  r: Renderer;
  hud: Hud;
  menu: Menu;
  input: Input;
  prefs: Prefs & { __onHint?: (id: string) => void };
  meta: Meta;
  buildType: string | null = null;
  selected: Building | null = null;
  selUnits: Unit[] = [];
  overlay = 0;
  boxSelect = false;
  groups: number[][] = [[], [], [], [], []];
  airshipMode = false;
  campaign = -1;
  pending: { tiles: [number, number][]; type: string } | null = null;
  buildStart: { x: number; y: number } | null = null;
  boxStartPt: { x: number; y: number } | null = null;
  last = performance.now();
  musicTimer = 0;
  onboardT = 0;
  running = false;

  constructor() {
    this.prefs = loadPrefs();
    this.meta = loadMeta();
    this.prefs.__onHint = (id) => { if (!this.meta.hints.includes(id)) { this.meta.hints.push(id); saveMeta(this.meta); } };
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    this.r = new Renderer(canvas);
    (window as any).__renderer = this.r;
    this.hud = new Hud(this);
    this.hud.mount();
    this.hud.seenHints = new Set(this.meta.hints);
    this.menu = new Menu({
      start: (s, c) => this.start(s, c), continueGame: () => this.loadNow(), hasSave: () => hasSave('auto'), prefs: this.prefs, applyPrefs: () => this.applyPrefs(),
    });
    this.input = new Input(canvas, this.r, {
      tap: (x, y, t) => this.onTap(x, y, t),
      longPress: (x, y) => this.onLong(x, y),
      buildDown: (x, y, t) => this.onBuildDown(x, y, t),
      buildMove: (x, y) => this.onBuildMove(x, y),
      buildUp: (x, y, t) => this.onBuildUp(x, y, t),
      hover: (x, y) => this.onHover(x, y),
      boxStart: (x, y) => this.onBoxStart(x, y),
      boxMove: (x, y) => this.onBoxMove(x, y),
      boxEnd: (x, y) => this.onBoxEnd(x, y),
      key: (e) => this.onKey(e),
      anyInput: () => { audio.unlock(); this.hud.hideRadial(); },
    });
    window.addEventListener('resize', () => this.r.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.g && !this.g.over) this.saveNow(); });
    this.applyPrefs();
    document.getElementById('hud')!.classList.add('hidden');
    this.menu.show();
    this.menu.title();
    requestAnimationFrame(() => this.loop());
  }

  applyPrefs() {
    const p = this.prefs;
    savePrefs(p);
    audio.vol = { music: p.music, sfx: p.sfx, ui: p.ui }; audio.applyVol();
    document.body.classList.toggle('text-s', p.text === 's');
    document.body.classList.toggle('text-l', p.text === 'l');
    document.body.classList.toggle('lefty', !!p.lefty);
    this.r.setQuality(p.quality);
    if (this.g) this.g.settings.smartPause = p.smartPause;
  }

  // ---------- Partie ----------
  async start(s: Settings, campaign = -1) {
    this.campaign = campaign;
    await this.iris(async () => {
      this.menu.loading(LOAD_LINES[Math.floor(Math.random() * LOAD_LINES.length)], campaign >= 0 ? `Karte ${campaign + 1}: ${CAMPAIGN[campaign].name}` : `Überleben · ${s.size}² · ${s.days} Tage`);
      this.menu.setLoad(0.2);
      await wait(250);
      const g = new Game({ ...s, smartPause: this.prefs.smartPause });
      this.menu.setLoad(0.6);
      await wait(60);
      g.setup();
      this.menu.setLoad(0.9);
      this.bind(g);
      await wait(400);
      this.menu.setLoad(1);
      await wait(250);
    });
  }

  async loadNow() {
    const data = await loadGame('auto');
    if (!data) { this.hud.toast('Kein Spielstand gefunden.', 'warn'); return; }
    await this.iris(async () => {
      this.menu.loading('Das Logbuch wird aufgeschlagen…', `Tag ${data.day}`);
      await wait(200);
      const g = Game.deserialize(data);
      g.settings.smartPause = this.prefs.smartPause;
      this.campaign = data.campaign ?? -1;
      this.bind(g);
      this.menu.setLoad(1);
      await wait(250);
    });
  }

  bind(g: Game) {
    this.g = g;
    this.selected = null; this.selUnits = []; this.buildType = null; this.pending = null; this.groups = [[], [], [], [], []];
    this.r.attach(g);
    this.r.cam.distT = 34; this.r.cam.dist = 34;
    this.hud.reset();
    g.on((type, data) => this.onGameEvent(type, data));
    this.menu.hide();
    document.getElementById('hud')!.classList.remove('hidden');
    this.running = true;
    this.onboardT = 0;
    this.hud.showHint('start', 'Logbuch, Tag 1', 'Wir sind gelandet. Der Dampfkern in der Mitte ist das Herz der Kolonie: Er braucht Kohle, gibt Druck und Wärme. Ein Finger verschiebt die Karte, zwei Finger zoomen und drehen.');
    audio.setTheme('day');
  }

  async saveNow() {
    const g = this.g; if (!g || g.over) return;
    const d = g.serialize() as any;
    d.campaign = this.campaign;
    await saveGame('auto', d);
  }

  toMainMenu() {
    if (this.g && !this.g.over) this.saveNow();
    this.iris(async () => {
      this.running = false;
      this.g = null;
      document.getElementById('hud')!.classList.add('hidden');
      document.querySelectorAll('.screen').forEach(e => e.remove());
      this.menu.show();
      await this.menu.main();
    });
  }

  async iris(fn: () => Promise<void>) {
    const ir = document.getElementById('iris')!;
    audio.play('gear');
    ir.classList.add('close');
    await wait(480);
    await fn();
    ir.classList.remove('close');
  }

  // ---------- Spielereignisse ----------
  onGameEvent(type: string, data: any) {
    const g = this.g!;
    switch (type) {
      case 'build': this.r.addBuilding(data); break;
      case 'remove': this.r.removeBuilding(data); if (this.selected === data) this.selected = null; break;
      case 'finished': if (Renderer.INST_TYPES.includes(data.type)) this.r.instDirty = true; audio.play('build'); break;
      case 'placed': audio.play('build'); break;
      case 'sfx': audio.play(data); break;
      case 'bell': audio.play('bell'); break;
      case 'waveWarn': audio.play('siren'); this.hud.showHint('welle', 'Die Welle naht', 'Wellen werden zwei Tage vorher mit Richtung angekündigt (Pfeile auf der Minikarte). Schließe die Mauer in dieser Richtung und stelle Türme dahinter. Wachtürme verraten, welche Gegner kommen.'); break;
      case 'waveStart': audio.play('siren'); this.r.cam.shake = 0.3; break;
      case 'breach': audio.play('alarm'); break;
      case 'morning': if (data) this.hud.showReport(data); this.checkAchievements(); break;
      case 'night': this.hud.showHint('nacht', 'Die erste Nacht', 'Nachts rückt der Nebel näher. Kleine Gruppen greifen an, Türme sehen schlechter. Beheizte Zonen um Kern und Rohre verlangsamen die Befallenen.'); break;
      case 'lore': if (!this.meta.lore.includes(data)) { this.meta.lore.push(data); saveMeta(this.meta); this.hud.toast('Archiv: ' + LORE[data].title, 'good'); } break;
      case 'research': audio.play('good'); break;
      case 'over': this.gameOver(data); break;
      case 'pause': break;
    }
  }

  checkAchievements() {
    const g = this.g!; const A = this.meta.achievements; const add = (id: string) => { if (!A.includes(id)) { A.push(id); saveMeta(this.meta); } };
    if (g.stats.wavesSurvived >= 1) add('erste_welle');
    if (g.horde.killed >= 1000) add('tausend');
    if (g.laws.has('m_neue_ordnung')) add('maschine');
    if (g.laws.has('f_glaubensstaat')) add('flamme');
    if (g.count('tesla')) add('tesla');
  }

  gameOver(o: { win: boolean; text: string; score: number }) {
    const g = this.g!;
    audio.setTheme(o.win ? 'victory' : 'defeat');
    if (o.win) { if (!this.meta.achievements.includes('flut')) this.meta.achievements.push('flut'); if (this.campaign >= 0) { const p = +(localStorage.getItem('ew_campaign') || '0'); try { localStorage.setItem('ew_campaign', String(Math.max(p, this.campaign + 1))); } catch { /* */ } } }
    this.meta.best = Math.max(this.meta.best, o.score); saveMeta(this.meta);
    saveGame('auto', null);
    const el = document.createElement('div');
    el.className = 'screen';
    el.style.backgroundImage = `url(art/${o.win ? 'sieg' : 'niederlage'}.webp)`;
    el.innerHTML = `<div class="logpage"><h1>${o.win ? `Tag ${g.day} überstanden` : 'Die Kolonie ist gefallen'}</h1><p>${o.text}</p>
      <div class="stats"><div>Tage<br><b>${g.day}</b></div><div>Überlebende<br><b>${g.popTotal()}</b></div><div>Tote<br><b>${g.stats.deaths}</b></div><div>Vernichtet<br><b>${g.horde.killed}</b></div><div>Wellen<br><b>${g.stats.wavesSurvived}</b></div><div>Punkte<br><b>${o.score.toLocaleString('de-DE')}</b></div></div>
      <button class="btn" id="ovOk">${o.win ? 'Weiter' : 'Zum Hauptmenü'}</button></div>`;
    document.body.appendChild(el);
    if (!o.win) { this.r.cam.distT = 90; }
    document.getElementById('ovOk')!.onclick = () => { audio.play('click'); el.remove(); this.toMainMenu(); };
  }

  // ---------- Steuerung ----------
  setSpeed(s: number) {
    const g = this.g; if (!g) return;
    if (s === 0) { g.paused = !g.paused; g.pauseReason = ''; }
    else { g.speed = s; g.paused = false; g.pauseReason = ''; }
  }
  togglePause() { const g = this.g; if (!g) return; g.paused = !g.paused; g.pauseReason = ''; }
  setOverlay(o: number) {
    this.overlay = o; this.r.overlay = o as any;
    this.r.rings.clear();
    if (o === 3) this.r.showRanges();
    if (o === 1) this.hud.showHint('ov_druck', 'Druck & Wärme', 'Orange Flächen sind beheizt: Befallene werden dort langsamer. Gebäude der Stufe 2 und 3 brauchen einen Rohranschluss an den Kern. Mit der Entfernung sinkt der Druck – Verstärkerstationen gleichen das aus.');
    if (o === 2) this.hud.showHint('ov_laerm', 'Lärm', 'Rote Flächen zeigen Lärm. Fabriken und Kanonen locken Befallene aus der Umgebung an. Wer schnell wächst, zieht die Horde auf sich.');
  }
  jumpTo(x: number, y: number) { this.r.cam.x = x; this.r.cam.z = y; }

  selectBuildType(type: string | null) {
    this.buildType = type; this.pending = null; this.buildStart = null;
    this.r.setGhost(null, [], []);
    this.hud.showConfirm(null);
    this.hud.showBuildBar(type);
    if (type) { this.selectBuilding(null); this.clearUnits(); this.hud.hideRadial(); }
    if (this.overlay === 3 && !type) this.r.showRanges();
  }
  selectBuilding(b: Building | null) {
    this.selected = b; this.r.selected = b;
    if (b) {
      const d = BMAP[b.type];
      this.hud.showHint('sel_' + b.type, d.name, d.desc);
      if (d.core) this.hud.showHint('kern', 'Der Dampfkern', 'Hier steuerst du Überdruck (mehr Kraft für eine Nacht, mit Risiko), die Ventile (Fabriken abschalten, damit Türme mehr Druck bekommen) und schickst Späher in die Ruinen.');
    }
  }
  clearUnits() { for (const u of this.selUnits) u.sel = false; this.selUnits = []; }
  setUnits(us: Unit[]) { this.clearUnits(); this.selUnits = us; for (const u of us) u.sel = true; if (us.length) this.selectBuilding(null); }
  useGroup(i: number) {
    const g = this.g; if (!g) return;
    const us = g.units.filter(u => this.groups[i].includes(u.id));
    if (!us.length) { this.hud.toast('Gruppe ' + (i + 1) + ' ist leer. Einheiten wählen und Knopf lange drücken.', 'info'); return; }
    const same = us.length === this.selUnits.length && us.every(u => u.sel);
    this.setUnits(us);
    if (same) { const cx = us.reduce((a, u) => a + u.x, 0) / us.length, cy = us.reduce((a, u) => a + u.y, 0) / us.length; this.jumpTo(cx, cy); }
  }
  setGroup(i: number) { this.groups[i] = this.selUnits.map(u => u.id); }
  toggleBoxSelect() { this.boxSelect = !this.boxSelect; if (this.boxSelect) this.hud.toast('Rahmenauswahl: Ziehe einen Rahmen um deine Einheiten.', 'info'); }
  startAirship() {
    const g = this.g!; if (!g.airshipReady) { this.hud.toast('Das Luftschiff ist heute schon geflogen.', 'warn'); return; }
    this.airshipMode = true; this.hud.toast('Tippe auf das Ziel des Bombardements.', 'info');
  }
  openMenu() { this.hud.openPauseMenu(); }
  openSettings() {
    const box = this.hud.modal(this.menu.settingsHtml(this.prefs), 'panel sheet rivet');
    this.menu.bindSettings(box, () => this.openSettings());
  }

  // ---------- Bauen ----------
  tileFor(wx: number, wy: number, type: string) {
    const d = BMAP[type];
    return { x: Math.floor(wx - d.w / 2 + 0.5), y: Math.floor(wy - d.h / 2 + 0.5) };
  }
  ghostAt(tiles: [number, number][]) {
    const g = this.g!, type = this.buildType!;
    const d = BMAP[type];
    let budget = { ...g.res };
    const ok = tiles.map(([x, y]) => {
      const c = g.canPlace(type, x, y);
      let afford = true;
      for (const k in d.cost) { (budget as any)[k] -= (d.cost as any)[k]; if ((budget as any)[k] < 0) afford = false; }
      return c.ok && afford;
    });
    // gleiche Kacheln nur einmal
    this.r.setGhost(type, tiles, ok);
    const n = ok.filter(Boolean).length;
    const reason = tiles.length === 1 ? (g.canPlace(type, tiles[0][0], tiles[0][1]).reason ?? (ok[0] ? '' : 'Material fehlt')) : `${n} von ${tiles.length} Feldern baubar`;
    this.hud.showBuildBar(type, reason);
    return ok;
  }
  onBuildDown(x: number, y: number, _t: string) {
    if (!this.buildType || !this.g) return false;
    const p = this.r.pick(x, y); if (!p) return false;
    const t = this.tileFor(p.x, p.y, this.buildType);
    this.buildStart = t;
    this.pending = null; this.hud.showConfirm(null);
    this.ghostAt([[t.x, t.y]]);
    return true;
  }
  currentTiles(x: number, y: number): [number, number][] {
    const p = this.r.pick(x, y); if (!p || !this.buildType) return [];
    const t = this.tileFor(p.x, p.y, this.buildType);
    const d = BMAP[this.buildType];
    if (d.line && this.buildStart) return this.g!.lineTiles(this.buildStart.x, this.buildStart.y, t.x, t.y).slice(0, 120);
    return [[t.x, t.y]];
  }
  onBuildMove(x: number, y: number) { if (!this.buildType) return; const tiles = this.currentTiles(x, y); if (tiles.length) this.ghostAt(tiles); }
  onBuildUp(x: number, y: number, ptype: string) {
    if (!this.buildType) return;
    if (ptype === 'cancel') { this.r.setGhost(null, [], []); this.buildStart = null; return; }
    const tiles = this.currentTiles(x, y);
    if (!tiles.length) return;
    this.pending = { tiles, type: this.buildType };
    if (ptype === 'mouse') { this.confirmBuild(); return; }
    const last = tiles[tiles.length - 1], d = BMAP[this.buildType];
    const sp = this.r.project(last[0] + d.w / 2, last[1] + d.h / 2, 1.2);
    this.hud.showConfirm(Math.max(70, Math.min(innerWidth - 70, sp.x)), Math.max(120, sp.y));
  }
  confirmBuild() {
    const g = this.g, p = this.pending; if (!g || !p) return;
    const d = BMAP[p.type];
    let n = 0;
    if (d.line) n = g.placeLine(p.type, p.tiles);
    else if (g.place(p.type, p.tiles[0][0], p.tiles[0][1])) { n = 1; audio.play('build'); }
    if (!n) { const r = g.canPlace(p.type, p.tiles[0][0], p.tiles[0][1]); this.hud.toast(r.ok ? 'Nicht genug Material.' : r.reason!, 'warn'); }
    else {
      if (d.wall) this.hud.showHint('mauer', 'Mauern', 'Jede Lücke ist tödlich. Die Befallenen suchen den kürzesten Weg zu deinen Gebäuden – eine geschlossene Mauer zwingt sie, sich durchzubeißen. Lass Platz zwischen Mauer und Häusern, Türme dahinter.');
      if (d.pressure) this.hud.showHint('druck', 'Dampfdruck', 'Dieses Gebäude braucht Druck. Verbinde es mit Dampfrohren (Kategorie Dampf) mit dem Kern. Das Overlay „Druck“ zeigt das Netz.');
    }
    this.pending = null; this.buildStart = null;
    this.hud.showConfirm(null);
    this.r.setGhost(null, [], []);
    this.hud.renderDrawer();
  }
  cancelBuild() { this.pending = null; this.buildStart = null; this.hud.showConfirm(null); this.r.setGhost(null, [], []); }
  onHover(x: number, y: number) {
    if (!this.buildType || this.pending || !this.g) return;
    const p = this.r.pick(x, y); if (!p) return;
    const t = this.tileFor(p.x, p.y, this.buildType);
    this.ghostAt([[t.x, t.y]]);
  }

  // ---------- Auswahl ----------
  unitAtScreen(x: number, y: number): Unit | null {
    const g = this.g!; let best: Unit | null = null, bd = 34;
    for (const u of g.units) { const p = this.r.project(u.x, u.y, 0.5); const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = u; } }
    return best;
  }
  buildingAt(wx: number, wy: number): Building | null {
    const g = this.g!; const tx = Math.floor(wx), ty = Math.floor(wy);
    if (!g.inBounds(tx, ty)) return null;
    const id = g.occ[ty * g.size + tx];
    return id ? g.bById.get(id) ?? null : null;
  }
  onTap(x: number, y: number, _t: string) {
    const g = this.g; if (!g || this.hud.modalOpen) return;
    this.hud.hideRadial();
    const p = this.r.pick(x, y); if (!p) return;
    if (this.airshipMode) {
      this.airshipMode = false;
      const r = g.airshipStrike(p.x, p.y);
      if (r) this.hud.toast(r, 'warn'); else { audio.play('siren'); if (!this.meta.achievements.includes('luftschiff')) { this.meta.achievements.push('luftschiff'); saveMeta(this.meta); } }
      return;
    }
    const u = this.unitAtScreen(x, y);
    if (u) { audio.play('click'); this.setUnits([u]); this.hud.showHint('einheit', 'Einheiten', 'Tippe auf die Karte, um ausgewählte Einheiten zu bewegen. Sie feuern selbstständig auf Befallene in Reichweite. Der Kommandant stärkt alle in seiner Nähe.'); return; }
    const b = this.buildingAt(p.x, p.y);
    if (this.selUnits.length && !(b && !BMAP[b.type].pipe && !BMAP[b.type].trap && !BMAP[b.type].gate)) {
      g.orderMove(this.selUnits, p.x, p.y);
      this.r.glowP.add({ x: p.x, y: 0.2, z: p.y, life: 0, max: 0.5, size: 1.2, grow: -1, r: 0.9, g: 0.7, b: 0.4, a: 0.8 });
      audio.play('click');
      return;
    }
    if (b) { audio.play('click'); this.clearUnits(); this.selectBuilding(b); return; }
    this.clearUnits(); this.selectBuilding(null);
  }
  onLong(x: number, y: number) {
    const g = this.g; if (!g || this.buildType) return;
    const p = this.r.pick(x, y); if (!p) return;
    const b = this.buildingAt(p.x, p.y);
    if (b) { audio.play('gear'); this.selectBuilding(b); this.hud.showRadial(x, y, b); }
  }
  onBoxStart(x: number, y: number) { if (!this.boxSelect) return false; this.boxStartPt = { x, y }; return true; }
  onBoxMove(x: number, y: number) {
    const s = this.boxStartPt!; const el = this.hud.el.selbox;
    el.classList.remove('hidden');
    Object.assign(el.style, { left: Math.min(s.x, x) + 'px', top: Math.min(s.y, y) + 'px', width: Math.abs(x - s.x) + 'px', height: Math.abs(y - s.y) + 'px' });
  }
  onBoxEnd(x: number, y: number) {
    const s = this.boxStartPt!; this.hud.el.selbox.classList.add('hidden');
    const x0 = Math.min(s.x, x), x1 = Math.max(s.x, x), y0 = Math.min(s.y, y), y1 = Math.max(s.y, y);
    const us = this.g!.units.filter(u => { const p = this.r.project(u.x, u.y, 0.5); return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; });
    this.setUnits(us);
    this.boxSelect = false;
    if (us.length) audio.play('click');
  }
  onKey(e: KeyboardEvent) {
    const g = this.g; if (!g) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); this.togglePause(); }
    if (k === '1' || k === '2' || k === '3') this.setSpeed(+k);
    if (k === 'q') this.r.cam.yawT += Math.PI / 4;
    if (k === 'e') this.r.cam.yawT -= Math.PI / 4;
    if (k === 'escape') { if (this.hud.modalOpen) this.hud.closeModal(); else if (this.buildType) this.selectBuildType(null); else { this.selectBuilding(null); this.clearUnits(); } }
    if (k === 'delete' && this.selected) { g.demolish(this.selected); this.selectBuilding(null); }
  }

  // ---------- Hauptschleife ----------
  loop() {
    requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const g = this.g;
    if (g && this.running) {
      this.input.frame(dt);
      if (!this.hud.modalOpen) g.update(dt);
      // Ereignisse anzeigen
      if (!this.hud.modalOpen && g.pendingEvents.length && !g.over) {
        g.paused = true; g.pauseReason = 'Ereignis';
        this.hud.showEvent(0, () => { if (!g.pendingEvents.length) { g.paused = false; g.pauseReason = ''; } });
      }
      if (g.autoSaveFlag) { g.autoSaveFlag = false; this.saveNow(); }
      // Wände nachziehen, solange gebaut wird
      if (g.tick % 6 === 0 && g.buildings.some(b => b.built < 1 && Renderer.INST_TYPES.includes(b.type))) this.r.instDirty = true;
      this.hud.update(dt);
      this.music(dt);
      this.onboarding(dt);
    }
    this.r.render(dt);
  }

  music(dt: number) {
    const g = this.g!;
    this.musicTimer -= dt; if (this.musicTimer > 0) return; this.musicTimer = 1;
    if (g.over) return;
    const w = g.nextWave();
    if (g.waveActive) {
      audio.setTheme(w?.final ? 'final' : 'wave');
      // sichtbare Befallene und Nähe
      let vis = 0, near = 0; const H = g.horde, s = g.size; const cx = g.core.x, cy = g.core.y;
      for (let i = 0; i < H.n; i++) { const k = (H.y[i] | 0) * s + (H.x[i] | 0); if (g.vis[k] & 2) { vis++; if (Math.abs(H.x[i] - cx) < 30 && Math.abs(H.y[i] - cy) < 30) near++; } }
      const koloss = Array.from({ length: H.n }, (_, i) => H.type[i]).some(t => ENEMIES[t].boss);
      const breach = g.tick - g.lastBreachT < 300;
      audio.setIntensity(breach || koloss ? 4 : vis > 300 ? 3 : near > 0 ? 2 : 1);
    } else audio.setTheme(g.isDark() ? 'night' : 'day');
    let visEn = 0; const H = g.horde, s = g.size;
    for (let i = 0; i < H.n; i += 3) if (g.vis[(H.y[i] | 0) * s + (H.x[i] | 0)] & 2) visEn += 3;
    audio.setAmbience(visEn, g.pressureSupply, g.overdrive);
    // Gegner-Lexikon
    for (let i = 0; i < H.n; i += 7) {
      const id = ENEMIES[H.type[i]].id;
      if (!this.meta.enemies.includes(id) && g.vis[(H.y[i] | 0) * s + (H.x[i] | 0)] & 2) { this.meta.enemies.push(id); saveMeta(this.meta); this.hud.showHint('en_' + id, 'Neuer Gegner: ' + ENEMIES[H.type[i]].name, ENEMIES[H.type[i]].desc); }
    }
  }

  onboarding(dt: number) {
    const g = this.g!;
    this.onboardT += dt;
    const H = this.hud;
    if (this.onboardT > 6) H.showHint('holz', 'Rohstoffe', 'Öffne unten „Rohstoffe“ und baue ein Holzfällerlager am Waldrand und einen Kohlehaufen am schwarzen Kohleflöz. Produktion nahe dem Kern oder einem Lagerhaus arbeitet am besten.');
    if (this.onboardT > 20 && g.homeless > 0) H.showHint('wohnen', 'Obdach', 'Viele schlafen unter freiem Himmel. Holzhütten (Wohnen) senken Unmut und Krankheit.');
    if (g.day >= 2 && !g.buildings.some(b => BMAP[b.type].wall)) H.showHint('mauer_tipp', 'Verteidigung', 'Ziehe unter „Verteidigung“ eine Holzpalisade mit dem Finger als Linie um die Kolonie und setze Ballistentürme dahinter. Tore lassen nur eigene Einheiten durch.');
    if (g.day >= 3 && !g.count('akademie', false)) H.showHint('forschung', 'Forschung', 'Eine Akademie (Kategorie Forschung) lässt Ingenieure neue Bauten erforschen: Steinmauern, Erzminen, Dampfkanonen. Der Kolben-Knopf oben rechts öffnet den Forschungstisch.');
    if (g.day >= 4 && g.settings.laws) H.showHint('gesetze', 'Gesetzbuch', 'Alle 12 Stunden darf ein Gesetz erlassen werden. Jede Effizienz hat einen menschlichen Preis – achte auf Hoffnung und Unmut links.');
    if (g.buildings.some(b => b.infected >= 0)) H.showHint('infektion', 'Infektion', 'Ein befallenes Gebäude bringt bald neue Befallene hervor. Gegenmittel: Flammenturm oder Flammenträger in der Nähe, Medizin, oder notfalls niederbrennen.');
  }
}

function wait(ms: number) { return new Promise(r => setTimeout(r, ms)); }

// Service Worker nur außerhalb von Sandbox-Frames
try {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && window.self === window.top && !import.meta.env.DEV) {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* optional */ });
  }
} catch { /* ignorieren */ }

try {
  (window as any).__app = new App();
} catch (e) {
  console.error(e);
  const m = document.getElementById('menu')!;
  m.innerHTML = `<div class="screen" style="background-image:url(art/nacht.webp)"><div class="logpage"><h1>Der Kessel bleibt kalt</h1><p>Eisenwall braucht 3D-Grafik (WebGL), die in diesem Browser gerade nicht verfügbar ist. Bitte in Safari auf dem iPad oder in einem aktuellen Desktop-Browser öffnen.</p></div></div>`;
}
void icon; void DEFAULT_SETTINGS;
