import type { DialogDef, DialogOption } from '../types';

/**
 * Pelaios – Tiefling, Schurke, einer der sieben Gefährten (Version 2.19). Praktisch und trocken: knapp, konkret, die
 * Hände immer bei einer Arbeit (Seil, Knoten, Kiste). Fragt, wer die Arbeit macht, wer entscheidet und wer am Ende
 * zahlt. Wird er unterschätzt, lässt er es stehen und nutzt den Vorteil. Klare Grenze: kein Kind zahlt für die Fehler
 * Erwachsener – dann hört er auf zu feilschen. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 *
 * Questlinie q_pelaios „Quitt“ (Version 2.20): klare Abmachung – drei Heringe, ein Seil, zwölf Gold (pelaios.quitt).
 * Gibt für den Jungen im Stollen einmalig zwei Rauchkugeln (pelaios.gave_smoke). Anlaufstelle für q_letter, q_prisoner;
 * kann q_company beginnen.
 *
 * Eigene Flags: pelaios.told_scale. Liest: met.pelaios, q_company, q_prisoner (Status), till.freed, {player}.
 *
 * Gibt in q_shaft (Version 2.22) das Knotenseil für den Wetterschacht (pelaios.rope_given).
 */

const BYE = (): DialogOption => ({ text: 'Ich lasse dich arbeiten, Pelaios.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Milo braucht ein Seil für einen Schacht. Fünfzehn Schritt tief.', conditions: [{ quest: 'q_shaft', stage: ['rope'] }, { notFlag: 'pelaios.rope_given' }], goto: 'shaft_ask' },
  { text: 'Wer sind „die sieben am Fluss“?', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'seven' },
  { text: 'Hast du Arbeit für mich?', conditions: [{ quest: 'q_pelaios', status: 'notStarted' }], goto: 'terms' },
  {
    text: 'Die drei Heringe sitzen. Hier ist das Seil.',
    conditions: [{ quest: 'q_pelaios', stage: ['report'] }, { hasItem: 'rope' }],
    effects: [{ type: 'takeItem', item: 'rope' }, { type: 'setFlag', flag: 'pelaios.quitt' }, { type: 'completeQuest', quest: 'q_pelaios', ending: 'default' }],
    goto: 'quitt',
  },
  { text: 'Ich soll einen Brief zur Brückenwache bringen.', conditions: [{ quest: 'q_letter', status: 'active' }], goto: 'adv_letter' },
  { text: 'Im Silberstollen sitzt ein Junge aus dem Dorf fest.', conditions: [{ quest: 'q_prisoner', status: 'active' }, { notFlag: 'till.freed' }], goto: 'boy' },
  { text: 'Was machst du da mit dem Seil?', goto: 'work' },
  { text: 'Wie kommst du mit den Leuten im Dorf zurecht?', goto: 'trust' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.pelaios',
  npc: 'pelaios',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.pelaios' }, { notVisited: 'dlg.pelaios.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      text: [{ text: '(Er schießt ein Seil auf und sieht erst auf, als die letzte Bucht liegt.) Pelaios. Einer von den sieben, die am Fluss lagern – der mit den Hörnern, falls man es dir so beschrieben hat. Sie sind echt. Wenn du etwas von mir willst: Sag mir, was zu tun ist, was du zahlst und wann wir quitt sind.' }],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ flag: 'till.freed' }], text: '(Er nickt dir zu, die Hände an einem Knoten.) Der Junge ist aus dem Stollen. Dafür stehst du bei mir im Plus. Ich sage dir, wenn wir quitt sind – noch sind wir es nicht.' },
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.*' }], text: '(Er schiebt mit dem Fuß eine Kiste neben das Feuer und arbeitet weiter.) Der achte Platz. Thorwall hat es zugesagt, also gilt es. Was brauchst du?' },
        { when: [{ hour: [21, 24] }, { npcAt: 'camp.*' }], text: '(Neben ihm liegt die Füchsin. Pelaios zupft ihr mit zwei Fingern eine Klette aus dem Fell, sehr langsam, und sieht dann erst auf.) Leise. Sechs schlafen. Was gibt es?' },
        { when: [{ hour: [0, 2] }, { npcAt: 'camp.*' }], text: '(Er prüft im Dunkeln eine Zeltleine mit dem Daumen.) Leise. Sechs schlafen. Was gibt es?' },
        { text: '(Er zieht einen Knoten nach und sieht kurz auf.) {player}. Was ist zu tun?' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: '(Er arbeitet weiter.) Weiter.' }], options: hub() },
    work: {
      text: [
        { when: [{ npcAt: 'camp.*' }], text: 'Zeltleinen. Der Knoten hier hat sich über Nacht gesetzt. (Er zieht nach und prüft mit dem Daumen.) Wenn es stürmt, zahlt das der, der darunter schläft – und der hat es nicht ausgesucht. Irgendwer macht die Arbeit immer, und irgendwer zahlt, wenn sie liegen bleibt. Ich weiß gern vorher, wer das ist. Dann gibt es hinterher keinen Streit.' },
        { text: 'Ich prüfe es. (Er lässt es Bucht für Bucht durch die Finger laufen.) Jede Elle, bevor ich mich darauf verlasse. Reißt eine Zeltleine im Sturm, zahlt der, der darunter schläft – und der hat das Seil nicht ausgesucht. Irgendwer macht die Arbeit immer, und irgendwer zahlt, wenn sie liegen bleibt. Ich weiß gern vorher, wer das ist. Dann gibt es hinterher keinen Streit.' },
      ],
      options: [BACK(), BYE()],
    },
    trust: {
      text: [{ text: 'Man traut mir nicht. Der Krämer legt die Hand auf die Kasse, wenn ich hereinkomme. Soll er. Ich habe nichts richtigzustellen.' }],
      options: [
        { text: 'Es stört dich nicht, für einen Dieb gehalten zu werden?', once: true, effects: [{ type: 'setFlag', flag: 'pelaios.told_scale' }], goto: 'scale' },
        BACK(),
        BYE(),
      ],
    },
    scale: {
      mood: 'smug',
      text: [{ text: 'Solange er auf die Kasse schaut, schaut er nicht auf die Waage. Seit er mich für einen Dieb hält, wiegt er mir großzügig ab, damit ich schneller gehe. Wir kaufen das Seil seither billiger als das Dorf. Er hat die Abmachung getroffen, nicht ich. Ich halte mich nur daran.' }],
      options: [BACK(), BYE()],
    },
    boy: {
      text: [{ text: '(Er sieht auf.) Ein Junge. Und im Dorf reden die Erwachsenen darüber, wer schuld ist. – Nein, lass. Ich will nichts dafür, und ich feilsche nicht. Ich höre mich um, wer den Käfig bewacht. Wenn du vor mir dort bist: Der Junge kommt zuerst raus. Wenn danach noch jemand etwas zu sagen hat, höre ich zu.' }],
      options: [
        { text: 'Was kann ich im Stollen brauchen?', once: true, effects: [{ type: 'giveItem', item: 'smoke_ball', qty: 2 }, { type: 'setFlag', flag: 'pelaios.gave_smoke' }], goto: 'smoke' },
        BACK(),
        BYE(),
      ],
    },
    seven: {
      text: [{ text: 'Sieben. Thorwall entscheidet, wohin; ich sorge dafür, dass wir ankommen. Im Dorf meidet man uns, und noch zahlt dafür keiner – aber irgendwann zahlt einer. Red mit allen sieben, dann kennst du die Rechnung. Abends sind wir am Feuer, östlich der Brücke.' }],
      options: [BACK(), BYE()],
    },
    terms: {
      text: [{ text: 'Ja. Dann genau, damit wir uns nachher nicht streiten. Zu tun: drei Heringe nachschlagen, an jedem Zelt den auf der Wetterseite; sie haben sich im Regen gehoben. Und ein Seil besorgen, beim Krämer oder beim Hausierer – unseres ist durch. Lohn: zwölf Gold. Quitt sind wir, wenn der dritte Hering sitzt und ich das Seil in der Hand halte. Nicht vorher, nicht später.' }],
      options: [
        { text: 'Abgemacht. Zwölf Gold.', conditions: [{ quest: 'q_pelaios', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_pelaios' }], goto: 'terms_go' },
        BACK(),
        BYE(),
      ],
    },
    terms_go: {
      text: [{ text: '(Er nickt.) Schräg einschlagen, gegen den Zug. Wenn die Leine singt, sitzt er.' }],
      options: [BACK(), BYE()],
    },
    quitt: {
      text: [
        { when: [{ npcAt: 'camp.*' }], text: '(Er prüft jeden der drei Heringe mit dem Fuß, dann lässt er das Seil Elle für Elle durch die Finger laufen.) Sitzt. Sitzt. Sitzt. Das Seil ist gut. – Zwölf Gold. Nicht elf, nicht dreizehn. Wir sind quitt. Die Kugel ist kein Trinkgeld; sie lag übrig. Und eine Auskunft, weil du nicht nachverhandelt hast: Wenn du einmal vor einem Schloss stehst, das klüger ist als sein Besitzer, weißt du, wen du fragst.' },
        { text: '(Er lässt das Seil Elle für Elle durch die Finger laufen.) Das Seil ist gut. Die Heringe sehe ich mir heute Abend an; bis dahin gilt dein Wort. – Zwölf Gold. Nicht elf, nicht dreizehn. Wir sind quitt. Die Kugel ist kein Trinkgeld; sie lag übrig. Und eine Auskunft, weil du nicht nachverhandelt hast: Wenn du einmal vor einem Schloss stehst, das klüger ist als sein Besitzer, weißt du, wen du fragst.' },
      ],
      options: [BACK(), BYE()],
    },
    adv_letter: {
      text: [{ text: 'Die Wache steht am Westende der Brücke, auf der Südseite. Gib den Brief dem Hauptmann selbst, nicht einem, der „ihn weiterreicht“. Geht er unterwegs verloren, zahlt der, der ihn zuletzt in der Hand hatte – und das wärst du. Lass dir sagen, dass er ihn hat. Mehr brauchst du nicht.' }],
      options: [BACK(), BYE()],
    },
    smoke: {
      text: [{ text: '(Er greift in die Tasche, ohne hinzusehen.) Zwei Rauchkugeln. Wirf sie zwischen dich und das, was euch nachläuft; dann verliert es die Spur. Nimm den Jungen an der Hand, nicht am Kragen, und geh, solange es qualmt. Dafür will ich nichts. Bring mir nur die Nachricht, dass er draußen ist.' }],
      options: [BACK(), BYE()],
    },
    shaft_ask: {
      text: [
        { when: [{ npcAt: 'camp.*' }], text: '(Er legt das Seil über die Knie und zieht einen Knoten nach dem anderen fest.) Fünfzehn Schritt. Du gehst hinunter, nehme ich an. Dann eine Frage, bevor ich etwas hergebe: Wer hält oben?' },
        // unterwegs, am Markt, im Krug: Er sitzt nicht bei seinem Zeug
        { text: '(Er zieht ein Seil aus seinem Bündel und prüft es, Knoten für Knoten.) Fünfzehn Schritt. Du gehst hinunter, nehme ich an. Dann eine Frage, bevor ich etwas hergebe: Wer hält oben?' },
      ],
      options: [
        { text: 'Ein alter Eichenpflock neben dem Schacht.', conditions: [{ notFlag: 'pelaios.rope_given' }], effects: [{ type: 'giveItem', item: 'rope_knotted' }, { type: 'setFlag', flag: 'pelaios.rope_given' }], goto: 'shaft_rope' },
        BACK(),
        BYE(),
      ],
    },
    shaft_rope: {
      text: [{ text: 'Ein Pflock aus Eiche. Gut – der wird nicht müde und läuft nicht weg. Was ich zahle: das Seil. Was du zahlst: Du hängst dich mit deinem ganzen Gewicht hinein, bevor du dich darauf verlässt. Alle zwei Ellen ein Knoten. Nicht für hinunter. Für hinauf, wenn die Hände nass sind. Zwei Schläge um den Pflock, das Ende zweimal durch. Dann sind wir quitt.' }],
      options: [BACK(), BYE()],
    },
  },
};
