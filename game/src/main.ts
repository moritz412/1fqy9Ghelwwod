// PROJECT BERLIN – Einstieg und Spielschleife.
import * as THREE from 'three';
import { GameState, newGame, euro } from './core/state';
import { makeShift, payout, SHIFT, rng } from './content/shift';
import { BARKS } from './content/dialogues';
import { ITEMS } from './content/items';
import { KIOSK_HOURS, NPCS, whereIs } from './content/npcs';
import { buildWorld, loadWorld, type Built, type WorldData } from './world/world';
import { HumanRenderer, randomLook, type Look, type Pose } from './world/humans';
import { buildApartment, buildKiosk, buildStairwell, type Interior } from './world/interiors';
import { label } from './world/textures';
import { facadeUniforms } from './world/lod2';
import { Trains, type Train } from './world/trains';
import { Traffic } from './sim/traffic';
import { Pedestrians, pedDensity } from './sim/peds';
import { Sky, dayOfYear } from './sim/sky';
import { Input } from './ui/input';
import { Sound } from './ui/audio';
import { POIS, UI, type Settings } from './ui/ui';

const $ = (id: string) => document.getElementById(id)!;
const SAVE_KEY = 'projectberlin.save1';
const SET_KEY = 'projectberlin.settings';

function loadSettings(): Settings {
  const ios = /iPad|iPhone|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
  const def: Settings = { quality: ios ? 'low' : 'high', sens: 1, sound: true };
  try { return { ...def, ...JSON.parse(localStorage.getItem(SET_KEY) ?? '{}') }; } catch { return def; }
}
let settings = loadSettings();
const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* privat */ } };

const OUTFITS: Record<string, { name: string; top: number; bottom: number; shoes: number }> = {
  alltag: { name: 'Alltag (Jacke, Jeans)', top: 0x2b3a55, bottom: 0x2a3444, shoes: 0xe8e8e8 },
  abend: { name: 'Abend (schwarz)', top: 0x161616, bottom: 0x1c1c1c, shoes: 0x111111 },
  sport: { name: 'Sport (Trainingsjacke)', top: 0xb5481d, bottom: 0x333333, shoes: 0xf4f4f4 },
};

