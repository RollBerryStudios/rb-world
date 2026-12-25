import type { Condition, DialogDef, DialogOption } from '../types';
import { atStage } from '../quests';
import { talent, xp } from './hurdles';
import { MAIN_ALDRIC } from './mainStory';

/**
 * Aldric von Eichenfurt – Dorfvorsteher. Auftraggeber von q_ruin und q_letter, Dorfangelegenheiten.
 * Nach q_goblins: höhere Belohnung ([Überreden] → +40 Gold, aldric.bonus_granted) oder bescheidener Verzicht
 * (jede Figur → EP, aldric.bonus_declined). [Gelehrter]: Valdruns Chronik (Hinweis auf die Runenreihenfolge).
 */
const D = 'dlg.aldric';
/** Dank für die Goblins: solange weder Bonus gezahlt noch verzichtet wurde */
const GOBLIN_THANKS_OPEN = [
  { quest: 'q_goblins', status: 'completed' as const },
  { notFlag: 'aldric.bonus_granted' },
  { notFlag: 'aldric.bonus_declined' },
];
const BEFORE_DECIDE = ['investigate', 'read_tablet', 'open_seal', 'find_source'];
/** Abends sitzt Aldric im Goldenen Krug, mittags dreht er seine Runde über den Markt. */
const EVENING: Condition = { npcAt: 'tavern.seat7' };
const NOON: Condition = { npcAt: ['market.n', 'market.e', 'market.s', 'market.w'] };
/** Am Schreibtisch im Rathaus (vormittags und nachmittags): Nur dort liegt die Chronik. */
const AT_DESK: Condition = { npcAt: 'townhall.*' };

