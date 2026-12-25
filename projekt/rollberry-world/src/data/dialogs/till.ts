import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Till Kesselflick – Oswins Neffe nach der Befreiung (NPC till, sobald till.freed gesetzt ist).
 * Dankbar, gesprächig, erzählt vom Käfig und von Krummzahn. Eigene Flags: till.gift_given (Bernstein aus dem Käfig).
 */
const D = 'dlg.till';
const GOBLINS_PEACE: Condition = { any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] };

const OPTIONS: DialogOption[] = [
  {
    text: 'Hast du aus dem Stollen etwas mitgebracht?',
    once: true,
    conditions: [{ notFlag: 'till.gift_given' }],
    effects: [
      { type: 'giveItem', item: 'gem_amber', qty: 1 },
      { type: 'setFlag', flag: 'till.gift_given' },
    ],
    goto: 'gift',
  },
  { text: 'Wie geht es dir, Till?', goto: 'howareyou' },
  { text: 'Was ist aus Krummzahn geworden?', goto: 'krummzahn' },
  { text: 'Erzähl mir von deinem Onkel.', goto: 'oswin' },
  { text: 'Ich bin {Barde|Bardin}. Soll ich ein Lied über dich schreiben?', conditions: [{ class: 'bard' }, { notVisited: `${D}.bard_song` }], goto: 'bard_song' },
  { text: 'Mach’s gut, Till.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'till',
  entries: [{ when: [{ notFlag: 'met.till' }], node: 'first' }, { node: 'start' }],
  nodes: {
    first: {
      mood: 'happy',
      text: [
        {
          when: [{ quest: 'q_prisoner', status: 'active' }],
          text: '{player}! Da bist du! Hast du Onkel Oswin schon gesagt, dass ich zurück bin? Ich hab’s ihm natürlich selbst gesagt, aber er hat mir erst geglaubt, nachdem er mich dreimal gekniffen hat.',
        },
        {
          text: '{player}! Du bist es! Ich hab jedem im Dorf erzählt, wie du mich aus dem Käfig geholt hast. Manchen sogar zweimal. Wendel dreimal – er hat nie „Halt“ gesagt.',
        },
      ],
      options: OPTIONS,
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ npcAt: 'store.back' }],
          text: 'Morgen, {player}! Ich fege den Laden. Onkel Oswin sagt, ein guter Händler fängt beim Boden an. Ich glaube, er will nur nicht selbst fegen.',
        },
        {
          when: [{ npcAt: ['market.ne', 'market.e', 'watch.patrol2', 'market.n'] }],
          text: 'Ich bin auf Botengang über den Markt! Na ja, eigentlich soll ich Kerzen ausliefern, aber Tilda hat mich zum Reden angehalten. Tilda hält jeden zum Reden an.',
        },
        {
          when: [{ npcAt: 'market.bench' }],
          text: 'Abends sitze ich hier auf der Bank und zähle die Sterne, sobald sie kommen. Bis zwölf. Dann denk ich an Krummzahn und fang lieber von vorn an.',
        },
        { text: '{player}! Schön, dich zu sehen. Ich sehe jeden gern, der kein Goblin ist. Dich besonders.' },
      ],
      options: OPTIONS,
    },
    hub: {
      text: 'Noch was? Ich hab Zeit. Onkel Oswin sagt, ich soll mich schonen. Er sagt es alle zehn Minuten.',
      options: OPTIONS,
    },

    gift: {
      mood: 'happy',
      text: 'Nur das hier. Das hab ich im Käfig unter dem Stroh gefunden – ein Stück Bernstein, mit einer kleinen Fliege drin. Ich hab ihn jeden Abend angeschaut und mir vorgestellt, die Fliege kommt auch irgendwann raus. Jetzt bin ich draußen. Nimm du ihn. Er hat mir Glück gebracht, jetzt soll er dir welches bringen.',
      options: [{ text: 'Danke, Till.', goto: 'hub' }],
    },
    howareyou: {
      mood: 'happy',
      text: 'Besser! Rosa füttert mich dreimal am Tag, Onkel Oswin lässt mich nicht aus den Augen, und nachts träume ich vom Zählen. Aber ich lebe. Wegen dir. Das vergesse ich nie, {player}.',
      options: [{ text: 'Das freut mich.', goto: 'hub' }],
    },
    krummzahn: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'goblins.parley_paid' }],
          text: 'Du hast ihm Gold gegeben? Dann hat er bestimmt sofort gezählt. Bis zwölf. Und dann wieder von vorn. Wahrscheinlich sitzt er jetzt jenseits der Berge und zählt immer noch.',
        },
        {
          when: [GOBLINS_PEACE],
          text: 'Abgehauen, mit eingezogenem Schwanz, sagt Rhogar. Goblins haben keinen Schwanz, hab ich gesagt. Rhogar hat mich angesehen, als hätte ich seinen Schlussstein beleidigt.',
        },
        {
          text: 'Der sitzt noch in seiner Halle, glaube ich, auf seinen Kisten. Ich geh da nie wieder hin. Nie. Und wenn du hingehst, nimm Licht mit. Und Gold – Krummzahn liebt Gold mehr als sein Leben. Er hat mir einmal sein Brot gegeben, als die anderen mich hungern ließen. Einmal. Er ist kein Ungeheuer, nur ein sehr gieriger Goblin.',
        },
      ],
      options: [{ text: 'Verstehe.', goto: 'hub' }],
    },
    oswin: {
      mood: 'happy',
      text: 'Onkel Oswin tut, als wär er der geizigste Gnom der Welt. Aber als ich zurückkam, hat er den Laden zugesperrt – mitten am Tag! Das hat er nicht mal gemacht, als Modell drei gebrannt hat. Und er hat mir eine neue Mütze geschenkt. Die alte haben die Goblins gefressen.',
      options: [{ text: 'Er hat dich sehr vermisst.', goto: 'hub' }],
    },
    bard_song: {
      mood: 'surprised',
      text: 'Ein Lied? Über mich? … Kann ich darin größer sein? Ich meine, noch größer? Und kann der Wolf kleiner sein? Und kann ich am Ende Krummzahn in die Flucht schlagen? Nein? Na gut. Dann sing es so, wie es war. Das war auch schon gut.',
      options: [{ text: 'Genau so singe ich es.', goto: 'hub' }],
    },
  },
};
