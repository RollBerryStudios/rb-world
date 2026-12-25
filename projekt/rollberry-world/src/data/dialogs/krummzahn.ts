import type { DialogDef, DialogOption, Effect } from '../types';
import { gold, klass, race, stat, talent } from './hurdles';

/**
 * Krummzahn – Goblinboss im alten Silberstollen. Kein NPC: Unterhandlung beim Betreten der Halle
 * (enc.mine_boss.parley), Sprechername kommt aus der Gruppe. Spricht von sich in der dritten Person.
 *
 * Wege (docs/SPEC_WELT.md §6) – jeder gelingt sicher, es gibt keinen Misserfolg:
 * [Einschüchtern], [Täuschen] („Die Armee des Grafen kommt“), [Kraft 5] (Armdrücken – Goblin-Ehre),
 * [Barde] (Spottlied), [Ork]/[Drachengeborene] (Respekt) → goblins.parley_fled;
 * [Überreden] + 30 Gold Tribut oder 60 Gold ohne Talent → goblins.parley_paid.
 * Fehlt alles, bleibt nur Gold oder der Rückzug – „(Langsam zurückweichen)“ steht in jedem Knoten.
 * Jeder Erfolg löst die Gruppe friedlich (resolveGroup 'parley', EP aus der Gruppe) und gibt den Käfigschlüssel;
 * die übrigen Goblin-Gruppen verschwinden über ihre `when`-Bedingungen (goblins.parley_*).
 */
const D = 'dlg.krummzahn';
const ENC = 'enc.mine_boss';

const peace = (flag: 'goblins.parley_fled' | 'goblins.parley_paid', ...extra: Effect[]): Effect[] => [
  ...extra,
  { type: 'resolveGroup', encounter: ENC, how: 'parley' },
  { type: 'giveItem', item: 'cage_key' },
  { type: 'setFlag', flag },
];

/** Solange die Bande noch nicht abgezogen ist (jede Lösung gilt nur einmal) */
const OPEN = [{ notFlag: 'goblins.parley_fled' }, { notFlag: 'goblins.parley_paid' }];

/** Rückzug – jederzeit möglich, Krummzahn lässt dich gehen (ansprechbar, wenn du wiederkommst) */
const RETREAT: DialogOption = { text: '(Langsam zurückweichen)' };

const OPTIONS: DialogOption[] = [
  {
    text: 'Pack deine Bande und verschwinde. Heute noch.',
    conditions: OPEN,
    requires: [talent('einschuechtern')],
    effects: peace('goblins.parley_fled'),
    goto: 'fled',
  },
  {
    text: 'Die Armee des Grafen ist unterwegs. Mit Armbrüsten.',
    conditions: OPEN,
    requires: [talent('taeuschen')],
    effects: peace('goblins.parley_fled'),
    goto: 'fled_lie',
  },
  {
    text: 'Dreißig Gold, und ihr zieht über die Berge ab.',
    conditions: OPEN,
    requires: [talent('ueberreden'), gold(30)],
    effects: peace('goblins.parley_paid', { type: 'takeGold', amount: 30 }),
    goto: 'paid',
  },
  {
    text: 'Sechzig Gold. Nimm sie und geh. (60 Gold)',
    conditions: OPEN,
    requires: [gold(60)],
    effects: peace('goblins.parley_paid', { type: 'takeGold', amount: 60 }),
    goto: 'paid_full',
  },
  { text: 'Armdrücken. Gewinne ich, zieht ihr ab.', requires: [stat('kraft', 5)], goto: 'armwrestle' },
  { text: '(Ein Spottlied auf Krummzahn anstimmen)', requires: [klass('bard')], goto: 'mock_song' },
  { text: 'Sieh mich an, Kleiner. Willst du das wirklich?', requires: [race('orc', 'dragonborn')], goto: 'respect' },
  { text: 'Ich kenne deinen Befehl: „Alles ins Silberloch.“', conditions: [{ hasItem: 'goblin_orders' }, { notVisited: `${D}.orders` }], goto: 'orders' },
  { text: 'Was willst du mit dem Gefangenen?', conditions: [{ notFlag: 'till.freed' }, { notVisited: `${D}.prisoner` }], goto: 'prisoner' },
  { text: 'Was müsste ich tun, damit ihr abzieht?', conditions: [{ notVisited: `${D}.terms` }], goto: 'terms' },
  RETREAT,
];

