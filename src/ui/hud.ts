import {
  BMAP, BUILDINGS, CATS, Cost, DIR_NAMES, EMAP, ENEMIES, FACTIONS, LAWS, LMAP, RES_INFO, RES_LIST, Res, T, TECHS, TMAP, UMAP, UNITS, HERO,
} from '../data/defs';
import { LORE } from '../data/events';
import type { Building, Game, Unit } from '../sim/game';
import { icon } from './icons';
import { audio } from '../audio/audio';

export interface AppApi {
  g: Game | null;
  selectBuildType(type: string | null): void;
  buildType: string | null;
  selectBuilding(b: Building | null): void;
  selected: Building | null;
  selUnits: Unit[];
  setSpeed(s: number): void;
  togglePause(): void;
  setOverlay(o: number): void;
  overlay: number;
  jumpTo(x: number, y: number): void;
  startAirship(): void;
  openMenu(): void;
  saveNow(): Promise<void>;
  loadNow(): Promise<void>;
  toMainMenu(): void;
  boxSelect: boolean;
  toggleBoxSelect(): void;
  groups: number[][];
  useGroup(i: number): void;
  setGroup(i: number): void;
  confirmBuild(): void;
  cancelBuild(): void;
  openSettings(): void;
  prefs: any;
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (n: number) => n >= 10000 ? (n / 1000).toFixed(1) + 'k' : Math.floor(n).toLocaleString('de-DE');
const costHtml = (g: Game, c: Cost, mult = 1) => Object.entries(c).map(([k, v]) => `<span class="${g.res[k as Res] < (v as number) * mult ? 'miss' : ''}">${icon(k, 'icon')}${Math.ceil((v as number) * mult)}</span>`).join('');
const costText = (c: Cost) => Object.entries(c).map(([k, v]) => `${v} ${RES_INFO[k as Res].name}`).join(', ');

export class Hud {
  root: HTMLElement;
  el: Record<string, HTMLElement> = {};
  openCat: string | null = null;
  timer = 0;
  shownMsgs = 0;
  modalOpen = false;
  drawerHtml = '';
  touching = false;
  miniBase: ImageData | null = null;
  miniCanvas!: HTMLCanvasElement;
  techSel: string | null = null;
  lawSel: string | null = null;
  lastCtxKey = '';

  constructor(public app: AppApi) {
    this.root = document.getElementById('hud')!;
  }

