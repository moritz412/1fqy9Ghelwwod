// Dialoge (Deutsch). Fiktive Figuren, alltägliches Berlinisch ohne Klischee-Übertreibung.
import type { DialogueDef } from '../core/dialogue';

export const DIALOGUES: Record<string, DialogueDef> = {
  hanne: {
    id: 'hanne', npc: 'hanne',
    entries: [
      { node: 'deliver', prio: 60, cond: { all: [{ 'flag.eq': ['quest.zeitung', 'active'] }, { 'item.has': ['zeitung'] }] } },
      { node: 'remind', prio: 50, cond: { 'flag.eq': ['quest.zeitung', 'active'] } },
      { node: 'first', prio: 40, cond: { not: { 'npc.met': 'hanne' } } },
      { node: 'offer', prio: 30, cond: { all: [{ not: { flag: 'quest.zeitung' } }, { 'relation.atLeast': ['hanne', 4] }] } },
      { node: 'greet', prio: 0 },
    ],
    nodes: {
      first: {
        text: 'Ach, Sie sind doch neu im Dritten! Kowalski, Hanne. Ich wohne unter Ihnen. Na, schon eingelebt?',
        choices: [
          { text: 'Ich bin noch dabei. Ganz schön was los hier auf der Kantstraße.', next: 'first_busy', effects: [{ 'relation.change': ['hanne', 2] }] },
          { text: 'Kennen Sie jemanden, der Arbeit zu vergeben hat?', next: 'first_job' },
          { text: 'Wer wohnt denn sonst so im Haus?', next: 'first_house', effects: [{ 'relation.change': ['hanne', 4] }, { 'memory.add': ['hanne', 'asked_about_house'] }] },
          { text: 'Ich muss los. Schönen Tag noch.', next: 'first_bye' },
        ],
      },
      first_busy: {
        text: 'Was los? Ach, das ist ruhig heute. Früher, als die Busse noch alle durch die Kant mussten … Aber gewöhnen Sie sich dran, man will dann nirgendwo anders mehr hin.',
        choices: [
          { text: 'Wo bekomme ich hier morgens am besten Frühstück?', next: 'tip_kiosk' },
          { text: 'Wer wohnt denn sonst so im Haus?', next: 'first_house', effects: [{ 'relation.change': ['hanne', 3] }, { 'memory.add': ['hanne', 'asked_about_house'] }] },
          { text: 'Danke, bis bald.', next: 'first_bye' },
        ],
      },
      first_job: {
        text: 'Arbeit? Fragen Sie mal den Murat, vorne im Kantkiosk. Der sucht immer jemanden, der mal Ware schleppt. Sagen Sie, die Kowalski schickt Sie.',
        effects: [{ 'flag.set': ['hint.job_murat'] }, { 'memory.add': ['hanne', 'asked_for_work'] }],
        choices: [
          { text: 'Mach ich. Danke!', next: 'first_bye', effects: [{ 'relation.change': ['hanne', 2] }] },
        ],
      },
      first_house: {
        text: 'Oh, da könnte ich Ihnen was erzählen. Unten die Bücherleute, drüben im Hotel kommen und gehen sie. Im Vierten wohnt ein Student, der spielt nachts Trompete. Und ich bin seit 1974 hier. Wenn was ist: zweiter Stock, einfach klingeln.',
        choices: [
          { text: 'Gut zu wissen. Wo bekomme ich hier Frühstück?', next: 'tip_kiosk' },
          { text: 'Seit 1974? Dann haben Sie ja einiges gesehen.', next: 'history', effects: [{ 'relation.change': ['hanne', 3] }] },
        ],
      },
      history: {
        text: 'Mauerfall, Euro, drei Hausverwaltungen und zwölf Mal die Fassade gestrichen, gefühlt. Der Ku\'damm war mal das Schaufenster des Westens, wissen Sie. Ich hab da genäht, für die feinen Damen. Ach. Gehen Sie mal, Sie haben bestimmt Hunger.',
        choices: [{ text: 'Wo bekomme ich hier Frühstück?', next: 'tip_kiosk' }],
      },
      tip_kiosk: {
        text: 'Gleich nebenan, beim Murat im Kantkiosk. Schrippen, Kaffee, Zeitung. Und er ist ehrlich, das ist heute ja selten.',
        effects: [{ 'flag.set': ['hint.kiosk'] }],
        choices: [{ text: 'Danke, Frau Kowalski!', next: 'first_bye', effects: [{ 'relation.change': ['hanne', 1] }] }],
      },
      first_bye: { text: 'Na dann, gute Nachbarschaft!', end: true },
      greet: {
        text: ['Ah, die Nachbarschaft! Alles gut bei Ihnen?', 'Na, wieder unterwegs? Passen Sie auf die Radfahrer auf, die fahren hier wie die Feuerwehr.', 'Schönes Wetter heute, oder? Na ja, für Berlin.'],
        choices: [
          { text: 'Alles bestens. Und bei Ihnen?', next: 'smalltalk', effects: [{ 'relation.change': ['hanne', 1] }] },
          { text: 'Ich muss weiter. Bis später!', next: 'bye' },
        ],
      },
      smalltalk: {
        text: ['Ach, die Knie. Aber sonst: man lebt. Der Murat hat übrigens wieder frische Schrippen.', 'Der Student im Vierten hat wieder Trompete geübt. Um halb zwölf! Ich sag nichts. Noch nicht.', 'Haben Sie gesehen, die wollen schon wieder an der Kantstraße bauen. Immer was.'],
        choices: [{ text: 'Dann bis bald, Frau Kowalski.', next: 'bye' }],
      },
      bye: { text: 'Tschüss, bis die Tage!', end: true },
      offer: {
        text: 'Sagen Sie mal, könnten Sie mir einen Gefallen tun? Meine Knie wollen heute nicht. Würden Sie mir beim Murat eine Zeitung mitbringen? Ich geb\'s Ihnen dann wieder.',
        choices: [
          { text: 'Klar, mach ich gern.', next: 'offer_yes', effects: [{ 'flag.set': ['quest.zeitung', 'active'] }, { 'objective.set': 'obj_zeitung' }, { 'relation.change': ['hanne', 2] }] },
          { text: 'Heute passt es leider nicht.', next: 'offer_no', effects: [{ 'flag.set': ['quest.zeitung', 'declined'] }, { 'relation.change': ['hanne', -1] }] },
        ],
      },
      offer_yes: { text: 'Sie sind ein Schatz. Die mit dem großen Lokalteil, bitte. Ich bin hier oder oben, klingeln Sie einfach.', end: true },
      offer_no: { text: 'Na, ist ja kein Ding. Ein andermal.', end: true },
      remind: {
        text: 'Und, hat der Murat noch eine Zeitung für mich?',
        choices: [{ text: 'Bin gleich unterwegs.', next: 'bye' }],
      },
      deliver: {
        text: 'Ach, die Zeitung! Wunderbar. Hier, das Geld, und noch was für die Mühe. Sie sind ein Goldstück.',
        effects: [{ 'item.remove': ['zeitung'] }, { 'money.transfer': ['npc.hanne', 'player.cash', 500, 'Frau Kowalski: Zeitung + Trinkgeld'] }, { 'flag.set': ['quest.zeitung', 'done'] }, { 'relation.change': ['hanne', 10] }, { 'memory.add': ['hanne', 'brought_newspaper', 3] }, { 'objective.set': 'obj_explore' }],
        next: 'deliver_after',
      },
      deliver_after: {
        text: 'Wissen Sie was? Wenn Sie mal was über die Gegend wissen wollen, fragen Sie mich. Ich kenn hier jeden Hinterhof.',
        end: true,
      },
    },
  },

  hanne_intercom: {
    id: 'hanne_intercom', npc: 'hanne',
    entries: [
      { node: 'deliver', prio: 60, cond: { all: [{ 'flag.eq': ['quest.zeitung', 'active'] }, { 'item.has': ['zeitung'] }] } },
      { node: 'late', prio: 20, cond: { 'time.between': ['22:00', '07:00'] } },
      { node: 'known', prio: 10, cond: { 'npc.met': 'hanne' } },
      { node: 'stranger', prio: 0 },
    ],
    nodes: {
      deliver: {
        text: '(Gegensprechanlage) Ja? Ach, Sie sind\'s mit der Zeitung! Ich komm runter … So, hier. Danke Ihnen, und das ist für die Mühe.',
        effects: [{ 'item.remove': ['zeitung'] }, { 'money.transfer': ['npc.hanne', 'player.cash', 500, 'Frau Kowalski: Zeitung + Trinkgeld'] }, { 'flag.set': ['quest.zeitung', 'done'] }, { 'relation.change': ['hanne', 10] }, { 'memory.add': ['hanne', 'brought_newspaper', 3] }, { 'objective.set': 'obj_explore' }],
        end: true,
      },
      late: { text: '(Gegensprechanlage, verschlafen) Wer ist denn da, um diese Zeit? … Ach, Sie. Morgen, ja? Gute Nacht.', effects: [{ 'relation.change': ['hanne', -1] }], end: true },
      known: { text: '(Gegensprechanlage) Kowalski? … Ach, Sie! Brauchen Sie was? Nee? Na dann, schönen Abend noch!', end: true },
      stranger: { text: '(Gegensprechanlage) Ja bitte? … Hallo? Ich kauf nichts!', end: true },
    },
  },

  murat: {
    id: 'murat', npc: 'murat',
    entries: [
      { node: 'zeitung', prio: 60, cond: { all: [{ 'flag.eq': ['quest.zeitung', 'active'] }, { not: { 'item.has': ['zeitung'] } }] } },
      { node: 'shift', prio: 80, cond: { all: [{ flag: 'job.murat_accepted' }, { 'time.between': ['06:45', '07:16'] }, { not: { 'flag.today': 'job.shift' } }] } },
      { node: 'shift_late', prio: 79, cond: { all: [{ flag: 'job.murat_accepted' }, { 'time.between': ['07:16', '10:00'] }, { not: { 'flag.today': 'job.shift' } }] } },
      { node: 'job', prio: 50, cond: { all: [{ flag: 'hint.job_murat' }, { not: { flag: 'job.murat_offered' } }] } },
      { node: 'first', prio: 40, cond: { not: { 'npc.met': 'murat' } } },
      { node: 'regular', prio: 20, cond: { 'npc.remembers': ['murat', 'bought_something'] } },
      { node: 'greet', prio: 0 },
    ],
    nodes: {
      first: {
        text: 'Moin. Neu hier? Hab dich noch nie gesehen, und ich seh hier alle.',
        choices: [
          { text: 'Bin gerade in die 103 gezogen. Ich hätte gern Frühstück.', next: 'shop_intro', effects: [{ 'relation.change': ['murat', 2] }] },
          { text: 'Nur mal gucken.', next: 'look' },
        ],
      },
      look: { text: 'Gucken kost nix. Kaufen schon. Sag Bescheid.', choices: [{ text: 'Ich nehm doch was.', next: 'shop' }, { text: 'Tschüss.', next: 'bye' }] },
      shop_intro: { text: 'Die 103? Dann kennst du bestimmt schon die Kowalski. Grüß sie. Was darf\'s sein?', next: 'shop' },
      greet: {
        text: ['Na? Was brauchst du?', 'Moin. Kaffee ist frisch.', 'Ah, Nachbarschaft. Was darf\'s sein?'],
        choices: [{ text: 'Ich schau mal, was du da hast.', next: 'shop' }, { text: 'Wie läuft\'s?', next: 'talk' }, { text: 'Nichts, danke.', next: 'bye' }],
      },
      regular: {
        text: ['Wieder da? Das Übliche?', 'Na, Stammkundschaft! Was darf\'s heute sein?'],
        effects: [{ 'relation.change': ['murat', 1] }],
        choices: [{ text: 'Zeig mal, was du hast.', next: 'shop' }, { text: 'Wie läuft\'s?', next: 'talk' }, { text: 'Heute nichts.', next: 'bye' }],
      },
      talk: {
        text: ['Läuft. Morgens Kaffee, mittags Stullen, abends Bier. Dazwischen Touristen, die nach dem Ku\'damm fragen. Der ist da runter, übrigens. Fünf Minuten.', 'Seit die Radspur da ist, parkt keiner mehr vor der Tür. Die Lieferanten fluchen, ich fluch mit. Aber die Luft ist besser, ehrlich gesagt.', 'Nachts ist hier mehr los, als man denkt. Taxis, Leute vom Savignyplatz, Hotelgäste. Ich mach um elf zu, da reicht\'s mir dann.'],
        choices: [{ text: 'Dann zeig mal das Sortiment.', next: 'shop' }, { text: 'Bis dann.', next: 'bye' }],
      },
      shop: { text: 'Bitte schön. Bar oder Karte, alles gut.', shop: 'kiosk', next: 'after_shop' },
      after_shop: { text: ['Danke dir. Schönen Tag noch!', 'Merci. Bis morgen!', 'Danke. Und nicht alles auf einmal essen.'], end: true },
      bye: { text: 'Mach\'s gut.', end: true },
      zeitung: {
        text: 'Für die Kowalski, oder? Die mit dem großen Lokalteil, ich weiß schon. Hier, nimm. Zahlt sie eh jedes Mal mit Kleingeld.',
        effects: [{ 'item.add': ['zeitung'] }, { 'memory.add': ['murat', 'errand_for_hanne'] }],
        choices: [{ text: 'Danke! Brauch ich sonst noch was?', next: 'shop' }, { text: 'Danke, bis dann.', next: 'bye' }],
      },
      job: {
        text: 'Die Kowalski schickt dich? Hm. Morgen früh kommt Ware, drei Paletten Getränke, und mein Neffe hat sich wieder krankgemeldet. Wenn du um sieben da bist: zwanzig Euro und ein Kaffee.',
        effects: [{ 'flag.set': ['job.murat_offered'] }],
        choices: [
          { text: 'Abgemacht, ich bin da.', next: 'job_yes', effects: [{ 'flag.set': ['job.murat_accepted'] }, { 'relation.change': ['murat', 5] }, { 'memory.add': ['murat', 'accepted_job', 2] }] },
          { text: 'Ich überleg\'s mir.', next: 'job_maybe' },
        ],
      },
      job_yes: { text: 'Sehr gut. Sieben Uhr, nicht viertel nach. Und wenn\'s klappt, kannst du jeden Morgen kommen. Jetzt: brauchst du was?', effects: [{ 'objective.set': 'obj_shift' }], next: 'shop' },
      shift: {
        text: ['Pünktlich! Gefällt mir. Erst die Ware, dann die Kundschaft. Die Preise stehen auf dem Zettel an der Kasse.', 'Moin, Kollege. Gleiches Spiel wie immer: Ware rein, dann kassieren.'],
        choices: [
          { text: 'Los geht\'s.', effects: [{ 'flag.today': 'job.shift' }, { 'flag.set': ['job.shift_go', true] }, { 'item.add': ['kaffee'] }], next: 'shift_go' },
          { text: 'Heute nicht, sorry.', effects: [{ 'flag.today': 'job.shift' }, { 'relation.change': ['murat', -3] }, { 'memory.add': ['murat', 'skipped_shift'] }], next: 'shift_skip' },
        ],
      },
      shift_late: {
        text: 'Sieben Uhr hab ich gesagt. Die Paletten stehen seit einer Stunde vor der Tür. Na komm, fang an.',
        effects: [{ 'relation.change': ['murat', -2] }, { 'memory.add': ['murat', 'came_late'] }],
        choices: [
          { text: 'Tut mir leid. Los geht\'s.', effects: [{ 'flag.today': 'job.shift' }, { 'flag.set': ['job.shift_go', true] }], next: 'shift_go' },
          { text: 'Heute nicht.', effects: [{ 'flag.today': 'job.shift' }, { 'relation.change': ['murat', -3] }, { 'memory.add': ['murat', 'skipped_shift'] }], next: 'shift_skip' },
        ],
      },
      shift_go: { text: 'Hier, dein Kaffee. Und jetzt ran.', end: true },
      shift_skip: { text: 'Dann mach ich\'s eben allein. Wie immer.', end: true },
      job_maybe: { text: 'Überleg nicht zu lange. Willst du was kaufen?', choices: [{ text: 'Ja, zeig mal.', next: 'shop' }, { text: 'Nein, danke.', next: 'bye' }] },
    },
  },
};

export const SHOPS: Record<string, { name: string; seller: string; account: string; items: string[] }> = {
  kiosk: { name: 'Kantkiosk', seller: 'murat', account: 'business.kantkiosk', items: ['schrippe', 'kaffee', 'stulle', 'mate', 'wasser', 'zeitung', 'blumen'] },
};

export const OBJECTIVES: Record<string, string> = {
  obj_breakfast: 'Hol dir Frühstück im Kantkiosk nebenan.',
  obj_zeitung: 'Bring Frau Kowalski eine Zeitung aus dem Kantkiosk.',
  obj_shift: 'Morgen ab 6:45 Uhr: Aushilfsschicht im Kantkiosk (Murat).',
  obj_explore: 'Erkunde die Gegend: Savignyplatz, Ku\'damm, Breitscheidplatz.',
};

/** Kurze Zurufe der Passanten (Stufe C). */
export const BARKS = {
  day: ['Tschuldigung!', 'Morgen.', 'Vorsicht, Fahrrad!', 'Na?', 'Guck doch mal, wo du hinläufst.', 'Hallo.'],
  night: ['N\'Abend.', 'Weißt du, wo hier noch was offen hat?', 'Schönen Abend noch.', 'Ey, langsam!'],
};