const HUB: DialogOption[] = [
  // ── Hauptgeschichte „Was aus den Sternen fällt“ (mainStory.ts) ──
  ...MAIN_ALDRIC.options,
  // ── Quest „Das Flüstern der Alten Warte“ ──
  {
    text: 'Ich habe den Aushang über die Lichter gelesen.',
    conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { notItem: 'amulet_star' }, { flag: 'rumor.ruin_lights' }],
    goto: 'ruin_offer',
  },
  {
    text: 'Was beschäftigt den Vorsteher von Eichenfurt zurzeit?',
    conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { notItem: 'amulet_star' }, { notFlag: 'rumor.ruin_lights' }],
    goto: 'ruin_offer',
  },
  {
    text: 'Ich war schon in der Alten Warte – und habe das hier gefunden.',
    conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { hasItem: 'amulet_star' }],
    effects: [{ type: 'startQuest', quest: 'q_ruin' }],
    goto: 'ruin_amulet_found',
  },
  {
    text: 'Ich habe die Quelle der Lichter gefunden.',
    conditions: [...atStage('q_ruin', ...BEFORE_DECIDE), { hasItem: 'amulet_star' }],
    effects: [{ type: 'setStage', quest: 'q_ruin', stage: 'decide' }],
    goto: 'ruin_amulet',
  },
  {
    text: 'Wegen der Alten Warte …',
    conditions: [...atStage('q_ruin', ...BEFORE_DECIDE), { notItem: 'amulet_star' }],
    goto: 'ruin_progress',
  },
  { text: 'Was soll ich mit dem Amulett machen?', conditions: atStage('q_ruin', 'decide'), goto: 'ruin_advice' },
  {
    text: 'Der Stern ruht im Tempel. Die Lichter sind erloschen.',
    conditions: [...atStage('q_ruin', 'report'), { flag: 'amulet.temple' }],
    effects: [
      { type: 'setFlag', flag: 'q_ruin.reported' },
      { type: 'completeQuest', quest: 'q_ruin', ending: 'temple' },
    ],
    goto: 'report_temple',
  },
  {
    text: 'Ich habe das Amulett an Vex verkauft.',
    conditions: [...atStage('q_ruin', 'report'), { flag: 'amulet.vex' }],
    effects: [
      { type: 'setFlag', flag: 'q_ruin.reported' },
      { type: 'completeQuest', quest: 'q_ruin', ending: 'vex' },
    ],
    goto: 'report_vex',
  },
  {
    text: 'Ich trage das Amulett nun selbst.',
    conditions: [...atStage('q_ruin', 'report'), { flag: 'amulet.kept' }],
    effects: [
      { type: 'setFlag', flag: 'q_ruin.reported' },
      { type: 'completeQuest', quest: 'q_ruin', ending: 'kept' },
    ],
    goto: 'report_kept',
  },
  // ── Nach „Die Krummzahn-Bande“ ──
  { text: 'Die Goblinplage am Ostweg ist beendet.', conditions: GOBLIN_THANKS_OPEN, goto: 'goblins_thanks' },
  // ── Quest „Ein Brief für die Brückenwache“ ──
  { text: 'Kann ich dir sonst irgendwie helfen?', conditions: [{ quest: 'q_letter', status: 'notStarted' }], goto: 'letter_offer' },
  { text: 'Wo finde ich Rhogar noch mal?', conditions: [{ quest: 'q_letter', status: 'active' }], goto: 'letter_reminder' },
  // ── Themen ──
  { text: 'Wie steht es um das Dorf?', goto: 'village' },
  { text: 'Erzähl mir von Hadmar, dem Gründer.', goto: 'hadmar' },
  {
    text: 'Darf ich einen Blick in Valdruns Chronik werfen?',
    conditions: [{ background: 'sage' }, { notVisited: `${D}.chronicle` }, AT_DESK],
    goto: 'chronicle',
  },
  {
    // Die Chronik liegt im Rathaus: unterwegs, am Markt und im Krug kann Aldric sie nicht aufschlagen
    text: 'Darf ich einen Blick in Valdruns Chronik werfen?',
    conditions: [{ background: 'sage' }, { notVisited: `${D}.chronicle` }, { not: AT_DESK }],
    goto: 'chronicle_away',
  },
  { text: 'Ich will dich nicht länger aufhalten.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'aldric',
  entries: [{ when: [{ notFlag: 'met.aldric' }], node: 'first' }, { node: 'start' }],
  nodes: {
    ...MAIN_ALDRIC.nodes,
    first: {
      mood: 'happy',
      text: [
        {
          when: [{ hasItem: 'amulet_star' }],
          text: 'Ein neues Gesicht – und was leuchtet da an deinem Gürtel? Bei Hadmars Eiche … Verzeih. Aldric von Eichenfurt, Dorfvorsteher. Kommt das etwa aus der Alten Warte?',
        },
        {
          when: [{ race: 'dwarf' }],
          text: 'Willkommen in Eichenfurt! Die Zwerge vom Grauen Joch haben uns einst die Brücke gebaut – du bist hier also gewissermaßen unter Freunden. Aldric von Eichenfurt, Dorfvorsteher.',
        },
        {
          when: [{ race: 'dragonborn' }],
          text: 'Willkommen in Eichenfurt! Du hast nicht zufällig vor, als Brückenwache anzuheuern? Rhogar könnte Gesellschaft gebrauchen. Verzeih – Aldric von Eichenfurt, Dorfvorsteher.',
        },
        {
          text: 'Ah, ein neues Gesicht! Willkommen in Eichenfurt. Ich bin Aldric, Dorfvorsteher – Nachfahre des alten Hadmar, Verwalter von Steuern, Streitigkeiten und viel zu vielen Ratssitzungen.',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: atStage('q_ruin', 'report'),
          text: '{player}! Du bist zurück, und heil, wie ich sehe. Sprich – was ist in der Warte geschehen?',
        },
        {
          when: [{ quest: 'q_ruin', status: 'notStarted' }, { hasItem: 'amulet_star' }],
          text: 'Was leuchtet da an deinem Gürtel? Bei Hadmars Eiche … kommt das etwa aus der Alten Warte?',
        },
        {
          // Aufhänger der Hauptgeschichte: Er sagt selbst, dass er nicht schläft – die Antwort darauf fragt nur nach
          when: [{ quest: 'q_ruin', status: 'completed' }, { quest: 'q_main', status: 'notStarted' }],
          text: '{player}. Die Warte ist dunkel, und ich sollte schlafen wie ein Säugling. Ich tue es nicht. Aber das ist meine Sorge – was kann der Vorsteher für dich tun?',
        },
        {
          when: [EVENING],
          text: 'Ah, {player}. Selbst ein Dorfvorsteher braucht abends einen Krug. Setz dich – aber keine Ratsangelegenheiten nach dem zweiten Bier.',
        },
        {
          when: [NOON],
          text: 'Schöner Tag, nicht wahr? Ich drehe meine Runde über den Markt – irgendwer muss ja sehen, welche Pflastersteine wackeln.',
        },
        {
          when: [{ quest: 'q_ruin', status: 'completed' }, { level: 3 }],
          text: '{player}! Man spricht im ganzen Tal von dir – auf dem Markt, im Krug, sogar in meinen Ratssitzungen, und dort spricht man sonst nur über Zäune. Was kann der Vorsteher für dich tun?',
        },
        {
          when: [{ quest: 'q_ruin', status: 'completed' }, { quest: 'q_main', status: 'completed' }, { notFlag: 'main.end.sold' }],
          text: 'Warte und Stollen sind still, und ich schlafe wie ein Säugling. Was kann ich für dich tun, {player}?',
        },
        {
          when: [{ quest: 'q_ruin', status: 'active' }],
          text: '{player}! Gibt es Neuigkeiten von der Warte? Ich habe heute Nacht wieder kein Auge zugetan.',
        },
        { text: 'Willkommen zurück, {player}. Was kann der Vorsteher für dich tun?' },
      ],
      options: HUB,
    },
    hub: {
      mood: 'neutral',
      text: 'Noch etwas? Die nächste Ratssitzung beginnt erst in einer Stunde – leider.',
      options: HUB,
    },

    // ── Quest: Alte Warte ──
    ruin_offer: {
      mood: 'worried',
      text: 'Die Lichter. Seit dem letzten Neumond tanzen sie über der Alten Warte, blau wie Eis. Die Leute schließen nachts die Läden, die Kinder träumen schlecht, und Ida sagt, ihre Bienen fliegen im Kreis. Ich brauche jemanden, der nachsieht – jemanden mit Mut und Verstand.',
      options: [
        { text: 'Ich sehe mir die Warte an.', effects: [{ type: 'startQuest', quest: 'q_ruin' }], goto: 'ruin_accepted' },
        { text: 'Was weißt du über die Warte?', goto: 'ruin_history' },
        { text: 'Was springt für mich dabei heraus?', goto: 'ruin_pay' },
        { text: 'Nicht jetzt.', goto: 'hub' },
      ],
    },
    ruin_history: {
      text: 'Der Magier Valdrun hat sie vor Jahrhunderten gebaut, um das Tal „vor dem zu schützen, was aus den Sternen fällt“. Nach seinem Tod wurde sie versiegelt, dann verfiel sie. Die Chronik liegt im Rathaus aus – und Schwester Elinor weiß sicher mehr.',
      options: [
        { text: 'Gut, ich sehe nach.', effects: [{ type: 'startQuest', quest: 'q_ruin' }], goto: 'ruin_accepted' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    ruin_pay: {
      text: 'Fünfzig Gold aus der Dorfkasse. Mehr gibt der Säckel nicht her, seit die Brückenzölle ausgesetzt sind. Dafür hast du den Dank des ganzen Dorfes – und Berthold gibt bestimmt einen aus.',
      options: [
        { text: 'Abgemacht.', effects: [{ type: 'startQuest', quest: 'q_ruin' }], goto: 'ruin_accepted' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    ruin_accepted: {
      mood: 'happy',
      text: [
        {
          when: [{ quest: 'q_ruin', stage: 'find_source' }],
          text: 'Du warst schon dort und hast sogar das Siegel geöffnet? Hadmar steh uns bei! Dann steig hinab und finde heraus, woher das Licht kommt. Und komm heil zurück.',
        },
        {
          when: [{ quest: 'q_ruin', stage: 'open_seal' }],
          text: 'Du hast die Inschrift schon gelesen? Dann weißt du mehr als der ganze Rat zusammen. Finde heraus, was hinter diesem Siegel liegt.',
        },
        {
          text: 'Hadmar segne dich! Die Warte liegt im Dämmerwald: über die Brücke, an der Gabelung nach Norden, an der Mondlichtung vorbei den Hügel hinauf. Und falls du dort etwas findest, das leuchtet: Fass es nicht mit bloßen Händen an.',
        },
      ],
      options: [{ text: 'Ich gebe mein Bestes.', goto: 'hub' }],
    },
    ruin_progress: {
      mood: 'worried',
      text: [
        {
          when: [{ quest: 'q_ruin', stage: 'investigate' }],
          text: 'Warst du schon an der Warte? Über die Brücke, an der Gabelung nach Norden, an der Mondlichtung vorbei und den Hügel hinauf. Nimm eine Laterne mit, wenn es dunkel wird.',
        },
        {
          when: [{ quest: 'q_ruin', stage: 'read_tablet' }],
          text: 'Eine Inschrift, sagst du? Valdrun liebte Inschriften – angeblich hat er sogar seinen Kochtopf beschriftet. Sieh dich in der Ruine nach einer Steintafel um.',
        },
        {
          when: [{ quest: 'q_ruin', stage: 'open_seal' }],
          text: 'Mond, Fluss, Eiche … das klingt wie ein altes Kinderlied. Die Runensteine in der Ruine – vielleicht muss man sie genau in dieser Reihenfolge berühren.',
        },
        {
          text: 'Eine Gruft unter der Warte! Hadmars Eiche … Geh hinab, aber sei vorsichtig. Und komm zurück, hörst du?',
        },
      ],
      options: [{ text: 'Ich bleibe dran.', goto: 'hub' }],
    },
    ruin_amulet_found: {
      mood: 'surprised',
      text: 'Du warst schon in der Warte – ohne Auftrag, ganz auf eigene Faust? Bei Hadmars Eiche, du hast Mut! Und das da … das ist also die Quelle der Lichter?',
      options: [
        {
          text: 'Ja. Es lag in einem Steinsarg in der Gruft.',
          conditions: atStage('q_ruin', ...BEFORE_DECIDE),
          effects: [{ type: 'setStage', quest: 'q_ruin', stage: 'decide' }],
          goto: 'ruin_amulet',
        },
        { text: 'Ja. Es lag in einem Steinsarg in der Gruft.', conditions: atStage('q_ruin', 'decide'), goto: 'ruin_amulet' },
        { text: 'Darüber reden wir später.', goto: 'hub' },
      ],
    },
    ruin_amulet: {
      mood: 'worried',
      text: 'Ein Amulett mit einem Stein, der wie ein Stern glüht … und eiskalt, sagst du? Davon verstehe ich nichts, und ich will es auch nicht in meinem Rathaus haben. Bring es zu Schwester Elinor. Oder – wenn du der Tieflingsgelehrten traust – zu Vex. Dann komm zu mir zurück.',
      options: [{ text: 'Ich entscheide mich und komme wieder.', goto: 'hub' }],
    },
    ruin_advice: {
      text: 'Das kann ich dir nicht abnehmen. Schwester Elinor versteht mehr von solchen Dingen als jeder andere im Tal. Und Vex … nun, sie wird dir sicher ein Angebot machen. Entscheide weise – und dann komm zu mir.',
      options: [{ text: 'Ich verstehe.', goto: 'hub' }],
    },
    report_temple: {
      mood: 'happy',
      text: 'Im Tempel, bei Elinor? Dann ist er dort, wo er hingehört. Heute Nacht werde ich zum ersten Mal seit Wochen durchschlafen. Hier – fünfzig Gold, wie versprochen, und der Dank von ganz Eichenfurt.',
      options: [{ text: 'Es war mir eine Ehre.', goto: 'hub' }],
    },
    report_vex: {
      mood: 'sad',
      text: 'An Vex. Verkauft. … Nun, das Licht ist fort aus unserem Tal, und darum hatte ich dich gebeten. Ich hoffe nur, es taucht nicht anderswo wieder auf. Hier sind deine fünfzig Gold.',
      options: [{ text: 'Danke, Vorsteher.', goto: 'hub' }],
    },
    report_kept: {
      mood: 'worried',
      text: 'Du trägst ihn? Am eigenen Leib? Hadmar steh uns bei … Nun, das Tal ist ruhig, und darum hatte ich dich gebeten. Fünfzig Gold, wie versprochen. Aber tu mir einen Gefallen: Leuchte nachts nicht zu hell, sonst erschrecken sich die Leute.',
      options: [{ text: 'Ich gebe mir Mühe.', goto: 'hub' }],
    },

    // ── Nach der Krummzahn-Bande ──
    goblins_thanks: {
      mood: 'happy',
      text: [
        {
          when: [{ flag: 'goblins.parley_paid' }],
          text: 'Krummzahn hat Gold genommen und ist über die Berge gezogen – mit deinem Gold, sagt Rhogar. Kein Tropfen Blut, keine verbrannten Höfe. Seit gestern rollen wieder Karren über den Ostweg, und Oswin hat mir zum ersten Mal seit Wochen freiwillig Steuern gezahlt. Das Dorf steht in deiner Schuld – wieder einmal.',
        },
        {
          text: 'Abgezogen, ohne Blutvergießen. Rhogar war beeindruckt, und Rhogar ist sonst nur von Schlusssteinen beeindruckt. Die Karren rollen wieder über den Ostweg. Das Dorf steht in deiner Schuld – wieder einmal.',
        },
      ],
      options: [
        {
          text: 'Rhogars Sold deckt kaum, was mich die Sache gekostet hat.',
          conditions: [{ notFlag: 'aldric.bonus_granted' }, { notFlag: 'aldric.bonus_declined' }],
          requires: [talent('ueberreden')],
          effects: [
            { type: 'giveGold', amount: 40 },
            { type: 'setFlag', flag: 'aldric.bonus_granted' },
            xp('Aldric überzeugt'),
          ],
          goto: 'bonus_granted',
        },
        {
          text: 'Ich will nichts weiter. Die Dorfkasse braucht es dringender.',
          conditions: [{ notFlag: 'aldric.bonus_granted' }, { notFlag: 'aldric.bonus_declined' }],
          effects: [
            { type: 'setFlag', flag: 'aldric.bonus_declined' },
            xp('Verzicht zugunsten des Dorfes', 25),
          ],
          goto: 'bonus_declined',
        },
        { text: 'Es war mir eine Ehre.', goto: 'hub' },
      ],
    },
    bonus_granted: {
      text: 'Du hast recht, und ich schäme mich ein wenig, dass ich nicht selbst daran gedacht habe. Rhogar zahlt aus der Wachkasse, nicht aus der Dorfkasse – und seit die Händler wieder kommen, klingelt es auch in der Dorfkasse ein wenig. Vierzig Gold. Und mein Dank obendrein.',
      options: [{ text: 'Danke, Vorsteher.', goto: 'hub' }],
    },
    bonus_declined: {
      mood: 'surprised',
      text: '… Weißt du, wie selten ich das höre? In dreißig Jahren als Vorsteher kein einziges Mal. Hadmar hätte dich gemocht. „Ein Dorf ist so stark wie die Hände, die es halten“ – und deine halten mehr als die meisten.',
      options: [{ text: 'Es ist auch mein Dorf geworden.', goto: 'hub' }],
    },

    // ── Gelehrte: Valdruns Chronik ──
    chronicle: {
      mood: 'happy',
      text: 'Jemand, der freiwillig die Chronik lesen will? In meinem Rathaus? Bitte, bitte, nimm Platz! Die Seiten über Valdrun sind die einzigen, die keiner je aufgeschlagen hat. Sieh nur, hier am Rand: drei kleine Zeichen, Mond, Welle, Blatt – und Pfeile dazwischen. Ich hielt das immer für Kritzeleien eines Schreibers.',
      options: [
        {
          text: 'Mond, dann Fluss, dann Eiche. Das ist eine Reihenfolge.',
          once: true,
          effects: [xp('Valdruns Randnotiz entziffert')],
          goto: 'chronicle2',
        },
        { text: 'Danke, Vorsteher.', goto: 'hub' },
      ],
    },
    chronicle_away: {
      mood: 'happy',
      text: 'Jemand, der freiwillig die Chronik lesen will? Die Seiten über Valdrun hat noch keiner aufgeschlagen! Sie liegt im Rathaus auf meinem Tisch. Komm vormittags oder am Nachmittag dorthin, dann blättern wir zusammen.',
      options: [{ text: 'Ich komme ins Rathaus.', goto: 'hub' }],
    },
    chronicle2: {
      mood: 'surprised',
      text: 'Eine Reihenfolge? Wofür? … Die Runensteine in der Warte! Bei Hadmars Eiche – dreihundert Jahre liegt das hier, und keiner hat es gesehen. Merk es dir gut. Und erzähl Elinor nichts davon, sonst liest sie mir beim nächsten Rat die ganze Chronik vor.',
      options: [{ text: 'Mein Wort darauf.', goto: 'hub' }],
    },

    // ── Quest: Brief ──
    letter_offer: {
      text: 'Tatsächlich, ja. Ich habe einen Brief an Rhogar, unseren Brückenwächter. Ratsangelegenheiten – nichts Aufregendes, aber er sollte ihn bald bekommen, und meine Knie mögen den Weg zur Brücke nicht mehr. Bringst du ihn hin?',
      options: [
        {
          text: 'Gib her, ich bringe ihn hin.',
          conditions: [{ quest: 'q_letter', status: 'notStarted' }],
          effects: [
            { type: 'startQuest', quest: 'q_letter' },
            { type: 'giveItem', item: 'letter_elder' },
          ],
          goto: 'letter_given',
        },
        { text: 'Ein andermal.', goto: 'hub' },
      ],
    },
    letter_given: {
      mood: 'happy',
      text: 'Danke. Rhogar steht tagsüber an der Brücke, östlich vom Markt. Abends geht er mit der Laterne Streife durchs Dorf. Und nicht öffnen – das Siegel merkt sich, wer daran herumfingert.',
      options: [{ text: 'Mein Wort darauf.', goto: 'hub' }],
    },
    letter_reminder: {
      text: 'Tagsüber an der Silberlaufbrücke, östlich vom Markt – du erkennst ihn an den roten Schuppen und dem Gesicht, das noch nie gelächelt hat. Abends geht er Streife durchs Dorf.',
      options: [{ text: 'Danke.', goto: 'hub' }],
    },

    // ── Themen ──
    village: {
      mood: 'worried',
      text: 'Eichenfurt ist ein gutes Dorf. Aber ein Vorsteher hat immer Sorgen – heute sind es drei.',
      options: [
        { text: 'Erzähl mir von den Brückenzöllen.', goto: 'tolls' },
        { text: 'Wie steht es um die Ernte?', goto: 'harvest' },
        { text: 'Und die Lichter im Wald?', goto: 'lights' },
        { text: 'Das genügt mir.', goto: 'hub' },
      ],
    },
    tolls: {
      text: 'Ich habe die Zölle ausgesetzt, bis der Graf die Straße nach Hohenstein ausbessert. Ohne Straße keine Händler, ohne Händler keine Zölle, ohne Zölle kein Geld für die Straße. Ein Kreis, so rund wie Bertholds Bauch.',
      options: [{ text: 'Und die anderen Sorgen?', goto: 'village' }],
    },
    harvest: {
      text: 'Tilda sagt, der Weizen steht gut, und Wendels Mühle läuft – ohne die beiden wäre dieses Dorf längst verhungert. Aber mit dem Westpass verschüttet bekommen wir kein Salz aus den Bergen. Es wird ein Winter mit fadem Brot.',
      options: [{ text: 'Und die anderen Sorgen?', goto: 'village' }],
    },
    lights: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Die Lichter? Fort, dank dir. Elinor sagt, das Morgenlicht im Tempel sei heller denn je. Ich verstehe nichts davon, aber ich schlafe wieder.',
        },
        {
          when: [{ quest: 'q_ruin', status: 'completed' }],
          text: 'Erloschen, dank dir. Das Dorf atmet auf. Nur Jasper behauptet, er hätte sie gestern wieder gesehen – aber Jasper hat auch schon einen sprechenden Hecht gesehen.',
        },
        {
          when: [{ quest: 'q_ruin', status: 'active' }],
          text: 'Die Lichter rauben mir den Schlaf. Ich vertraue darauf, dass du herausfindest, was dahintersteckt.',
        },
        {
          text: 'Die Lichter an der Alten Warte rauben mir den Schlaf. Ich bräuchte jemanden, der dort nach dem Rechten sieht.',
        },
      ],
      options: [
        { text: 'Erzähl mir mehr darüber.', conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { notItem: 'amulet_star' }], goto: 'ruin_offer' },
        { text: 'Und die anderen Sorgen?', goto: 'village' },
      ],
    },
    hadmar: {
      mood: 'thinking',
      text: 'Mein Urahn Hadmar pflanzte an der Furt eine Eiche und schwor, das Dorf werde bestehen, solange der Baum steht. Der Baum fiel vor langer Zeit einem Blitz zum Opfer – aber das erzählen wir nicht so gern. Sein Grab liegt neben dem Tempel.',
      options: [
        { text: 'Und das Dorf steht trotzdem noch.', goto: 'hadmar2' },
        { text: 'Danke für die Geschichte.', goto: 'hub' },
      ],
    },
    hadmar2: {
      text: 'Eben! Auf seinem Grabstein steht: „Ein Dorf ist so stark wie die Hände, die es halten.“ Ich glaube, der alte Hadmar wusste genau, dass Bäume umfallen. Hände nicht – solange man sie nicht loslässt.',
      options: [{ text: 'Ein weiser Mann.', goto: 'hub' }],
    },
  },
};
