// Eisenwall – Spieldaten (alle Zahlen an einer Stelle für das Balancing)

export type Res =
  | 'holz' | 'stein' | 'nahrung' | 'wasser' | 'kohle'
  | 'eisen' | 'stahl' | 'bauteile' | 'medizin' | 'aetherit';

export const RES_LIST: Res[] = ['holz', 'stein', 'nahrung', 'wasser', 'kohle', 'eisen', 'stahl', 'bauteile', 'medizin', 'aetherit'];

export const RES_INFO: Record<Res, { name: string; tier: number; icon: string }> = {
  holz: { name: 'Holz', tier: 1, icon: 'holz' },
  stein: { name: 'Stein', tier: 1, icon: 'stein' },
  nahrung: { name: 'Nahrung', tier: 1, icon: 'nahrung' },
  wasser: { name: 'Wasser', tier: 1, icon: 'wasser' },
  kohle: { name: 'Kohle', tier: 1, icon: 'kohle' },
  eisen: { name: 'Eisen', tier: 2, icon: 'eisen' },
  stahl: { name: 'Stahl', tier: 2, icon: 'stahl' },
  bauteile: { name: 'Bauteile', tier: 2, icon: 'bauteile' },
  medizin: { name: 'Medizin', tier: 2, icon: 'medizin' },
  aetherit: { name: 'Aetherit', tier: 3, icon: 'aetherit' },
};

export type Cost = Partial<Record<Res, number>>;

// ---------- Gelände ----------
export const T = {
  GRASS: 0, FOREST: 1, ROCK: 2, WATER: 3, COAL: 4, IRON: 5, RUINS: 6, DIRT: 7, CLIFF: 8,
} as const;
export const TILE_NAMES = ['Wiese', 'Wald', 'Fels', 'Wasser', 'Kohleflöz', 'Eisenerz', 'Ruinen', 'Erde', 'Klippe'];

// ---------- Zeit ----------
// Ein Spieltag = 180 s bei Tempo 1 (Morgen 20, Tag 100, Dämmerung 20, Nacht 40)
export const DAY_SECONDS = 180;
export const TICK_RATE = 10; // Simulationsticks pro Sekunde
export const PHASES = [
  { id: 'morgen', name: 'Morgen', start: 0, end: 20, h0: 6, h1: 8 },
  { id: 'tag', name: 'Tag', start: 20, end: 120, h0: 8, h1: 18 },
  { id: 'daemmerung', name: 'Dämmerung', start: 120, end: 140, h0: 18, h1: 20 },
  { id: 'nacht', name: 'Nacht', start: 140, end: 180, h0: 20, h1: 30 },
] as const;
export type PhaseId = typeof PHASES[number]['id'];
export const HOUR_SECONDS = DAY_SECONDS / 24; // grob, für Raten

// ---------- Gebäude ----------
export type Cat = 'wohnen' | 'rohstoffe' | 'produktion' | 'dampf' | 'verteidigung' | 'gesellschaft' | 'forschung';
export const CATS: { id: Cat; name: string }[] = [
  { id: 'wohnen', name: 'Wohnen' },
  { id: 'rohstoffe', name: 'Rohstoffe' },
  { id: 'produktion', name: 'Produktion' },
  { id: 'dampf', name: 'Dampf' },
  { id: 'verteidigung', name: 'Verteidigung' },
  { id: 'gesellschaft', name: 'Gesellschaft' },
  { id: 'forschung', name: 'Forschung' },
];

export type Need = 'forest' | 'rock' | 'coal' | 'iron' | 'ruins' | 'water' | null;

export interface TowerDef {
  range: number; minRange?: number; dmg: number; rate: number; // Sekunden pro Schuss
  aoe?: number; chain?: number; flame?: boolean; proj: 'bolt' | 'shell' | 'bullet' | 'flame' | 'mortar' | 'tesla';
  needsPressure?: number; // Druckbedarf (bei 0 Druck: 25% Feuerrate)
  air?: boolean; // kann Nebelkrähen treffen
}

export interface BuildingDef {
  id: string; name: string; cat: Cat; w: number; h: number;
  cost: Cost; hp: number; buildTime: number; // Sekunden Spielzeit
  desc: string;
  workers?: number; guards?: number; housing?: number;
  noise?: number; sight?: number;
  pressure?: number; // Druckbedarf in Einheiten
  produce?: Cost; consume?: Cost; // pro Arbeitsstunde bei voller Besetzung
  need?: Need; needRadius?: number; needCount?: number;
  storage?: number; storageRadius?: number;
  tower?: TowerDef;
  wall?: 1 | 2 | 3; gate?: boolean; trap?: 'draht' | 'geysir' | 'mine';
  pipe?: boolean; booster?: boolean; beacon?: boolean;
  line?: boolean; // als Linie ziehbar
  research?: number; // Forschungspunkte/h
  heal?: number; hope?: number; unmut?: number; // pro Stunde
  unlock?: string; // Forschungs-Schlüssel
  path?: 'maschine' | 'flamme';
  law?: string; // Gesetz nötig
  maxCount?: number;
  trains?: boolean; airship?: boolean;
  upkeep?: Cost; // pro Stunde, unabhängig von Arbeit
  core?: boolean;
}

