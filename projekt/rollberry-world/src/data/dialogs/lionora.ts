import type { DialogDef, DialogOption } from '../types';

/**
 * Lionora – Elfe, Magierin, eine der sieben Gefährten (Version 2.19). Ruhig und genau, anfangs förmlich: Sie sucht die
 * Frage, die den nächsten Schritt verändert (wann wurde etwas ausgelöst, was geschah davor). Beim Lehren beginnt sie
 * mit einer kleinen Übung an einem Gegenstand; als Schülerin (Yaevis zeigt ihr den Bogen) wird sie persönlicher. Kippt
 * in Rastlosigkeit bei einem Detail, das nicht passt; beim Mondaufgang lässt sie einen Satz offen. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 *
 * Questlinie q_lionora „Die ungestellte Frage“ (Version 2.20): Chronik und Steintafel selbst lesen – es gibt nur einen
 * Zeugen, und am Rand steht „Zwei fielen“ (lionora.answered). Anlaufstelle für q_circle und q_main; kann q_company beginnen.
 *
 * q_council „Rat am Feuer“ (Version 2.21): Nach ihrer Questlinie trägt Lionora die Frage nach dem zweiten Stern an alle
 * sieben heran (Beginn hier, die Szene führt Thorwall am Feuer).
 *
 * Eigene Flags: lionora.lesson. Liest: met.lionora, q_company (Status), {player}.
 *
 * Folgeauftrag q_year „Das Jahr dazwischen“ (Version 2.22, nach dem Rat am Feuer): Kerben in der Vorkammer (Thorwall
 * liest die Runen), Ratsbuch im Archiv, Tibbas Satz – Abschluss hier (lionora.year_answered).
 */

