import type { Game } from '../sim/game';

const clamp = (v: number) => Math.max(0, Math.min(100, v));

export interface EventOption { label: string; hint?: string; apply: (g: Game, ctx?: any) => string | void; result?: string; enabled?: (g: Game) => boolean }
export interface EventDef { id: string; title: string; text: string; art: string; options: EventOption[]; once?: boolean; minDay?: number; when?: (g: Game) => boolean }

function addPeople(g: Game, arbeiter: number, kinder = 0) {
  g.people.arbeiter += arbeiter; g.people.kinder += kinder; g.stats.refugees += arbeiter + kinder;
}

export const EVENTS: EventDef[] = [
  {
    id: 'pfad', title: 'Der große Pfad', art: 'pfad',
    text: 'Dreißig Tage in der Ödmark. Die Ingenieure legen Pläne für Dampf-Automaten vor, die keine Pause und keinen Hunger kennen. Die Prediger sprechen vom Feuer, das den Nebel vertreibt, wenn die Herzen brennen. Die Kolonie muss wählen, was sie werden will.',
    options: [
      { label: 'Pfad der Maschine', hint: 'Technokratie: Automaten, Kontrolltürme, Effizienz', apply: (g) => { g.choosePath('maschine'); return 'Die Ingenieure jubeln. Die Arbeiter schauen auf ihre Hände.'; } },
      { label: 'Pfad der Flamme', hint: 'Gemeinschaft und Glaube: Leuchtfeuer, Prediger, Hoffnung', apply: (g) => { g.choosePath('flamme'); return 'Am Abend singen sie um das Feuer.'; } },
    ],
  },
  {
    id: 'fluechtlinge', title: 'Der Flüchtlingsstrom', art: 'fluechtlinge', minDay: 3,
    text: 'Eine Gruppe Überlebender bittet am Tor um Schutz. Sie bringen wertvolles Wissen – und erhöhen unsere Belastung.',
    options: [
      { label: 'Aufnehmen und versorgen', hint: '+12 Kolonisten, + Hoffnung, Nahrung -30', apply: (g) => { addPeople(g, 9, 3); g.res.nahrung = Math.max(0, g.res.nahrung - 30); g.hope = clamp(g.hope + 5); return 'Zwölf neue Gesichter. Zwölf neue Münder.'; } },
      { label: 'Abweisen', hint: '+ Unmut', apply: (g) => { g.unmut = clamp(g.unmut + 6); g.hope = clamp(g.hope - 3); return 'Die Tore bleiben zu. Manche sehen noch lange hinterher.'; } },
      { label: 'Nur die Gesunden aufnehmen', hint: '+7 Arbeiter, Hoffnung -3', apply: (g) => { addPeople(g, 7); g.hope = clamp(g.hope - 3); return 'Die Kranken bleiben draußen. Niemand spricht darüber.'; } },
    ],
  },
  {
    id: 'kind', title: 'Ein infiziertes Kind', art: 'kind', minDay: 4, once: true,
    text: 'Ein Mädchen wurde mit dem Grünen Nebel infiziert. Die Ärzte fordern die Quarantäne. Doch ihre Eltern flehen um Gnade.',
    options: [
      { label: 'Quarantäne anordnen', hint: 'Sicher, Hoffnung -4', apply: (g) => { g.hope = clamp(g.hope - 4); g.factions.gilde = clamp(g.factions.gilde + 4); return 'Das Mädchen schreit hinter der Tür. Zwei Tage später ist es still.'; } },
      { label: 'Die Familie schützen', hint: 'Hoffnung +5, Risiko: Seuche', apply: (g) => { g.hope = clamp(g.hope + 5); if (g.rng.chance(0.4)) { g.people.krank += 8; return 'Die Pilzfäden breiten sich aus. Acht weitere erkranken.'; } return 'Das Fieber sinkt. Ein Wunder, sagen sie.'; } },
      { label: 'Experimentell behandeln', hint: 'Medizin -10, Chance auf Heilung', enabled: (g) => g.res.medizin >= 10, apply: (g) => { g.res.medizin -= 10; if (g.rng.chance(0.7)) { g.hope = clamp(g.hope + 6); return 'Die Behandlung schlägt an. Das Mädchen lacht wieder.'; } g.hope = clamp(g.hope - 6); return 'Die Arznei kam zu spät.'; } },
    ],
  },
  {
    id: 'sprengstoff', title: 'Der Sprengmeister', art: 'ingenieur', minDay: 6, once: true,
    text: 'Ein Ingenieur hortet heimlich Sprengstoff in seiner Hütte. Er sagt, für den Tag, an dem die Mauern fallen.',
    options: [
      { label: 'Beschlagnahmen', hint: '+20 Kohle, Gilde -6', apply: (g) => { g.res.kohle += 20; g.factions.gilde = clamp(g.factions.gilde - 6); return 'Er gibt die Kisten zähneknirschend heraus.'; } },
      { label: 'Ihn gewähren lassen', hint: 'Gilde +4, Risiko', apply: (g) => { g.factions.gilde = clamp(g.factions.gilde + 4); if (g.rng.chance(0.3)) { const b = g.buildings.find(x => x.type === 'huette' || x.type === 'zelt'); if (b) { g.destroyBuilding(b); g.killPeople(2, 'Explosion'); return 'Eine Nacht später fliegt seine Hütte in die Luft.'; } } return 'Er nickt dir dankbar zu.'; } },
      { label: 'Minen daraus bauen lassen', hint: 'Forschung Minenfelder sofort', enabled: (g) => !g.research.has('minen'), apply: (g) => { g.research.add('minen'); g.research.add('grenadier'); return 'Er zeigt den Wachen, wie man Minen legt.'; } },
    ],
  },
  {
    id: 'funk', title: 'Funkspruch einer anderen Kolonie', art: 'funk', minDay: 8, once: true,
    text: 'Aus dem Rauschen eine Stimme: Kolonie Hagenfeld, achtzig Meilen nördlich. Sie haben Stahl, aber keine Nahrung mehr.',
    options: [
      { label: 'Nahrung schicken (60)', hint: 'Später Stahl und Bauteile', enabled: (g) => g.res.nahrung >= 60, apply: (g) => { g.res.nahrung -= 60; g.res.stahl += 25; g.res.bauteile += 10; g.hope = clamp(g.hope + 4); return 'Drei Tage später landet ein Lastensegler mit Stahl.'; } },
      { label: 'Schweigen', hint: 'Nichts geschieht', apply: () => 'Das Rauschen verstummt nach einer Woche.' },
    ],
  },
  {
    id: 'brand', title: 'Feuer im Lager', art: 'feuer', minDay: 5,
    text: 'Ein umgestürzter Ofen hat Feuer gefangen. Die Flammen greifen auf die Holzvorräte über.',
    options: [
      { label: 'Alle Hände zum Löschen', hint: 'Holz -15%, Produktion stockt kurz', apply: (g) => { g.res.holz *= 0.85; return 'Das Feuer ist gelöscht. Rußige Gesichter überall.'; } },
      { label: 'Den Lagerteil opfern', hint: 'Holz -35%, keine Verletzten', apply: (g) => { g.res.holz *= 0.65; return 'Das Lager brennt nieder. Niemand wird verletzt.'; } },
    ],
  },
  {
    id: 'pilzfund', title: 'Pilzgeflecht im Brunnen', art: 'nebel', minDay: 10, when: (g) => g.count('brunnen') > 0,
    text: 'Im Brunnenschacht wachsen grünlich schimmernde Fäden. Das Wasser riecht süßlich.',
    options: [
      { label: 'Brunnen ausbrennen', hint: 'Wasser -40, sicher', apply: (g) => { g.res.wasser = Math.max(0, g.res.wasser - 40); return 'Der Schacht ist sauber. Die Vorräte schrumpfen.'; } },
      { label: 'Abkochen und weitertrinken', hint: 'Kohle -15, Krankheitsrisiko', apply: (g) => { g.res.kohle = Math.max(0, g.res.kohle - 15); if (g.rng.chance(0.4)) { g.people.krank += 6; return 'Es hat nicht gereicht. Sechs erkranken.'; } return 'Das Wasser ist trinkbar. Vorerst.'; } },
    ],
  },
  {
    id: 'streik', title: 'Murren in der Werkhalle', art: 'arbeiter', minDay: 6, when: (g) => g.unmut > 35,
    text: 'Die Arbeiter versammeln sich. Sie wollen Pausen, Essen und ein Dach – und sie wollen es heute.',
    options: [
      { label: 'Zugeständnisse machen', hint: 'Nahrung -25, Unmut -8, Arbeiterbund +8', apply: (g) => { g.res.nahrung = Math.max(0, g.res.nahrung - 25); g.unmut = clamp(g.unmut - 8); g.factions.arbeiter = clamp(g.factions.arbeiter + 8); return 'Ein Extra-Rationstag. Das Murren verstummt.'; } },
      { label: 'Die Wache schicken', hint: 'Unmut +6, Wachkorps +6, Arbeiterbund -10', apply: (g) => { g.unmut = clamp(g.unmut + 6); g.factions.wache = clamp(g.factions.wache + 6); g.factions.arbeiter = clamp(g.factions.arbeiter - 10); return 'Stiefel auf Kopfsteinpflaster. Die Versammlung löst sich auf.'; } },
      { label: 'Eine Rede halten', hint: 'Chance: Hoffnung +6', apply: (g) => { if (g.hope > 40 && g.rng.chance(0.65)) { g.hope = clamp(g.hope + 6); g.unmut = clamp(g.unmut - 4); return 'Sie hören zu. Am Ende applaudieren einige.'; } g.unmut = clamp(g.unmut + 4); return 'Pfiffe übertönen deine Worte.'; } },
    ],
  },
  {
    id: 'aetheritfund', title: 'Ein blaues Leuchten', art: 'ruinen', minDay: 12, once: true,
    text: 'Holzfäller berichten von einem bläulich glimmenden Stein in einer Senke. Die Ingenieure werden ganz aufgeregt.',
    options: [
      { label: 'Bergen lassen', hint: '+10 Aetherit, 2 Arbeiter riskieren', apply: (g) => { g.res.aetherit += 10; if (g.rng.chance(0.3)) { g.killPeople(2, 'Bergung'); return 'Das Aetherit ist geborgen. Zwei Männer kehren nicht zurück.'; } return 'Zehn Brocken reines Aetherit!'; } },
      { label: 'Der Gilde zur Forschung geben', hint: '+5 Aetherit, Gilde +8', apply: (g) => { g.res.aetherit += 5; g.factions.gilde = clamp(g.factions.gilde + 8); return 'Die Gilde dankt mit leuchtenden Augen.'; } },
    ],
  },
  {
    id: 'hochzeit', title: 'Eine Hochzeit', art: 'fest', minDay: 9,
    text: 'Zwei junge Kolonisten wollen heiraten. Sie bitten um ein kleines Fest.',
    options: [
      { label: 'Ein Fest ausrichten', hint: 'Nahrung -20, Hoffnung +6', apply: (g) => { g.res.nahrung = Math.max(0, g.res.nahrung - 20); g.hope = clamp(g.hope + 6); g.unmut = clamp(g.unmut - 3); return 'Für eine Nacht vergessen alle den Nebel.'; } },
      { label: 'Nur eine kurze Zeremonie', hint: 'Hoffnung +2', apply: (g) => { g.hope = clamp(g.hope + 2); return 'Ein schlichtes Ja vor dem Dampfkern.'; } },
    ],
  },
  {
    id: 'deserteure', title: 'Deserteure', art: 'wache', minDay: 14, when: (g) => g.factions.wache < 45,
    text: 'Drei Wachen wurden nachts beim Fluchtversuch gefasst. Das Wachkorps verlangt ein Exempel.',
    options: [
      { label: 'Exempel statuieren', hint: 'Wachkorps +10, Hoffnung -6, 3 Tote', apply: (g) => { g.killPeople(3, 'Hinrichtung'); g.factions.wache = clamp(g.factions.wache + 10); g.hope = clamp(g.hope - 3); return 'Drei Schüsse im Morgengrauen.'; } },
      { label: 'Begnadigen', hint: 'Hoffnung +3, Wachkorps -8', apply: (g) => { g.hope = clamp(g.hope + 3); g.factions.wache = clamp(g.factions.wache - 8); return 'Sie werden zum Steinbruch geschickt.'; } },
    ],
  },
  {
    id: 'erfinder', title: 'Der Erfinder', art: 'ingenieur', minDay: 10, once: true,
    text: 'Ein alter Uhrmacher präsentiert Pläne für ein besseres Ventil. Er braucht Material und Zeit.',
    options: [
      { label: 'Unterstützen', hint: 'Eisen -20, Forschung beschleunigt', enabled: (g) => g.res.eisen >= 20, apply: (g) => { g.res.eisen -= 20; g.researchProgress += 40; g.factions.gilde = clamp(g.factions.gilde + 5); return 'Das Ventil funktioniert! Die Forschung macht einen Sprung.'; } },
      { label: 'Ablehnen', hint: 'Nichts', apply: () => 'Er rollt seine Pläne enttäuscht zusammen.' },
    ],
  },
  {
    id: 'waisen', title: 'Die Waisen', art: 'kind', minDay: 16, once: true,
    text: 'Nach der letzten Welle sind elf Kinder ohne Eltern. Wer kümmert sich um sie?',
    options: [
      { label: 'Ein Waisenhaus einrichten', hint: 'Holz -40, Hoffnung +6', enabled: (g) => g.res.holz >= 40, apply: (g) => { g.res.holz -= 40; g.hope = clamp(g.hope + 6); return 'Die Kinder haben wieder ein Zuhause.'; } },
      { label: 'Auf Familien verteilen', hint: 'Unmut +3, Hoffnung +2', apply: (g) => { g.unmut = clamp(g.unmut + 3); g.hope = clamp(g.hope + 2); return 'Enge Hütten werden noch enger.'; } },
    ],
  },
  {
    id: 'luftschiff', title: 'Ein fremdes Luftschiff', art: 'luftschiff', minDay: 20, once: true,
    text: 'Ein zerschossenes Luftschiff treibt über die Kolonie. Signalflaggen: Wir brauchen Kohle zum Landen.',
    options: [
      { label: 'Kohle bereitstellen (40)', hint: 'Überlebende und Material', enabled: (g) => g.res.kohle >= 40, apply: (g) => { g.res.kohle -= 40; addPeople(g, 10, 2); g.res.bauteile += 15; return 'Zwölf Kaiserliche Marineleute und ihre Fracht landen sicher.'; } },
      { label: 'Sie weiterziehen lassen', hint: 'Hoffnung -3', apply: (g) => { g.hope = clamp(g.hope - 3); return 'Das Schiff verschwindet im Nebel.'; } },
    ],
  },
  {
    id: 'prediger', title: 'Ein wandernder Prediger', art: 'prediger', minDay: 12,
    text: 'Ein Mann in versengter Kutte predigt am Kern: Der Nebel sei die Strafe für den Hochmut der Maschinen.',
    options: [
      { label: 'Ihn predigen lassen', hint: 'Hoffnung +4, Gilde -5', apply: (g) => { g.hope = clamp(g.hope + 4); g.factions.gilde = clamp(g.factions.gilde - 5); return 'Mehr Menschen versammeln sich jeden Abend.'; } },
      { label: 'Ihn fortschicken', hint: 'Gilde +4, Hoffnung -2', apply: (g) => { g.factions.gilde = clamp(g.factions.gilde + 4); g.hope = clamp(g.hope - 2); return 'Er geht. Seine Worte bleiben.'; } },
    ],
  },
  {
    id: 'kranke_wache', title: 'Fieber im Wachkorps', art: 'wache', minDay: 18, when: (g) => g.units.length > 2,
    text: 'Ein Fieber geht in der Kaserne um. Die Wachen bitten um Medizin.',
    options: [
      { label: 'Medizin geben (15)', hint: 'Wachkorps +8', enabled: (g) => g.res.medizin >= 15, apply: (g) => { g.res.medizin -= 15; g.factions.wache = clamp(g.factions.wache + 8); return 'Das Fieber vergeht.'; } },
      { label: 'Sie sollen durchhalten', hint: 'Wachkorps -6, Einheiten geschwächt', apply: (g) => { for (const u of g.units) u.hp *= 0.7; g.factions.wache = clamp(g.factions.wache - 6); return 'Hustende Wachen auf den Mauern.'; } },
    ],
  },
  {
    id: 'nebelzeichen', title: 'Zeichen im Nebel', art: 'nebel', minDay: 25, once: true,
    text: 'Späher berichten von Pilzgeflecht, das sich zu riesigen Leibern verwebt. Etwas Großes wächst da draußen.',
    options: [
      { label: 'Die Wehr verstärken', hint: 'Stein -30, Wachkorps +5', apply: (g) => { g.res.stein = Math.max(0, g.res.stein - 30); g.factions.wache = clamp(g.factions.wache + 5); return 'Die Mauern werden höher.'; } },
      { label: 'Die Nachricht verschweigen', hint: 'Keine Panik – vorerst', apply: () => 'Du behältst es für dich.' },
    ],
  },
];