export const BUILDINGS: BuildingDef[] = [
  // --- Kern ---
  { id: 'kern', name: 'Dampfkern', cat: 'dampf', w: 3, h: 3, cost: {}, hp: 3000, buildTime: 0, desc: 'Das Herz der Kolonie. Verbrennt Kohle, erzeugt Druck und Wärme. Fällt der Kern, fällt die Kolonie. Eine kleine Dampfflinte verteidigt ihn.', noise: 4, sight: 14, storage: 400, storageRadius: 12, housing: 10, core: true, maxCount: 1, tower: { range: 7.5, dmg: 16, rate: 0.75, proj: 'bullet' } },

  // --- Wohnen ---
  { id: 'zelt', name: 'Zelt', cat: 'wohnen', w: 1, h: 1, cost: { holz: 8 }, hp: 60, buildTime: 4, housing: 4, noise: 0, sight: 4, desc: 'Notunterkunft für 4 Kolonisten. Billig, zugig, brennt schnell.' },
  { id: 'huette', name: 'Holzhütte', cat: 'wohnen', w: 2, h: 2, cost: { holz: 24, stein: 6 }, hp: 180, buildTime: 10, housing: 10, sight: 5, desc: 'Solide Hütte für 10 Kolonisten.' },
  { id: 'wohnhaus', name: 'Backsteinhaus', cat: 'wohnen', w: 2, h: 2, cost: { holz: 20, stein: 40, eisen: 8 }, hp: 420, buildTime: 16, housing: 20, sight: 5, pressure: 2, desc: 'Beheiztes Backsteinhaus für 20. Braucht Dampfanschluss, sonst halbe Belegung.', unlock: 'backstein' },
  { id: 'kaserne_wohn', name: 'Mietskaserne', cat: 'wohnen', w: 3, h: 3, cost: { stein: 80, stahl: 20, bauteile: 10 }, hp: 900, buildTime: 24, housing: 48, sight: 6, pressure: 5, unmut: 0.05, desc: 'Enge Massenunterkunft für 48. Steigert den Unmut leicht.', unlock: 'mietskaserne' },

  // --- Rohstoffe ---
  { id: 'holzfaeller', name: 'Holzfällerlager', cat: 'rohstoffe', w: 2, h: 2, cost: { holz: 15 }, hp: 160, buildTime: 8, workers: 4, produce: { holz: 6 }, need: 'forest', needRadius: 4, needCount: 10, noise: 2, sight: 5, desc: 'Schlägt Holz im umliegenden Wald (Radius 4). Mehr Bäume, mehr Ertrag.' },
  { id: 'steinbruch', name: 'Steinbruch', cat: 'rohstoffe', w: 2, h: 2, cost: { holz: 20 }, hp: 200, buildTime: 10, workers: 4, produce: { stein: 4 }, need: 'rock', needRadius: 4, needCount: 8, noise: 3, sight: 5, desc: 'Bricht Stein aus Felsen in Reichweite 4.' },
  { id: 'jaeger', name: 'Jägerhütte', cat: 'rohstoffe', w: 2, h: 2, cost: { holz: 18 }, hp: 140, buildTime: 8, workers: 3, produce: { nahrung: 3 }, need: 'forest', needRadius: 6, needCount: 12, noise: 1, sight: 7, desc: 'Jagt Wild in den Wäldern (Radius 6).' },
  { id: 'feld', name: 'Feld', cat: 'rohstoffe', w: 3, h: 3, cost: { holz: 20 }, hp: 100, buildTime: 10, workers: 4, produce: { nahrung: 5 }, consume: { wasser: 0.5 }, noise: 0, sight: 3, desc: 'Kartoffeln und Rüben. Braucht etwas Wasser.' },
  { id: 'fischer', name: 'Fischerhütte', cat: 'rohstoffe', w: 2, h: 2, cost: { holz: 16 }, hp: 120, buildTime: 8, workers: 2, produce: { nahrung: 3 }, need: 'water', needRadius: 2, needCount: 3, noise: 0, sight: 5, desc: 'Fischt am Wasser (direkt am Ufer bauen).' },
  { id: 'brunnen', name: 'Brunnen', cat: 'rohstoffe', w: 1, h: 1, cost: { holz: 6, stein: 8 }, hp: 120, buildTime: 6, workers: 2, produce: { wasser: 3 }, noise: 0, sight: 3, desc: 'Fördert Grundwasser.' },
  { id: 'kohlehaufen', name: 'Kohlehaufen', cat: 'rohstoffe', w: 2, h: 2, cost: { holz: 15, stein: 5 }, hp: 160, buildTime: 8, workers: 4, produce: { kohle: 4 }, need: 'coal', needRadius: 3, needCount: 3, noise: 2, sight: 5, desc: 'Sammelt Kohle an einem Kohleflöz.' },
  { id: 'kohlemine', name: 'Kohlemine', cat: 'rohstoffe', w: 3, h: 3, cost: { holz: 30, stein: 40, eisen: 15 }, hp: 500, buildTime: 18, workers: 6, produce: { kohle: 12 }, need: 'coal', needRadius: 3, needCount: 4, pressure: 6, noise: 5, sight: 5, desc: 'Dampfbetriebene Mine. Dreifacher Ertrag, aber laut.', unlock: 'dampfmine' },
  { id: 'erzmine', name: 'Erzmine & Hochofen', cat: 'rohstoffe', w: 3, h: 3, cost: { holz: 30, stein: 30 }, hp: 450, buildTime: 16, workers: 5, produce: { eisen: 3 }, consume: { kohle: 1 }, need: 'iron', needRadius: 3, needCount: 3, pressure: 3, noise: 4, sight: 5, desc: 'Fördert Erz und schmilzt es zu Eisen. Braucht Kohle und Druck.', unlock: 'erzbergbau' },
  { id: 'pumpwerk', name: 'Pumpwerk', cat: 'rohstoffe', w: 2, h: 2, cost: { stein: 20, eisen: 12 }, hp: 300, buildTime: 12, workers: 2, produce: { wasser: 10 }, need: 'water', needRadius: 3, needCount: 2, pressure: 4, noise: 3, sight: 4, desc: 'Dampfpumpe am Ufer. Viel Wasser für wenig Arbeit.', unlock: 'pumpwerk' },
  { id: 'gewaechshaus', name: 'Gewächshaus', cat: 'rohstoffe', w: 3, h: 3, cost: { holz: 20, stein: 20, eisen: 12, bauteile: 4 }, hp: 300, buildTime: 16, workers: 4, produce: { nahrung: 11 }, consume: { wasser: 1 }, pressure: 5, noise: 1, sight: 3, desc: 'Beheiztes Glashaus. Hoher Ertrag, braucht Druck.', unlock: 'gewaechshaus' },
  { id: 'aetheritbohrer', name: 'Aetherit-Bohrer', cat: 'rohstoffe', w: 2, h: 2, cost: { stahl: 30, bauteile: 20 }, hp: 400, buildTime: 20, workers: 4, produce: { aetherit: 0.8 }, need: 'ruins', needRadius: 2, needCount: 2, pressure: 8, noise: 6, sight: 5, desc: 'Bohrt seltenes Aetherit aus Kraterruinen.', unlock: 'aetherit' },
  { id: 'lager', name: 'Lagerhaus', cat: 'rohstoffe', w: 2, h: 2, cost: { holz: 30, stein: 10 }, hp: 260, buildTime: 10, storage: 300, storageRadius: 10, noise: 1, sight: 5, desc: 'Erhöht das Lager und verkürzt Trägerwege. Produktion außerhalb jedes Lagerradius arbeitet nur zu 60%.' },

  // --- Produktion ---
  { id: 'werkstatt', name: 'Werkstatt', cat: 'produktion', w: 2, h: 2, cost: { holz: 30, stein: 20, eisen: 10 }, hp: 300, buildTime: 14, workers: 4, produce: { bauteile: 1.5 }, consume: { eisen: 1, holz: 2 }, pressure: 3, noise: 3, sight: 4, desc: 'Fertigt Bauteile aus Eisen und Holz.', unlock: 'werkstatt' },
  { id: 'stahlwerk', name: 'Stahlwerk', cat: 'produktion', w: 3, h: 3, cost: { stein: 50, eisen: 30 }, hp: 600, buildTime: 20, workers: 6, produce: { stahl: 2 }, consume: { eisen: 2, kohle: 2 }, pressure: 6, noise: 6, sight: 4, desc: 'Veredelt Eisen und Kohle zu Stahl.', unlock: 'stahl' },
  { id: 'apotheke', name: 'Apotheke', cat: 'produktion', w: 2, h: 2, cost: { holz: 25, stein: 15 }, hp: 200, buildTime: 12, workers: 2, produce: { medizin: 1 }, consume: { wasser: 1, nahrung: 0.5 }, noise: 0, sight: 4, desc: 'Braut Arznei aus Kräutern und Wasser.', unlock: 'apotheke' },

  // --- Dampf ---
  { id: 'rohr', name: 'Dampfrohr', cat: 'dampf', w: 1, h: 1, cost: { holz: 1, stein: 1 }, hp: 40, buildTime: 1, pipe: true, line: true, noise: 0, sight: 1, desc: 'Leitet Druck vom Kern zu Gebäuden. Mit dem Finger als Linie ziehen.' },
  { id: 'verstaerker', name: 'Verstärkerstation', cat: 'dampf', w: 2, h: 2, cost: { stein: 20, eisen: 15 }, hp: 300, buildTime: 12, booster: true, upkeep: { kohle: 0.5 }, noise: 3, sight: 5, desc: 'Hebt den Druck im Netz wieder an und heizt die Umgebung. Verbrennt Kohle.', unlock: 'verstaerker' },

  // --- Verteidigung ---
  { id: 'palisade', name: 'Holzpalisade', cat: 'verteidigung', w: 1, h: 1, cost: { holz: 3 }, hp: 140, buildTime: 1.5, wall: 1, line: true, noise: 0, sight: 2, desc: 'Billige Holzmauer. Als Linie ziehen.' },
  { id: 'steinmauer', name: 'Steinmauer', cat: 'verteidigung', w: 1, h: 1, cost: { stein: 5 }, hp: 450, buildTime: 2.5, wall: 2, line: true, noise: 0, sight: 2, desc: 'Massive Mauer aus Bruchstein.', unlock: 'steinmauer' },
  { id: 'stahlwall', name: 'Stahlwall', cat: 'verteidigung', w: 1, h: 1, cost: { stein: 4, stahl: 3 }, hp: 1300, buildTime: 4, wall: 3, line: true, noise: 0, sight: 2, desc: 'Genieteter Stahlwall. Hält auch Brecher auf.', unlock: 'stahlwall' },
  { id: 'tor', name: 'Tor', cat: 'verteidigung', w: 1, h: 1, cost: { holz: 10, stein: 6 }, hp: 500, buildTime: 4, wall: 2, gate: true, noise: 0, sight: 3, desc: 'Öffnet sich nur für eigene Einheiten, schließt bei Alarm.' },
  { id: 'ballista', name: 'Ballistenturm', cat: 'verteidigung', w: 1, h: 1, cost: { holz: 30, stein: 10 }, hp: 300, buildTime: 8, guards: 1, noise: 1, sight: 10, tower: { range: 9, dmg: 34, rate: 1.4, proj: 'bolt' }, desc: 'Günstig, große Reichweite. Langsam, Einzelziel.' },
  { id: 'wachturm', name: 'Wachturm', cat: 'verteidigung', w: 1, h: 1, cost: { holz: 20, stein: 6 }, hp: 200, buildTime: 6, guards: 1, noise: 0, sight: 18, desc: 'Erhöht die Sichtweite – auch nachts – und verrät Details kommender Wellen.' },
  { id: 'kanone', name: 'Dampfkanone', cat: 'verteidigung', w: 2, h: 2, cost: { stein: 30, eisen: 25 }, hp: 600, buildTime: 12, guards: 2, noise: 6, sight: 9, tower: { range: 8, dmg: 40, rate: 2.2, aoe: 1.8, proj: 'shell', needsPressure: 4 }, desc: 'Flächenschaden gegen Gruppen. Braucht Druck, sehr laut.', unlock: 'kanone' },
  { id: 'gatling', name: 'Gatling-Turm', cat: 'verteidigung', w: 2, h: 2, cost: { eisen: 30, bauteile: 10 }, hp: 500, buildTime: 12, guards: 2, noise: 4, sight: 9, tower: { range: 7.5, dmg: 7, rate: 0.14, proj: 'bullet', needsPressure: 2, air: true }, desc: 'Hohe Feuerrate gegen Schwärme und Nebelkrähen. Schwach gegen Panzerung.', unlock: 'gatling' },
  { id: 'flammenturm', name: 'Flammenturm', cat: 'verteidigung', w: 1, h: 1, cost: { stein: 20, eisen: 20, kohle: 20 }, hp: 450, buildTime: 10, guards: 1, noise: 2, sight: 6, upkeep: { kohle: 0.3 }, tower: { range: 4, dmg: 5, rate: 0.2, aoe: 1.2, flame: true, proj: 'flame', needsPressure: 2 }, desc: 'Brennt Pilzgeflecht weg, verhindert Infektion in der Nähe. Kurze Reichweite.', unlock: 'flammen' },
  { id: 'moerser', name: 'Mörserstellung', cat: 'verteidigung', w: 2, h: 2, cost: { stein: 40, stahl: 30, bauteile: 15 }, hp: 700, buildTime: 18, guards: 3, noise: 7, sight: 6, tower: { range: 22, minRange: 6, dmg: 90, rate: 4, aoe: 3, proj: 'mortar', needsPressure: 4 }, desc: 'Riesige Reichweite und Fläche. Mindestabstand, teuer.', unlock: 'moerser' },
  { id: 'tesla', name: 'Tesla-Turm', cat: 'verteidigung', w: 2, h: 2, cost: { stahl: 40, bauteile: 25, aetherit: 12 }, hp: 800, buildTime: 22, guards: 1, noise: 5, sight: 9, tower: { range: 9, dmg: 55, rate: 2.2, chain: 8, proj: 'tesla', needsPressure: 10, air: true }, desc: 'Kettenblitze durch ganze Horden. Braucht Aetherit und viel Druck.', unlock: 'tesla' },
  { id: 'draht', name: 'Stacheldraht', cat: 'verteidigung', w: 1, h: 1, cost: { eisen: 1, holz: 1 }, hp: 80, buildTime: 1, trap: 'draht', line: true, noise: 0, sight: 1, desc: 'Verlangsamt Befallene stark. Begehbar.', unlock: 'draht' },
  { id: 'geysir', name: 'Dampfgeysir', cat: 'verteidigung', w: 1, h: 1, cost: { eisen: 10, bauteile: 4 }, hp: 200, buildTime: 6, trap: 'geysir', noise: 2, sight: 2, desc: 'Schleudert Gegner zurück. Verbraucht Druck.', pressure: 2, unlock: 'geysir' },
  { id: 'mine', name: 'Minenfeld', cat: 'verteidigung', w: 1, h: 1, cost: { eisen: 4, kohle: 6 }, hp: 1, buildTime: 2, trap: 'mine', noise: 0, sight: 1, desc: 'Einmalig, sehr wirksam gegen Gruppen und Brecher.', unlock: 'minen' },
  { id: 'leuchtfeuer', name: 'Leuchtfeuer', cat: 'verteidigung', w: 1, h: 1, cost: { holz: 10, kohle: 15, stein: 10 }, hp: 220, buildTime: 6, beacon: true, upkeep: { kohle: 0.4 }, noise: 1, sight: 12, desc: 'Verdrängt den Nebel, macht Befallene sichtbar und verlangsamt sie in der Hitze.', unlock: 'leuchtfeuer' },
  { id: 'kaserne', name: 'Kaserne', cat: 'verteidigung', w: 3, h: 2, cost: { holz: 40, stein: 30 }, hp: 600, buildTime: 14, trains: true, noise: 2, sight: 6, desc: 'Bildet Einheiten aus. Wer Wache wird, fehlt in der Produktion.', unlock: 'kaserne' },
  { id: 'luftschiffhafen', name: 'Luftschiffmast', cat: 'verteidigung', w: 3, h: 3, cost: { stahl: 30, bauteile: 20, holz: 40 }, hp: 700, buildTime: 22, airship: true, guards: 4, pressure: 6, noise: 3, sight: 10, desc: 'Ankerplatz des Luftschiffs. Einmal pro Tag ein Bombardement.', unlock: 'luftschiff', maxCount: 1 },

  // --- Gesellschaft ---
  { id: 'lazarett', name: 'Lazarett', cat: 'gesellschaft', w: 2, h: 2, cost: { holz: 30, stein: 10 }, hp: 300, buildTime: 12, workers: 2, heal: 1.5, noise: 0, sight: 4, desc: 'Pflegt Kranke. Mit Medizin doppelt so schnell.' },
  { id: 'pub', name: 'Pub', cat: 'gesellschaft', w: 2, h: 2, cost: { holz: 30, stein: 10 }, hp: 200, buildTime: 10, workers: 2, unmut: -0.25, consume: { nahrung: 0.5 }, noise: 2, sight: 4, desc: 'Bier, Lieder, Streit. Senkt den Unmut.' },
  { id: 'kapelle', name: 'Kapelle', cat: 'gesellschaft', w: 2, h: 2, cost: { holz: 20, stein: 30 }, hp: 300, buildTime: 12, workers: 1, hope: 0.2, noise: 1, sight: 5, desc: 'Gottesdienste geben Hoffnung.' },
  { id: 'kueche', name: 'Gemeinschaftsküche', cat: 'gesellschaft', w: 2, h: 2, cost: { holz: 25, stein: 10 }, hp: 200, buildTime: 10, workers: 3, noise: 1, sight: 4, law: 'kuechen', desc: 'Senkt den Nahrungsverbrauch der Kolonie um 20%.' },
  { id: 'friedhof', name: 'Gedenkfriedhof', cat: 'gesellschaft', w: 3, h: 3, cost: { stein: 20 }, hp: 200, buildTime: 8, hope: 0.15, noise: 0, sight: 3, law: 'friedhof', desc: 'Würdige Gräber. Hoffnung statt Asche.' },
  { id: 'quarantaene', name: 'Quarantänezone', cat: 'gesellschaft', w: 3, h: 3, cost: { holz: 20, stein: 10 }, hp: 300, buildTime: 8, workers: 2, heal: 1, noise: 0, sight: 3, law: 'quarantaene', desc: 'Kranke werden isoliert. Senkt Seuchenrisiko, erhöht Unmut.' },
  { id: 'kontrollturm', name: 'Kontrollturm', cat: 'gesellschaft', w: 2, h: 2, cost: { stahl: 20, bauteile: 10 }, hp: 500, buildTime: 14, guards: 2, unmut: -0.4, hope: -0.05, pressure: 3, noise: 2, sight: 12, path: 'maschine', desc: 'Lautsprecher und Wachen dämpfen jede Unruhe.' },
  { id: 'automatenwerk', name: 'Automatenwerk', cat: 'gesellschaft', w: 3, h: 3, cost: { stahl: 40, bauteile: 30 }, hp: 700, buildTime: 22, workers: 2, pressure: 10, noise: 6, sight: 4, path: 'maschine', desc: 'Baut Dampf-Automaten: +12 Arbeitskräfte, die nicht essen.' },
  { id: 'tempel', name: 'Flammentempel', cat: 'gesellschaft', w: 3, h: 3, cost: { stein: 50, kohle: 30 }, hp: 600, buildTime: 18, workers: 2, hope: 0.4, beacon: true, upkeep: { kohle: 0.5 }, noise: 2, sight: 12, path: 'flamme', desc: 'Ewiges Feuer und Prediger. Viel Hoffnung, vertreibt den Nebel.' },

  // --- Forschung ---
  { id: 'akademie', name: 'Akademie', cat: 'forschung', w: 3, h: 2, cost: { holz: 40, stein: 30 }, hp: 400, buildTime: 14, workers: 3, research: 1, noise: 1, sight: 4, maxCount: 3, desc: 'Forschung durch Ingenieure. Bildet Arbeiter zu Ingenieuren aus.' },
  { id: 'labor', name: 'Forschungslabor', cat: 'forschung', w: 2, h: 2, cost: { stein: 30, eisen: 20, bauteile: 10 }, hp: 400, buildTime: 16, workers: 2, research: 2, pressure: 4, noise: 2, sight: 4, desc: 'Dampfbetriebene Versuchsanstalt. Doppelte Forschung.', unlock: 'labor' },
];