const BYE = (): DialogOption => ({ text: 'Danke, Lionora. Bis bald.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Du wolltest wissen, was im Jahr dazwischen geschah.', conditions: [{ quest: 'q_council', status: 'completed' }, { quest: 'q_year', status: 'notStarted' }], goto: 'year_offer' },
  { text: 'Wo fange ich an zu suchen?', conditions: [{ quest: 'q_year', stage: ['sources'] }], goto: 'year_hint' },
  { text: 'Ich habe drei Antworten. Für jeden Kiesel eine.', conditions: [{ quest: 'q_year', stage: ['answer'] }], effects: [{ type: 'setFlag', flag: 'lionora.year_answered' }, { type: 'completeQuest', quest: 'q_year', ending: 'default' }], goto: 'year_answer' },
  { text: 'Wo könnte der zweite Stern sein?', conditions: [{ quest: 'q_lionora', status: 'completed' }, { quest: 'q_council', status: 'notStarted' }], goto: 'second_star' },
  { text: 'Wer sind „die sieben am Fluss“?', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'seven' },
  {
    text: 'Ich habe die Chronik und die Steintafel gelesen.',
    conditions: [{ quest: 'q_lionora', stage: ['answer'] }],
    effects: [{ type: 'setFlag', flag: 'lionora.answered' }, { type: 'completeQuest', quest: 'q_lionora', ending: 'default' }],
    goto: 'two',
  },
  { text: 'Im Südforst stehen Steine mit einer Inschrift, die keiner lesen kann.', conditions: [{ quest: 'q_circle', status: 'active' }], goto: 'adv_circle' },
  { text: 'Unter dem Silberstollen soll ein zweiter Stern liegen.', conditions: [{ quest: 'q_main', status: 'active' }], goto: 'adv_main' },
  { text: 'Du fragst, wer gesehen hat, dass es ein Stern war. Warum?', goto: 'question' },
  { text: 'Kannst du mir etwas beibringen?', goto: 'lesson' },
  { text: 'Lernst du selbst noch etwas?', goto: 'learn' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.lionora',
  npc: 'lionora',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.lionora' }, { notVisited: 'dlg.lionora.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      text: [{ text: 'Guten Tag. Ich bin Lionora, Magierin – eine von den sieben, die am Fluss lagern. Verzeih, wenn ich gleich frage – es fragt sonst niemand: Alle hier können mir sagen, wo der Stern gefallen ist. Aber wer hat eigentlich gesehen, dass es ein Stern war?' }],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ hour: [19, 23] }, { npcAt: 'camp.*' }], text: 'Der Mond steht gleich über dem Dämmerwald. An seinem Rand kannst du sehen, wie … (Sie lässt den Satz offen und schaut eine Weile einfach hin.) … Verzeih. Was wolltest du fragen?' },
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.*' }], mood: 'happy', text: '{player}. Setz dich zu mir. Ich habe eine Frage, auf die ich deine Antwort noch nicht kenne – das ist die beste Sorte.' },
        { when: [{ npcAt: ['temple.side', 'camp.read'] }], text: '(Sie legt einen Finger auf die Zeile, bevor sie aufsieht.) Dieses eine Wort passt nicht zu den anderen, und alle vor mir haben darüber hinweggelesen. Aber das läuft nicht weg. Was gibt es, {player}?' },
        { text: 'Guten Tag, {player}. Lass dir Zeit; ich höre zu, bis du fertig bist.' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Gern. Was möchtest du noch wissen?' }], options: hub() },
    question: {
      text: [{ text: 'Weil sich mit der Antwort der nächste Schritt ändert. Alle im Tal wissen, wo der Stern gefallen ist. Hat es jemand gesehen, suche ich diese Person oder ihre Aufzeichnung. Hat es niemand gesehen, ist „Stern“ nur das Wort, auf das man sich geeinigt hat – und ich muss fragen, was davor am Himmel stand. Bei einem Zauber ist es dasselbe: Mich beschäftigt weniger, was er getan hat, als was unmittelbar davor geschah.' }],
      options: [
        { text: 'Ich suche für dich nach jemandem, der es gesehen hat.', conditions: [{ quest: 'q_lionora', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_lionora' }], goto: 'sources' },
        BACK(),
        BYE(),
      ],
    },
    lesson: {
      text: [{ text: 'Gern. Fangen wir klein an. (Sie legt einen Flusskiesel vor dich auf den Boden.) Halte die Hand darüber, ohne ihn zu berühren. Ich sage dir nicht, was du spüren sollst – sag du mir, was du spürst. … Du kannst es selbst versuchen. Ich bleibe hier, solange du mich brauchst.' }],
      options: [
        { text: 'Die eine Seite ist kälter als die andere.', once: true, effects: [{ type: 'setFlag', flag: 'lionora.lesson' }], goto: 'lesson_done' },
        BACK(),
        BYE(),
      ],
    },
    lesson_done: {
      mood: 'happy',
      text: [{ text: '(Sie lächelt zum ersten Mal.) Ja. Und jetzt die Frage, die du mir stellen solltest: Warum? – Nein, ich sage es dir nicht. Dreh ihn um und fang noch einmal an. Was du selbst findest, vergisst du nicht.' }],
      options: [BACK(), BYE()],
    },
    learn: {
      text: [{ text: 'Jeden Tag. Yaevis zeigt mir den Bogen. Gestern habe ich sie dreimal gebeten: Zeig mir den Griff noch einmal – genau da, bevor du loslässt. Sie redet nicht gern darüber, also schaue ich auf ihre Hand. Es ist ungewohnt, die Schülerin zu sein. Es gefällt mir besser, als ich erwartet habe.' }],
      options: [BACK(), BYE()],
    },
    seven: {
      text: [{ text: 'Sieben Reisende, die auf eine offene Straße warten. Thorwall spricht für uns; abends sitzen wir am Feuer, östlich der Brücke am Fluss. Im Dorf hat uns bisher niemand gefragt, wer wir sind – und es ist schwer, eine Antwort zu geben, nach der keiner fragt. Wenn du magst, frag jeden von uns.' }],
      options: [BACK(), BYE()],
    },
    sources: {
      text: [{ text: 'Dann fang bei dem an, was geschrieben steht – aber lies es selbst, nicht, was man daraus erzählt. Zwei Texte genügen mir: die Chronik im Rathaus und die Steintafel am Aufgang zur Alten Warte. Achte nicht darauf, was sie sagen. Achte darauf, wer spricht.' }],
      options: [BACK(), BYE()],
    },
    two: {
      mood: 'thinking',
      text: [{ text: '(Sie legt zwei Kiesel vor sich hin, einen für jeden Text.) Die Chronik: „was aus den Sternen fällt“ – das sind Valdruns Worte, der Schreiber führt sie nur an. Die Tafel: „Hier wacht Valdrun.“ Wieder er. (Sie schiebt die Kiesel zusammen.) Es gibt also nur einen Zeugen, und alle anderen haben abgeschrieben. Aber am Rand der Chronik steht etwas in anderer Tinte: „Zwei fielen in jener Nacht.“ … Dann ist die Frage, die bisher keiner gestellt hat, nicht: War es ein Stern? Sondern: Wo ist der zweite? (Sie legt einen dritten Kiesel daneben.)' }],
      options: [BACK(), BYE()],
    },
    adv_circle: {
      text: [{ text: 'Schreib sie nicht ab. Wer abschreibt, liest, was er erwartet, und lässt aus, was er nicht versteht. Reib sie ab – Kohle, ein Blatt, die flache Hand. Dann hast du auch die Kratzer, die keiner für Schrift gehalten hat. Und frag dich, wann sie geschrieben wurde und was davor an dieser Stelle stand. Zeig mir den Abrieb, wenn du magst.' }],
      options: [BACK(), BYE()],
    },
    adv_main: {
      text: [{ text: 'Dann stell zuerst die Frage, die den nächsten Schritt verändert: nicht, was er ist, sondern was geschah, unmittelbar bevor man ihn verschloss. Valdrun hat den einen in Silber gefasst. Warum den anderen nicht? Wenn du unten vor ihm stehst und alle dir sagen, was du tun sollst – bleib einen Augenblick bei dem Detail, das nicht ins Bild passt.' }],
      options: [BACK(), BYE()],
    },
    second_star: {
      mood: 'thinking',
      text: [
        { text: 'Die Randnotiz sagt es fast selbst: „Einer ruht bei mir. Der andere schläft unter dem Silber.“ Unter dem Silber – und im Jahr darauf ließ Valdrun den Silberstollen schließen. Das ist keine Frage mehr für eine Leserin. Das ist eine Frage für alle sieben, und für dich. Trag sie ans Feuer. Thorwall wird wissen wollen, wer zuständig ist; lass ihn. Aber sorg dafür, dass am Ende jemand fragt, was geschah, bevor man den Stollen schloss.' },
      ],
      options: [
        { text: 'Ich trage die Frage ans Feuer.', conditions: [{ quest: 'q_council', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_council' }], goto: 'second_go' },
        BACK(),
        BYE(),
      ],
    },
    second_go: {
      text: [
        { text: 'Abends, wenn alle da sind. Ich bringe die Abschrift mit – und die drei Kiesel. Sag Thorwall, dass es eine Frage ist und kein Vorschlag; dann lässt er alle ausreden.' },
      ],
      options: [BACK(), BYE()],
    },
    year_offer: {
      mood: 'thinking',
      text: [{ text: '(Sie legt drei Kiesel in eine Reihe und schiebt den mittleren ein Stück heraus.) Im Jahr 97 fallen zwei Sterne. Im Jahr 98 lässt Valdrun den Stollen schließen. Alle lesen das als einen Satz. Es sind zwei, und dazwischen liegt ein Jahr, über das niemand etwas aufgeschrieben hat. Oder doch – nur nicht dort, wo man sucht. Die Bücher könnte ich lesen. In den Stollen kann ich nicht, und Tibba spricht nicht mit jemandem, der nur gelesen hat.' }],
      options: [
        { text: 'Sag mir, wo ich suchen soll.', conditions: [{ quest: 'q_year', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_year' }], goto: 'year_hint' },
        BACK(),
        BYE(),
      ],
    },
    year_hint: {
      text: [{ text: 'Ein Kiesel für das, was die Zwerge wissen: Sie haben die Kammer vermauert, und Zwerge schlagen in die Wand, was sie nicht vergessen wollen. Such in der Kammer davor; die Schrift liest dir Thorwall. Ein Kiesel für das, was das Dorf aufgeschrieben hat – nicht die Chronik, die ist für die Nachwelt. Das Ratsbuch im Archiv über dem Ratssaal: Dort steht, wofür Geld ausgegeben wurde, und Geld lügt selten. Und einer für das, was man nur spürt. Den hat Tibba. Geh erst zu ihr, wenn du selbst dort unten gestanden hast.' }],
      options: [BACK(), BYE()],
    },
    year_answer: {
      mood: 'thinking',
      text: [{ text: '(Sie nimmt die Kiesel einzeln und legt sie hin, diesmal im Dreieck.) Nicht gekonnt – das fällt weg; die Zwerge sagen, er hätte ihn heraufholen können. Nicht gewollt – das stimmt, und der Schreiber kennt sogar den Grund: Zwei an einem Ort halten einander wach. Aber das ist erst die halbe Antwort. Die ganze steht unter jeder Reihe Kerben: ein Hocker.' }],
      options: [
        { text: 'Ein Hocker?', goto: 'year_answer2' },
        BYE(),
      ],
    },
    year_answer2: {
      text: [{ text: 'Er ist hingegangen. Zwölfmal, bei dunklem Mond, und hat dort gesessen, bis es schlief. Das kann man nicht kaufen und nicht mauern. Man kann es nur tun. (Sie schiebt dir die drei Kiesel hin.) Bring das zu Thorwall; er wird wissen wollen, wer die erste Nacht übernimmt. Und wenn es so weit ist: Du kannst es selbst versuchen. Ich bleibe hier, solange du mich brauchst.' }],
      options: [BACK(), BYE()],
    },
  },
};
