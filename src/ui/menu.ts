import { ENEMIES } from '../data/defs';
import { LORE } from '../data/events';
import { DEFAULT_SETTINGS, Settings } from '../sim/game';
import { loadMeta, Prefs } from '../save';
import { icon } from './icons';
import { audio } from '../audio/audio';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export interface MenuApi {
  start(s: Settings, campaign?: number): void;
  continueGame(): void;
  hasSave(): Promise<{ day: number; savedAt: number } | null>;
  prefs: Prefs;
  applyPrefs(): void;
}

export const CAMPAIGN = [
  { name: 'Landeplatz', text: 'Die Luftschiffe setzen in der Ödmark auf. Lerne Kern, Rohstoffe, Mauern und Türme kennen. Eine Welle-Richtung.', s: { size: 128, days: 30, density: 0.7, startPop: 80, laws: true, seed: 1891 } },
  { name: 'Das Kohletal', text: 'Kohle liegt offen im Tal, Wasser ist knapp. Ein Kessel, der nie erkaltet.', s: { size: 160, days: 45, density: 0.9, startPop: 80, laws: true, map: 'kohletal', seed: 2207 } },
  { name: 'Die Brücke', text: 'Ein Fluss teilt die Karte. Zwei Fronten, eine Kolonie.', s: { size: 192, days: 60, density: 1, startPop: 90, laws: true, map: 'bruecke', seed: 3313 } },
  { name: 'Die tote Stadt', text: 'Ruinen voller Aetherit – und voller Befallener.', s: { size: 192, days: 70, density: 1.2, startPop: 90, laws: true, map: 'stadt', seed: 4471 } },
  { name: 'Hochplateau', text: 'Wenig Platz, steile Klippen, Nebelkrähen.', s: { size: 160, days: 75, density: 1.3, startPop: 100, laws: true, map: 'plateau', seed: 5519 } },
  { name: 'Die letzte Zuflucht', text: 'Alle Systeme, die härteste Flut.', s: { size: 192, days: 80, density: 1.5, startPop: 100, laws: true, seed: 6661 } },
];

export class Menu {
  root: HTMLElement;
  constructor(public api: MenuApi) { this.root = document.getElementById('menu')!; }

  show() { this.root.classList.remove('hidden'); audio.setTheme('menu'); }
  hide() { this.root.classList.add('hidden'); }

  frame(inner: string, bg = 'nacht') {
    this.root.innerHTML = `<div class="bg" style="background-image:url(art/${bg}.webp)"></div><div class="shade"></div><div class="mist"></div>${inner}<div class="ver">Eisenwall · Prototyp 0.3 · Überleben-Modus</div>`;
  }

  title() {
    this.frame(`<div class="content" style="top:12vh"><div><div class="logo">EISENWALL</div><div class="sub">GLUT GEGEN NEBEL</div></div></div><div id="tap">ZUM STARTEN TIPPEN</div>`);
    const go = () => { audio.unlock(); audio.setTheme('menu'); audio.play('bell'); this.main(); };
    this.root.onclick = () => { this.root.onclick = null; go(); };
  }

  async main() {
    const save = await this.api.hasSave();
    const items = [
      save ? ['fortsetzen', 'play', `Fortsetzen <span class="small" style="margin-left:auto">Tag ${save.day}</span>`] : null,
      ['kampagne', 'kampagne', 'Kampagne'],
      ['ueberleben', 'schaedel', 'Überleben'],
      ['archiv', 'archiv', 'Archiv'],
      ['einst', 'einst', 'Einstellungen'],
      ['credits', 'buch', 'Mitwirkende'],
    ].filter(Boolean) as string[][];
    this.frame(`<div class="content"><div><div class="logo">EISENWALL</div><div class="sub">GLUT GEGEN NEBEL</div></div>
      <div class="tablet panel rivet">${items.map(([id, ic, t]) => `<button class="btn mi" data-m="${id}">${icon(ic)}<span style="display:flex;flex:1">${t}</span></button>`).join('')}</div></div>`);
    this.root.querySelectorAll<HTMLElement>('[data-m]').forEach(b => b.onclick = () => {
      audio.play('click');
      const m = b.dataset.m!;
      if (m === 'fortsetzen') this.api.continueGame();
      if (m === 'kampagne') this.campaign();
      if (m === 'ueberleben') this.survival();
      if (m === 'archiv') this.archive();
      if (m === 'einst') this.settings(() => this.main());
      if (m === 'credits') this.credits();
    });
  }

  back(html: string, bg = 'nacht', width = 560) {
    this.frame(`<div class="content" style="width:min(${width}px,92vw)"><div><div class="logo" style="font-size:clamp(32px,5vw,56px)">EISENWALL</div></div><div class="panel rivet" style="padding:16px;overflow:auto;max-height:76vh;position:relative">${html}</div><div><button class="btn" id="bk">${icon('x')}Zurück</button></div></div>`, bg);
    document.getElementById('bk')!.onclick = () => { audio.play('click'); this.main(); };
  }