export const BMAP: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map(b => [b.id, b]));

// ---------- Einheiten ----------
export interface UnitDef {
  id: string; name: string; cost: Cost; hp: number; speed: number; range: number; dmg: number; rate: number;
  aoe?: number; flame?: boolean; armor?: number; hero?: boolean; desc: string; unlock?: string; trainTime: number; air?: boolean;
}
export const UNITS: UnitDef[] = [
  { id: 'schuetze', name: 'Schütze', cost: { eisen: 4, nahrung: 10 }, hp: 70, speed: 2.4, range: 6, dmg: 12, rate: 1.0, trainTime: 10, desc: 'Günstiger Fernkämpfer, Allrounder.', air: true },
  { id: 'grenadier', name: 'Grenadier', cost: { eisen: 8, kohle: 10, nahrung: 10 }, hp: 90, speed: 2.1, range: 5.5, dmg: 30, rate: 2.4, aoe: 1.6, trainTime: 14, desc: 'Flächenschaden – gefährlich für eigene Mauern.', unlock: 'grenadier' },
  { id: 'flammentraeger', name: 'Flammenträger', cost: { eisen: 10, kohle: 15, nahrung: 10 }, hp: 110, speed: 2.0, range: 2.6, dmg: 5, rate: 0.2, aoe: 1.0, flame: true, trainTime: 14, desc: 'Säubert infizierte Gebäude.', unlock: 'flammen' },
  { id: 'dampfritter', name: 'Dampfritter', cost: { stahl: 20, bauteile: 10, kohle: 10 }, hp: 600, armor: 0.5, speed: 1.6, range: 1.6, dmg: 30, rate: 1.1, aoe: 1.0, trainTime: 24, desc: 'Gepanzerter Mech. Hält Breschen.', unlock: 'dampfritter' },
];
export const UMAP: Record<string, UnitDef> = Object.fromEntries(UNITS.map(u => [u.id, u]));
export const HERO: UnitDef = { id: 'kommandant', name: 'Kommandant', cost: {}, hp: 400, armor: 0.3, speed: 2.6, range: 6.5, dmg: 22, rate: 0.8, hero: true, trainTime: 0, desc: 'Aura: +25% Feuerrate und Moral in der Nähe. Darf nicht fallen.', air: true };

