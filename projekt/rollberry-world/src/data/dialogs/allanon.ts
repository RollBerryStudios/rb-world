import type { DialogDef, DialogOption } from '../types';

/**
 * Allanon – Mensch, Druide, einer der sieben Gefährten (Version 2.19). Selbstbewusst und lernbereit: Er macht eine
 * klare Aussage und tut dabei schon etwas; übernimmt die Aufgabe, für die sich keiner meldet, und geht zuerst hin,
 * wenn jemand Schutz braucht. Lässt sich gern erklären, was er aus dem Wald nicht kennt. Bei Wölfen kippt er schnell
 * ins Misstrauen – und korrigiert sich, wenn das Rudel eine andere Sprache spricht. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 *
 * Questlinie q_allanon „Was ich übersehe“ (Version 2.20): Beobachtung am Wolfspfad für Almas Herde – er korrigiert sich
 * (allanon.corrected_path). Erste Begegnung nach dem Spielstart (räumt die Weststraße frei); kann q_company beginnen.
 * Anlaufstelle für q_moonwort und q_wolves.
 *
 * Eigene Flags: allanon.corrected. Liest: met.allanon, q_company, q_wolves (Status), wolves.calmed, {player}.
 *
 * Übernimmt in der Wache am Sternenherz (Version 2.22) die erste Nacht (liest thorwall.vigil_ready).
 */