class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1400);
  data!: WorldData;
  world!: Built;
  sky!: Sky;
  traffic!: Traffic;
  peds!: Pedestrians;
  humans!: HumanRenderer;
  interiors: Record<string, Interior> = {};
  trains!: Trains;
  /** Index des Bahnsteigs, auf dem der Spieler steht (-1 = Straßenniveau). */
  plat = -1;
  riding: { t: Train; from: number } | null = null;
  input: Input;
  sound = new Sound();
  ui!: UI;
  state = new GameState();
  outsideGroup = new THREE.Group();
  dynamicGroup = new THREE.Group();
  // Spieler
  pos = new THREE.Vector3();
  vy = 0;
  heading = Math.PI;
  speed = 0;
  phase = 0;
  grounded = true;
  yaw = 0;
  pitch = 0.32;
  camDist = 4.6;
  // Ablauf
  running = false;
  last = 0;
  hudT = 0;
  saveT = 0;
  poiT = 0;
  stepAcc = 0;
  fpsAcc = { t: 0, n: 0, fps: 0 };
  exterior: Record<string, { x: number; z: number; nx: number; nz: number; tx: number; tz: number }> = {};
  currentAction: { label: string; run: () => void } | null = null;
  shiftCust: Look | null = null;
  freeCam: number[] | null = null;
  lampLights: THREE.PointLight[] = [];
  lampPos: number[] = [];
  lampT = 0;

  constructor() {
    const canvas = $('c') as HTMLCanvasElement;
    const high = settings.quality === 'high';
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: high, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.75 : 1.25));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = high ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.input = new Input(canvas);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  async load(progress: (f: number, t: string) => void) {
    this.data = await loadWorld(progress);
  }

  build() {
    const high = settings.quality === 'high';
    this.world = buildWorld(this.data, settings.quality);
    this.outsideGroup.add(this.world.group);
    this.trains = new Trains((this.data as any).station?.tracks ?? [], (this.data as any).station?.canopies ?? [], this.world.railY);
    this.outsideGroup.add(this.trains.group);
    this.scene.add(this.outsideGroup, this.dynamicGroup);
    this.sky = new Sky(this.scene, true, high ? 2048 : 1024);
    this.traffic = new Traffic(this.data.streets.segments, this.data.streets.nodes, high ? 60 : 36, this.outsideGroup, high);
    this.peds = new Pedestrians(this.data.streets.peds, high ? 55 : 32, this.world.heightAt);
    this.humans = new HumanRenderer(80, this.dynamicGroup, true);
    for (const it of [buildApartment(), buildStairwell(), buildKiosk()]) {
      it.group.visible = false;
      for (const m of it.windows) m.side = THREE.DoubleSide;
      this.interiors[it.id] = it;
      this.scene.add(it.group);
    }
    this.placeExterior();
    // Laternenlicht: kleiner Pool echter Punktlichter an den nächstgelegenen Laternen
    for (const l of this.data.points.lamps) { const dx = l[2] * 0.1, dz = l[3] * 0.1; this.lampPos.push(l[0] * 0.1 + dx * 1.2, l[1] * 0.1 + dz * 1.2); }
    for (let i = 0; i < (high ? 6 : 3); i++) { const pl = new THREE.PointLight(0xffc98a, 0, 26, 1.3); pl.position.set(0, 6.6, 0); this.lampLights.push(pl); this.outsideGroup.add(pl); }
    this.ui = new UI(() => this.state, this.world.mapCanvas, this.world.area, {
      onModal: open => { this.input.enabled = !open; if (open) this.input.reset(); },
      save: () => this.save(),
      load: () => this.loadSave(),
      newGame: () => this.start(new GameState(this.freshGame())),
      coin: () => this.sound.coin(),
      mapMarkers: () => this.mapMarkers(),
      settings: { get: () => settings, set: s => { settings = s; saveSettings(); this.sound.setEnabled(s.sound); } },
    });
    this.sound.setEnabled(settings.sound);
  }

  /** Türen an allen amtlichen Gebäudeeingängen; Haustür 103, Klingel, Kantkiosk mit Schild. */
  placeExterior() {
    const col = this.world.collision;
    const doors: THREE.Matrix4[] = [];
    const d = new THREE.Object3D();
    // Liegt ein Punkt in einem Gebäude? (Außenring, Bounding-Box-Vorfilter) – für die Türnormale nach außen
    const boxes = this.data.buildings.map(b => { const r = b.r[0]; let a = 1e9, c = 1e9, e2 = -1e9, f = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); e2 = Math.max(e2, r[i]); c = Math.min(c, r[i + 1]); f = Math.max(f, r[i + 1]); } return [a * 0.1, c * 0.1, e2 * 0.1, f * 0.1]; });
    const inside = (x: number, z: number) => {
      for (let k = 0; k < boxes.length; k++) {
        const bb = boxes[k]; if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue;
        const r = this.data.buildings[k].r[0]; let ins = false;
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const xi = r[i] * 0.1, zi = r[i + 1] * 0.1, xj = r[j] * 0.1, zj = r[j + 1] * 0.1;
          if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
        }
        if (ins) return true;
      }
      return false;
    };
    // Fassaden zeichnet jetzt der Shader; echte Türen nur dort, wo man hinein kann
    for (const e of [[0, -5], [-44, -5]]) {
      const w = col.nearestWall(e[0] * 0.1, e[1] * 0.1, 2.5);
      if (!w) continue;
      const outA = !inside(w.px + w.nx * 0.5, w.pz + w.nz * 0.5), outB = !inside(w.px - w.nx * 0.5, w.pz - w.nz * 0.5);
      if (!outA && outB) { w.nx = -w.nx; w.nz = -w.nz; } else if (!outA && !outB) continue; // Innenhof-/Brandwand: keine Tür
      d.position.set(w.px + w.nx * 0.06, 0.13, w.pz + w.nz * 0.06);
      d.rotation.set(0, Math.atan2(w.nx, w.nz), 0);
      d.updateMatrix();
      doors.push(d.matrix.clone());
    }
    const doorGeo = new THREE.BoxGeometry(1.25, 2.55, 0.08).translate(0, 1.275, 0);
    const im = new THREE.InstancedMesh(doorGeo, new THREE.MeshStandardMaterial({ color: 0x4b3424, roughness: 0.7 }), doors.length);
    doors.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true;
    this.world.group.add(im);

    const spot = (x: number, z: number) => {
      const w = col.nearestWall(x, z, 4)!;
      return { x: w.px, z: w.pz, nx: w.nx, nz: w.nz, tx: -w.nz, tz: w.nx };
    };
    this.exterior.house = spot(0, -0.5);
    this.exterior.kiosk = spot(-4.4, -0.5);
    const h = this.exterior.house, k = this.exterior.kiosk;
    const add = (mesh: THREE.Mesh, at: typeof h, along: number, y: number, out: number) => {
      mesh.position.set(at.x + at.tx * along + at.nx * out, y, at.z + at.tz * along + at.nz * out);
      mesh.rotation.y = Math.atan2(at.nx, at.nz);
      this.world.group.add(mesh);
    };
    // Emaille-Hausnummer und Klingeltableau
    add(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshStandardMaterial({ map: label('103', '#1450a0', '#ffffff', 128, 96, 'bold 64px Helvetica, Arial, sans-serif') })), h, -1.0, 2.9, 0.06);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.5, 0.05), new THREE.MeshStandardMaterial({ color: 0xb8b2a4, metalness: 0.6, roughness: 0.3 })), h, 0.95, 1.4, 0.04);
    // Kantkiosk: Schild, Markise, beleuchtetes Schaufenster
    const awning = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.08, 1.3), new THREE.MeshStandardMaterial({ color: 0x2f6b52 }));
    awning.castShadow = true;
    add(awning, k, 0, 3.05, 0.65);
    awning.rotation.x = 0;
    // Zeitungsständer vor dem Kiosk
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.35).translate(0, 0.68, 0), new THREE.MeshStandardMaterial({ color: 0x555555 }));
    add(rack, k, 1.9, 0, 0.6);
    col.addCircle(rack.position.x, rack.position.z, 0.4);
  }

  freshGame() {
    const d = newGame();
    const now = new Date();
    d.start = { doy: dayOfYear(now), dow: now.getDay() };
    return d;
  }

  start(st: GameState) {
    this.state = st;
    this.state.on(what => { if (what === 'objective') this.ui.toast('Neues Ziel: ' + ($('objtext').textContent || ''), 3); });
    const p = st.d.place;
    if (p === 'outside' && st.d.pos[0] === 0 && st.d.pos[2] === 0) this.enter('apartment', 'start');
    else if (p === 'outside') { this.setPlace('outside'); this.pos.set(st.d.pos[0], st.d.pos[1], st.d.pos[2]); this.heading = st.d.heading; this.yaw = this.heading + Math.PI; }
    else if (this.interiors[p] && (st.d.pos[0] !== 0 || st.d.pos[2] !== 0)) { this.setPlace(p); this.pos.set(st.d.pos[0], 0, st.d.pos[2]); this.heading = st.d.heading; this.yaw = this.heading + Math.PI; }
    else this.enter('apartment', 'start');
    $('title').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('controls').classList.remove('hidden');
    $('hint').classList.remove('hidden');
    setTimeout(() => $('hint').classList.add('hidden'), 12000);
    this.ui.toast(`Kantstraße 103, Charlottenburg. ${st.d.place === 'apartment' ? 'Guten Morgen.' : 'Willkommen zurück.'}`, 4);
    if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(t => this.loop(t)); }
  }

  // ------------------------------------------------------------------ Orte
  get place() { return this.state.d.place; }
  setPlace(id: string) {
    this.state.d.place = id;
    const outside = id === 'outside';
    this.outsideGroup.visible = outside;
    for (const it of Object.values(this.interiors)) it.group.visible = it.id === id;
    this.scene.background = outside ? null : new THREE.Color(0x0b0b0d);
  }

  enter(id: string, from: string) {
    const fade = $('fade');
    fade.classList.add('on');
    this.sound.door();
    const doIt = () => {
      if (id === 'outside') {
        const e = from === 'kiosk' ? this.exterior.kiosk : this.exterior.house;
        this.setPlace('outside');
        this.pos.set(e.x + e.nx * 1.1, 0.13, e.z + e.nz * 1.1);
        this.heading = Math.atan2(e.nx, e.nz);
      } else {
        const it = this.interiors[id];
        const sp = it.entry[from] ?? Object.values(it.entry)[0];
        this.setPlace(id);
        this.pos.set(sp.x, 0, sp.z);
        this.heading = sp.heading;
      }
      this.yaw = this.heading + Math.PI;
      this.vy = 0;
      this.save();
      setTimeout(() => fade.classList.remove('on'), 60);
    };
    if (this.running) setTimeout(doIt, 300); else doIt();
  }

  // ------------------------------------------------------------------ Speichern
  save(): boolean {
    const d = this.state.d;
    d.pos = [this.pos.x, this.pos.y, this.pos.z];
    d.heading = this.heading;
    try { localStorage.setItem(SAVE_KEY, this.state.serialize()); return true; } catch { return false; }
  }
  loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) { this.ui.toast('Kein Spielstand gefunden.'); return; }
      this.start(GameState.deserialize(raw));
    } catch (e) { this.ui.toast('Spielstand konnte nicht geladen werden.'); console.error(e); }
  }

  // ------------------------------------------------------------------ NPCs (Stufe B)
  npcPose(id: string): { pose: Pose; look: Look } | null {
    const n = NPCS[id];
    const b = whereIs(n, this.state.minuteOfDay);
    const t = performance.now() / 1000;
    if (b.place === 'outside' && this.place === 'outside') {
      const e = this.exterior.house;
      const x = e.x + e.nx * 1.7 + e.tx * 2.2, z = e.z + e.nz * 1.7 + e.tz * 2.2;
      const face = Math.atan2(this.pos.x - x, this.pos.z - z);
      const near = Math.hypot(this.pos.x - x, this.pos.z - z) < 4;
      return { pose: { x, y: 0.13, z, heading: near ? face : Math.atan2(e.nx, e.nz) + 0.6, phase: t * 2, speed: 0, mode: near ? 'talk' : 'idle' }, look: n.look };
    }
    if (b.place === this.place && this.interiors[b.place]) {
      const sp = this.interiors[b.place].spots[b.spot];
      if (!sp) return null;
      const near = Math.hypot(this.pos.x - sp.x, this.pos.z - sp.z) < 3.5;
      return { pose: { x: sp.x, y: 0, z: sp.z, heading: near ? Math.atan2(this.pos.x - sp.x, this.pos.z - sp.z) : sp.heading, phase: t * 2, speed: 0, mode: near ? 'talk' : 'idle' }, look: n.look };
    }
    return null;
  }

  // ------------------------------------------------------------------ Interaktion
  findAction(): { label: string; run: () => void } | null {
    const st = this.state;
    const px = this.pos.x, pz = this.pos.z;
    for (const id of Object.keys(NPCS)) {
      const np = this.npcPose(id);
      if (np && Math.hypot(np.pose.x - px, np.pose.z - pz) < 2.3) {
        return { label: `Sprechen: ${NPCS[id].name.split(' ')[0]}`, run: () => this.ui.talk(NPCS[id].dialogue, () => this.afterTalk(id)) };
      }
    }
    if (this.place === 'outside') {
      const sa = this.stationAction(px, pz);
      if (sa || this.riding || this.plat >= 0) return sa;
      const h = this.exterior.house, k = this.exterior.kiosk;
      const bellX = h.x + h.tx * 0.95 + h.nx * 0.6, bellZ = h.z + h.tz * 0.95 + h.nz * 0.6;
      if (Math.hypot(bellX - px, bellZ - pz) < 0.75) return { label: 'Klingeln: Kowalski', run: () => this.ringBell() };
      if (Math.hypot(h.x + h.nx * 0.6 - px, h.z + h.nz * 0.6 - pz) < 1.5) {
        if (!st.count('key_home')) return { label: 'Haustür (abgeschlossen)', run: () => this.ui.toast('Ohne Schlüssel kommst du nicht rein.') };
        return { label: 'Haustür aufschließen', run: () => this.enter('stairwell', 'outside') };
      }
      if (Math.hypot(k.x + k.nx * 0.6 - px, k.z + k.nz * 0.6 - pz) < 1.6) {
        const m = st.minuteOfDay;
        if (m < KIOSK_HOURS.open || m >= KIOSK_HOURS.close) return { label: 'Kantkiosk (geschlossen)', run: () => this.ui.toast('Geschlossen. Öffnungszeiten: täglich 7–23 Uhr.') };
        return { label: 'Kantkiosk betreten', run: () => this.enter('kiosk', 'outside') };
      }
      const ped = this.peds.nearest(px, pz, 1.8);
      if (ped) return { label: 'Ansprechen', run: () => { const night = st.hour > 20 || st.hour < 6; const pool = night ? BARKS.night : BARKS.day; this.sayAt(ped.pose.x, ped.pose.z, pool[Math.floor(Math.random() * pool.length)]); ped.pause = 2.5; } };
      return null;
    }
    const it = this.interiors[this.place];
    for (const a of it.interact) {
      if (Math.hypot(a.x - px, a.z - pz) > a.r) continue;
      switch (a.id) {
        case 'apt_door': return { label: 'Wohnung verlassen', run: () => this.enter('stairwell', 'apartment') };
        case 'apt_bed': return { label: 'Bett', run: () => this.bedMenu() };
        case 'apt_wardrobe': return { label: 'Kleiderschrank', run: () => this.wardrobeMenu() };
        case 'apt_fridge': return { label: 'Kühlschrank', run: () => this.fridgeMenu() };
        case 'apt_window': return { label: 'Aus dem Fenster sehen', run: () => this.ui.toast(st.hour > 21 || st.hour < 6 ? 'Unten auf der Kantstraße fahren noch Taxis. Gegenüber brennt in ein paar Fenstern Licht.' : 'Unten rauscht die Kantstraße. Ein Bus hält, Leute mit Kaffeebechern.', 4) };
        case 'sw_door': return { label: 'Auf die Kantstraße', run: () => this.enter('outside', 'house') };
        case 'sw_stairs': return { label: 'Nach oben (3. OG)', run: () => this.enter('apartment', 'stairwell') };
        case 'sw_mail': return { label: 'Briefkasten', run: () => this.mailbox() };
        case 'kiosk_door': return { label: 'Kiosk verlassen', run: () => this.enter('outside', 'kiosk') };
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ S-Bahn
  /** Zugang Bahnsteig (Treppe im Empfangsgebäude bzw. am Bahnhof), Ein-/Aussteigen. */
  stationAction(px: number, pz: number): { label: string; run: () => void } | null {
    const P = this.world.platforms;
    if (!P.length) return null;
    if (this.riding) {
      const t = this.riding.t;
      if (t.dwell > 0.5) {
        const c = t.cars[2].position;
        const i = this.platformNear(c.x, c.z, 25);
        if (i >= 0 && i !== this.riding.from) return { label: `Aussteigen: ${P[i].name}`, run: () => this.leaveTrain(i) };
      }
      return null;
    }
    if (this.plat >= 0) {
      const p = P[this.plat];
      // Zug am Bahnsteig?
      for (const t of this.trains.trains) {
        if (t.dwell < 2) continue;
        for (const c of t.cars) if (c.visible && Math.hypot(c.position.x - px, c.position.z - pz) < 10) {
          return { label: 'In die S-Bahn einsteigen', run: () => { this.riding = { t, from: this.plat }; this.plat = -1; this.ui.toast('S-Bahn Richtung ' + (t.path.pts[t.path.pts.length - 1].x > t.path.pts[0].x ? 'Zoologischer Garten' : 'Westkreuz') + '. Zurückbleiben bitte!', 3); } };
        }
      }
      const u = (px - p.x) * p.dx + (pz - p.z) * p.dz;
      if (Math.abs(u + p.len * 0.12) < 4) return { label: 'Treppe nach unten', run: () => this.exitPlatform(this.plat) };
      return null;
    }
    // Straßenniveau: Treppenaufgang in der Nähe eines Bahnhofs
    const ex = this.stationExits();
    for (const e of ex) if (Math.hypot(e.x - px, e.z - pz) < 2.2) return { label: `Zum Bahnsteig (S ${P[e.i].name})`, run: () => this.enterPlatform(e.i) };
    return null;
  }
  private _exits: { i: number; x: number; z: number }[] | null = null;
  stationExits() {
    if (this._exits) return this._exits;
    const P = this.world.platforms;
    this._exits = [];
    for (let i = 0; i < P.length; i++) {
      if (!P[i].main) continue;
      // Charlottenburg: Treppe im Empfangsgebäude (Front zum Stuttgarter Platz)
      if (P[i].name === 'Charlottenburg' && this.stationStairs) { this._exits.push({ i, x: this.stationStairs.x, z: this.stationStairs.z }); continue; }
      // sonst: nächster Gehweg seitlich der Trasse
      const p = P[i]; let found: { x: number; z: number } | null = null;
      for (let r = 14; r < 80 && !found; r += 3) for (const sgn of [1, -1]) for (const along of [0, 0.3, -0.3]) {
        const x = p.x + p.dx * along * p.len - p.dz * r * sgn, z = p.z + p.dz * along * p.len + p.dx * r * sgn;
        if (!found && this.world.heightAt(x, z) > 0.1) found = { x, z };
      }
      if (found) this._exits.push({ i, ...found });
    }
    return this._exits;
  }
  get stationStairs() { return this.world.stationStairs; }
  fadeDo(fn: () => void) {
    const fade = $('fade'); fade.classList.add('on');
    setTimeout(() => { fn(); this.vy = 0; setTimeout(() => fade.classList.remove('on'), 60); }, 300);
  }
  platformNear(x: number, z: number, maxD: number) {
    let best = -1, bd = maxD;
    this.world.platforms.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z) - p.len / 2; if (d < bd) { bd = d; best = i; } });
    return best;
  }
  enterPlatform(i: number) {
    const p = this.world.platforms[i];
    this.fadeDo(() => {
      this.plat = i;
      const u = -p.len * 0.12, w = p.w / 2 - 2.2;
      this.pos.set(p.x + p.dx * u - p.dz * w, p.top, p.z + p.dz * u + p.dx * w);
      this.heading = Math.atan2(p.dx, p.dz); this.yaw = this.heading + Math.PI;
      this.ui.toast(`S-Bahnhof ${p.name}`, 2.5);
    });
  }
  exitPlatform(i: number) {
    const e = this.stationExits().find(q => q.i === i) ?? this.stationExits()[0];
    this.fadeDo(() => { this.plat = -1; if (e) this.pos.set(e.x, this.world.heightAt(e.x, e.z), e.z); });
  }
  leaveTrain(i: number) {
    const p = this.world.platforms[i], c = this.riding!.t.cars[2].position;
    this.riding = null; this.plat = i;
    // auf die Bahnsteigseite neben dem Wagen
    const rx = c.x - p.x, rz = c.z - p.z;
    const u = rx * p.dx + rz * p.dz, w = -rx * p.dz + rz * p.dx;
    const w2 = Math.sign(w) * (p.w / 2 - 1.2);
    this.pos.set(p.x + u * p.dx - w2 * p.dz, p.top, p.z + u * p.dz + w2 * p.dx);
    this.ui.toast(`${p.name}`, 2);
  }

  afterTalk(id: string) {
    if (id === 'murat' && this.state.flag('job.shift_go')) { this.state.setFlag('job.shift_go', false); this.runShift(); return; }
    if (id === 'hanne' && this.state.flag('quest.zeitung') === 'done' && !this.state.flag('quest.zeitung.toast')) { this.state.setFlag('quest.zeitung.toast'); this.ui.toast('Aufgabe erledigt: Eine Zeitung für Frau Kowalski (+5,00 €)', 4); this.sound.coin(); } }

  /** Aushilfsschicht im Kantkiosk: Ware einräumen, dann Kundschaft kassieren (siehe content/shift.ts). */
  runShift() {
    const st = this.state;
    const sh = makeShift(st.day * 7919 + 17);
    const r = rng(st.day * 31 + 5);
    let correct = 0, possible = 0;
    this.pos.set(1.9, 0, -5.7); this.heading = 0; this.yaw = -2.2; this.pitch = 0.3; this.vy = 0;
    const priceList = 'Preise: ' + ['schrippe', 'kaffee', 'stulle', 'mate', 'wasser', 'zeitung'].map(i => `${ITEMS[i].name} ${euro(ITEMS[i].price)}`).join(' · ');
    const done = () => {
      this.shiftCust = null;
      const p = payout(correct, possible);
      st.transfer('business.kantkiosk', 'player.cash', p.wage + p.tips, `Lohn Aushilfe Kantkiosk (${correct}/${possible} richtig)`);
      st.changeRelation('murat', p.relation);
      st.remember('murat', 'worked_shift', 1);
      st.setFlag('job.shifts', (Number(st.flag('job.shifts')) || 0) + 1);
      if (st.d.objective === 'obj_shift') { st.d.objective = 'obj_explore'; st.emit('objective'); }
      st.d.vitals.energy = Math.max(0, st.d.vitals.energy - 15);
      this.sound.coin();
      this.ui.menu('Murat', `${p.verdict} Hier: ${euro(p.wage)} Lohn plus ${euro(p.tips)} Trinkgeld. Bis morgen, wenn du willst.`, [{ label: `${euro(p.wage + p.tips)} einstecken`, fn: () => { this.pos.set(0.4, 0, -3.2); this.ui.toast(`Schicht geschafft: ${correct} von ${possible} richtig.`, 4); } }]);
    };
    const customer = (i: number) => {
      if (i >= sh.customers.length) return done();
      const c = sh.customers[i];
      this.shiftCust = randomLook(r);
      st.advance(SHIFT.minutesPerCustomer);
      this.ui.menu(`Kundschaft ${i + 1}/${sh.customers.length}: ${c.name}`, `„${c.line}“\n${priceList}\nWas macht das zusammen?`, c.totalOptions.map(t => ({ label: euro(t), fn: () => {
        possible++;
        const ok = t === c.total; if (ok) correct++;
        const head = ok ? 'Richtig.' : `Falsch, das macht ${euro(c.total)}.`;
        if (c.paid === c.total) { this.ui.toast(`${head} Passend bezahlt.`, 2.5); if (ok) this.sound.coin(); return customer(i + 1); }
        this.ui.menu(c.name, `${head} Die Kundschaft gibt dir ${euro(c.paid)}. Wie viel Wechselgeld?`, c.changeOptions.map(w => ({ label: euro(w), fn: () => {
          possible++;
          const ok2 = w === c.paid - c.total; if (ok2) { correct++; this.sound.coin(); }
          this.ui.toast(ok2 ? '„Danke, schönen Tag!“' : `„Moment, ich krieg ${euro(c.paid - c.total)} zurück!“`, 2.5);
          st.transfer('npc.kundschaft', 'business.kantkiosk', c.total, 'Verkauf Kantkiosk');
          customer(i + 1);
        } })));
      } })));
    };
    const stock = (i: number) => {
      if (i >= sh.stock.length) { st.advance(SHIFT.minutesStock); this.ui.menu('Murat', 'Ware ist drin. Jetzt kommt die Morgenkundschaft. Du kassierst, ich mach Kaffee.', [{ label: 'Bereit', fn: () => customer(0) }]); return; }
      const s = sh.stock[i];
      this.ui.menu(`Ware einräumen ${i + 1}/${sh.stock.length}`, `${s.what}. Wohin damit?`, s.options.map((o, k) => ({ label: o, fn: () => {
        possible++;
        if (k === s.correct) { correct++; this.ui.toast('Passt.', 1.5); } else this.ui.toast(`Murat: „Nee, das gehört: ${s.options[s.correct]}.“`, 3);
        stock(i + 1);
      } })));
    };
    stock(0);
  }

  ringBell() {
    this.sound.bell();
    const b = whereIs(NPCS.hanne, this.state.minuteOfDay);
    if (b.place === 'home') setTimeout(() => this.ui.talk('hanne_intercom', () => this.afterTalk('hanne')), 700);
    else this.ui.toast('Niemand antwortet. Frau Kowalski ist wohl nicht in ihrer Wohnung.');
  }

  mailbox() {
    const st = this.state;
    if (!st.flag('mail.welcome')) { st.setFlag('mail.welcome'); st.addItem('letter_welcome'); this.ui.toast('Post: ein Brief der Hausverwaltung (in der Tasche).', 4); return; }
    const key = `mail.day${st.day}`;
    if (!st.flag(key)) { st.setFlag(key); this.ui.toast(['Nur Werbung: Pizza-Flyer und ein Prospekt vom Möbelhaus.', 'Eine Postkarte für den Vormieter. Du legst sie zurück.', 'Leer. Bis auf ein Gratis-Wochenblatt.'][st.day % 3], 4); }
    else this.ui.toast('Der Briefkasten ist leer.');
  }

  bedMenu() {
    const st = this.state;
    const sleep = (mins: number) => {
      $('fade').classList.add('on');
      setTimeout(() => {
        st.advance(mins);
        st.d.vitals.energy = Math.min(100, st.d.vitals.energy + mins * 0.2);
        this.save();
        this.ui.toast(`Ausgeschlafen. Gespeichert.`, 3);
        $('fade').classList.remove('on');
      }, 500);
    };
    const toMorning = ((8 * 60 - st.minuteOfDay) + 1440) % 1440 || 1440;
    const toEarly = ((6 * 60 + 30 - st.minuteOfDay) + 1440) % 1440 || 1440;
    this.ui.menu('Bett', `Energie ${Math.round(st.d.vitals.energy)} %. Schlafen speichert das Spiel.`, [
      ...(st.flag('job.murat_accepted') ? [{ label: `Wecker 6:30 Uhr, Schicht im Kiosk (${Math.round(toEarly / 60)} Std.)`, fn: () => sleep(toEarly) }] : []),
      { label: `Schlafen bis 8:00 Uhr (${Math.round(toMorning / 60)} Std.)`, fn: () => sleep(toMorning) },
      { label: 'Eine Stunde hinlegen', fn: () => sleep(60) },
      { label: 'Nur speichern', fn: () => this.ui.toast(this.save() ? 'Gespeichert.' : 'Speichern nicht möglich.') },
      { label: 'Abbrechen' },
    ]);
  }

  wardrobeMenu() {
    this.ui.menu('Kleiderschrank', 'Was ziehst du an?', [
      ...Object.entries(OUTFITS).map(([id, o]) => ({ label: o.name + (this.state.d.outfit === id ? ' (an)' : ''), fn: () => { this.state.d.outfit = id; this.ui.toast(`Umgezogen: ${o.name}.`); } })),
      { label: 'Abbrechen' },
    ]);
  }

  fridgeMenu() {
    const st = this.state;
    const box = st.d.containers.fridge ?? {};
    const opts: { label: string; fn?: () => void }[] = [];
    for (const [id, n] of Object.entries(box)) opts.push({ label: `Nehmen: ${ITEMS[id].name} (${n})`, fn: () => { st.take('fridge', id); this.ui.toast(`${ITEMS[id].name} genommen.`); } });
    for (const [id] of Object.entries(st.d.inventory)) if (['Lebensmittel', 'Getränk'].includes(ITEMS[id].cat)) opts.push({ label: `Reinlegen: ${ITEMS[id].name}`, fn: () => { st.store('fridge', id); this.ui.toast(`${ITEMS[id].name} in den Kühlschrank gelegt.`); } });
    opts.push({ label: 'Schließen' });
    this.ui.menu('Kühlschrank', Object.keys(box).length ? 'Kalt und ordentlich.' : 'Gähnende Leere.', opts);
  }

  sayAt(x: number, z: number, text: string) {
    const v = new THREE.Vector3(x, 2.1, z).project(this.camera);
    if (v.z > 1) return;
    this.ui.bubble(text, (v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight);
  }

  mapMarkers() {
    const st = this.state;
    const inside = this.place !== 'outside';
    const me = inside ? (this.place === 'kiosk' ? this.exterior.kiosk : this.exterior.house) : { x: this.pos.x, z: this.pos.z };
    const m = [{ x: me.x, z: me.z, color: '#e0322a', label: 'Du', heading: this.heading }];
    m.push({ x: this.exterior.house.x, z: this.exterior.house.z, color: '#1450a0', label: 'Kantstraße 103', heading: undefined as any });
    m.push({ x: this.exterior.kiosk.x - 2, z: this.exterior.kiosk.z + 4, color: '#2f6b52', label: 'Kantkiosk', heading: undefined as any });
    void st;
    return m;
  }

  // ------------------------------------------------------------------ Bewegung
  movePlayer(dt: number) {
    if (this.riding) {
      // in der S-Bahn: Spieler fährt im dritten Wagen mit
      const c = this.riding.t.cars[2];
      if (!c.visible) { const i = this.platformNear(this.pos.x, this.pos.z, 2000); if (i >= 0) this.leaveTrain(i); else this.riding = null; return this.input.consume(); }
      this.pos.set(c.position.x, c.position.y + 0.35, c.position.z);
      this.speed = 0; this.vy = 0; this.grounded = true;
      return this.input.consume();
    }
    const [mx, my, sprintWanted] = this.input.move();
    const st = this.state;
    const v = st.d.vitals;
    const tired = v.energy < 8, starving = v.hunger > 90 || v.thirst > 90;
    const mag = Math.hypot(mx, my);
    const canSprint = !tired && !starving;
    let target = 0;
    if (mag > 0.05) target = sprintWanted && canSprint ? 6.2 : mag > 0.85 ? 3.4 : 1.5 * (mag / 0.85) + 0.3;
    if (this.place !== 'outside') target = Math.min(target, 2.6);
    if (tired) target = Math.min(target, 1.2);
    this.speed += (target - this.speed) * Math.min(1, dt * 8);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const L = Math.hypot(dx, dz);
    if (L > 0.01) {
      dx /= L; dz /= L;
      const h = Math.atan2(dx, dz);
      let dh = h - this.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      this.heading += dh * Math.min(1, dt * 10);
    }
    let nx = this.pos.x + Math.sin(this.heading) * this.speed * dt * (L > 0.01 ? 1 : 0);
    let nz = this.pos.z + Math.cos(this.heading) * this.speed * dt * (L > 0.01 ? 1 : 0);
    const col = this.place === 'outside' ? this.world.collision : this.interiors[this.place].collision;
    if (this.plat >= 0) {
      // Bahnsteig: innerhalb der Bahnsteigfläche bleiben (Kante 0,5 m Abstand)
      const p = this.world.platforms[this.plat];
      const rx = nx - p.x, rz = nz - p.z;
      const u = Math.max(-p.len / 2 + 0.6, Math.min(p.len / 2 - 0.6, rx * p.dx + rz * p.dz));
      const w = Math.max(-p.w / 2 + 0.7, Math.min(p.w / 2 - 0.7, -rx * p.dz + rz * p.dx));
      nx = p.x + u * p.dx - w * p.dz; nz = p.z + u * p.dz + w * p.dx;
    } else [nx, nz] = col.resolve(nx, nz, 0.3);
    if (this.place === 'outside' && this.plat < 0) {
      for (const o of this.traffic.obstacles()) {
        const ddx = nx - o.x, ddz = nz - o.z;
        if (Math.abs(ddx) > 8 || Math.abs(ddz) > 8) continue;
        const s = Math.sin(o.heading), c = Math.cos(o.heading);
        const f = ddx * s + ddz * c, l = ddx * c - ddz * s;
        const pf = o.hl + 0.3 - Math.abs(f), pl = o.hw + 0.3 - Math.abs(l);
        if (pf > 0 && pl > 0) {
          if (pf < pl) { const nf = f + Math.sign(f || 1) * pf; nx = o.x + nf * s + l * c; nz = o.z + nf * c - l * s; }
          else { const nl = l + Math.sign(l || 1) * pl; nx = o.x + f * s + nl * c; nz = o.z + f * c - nl * s; }
        }
      }
      const area = this.world.area;
      nx = Math.max(area[0] + 5, Math.min(area[2] - 5, nx));
      nz = Math.max(area[1] + 5, Math.min(area[3] - 5, nz));
    }
    this.pos.x = nx; this.pos.z = nz;
    // Springen / Boden
    const ground = this.plat >= 0 ? this.world.platforms[this.plat].top : this.place === 'outside' ? this.world.heightAt(nx, nz) : 0;
    const jumped = this.input.consume();
    if (jumped.jump && this.grounded && !this.ui.modal) { this.vy = 4.3; this.grounded = false; }
    this.vy -= 12 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground) {
      if (!this.grounded && this.vy < -2) this.sound.step(false);
      this.pos.y = this.grounded ? this.pos.y + (ground - this.pos.y) * Math.min(1, dt * 14) : ground;
      if (this.pos.y < ground) this.pos.y = ground;
      this.vy = 0; this.grounded = true;
    }
    if (this.grounded && this.pos.y > ground + 0.02 && this.pos.y - ground < 0.2) this.pos.y += (ground - this.pos.y) * Math.min(1, dt * 14);
    // Schritte
    if (this.grounded && L > 0.01) { this.phase += dt * this.speed * 4.2; this.stepAcc += this.speed * dt; if (this.stepAcc > (this.speed > 4 ? 1.6 : 1.3)) { this.stepAcc = 0; this.sound.step(this.place === 'apartment'); } }
    // Energie bei Bewegung
    if (this.speed > 4) st.d.vitals.energy = Math.max(0, st.d.vitals.energy - dt * 0.15);
    return jumped;
  }

  updateCamera(dt: number, look: number[]) {
    const sens = 0.0052 * settings.sens;
    this.yaw -= look[0] * sens;
    this.pitch = Math.max(-0.25, Math.min(1.15, this.pitch + look[1] * sens * 0.8));
    // Kamera richtet sich beim Laufen langsam hinter dem Spieler aus
    if (this.speed > 1 && Math.abs(look[0]) < 0.5) {
      let dy = this.heading + Math.PI - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += dy * Math.min(1, dt * 0.8);
    }
    const inside = this.place !== 'outside';
    const want = inside ? 3.0 : this.camDist;
    const tgt = new THREE.Vector3(this.pos.x, this.pos.y + 1.55, this.pos.z);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const col = inside ? this.interiors[this.place].collision : this.world.collision;
    const ex = tgt.x + dir.x * want, ez = tgt.z + dir.z * want;
    const t = col.raycast(tgt.x, tgt.z, ex, ez);
    const dist = Math.max(0.6, want * t - (t < 1 ? 0.35 : 0));
    const cam = tgt.clone().addScaledVector(dir, dist);
    if (inside) cam.y = Math.min(cam.y, (this.place === 'stairwell' ? 4.2 : this.place === 'kiosk' ? 3.2 : 3.4) - 0.2);
    cam.y = Math.max(cam.y, (inside ? 0 : this.plat >= 0 || this.riding ? this.pos.y : this.world.heightAt(cam.x, cam.z)) + 0.3);
    this.camera.position.copy(cam);
    this.camera.lookAt(tgt);
    if (this.riding) {
      // Verfolgerkamera schräg über dem Zug
      const cs = this.riding.t.cars, a = cs[0].position, b = cs[cs.length - 1].position;
      const d = a.clone().sub(b).setY(0).normalize(), c2 = cs[2].position;
      const want = c2.clone().addScaledVector(d, -34).add(new THREE.Vector3(-d.z * 6, 9, d.x * 6));
      if (this.camera.position.distanceTo(want) > 40) this.camera.position.copy(want); else this.camera.position.lerp(want, Math.min(1, dt * 3));
      this.camera.lookAt(c2.x + d.x * 20, c2.y + 2, c2.z + d.z * 20);
    }
    // Freie Kamera (Fotomodus/Tests): [px,py,pz, tx,ty,tz]
    if (this.freeCam) { const f = this.freeCam; this.camera.position.set(f[0], f[1], f[2]); this.camera.lookAt(f[3], f[4], f[5]); }
  }

  // ------------------------------------------------------------------ Schleife
  loop(_ts: number) {
    if (!this.running) return;
    requestAnimationFrame(t => this.loop(t));
    const now = performance.now();
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    const st = this.state;
    const paused = this.ui.modal;
    const outside = this.place === 'outside';

    if (!paused) st.advance(dt * 0.5); // 1 Echtsekunde = 30 Spielsekunden
    const look = paused ? { look: [0, 0], action: false, phone: false, jump: false } : this.movePlayer(dt);
    if (paused) this.input.consume();
    this.updateCamera(dt, look.look);
    if (look.phone) this.ui.openPhone();

    // Kiosk schließt
    if (this.place === 'kiosk' && (st.minuteOfDay >= KIOSK_HOURS.close || st.minuteOfDay < KIOSK_HOURS.open) && !paused) {
      this.ui.toast('Murat: „Feierabend! Morgen ab sieben wieder.“', 4);
      this.enter('outside', 'kiosk');
    }

    // Interaktion
    if (!paused) {
      this.currentAction = this.findAction();
      this.ui.action(this.currentAction?.label ?? null);
      if (look.action && this.currentAction) { const a = this.currentAction; this.currentAction = null; this.ui.action(null); a.run(); }
    }

    // Simulation draußen
    const hour = st.hour;
    const dens = pedDensity(hour, st.weekday);
    if (outside) {
      this.trains.update(paused ? 0 : dt);
      const honk = this.traffic.update(paused ? 0 : dt, this.pos.x, this.pos.z, Math.max(0.25, dens), this.world.signals);
      if (honk) this.sound.honk();
      const bumped = this.peds.update(paused ? 0 : dt, this.pos.x, this.pos.z, dens, true);
      if (bumped) { const pool = hour > 20 || hour < 6 ? BARKS.night : BARKS.day; this.sayAt(bumped.pose.x, bumped.pose.z, pool[Math.floor(Math.random() * pool.length)]); }
    }
    this.sound.setAmbient(outside ? 0.35 + dens * 0.65 : 0.08);

    // Menschen zeichnen
    this.humans.begin();
    const o = OUTFITS[st.d.outfit] ?? OUTFITS.alltag;
    if (!this.riding) this.humans.draw({ x: this.pos.x, y: this.pos.y, z: this.pos.z, heading: this.heading, phase: this.phase, speed: this.speed, mode: !this.grounded ? 'jump' : this.speed > 0.2 ? 'walk' : 'idle' }, { skin: 0xe0b593, hair: 0x3b2a1e, top: o.top, bottom: o.bottom, shoes: o.shoes, height: 1, build: 1, hairStyle: 'short' });
    for (const id of Object.keys(NPCS)) { const np = this.npcPose(id); if (np) this.humans.draw(np.pose, np.look); }
    if (outside) for (const p of this.peds.peds) if (p.alive) this.humans.draw(p.pose, p.look);
    if (this.shiftCust && this.place === 'kiosk') this.humans.draw({ x: 1.6, y: 0, z: -3.7, heading: Math.PI, phase: 0, speed: 0, mode: 'talk' }, this.shiftCust);
    this.humans.end();

    // Licht, Himmel, Nacht
    const sk = this.sky.update(st.dayOfYear, st.d.minutes, this.pos, !outside);
    this.sky.updateEnv(this.renderer, !outside);
    const n = sk.night;
    for (const nm of this.world.nightMaterials) nm.m.emissiveIntensity = n * nm.max;
    facadeUniforms.uNight.value = n;
    this.world.glowMaterial.opacity = n * 0.85;
    this.lampT -= dt;
    if (this.lampT <= 0 && outside) {
      this.lampT = 0.4;
      const best: [number, number][] = [];
      for (let i = 0; i < this.lampPos.length; i += 2) {
        const d = (this.lampPos[i] - this.pos.x) ** 2 + (this.lampPos[i + 1] - this.pos.z) ** 2;
        if (d < 3600) best.push([d, i]);
      }
      best.sort((a, b) => a[0] - b[0]);
      this.lampLights.forEach((pl, k) => { const b = best[k]; if (b) { pl.position.set(this.lampPos[b[1]], 6.7, this.lampPos[b[1] + 1]); pl.visible = true; } else pl.position.set(0, -50, 0); });
    }
    for (const pl of this.lampLights) pl.intensity = n * 60;
    this.world.lampHeadMaterial.emissiveIntensity = n * 2.5;
    this.traffic.lightMaterial.emissiveIntensity = 0.2 + n * 2.5;
    this.traffic.tailMaterial.emissiveIntensity = 0.3 + n * 1.5;
    if (!outside) {
      const it = this.interiors[this.place];
      const skyCol = new THREE.Color(0xbcd6ee).lerp(new THREE.Color(0x0d1424), n);
      for (const w of it.windows) w.color.copy(skyCol);
      this.sky.sun.intensity = 0.2 * (1 - n);
      this.sky.hemi.intensity = 0.9;
      this.sky.hemi.color.set(0xfff4e6); this.sky.hemi.groundColor.set(0x6a5a4a);
    }

    // POI-Erkundung
    this.poiT -= dt;
    let street = '';
    if (outside) {
      street = this.world.streetNameAt(this.pos.x, this.pos.z);
      if (this.poiT <= 0) {
        this.poiT = 1;
        if (POIS.includes(street) && !st.flag(`visited.${street}`)) {
          st.setFlag(`visited.${street}`);
          const cnt = POIS.filter(p => st.flag(`visited.${p}`)).length;
          this.ui.toast(`Entdeckt: ${street} (${cnt}/${POIS.length})`, 3);
        }
      }
    }

    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.25; this.ui.hud(street, outside ? null : this.interiors[this.place].name); }
    this.ui.tick(dt);
    this.saveT += dt;
    if (this.saveT > 120 && !paused) { this.saveT = 0; this.save(); }

    this.renderer.render(this.scene, this.camera);
    this.fpsAcc.t += dt; this.fpsAcc.n++;
    if (this.fpsAcc.t > 1) { this.fpsAcc.fps = this.fpsAcc.n / this.fpsAcc.t; this.fpsAcc.t = 0; this.fpsAcc.n = 0; }
  }
}