// ---------- Gegner ----------
export interface EnemyDef {
  id: string; name: string; hp: number; speed: number; dmg: number; rate: number;
  armor?: number; size: number; color: number; vein: number; air?: boolean; spit?: number; scream?: boolean; boss?: boolean;
  wallDmg?: number; desc: string;
}
export const ENEMIES: EnemyDef[] = [
  { id: 'schlurfer', name: 'Schlurfer', hp: 40, speed: 0.75, dmg: 6, rate: 1.2, size: 0.38, color: 0x1d2219, vein: 0x8bc34a, desc: 'Langsam, kommt in Massen. Konter: alles, vor allem Flächenschaden.' },
  { id: 'laeufer', name: 'Läufer', hp: 28, speed: 1.9, dmg: 5, rate: 0.8, size: 0.32, color: 0x252a1e, vein: 0xa6e05a, desc: 'Schnell, sucht Lücken. Konter: Engstellen, Gatling.' },
  { id: 'brecher', name: 'Brecher', hp: 320, speed: 0.6, dmg: 30, rate: 1.4, armor: 0.5, wallDmg: 3, size: 0.6, color: 0x2a2620, vein: 0x7fb33a, desc: 'Gepanzert, rammt Mauern. Konter: Kanonen, Minen.' },
  { id: 'spucker', name: 'Spucker', hp: 60, speed: 0.8, dmg: 8, rate: 2.6, spit: 6, size: 0.42, color: 0x1f2a1d, vein: 0xc4f060, desc: 'Schießt Sporen über Mauern, infiziert. Konter: Reichweite, Flammen.' },
  { id: 'schreier', name: 'Schreier', hp: 90, speed: 1.1, dmg: 5, rate: 1.0, scream: true, size: 0.44, color: 0x2b2422, vein: 0xe8f37a, desc: 'Beschleunigt und lockt Horden an. Konter: schnell priorisieren.' },
  { id: 'kraehe', name: 'Nebelkrähe', hp: 22, speed: 2.6, dmg: 4, rate: 0.9, air: true, size: 0.3, color: 0x15170f, vein: 0x8bc34a, desc: 'Fliegt über Mauern. Konter: Gatling, Tesla, Schützen.' },
  { id: 'koloss', name: 'Koloss', hp: 5000, speed: 0.45, dmg: 120, rate: 1.6, armor: 0.6, wallDmg: 4, boss: true, size: 1.5, color: 0x1a1d14, vein: 0x9fe04a, desc: 'Boss aus verschmolzenen Befallenen. Konter: alles zusammen.' },
];
export const EMAP: Record<string, EnemyDef> = Object.fromEntries(ENEMIES.map(e => [e.id, e]));
export const EIDX: Record<string, number> = Object.fromEntries(ENEMIES.map((e, i) => [e.id, i]));