  mount() {
    // Während ein Finger auf Panel-Knöpfen liegt, nicht neu zeichnen (sonst geht der Tap verloren)
    this.root.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest?.('#ctx,#drawer')) this.touching = true; }, true);
    window.addEventListener('pointerup', () => { setTimeout(() => this.touching = false, 0); }, true);
    window.addEventListener('pointercancel', () => { this.touching = false; }, true);
    this.root.innerHTML = `
      <div id="top">
        <div id="resbar" class="panel"></div>
        <div id="topright">
          <div id="minimapBox" class="panel rivet"><canvas id="minimap" width="176" height="176"></canvas></div>
          <div id="quick">
            <button class="btn round" id="qLaw" title="Gesetzbuch">${icon('buch')}</button>
            <button class="btn round" id="qTech" title="Forschung">${icon('forschung')}</button>
            <button class="btn round" id="qStat" title="Kolonie">${icon('stat')}</button>
            <button class="btn round" id="qMenu" title="Logbuch">${icon('zahnrad')}</button>
          </div>
        </div>
      </div>
      <div id="clock"><svg id="gauge" viewBox="0 0 120 120"></svg><div id="clockInfo" class="panel"></div></div>
      <div id="left" class="panel rivet">
        <div class="tubes">
          <div class="tube hope"><div class="glass"><div class="fill"></div></div><div class="val"></div><div class="lbl">Hoffnung</div></div>
          <div class="tube unmut"><div class="glass"><div class="fill"></div></div><div class="val"></div><div class="lbl">Unmut</div></div>
        </div>
        <div id="groups"></div>
      </div>
      <div id="toasts"></div>
      <div id="ctx" class="panel rivet closed"></div>
      <div id="drawer" class="panel closed"></div>
      <div id="buildbar" class="panel hidden"></div>
      <div id="confirm" class="hidden"><button class="btn cta" id="cOk">${icon('check')}</button><button class="btn" id="cNo">${icon('x')}</button></div>
      <div id="radial" class="hidden"></div>
      <div id="selbox" class="hidden"></div>
      <div id="pausebadge" class="panel hidden"></div>
      <div id="hint" class="hidden"></div>
      <div id="bottom">
        <div id="tempo" class="panel">
          <button class="btn" data-sp="0" title="Pause">${icon('pause')}</button>
          <button class="btn" data-sp="1">1×</button><button class="btn" data-sp="2">2×</button><button class="btn" data-sp="3">3×</button>
        </div>
        <div id="buildmenu" class="panel">${CATS.map(c => `<button class="btn cat" data-cat="${c.id}">${icon(c.id)}<span>${c.name}</span></button>`).join('')}</div>
        <div id="overlays" class="panel">
          <button class="btn" data-ov="1">${icon('druck')}Druck</button>
          <button class="btn" data-ov="2">${icon('laerm')}Lärm</button>
          <button class="btn" data-ov="3">${icon('reichweite')}Türme</button>
        </div>
      </div>
      <div id="modal"></div>`;
    for (const id of ['resbar', 'gauge', 'clockInfo', 'left', 'groups', 'toasts', 'ctx', 'drawer', 'buildbar', 'confirm', 'radial', 'selbox', 'pausebadge', 'hint', 'modal', 'minimap']) this.el[id] = document.getElementById(id)!;
    this.miniCanvas = this.el.minimap as HTMLCanvasElement;
    const A = this.app;
    this.root.querySelectorAll<HTMLElement>('[data-sp]').forEach(b => b.onclick = () => { audio.play('click'); A.setSpeed(+b.dataset.sp!); });
    this.root.querySelectorAll<HTMLElement>('[data-cat]').forEach(b => b.onclick = () => { audio.play('click'); this.toggleCat(b.dataset.cat!); });
    this.root.querySelectorAll<HTMLElement>('[data-ov]').forEach(b => b.onclick = () => { audio.play('gear'); A.setOverlay(A.overlay === +b.dataset.ov! ? 0 : +b.dataset.ov!); });
    (document.getElementById('qLaw')!).onclick = () => { audio.play('paper'); this.openLaws(); };
    (document.getElementById('qTech')!).onclick = () => { audio.play('paper'); this.openResearch(); };
    (document.getElementById('qStat')!).onclick = () => { audio.play('click'); this.openStats(); };
    (document.getElementById('qMenu')!).onclick = () => { audio.play('click'); this.openPauseMenu(); };
    (document.getElementById('cOk')!).onclick = () => A.confirmBuild();
    (document.getElementById('cNo')!).onclick = () => A.cancelBuild();
    this.el.clockInfo.onclick = () => this.openStats();
    this.el.pausebadge.onclick = () => A.togglePause();
    // Kontrollgruppen 1–5
    this.el.groups.innerHTML = [0, 1, 2, 3, 4].map(i => `<button class="btn" data-g="${i}">${i + 1}</button>`).join('') + `<button class="btn" id="boxBtn" title="Rahmenauswahl">${icon('auswahl')}</button>`;
    this.el.groups.querySelectorAll<HTMLElement>('[data-g]').forEach(b => {
      let t: any = 0, long = false;
      b.onpointerdown = () => { long = false; t = setTimeout(() => { long = true; A.setGroup(+b.dataset.g!); this.toast('Gruppe ' + (+b.dataset.g! + 1) + ' gespeichert', 'info'); }, 550); };
      b.onpointerup = () => { clearTimeout(t); if (!long) A.useGroup(+b.dataset.g!); };
      b.onpointerleave = () => clearTimeout(t);
    });
    document.getElementById('boxBtn')!.onclick = () => { A.toggleBoxSelect(); };
    // Minimap
    const mm = this.miniCanvas;
    const mmJump = (e: PointerEvent) => {
      const g = A.g; if (!g) return;
      const r = mm.getBoundingClientRect();
      A.jumpTo((e.clientX - r.left) / r.width * g.size, (e.clientY - r.top) / r.height * g.size);
    };
    mm.onpointerdown = (e) => { mmJump(e); mm.setPointerCapture(e.pointerId); };
    mm.onpointermove = (e) => { if (e.buttons) mmJump(e); };
  }

  reset() {
    this.miniBase = null; this.shownMsgs = 0; this.openCat = null; this.lastCtxKey = '';
    this.el.drawer.classList.add('closed'); this.closeModal(); this.el.toasts.innerHTML = '';
  }

  // ---------- regelmäßige Aktualisierung ----------
  update(dt: number) {
    const g = this.app.g; if (!g) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.25;
    this.updateRes(g);
    this.updateClock(g);
    this.updateTubes(g);
    this.updateMinimap(g);
    this.updateTempo(g);
    this.updateCtx(g);
    if (this.openCat) this.renderDrawer();
    // neue Nachrichten
    const msgs = g.msgs;
    const lastId = msgs.length ? msgs[msgs.length - 1].id : 0;
    if (lastId > this.shownMsgs) {
      for (const m of msgs) if (m.id > this.shownMsgs && m.id > lastId - 4) this.toast(m.text, m.kind, m.x, m.y);
      this.shownMsgs = lastId;
    }
    this.el.groups.querySelectorAll<HTMLElement>('[data-g]').forEach(b => b.classList.toggle('has', (this.app.groups[+b.dataset.g!] ?? []).length > 0));
    document.getElementById('boxBtn')!.classList.toggle('on', this.app.boxSelect);
    this.root.querySelectorAll<HTMLElement>('[data-ov]').forEach(b => b.classList.toggle('on', this.app.overlay === +b.dataset.ov!));
  }

  updateRes(g: Game) {
    const show: Res[] = ['holz', 'stein', 'kohle', 'nahrung', 'wasser'];
    for (const r of ['eisen', 'stahl', 'bauteile', 'medizin', 'aetherit'] as Res[]) if (g.res[r] > 0 || g.research.size > 2) show.push(r);
    const trend = (v: number) => Math.abs(v) < 0.05 ? '' : v > 0 ? `<span class="tr up">▲${fmt(v * 24)}</span>` : `<span class="tr down">▼${fmt(-v * 24)}</span>`;
    const P = g.people;
    let html = show.map(r => {
      const v = g.res[r];
      const cls = v < 1 ? 'zero' : v < 20 ? 'low' : '';
      return `<div class="res ${cls}" title="${RES_INFO[r].name}">${icon(r)}<div><b>${fmt(v)}</b>${trend(g.resTrend[r])}</div></div>`;
    }).join('');
    html += `<div class="res ${g.homeless > 0 ? 'low' : ''}" title="Bevölkerung / Wohnraum · frei">${icon('pop')}<div><b>${g.popTotal()}</b><span class="tr">${g.housing} Betten · ${g.idle} ohne Arbeit${P.krank >= 1 ? ' · ' + Math.round(P.krank) + ' krank' : ''}</span></div></div>`;
    if (this.el.resbar.innerHTML !== html) this.el.resbar.innerHTML = html;
  }

  updateClock(g: Game) {
    const t = g.t / 180;
    const w = g.nextWave();
    const R = 50;
    const arc = (a0: number, a1: number, r: number, col: string, wdt: number) => {
      const s = -Math.PI * 1.25, sw = Math.PI * 1.5;
      const p0 = s + sw * a0, p1 = s + sw * a1;
      const x0 = 60 + Math.cos(p0) * r, y0 = 60 + Math.sin(p0) * r, x1 = 60 + Math.cos(p1) * r, y1 = 60 + Math.sin(p1) * r;
      return `<path d="M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 0.667 ? 1 : 0} 1 ${x1} ${y1}" stroke="${col}" stroke-width="${wdt}" fill="none"/>`;
    };
    const ang = -Math.PI * 1.25 + Math.PI * 1.5 * t;
    let ticks = '';
    for (let i = 0; i <= 12; i++) { const a = -Math.PI * 1.25 + Math.PI * 1.5 * i / 12; ticks += `<line x1="${60 + Math.cos(a) * 41}" y1="${60 + Math.sin(a) * 41}" x2="${60 + Math.cos(a) * (i % 3 ? 44 : 46)}" y2="${60 + Math.sin(a) * (i % 3 ? 44 : 46)}" stroke="#ece4d3" stroke-opacity=".5" stroke-width="1"/>`; }
    const waveDay = w && w.day === g.day;
    const daysTo = w ? w.day - g.day : 99;
    const danger = g.waveActive || waveDay;
    const h = g.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    // Wellen-Countdown als Innenbogen
    const prevDay = g.waveIdx > 0 ? g.waves[g.waveIdx - 1].day : 0;
    const frac = w ? Math.min(1, Math.max(0, (g.day - prevDay + t) / Math.max(1, w.day - prevDay))) : 0;
    this.el.gauge.innerHTML = `
      <defs><radialGradient id="gf" cx="40%" cy="35%"><stop offset="0" stop-color="#3a3228"/><stop offset="1" stop-color="#14110d"/></radialGradient>
      <linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8c890"/><stop offset=".5" stop-color="#8a6438"/><stop offset="1" stop-color="#d6a866"/></linearGradient></defs>
      <circle cx="60" cy="60" r="57" fill="url(#gb)"/><circle cx="60" cy="60" r="52" fill="url(#gf)"/>
      ${arc(0, 20 / 180, R - 3, '#d8b45a', 5)}${arc(20 / 180, 120 / 180, R - 3, '#8f8a80', 5)}${arc(120 / 180, 140 / 180, R - 3, '#f08a32', 5)}${arc(140 / 180, 1, R - 3, '#2d3a52', 5)}
      ${ticks}
      ${w ? arc(0, frac, 32, danger ? '#c23b2e' : '#b8925a', 3) : ''}
      <text x="60" y="55" text-anchor="middle" font-family="Cinzel" font-size="15" fill="#ece4d3">Tag ${g.day}</text>
      <text x="60" y="71" text-anchor="middle" font-family="IBM Plex Mono" font-size="10" fill="#d9c49a">${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}</text>
      <line x1="60" y1="60" x2="${60 + Math.cos(ang) * 44}" y2="${60 + Math.sin(ang) * 44}" stroke="${danger ? '#c23b2e' : '#f08a32'}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="60" cy="60" r="4" fill="#b8925a"/>`;
    let info = '';
    if (g.waveActive) info = `${esc(w!.name)} · ${g.horde.waveAlive} Befallene`;
    else if (!w) info = 'Keine Welle mehr';
    else if (daysTo <= 0) info = `${esc(w.name)} heute Nacht!`;
    else info = `${esc(w.name)} in ${daysTo} ${daysTo === 1 ? 'Tag' : 'Tagen'}${g.waveAnnounced ? ' · ' + g.waveDir.map(d => DIR_NAMES[d]).join(', ') : ''}`;
    if (this.el.clockInfo.innerHTML !== info) this.el.clockInfo.innerHTML = info;
    this.el.clockInfo.classList.toggle('wave', !!danger);
    // Pause-Hinweis
    const pb = this.el.pausebadge;
    pb.classList.toggle('hidden', !g.paused || this.modalOpen);
    if (g.paused) pb.textContent = 'Pause' + (g.pauseReason ? ' – ' + g.pauseReason : '') + ' · tippen zum Fortsetzen';
  }

  updateTubes(g: Game) {
    const set = (cls: string, v: number, tr: number) => {
      const t = this.el.left.querySelector('.' + cls)!;
      (t.querySelector('.fill') as HTMLElement).style.height = v + '%';
      const arrow = Math.abs(tr) < 0.02 ? '' : tr > 0 ? '▲' : '▼';
      t.querySelector('.val')!.textContent = Math.round(v) + arrow;
    };
    set('hope', g.hope, g.hopeTrend);
    set('unmut', g.unmut, g.unmutTrend);
  }

  updateTempo(g: Game) {
    this.root.querySelectorAll<HTMLElement>('[data-sp]').forEach(b => {
      const s = +b.dataset.sp!;
      b.classList.toggle('on', s === 0 ? g.paused : !g.paused && g.speed === s);
    });
  }

  // ---------- Minikarte ----------
  updateMinimap(g: Game) {
    const cv = this.miniCanvas, ctx = cv.getContext('2d')!;
    const s = g.size;
    if (!this.miniBase) {
      const cols: Record<number, number[]> = { [T.GRASS]: [70, 76, 50], [T.FOREST]: [36, 52, 30], [T.ROCK]: [90, 86, 80], [T.WATER]: [40, 64, 78], [T.COAL]: [30, 28, 26], [T.IRON]: [110, 72, 50], [T.RUINS]: [90, 96, 110], [T.DIRT]: [92, 76, 56], [T.CLIFF]: [50, 48, 46] };
      const id = new ImageData(s, s);
      for (let i = 0; i < s * s; i++) { const c = cols[g.map.tiles[i]] ?? [0, 0, 0]; id.data[i * 4] = c[0]; id.data[i * 4 + 1] = c[1]; id.data[i * 4 + 2] = c[2]; id.data[i * 4 + 3] = 255; }
      this.miniBase = id;
    }
    const img = new ImageData(new Uint8ClampedArray(this.miniBase.data), s, s);
    const d = img.data;
    for (let i = 0; i < s * s; i++) {
      const v = g.vis[i];
      if (!(v & 1)) { d[i * 4] = 18; d[i * 4 + 1] = 24; d[i * 4 + 2] = 16; }
      else if (!(v & 2)) { d[i * 4] *= 0.55; d[i * 4 + 1] *= 0.6; d[i * 4 + 2] *= 0.55; }
      if (g.occ[i]) { const b = g.bById.get(g.occ[i])!; const inf = b.infected >= 0; d[i * 4] = inf ? 139 : 200; d[i * 4 + 1] = inf ? 195 : 150; d[i * 4 + 2] = inf ? 74 : 90; }
    }
    const H = g.horde;
    for (let i = 0; i < H.n; i++) {
      const x = H.x[i] | 0, y = H.y[i] | 0; const k = y * s + x;
      if (k < 0 || k >= s * s || !(g.vis[k] & 2)) continue;
      d[k * 4] = 160; d[k * 4 + 1] = 230; d[k * 4 + 2] = 90;
    }
    for (const u of g.units) { const k = (u.y | 0) * s + (u.x | 0); d[k * 4] = 255; d[k * 4 + 1] = 240; d[k * 4 + 2] = 220; }
    const tmp = document.createElement('canvas'); tmp.width = s; tmp.height = s;
    tmp.getContext('2d')!.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, cv.width, cv.height);
    const k = cv.width / s;
    // Nebelgrenze & Wellenrichtung
    if (g.waveAnnounced || g.waveActive) {
      ctx.fillStyle = '#c23b2e';
      for (const dir of g.waveDir) {
        const cx = cv.width / 2, cy = cv.height / 2;
        const [ax, ay] = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir];
        const px = cx + ax * (cv.width / 2 - 10), py = cy + ay * (cv.height / 2 - 10);
        ctx.beginPath();
        ctx.moveTo(px + ax * 8, py + ay * 8); ctx.lineTo(px - ay * 7 - ax * 4, py + ax * 7 - ay * 4); ctx.lineTo(px + ay * 7 - ax * 4, py - ax * 7 - ay * 4);
        ctx.fill();
      }
    }
    // Sichtfeld der Kamera
    const R = (window as any).__renderer;
    if (R) {
      const w = innerWidth, h = innerHeight;
      const pts = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => R.pick(x, y));
      if (pts.every((p: any) => p)) {
        ctx.strokeStyle = '#ece4d3'; ctx.lineWidth = 1; ctx.beginPath();
        pts.forEach((p: any, i: number) => { const X = Math.max(0, Math.min(cv.width, p.x * k)), Y = Math.max(0, Math.min(cv.height, p.y * k)); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
        ctx.closePath(); ctx.stroke();
      }
    }
  }

  // ---------- Baumenü ----------
  toggleCat(cat: string) {
    this.openCat = this.openCat === cat ? null : cat;
    this.root.querySelectorAll<HTMLElement>('[data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === this.openCat));
    this.el.drawer.classList.toggle('closed', !this.openCat);
    if (this.openCat) this.renderDrawer(); else this.app.selectBuildType(null);
  }

  closeDrawer() { if (this.openCat) this.toggleCat(this.openCat); }

  renderDrawer() {
    const g = this.app.g!; if (!this.openCat) return;
    const list = BUILDINGS.filter(b => b.cat === this.openCat && !b.core && (!b.path || g.path === b.path));
    const html = list.map(b => {
      const st = g.canPlace(b.id, -99, -99);
      const locked = !!(b.unlock && !g.research.has(b.unlock)) || !!(b.law && !g.laws.has(b.law)) || (b.path === 'maschine' && !g.laws.has('m_automaten')) || (b.path === 'flamme' && !g.laws.has('f_prediger'));
      const meta = locked ? (st.reason ?? '') : [b.housing ? `${b.housing} Plätze` : '', b.workers ? `${b.workers} Arbeiter` : '', b.guards ? `${b.guards} Wachen` : '', b.pressure || b.tower?.needsPressure ? `Druck ${b.pressure ?? b.tower!.needsPressure}` : '', b.tower ? `Reichw. ${b.tower.range}` : '', b.line ? 'Linie ziehen' : ''].filter(Boolean).join(' · ');
      return `<button class="card ${this.app.buildType === b.id ? 'sel' : ''} ${locked ? 'locked' : ''}" data-b="${b.id}"><div class="nm">${esc(b.name)}</div><div class="cost">${costHtml(g, b.cost)}</div><div class="meta">${esc(meta)}</div></button>`;
    }).join('');
    if (this.drawerHtml !== html && !this.touching) {
      this.drawerHtml = html;
      this.el.drawer.innerHTML = html;
      this.el.drawer.querySelectorAll<HTMLElement>('[data-b]').forEach(c => c.onclick = () => {
        audio.play('click');
        const id = c.dataset.b!;
        const d = BMAP[id];
        const locked = (d.unlock && !g.research.has(d.unlock)) || (d.law && !g.laws.has(d.law));
        if (locked) { this.toast(g.canPlace(id, -99, -99).reason ?? 'Gesperrt', 'warn'); this.showHint('b_' + id, d.name, d.desc); return; }
        this.app.selectBuildType(this.app.buildType === id ? null : id);
        this.showHint('b_' + id, d.name, d.desc);
        this.renderDrawer();
      });
    }
  }

  showBuildBar(type: string | null, info = '') {
    const bb = this.el.buildbar;
    if (!type) { bb.classList.add('hidden'); return; }
    const d = BMAP[type];
    bb.classList.remove('hidden');
    bb.innerHTML = `<b class="title" style="font-size:.95em">${esc(d.name)}</b><span class="small">${esc(info || (d.line ? 'Ziehen für eine Linie, dann bestätigen' : 'Tippen zum Platzieren, dann bestätigen'))}</span><button class="btn" id="bbX">${icon('x')}Fertig</button>`;
    document.getElementById('bbX')!.onclick = () => { this.app.selectBuildType(null); this.renderDrawer(); };
  }

  showConfirm(x: number | null, y = 0) {
    const c = this.el.confirm;
    if (x === null) { c.classList.add('hidden'); return; }
    c.classList.remove('hidden');
    c.style.left = x + 'px'; c.style.top = y + 'px';
  }

  // ---------- Kontextpanel ----------
  updateCtx(g: Game) {
    const b = this.app.selected;
    const us = this.app.selUnits.filter(u => g.units.includes(u));
    const ctx = this.el.ctx;
    if (!b && !us.length) { ctx.classList.add('closed'); this.lastCtxKey = ''; return; }
    ctx.classList.remove('closed');
    if (b && !g.bById.has(b.id)) { this.app.selectBuilding(null); return; }
    let html = '';
    if (b) html = this.buildingPanel(g, b);
    else html = this.unitPanel(g, us);
    const key = html;
    if (key === this.lastCtxKey || this.touching) return;
    this.lastCtxKey = key;
    ctx.innerHTML = html;
    ctx.querySelectorAll<HTMLElement>('[data-act]').forEach(el => el.onclick = () => { audio.play('click'); this.ctxAction(el.dataset.act!, el.dataset.arg); });
  }

  buildingPanel(g: Game, b: Building) {
    const d = BMAP[b.type];
    const rows: [string, string][] = [];
    const pct = (v: number) => Math.round(v * 100) + '%';
    if (b.built < 1) rows.push(['Bau', pct(b.built) + (g.builders < 2 ? ' · zu wenige freie Hände' : '')]);
    rows.push(['Zustand', `${Math.ceil(b.hp)} / ${Math.ceil(b.maxHp)}`]);
    if (d.workers) rows.push([d.research ? 'Ingenieure' : 'Arbeiter', `${b.workers} / ${d.workers}`]);
    if (d.guards) rows.push(['Wachen', `${b.guards} / ${d.guards}`]);
    if (d.housing) rows.push(['Wohnraum', String(d.housing) + (d.pressure && b.pressure < 0.3 ? ' (halbiert, kein Druck)' : '')]);
    if (d.pressure || d.tower?.needsPressure) rows.push(['Druck', b.connected ? pct(b.pressure) : 'nicht angeschlossen']);
    if (d.need) rows.push(['Vorkommen', pct(b.needF)]);
    if (d.produce) rows.push(['Lager', b.covered ? 'in Reichweite' : 'zu weit (60%)']);
    if (d.produce) rows.push(['Ertrag', Object.entries(d.produce).map(([k, v]) => `${((v as number) * (d.workers ? b.workers / d.workers : 1) * b.needF * (b.covered ? 1 : 0.6) * (d.pressure ? b.pressure : 1) * g.mods.prod * 12).toFixed(0)} ${RES_INFO[k as Res].name}/Tag`).join(', ')]);
    if (d.consume) rows.push(['Verbrauch', Object.entries(d.consume).map(([k, v]) => `${((v as number) * 12).toFixed(0)} ${RES_INFO[k as Res].name}/Tag`).join(', ')]);
    if (d.tower) rows.push(['Feuer', `${d.tower.dmg} Schaden · alle ${d.tower.rate}s · Reichw. ${d.tower.range}`]);
    if (d.noise) rows.push(['Lärm', '●'.repeat(Math.min(7, d.noise))]);
    if (d.research) rows.push(['Forschung', g.researchRate.toFixed(1) + ' Punkte/h']);
    if (d.core) {
      rows.push(['Kerndruck', `${Math.round(g.pressureSupply)} / Bedarf ${Math.round(g.pressureDemand)}`]);
      rows.push(['Kohle', `${(1.5 * (g.overdrive ? 2.5 : 1) * g.mods.coal * 24).toFixed(0)} / Tag`]);
      rows.push(['Bevölkerung', `${g.people.arbeiter} Arbeiter · ${g.people.ingenieure} Ingenieure · ${g.people.kinder} Kinder${g.people.automaten ? ' · ' + g.people.automaten + ' Automaten' : ''}`]);
    }
    let html = `<h3>${esc(d.name)}</h3><div class="bar hp"><i style="width:${b.hp / b.maxHp * 100}%"></i></div>`;
    if (b.infected >= 0) html += `<div class="nebelc"><b>Befallen!</b> In ${Math.ceil(b.infected)}s brechen Befallene hervor.</div><div class="bar inf"><i style="width:${Math.min(100, b.cleanse / 6 * 100)}%"></i></div>`;
    else if (b.infection > 1) html += `<div class="nebelc small">Pilzgeflecht breitet sich aus (${Math.round(b.infection)})</div>`;
    html += `<div class="desc">${esc(d.desc)}</div>`;
    html += rows.map(([a, v]) => `<div class="row"><span>${esc(a)}</span><span>${esc(v)}</span></div>`).join('');
    const acts: string[] = [];
    if (b.infected >= 0) {
      acts.push(`<button class="btn" data-act="med">${icon('med')}Medizin (8)</button>`);
      acts.push(`<button class="btn danger" data-act="burn">${icon('flamme')}Niederbrennen</button>`);
    }
    if (d.workers || d.guards) acts.push(`<div class="seg3" style="width:100%"><button class="btn ${b.prio === 0 ? 'on' : ''}" data-act="prio" data-arg="0">${icon('aus')}Pause</button><button class="btn ${b.prio === 1 ? 'on' : ''}" data-act="prio" data-arg="1">Normal</button><button class="btn ${b.prio === 2 ? 'on' : ''}" data-act="prio" data-arg="2">${icon('hoch')}Vorrang</button></div>`);
    if (d.core) {
      acts.push(`<button class="btn ${g.overdrive ? 'on' : ''}" data-act="overdrive">${icon('flamme')}Überdruck</button>`);
      acts.push(`<button class="btn ${g.valveDefense ? 'on' : ''}" data-act="valve">${icon('ventil')}Ventile: Türme</button>`);
      acts.push(`<button class="btn" data-act="scouts">${icon('fernglas')}Späher (${g.scoutsOut.length}/2)</button>`);
    }
    if (d.trains) {
      for (const u of UNITS) {
        const locked = u.unlock && !g.research.has(u.unlock);
        acts.push(`<button class="btn ${locked ? 'dis' : ''}" data-act="train" data-arg="${u.id}" style="flex-direction:column;align-items:flex-start;font-size:.78em">${esc(u.name)}<span class="cost" style="display:flex;gap:4px">${costHtml(g, u.cost, g.mods.unitCost)}</span></button>`);
      }
      if (b.queue.length) html += `<div class="small">In Ausbildung: ${b.queue.map(q => UMAP[q.unit].name).join(', ')}</div>`;
    }
    if (d.airship) acts.push(`<button class="btn ${g.airshipReady ? 'cta' : 'dis'}" data-act="airship">${icon('luftschiff')}Bombardement</button>`);
    if (d.wall && d.id !== 'stahlwall' && d.id !== 'tor') acts.push(`<button class="btn" data-act="upgrade">${icon('aufwerten')}Aufwerten</button>`);
    if (b.hp < b.maxHp - 1 && b.built >= 1) acts.push(`<button class="btn" data-act="repair">${icon('repair')}Reparieren</button>`);
    if (!d.core) acts.push(`<button class="btn danger" data-act="demolish">${icon('abriss')}${!b.started || b.built < 0.05 ? 'Rückgängig' : 'Abreißen'}</button>`);
    html += `<div class="acts">${acts.join('')}</div>`;
    return html;
  }

  unitPanel(g: Game, us: Unit[]) {
    const counts: Record<string, number> = {};
    for (const u of us) counts[u.type] = (counts[u.type] ?? 0) + 1;
    let html = `<h3>${us.length === 1 ? esc(g.udef(us[0]).name) : us.length + ' Einheiten'}</h3>`;
    html += Object.entries(counts).map(([k, n]) => `<div class="row"><span>${esc((k === 'kommandant' ? HERO : UMAP[k]).name)}</span><span>${n}</span></div>`).join('');
    if (us.length === 1) {
      const u = us[0], d = g.udef(u);
      html += `<div class="bar hp"><i style="width:${u.hp / u.maxHp * 100}%"></i></div><div class="desc">${esc(d.desc)}</div>`;
      html += `<div class="row"><span>Leben</span><span>${Math.ceil(u.hp)} / ${u.maxHp}</span></div><div class="row"><span>Reichweite</span><span>${d.range}</span></div>`;
    }
    html += `<div class="desc small">Tippe auf die Karte, um die Auswahl zu bewegen. Lange auf eine Gruppe drücken speichert sie.</div>`;
    html += `<div class="acts"><button class="btn" data-act="stop">${icon('aus')}Halt</button><button class="btn" data-act="desel">${icon('x')}Abwählen</button></div>`;
    return html;
  }

  ctxAction(act: string, arg?: string) {
    const g = this.app.g!; const b = this.app.selected;
    const say = (r: string | null) => { if (r) this.toast(r, 'warn'); };
    switch (act) {
      case 'prio': if (b) { b.prio = +arg!; g.workDirty = true; } break;
      case 'repair': if (b) g.repair(b); break;
      case 'demolish': if (b) { g.demolish(b); this.app.selectBuilding(null); } break;
      case 'burn': if (b) { g.demolish(b); this.app.selectBuilding(null); } break;
      case 'med': if (b) g.cureWithMedicine(b); break;
      case 'overdrive': g.overdrive = !g.overdrive; g.netDirty = true; this.toast(g.overdrive ? 'Überdruck! Volle Kraft bis zum Morgen – mit Risiko.' : 'Überdruck abgeschaltet.', g.overdrive ? 'warn' : 'info'); this.showHint('ueberdruck', 'Überdruck', 'Der Kern läuft bis zum Morgen auf 160%. Türme feuern schneller und es wird wärmer – aber er frisst Kohle, und am Morgen drohen Brände oder eine Explosion.'); break;
      case 'valve': g.valveDefense = !g.valveDefense; g.netDirty = true; this.toast(g.valveDefense ? 'Ventile umgelegt: Fabriken ohne Druck, Türme mit voller Kraft.' : 'Ventile zurück: alle Bezirke versorgt.', 'info'); break;
      case 'scouts': say(g.sendScouts()); break;
      case 'train': if (b) say(g.train(b, arg!)); break;
      case 'airship': this.app.startAirship(); break;
      case 'upgrade': if (b) this.upgradeWall(b); break;
      case 'stop': for (const u of this.app.selUnits) u.path = []; break;
      case 'desel': for (const u of this.app.selUnits) u.sel = false; this.app.selUnits.length = 0; break;
    }
    this.lastCtxKey = '';
    this.updateCtx(g);
  }

  upgradeWall(b: Building) {
    const g = this.app.g!;
    const next = b.type === 'palisade' ? 'steinmauer' : 'stahlwall';
    const d = BMAP[next];
    if (d.unlock && !g.research.has(d.unlock)) { this.toast('Erfordert Forschung: ' + TMAP[d.unlock].name, 'warn'); return; }
    // ganze zusammenhängende Linie gleichen Typs aufwerten
    const s = g.size, seen = new Set<number>(), stack = [b], list: Building[] = [];
    while (stack.length) {
      const c = stack.pop()!; if (seen.has(c.id)) continue; seen.add(c.id); list.push(c);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const id = g.occ[(c.y + dy) * s + c.x + dx]; const o = id ? g.bById.get(id) : null; if (o && o.type === b.type) stack.push(o); }
    }
    let n = 0;
    for (const w of list) {
      if (!g.canAfford(d.cost)) break;
      const x = w.x, y = w.y; g.removeBuilding(w); g.pay(d.cost);
      g.place(next, x, y, true); const nb = g.bById.get(g.occ[y * s + x]); if (nb) { nb.built = 0.3; nb.hp = nb.maxHp * 0.3; nb.started = true; }
      n++;
    }
    this.app.selectBuilding(null);
    this.toast(n ? `${n} Mauerstücke werden zu ${d.name} aufgewertet.` : 'Nicht genug Material.', n ? 'info' : 'warn');
  }

  // ---------- Radialmenü ----------
  showRadial(x: number, y: number, b: Building) {
    const g = this.app.g!;
    const d = BMAP[b.type];
    const items: { act: string; ic: string; lbl: string }[] = [];
    if (d.wall && d.id !== 'stahlwall' && d.id !== 'tor') items.push({ act: 'upgrade', ic: 'aufwerten', lbl: 'Aufwerten' });
    items.push({ act: 'repair', ic: 'repair', lbl: 'Reparieren' });
    if (d.workers || d.guards) items.push({ act: 'prio', ic: 'hoch', lbl: b.prio === 2 ? 'Normal' : 'Vorrang' });
    if (!d.core) items.push({ act: 'demolish', ic: 'abriss', lbl: 'Abreißen' });
    if (b.infected >= 0) items.push({ act: 'med', ic: 'med', lbl: 'Medizin' });
    const r = this.el.radial;
    r.classList.remove('hidden');
    r.style.left = x + 'px'; r.style.top = y + 'px';
    r.innerHTML = items.map((it, i) => {
      const a = -Math.PI / 2 + i / items.length * Math.PI * 2;
      return `<button class="btn" style="left:${Math.cos(a) * 70}px;top:${Math.sin(a) * 70}px" data-r="${it.act}">${icon(it.ic)}${it.lbl}</button>`;
    }).join('');
    r.querySelectorAll<HTMLElement>('[data-r]').forEach(el => el.onpointerup = (e) => {
      e.stopPropagation();
      audio.play('click');
      const act = el.dataset.r!;
      this.app.selectBuilding(b);
      if (act === 'prio') { b.prio = b.prio === 2 ? 1 : 2; g.workDirty = true; }
      else this.ctxAction(act);
      this.hideRadial();
    });
  }
  hideRadial() { this.el.radial.classList.add('hidden'); this.el.radial.innerHTML = ''; }

  // ---------- Toasts & Hinweise ----------
  toast(text: string, kind = 'info', x?: number, y?: number) {
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = text;
    if (x !== undefined) { t.onclick = () => this.app.jumpTo(x!, y!); t.title = 'Zum Ort springen'; }
    this.el.toasts.prepend(t);
    while (this.el.toasts.children.length > 4) this.el.toasts.lastChild!.remove();
    setTimeout(() => { t.style.transition = 'opacity .5s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 500); }, kind === 'danger' ? 7000 : 4500);
    if (kind === 'danger') audio.play('alarm'); else if (kind === 'good') audio.play('good');
  }

  hintQueue: { id: string; title: string; text: string }[] = [];
  seenHints: Set<string> = new Set();
  showHint(id: string, title: string, text: string) {
    if (this.seenHints.has(id)) return;
    this.seenHints.add(id);
    this.app.prefs.__onHint?.(id);
    this.hintQueue.push({ id, title, text });
    if (this.el.hint.classList.contains('hidden')) this.nextHint();
  }
  nextHint() {
    const h = this.hintQueue.shift();
    if (!h) { this.el.hint.classList.add('hidden'); return; }
    this.el.hint.classList.remove('hidden');
    this.el.hint.innerHTML = `<h4>${esc(h.title)}</h4><div>${esc(h.text)}</div><button class="btn" id="hintOk">Verstanden</button>`;
    document.getElementById('hintOk')!.onclick = () => { audio.play('paper'); this.nextHint(); };
  }

  // ---------- Modale Dialoge ----------
  closeModal() { this.el.modal.innerHTML = ''; this.modalOpen = false; }
  modal(html: string, cls = 'panel sheet', onClose?: () => void) {
    this.modalOpen = true;
    this.el.modal.innerHTML = `<div class="modal"><div class="${cls}">${html}<button class="btn round xbtn" id="mX">${icon('x')}</button></div></div>`;
    const close = () => { audio.play('click'); this.closeModal(); onClose?.(); };
    document.getElementById('mX')!.onclick = close;
    (this.el.modal.firstElementChild as HTMLElement).onpointerdown = (e) => { if (e.target === e.currentTarget) close(); };
    return this.el.modal.firstElementChild!.firstElementChild as HTMLElement;
  }

  artFor(kind: string) {
    const map: Record<string, [string, string]> = {
      pfad: ['nacht', '50% 40%'], fluechtlinge: ['landung', '70% 60%'], kind: ['niederlage', '50% 50%'], ingenieur: ['nacht', '20% 60%'], funk: ['landung', '60% 30%'],
      feuer: ['nacht', '45% 55%'], nebel: ['niederlage', '30% 60%'], arbeiter: ['sieg', '30% 80%'], ruinen: ['blitz', '50% 40%'], fest: ['sieg', '60% 50%'],
      wache: ['blitz', '80% 50%'], luftschiff: ['landung', '75% 25%'], prediger: ['sieg', '50% 30%'], petition: ['sieg', '20% 85%'],
    };
    const [img, pos] = map[kind] ?? ['nacht', 'center'];
    return `background-image:url(art/${img}.webp);background-position:${pos}`;
  }

  /** Ereignis-Dialog; ruft onDone nach Wahl auf */
  showEvent(idx: number, onDone: () => void) {
    const g = this.app.g!;
    const pe = g.pendingEvents[idx];
    if (!pe) { onDone(); return; }
    const e = pe.def;
    audio.play('paper');
    this.modalOpen = true;
    this.el.modal.innerHTML = `<div class="modal"><div class="panel dialog rivet"><div class="art" style="${this.artFor(e.art)}"></div><div class="body">
      <div class="tag">Ereignis · Tag ${g.day}</div><h2>${esc(e.title)}</h2><div>${esc(e.text)}</div>
      <div class="opts">${e.options.map((o, i) => { const en = !o.enabled || o.enabled(g); return `<button class="btn ${en ? '' : 'dis'}" data-o="${i}"><span>${esc(o.label)}${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</span>${icon('play')}</button>`; }).join('')}</div>
      <div id="evRes" class="small"></div></div></div></div>`;
    this.el.modal.querySelectorAll<HTMLElement>('[data-o]').forEach(b => b.onclick = () => {
      audio.play('click');
      const r = g.resolveEvent(idx, +b.dataset.o!);
      const body = this.el.modal.querySelector('.body')!;
      body.querySelector('.opts')!.remove();
      body.insertAdjacentHTML('beforeend', `<div><i>${esc(r || 'So sei es.')}</i></div><button class="btn cta" id="evOk">Weiter</button>`);
      document.getElementById('evOk')!.onclick = () => { this.closeModal(); onDone(); };
    });
  }

  // ---------- Gesetzbuch ----------
  openLaws() {
    const g = this.app.g!;
    if (!g.settings.laws) { this.toast('Das Gesetzbuch ist in dieser Partie deaktiviert.', 'info'); return; }
    const areas: string[] = [];
    for (const l of LAWS) if (!areas.includes(l.area) && (!l.path || g.path === l.path)) areas.push(l.area);
    const render = () => {
      const sel = this.lawSel ? LMAP[this.lawSel] : null;
      const left = `<h2>${icon('gesetz')}Gesetzbuch</h2><div class="small">Für eine starke Kolonie. ${g.lawCooldown > 0 ? `Nächstes Gesetz in ${g.lawCooldown} Stunden.` : 'Ein neues Gesetz kann erlassen werden.'}</div>` +
        areas.map(a => `<div class="chap">${esc(a)}</div>` + LAWS.filter(l => l.area === a && (!l.path || g.path === l.path)).map(l => {
          const st = g.lawState(l.id);
          const done = g.laws.has(l.id);
          return `<div class="law ${done ? 'done' : ''} ${!st.ok && !done ? 'locked' : ''} ${this.lawSel === l.id ? 'sel' : ''}" data-l="${l.id}"><div class="seal">${done ? '✓' : l.grenz ? '!' : '§'}</div><div><div class="nm">${esc(l.name)}</div><div class="ef">${esc(l.effect)}</div></div></div>`;
        }).join('')).join('');
      let right = '<div class="small" style="margin-top:40px">Wähle links ein Gesetz. Viele Gesetze sind Gabelungen: Wer eines erlässt, sperrt das andere für immer.</div>';
      if (sel) {
        const st = g.lawState(sel.id);
        right = `<h2>${esc(sel.name)}</h2><p><i>${esc(sel.desc)}</i></p><p>${esc(sel.effect)}</p>${sel.excl ? `<p class="small">Sperrt dauerhaft: ${esc(LMAP[sel.excl].name)}</p>` : ''}${sel.grenz ? '<p><b>Grenzstufe.</b> Wer sie überschreitet, gewinnt Macht und verliert eine Gesellschaftsform.</p>' : ''}
          ${g.laws.has(sel.id) ? '<p><b>Dieses Gesetz gilt.</b></p>' : `<button class="btn ${st.ok ? '' : 'dis'}" id="lawGo">Gesetz erlassen</button>${st.ok ? '' : `<p class="small">${esc(st.reason ?? '')}</p>`}`}`;
      }
      const box = this.modal(`<div class="page">${left}</div><div class="page">${right}</div>`, 'book');
      box.querySelectorAll<HTMLElement>('[data-l]').forEach(el => el.onclick = () => { audio.play('paper'); this.lawSel = el.dataset.l!; render(); });
      const go = document.getElementById('lawGo');
      if (go) go.onclick = () => { const r = g.enact(this.lawSel!); if (r) this.toast(r, 'warn'); else audio.play('bell'); render(); };
    };
    render();
  }

  // ---------- Forschung ----------
  openResearch() {
    const g = this.app.g!;
    const render = () => {
      const W = 150, Hh = 66;
      const nodes = TECHS.map(t => {
        const done = g.research.has(t.id), cur = g.researching === t.id, avail = !done && t.req.every(r => g.research.has(r));
        const prog = cur ? Math.min(100, g.researchProgress / t.cost * 100) : 0;
        return `<button class="node ${done ? 'done' : ''} ${avail ? 'avail' : 'lock'} ${cur ? 'cur' : ''}" data-t="${t.id}" style="left:${20 + t.col * W}px;top:${16 + t.row * Hh}px"><b>${esc(t.name)}</b><br><span class="small">${t.cost} Punkte${t.res ? ' · ' + esc(costText(t.res)) : ''}</span>${cur ? `<div class="prog"><i style="width:${prog}%"></i></div>` : ''}</button>`;
      }).join('');
      let lines = '';
      for (const t of TECHS) for (const r of t.req) {
        const a = TMAP[r];
        const x1 = 20 + a.col * W + 132, y1 = 16 + a.row * Hh + 26, x2 = 20 + t.col * W, y2 = 16 + t.row * Hh + 26;
        lines += `<path d="M${x1} ${y1} C${x1 + 10} ${y1} ${x2 - 10} ${y2} ${x2} ${y2}" stroke="${g.research.has(r) ? '#b8925a' : '#9cc0dd66'}" stroke-width="1.5" fill="none"/>`;
      }
      const maxC = Math.max(...TECHS.map(t => t.col)) + 1, maxR = Math.max(...TECHS.map(t => t.row)) + 1;
      const sel = this.techSel ? TMAP[this.techSel] : null;
      let side = `<h2>${icon('forschung')} Forschung</h2><div class="small">Forschungsrate: ${g.researchRate.toFixed(1)} Punkte pro Arbeitsstunde. Ingenieure arbeiten in Akademie und Labor.</div>`;
      if (!g.count('akademie')) side += '<div class="warnc small">Baue eine Akademie (Kategorie Forschung), um zu forschen.</div>';
      if (g.researching) side += `<div class="small">Aktuell: <b>${esc(TMAP[g.researching].name)}</b> (${Math.floor(g.researchProgress)}/${TMAP[g.researching].cost})</div>`;
      if (sel) {
        const done = g.research.has(sel.id), avail = sel.req.every(r => g.research.has(r));
        side += `<hr style="border-color:#9cc0dd44;width:100%"><h3>${esc(sel.name)}</h3><div>${esc(sel.desc)}</div><div class="small">Kosten: ${sel.cost} Punkte${sel.res ? ', ' + esc(costText(sel.res)) : ''}</div>${sel.req.length ? `<div class="small">Benötigt: ${sel.req.map(r => esc(TMAP[r].name)).join(', ')}</div>` : ''}
          ${done ? '<b>Erforscht.</b>' : g.researching === sel.id ? '<b>Wird erforscht…</b>' : `<button class="btn cta ${avail ? '' : 'dis'}" id="tGo">Forschen</button>`}`;
      }
      const box = this.modal(`<div class="tree"><svg style="position:absolute;left:0;top:0;width:${20 + maxC * W}px;height:${16 + maxR * Hh}px;pointer-events:none">${lines}</svg><div style="position:relative;width:${20 + maxC * W}px;height:${16 + maxR * Hh}px">${nodes}</div></div><div class="side">${side}</div>`, 'blue');
      box.querySelectorAll<HTMLElement>('[data-t]').forEach(el => el.onclick = () => { audio.play('paper'); this.techSel = el.dataset.t!; render(); });
      const go = document.getElementById('tGo');
      if (go) go.onclick = () => { const r = g.startResearch(this.techSel!); if (r) this.toast(r, 'warn'); else audio.play('gear'); render(); };
    };
    render();
  }

  // ---------- Statistik / Kolonie ----------
  openStats() {
    const g = this.app.g!;
    const P = g.people;
    const fac = FACTIONS.map(f => `<div class="fbar"><span style="width:120px">${esc(f.name)}</span><div class="bar"><i style="width:${g.factions[f.id]}%;background:${g.factions[f.id] < 20 ? 'var(--rot)' : 'var(--messing)'}"></i></div><span class="mono">${Math.round(g.factions[f.id])}</span></div><div class="small" style="margin:-2px 0 6px">${esc(f.want)} → ${esc(f.reward)}</div>`).join('');
    const pets = g.petitions.length ? g.petitions.map(p => `<div class="row"><span>${esc(p.text)}</span><span>bis Tag ${p.deadline}</span></div>`).join('') : '<div class="small">Keine offenen Versprechen.</div>';
    const waves = g.waves.map((w, i) => `<div class="row"><span>${esc(w.name)}</span><span class="${i < g.waveIdx ? 'goodc' : i === g.waveIdx ? 'warnc' : ''}">Tag ${w.day}${i < g.waveIdx ? ' ✓' : ''}</span></div>`).join('');
    const kills = ENEMIES.map((e, i) => g.horde.killedByType[i] ? `<div class="row"><span>${esc(e.name)}</span><span>${g.horde.killedByType[i]}</span></div>` : '').join('');
    this.modal(`<h2>Kolonie Eisenwall · Tag ${g.day}</h2><div class="statgrid">
      <div class="panel"><h3>Menschen</h3><div class="row"><span>Arbeiter</span><span>${P.arbeiter}</span></div><div class="row"><span>Ingenieure</span><span>${P.ingenieure}</span></div><div class="row"><span>Kinder &amp; Alte</span><span>${P.kinder}</span></div><div class="row"><span>Wachen (Einheiten)</span><span>${g.units.length}</span></div><div class="row"><span>Kranke</span><span>${Math.round(P.krank)}</span></div><div class="row"><span>Obdachlos</span><span>${g.homeless}</span></div><div class="row"><span>Tote</span><span>${g.stats.deaths}</span></div><div class="row"><span>Geburten / Flüchtlinge</span><span>${g.stats.born} / ${g.stats.refugees}</span></div></div>
      <div class="panel"><h3>Fraktionen</h3>${fac}</div>
      <div class="panel"><h3>Versprechen</h3>${pets}<h3 style="margin-top:10px">Pfad</h3><div class="small">${g.path === 'maschine' ? 'Pfad der Maschine' : g.path === 'flamme' ? 'Pfad der Flamme' : 'Noch nicht gewählt'}</div></div>
      <div class="panel"><h3>Wellenkalender</h3>${waves}</div>
      <div class="panel"><h3>Vernichtet: ${g.horde.killed}</h3>${kills || '<div class="small">Noch keine.</div>'}</div>
      <div class="panel"><h3>Logbuch</h3>${g.msgs.slice(-10).reverse().map(m => `<div class="small" style="margin:3px 0">Tag ${m.day}: ${esc(m.text)}</div>`).join('')}</div>
    </div>`);
  }

  openPauseMenu() {
    const g = this.app.g!;
    const wasPaused = g.paused;
    g.paused = true;
    const box = this.modal(`<h2>${icon('buch')} Logbuch</h2><div class="tablet" style="max-width:420px">
      <button class="btn mi" data-m="weiter">${icon('play')}Weiter</button>
      <button class="btn mi" data-m="save">${icon('speichern')}Speichern</button>
      <button class="btn mi" data-m="load">${icon('laden')}Laden</button>
      <button class="btn mi" data-m="laws">${icon('gesetz')}Gesetzbuch</button>
      <button class="btn mi" data-m="stats">${icon('stat')}Statistik</button>
      <button class="btn mi" data-m="settings">${icon('einst')}Einstellungen</button>
      <button class="btn mi" data-m="menu">${icon('tuer')}Zum Hauptmenü</button></div>`, 'panel sheet rivet', () => { g.paused = wasPaused; });
    box.querySelectorAll<HTMLElement>('[data-m]').forEach(b => b.onclick = async () => {
      audio.play('click');
      const m = b.dataset.m!;
      if (m === 'weiter') { this.closeModal(); g.paused = wasPaused; }
      if (m === 'save') { await this.app.saveNow(); this.toast('Gespeichert.', 'good'); }
      if (m === 'load') { this.closeModal(); await this.app.loadNow(); }
      if (m === 'laws') this.openLaws();
      if (m === 'stats') this.openStats();
      if (m === 'settings') this.app.openSettings();
      if (m === 'menu') { this.closeModal(); this.app.toMainMenu(); }
    });
  }

  showReport(r: { day: number; lines: string[] }) {
    this.toast(`Tag ${r.day} – Morgenbericht: ${r.lines.slice(0, 3).join(' · ')}`, 'info');
  }
}

export { esc, LORE, EMAP };