// ------------------------------------------------------------------ Start
const game = new Game();
(window as any).__game = game; // für automatisierte Tests
(window as any).__THREE = THREE;
const bar = $('progress').firstElementChild as HTMLElement;
const qBtn = $('b-quality');
const qText = () => { qBtn.textContent = `Grafik: ${settings.quality === 'high' ? 'Hoch' : 'Niedrig'}`; };
qText();
qBtn.addEventListener('click', () => { settings.quality = settings.quality === 'high' ? 'low' : 'high'; saveSettings(); qText(); $('loadtext').textContent = 'Grafik-Einstellung gilt nach einem Neuladen der Seite.'; });

game.load((f, t) => { bar.style.width = `${f * 100}%`; $('loadtext').textContent = `Lade Stadtdaten … ${t}`; })
  .then(() => {
    $('loadtext').textContent = `${game.data.lod2?.b.length ?? game.data.meta.counts.buildings} Gebäude (LoD2), ${game.data.meta.counts.trees} Bäume, Stadtbahn-Viadukt und Luftbild geladen.`;
    const nb = $('b-new') as HTMLButtonElement;
    nb.disabled = false;
    let hasSave = false;
    try { hasSave = !!localStorage.getItem(SAVE_KEY); } catch { /* */ }
    if (hasSave) $('b-continue').classList.remove('hidden');
    let built = false;
    const go = (cont: boolean) => {
      game.sound.start();
      $('loadtext').textContent = 'Baue Charlottenburg …';
      setTimeout(() => {
        if (!built) { game.build(); built = true; }
        if (cont) game.loadSave(); else game.start(new GameState(game.freshGame()));
      }, 30);
    };
    nb.addEventListener('click', () => go(false));
    $('b-continue').addEventListener('click', () => go(true));
  })
  .catch(e => { $('loadtext').textContent = `Fehler beim Laden: ${e.message}`; console.error(e); });