// ---------- Wellen ----------
export interface WaveDef { day: number; name: string; dirs: number; mix: Partial<Record<string, number>>; size: number; final?: boolean }
// Größen sind Basiswerte für Gegnerdichte 1.0
export const WAVES_80: WaveDef[] = [
  { day: 8, name: 'Erste Welle', dirs: 1, size: 70, mix: { schlurfer: 0.75, laeufer: 0.25 } },
  { day: 18, name: 'Zweite Welle', dirs: 1, size: 160, mix: { schlurfer: 0.62, laeufer: 0.3, brecher: 0.08 } },
  { day: 28, name: 'Dritte Welle', dirs: 2, size: 300, mix: { schlurfer: 0.55, laeufer: 0.25, brecher: 0.1, spucker: 0.1 } },
  { day: 45, name: 'Vierte Welle', dirs: 2, size: 520, mix: { schlurfer: 0.45, laeufer: 0.25, brecher: 0.1, spucker: 0.08, schreier: 0.05, kraehe: 0.07 } },
  { day: 58, name: 'Fünfte Welle', dirs: 2, size: 800, mix: { schlurfer: 0.45, laeufer: 0.25, brecher: 0.1, spucker: 0.08, schreier: 0.05, kraehe: 0.07, koloss: 0.0015 } },
  { day: 70, name: 'Sechste Welle', dirs: 3, size: 1200, mix: { schlurfer: 0.45, laeufer: 0.25, brecher: 0.12, spucker: 0.07, schreier: 0.04, kraehe: 0.07, koloss: 0.002 } },
  { day: 80, name: 'Die Große Flut', dirs: 4, size: 3000, final: true, mix: { schlurfer: 0.5, laeufer: 0.24, brecher: 0.1, spucker: 0.06, schreier: 0.03, kraehe: 0.07, koloss: 0.0015 } },
];
export function wavesFor(days: number): WaveDef[] {
  const f = days / 80;
  return WAVES_80.map(w => ({ ...w, day: w.final ? days : Math.max(6, Math.round(w.day * f)) }));
}
export const DIR_NAMES = ['Norden', 'Osten', 'Süden', 'Westen'];