export const dialog: DialogDef = {
  id: D,
  npc: 'krummzahn',
  entries: [
    { when: [{ visited: `${D}.start` }], node: 'again' },
    { node: 'start' },
  ],
  nodes: {
    start: {
      mood: 'angry',
      text: [
        {
          when: [{ flag: 'till.freed' }],
          text: 'Halt, Langbein! DU hast Krummzahns Zähler mitgenommen! Weißt du, wie schwer gute Zähler zu finden sind? Krummzahn ist SEHR böse. Aber Krummzahn ist auch … neugierig. Warum kommst du? Rede, bevor Schattenfang dich frisst!',
        },
        {
          when: [{ flag: 'goblins.camp_cleared' }],
          text: 'DU! Du hast Krummzahns Jungs im Wald so erschreckt, dass sie bis hierher gerannt sind! Mit nassen Hosen! Krummzahn sollte dich sofort … Schattenfang, SITZ! … Erst reden. Krummzahn will wissen, warum Langbeine immer alles durcheinanderbringen.',
        },
        {
          when: [{ race: 'orc' }],
          text: 'Ein Grünhaut-Riese! In Krummzahns Halle! Krummzahn hat keine Angst vor Orks. Fast keine. Schattenfang, bleib hier, bei Krummzahn. Ganz nah. … Was willst du, Großer?',
        },
        {
          when: [{ race: 'dragonborn' }],
          text: 'Ein … ein Echsenriese? Mit Schuppen und allem? Schattenfang, KNURREN! Lauter! … Krummzahn ist nicht beeindruckt. Krummzahn zittert nur, weil es kalt ist. Was willst du?',
        },
        {
          text: 'Stopp! Keinen Schritt weiter, Langbein! Das ist Krummzahns Halle, Krummzahns Silber, Krummzahns Thron! Schattenfang hat seit gestern nichts gefressen. Also: Warum bist du hier – und warum sollte Krummzahn dich nicht gleich verjagen lassen?',
        },
      ],
      options: OPTIONS,
    },
    again: {
      mood: 'smug',
      text: 'Du schon wieder, Langbein. Krummzahn hat gewartet. Na ja – Krummzahn hat geschlafen. Aber mit einem Auge! Also: Diesmal mit Gold? Oder mit Mut?',
      options: OPTIONS,
    },
    terms: {
      mood: 'thinking',
      text: 'Abziehen? Krummzahn? Hm. Krummzahn geht, wenn Krummzahn Angst hat. Oder wenn Krummzahn reich ist. Oder wenn einer Krummzahn beim Armdrücken schlägt – das ist Goblin-Ehre, da kann Krummzahn nichts machen. Sechzig Gold wären auch eine Ehre. Eine glänzende.',
      options: OPTIONS,
    },
    orders: {
      mood: 'angry',
      text: 'Du liest Krummzahns Briefe?! Das ist … das ist UNHÖFLICH! … Ja. Silberloch. Alles hierher. Krummzahn plant großes Ding: Erst Karren, dann Dorf, dann Brücke. Dann ist Krummzahn König vom Tal. König Krummzahn! Klingt gut, oder? Sag, dass es gut klingt.',
      options: OPTIONS,
    },
    prisoner: {
      mood: 'smug',
      text: 'Der Zähler? Gehört Krummzahn. Zählt Silber, schreibt Briefe an den dicken Gnom: Gold her, sonst Junge weg. Gnome zahlen immer. Gnome lieben Gold noch mehr als Goblins. Fast so sehr wie Krummzahn.',
      options: OPTIONS,
    },

    // ── Armdrücken (Kraft 5) ──
    armwrestle: {
      mood: 'happy',
      text: 'Armdrücken? Mit Krummzahn? … Hahaha! Jungs, habt ihr das gehört? Gut, Langbein. Goblin-Ehre. Gewinnt Krummzahn, bleibt alles, wie es ist, und du gehst nach Hause und weinst. Gewinnst du … dann geht Krummzahn. Ehre ist Ehre. Auf das Fass da!',
      options: [
        {
          text: '(Den Ellbogen aufs Fass stellen und drücken)',
          conditions: OPEN,
          requires: [stat('kraft', 5)],
          effects: peace('goblins.parley_fled'),
          goto: 'fled_honor',
        },
        RETREAT,
      ],
    },
    mock_song: {
      mood: 'angry',
      text: 'Was … was singst du da? „Krummzahn, Krummzahn, zählt nur bis zwölf, versteckt sich im Loch wie ein feiger Wölf…“ – HÖR AUF! Das reimt sich nicht mal! … Warum lacht ihr, Jungs? WARUM LACHT IHR?',
      options: [
        {
          text: '(Die zweite Strophe anstimmen)',
          conditions: OPEN,
          requires: [klass('bard')],
          effects: peace('goblins.parley_fled'),
          goto: 'fled_song',
        },
        RETREAT,
      ],
    },
    respect: {
      mood: 'worried',
      text: 'Krummzahn … Krummzahn sieht dich an. Krummzahn sieht deine Zähne. Und deine Arme. Und deine … Schattenfang, warum versteckst DU dich hinter MIR? … Hör zu, Großer. Krummzahn ist klug. Kluge Goblins wissen, wann ein Silberloch zu klein für zwei ist.',
      options: [
        {
          text: 'Dann geh. Und nimm deine Bande mit.',
          conditions: OPEN,
          requires: [race('orc', 'dragonborn')],
          effects: peace('goblins.parley_fled'),
          goto: 'fled_respect',
        },
        RETREAT,
      ],
    },

    // ── Ausgänge ──
    fled: {
      mood: 'worried',
      text: 'Krummzahn … Krummzahn geht. Nicht weil Angst! Weil … Silber ist eh alle. Hier, Schlüssel für den Zähler, nimm, nimm! Schattenfang, komm! Jungs, wir gehen über die Berge! Und keiner dreht sich um!',
      options: [{ text: '(Sie ziehen ab.)' }],
    },
    fled_lie: {
      mood: 'surprised',
      text: 'Die … die Grafenwache? Mit Armbrüsten? … Krummzahn hört Armbrüste! Jungs! PACKEN! Schattenfang! Hier, Langbein, nimm den Schlüssel, und sag den Armbrüsten, Krummzahn war nett! Krummzahn war SEHR nett!',
      options: [{ text: '(Sie fliehen Hals über Kopf.)' }],
    },
    fled_honor: {
      mood: 'angry',
      text: 'Nnnngh … NNNGH! … Krummzahns Arm! Krummzahns schöner Arm! … Gut. GUT. Ehre ist Ehre. Jungs, ihr habt’s gesehen – keiner sagt, Krummzahn ist ein Lügner! Hier, der Schlüssel für den Zähler. Wir gehen über die Berge. Und du, Langbein … du drückst gut. Für ein Langbein.',
      options: [{ text: '(Sie ziehen ab.)' }],
    },
    fled_song: {
      mood: 'angry',
      text: 'Genug! GENUG! Krummzahn kann so nicht König sein, wenn alle lachen! Jungs, hört auf zu summen! … Krummzahn geht. Krummzahn sucht sich ein Tal, wo es keine Lieder gibt. Hier, Schlüssel. Nimm. Und sing das NIE im Dorf!',
      options: [{ text: '(Sie ziehen ab – summend.)' }],
    },
    fled_respect: {
      mood: 'smug',
      text: 'Krummzahn geht, weil Krummzahn will. Nicht weil Großer guckt. … Schattenfang, KOMM ENDLICH! Hier, Schlüssel für den Zähler. Und richte deinem Clan aus: Krummzahn war höflich. Sehr höflich.',
      options: [{ text: '(Sie ziehen ab.)' }],
    },
    paid: {
      mood: 'happy',
      text: 'Dreißig? Echte Goldstücke? Eins, zwei, drei … zwölf … und noch mal zwölf … und … viele! Abgemacht, Langbein! Krummzahn zieht über die Berge. Hier, Schlüssel für den Zähler. Brauchen wir nicht mehr – zahlt eh keiner Lösegeld für einen, der nur zählen kann.',
      options: [{ text: '(Sie ziehen ab.)' }],
    },
    paid_full: {
      text: 'Sechzig! Sechzig glänzende … Krummzahn kann gar nicht so weit zählen, aber Krummzahn SPÜRT, dass es viele sind! Abgemacht, Langbein, abgemacht! Hier, Schlüssel für den Zähler. Jungs, packt das Silber – nein, das Silber bleibt. Packt das GOLD!',
      options: [{ text: '(Sie ziehen ab.)' }],
    },
  },
};
