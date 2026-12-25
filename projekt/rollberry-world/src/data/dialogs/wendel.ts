import type { Condition, DialogDef, DialogOption } from '../types';
import { stat, talent, xp } from './hurdles';

/**
 * Wendel Mahlstein – Müller, verheiratet mit Tilda. Wortkarg, mehlbestäubt,
 * kennt den Silberlauf wie kein Zweiter und misstraut allem, was er nicht reparieren kann.
 *
 * Eigene Flags: wendel.bounty_paid (Kopfgeld für die Spinnen im Stollen ausgezahlt), wendel.millstone (Mühlstein verräumt).
 * Liest: met.wendel, q_mead, berthold.angry, amulet.temple, vex.departed, bounty.read, mine.webs_burned,
 * {race}, {background}, {cursed}.
 * Mühlstein: [Kraft 4] oder [Steinkunde] (6 Gold, einmalig); Kopfgeld 20 Gold, sobald die Spinnennetze im Stollen
 * verbrannt sind („Krabbelzeug im alten Stollen“); Volksheld darf ans Mahlwerk.
 */

const MEAD_DONE: Condition = { quest: 'q_mead', status: 'completed' };
const MEAD_SOLD: Condition = { any: [{ quest: 'q_mead', status: 'failed' }, { flag: 'berthold.angry' }] };

const BYE = (): DialogOption => ({ text: 'Ich lass dich in Ruhe. Mach’s gut, Wendel.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Etwas anderes.', goto: 'hub' });

/** bei der Arbeit vor der Mühle (Version 2.24: Begrüßungen hängen am Ort, nicht an der Uhrzeit) */
const AT_MILL: Condition = { npcAt: 'mill.work' };
/** an der Mühle, auch in der Mittagspause auf dem Klotz davor */
const AT_MILLSITE: Condition = { npcAt: 'mill.*' };