export interface PetitionDef {
  id: string; text: string; plea: string; days: number;
  when?: (g: Game) => boolean;
  baseline?: (g: Game) => number;
  done: (g: Game, base: number) => boolean;
}

export const PETITIONS: PetitionDef[] = [
  { id: 'lazarett', text: 'Ein Lazarett bauen', plea: 'Die Kranken liegen auf dem nackten Boden. Baut uns ein Lazarett – in drei Tagen.', days: 3, when: (g) => g.count('lazarett', false) === 0, done: (g) => g.count('lazarett') > 0 },
  { id: 'pub', text: 'Einen Pub eröffnen', plea: 'Nach der Schicht gibt es nichts als Kälte. Wir wollen einen Pub.', days: 3, when: (g) => g.count('pub', false) === 0, done: (g) => g.count('pub') > 0 },
  { id: 'dach', text: 'Allen ein Dach geben', plea: 'Familien schlafen unter freiem Himmel. Gebt jedem ein Dach – binnen zwei Tagen.', days: 2, when: (g) => g.homeless > 0, done: (g) => g.homeless === 0 },
  { id: 'vorrat', text: '300 Nahrung einlagern', plea: 'Wir haben Angst vor dem Winter. Füllt die Speicher mit 300 Nahrung.', days: 3, when: (g) => g.res.nahrung < 250, done: (g) => g.res.nahrung >= 300 },
  { id: 'kapelle', text: 'Eine Kapelle errichten', plea: 'Wir wollen einen Ort, an dem wir für die Toten beten können.', days: 4, when: (g) => g.count('kapelle', false) === 0, done: (g) => g.count('kapelle') > 0 },
  { id: 'tuerme', text: 'Zwei neue Türme bauen', plea: 'Die Nächte sind zu laut. Baut zwei neue Türme an der Mauer.', days: 3, baseline: (g) => g.buildings.filter(b => g.def(b).tower && b.built >= 1).length, done: (g, base) => g.buildings.filter(b => g.def(b).tower && b.built >= 1).length >= base + 2 },
  { id: 'gesund', text: 'Alle Kranken heilen', plea: 'Unsere Kinder husten. Heilt die Kranken, bevor die nächste Welle kommt.', days: 3, when: (g) => g.people.krank >= 3, done: (g) => g.people.krank < 1 },
  { id: 'kohle', text: '150 Kohle bevorraten', plea: 'Wenn der Kern erlischt, erfrieren wir. Lagert 150 Kohle ein.', days: 3, when: (g) => g.res.kohle < 120, done: (g) => g.res.kohle >= 150 },
];

