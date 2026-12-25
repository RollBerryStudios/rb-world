import type { DialogDef, DialogOption } from '../types';
import { talent, xp } from './hurdles';

/**
 * Till Kesselflick – Oswins Neffe, gefangen im Käfig des Silberstollens (NPC till_captive, solange till.freed fehlt).
 * Das Gespräch setzt till.found (zusätzlich setzt das Spiel es über den Ort loc.mine_cells). Geöffnet wird der Käfig
 * in der Welt (Schloss: cage_key, Talent Schlösser knacken + Diebeswerkzeug oder Kraft 5) – der Dialog gibt Hinweise.
 * Die wunde Hand: [Heilkunde] oder etwas zu essen → Hinweis auf die hohle Wand (Schatzkammer); Hinweise auf Fallen;
 * Schlosskundige mit Werkzeug; Lösegeldfrage für Kriminelle.
 */
const D = 'dlg.till_captive';
const FOOD = ['bread', 'cheese', 'apple', 'rations', 'honey_cake', 'fish_smoked'] as const;

const OPTIONS: DialogOption[] = [
  { text: 'Ich hole dich hier raus. Versprochen.', conditions: [{ notVisited: `${D}.promise` }], goto: 'promise' },
  { text: 'Was ist passiert?', goto: 'story' },
  { text: 'Wer hat den Schlüssel zu deinem Käfig?', goto: 'key' },
  { text: 'Weißt du etwas über diesen Stollen?', goto: 'mine_tips' },
  {
    text: 'Lass mich deine Hand ansehen – die sieht übel aus.',
    conditions: [{ notVisited: `${D}.medicine_ok` }],
    requires: [talent('heilkunde')],
    effects: [xp('Tills Hand verbunden')],
    goto: 'medicine_ok',
  },
  ...FOOD.map(
    (food): DialogOption => ({
      text: 'Hier, iss etwas. Du siehst halb verhungert aus.',
      conditions: [{ notVisited: `${D}.fed` }, { notVisited: `${D}.medicine_ok` }, { hasItem: food }, ...FOOD.slice(0, FOOD.indexOf(food)).map((f) => ({ notItem: f }))],
      effects: [{ type: 'takeItem', item: food }],
      goto: 'fed',
    }),
  ),
  {
    text: 'Das Schloss? Gib mir einen Augenblick.',
    conditions: [{ talent: 'schloesser' }, { hasItem: 'thieves_tools' }],
    goto: 'lockpick',
  },
  {
    text: 'Was zahlt dein Onkel, wenn ich dich hier rausbringe?',
    conditions: [{ background: 'criminal' }, { notVisited: `${D}.ransom` }],
    goto: 'ransom',
  },
  { text: 'Halt durch. Ich komme wieder.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'till_captive',
  entries: [{ when: [{ notFlag: 'met.till_captive' }], node: 'first' }, { node: 'start' }],
  nodes: {
    first: {
      mood: 'surprised',
      effects: [{ type: 'setFlag', flag: 'till.found' }],
      text: [
        {
          when: [{ quest: 'q_prisoner', status: 'active' }],
          text: 'Wer – wer ist da? Bitte nicht … Oh. Du bist kein Goblin. Du bist eindeutig kein Goblin! Hat … hat Onkel Oswin dich geschickt? Er hat jemanden geschickt? Für mich? Ich bin Till – Till Kesselflick. Bitte sag, dass du mich hier rausholst.',
        },
        {
          text: 'Wer – wer ist da? Bitte nicht … Oh. Du bist kein Goblin. Du bist eindeutig kein Goblin! Ich bin Till – Till Kesselflick, aus Eichenfurt. Oswin, der Händler, ist mein Onkel. Bitte sag, dass du mich hier rausholst.',
        },
      ],
      options: OPTIONS,
    },
    start: {
      mood: 'worried',
      effects: [{ type: 'setFlag', flag: 'till.found' }],
      text: [
        {
          when: [{ hasItem: 'cage_key' }],
          text: 'Ist das … der Schlüssel? Krummzahns Schlüssel, mit den Zähnen dran? Schnell, das Schloss ist hier vorn an der Gittertür!',
        },
        {
          when: [{ any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] }],
          text: 'Sie sind weg! Alle! Ich hab gehört, wie sie ihre Kisten geschleppt haben. Hast du sie verjagt? Hast du den Schlüssel?',
        },
        { text: 'Du bist noch da! Gut. Sehr gut. Hast du einen Weg gefunden, das Ding aufzukriegen?' },
      ],
      options: OPTIONS,
    },
    hub: {
      mood: 'worried',
      text: 'Was willst du noch wissen? Aber leise – die Wachen haben Ohren wie Fledermäuse.',
      options: OPTIONS,
    },

    promise: {
      mood: 'sad',
      text: 'Versprochen? … Gut. Ich glaub dir. Ich weiß nicht, warum, aber ich glaub dir. Und wenn du Onkel Oswin siehst, bevor ich hier raus bin: Sag ihm, ich hab den Karren nicht absichtlich verloren.',
      options: [{ text: 'Noch eine Frage.', goto: 'hub' }, { text: 'Halt durch, Till.' }],
    },
    story: {
      mood: 'worried',
      text: 'Ich war mit Onkels Karren auf dem Ostweg, Kerzen und Eisenwaren für Hohenstein. Hinter der Weggabelung lag ein Baum quer über dem Weg – und als ich abstieg, kamen sie aus dem Gebüsch. Ein Dutzend. Sie haben das Maultier gefressen, {player}. Gefressen! Und mich haben sie mitgenommen, weil ich lesen und rechnen kann.',
      options: [{ text: 'Lesen und rechnen?', goto: 'story2' }, { text: 'Noch eine Frage.', goto: 'hub' }],
    },
    story2: {
      mood: 'sad',
      text: 'Krummzahn, ihr Anführer, will, dass ich seine Beute zähle und Lösegeldbriefe schreibe. Er selbst kann bis zwölf zählen und hält das für Mathematik. Jedes Mal, wenn ich mich verrechne, gibt es kein Essen. Ich verrechne mich nie. Ich hab trotzdem Hunger.',
      options: [{ text: 'Noch eine Frage.', goto: 'hub' }, { text: 'Halt durch, Till.' }],
    },
    key: {
      mood: 'worried',
      text: 'Krummzahn trägt ihn am Gürtel, an einer Kette voller Zähne. Er sitzt in der großen Halle ganz hinten, auf einem Thron aus Beutekisten – mit Schattenfang, seinem riesigen schwarzen Wolf. Der Wolf ist schlimmer als er. Aber das Schloss hier ist alt und rostig. Mit Diebeswerkzeug und geschickten Fingern geht es vielleicht auch so – oder mit sehr viel Kraft. Brakka aus der Schmiede könnte das. Bist du so stark wie Brakka?',
      options: [{ text: 'Noch eine Frage.', goto: 'hub' }, { text: 'Halt durch, Till.' }],
    },
    mine_tips: {
      mood: 'thinking',
      text: 'Ich hab zugehört, wenn die Wachen gestritten haben. In ihrer Wachstube hängt eine Glocke an einem Draht über dem Boden – wer drübertritt, weckt alle. Vor Krummzahns Halle haben sie eine Grube gegraben und mit Zweigen abgedeckt. Und in die Seitenhöhle mit den Netzen gehen die Goblins nie. Nie.',
      options: [{ text: 'Danke, das hilft.', goto: 'hub' }, { text: 'Halt durch, Till.' }],
    },
    medicine_ok: {
      mood: 'happy',
      text: 'Au – oh. Das ist … besser. Danke. Weißt du was? Als sie mich hier reingeschleppt haben, sind wir an einer eingestürzten Stelle vorbeigekommen. Ein Goblin hat gegen die Wand getreten, und dahinter klang es hohl. Hohl! Da ist irgendwas hinter den Steinen. Vielleicht ist das nur Hunger. Vielleicht nicht.',
      options: [{ text: 'Ich sehe es mir an.', goto: 'hub' }, { text: 'Halt durch, Till.' }],
    },
    fed: {
      mood: 'happy',
      text: 'Danke … danke. Das ist das Erste seit Tagen, das nicht nach Goblin schmeckt. … Weißt du was? Als sie mich hier reingeschleppt haben, sind wir an einer eingestürzten Stelle vorbeigekommen. Ein Goblin hat gegen die Wand getreten, und dahinter klang es hohl. Hohl! Da ist irgendwas hinter den Steinen.',
      options: [{ text: 'Ich sehe es mir an.', goto: 'hub' }, { text: 'Halt durch, Till.' }],
    },
    lockpick: {
      mood: 'surprised',
      text: 'Du kannst so was? Dann los, das Schloss ist hier vorn an der Gittertür. Mach schnell – und leise. Wenn die Glocke in der Wachstube läutet, sind sie gleich da.',
      options: [{ text: 'Noch eine Frage.', goto: 'hub' }, { text: 'Bin gleich zurück.' }],
    },
    ransom: {
      mood: 'thinking',
      text: 'Was er … zahlt? Onkel Oswin? Für mich? … Er feilscht. Er feilscht bestimmt. Aber am Ende zahlt er. Das tut er immer. Bitte – hol mich einfach hier raus.',
      options: [{ text: 'Noch eine Frage.', goto: 'hub' }, { text: 'Wir werden sehen.' }],
    },
  },
};