const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Bis bald, Allanon.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Du gehst als Erster hinunter.', conditions: [{ flag: 'thorwall.vigil_ready' }, { quest: 'q_main', status: 'active' }], goto: 'vigil_first' },
  { text: 'Wer sind „die sieben am Fluss“?', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'seven' },
  { text: 'Kann ich dir bei etwas helfen?', conditions: [{ quest: 'q_allanon', status: 'notStarted' }], goto: 'watch_offer' },
  {
    text: 'Ich war am Wolfspfad: Die Wölfin lahmt, und sie hat Welpen.',
    conditions: [{ quest: 'q_allanon', stage: ['talk'] }],
    effects: [{ type: 'setFlag', flag: 'allanon.corrected_path' }, { type: 'completeQuest', quest: 'q_allanon', ending: 'default' }],
    goto: 'saw',
  },
  { text: 'Ich suche Mondkraut für die Kräuterfrau.', conditions: [{ quest: 'q_moonwort', status: 'active' }], goto: 'adv_moonwort' },
  { text: 'Am Waldrand heulen nachts Wölfe.', conditions: [{ quest: 'q_wolves', status: 'active' }, { notFlag: 'wolves.calmed' }], goto: 'wolves' },
  { text: 'Die Wölfe am Waldrand sind besänftigt, nicht vertrieben.', conditions: [{ flag: 'wolves.calmed' }], once: true, effects: [{ type: 'setFlag', flag: 'allanon.corrected' }], goto: 'wolves_calm' },
  { text: 'Du packst überall mit an?', goto: 'work' },
  { text: 'Was führt einen Druiden in dieses Tal?', goto: 'learn' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.allanon',
  npc: 'allanon',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.allanon' }, { notVisited: 'dlg.allanon.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      text: [
        { when: [{ npcAt: 'road.branch' }], text: '(Er zieht einen heruntergebrochenen Ast das letzte Stück von der Straße und richtet sich auf.) So – jetzt kommt hier wieder ein Karren durch. Guten Tag! Ich bin Allanon, Druide. Ich gehöre zu den sieben, die drüben am Fluss lagern. Wo es etwas anzupacken gibt, bin ich meistens schon dabei. Und du bist neu im Tal? Frag ruhig, was du wissen willst.' },
        { text: '(Er sieht von seiner Arbeit auf und kommt einen Schritt auf dich zu.) Guten Tag! Ich bin Allanon, Druide. Ich gehöre zu den sieben, die drüben am Fluss lagern. Wo es etwas anzupacken gibt, bin ich meistens schon dabei. Frag ruhig, was du wissen willst.' },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ npcAt: 'mine.wait' }], text: '(Er steht bei der Laterne am Stollentor und prüft den Docht.) {player}. Ich warte hier, bis du so weit bist. Was gibt es?' },
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: '(Er legt ein Scheit nach und rückt ein Stück zur Seite.) {player}. Das Feuer hält. Erzähl mir, was du heute gemacht hast – und wie.' },
        { when: [{ npcAt: 'hamlet.linden' }], text: '(Er bindet einen losen Ast der Linde mit Bast hoch und sieht herüber.) {player}! Der wäre beim nächsten Sturm auf die Bank gefallen. Was gibt es?' },
        { text: '{player}. Schön, dich zu sehen. Was liegt an?' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Was möchtest du noch wissen?' }], options: hub() },
    work: {
      text: [{ text: 'Wenn etwas zu tun ist und keiner meldet sich, ist es wohl meine Aufgabe. Ich sage das ruhig laut, bevor alle einig sind; einig wird man sich schneller, wenn schon einer angefangen hat. Braucht jemand Schutz, gehe ich zuerst hin. Dir würde ich dann sagen: Bleib hier, und sag mir, wenn du von dort aus etwas siehst, das ich übersehe.' }],
      options: [BACK(), BYE()],
    },
    learn: {
      text: [{ text: 'Neugier. Ich komme aus dem Wald und will alles lernen, was es dort nicht gibt. Der Müller hat mir erklärt, wie das Rad die Kraft an den Stein weitergibt – ich habe dreimal nachgefragt, und er hat es dreimal gern erklärt. Die Weberin in Lindenbruch zeigt mir, wie man eine Kette aufzieht. Dafür bin ich aufgebrochen: Ich wollte wissen, wie andere es machen. Zeig mir etwas, das du kannst, und ich bleibe stehen.' }],
      options: [BACK(), BYE()],
    },
    wolves: {
      text: [{ text: '(Er hält mitten in der Bewegung inne und sieht an dir vorbei zum Waldrand.) … Wie viele? Wie nah an den Höfen? – Verzeih, ich habe dir eben nicht zugehört. Bei Wölfen höre ich schlecht zu. Haltet Abstand, alle. Und wenn du doch näher musst: Warte. Lass ihn erst zeigen, was er will.' }],
      options: [BACK(), BYE()],
    },
    wolves_calm: {
      mood: 'thinking',
      text: [{ text: 'Besänftigt. … Dann hat das Rudel eine andere Sprache gesprochen, als ich ihm zugetraut habe. Ich hätte dir geraten, Abstand zu halten, und ich hätte unrecht gehabt. Gut, dass du hingesehen hast, statt auf mich zu hören. Erzähl mir, was der Leitwolf getan hat – ich will es beim nächsten Mal erkennen.' }],
      options: [BACK(), BYE()],
    },
    seven: {
      text: [{ text: 'Sieben, die zusammen über den Pass gekommen sind. Thorwall führt das Wort; du findest ihn abends am Feuer, östlich der Brücke am Fluss. Im Dorf weicht man uns aus. Sprich mit jedem von uns einmal – mit mir hast du schon angefangen.' }],
      options: [BACK(), BYE()],
    },
    watch_offer: {
      text: [{ text: 'Ja – mit etwas, das ich schlecht kann. Almas Schafe in Lindenbruch stehen nachts am Zaun und sehen nach Norden. Ich war heute früh am Wolfspfad und habe eine Wölfin gesehen, oben am Hang. Ich bin umgekehrt. (Er hält inne.) Bei Wölfen sehe ich nur den Wolf. Geh du hin. Bleib am Wegrand, geh nicht den Pfad hinauf, und sag mir, was ich übersehen habe.' }],
      options: [
        { text: 'Ich sehe es mir vom Wegrand aus an.', conditions: [{ quest: 'q_allanon', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_allanon' }], goto: 'watch_go' },
        BACK(),
        BYE(),
      ],
    },
    watch_go: {
      text: [{ text: 'Der Pfad zweigt nördlich von der Weststraße ab, ein Stück hinter dem Wegweiser nach Lindenbruch. Bleib stehen, bis sie dich gesehen hat. Lass sie erst zeigen, was sie will. Ich hätte das heute früh selbst tun sollen.' }],
      options: [BACK(), BYE()],
    },
    saw: {
      mood: 'thinking',
      text: [{ text: '(Er sagt eine Weile nichts.) Sie lahmt. Und sie hat sich zwischen den Pfad und die Welpen gestellt. Dann hat sie nicht die Schafe angesehen – sie hat mich angesehen, und ich habe das für Hunger gehalten. … Ich habe mich geirrt, und zwar gründlich. Gut, dass ich nicht allein entschieden habe. Ich sage Alma, sie soll den Zaun nachts nicht mit Feuer sichern; Feuer treibt eine lahme Wölfin nicht fort, es treibt sie näher an ihre Jungen. – Hier, für den Weg. Den Sud hat mir die Weberin gezeigt.' }],
      options: [BACK(), BYE()],
    },
    adv_moonwort: {
      text: [{ text: 'Nicht in der Mitte der Lichtung – am Rand, dort, wo abends zuerst Schatten liegt. So steht es auch auf dem Stein dort, in der jüngeren Schrift. Pflück nur, was du brauchst, und brich es nicht: mit dem Fingernagel, dicht über dem Boden, dann kommt es wieder. Ich würde es dir zeigen, aber ich lerne gerade selbst von Mirella, wie man es trocknet.' }],
      options: [BACK(), BYE()],
    },
    vigil_first: {
      text: [{ text: 'Einer muss, und wenn ich warte, bis sich jemand meldet, stehen wir morgen noch hier. Ich kenne den Wald, keine Stollen. Sag mir vorher, wo die Balken morsch sind – das lerne ich lieber von dir als allein. Und falls du fragst: Dort unten ist kein Wolf und nichts, was jagt. Nur etwas, das nicht allein sein will. Das kenne ich von Tieren. Man setzt sich dazu und wartet.' }],
      options: [BACK(), BYE()],
    },
  },
};