const hub = (): DialogOption[] => [
  { text: 'Erzähl mir von deiner Mühle.', goto: 'mill' },
  { text: 'Du kennst den Silberlauf gut, oder?', goto: 'river' },
  { text: 'Erzähl mir von Tilda.', conditions: [{ flag: 'met.tilda' }], goto: 'tilda' },
  { text: 'Du trinkst abends mit Thorgrim und Jasper?', conditions: [{ flag: 'met.thorgrim' }, { flag: 'met.jasper' }], goto: 'friends' },
  { text: 'Was hältst du von den Lichtern an der Warte?', goto: 'lights' },
  {
    text: 'Die Spinnennetze im alten Stollen sind verbrannt.',
    once: true,
    conditions: [{ flag: 'mine.webs_burned' }, { notFlag: 'wendel.bounty_paid' }],
    effects: [
      { type: 'giveGold', amount: 20 },
      { type: 'setFlag', flag: 'wendel.bounty_paid' },
    ],
    goto: 'bounty_paid',
  },
  {
    text: 'Du zahlst ein Kopfgeld für Spinnen?',
    conditions: [{ flag: 'bounty.read' }, { notFlag: 'mine.webs_burned' }],
    goto: 'bounty_why',
  },
  {
    text: 'Man sagt, ich hätte mal für Leute wie dich eingestanden.',
    conditions: [{ background: 'folk_hero' }, { notVisited: 'dlg.wendel.folk_hero' }],
    goto: 'folk_hero',
  },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.wendel',
  npc: 'wendel',
  entries: [
    { when: [{ any: [{ notFlag: 'met.wendel' }, { notVisited: 'dlg.wendel.intro' }] }], node: 'intro' },
    { when: [{ cursed: true }], node: 'start' },
    { when: [MEAD_DONE, { notVisited: 'dlg.wendel.react_mead_done' }], node: 'react_mead_done' },
    { when: [MEAD_SOLD, { notVisited: 'dlg.wendel.react_mead_sold' }], node: 'react_mead_sold' },
    { when: [{ flag: 'amulet.temple' }, { notVisited: 'dlg.wendel.react_temple' }], node: 'react_temple' },
    { when: [{ flag: 'vex.departed' }, { notVisited: 'dlg.wendel.react_vex_gone' }], node: 'react_vex_gone' },
    { node: 'start' },
  ],
  nodes: {
    // ───────── Begrüßungen ─────────
    intro: {
      text: [
        { when: [{ cursed: true }], text: 'Mhm. … Du siehst krank aus. Wendel, Müller. Geh zur Priesterin.' },
        {
          when: [{ race: 'gnome' }, AT_MILL],
          text: '{Ein Gnom|Eine Gnomin}. … Fass nichts an. Oswin hat sich mal „nur kurz“ mein Mahlwerk angesehen. Drei Tage Stillstand. … Wendel. Müller.',
        },
        {
          when: [{ race: 'dwarf' }],
          text: 'Zwergenvolk. Gut. Ihr baut Dinge, die halten. … Wendel. Müller.',
        },
        { when: [AT_MILL], text: 'Mhm. … Wendel. Müller. … Nicht ans Mahlwerk.' },
        { text: 'Mhm. … Wendel. Müller.' },
      ],
      options: hub(),
    },
    start: {
      text: [
        {
          when: [{ cursed: true }],
          text: 'Du siehst schlecht aus, {player}. … Geh zur Priesterin. Sowas kann ich nicht reparieren.',
        },
        { when: [{ npcAt: 'tavern.seat2' }, { withNpcs: ['thorgrim'] }], text: 'Setz dich. Oder nicht. … Thorgrim schweigt heute besonders laut.' },
        { when: [{ npcAt: 'tavern.seat2' }], text: 'Setz dich. Oder nicht.' },
        { when: [{ npcAt: 'mill.rest' }], text: 'Mittag. Tilda hat Suppe mitgegeben. … Red ruhig. Ich hör zu.' },
        { when: [AT_MILL], text: 'Wasser steht gut heute. Rad läuft. … Was willst du, {player}?' },
        { when: [{ flag: 'tavern.regular' }], text: 'Mhm. {player}. … Berthold sagt, du bist jetzt Stammgast. Gut.' },
        { text: 'Mhm. {player}.' },
      ],
      options: hub(),
    },
    hub: {
      text: [
        { when: [{ visited: 'dlg.wendel.mill_no2' }], text: 'Mhm. … Noch was? Nicht das Mahlwerk.' },
        { text: 'Mhm. … Noch was?' },
      ],
      options: hub(),
    },

    // ───────── Einmalige Reaktionen ─────────
    react_mead_done: {
      mood: 'happy',
      text: 'Berthold hat wieder Met. Hat eine Runde ausgegeben. … War gut. Danke.',
      options: hub(),
    },
    react_mead_sold: {
      mood: 'sad',
      text: 'Hab gehört, was mit Idas Met war. … Tilda hat’s mir erzählt. Lange. … Mhm.',
      options: hub(),
    },
    react_temple: {
      mood: 'thinking',
      text: 'Der Fluss ist ruhiger, seit die Lichter weg sind. Merk ich am Rad. … Frag nicht, wie. Ist so.',
      options: hub(),
    },
    react_vex_gone: {
      text: 'Die Gelehrte ist weg. Gut. … Hat zu viel über den Fluss gefragt. Ob er je rückwärts fließt. Unsinn.',
      options: hub(),
    },

    // ───────── Mühle ─────────
    mill: {
      mood: 'thinking',
      text: [
        {
          when: [AT_MILLSITE, { notFlag: 'wendel.millstone' }],
          text: 'Wasserrad, Welle, Kammrad, Mahlgang. Läuft seit meinem Großvater. … Ich hör, wenn was nicht stimmt, bevor’s kaputtgeht. Nur der alte Mühlstein muss noch weg. Liegt hinterm Haus im Weg. Schwer.',
        },
        { text: 'Wasserrad, Welle, Kammrad, Mahlgang. Läuft seit meinem Großvater. … Ich hör, wenn was nicht stimmt, bevor’s kaputtgeht.' },
      ],
      options: [
        { text: 'Darf ich mir das Mahlwerk mal ansehen?', goto: 'mill_no' },
        { text: 'Kann ich dir bei irgendwas helfen?', goto: 'mill_help' },
        {
          text: 'Soll ich mit dem alten Mühlstein anpacken?',
          once: true,
          conditions: [{ notFlag: 'wendel.millstone' }, AT_MILLSITE],
          requires: [stat('kraft', 4)],
          effects: [
            { type: 'giveGold', amount: 6 },
            { type: 'setFlag', flag: 'wendel.millstone' },
            xp('Wendels Mühlstein verräumt'),
          ],
          goto: 'millstone_ok',
        },
        {
          text: 'Den Mühlstein kantet man, man hebt ihn nicht. Lass mich mal.',
          once: true,
          conditions: [{ notFlag: 'wendel.millstone' }, AT_MILLSITE],
          requires: [talent('steinkunde')],
          effects: [
            { type: 'giveGold', amount: 6 },
            { type: 'setFlag', flag: 'wendel.millstone' },
            xp('Wendels Mühlstein verräumt'),
          ],
          goto: 'millstone_rolled',
        },
        BACK(),
        BYE(),
      ],
    },
    millstone_ok: {
      text: 'Mhm. … Hebst gut. Gerade Rücken, Kraft aus den Beinen. … Der muss in den Schuppen, seit drei Jahren. Hier. Lohn für einen Tag.',
      options: [{ text: 'Gern geschehen, Wendel.', goto: 'hub' }, BYE()],
    },
    millstone_rolled: {
      text: 'Mhm. … Gekantet. Gerollt. Nicht gehoben. … Hab ich drei Jahre falsch gemacht. Hier. Lohn für einen Tag. … Sag’s nicht Tilda.',
      options: [{ text: 'Kein Wort, Wendel.', goto: 'hub' }, BYE()],
    },
    bounty_why: {
      mood: 'worried',
      text: 'Mhm. … Seit dem Frühjahr hängen Netze im Mehlboden. Spinnen. So groß wie Tildas Hand. Jasper sagt, sie kommen vom alten Stollen runter, aus der Seitenhöhle mit den großen Netzen. … Brenn die Netze weg, dann bleiben sie in ihrem Loch. Spinnen mögen kein Feuer. Zwanzig Gold.',
      options: [BACK(), BYE()],
    },
    bounty_paid: {
      mood: 'happy',
      text: 'Mhm. … Heute Morgen keine Netze im Mehl. Gestern auch nicht. Die Viecher bleiben jetzt in ihrem Loch. … Hier. Zwanzig. Gut verdient.',
      options: [{ text: 'Danke, Wendel.', goto: 'hub' }, BYE()],
    },
    folk_hero: {
      mood: 'happy',
      text: 'Mhm. … Hab von dir gehört. Die Fuhrleute singen. Schlecht, aber laut. … Du hast für Leute wie uns was getan. … Komm. Ich zeig dir das Mahlwerk.',
      options: [{ text: 'Das Mahlwerk? Wirklich?', goto: 'mahlwerk' }, BACK(), BYE()],
    },
    mahlwerk: {
      text: 'Wasserrad. Welle. Kammrad. Stockgetriebe. Mahlgang. … Hör. Das Summen. Wenn’s so klingt, ist alles gut. … Das war’s. Nicht anfassen.',
      options: [{ text: 'Danke, Wendel. Das war eine Ehre.', goto: 'hub' }, BYE()],
    },
    mill_no: {
      mood: 'angry',
      text: 'Nein.',
      options: [{ text: 'Nicht einmal ganz kurz?', goto: 'mill_no2' }, { text: 'Schon gut, schon gut.', goto: 'hub' }, BYE()],
    },
    mill_no2: {
      text: '… Nein.',
      options: [{ text: 'Verstanden. Etwas anderes.', goto: 'hub' }, BYE()],
    },
    mill_help: {
      text: [
        { when: [AT_MILLSITE], text: 'Mhm. Nein. … Aber da drüben bei den Mehlsäcken liegt ein altes Seil. Nimm’s, wenn du’s brauchst. Hab neue.' },
        { text: 'Mhm. Nein. … Aber bei den Mehlsäcken vor der Mühle liegt ein altes Seil. Nimm’s, wenn du’s brauchst. Hab neue.' },
      ],
      options: [{ text: 'Danke, Wendel.', goto: 'hub' }, BYE()],
    },

    // ───────── Fluss (Hinweise: angespülte Kiste, Runensteine) ─────────
    river: {
      text: 'Kommt von Norden, aus dem Dämmerwald. Fließt an der Mühle vorbei, unter der Brücke durch, an Jaspers Hütte vorbei nach Süden. Im Frühjahr steigt er. … Letztes Hochwasser hat allerlei angespült.',
      options: [
        { text: 'Angespült? Was denn?', goto: 'river_flood' },
        { text: 'Hat der Fluss etwas mit der Alten Warte zu tun?', goto: 'river_ruin' },
        BACK(),
        BYE(),
      ],
    },
    river_flood: {
      text: 'Holz. Netze. Eine Kiste, ein Stück südlich von Jaspers Hütte, am Ufer. Jasper sagt, da sind Eisenbarren drin. … Jasper sagt viel. Aber das stimmt.',
      options: [BACK(), BYE()],
    },
    river_ruin: {
      text: [
        {
          when: [{ flag: 'ruin.seal_open' }],
          text: 'Die Alten sagen, die Warte hält das Tal. Mond, Fluss, Eiche – drei Steine da oben, sagt Jasper. … Hast sie ja selbst geweckt, hört man. Mhm.',
        },
        {
          text: 'Die Alten sagen, die Warte hält das Tal. Drei Steine stehen da oben, sagt Jasper: Mond, Fluss, Eiche. … Seit den Lichtern ist das Wasser nachts kälter. Hab’s gemessen. Mit der Hand.',
        },
      ],
      options: [BACK(), BYE()],
    },

    // ───────── Tilda ─────────
    tilda: {
      mood: 'happy',
      text: 'Mhm. … Die Beste. … Sag ihr nicht, dass ich das gesagt hab. Sonst redet sie eine Woche drüber.',
      options: [{ text: 'Sie sagt, du hast mit einem Mehlsack um sie angehalten.', goto: 'tilda_flour' }, BACK(), BYE()],
    },
    tilda_flour: {
      text: 'Mhm. … Die Schleife war ihre Idee. Hinterher.',
      options: [BACK(), BYE()],
    },

    // ───────── Thorgrim & Jasper (Hinweis: Eisen) ─────────
    friends: {
      mood: 'neutral',
      text: 'Thorgrim schweigt. Ich schweig. Jasper redet für drei. Passt. … Thorgrim hat mein Rad beschlagen, vor dreißig Jahren. Hält immer noch.',
      options: [
        { text: 'Stimmen Jaspers Geschichten eigentlich?', goto: 'friends_jasper' },
        { text: 'Weißt du, wo ich Eisen finde?', goto: 'friends_iron' },
        BACK(),
        BYE(),
      ],
    },
    friends_jasper: {
      text: 'Die Hälfte. Welche, weiß keiner. … Ich glaub, er auch nicht.',
      options: [BACK(), BYE()],
    },
    friends_iron: {
      text: 'Thorgrim lässt Barren hinter der Schmiede liegen, beim Schrott. Sagt, damit sie „atmen“. Unsinn. … Aber sie liegen da.',
      options: [BACK(), BYE()],
    },

    // ───────── Lichter ─────────
    lights: {
      mood: 'worried',
      text: [
        { when: [{ flag: 'amulet.temple' }], text: 'Weg. Gut. … Was ich nicht reparieren kann, soll wenigstens aus sein.' },
        {
          text: 'Kann ich nicht reparieren. Gefällt mir nicht. … Rhogar läuft jetzt nachts Runden. Gut so. Und Tilda schließt die Fensterläden. Macht sie sonst nie.',
        },
      ],
      options: [BACK(), BYE()],
    },
  },
};
