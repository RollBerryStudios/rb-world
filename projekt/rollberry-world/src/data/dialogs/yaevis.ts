import type { DialogDef, DialogOption } from '../types';

/**
 * Yaevis – Elfe, Waldläuferin, eine der sieben Gefährten (Version 2.19). Aufmerksam und selbstständig: Sie bezieht
 * sich auf etwas Konkretes (Halm, Laut, Spur) und sagt dann, was es für die anderen bedeutet. Bei Fyra, dem Fuchs,
 * wird sie sofort persönlich; über Sylthari erzählt sie gern und stockt an einer Stelle. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 *
 * Questlinie q_yaevis „Fyras Spur“ (Version 2.20): Fyra ist fort (yaevis.fyra_missing blendet die Füchsin im Lager aus),
 * Spur am Ostufer, Schlinge am Südforst, Heimkehr (yaevis.fyra_home). Anlaufstelle für q_goblins und q_wolves;
 * kann q_company beginnen.
 *
 * Eigene Flags: yaevis.asked_sylthari. Liest: met.yaevis, q_company (Status), {player}.
 *
 * Folgeauftrag q_tracks „Wer vor uns da war“ (Version 2.22, nach dem Rat am Feuer): drei Spuren am Mundloch lesen,
 * die dritte führt zu Aldric (yaevis.tracks_read, yaevis.tracks_done).
 */

