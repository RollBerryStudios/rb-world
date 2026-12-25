import type { Condition, DialogDef, DialogOption } from '../types';

/**
 * Thorwall – Zwerg, Kleriker, einer der sieben Gefährten (Version 2.19). Direkt und ansprechbar: Er beginnt mit dem
 * Anliegen (Name, warum er hier ist) und fragt, wer zuständig ist. Bei Zwergenarbeit wird er genau – hält das Stück
 * ins Licht, fragt nach Fundort und letztem Benutzer. Vorgaben zu Stimme, Gestik und Verhalten: docs/GEFAEHRTEN.md.
 * Auftrag q_company „Sieben am Feuer“: mit allen sieben sprechen, dann abends bei ihm am Feuer Platz nehmen.
 *
 * Questlinie q_thorwall „Die dritte Fuge“ (Version 2.20): Schlusskeil der Zwerge hinter der Brückenfuge; Lohn ist
 * seine Fürsprache beim Schmied (thorwall.vouched). Anlaufstelle für q_main und q_prisoner.
 *
 * q_council „Rat am Feuer“ (Version 2.21): Szene mit allen sieben – jede Figur bekommt ihre eigene Aufgabe im Gespräch
 * (thorwall.council schließt ab). Einzelne Beiträge ändern sich, wenn die Questlinie der Figur abgeschlossen ist.
 *
 * Eigene Flags: thorwall.welcomed (schließt q_company ab), thorwall.told_aldric, thorwall.saw_ore.
 * Liest: met.thorwall, q_company (Status/Stufen), Gegenstand silver_ore, {player}.
 *
 * Version 2.22: liest in q_year die Runenzeile aus der Vorkammer (thorwall.read_marks) und verteilt, wenn die drei
 * Folgeaufträge des Rats erledigt sind, die Wachen am Sternenherz (thorwall.vigil_ready, setzt auch main.ready) –
 * der fünfte Weg der Hauptgeschichte.
 */