  survival() {
    const s: Settings = { ...DEFAULT_SETTINGS, seed: Math.floor(Math.random() * 99999) };
    const seg = (key: keyof Settings, opts: [any, string][]) => `<div class="opt"><label>${({ size: 'Kartengröße', days: 'Spieltage', density: 'Gegnerdichte', startPop: 'Startbevölkerung', laws: 'Gesetzbuch' } as any)[key]}</label><div class="seg3">${opts.map(([v, l]) => `<button class="btn ${s[key] === v ? 'on' : ''}" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    const render = () => {
      this.back(`<h2>Überleben</h2><div class="small">Eine frei einstellbare Partie. Am Ende gibt es eine Punktzahl, die Schwierigkeit belohnt.</div><div class="setup" style="padding:8px 0">
        ${seg('size', [[128, '128²'], [192, '192²'], [256, '256²']])}
        ${seg('days', [[60, '60 Tage'], [80, '80 Tage'], [100, '100 Tage']])}
        ${seg('density', [[0.6, 'Leicht'], [1, 'Normal'], [1.4, 'Schwer'], [2, 'Albtraum']])}
        ${seg('startPop', [[60, '60'], [80, '80'], [100, '100']])}
        ${seg('laws', [[true, 'An'], [false, 'Aus']])}
        <div class="opt"><label>Kartensaat</label><div class="seg3"><button class="btn" id="seedB">${s.seed}</button><button class="btn" id="seedR">Neu würfeln</button></div></div>
        <button class="btn cta big" id="goS">Partie beginnen</button></div>`, 'landung');
      this.root.querySelectorAll<HTMLElement>('[data-k]').forEach(b => b.onclick = () => {
        audio.play('gear');
        const k = b.dataset.k as keyof Settings; let v: any = b.dataset.v;
        v = v === 'true' ? true : v === 'false' ? false : +v;
        (s as any)[k] = v; render();
      });
      document.getElementById('seedR')!.onclick = () => { s.seed = Math.floor(Math.random() * 99999); render(); };
      document.getElementById('goS')!.onclick = () => { audio.play('click'); this.api.start(s); };
    };
    render();
  }

  campaign() {
    const prog = +(localStorage.getItem('ew_campaign') || '0');
    this.back(`<h2>Kampagne · Die Flucht</h2><div class="small">Sechs Karten, jede eine Etappe der Flucht. Jede Karte schaltet die nächste frei.</div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">${CAMPAIGN.map((c, i) => `<button class="btn ${i > prog ? 'dis' : ''}" data-c="${i}" style="justify-content:flex-start;text-align:left;flex-direction:column;align-items:flex-start"><b class="title">${i + 1}. ${esc(c.name)}</b><span class="small">${esc(c.text)}</span><span class="small">${c.s.days} Tage · Karte ${c.s.size}²</span></button>`).join('')}</div>`, 'landung', 620);
    this.root.querySelectorAll<HTMLElement>('[data-c]').forEach(b => b.onclick = () => {
      audio.play('click');
      const i = +b.dataset.c!;
      this.api.start({ ...DEFAULT_SETTINGS, ...CAMPAIGN[i].s, mode: 'campaign' }, i);
    });
  }