const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Bis bald, Yaevis.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Du wolltest das Mundloch lesen.', conditions: [{ quest: 'q_council', status: 'completed' }, { quest: 'q_tracks', status: 'notStarted' }], goto: 'tracks_offer' },
  { text: 'Ich habe die drei Spuren am Mundloch gelesen.', conditions: [{ quest: 'q_tracks', stage: ['tell'] }], effects: [{ type: 'setFlag', flag: 'yaevis.tracks_read' }], goto: 'tracks_told' },
  { text: 'Wer im Dorf geht nachts mit einem Stock?', conditions: [{ quest: 'q_tracks', stage: ['aldric'] }], goto: 'tracks_who' },
  { text: 'Die Stiefel am Pfad gehören Aldric, dem Vorsteher.', conditions: [{ quest: 'q_tracks', stage: ['back'] }], effects: [{ type: 'setFlag', flag: 'yaevis.tracks_done' }, { type: 'completeQuest', quest: 'q_tracks', ending: 'default' }], goto: 'tracks_done' },
  { text: 'Wer sind „die sieben am Fluss“?', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'seven' },
  { text: 'Ist bei euch im Lager alles in Ordnung?', conditions: [{ quest: 'q_yaevis', status: 'notStarted' }], goto: 'missing' },
  {
    text: 'Fyra ist frei. Sie ist vor mir zum Lager gelaufen.',
    conditions: [{ quest: 'q_yaevis', stage: ['return'] }],
    effects: [{ type: 'setFlag', flag: 'yaevis.fyra_home' }, { type: 'completeQuest', quest: 'q_yaevis', ending: 'default' }],
    goto: 'home',
  },
  { text: 'Hast du im Dämmerwald Spuren von Goblins gesehen?', conditions: [{ quest: 'q_goblins', status: 'active' }], goto: 'adv_goblins' },
  { text: 'Weißt du, wo die Wölfe ihren Bau haben?', conditions: [{ quest: 'q_wolves', status: 'active' }], goto: 'adv_wolves' },
  { text: 'Was hast du zuletzt aus einer Spur gelesen?', goto: 'tracks' },
  { text: 'Stimmt es, dass eine Füchsin mit euch zieht?', goto: 'fyra' },
  { text: 'Zeigst du mir, wie du den Bogen hältst?', goto: 'bow' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.yaevis',
  npc: 'yaevis',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.yaevis' }, { notVisited: 'dlg.yaevis.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      // der Häher gehört zum Wald und zum Ufer bei Tag – am Feuer oder unterwegs hört sie die Schritte
      text: [
        { when: [{ npcAt: ['forest.*', 'camp.bank'] }], text: '(Sie sieht dir schon entgegen und wartet, bis der Abstand zum Reden reicht.) Guten Tag. Der Häher dort oben hat dich lange vor mir gemeldet – nur achtet im Dorf niemand auf ihn. Ich bin Yaevis, Waldläuferin, eine von den sieben, die am Fluss lagern. Ich lese, was in diesem Tal seine Spuren hinterlässt. Wenn du etwas wissen willst, frag.' },
        { text: '(Sie sieht dir schon entgegen und wartet, bis der Abstand zum Reden reicht.) Guten Tag. Deine Schritte habe ich gehört, lange bevor du da warst – im Dorf achtet nur niemand auf so etwas. Ich bin Yaevis, Waldläuferin, eine von den sieben, die am Fluss lagern. Ich lese, was in diesem Tal seine Spuren hinterlässt. Wenn du etwas wissen willst, frag.' },
      ],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ npcAt: 'mine.watch' }], text: '(Sie steht reglos am Rand des Pfads, den Blick auf das Stollentor.) Leise, {player}. Heute Nacht kam noch niemand den Pfad herauf. Was gibt es?' },
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: 'Fyra hat sich gestern Abend neben deinen Platz am Feuer gelegt, {player}. Das tut sie bei niemandem ohne Grund.' },
        { when: [{ npcAt: 'camp.bank' }], text: 'Hörst du den Eisvogel? Er ruft nur, wenn am anderen Ufer niemand ist. Der Morgen ist ruhig. Was gibt es, {player}?' },
        { when: [{ npcAt: ['forest.r1', 'forest.r2'] }], text: 'Der Häher hat schon vor einer Weile gemeldet, dass jemand kommt. Was gibt es, {player}?' },
        { text: '{player}. Frag ruhig – was ich gesehen habe, sage ich dir.' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Frag. Wenn ich es gesehen habe, sage ich es dir.' }], options: hub() },
    tracks: {
      text: [{ text: 'Heute früh, am Waldweg hinter der Brücke: Die Spur führt weiter – aber an einer Stelle hat jemand angehalten und zurückgeschaut. Beide Füße nebeneinander, das Gewicht auf den Fersen. Wer ein Dorf verlässt und sich noch einmal umdreht, lässt etwas zurück. Für das Dorf heißt das: Im Dämmerwald ist jemand unterwegs, der nicht gern gegangen ist. Sag es der Brückenwache; auf mich hört sie nicht.' }],
      options: [BACK(), BYE()],
    },
    fyra: {
      text: [{ text: 'Es stimmt. Sie heißt Fyra. Sie gehört zu mir und ich zu ihr – anders herum stimmt es eher. Wenn du im Lager bei Fyra bleibst, setz dich erst hin. Lass Fyra zu dir kommen. Wer sich über sie beugt, sieht sie drei Tage nicht wieder, und dann frage ich jeden einzeln: Wo war sie zuletzt? Wer hat etwas gehört? Welchen Weg nimmt ein Fuchs, der erschrocken ist?' }],
      options: [BACK(), BYE()],
    },
    bow: {
      text: [{ text: '(Sie nimmt den Bogen von der Schulter und legt drei Finger an die Sehne.) Sieh auf meine Hand, nicht auf den Bogen: drei Finger, der Daumen bleibt weg von der Sehne. Man zieht nicht mit dem Arm, man zieht mit dem Rücken. Den Rest lernt die Hand von selbst. Sylthari hat mich das gelehrt, mit dem ersten Bogen, den ich selbst geschnitzt habe. (Ihre Hand geht zu dem Fuchs, der ihr in die Haut gestochen ist.)' }],
      options: [
        { text: 'Wie schnitzt man den ersten Bogen?', goto: 'carve' },
        BACK(),
        BYE(),
      ],
    },
    carve: {
      mood: 'happy',
      text: [{ text: 'Eschenholz, im Winter geschlagen, ein Jahr unter dem Dach getrocknet. Man schält es mit dem Messerrücken, nie mit der Schneide. Der Bauch kommt nach innen, der Rücken bleibt, wie der Baum ihn gemacht hat. Und man biegt ihn jeden Abend ein Stück weiter, nicht an einem Tag. Wer es eilig hat, hält am Ende zwei kurze Stöcke in der Hand.' }],
      options: [
        { text: 'Wer hat dir damals zugesehen?', once: true, effects: [{ type: 'setFlag', flag: 'yaevis.asked_sylthari' }], goto: 'watched' },
        BACK(),
        BYE(),
      ],
    },
    watched: {
      mood: 'sad',
      text: [{ text: '… (Sie setzt an und hört wieder auf. Ihre Hand liegt noch auf dem Fuchszeichen.) Das erzähle ich dir, wenn wir länger am selben Feuer gesessen haben. – Die Sehne war übrigens aus Hirschdarm. Das wolltest du nicht wissen, aber es ist die Antwort, die ich heute habe.' }],
      options: [BACK(), BYE()],
    },
    seven: {
      text: [{ text: 'Sieben, die zusammen über den Westpass gekommen sind. Thorwall spricht für uns; abends findest du uns am Feuer, östlich der Brücke am Fluss. Das Dorf sieht uns nach und grüßt nicht. Sprich mit jedem von uns einmal. Ich habe gesehen, wie Leute stehen bleiben, wenn einer den Anfang macht.' }],
      options: [BACK(), BYE()],
    },
    missing: {
      mood: 'worried',
      text: [{ text: 'Fyra war heute Morgen nicht am Ufer. (Ihre Stimme wird sehr genau.) Wo war sie zuletzt? Bei Milo am Feuer, vor der Dämmerung. Wer hat etwas gehört? Pelaios, auf Wache: ein Schnappen, flussabwärts, dann nichts. Welchen Weg nimmt ein Fuchs, der erschrocken ist? Am Wasser entlang, im Schilf, nie über offenes Gras. – Ich nehme den Waldrand. Nimm du das Ostufer, vom Lager nach Süden. Dir traue ich das zu. Und wenn du sie findest: Setz dich erst hin. Lass Fyra zu dir kommen.' }],
      options: [
        { text: 'Ich nehme das Ufer.', conditions: [{ quest: 'q_yaevis', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_yaevis' }, { type: 'setFlag', flag: 'yaevis.fyra_missing' }], goto: 'missing_go' },
        BACK(),
        BYE(),
      ],
    },
    missing_go: {
      text: [{ text: 'Achte auf den Schlamm zwischen den Binsen. Sie setzt die Hinterpfote in den Abdruck der vorderen – eine Spur wie an einer Schnur. Wenn die Abdrücke weit auseinanderstehen, ist sie gerannt. Dann lauf nicht hinterher. Geh.' }],
      options: [BACK(), BYE()],
    },
    home: {
      mood: 'happy',
      text: [{ text: '(Sie atmet hörbar aus – zum ersten Mal.) Ich weiß. Sie ist an mir vorbeigelaufen, als wäre nichts gewesen, und hat sich auf Lionoras Bücher gelegt. Am Lauf hat sie den Abdruck von Draht: eine Hasenschlinge. Dann war es niemandes böser Wille; ich rede mit dem Köhler, ruhig. Und Fyra ist nicht vor dir geflohen. Das heißt, du hast dich erst hingesetzt. Das können wenige. Hier – den habe ich geschnitzt, als ich im ersten Winter auf sie gewartet habe. Er gehört jetzt dir.' }],
      options: [BACK(), BYE()],
    },
    adv_goblins: {
      text: [{ text: 'Kleine nackte Füße, den Waldweg hinauf und dann nach Osten, immer auf demselben Pfad – sie tragen etwas Schweres, die Fersen drücken tief. Das Lager liegt im Osten des Dämmerwalds. Nachts stehen zwei Wachen, tags eine, und die schläft im Sitzen. Geh bei Tag, und geh nicht mit leeren Händen: Wer etwas mitbringt, wird angehört.' }],
      options: [BACK(), BYE()],
    },
    adv_wolves: {
      text: [{ text: 'Im Hügelland nordwestlich der Weststraße. Der Pfad zweigt kurz hinter dem Abzweig nach Lindenbruch nach Norden ab; an der dritten Biegung liegt Losung, zwei Tage alt. Es ist ein kleines Rudel. Geh nicht bei Dämmerung, und geh nicht gegen den Wind – nicht, weil sie dich sonst riechen, sondern weil du sie sonst nicht hörst.' }],
      options: [BACK(), BYE()],
    },
    tracks_offer: {
      text: [{ text: '(Sie hebt einen Halm auf und dreht ihn zwischen den Fingern.) Ich war zweimal dort. Beide Male ist danach jemand anders gegangen als vorher: Ich habe die Spuren verändert, indem ich sie las. Ein dritter Besuch, und wer dort ein und aus geht, weiß, dass eine Elfe zusieht. Dich kennt der Hang noch nicht. Geh du. Ich zeige dir den Blick.' }],
      options: [
        { text: 'Zeig mir, wie man eine Spur liest.', conditions: [{ quest: 'q_tracks', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_tracks' }], goto: 'tracks_lesson' },
        BACK(),
        BYE(),
      ],
    },
    tracks_lesson: {
      text: [{ text: '(Sie geht in die Hocke und drückt den Daumen in den weichen Boden.) Sieh hin. Erst die Ränder: scharf heißt frisch, eingefallen heißt alt. Dann die Tiefe: vorn läuft, hinten trägt. Dann das, was fehlt – das ist das Schwerste. Wer nicht stehen bleibt, kennt den Weg. Wer stehen bleibt, hat etwas gehört. Drei Stellen: am Gleis vor dem Tor, östlich der Abraumhalde, unten am Pfad. Fass nichts an, und geh nicht in deinen eigenen Abdrücken zurück.' }],
      options: [BACK(), BYE()],
    },
    tracks_told: {
      mood: 'thinking',
      text: [
        { when: [{ quest: 'q_goblins', status: 'completed' }], text: '(Sie hört zu, ohne zu unterbrechen, und zeichnet mit dem Halm nach.) Die kleinen Füße sind Krummzahns Leute – und so, wie du die Ränder beschreibst, sind sie alt. Seit du mit ihm fertig bist, läuft dort keiner mehr. Gut. Das Dritte ist es. Stiefel, genagelt, rechts ein Stock. Der kommt aus dem Dorf, steht lange, schaut zurück und kehrt um. Die Spur führt weiter, nur nicht hinein. Wer so steht, hat Angst um etwas hinter sich, nicht vor etwas vor sich. Frag im Dorf, wer nachts nicht schläft.' },
        { text: '(Sie hört zu, ohne zu unterbrechen, und zeichnet mit dem Halm nach.) Die kleinen Füße sind Goblins. Sie tragen Vorrat hinein und zögern nicht: Sie haben sich eingerichtet, und sie fürchten nichts dort unten. Merk dir das. Das Dritte ist es. Stiefel, genagelt, rechts ein Stock. Der kommt aus dem Dorf, steht lange, schaut zurück und kehrt um. Die Spur führt weiter, nur nicht hinein. Wer so steht, hat Angst um etwas hinter sich, nicht vor etwas vor sich. Frag im Dorf, wer nachts nicht schläft.' },
      ],
      options: [
        { text: 'Wer im Dorf geht nachts mit einem Stock?', goto: 'tracks_who' },
        BACK(),
        BYE(),
      ],
    },
    tracks_who: {
      text: [{ text: 'Das weißt du besser als ich; ich kenne dort nur die Dächer. Einer, der genagelte Stiefel trägt und sie lange nicht hat richten lassen. Einer, der es sich leisten kann, nachts wach zu sein, und der dabei nicht gesehen werden will. Thorwall würde fragen, wer zuständig ist. Fang dort an.' }],
      options: [BACK(), BYE()],
    },
    tracks_done: {
      text: [{ text: '(Sie legt den Halm weg.) Der Vorsteher. Dann hat er nicht den Stollen bewacht, sondern das Dorf – nur von der falschen Seite. … Sag ihm nichts. Ich stehe ab heute Nacht dort, wo er stand; dann sieht er ein Licht am Hang und kann zu Hause bleiben. Und du hast die dritte Spur gefunden, an der ich zweimal vorbeigegangen bin. Morgen gehst du voraus, und ich lese hinter dir her.' }],
      options: [BACK(), BYE()],
    },
  },
};