export const LORE: Record<string, { title: string; kind: string; text: string }> = {
  tagebuch_ingenieur: { kind: 'Tagebuch', title: 'Tagebuch eines Kesselmeisters', text: '„14. Oktober 1891. Der Nebel kam aus Schacht IV. Erst dachten wir an Schlagwetter. Dann sahen wir die Kumpel wieder heraufsteigen – mit Augen wie Glühwürmchen.“' },
  zeitung_neuostend: { kind: 'Zeitungsausschnitt', title: 'Neu-Ostender Anzeiger, Sonderausgabe', text: '„KAISER BEFIEHLT EVAKUIERUNG. Alle Luftschiffe der Reichsmarine fliegen die Hauptstadt an. Bürger werden gebeten, Ruhe zu bewahren und nur ein Gepäckstück mitzuführen.“' },
  blaupause_kern: { kind: 'Blaupause', title: 'Dampfkern Modell Aurelia III', text: 'Ein zerlegbarer Kessel für Expeditionen, dreifach genietet. Am Rand notiert: „Hitze über 300 Grad – das Pilzgeflecht stirbt ab. Warum hat das niemand dem Ministerium gesagt?“' },
  brief_kaiser: { kind: 'Brief', title: 'Versiegelter Befehl', text: '„Sollte die Hauptstadt fallen, ist in der Ödmark eine Zuflucht zu errichten. Die Krone erwartet Meldung nach achtzig Tagen. – Wilhelm Aurelius IV.“ Das Siegel ist gebrochen.' },
  tagebuch_kind: { kind: 'Tagebuch', title: 'Heft eines Mädchens', text: '„Papa sagt, der Nebel mag kein Licht. Deshalb lasse ich die Laterne an. Heute habe ich draußen jemanden singen gehört. Es klang wie Mama.“' },
  funk_kolonie: { kind: 'Funkprotokoll', title: 'Letzte Meldung von Fort Brand', text: '„... Mauer Nord hält, Mauer Ost ... sie kommen über ... Spucker auf den Dächern ... wiederhole, Spucker auf den Dä–“ Rauschen.' },
  bericht_nebel: { kind: 'Bericht', title: 'Gutachten der Akademie', text: 'Der Grüne Nebel ist kein Gas, sondern ein Sporenschleier. Die Befallenen tragen ein Geflecht, das sich zu größeren Körpern verbinden kann. Gegenmittel: Hitze, Licht, Feuer.' },
  blaupause_tesla: { kind: 'Blaupause', title: 'Spule nach Tesla', text: 'Eine Spule aus Aetherit-Draht, die Blitze von Leib zu Leib springen lässt. Bemerkung des Zeichners: „Feuchte Pilzkörper leiten hervorragend.“' },
};