const BYE = (): DialogOption => ({ text: 'Gut. Ich weiß, wo ich dich finde, Thorwall.', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Reden wir über etwas anderes.', goto: 'hub' });
/**
 * Szenen, in denen alle sieben sprechen oder handeln (Platz am Feuer, Rat, Wachen), finden nur statt, wenn die
 * anderen sechs wirklich bei Thorwall sitzen – nicht nach der Uhr. Sonst vertröstet er auf den Abend am Feuer.
 */
const ALL_PRESENT: Condition = { withNpcs: ['milo', 'pelaios', 'tibba', 'allanon', 'yaevis', 'lionora'] };
const NEXT = (goto: string): DialogOption => ({ text: 'Weiter zuhören.', goto });

const hub = (): DialogOption[] => [
  { text: 'Ich habe im Stollen Zwergenrunen abgezeichnet. Liest du sie mir?', conditions: [{ flag: 'q_year.marks' }, { notFlag: 'thorwall.read_marks' }], effects: [{ type: 'setFlag', flag: 'thorwall.read_marks' }], goto: 'marks' },
  { text: 'Wir wissen jetzt, was Valdrun in jenem Jahr getan hat.', conditions: [{ quest: 'q_year', status: 'completed' }, { quest: 'q_shaft', status: 'completed' }, { quest: 'q_tracks', status: 'completed' }, { quest: 'q_main', stage: ['prepare', 'rest'] }, { notFlag: 'thorwall.vigil_ready' }, ALL_PRESENT], goto: 'vigil1' },
  { text: 'Wir wissen jetzt, was Valdrun in jenem Jahr getan hat.', conditions: [{ quest: 'q_year', status: 'completed' }, { quest: 'q_shaft', status: 'completed' }, { quest: 'q_tracks', status: 'completed' }, { quest: 'q_main', stage: ['prepare', 'rest'] }, { notFlag: 'thorwall.vigil_ready' }, { not: ALL_PRESENT }], goto: 'vigil_later' },
  { text: 'Was fehlt noch, bevor wir zum Sternenherz gehen?', conditions: [{ quest: 'q_council', status: 'completed' }, { notFlag: 'thorwall.vigil_ready' }, { not: { quest: 'q_main', status: 'completed' } }, { not: { all: [{ quest: 'q_year', status: 'completed' }, { quest: 'q_shaft', status: 'completed' }, { quest: 'q_tracks', status: 'completed' }, { quest: 'q_main', stage: ['prepare', 'rest'] }] } }], goto: 'vigil_open' },
  { text: 'Lionora hat eine Frage, die ans Feuer gehört.', conditions: [{ quest: 'q_council', stage: ['council'] }, ALL_PRESENT], goto: 'council1' },
  { text: 'Lionora hat eine Frage, die ans Feuer gehört.', conditions: [{ quest: 'q_council', stage: ['council'] }, { not: ALL_PRESENT }], goto: 'council_later' },
  {
    text: 'Hinter der Fuge lag dieser Keil.',
    conditions: [{ quest: 'q_thorwall', stage: ['show'] }, { hasItem: 'rune_wedge' }],
    effects: [{ type: 'takeItem', item: 'rune_wedge' }, { type: 'setFlag', flag: 'thorwall.vouched' }, { type: 'completeQuest', quest: 'q_thorwall', ending: 'default' }],
    goto: 'wedge',
  },
  { text: 'Was weißt du über den Silberstollen?', conditions: [{ quest: 'q_main', status: 'active' }], goto: 'adv_main' },
  { text: 'Im Silberstollen wird jemand gefangen gehalten.', conditions: [{ quest: 'q_prisoner', status: 'active' }], goto: 'adv_prisoner' },
  { text: 'Für Fremde ist Vorsteher Aldric zuständig, im Rathaus.', conditions: [{ flag: 'met.aldric' }], once: true, effects: [{ type: 'setFlag', flag: 'thorwall.told_aldric' }], goto: 'aldric' },
  { text: 'Wer hier zuständig ist, weiß ich selbst noch nicht.', conditions: [{ notFlag: 'met.aldric' }], once: true, goto: 'unknown' },
  { text: 'Wie kann ich euch helfen?', conditions: [{ quest: 'q_company', status: 'notStarted' }], goto: 'company_offer' },
  {
    text: 'Ich kenne jetzt alle sieben.',
    conditions: [{ quest: 'q_company', stage: ['fire'] }, { notFlag: 'thorwall.welcomed' }, ALL_PRESENT],
    effects: [{ type: 'setFlag', flag: 'thorwall.welcomed' }, { type: 'completeQuest', quest: 'q_company', ending: 'default' }],
    goto: 'welcome',
  },
  { text: 'Ich kenne jetzt alle sieben.', conditions: [{ quest: 'q_company', stage: ['fire'] }, { notFlag: 'thorwall.welcomed' }, { not: ALL_PRESENT }], goto: 'later' },
  { text: 'Wo finde ich die anderen?', conditions: [{ quest: 'q_company', stage: ['meet'] }], goto: 'company_accept' },
  { text: 'Sieh dir dieses Silbererz an. Es stammt aus dem alten Stollen.', conditions: [{ hasItem: 'silver_ore' }], goto: 'ore' },
  { text: 'Was sucht ein Zwergenkleriker in diesem Tal?', goto: 'purpose' },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.thorwall',
  npc: 'thorwall',
  plainMood: true,
  entries: [
    { when: [{ any: [{ notFlag: 'met.thorwall' }, { notVisited: 'dlg.thorwall.intro' }] }], node: 'intro' },
    { node: 'start' },
  ],
  nodes: {
    intro: {
      text: [{ text: 'Thorwall, Kleriker. Wir lagern zu siebt östlich der Brücke am Fluss und bleiben, bis die Klamm nach Hohenstein wieder offen ist. Ich suche den, der in diesem Tal für Fremde zuständig ist. Weißt du, wer das ist?' }],
      options: hub(),
    },
    start: {
      text: [
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: '{player}. Dein Platz ist frei. Setz dich – und sag mir, ob ich heute etwas für dich tun kann. Ich stehe noch in deiner Schuld.' },
        { when: [{ npcAt: 'temple.aisle' }], text: '(Er beendet ein leises Gebet und steht auf.) Das Morgenlicht hat hier das Hausrecht, ich bin nur Gast. Worum geht es, {player}?' },
        { when: [{ npcAt: 'smithy.floor' }], text: '(Er betrachtet eine Zange auf der Werkbank.) Die Niete ist zwergisch, der Griff nicht. Ich wüsste gern, wer sie zuletzt neu gefasst hat. – Aber erst du. Worum geht es, {player}?' },
        { when: [{ npcAt: 'bridge.joint_t' }], text: '(Er steht am Widerlager der Brücke und fährt mit dem Daumen eine Fuge nach.) {player}. Worum geht es?' },
        { text: '{player}. Worum geht es?' },
      ],
      options: hub(),
    },
    hub: { text: [{ text: 'Weiter. Was noch?' }], options: hub() },
    aldric: {
      text: [{ text: 'Aldric, Rathaus. Gut – das ist eine Antwort, mit der ich arbeiten kann. Ich gehe zu ihm, sage, wer wir sind und wie lange wir bleiben, und frage, was er dafür erwartet. Danke. Das hätte mir im Dorf bisher niemand so gerade gesagt.' }],
      options: [BACK(), BYE()],
    },
    company_offer: {
      text: [{ text: 'Geradeheraus: Sieben Fremde, ein Lager am Fluss, und im Dorf wechselt man die Straßenseite. Das nützt keinem. Du gehst hier ein und aus. Sprich mit jedem von uns – einmal genügt. Wenn die Leute sehen, dass einer von hier mit uns redet, reden die anderen auch. Dafür hast du abends einen Platz an unserem Feuer, und ich schulde dir etwas. Mehr sage ich nicht zu, bevor ich weiß, was es dich kostet.' }],
      options: [
        { text: 'Abgemacht. Ich spreche mit allen sieben.', conditions: [{ quest: 'q_company', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_company' }], goto: 'company_accept' },
        BACK(),
        BYE(),
      ],
    },
    company_accept: {
      text: [{ text: 'Dann genau: Yaevis ist morgens am Ufer, tagsüber im Dämmerwald. Tibba fragt vormittags die Leute auf dem Markt aus und ist nachmittags auf dem Friedhof. Pelaios arbeitet vormittags im Lager und ist ab Mittag am Markt. Milo ist vormittags zwischen Markt und Schmiede unterwegs, nachmittags im Lager oder mit mir an der Brücke. Lionora liest – mittags im Tempel, sonst im Lager. Allanon räumt morgens die Weststraße frei und ist mittags in Lindenbruch. Ab halb acht am Abend sitzen alle am Feuer. Mich kennst du.' }],
      options: [BACK(), BYE()],
    },
    later: {
      text: [{ text: 'Gut. Dann halte ich Wort – aber am Feuer und vor allen sieben. Abends zwischen halb acht und halb zehn sitzen wir vollzählig im Lager. Zugesagt ist der Platz am Feuer, also bekommst du ihn am Feuer.' }],
      options: [BACK(), BYE()],
    },
    welcome: {
      mood: 'happy',
      text: [{ text: 'Setz dich – dorthin, das ist der achte Platz. (Milo rückt zur Seite, damit der Platz den Blick auf den Pfad hat. Pelaios schiebt wortlos eine Kiste hin. Allanon legt Holz nach. Yaevis nickt dir zu. Lionora fragt als Erste, wie dein Tag war. Tibba sieht einen Atemzug lang an dir vorbei und lächelt dann doch.) Hier. Jeder von uns trägt eine: sieben Kerben. Du bist keine Kerbe, {player}, aber du gehörst ans Feuer. Und ich stehe in deiner Schuld.' }],
      options: [BACK(), BYE()],
    },
    ore: {
      mood: 'thinking',
      text: [{ text: '(Er nimmt den Brocken, hält ihn ins Licht und dreht ihn langsam.) Sieh dir die Kante an: Das ist kein Bruch, das ist ein Ansatz. So setzt man bei uns das Eisen, wenn man die Ader schonen will. In diesem Stollen haben Zwerge gearbeitet, lange bevor das Dorf ihn „alt“ genannt hat. Eines muss ich wissen: Wo lag der Brocken – vorn am Mundloch oder tiefer drin?' }],
      options: [
        { text: 'Vorn, nicht weit vom Eingang.', conditions: [{ notFlag: 'thorwall.saw_ore' }], effects: [{ type: 'setFlag', flag: 'thorwall.saw_ore' }], goto: 'ore_front' },
        { text: 'Tiefer drin, hinter dem ersten Verbau.', conditions: [{ notFlag: 'thorwall.saw_ore' }], effects: [{ type: 'setFlag', flag: 'thorwall.saw_ore' }], goto: 'ore_deep' },
        BACK(),
        BYE(),
      ],
    },
    ore_front: {
      text: [{ text: 'Vorn. Dann hat ihn jemand hinausgetragen und fallen lassen – Erz wandert nicht von selbst zum Eingang. Das merke ich mir. Wenn du wieder hineingehst: Achte auf Zeichen in Kniehöhe, links vom Stoß. Dort schreibt, wer für die Nachkommenden schreibt.' }],
      options: [BACK(), BYE()],
    },
    ore_deep: {
      text: [{ text: 'Hinter dem Verbau. Dann war der Verbau nicht zum Stützen da, sondern zum Verschließen. Das merke ich mir. Wenn du wieder hineingehst: Achte auf Zeichen in Kniehöhe, links vom Stoß. Dort schreibt, wer für die Nachkommenden schreibt.' }],
      options: [BACK(), BYE()],
    },
    purpose: {
      text: [{ text: 'Zwei Dinge. Erstens der Weg nach Hohenstein; der ist zu, bis die Klamm frei ist. Zweitens die Brücke über den Silberlauf. Auf der Tafel steht, dass Zwerge vom Grauen Joch sie mitgebaut haben – und wo Zwerge bauen, hinterlassen sie Zeichen. Am Westpfeiler sitzt die dritte Fuge von unten anders als die übrigen. Milo soll sie sich ansehen. Wenn sich das öffnen lässt, möchte ich wissen, was darin liegt.' }],
      options: [
        { text: 'Soll ich mir die Fuge ansehen?', conditions: [{ quest: 'q_thorwall', status: 'notStarted' }], goto: 'joint_offer' },
        BACK(),
        BYE(),
      ],
    },
    joint_offer: {
      text: [{ text: 'Westliches Widerlager, flussaufwärts an der Nordseite, die dritte Fuge von unten. Alle anderen sind mit Kalk geschlossen; diese ist trocken gesetzt. Ich habe zu breite Finger dafür, und Milo hat zu viel Publikum – die Wache sieht ihm auf die Hände. Dir nicht. Frag Milo, wie man so etwas aufbekommt, und sieh nach. Was darin liegt, bringst du mir, und ich sage dir, was es ist. Das ist die Abmachung.' }],
      options: [
        { text: 'Abgemacht. Ich sehe nach.', conditions: [{ quest: 'q_thorwall', status: 'notStarted' }], effects: [{ type: 'startQuest', quest: 'q_thorwall' }], goto: 'joint_go' },
        BACK(),
        BYE(),
      ],
    },
    joint_go: {
      text: [{ text: 'Gut. Nicht mit Gewalt – wenn Zwerge etwas verschließen, soll es wieder aufgehen, nur nicht für jeden. Nachmittags stehen Milo und ich selbst dort; aber solange die Wache zusieht, fasst er nichts an.' }],
      options: [BACK(), BYE()],
    },
    wedge: {
      mood: 'thinking',
      text: [{ text: '(Er hält den Keil ins Licht und dreht ihn langsam.) Grünspan in jeder Kerbe: Den hatte seit dem Bau niemand mehr in der Hand. Das ist ein Schlusskeil vom Grauen Joch. Die Baumeister setzen ihn, wenn ein Werk fertig ist, und ritzen hinein, wofür es steht. Hier: „Gebaut für die, die nach dem Wächter kommen.“ Sie haben gewusst, dass Valdrun nicht ewig wacht. – Ich halte, was ich zusage: Thorgrim erfährt heute, dass du für mich arbeitest. Er kommt dir beim Preis entgegen.' }],
      options: [BACK(), BYE()],
    },
    adv_main: {
      text: [{ text: 'Was in der Chronik steht, und das genügt mir: Im Jahr 98 ließ Valdrun den Stollen schließen und zahlte den Bergleuten ihren Lohn auf drei Jahre. Wer so zahlt, gibt nichts auf – der verschließt etwas und kauft Schweigen. Geh nicht hinein, um zu holen. Geh hinein, um zu klären, was erwartet wird. Und achte auf Zeichen in Kniehöhe.' }],
      options: [BACK(), BYE()],
    },
    adv_prisoner: {
      text: [{ text: 'Dann zuerst das Wichtige: Wer hält ihn fest, und was will der dafür? Wer einen Käfig baut, will verhandeln, sonst bräuchte er keinen. Frag Pelaios – er wird wortkarg, wenn es um einen Jungen geht, aber er weiß, wie man so etwas löst, ohne dass der Gefangene den Preis zahlt.' }],
      options: [BACK(), BYE()],
    },
    council_later: {
      text: [{ text: 'Das gehört ans Feuer und vor alle sieben – eine Frage, die alle betrifft, hören alle. Abends zwischen halb acht und halb zehn sitzen wir vollzählig im Lager. Komm dann.' }],
      options: [BACK(), BYE()],
    },
    unknown: {
      text: [{ text: 'Dann sind wir schon zwei, die es nicht wissen. Wenn du es herausfindest, sag es mir – ich frage ungern zweimal an derselben Tür.' }],
      options: [BACK(), BYE()],
    },
    vigil_later: {
      text: [{ text: 'Das beschließen wir nicht zu zweit. Abends zwischen halb acht und halb zehn sitzen alle sieben am Feuer. Trag es dort vor, dann sagt jeder selbst, was er übernimmt.' }],
      options: [BACK(), BYE()],
    },
    council1: {
      text: [
        { text: 'Dann der Reihe nach. (Er wartet, bis alle sitzen.) Lionora sagt: Zwei sind gefallen, einer liegt unter dem Silber, und der Stollen wurde im Jahr darauf geschlossen. Erste Frage: Wer ist dafür zuständig? Der Vorsteher – der Stollen liegt auf Gemeindegrund, und die Chronik liegt in seinem Haus. An Aldric geht also nichts vorbei. Zweite Frage: Was erwartet das Dorf von uns? Bisher nichts. Das bleibt so, bis wir wissen, was dort unten liegt. Wer will etwas sagen?' },
      ],
      options: [
        NEXT('council2'),
        BYE(),
      ],
    },
    council2: {
      speaker: 'milo',
      mood: 'smug',
      text: [
        { when: [{ quest: 'q_milo', status: 'completed' }], text: '(Er rückt, bis er den Pfad sieht.) Ein Stollen, den einer zumacht, hat einen Eingang. Das ist der erste Vorschlag. Der zweite: Wo zieht die Luft? Ein Bergwerk atmet, sonst ersticken die Leute darin – irgendwo am Hang gibt es einen Wetterschacht. Ich sage nicht, dass wir ihn nehmen. Ich wüsste nur gern, wo er ist, bevor wir vorn hineingehen. Brakk kennt jeden Hang im Tal, und seit dem Handel mit dem Salz schuldet er mir eine Auskunft.' },
        { text: '(Er rückt, bis er den Pfad sieht.) Ein Stollen, den einer zumacht, hat einen Eingang. Das ist der erste Vorschlag. Der zweite: Wo zieht die Luft? Ein Bergwerk atmet, sonst ersticken die Leute darin – irgendwo am Hang gibt es einen Wetterschacht. Ich sage nicht, dass wir ihn nehmen. Ich wüsste nur gern, wo er ist, bevor wir vorn hineingehen.' },
      ],
      options: [
        NEXT('council3'),
        BYE(),
      ],
    },
    council3: {
      speaker: 'pelaios',
      text: [
        { text: '(Er schießt ein Seil auf, während er spricht.) Valdrun hat den Bergleuten drei Jahre Lohn gezahlt, damit sie schweigen. Für diesen Stollen hat also schon einmal jemand bezahlt. Ich will wissen, wer zahlt, wenn wir ihn aufmachen. Das Dorf, das darüber schläft? Der Junge, der die Kerzen hinunterträgt? Lautet die Antwort „die, die keiner gefragt hat“, bin ich nicht dabei. Fragen wir, bevor wir graben – dann halte ich das Seil.' },
      ],
      options: [
        NEXT('council4'),
        BYE(),
      ],
    },
    council4: {
      speaker: 'tibba',
      mood: 'thinking',
      text: [
        { when: [{ flag: 'tibba.answered' }], text: '(Ihr Blick bleibt hängen; diesmal fängt sie den Satz nicht neu an.) … Sie hört zu. Seit Lionora „unter dem Silber“ gesagt hat, hört sie sehr genau zu, und das tut sie nur, wenn sie etwas haben will. An der Warte hat sich mein Zeichen an einer Stelle gelöst. Wenn das, was oben liegt, Bindungen lockert – was tut dann das, was unten liegt? Ich will es wissen. Und ich will, dass jemand neben mir steht, wenn ich es herausfinde.' },
        { text: '(Ihr Blick bleibt hängen.) … Noch einmal von vorn. Hat einer von euch den Stollen selbst gesehen? Nicht davon gehört – gesehen? (Niemand antwortet.) Dachte ich. Dann wissen wir nichts. Ich will hinein, mit eigenen Augen. Und ich will, dass mir danach jemand sagt, ob ich still war.' },
      ],
      options: [
        NEXT('council5'),
        BYE(),
      ],
    },
    council5: {
      speaker: 'allanon',
      text: [
        { when: [{ quest: 'q_allanon', status: 'completed' }], text: '(Er legt Holz nach und bleibt stehen.) Ich gehe zuerst hinein. Nicht, weil ich es am besten kann – weil sich sonst keiner meldet und alle warten. Sagt mir vorher, was ich nicht anfassen soll. Und einer bleibt am Mundloch und ruft, wenn er von draußen etwas sieht, das ich drinnen übersehe. Am Wolfspfad habe ich gelernt, dass ich das brauche.' },
        { text: '(Er legt Holz nach und bleibt stehen.) Ich gehe zuerst hinein. Nicht, weil ich es am besten kann – weil sich sonst keiner meldet und alle warten. Sagt mir vorher, was ich nicht anfassen soll. Und einer bleibt am Mundloch und ruft, wenn er von draußen etwas sieht, das ich drinnen übersehe.' },
      ],
      options: [
        NEXT('council6'),
        BYE(),
      ],
    },
    council6: {
      speaker: 'yaevis',
      text: [
        { when: [{ quest: 'q_yaevis', status: 'completed' }], text: '(Sie zeichnet mit einem Halm in die Asche.) Fyra macht seit ihrer Rückkehr einen Bogen um die Stelle, an der der Bach aus dem Nordhang kommt. Das ist auch eine Spur. Und am Mundloch führen Abdrücke hinein und wieder heraus: klein, barfuß, mehrmals am Tag. Der Stollen ist nicht verlassen. Wer hineingeht, sollte wissen, dass er nicht der Erste ist – und dass ihn jemand kommen hört.' },
        { text: '(Sie zeichnet mit einem Halm in die Asche.) Am Mundloch führen Abdrücke hinein und wieder heraus: klein, barfuß, mehrmals am Tag. Der Stollen ist nicht verlassen. Wer hineingeht, sollte wissen, dass er nicht der Erste ist – und dass ihn jemand kommen hört.' },
      ],
      options: [
        NEXT('council7'),
        BYE(),
      ],
    },
    council7: {
      speaker: 'lionora',
      mood: 'thinking',
      text: [
        { text: '(Sie legt drei Kiesel in die Mitte.) Ihr habt alle gefragt, was wir tun sollen. Ich frage etwas anderes: Was geschah in dem Jahr zwischen dem Fall und dem Schließen? Valdrun hat den einen Stern gefasst und den anderen nicht. Hat er es nicht gekonnt – oder nicht gewollt? Solange wir das nicht wissen, ist jede Antwort unten im Stollen geraten. (Der Mond steht inzwischen über dem Wald. Sie sieht hin und sagt nichts mehr.)' },
      ],
      options: [
        { text: 'Und was ist nun abgemacht?', conditions: [{ quest: 'q_council', stage: ['council'] }], effects: [{ type: 'setFlag', flag: 'thorwall.council' }, { type: 'completeQuest', quest: 'q_council', ending: 'default' }], goto: 'council8' },
        BYE(),
      ],
    },
    council8: {
      mood: 'happy',
      text: [
        { text: 'Dann halte ich fest, was abgemacht ist. Zuständig ist der Vorsteher: Du sprichst mit Aldric, {player}, bevor einer von uns den Hang betritt. Milo sucht den Wetterschacht. Yaevis liest das Mundloch. Lionora und Tibba bleiben an der Frage, was in jenem Jahr geschah. Pelaios hält das Seil, und Allanon geht voraus – wenn es so weit ist, nicht früher. Und du gehst nicht mit leeren Händen hinunter: Jeder legt etwas dazu. (Sieben Hände legen etwas auf deinen Platz am Feuer.)' },
      ],
      options: [BACK(), BYE()],
    },
    marks: {
      mood: 'surprised',
      text: [{ text: '(Er nimmt das Blatt und hält es ins Licht.) Sauber abgezeichnet. Das ist die Schrift der Sippe Silberader – und so tief im Berg hat sie seit dem Mauern niemand mehr gelesen. Hör zu: „Der Turmherr kam zu jedem dunklen Mond und saß bei ihm, die Nacht hindurch. Er nahm nichts mit und ließ nichts da. Im dreizehnten Mond sang es nicht mehr. Wir mauerten ohne Hammer.“ – Ohne Hammer, {player}. Mit Holzkeilen und Lehm, damit kein Schlag durch den Fels geht. So mauert meine Sippe nur neben einer Wiege.' }],
      options: [BACK(), BYE()],
    },
    vigil_open: {
      text: [
        { when: [{ not: { quest: 'q_shaft', status: 'completed' } }], text: 'Milo geht nirgends hinein, wo es nur einen Weg hinaus gibt, und ich schicke niemanden dorthin, wo Milo nicht hingeht. Erst der Wetterschacht. Sprich mit ihm.' },
        { when: [{ not: { quest: 'q_tracks', status: 'completed' } }], text: 'Ich weiß noch nicht, wer am Mundloch ein und aus geht, und der Vorsteher weiß noch nicht, dass wir kommen. Zuständig ist er. Erst Yaevis, dann Aldric.' },
        { when: [{ not: { quest: 'q_year', status: 'completed' } }], text: 'Lionoras Frage ist offen. Solange wir nicht wissen, was der Turmherr in jenem Jahr getan hat, ist alles, was wir dort unten tun, geraten. Sprich mit ihr.' },
        { text: 'Die Abmachungen sind erfüllt. Jetzt will ich, dass du das Ding gesehen hast, bevor wir beschließen, was wir tun. Geh hinunter – durch das Tor oder durch Milos Schacht – und sieh es dir an. Fass es nicht an. Dann komm wieder.' },
      ],
      options: [BACK(), BYE()],
    },
    vigil1: {
      text: [{ text: '(Er stellt den Hammer ab, Kopf nach unten, und stützt beide Hände darauf.) Dann frage ich, wie immer, zuerst: Wer ist zuständig? Der Vorsteher – und der hat uns den Hang freigegeben. Was ist zu tun? Das, was der Turmherr tat: hingehen und dabeisitzen, bis es schläft. Nicht mauern, nicht handeln, nichts vortäuschen. Wer geht? Das sage nicht ich. Das sagt jeder selbst.' }],
      options: [NEXT('vigil2'), BYE()],
    },
    vigil2: {
      speaker: 'allanon',
      text: [{ text: '(Er steht schon und nimmt die Laterne vom Ast.) Ich gehe zuerst hin. Sagt mir, wenn ihr von hier aus etwas seht, das ich übersehe.' }],
      options: [NEXT('vigil3'), BYE()],
    },
    vigil3: {
      speaker: 'pelaios',
      text: [{ text: '(Er sieht nicht auf; das Seil läuft weiter durch seine Hände.) Sieben Nächte, sieben Leute. Was zahlt das Dorf dafür? Nichts, ich weiß. Gut. Dann zahlt auch keiner drauf, und danach sind wir mit dem Tal quitt. Ich nehme die zweite Nacht und prüfe vorher jeden Knoten.' }],
      options: [NEXT('vigil4'), BYE()],
    },
    vigil4: {
      speaker: 'milo',
      text: [{ text: '(Er rückt, bis er den Pfad sieht.) Die dritte. Aber ich sitze unter dem Schacht, nicht vor dem Stein. Von dort sehe ich beide Wege.' }],
      options: [NEXT('vigil5'), BYE()],
    },
    vigil5: {
      speaker: 'yaevis',
      text: [{ text: '(Sie legt einen Halm quer über den Pfad.) Die vierte. Fyra bleibt draußen am Mundloch; sie hört eher als ich, wer kommt.' }],
      options: [NEXT('vigil6'), BYE()],
    },
    vigil6: {
      speaker: 'lionora',
      text: [{ text: '(Sie zählt Kiesel ab.) Die fünfte fällt auf den dunklen Mond. Die möchte ich. Ich will sehen, was es tut, wenn nichts es ansieht.' }],
      options: [NEXT('vigil7'), BYE()],
    },
    vigil7: {
      speaker: 'tibba',
      mood: 'thinking',
      text: [{ text: '(Sie setzt an, hält inne und fängt noch einmal an.) Die sechste. Ich helfe euch. Fragt mich nachher noch mal, warum ich eben so still war.' }],
      options: [NEXT('vigil8'), BYE()],
    },
    vigil8: {
      text: [{ text: '(Er nickt.) Die siebte ist meine. Und die achte, {player}, ist deine: Die Frage kam mit dir ans Feuer, also hörst du auch die Antwort.' }],
      options: [
        { text: 'Dann halten wir Wache.', conditions: [{ notFlag: 'thorwall.vigil_ready' }], effects: [{ type: 'setFlag', flag: 'thorwall.vigil_ready' }, { type: 'setFlag', flag: 'main.ready' }], goto: 'vigil9' },
        BYE(),
      ],
    },
    vigil9: {
      mood: 'happy',
      text: [{ text: 'Abgemacht. Geh hinunter und setz dich davor. Mehr ist es nicht, und es ist schwerer, als es klingt: Du tust nichts. Allanon kommt nach und löst dich ab; wir zählen die Nächte hier am Feuer, mit Lionoras Kieseln. (Er hebt den Hammer wieder auf.) Und wenn du unten noch etwas anderes in der Hand hast – eine Kerze, Keile, eine Kassette –, dann entscheidest du dort. Das nehmen wir dir nicht ab.' }],
      options: [BACK(), BYE()],
    },
  },
};