  archive(tab = 'lore') {
    const meta = loadMeta();
    let body = '';
    if (tab === 'lore') body = Object.entries(LORE).map(([id, l]) => meta.lore.includes(id) ? `<div class="entry"><div class="k">${esc(l.kind)}</div><h4>${esc(l.title)}</h4><div>${esc(l.text)}</div></div>` : `<div class="entry lock"><div class="k">Unbekannt</div><h4>???</h4><div>Von Spähern in Ruinen zu finden.</div></div>`).join('');
    if (tab === 'gegner') body = ENEMIES.map(e => meta.enemies.includes(e.id) ? `<div class="entry"><div class="k">Befallene</div><h4>${esc(e.name)}</h4><div>${esc(e.desc)}</div><div class="small">Leben ${e.hp} · Tempo ${e.speed}</div></div>` : `<div class="entry lock"><div class="k">Unbekannt</div><h4>???</h4><div>Noch nicht gesichtet.</div></div>`).join('');
    if (tab === 'erfolge') {
      const A = [['erste_welle', 'Erste Welle überstanden'], ['flut', 'Die Große Flut gebrochen'], ['tausend', '1000 Befallene vernichtet'], ['keine_toten', 'Eine Welle ohne Tote'], ['maschine', 'Pfad der Maschine bis zur Grenze'], ['flamme', 'Pfad der Flamme bis zur Grenze'], ['tesla', 'Einen Tesla-Turm gebaut'], ['luftschiff', 'Ein Bombardement befohlen']];
      body = A.map(([id, t]) => `<div class="entry ${meta.achievements.includes(id) ? '' : 'lock'}"><div class="k">Erfolg</div><h4>${esc(t)}</h4></div>`).join('') + `<div class="entry"><div class="k">Bestleistung</div><h4>${meta.best.toLocaleString('de-DE')} Punkte</h4></div>`;
    }
    this.back(`<h2>Archiv</h2><div class="tabs" style="margin:8px 0">${[['lore', 'Funde'], ['gegner', 'Gegner-Lexikon'], ['erfolge', 'Erfolge']].map(([k, l]) => `<button class="btn ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div class="arch">${body}</div>`, 'blitz', 900);
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach(b => b.onclick = () => { audio.play('paper'); this.archive(b.dataset.t!); });
  }

  settingsHtml(p: Prefs) {
    const seg = (key: string, opts: [any, string][]) => `<div class="seg3">${opts.map(([v, l]) => `<button class="btn ${(p as any)[key] === v ? 'on' : ''}" data-p="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
    return `<h2>Einstellungen</h2><div class="setup" style="padding:8px 0">
      <div class="opt"><label>Grafikqualität</label>${seg('quality', [[0, 'Niedrig'], [1, 'Mittel'], [2, 'Hoch']])}</div>
      <div class="opt"><label>Musik</label><input class="slider" type="range" min="0" max="1" step="0.05" value="${p.music}" data-s="music"></div>
      <div class="opt"><label>Effekte</label><input class="slider" type="range" min="0" max="1" step="0.05" value="${p.sfx}" data-s="sfx"></div>
      <div class="opt"><label>Oberfläche</label><input class="slider" type="range" min="0" max="1" step="0.05" value="${p.ui}" data-s="ui"></div>
      <div class="opt"><label>Textgröße</label>${seg('text', [['s', 'Klein'], ['m', 'Mittel'], ['l', 'Groß']])}</div>
      <div class="opt"><label>Linkshänder-Layout</label>${seg('lefty', [[false, 'Aus'], [true, 'An']])}</div>
      <div class="opt"><label>Smart-Pause bei Ereignissen, Wellen, Durchbrüchen</label>${seg('smartPause', [[true, 'An'], [false, 'Aus']])}</div></div>`;
  }

  bindSettings(root: HTMLElement, rerender: () => void) {
    const p = this.api.prefs;
    root.querySelectorAll<HTMLElement>('[data-p]').forEach(b => b.onclick = () => {
      audio.play('gear');
      let v: any = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
      (p as any)[b.dataset.p!] = v; this.api.applyPrefs(); rerender();
    });
    root.querySelectorAll<HTMLInputElement>('[data-s]').forEach(s => s.oninput = () => { (p as any)[s.dataset.s!] = +s.value; this.api.applyPrefs(); });
  }

  settings(onBack: () => void) {
    const render = () => {
      this.back(this.settingsHtml(this.api.prefs), 'nacht');
      this.bindSettings(this.root, render);
      document.getElementById('bk')!.onclick = () => { audio.play('click'); onBack(); };
    };
    render();
  }

  credits() {
    this.back(`<h2>Mitwirkende</h2><p>Eisenwall – ein Survival-Strategiespiel über die letzten Überlebenden einer Steampunk-Zivilisation.</p>
      <p class="small">Spielkonzept: Eisenwall-Konzeptpapier, Dezember 2026<br>Umsetzung, Code, prozedurale Modelle und Musik: Claude<br>Key Art: erzeugt mit einem Bildmodell nach den Wallpaper-Prompts des Konzepts<br>Schriften: Cinzel, Alegreya Sans, IBM Plex Mono (SIL Open Font License)<br>Technik: Three.js, Web Audio API</p>
      <p class="small">Steuerung: Ein Finger verschiebt, zwei Finger zoomen und drehen (45°-Raster), Tippen wählt, lange drücken öffnet das Radialmenü. Am Rechner: WASD, Mausrad, rechte Maustaste dreht, Leertaste pausiert, 1–3 Tempo, Esc bricht ab.</p>`, 'sieg');
  }

  loading(text: string, sub: string, bg = 'landung') {
    this.root.classList.remove('hidden');
    this.root.innerHTML = `<div class="bg" style="background-image:url(art/${bg}.webp);animation-duration:20s"></div><div class="shade"></div>
      <div class="screen" style="background:none"><div class="loadbar"><div class="logo" style="font-size:42px">EISENWALL</div><p style="font-style:italic;color:#e9d6ae">${esc(text)}</p><div class="small">${esc(sub)}</div><div class="needle"><i id="ldn"></i></div></div></div>`;
  }
  setLoad(p: number) { const n = document.getElementById('ldn'); if (n) n.style.width = Math.round(p * 100) + '%'; }
}

export const LOAD_LINES = [
  'Im Jahr 1891 machte die Dampfmaschine das Kaiserreich Aurelien zur Weltmacht.',
  'Wer den Grünen Nebel atmet, wird zum Befallenen.',
  'Neu-Ostend fiel in drei Nächten.',
  'Der Nebel hasst Hitze und Licht. Der Kern ist eure einzige Waffe.',
  'Achtzig Menschen, ein zerlegter Dampfkern und der Auftrag des Kaisers.',
  'Jede Lücke ist tödlich. Jede Entscheidung kostet.',
];