// ---------- Forschung ----------
export interface TechDef { id: string; name: string; cost: number; res?: Cost; req: string[]; desc: string; col: number; row: number; branch: string }
export const TECHS: TechDef[] = [
  // Bau
  { id: 'steinmauer', name: 'Steinmetzkunst', cost: 30, req: [], desc: 'Steinmauern.', col: 0, row: 0, branch: 'Bau' },
  { id: 'backstein', name: 'Backsteinbau', cost: 50, req: ['steinmauer'], desc: 'Backsteinhäuser für 20.', col: 1, row: 0, branch: 'Bau' },
  { id: 'mietskaserne', name: 'Mietskasernen', cost: 140, res: { stahl: 10 }, req: ['backstein', 'stahl'], desc: 'Massenunterkünfte für 48.', col: 3, row: 0, branch: 'Bau' },
  { id: 'stahlwall', name: 'Stahlwall', cost: 160, res: { stahl: 15 }, req: ['stahl', 'steinmauer'], desc: 'Genietete Stahlwälle.', col: 3, row: 1, branch: 'Bau' },
  // Wirtschaft
  { id: 'erzbergbau', name: 'Erzbergbau', cost: 30, req: [], desc: 'Erzmine & Hochofen.', col: 0, row: 2, branch: 'Wirtschaft' },
  { id: 'werkstatt', name: 'Werkstätten', cost: 50, req: ['erzbergbau'], desc: 'Bauteile aus Eisen und Holz.', col: 1, row: 2, branch: 'Wirtschaft' },
  { id: 'stahl', name: 'Stahlkochen', cost: 90, req: ['werkstatt'], desc: 'Stahlwerk.', col: 2, row: 1, branch: 'Wirtschaft' },
  { id: 'dampfmine', name: 'Dampfbergbau', cost: 80, req: ['erzbergbau', 'verstaerker'], desc: 'Kohlemine mit dreifachem Ertrag.', col: 2, row: 2, branch: 'Wirtschaft' },
  { id: 'aetherit', name: 'Aetheritkunde', cost: 200, res: { bauteile: 15 }, req: ['stahl', 'labor'], desc: 'Aetherit-Bohrer.', col: 4, row: 2, branch: 'Wirtschaft' },
  { id: 'apotheke', name: 'Pharmazie', cost: 40, req: [], desc: 'Apotheke für Medizin.', col: 0, row: 3, branch: 'Wirtschaft' },
  { id: 'gewaechshaus', name: 'Glashäuser', cost: 90, req: ['pumpwerk'], desc: 'Beheizte Gewächshäuser.', col: 2, row: 3, branch: 'Wirtschaft' },
  // Dampf
  { id: 'verstaerker', name: 'Druckverstärker', cost: 40, req: [], desc: 'Verstärkerstationen im Netz.', col: 0, row: 4, branch: 'Dampf' },
  { id: 'pumpwerk', name: 'Dampfpumpen', cost: 50, req: ['verstaerker'], desc: 'Pumpwerk am Ufer.', col: 1, row: 4, branch: 'Dampf' },
  { id: 'kern1', name: 'Kern: Zweiter Kessel', cost: 80, res: { eisen: 30 }, req: ['verstaerker'], desc: 'Kerndruck +60, Wärmeradius +3.', col: 1, row: 5, branch: 'Dampf' },
  { id: 'kern2', name: 'Kern: Hochdruckventile', cost: 160, res: { stahl: 25 }, req: ['kern1', 'stahl'], desc: 'Kerndruck +80, Überdruck sicherer.', col: 3, row: 5, branch: 'Dampf' },
  { id: 'labor', name: 'Versuchsanstalt', cost: 90, req: ['werkstatt'], desc: 'Forschungslabor.', col: 2, row: 4, branch: 'Dampf' },
  { id: 'luftschiff', name: 'Luftschiffbau', cost: 220, res: { bauteile: 20 }, req: ['labor', 'stahl'], desc: 'Luftschiffmast: tägliches Bombardement.', col: 4, row: 4, branch: 'Dampf' },
  // Verteidigung
  { id: 'kaserne', name: 'Drill', cost: 30, req: [], desc: 'Kaserne und Schützen.', col: 0, row: 6, branch: 'Wehr' },
  { id: 'draht', name: 'Stacheldraht', cost: 25, req: [], desc: 'Stacheldraht verlangsamt.', col: 0, row: 7, branch: 'Wehr' },
  { id: 'kanone', name: 'Dampfgeschütze', cost: 70, req: ['erzbergbau', 'verstaerker'], desc: 'Dampfkanone.', col: 1, row: 6, branch: 'Wehr' },
  { id: 'gatling', name: 'Kurbelgeschütz', cost: 90, req: ['werkstatt'], desc: 'Gatling-Turm.', col: 2, row: 6, branch: 'Wehr' },
  { id: 'flammen', name: 'Flammenwerfer', cost: 70, req: ['erzbergbau'], desc: 'Flammenturm und Flammenträger.', col: 1, row: 7, branch: 'Wehr' },
  { id: 'grenadier', name: 'Sprengstoffe', cost: 60, req: ['kaserne'], desc: 'Grenadiere.', col: 1, row: 8, branch: 'Wehr' },
  { id: 'minen', name: 'Minenfelder', cost: 60, req: ['grenadier'], desc: 'Minenfelder.', col: 2, row: 8, branch: 'Wehr' },
  { id: 'geysir', name: 'Dampfgeysire', cost: 80, req: ['kanone'], desc: 'Dampfgeysire schleudern Gegner zurück.', col: 2, row: 7, branch: 'Wehr' },
  { id: 'leuchtfeuer', name: 'Leuchtfeuer', cost: 45, req: [], desc: 'Leuchtfeuer gegen den Nebel.', col: 0, row: 8, branch: 'Wehr' },
  { id: 'moerser', name: 'Mörser', cost: 180, res: { stahl: 20 }, req: ['kanone', 'stahl'], desc: 'Mörserstellung.', col: 3, row: 6, branch: 'Wehr' },
  { id: 'dampfritter', name: 'Dampfritter', cost: 200, res: { bauteile: 20 }, req: ['stahl', 'kaserne'], desc: 'Gepanzerte Mechs.', col: 3, row: 7, branch: 'Wehr' },
  { id: 'tesla', name: 'Tesla-Spulen', cost: 300, res: { aetherit: 10 }, req: ['aetherit', 'kern2'], desc: 'Tesla-Turm.', col: 5, row: 5, branch: 'Wehr' },
];
export const TMAP: Record<string, TechDef> = Object.fromEntries(TECHS.map(t => [t.id, t]));

