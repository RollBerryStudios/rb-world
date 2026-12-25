import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Brakk Kiepenkerl – Hausierer (Version 2.18). Läuft jeden Tag das Tal ab: morgens unter der Linde von Lindenbruch,
 * mittags auf dem Markt, nachmittags am Wegkreuz im Osten, abends im Goldenen Krug. Verkauft Kleinkram aus der Kiepe
 * (merchant.pedlar) und erzählt, was er unterwegs hört – die Gerüchte richten sich nach dem Stand der Aufträge und
 * weisen auf die Orte abseits des Dorfs hin.
 *
 * Brakka, der Schmiedelehrling, ist seine Schwester (Namensgleichheit bis auf den letzten Laut ist Absicht).
 *
 * q_milo „Der zweite Vorschlag“ (Version 2.20): Brakk gibt Salz erst gegen den Riemen (brakk.strap_asked).
 *
 * Eigene Flags: brakk.told_shop. Liest: met.brakk, met.gundula, ilvara.oath_done, q_wool, q_coal, q_circle, {player}.
 */

const BYE = (): DialogOption => ({ text: 'Gute Wege, Brakk.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Hilde webt dir einen Tragriemen – sie will aber zuerst dein Salz.', conditions: [{ quest: 'q_milo', stage: ['brakk'] }], effects: [{ type: 'setFlag', flag: 'brakk.strap_asked' }], goto: 'strap' },
  { text: 'Zeig mir, was du in der Kiepe hast.', effects: [{ type: 'openTrade', merchant: 'merchant.pedlar' }] },
  { text: 'Was hört man auf der Weststraße?', goto: 'news_west' },
  { text: 'Was hört man aus dem Südforst?', goto: 'news_south' },
  { text: 'Was hört man von der Hohensteiner Straße?', goto: 'news_east' },
  { text: 'Du läufst jeden Tag das ganze Tal ab?', goto: 'route' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.brakk',
  npc: 'brakk',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.brakk' }, { notVisited: 'dlg.brakk.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      mood: 'happy',
      text: [{ text: 'Ein neues Gesicht! Die merke ich mir, davon lebe ich. Brakk. Vierzig Pfund Kleinkram in der Kiepe und ein Rücken, der es mir jeden Abend vorrechnet. Ich verkaufe alles, was in einen Korb passt, und erzähle alles, was ich unterwegs höre. Das Zweite kostet nichts.' }],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ npcAt: 'hamlet.bench' }], text: 'Unter der Linde sitzt es sich besser als auf jedem Markt. Setz dich dazu, {player}. Oder kauf etwas. Am besten beides.' },
        { when: [{ npcAt: 'road.fork' }], text: 'Am Wegkreuz kommt jeder vorbei, der irgendwohin will. Ein gutes Geschäft – wenn die Brücke in der Klamm erst wieder steht.' },
        { when: [{ npcAt: 'tavern.seat8' }, { hour: [17, 23] }], mood: 'happy', text: 'Die Füße hoch und ein Krug davor. Dafür läuft man den ganzen Tag. Was gibt es, {player}?' },
        { text: 'Na, {player}? Brauchst du etwas, oder willst du etwas wissen?' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Sonst noch etwas? Die Kiepe wird vom Reden nicht leichter, aber der Tag kürzer.' }], options: hub() },
    news_west: {
      text: [
        { when: [{ quest: 'q_wool', status: 'notStarted' }], text: 'In Lindenbruch steht der Webstuhl still. Die Weberin sagt, die Schäferin sei schuld. Die Schäferin sagt, der Hammel sei schuld. Der Hammel sagt nichts. Wenn du Streit schlichten kannst: Es sind keine zweihundert Schritt von der Straße, der Wegweiser steht am Abzweig.' },
        { when: [{ quest: 'q_wool', status: 'active' }], text: 'Die Schäferin sucht immer noch ihre Glocke. Am Schlehenhag westlich der Weide habe ich etwas blinken sehen – aber mit vierzig Pfund auf dem Rücken steige ich über keinen Zaun.' },
        { when: [{ quest: 'q_wool', status: 'completed' }], mood: 'happy', text: 'Der Webstuhl klappert wieder, man hört ihn bis zur Straße. Hilde hat mir drei Ellen Tuch zum halben Preis gelassen – deinetwegen, sagt sie. Also: danke.' },
        { text: 'Hinter Lindenbruch kommt nur noch der Westhain, und dahinter der Pass. Der ist zu, Steinschlag am Grauen Joch. Vor dem Frühjahr kommt von dort niemand.' },
      ],
      options: [BACK(), BYE()],
    },
    news_south: {
      text: [
        { when: [{ quest: 'q_coal', status: 'notStarted' }], text: 'Der Köhler Ruprecht flucht, dass man es bis zur Straße hört. Sein Meiler zieht nicht. Ohne Kohle keine Schmiede – frag Thorgrim, wie lange sein Vorrat noch reicht.' },
        { when: [{ quest: 'q_circle', status: 'notStarted' }], text: 'Hinter der Köhlerei führt ein Pfad tiefer in den Südforst, zu Steinen, die im Kreis stehen. Ich verkaufe dort nichts. Die Kundschaft ist mir zu still.' },
        { when: [{ flag: 'ilvara.oath_done' }], mood: 'happy', text: 'Seit jemand am Steinkreis war, grüßen mich die Waldleute wieder. Jahrelang hat mich dort keiner angesehen. Jetzt kaufen sie Nadeln.' },
        { text: 'Der Meiler raucht, die Steine stehen. Mehr gibt der Südforst diese Woche nicht her.' },
      ],
      options: [BACK(), BYE()],
    },
    news_east: {
      text: [
        { when: [{ notFlag: 'met.gundula' }], text: 'Im alten Zollhaus an der Hohensteiner Straße brennt wieder Licht. Eine Schreiberin aus dem Archiv des Grafen, sagt man. Sie kauft Kerzen, als wollte sie die Nacht abschaffen.' },
        { when: [{ flag: 'ilvara.oath_done' }], mood: 'smug', text: 'Am Zollhaus steht ein Salzwagen. Der Fuhrmann schuldet mir drei Kupfer und tut seit Jahren so, als wüsste er nichts davon. Grüß ihn von mir. Laut.' },
        { text: 'Die Brücke in der Klamm ist immer noch nicht fertig. Zwei Tagesreisen bis Hohenstein – wenn man fliegen kann.' },
      ],
      options: [BACK(), BYE()],
    },
    route: {
      text: [{ text: 'Morgens Lindenbruch, mittags der Markt, nachmittags das Wegkreuz im Osten, abends der Krug. Seit elf Jahren. Meine Stiefel kennen den Weg besser als ich – einmal bin ich im Gehen eingeschlafen und am Brunnen aufgewacht. Und mittags sehe ich nach Brakka in der Schmiede. Meine Schwester. Bei uns heißen Geschwister gleich, bis auf den letzten Laut – das spart Rufen.' }],
      options: [
        { text: 'Warum bleibst du nicht in einem Laden?', once: true, effects: [{ type: 'setFlag', flag: 'brakk.told_shop' }], goto: 'shop' },
        BACK(),
        BYE(),
      ],
    },
    shop: {
      mood: 'thinking',
      text: [{ text: 'Ein Laden hat vier Wände. Ich habe es versucht, einen Winter lang, in Hohenstein. Am dritten Tag bin ich den Kunden bis zur Tür entgegengegangen. Am zehnten bis zum Stadttor. Am elften war ich wieder auf der Straße.' }],
      options: [BACK(), BYE()],
    },
    strap: {
      text: [{ text: 'Erst das Salz? Ha. Ich trage seit elf Jahren Ware durchs Tal, und die Regel ist immer dieselbe: Ware gegen Ware, Hand in Hand. Gebe ich das Salz her und der Riemen kommt nicht, stehe ich mit halber Kiepe da. Erst der Riemen. Sag das dem Kleinen von den sieben – der findet schon etwas. Das tut er immer; neulich hat er mir Nadeln gegen eine Geschichte getauscht, und ich weiß bis heute nicht, wer dabei gewonnen hat.' }],
      options: [BACK(), BYE()],
    },
  },
};