// ---------- Gesetze ----------
export interface LawDef {
  id: string; area: string; name: string; desc: string; effect: string;
  excl?: string; // Gabelung: sperrt dauerhaft
  path?: 'maschine' | 'flamme'; req?: string[]; minDay?: number; grenz?: boolean;
  faction?: Partial<Record<'arbeiter' | 'gilde' | 'wache', number>>;
  hope?: number; unmut?: number; // Sofortwirkung
}
export const LAWS: LawDef[] = [
  { id: 'notschichten', area: 'Arbeit', name: 'Notschichten', desc: 'Die Werkbänke stehen nie still.', effect: '+40% Produktion, Unmut steigt stetig, mehr Kranke', excl: 'schichtruhe', faction: { arbeiter: -15, gilde: 5 }, unmut: 5 },
  { id: 'schichtruhe', area: 'Arbeit', name: 'Schichtruhe', desc: 'Pausen sind heilig.', effect: 'Gesundheit stabil, Produktion -10%, Unmut sinkt leicht', excl: 'notschichten', faction: { arbeiter: 10 }, hope: 3 },
  { id: 'kinderarbeit', area: 'Kinder', name: 'Kinderarbeit', desc: 'Kinder in sicheren Betrieben.', effect: 'Kinder arbeiten als Arbeiter, Hoffnung -8, Unmut steigt', excl: 'kinderwacht', faction: { arbeiter: -10 }, hope: -8, unmut: 6 },
  { id: 'kinderwacht', area: 'Kinder', name: 'Kinderwacht', desc: 'Kinder helfen in Lazaretten.', effect: 'Kinder pflegen Kranke: Heilung +50%', excl: 'kinderarbeit', hope: 3 },
  { id: 'quarantaene', area: 'Kranke', name: 'Quarantänezonen', desc: 'Sicher, aber unmenschlich.', effect: 'Quarantänezone baubar, Seuchen -50%, Unmut +', excl: 'heilung', unmut: 4, faction: { gilde: 5 } },
  { id: 'heilung', area: 'Kranke', name: 'Experimentelle Heilung', desc: 'Eine Chance – mit Risiko.', effect: 'Kranke genesen schneller, 5% sterben dabei', excl: 'quarantaene', hope: 2, faction: { gilde: 8 } },
  { id: 'verbrennung', area: 'Tote', name: 'Verbrennung vor den Mauern', desc: 'Keine Zeit für Trauer.', effect: 'Kein Seuchenrisiko durch Tote, Hoffnung -5 sofort, Tote kosten weniger Hoffnung nicht', excl: 'friedhof', hope: -5 },
  { id: 'friedhof', area: 'Tote', name: 'Gedenkfriedhof', desc: 'Jeder bekommt einen Namen.', effect: 'Gedenkfriedhof baubar: Hoffnung, braucht Platz', excl: 'verbrennung', hope: 4 },
  { id: 'notrationen', area: 'Nahrung', name: 'Notrationen', desc: 'Weniger auf jedem Teller.', effect: 'Nahrungsverbrauch -25%, mehr Krankheit', excl: 'kuechen', unmut: 4, faction: { arbeiter: -8 } },
  { id: 'kuechen', area: 'Nahrung', name: 'Gemeinschaftsküchen', desc: 'Effizient und gemeinsam.', effect: 'Gemeinschaftsküche baubar (-20% Verbrauch), braucht Arbeiter', excl: 'notrationen', hope: 2, faction: { arbeiter: 5 } },
  { id: 'wehrpflicht', area: 'Verteidigung', name: 'Wehrpflicht', desc: 'Jeder dient.', effect: 'Einheiten halb so teuer, Türme +20% Feuerrate, Produktion -10%', excl: 'milizen', faction: { wache: 15, arbeiter: -10 }, unmut: 3 },
  { id: 'milizen', area: 'Verteidigung', name: 'Milizen', desc: 'Arbeiter verteidigen ihr Viertel.', effect: 'Gebäude unter Angriff wehren sich, Gebäude +25% HP', excl: 'wehrpflicht', faction: { arbeiter: 8, wache: -5 } },
  { id: 'feste', area: 'Moral', name: 'Erntefest', desc: 'Einmal die Woche ein Fest.', effect: 'Hoffnung steigt stetig, Nahrungsverbrauch +10%', hope: 3 },
  { id: 'kampfaren', area: 'Moral', name: 'Kampfarenen', desc: 'Blut und Spiele.', effect: 'Unmut sinkt stetig, Wachkorps zufrieden', faction: { wache: 6 }, hope: -2 },
  { id: 'rationierung_kohle', area: 'Moral', name: 'Kohlemarken', desc: 'Jeder Brocken zählt.', effect: 'Kern verbraucht 20% weniger Kohle, Unmut +', unmut: 3 },
  // Pfad der Maschine
  { id: 'm_automaten', area: 'Maschine', name: 'Dampf-Automaten', desc: 'Maschinen ersetzen Hände.', effect: 'Automatenwerk und Kontrollturm baubar', path: 'maschine', faction: { gilde: 10, arbeiter: -5 } },
  { id: 'm_effizienz', area: 'Maschine', name: 'Effizienzdekret', desc: 'Leistung ist Pflicht.', effect: '+20% Produktion, Hoffnung -0.1/h', path: 'maschine', req: ['m_automaten'] },
  { id: 'm_ueberwachung', area: 'Maschine', name: 'Überwachung', desc: 'Die Kontrolltürme hören alles.', effect: 'Unmut -30% Zuwachs, Arbeiterbund -15', path: 'maschine', req: ['m_automaten'], faction: { arbeiter: -15, wache: 10 } },
  { id: 'm_neue_ordnung', area: 'Maschine', name: 'Neue Ordnung', desc: 'Menschen sind Teile.', effect: 'GRENZSTUFE: Unmut kann nicht mehr steigen, Produktion +30%, Hoffnung fixiert auf 30', path: 'maschine', req: ['m_effizienz', 'm_ueberwachung'], grenz: true },
  // Pfad der Flamme
  { id: 'f_prediger', area: 'Flamme', name: 'Prediger der Flamme', desc: 'Das Feuer schützt uns.', effect: 'Flammentempel baubar, Hoffnung +5', path: 'flamme', hope: 5, faction: { arbeiter: 5 } },
  { id: 'f_wachfeuer', area: 'Flamme', name: 'Ewige Wachfeuer', desc: 'Kein Licht darf erlöschen.', effect: 'Leuchtfeuer doppelter Radius, Befallene in Hitze -20% Tempo', path: 'flamme', req: ['f_prediger'] },
  { id: 'f_bussgang', area: 'Flamme', name: 'Bußgänge', desc: 'Die Sünder büßen öffentlich.', effect: 'Unmut -1/h, Ingenieursgilde -10', path: 'flamme', req: ['f_prediger'], faction: { gilde: -10 } },
  { id: 'f_glaubensstaat', area: 'Flamme', name: 'Glaubensstaat', desc: 'Die Flamme ist das Gesetz.', effect: 'GRENZSTUFE: Hoffnung kann nicht mehr fallen, Wachen kämpfen +30%, Forschung -50%', path: 'flamme', req: ['f_wachfeuer', 'f_bussgang'], grenz: true },
];
export const LMAP: Record<string, LawDef> = Object.fromEntries(LAWS.map(l => [l.id, l]));

export const FACTIONS = [
  { id: 'arbeiter', name: 'Arbeiterbund', want: 'Faire Arbeit, Essen, Unterkunft', reward: 'Produktionsboni, keine Streiks' },
  { id: 'gilde', name: 'Ingenieursgilde', want: 'Forschungsmittel, Ehre, Macht', reward: 'Schnellere Forschung, Kern-Upgrades' },
  { id: 'wache', name: 'Wachkorps', want: 'Waffen, Disziplin, Vorrang', reward: 'Moral im Kampf, weniger Verluste' },
] as const;
export type FactionId = 'arbeiter' | 'gilde' | 'wache';
