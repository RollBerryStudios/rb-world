import type { Condition, DialogDef, DialogOption, Requirement } from '../types';
import { atStage } from '../quests';
import { talent, xp } from './hurdles';
import { MAIN_VEX } from './mainStory';

/**
 * Vex – tieflingische „Sammlerin vergessenen Wissens“, Gast im Goldenen Krug.
 * Kann q_ruin starten, kauft das Sternenamulett (90 Gold) oder bindet es an den Spieler.
 * „Antworten“: vier Talent-Optionen ([Menschenkenntnis], [Arkanes Wissen], [Täuschen], [Einschüchtern]) – jede
 * enthüllt ein Stück ihrer Geschichte; ihr wahres Motiv erfährt auch, wer nach Valdruns Tagebuch fragt.
 * Reagiert auf rumor.vex_coins (Berthold), Kriminelle (die Stadt ohne Karte), Schurken und Magier.
 */
const D = 'dlg.vex';
const REVEALS = ['reveal_motive', 'reveal_arcana', 'reveal_bluff', 'reveal_threat'];
/** Mindestens eine Antwort ist noch offen */
const ANSWERS_LEFT = { not: { all: REVEALS.map((n) => ({ visited: `${D}.${n}` })) } };
const HAS_AMULET: Requirement = { cond: { hasItem: 'amulet_star' }, reason: 'Du hast das Sternenamulett nicht dabei.' };
const BEFORE_DECIDE = ['investigate', 'read_tablet', 'open_seal', 'find_source'];
/** Tagsüber liest Vex an der Brücke bzw. im Tempel. */
const AT_BRIDGE: Condition = { npcAt: 'bridge.e' };
const AT_TEMPLE: Condition = { npcAt: 'temple.pew2' };
/** von Vex’ alten Silbermünzen weiß, wem Berthold oder Rosa davon erzählt hat */
const KNOWS_COINS: Condition = { any: [{ flag: 'rumor.vex_coins' }, { visited: 'dlg.rosa.vex' }] };
/** an ihrem Tisch im Goldenen Krug */
const AT_TABLE: Condition = { npcAt: 'tavern.seat9' };

const HUB: DialogOption[] = [
  // ── Hauptgeschichte „Was aus den Sternen fällt“ (mainStory.ts) ──
  ...MAIN_VEX.options,
  // ── Quest „Das Flüstern der Alten Warte“ ──
  {
    text: 'Ich war in der Warte. Ich habe das hier gefunden.',
    conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { hasItem: 'amulet_star' }],
    effects: [{ type: 'startQuest', quest: 'q_ruin' }],
    goto: 'amulet_found',
  },
  {
    text: 'Ich habe die Quelle der Lichter gefunden.',
    conditions: [...atStage('q_ruin', ...BEFORE_DECIDE), { hasItem: 'amulet_star' }],
    effects: [{ type: 'setStage', quest: 'q_ruin', stage: 'decide' }],
    goto: 'amulet',
  },
  { text: 'Reden wir über das Amulett.', conditions: [...atStage('q_ruin', 'decide'), { hasItem: 'amulet_star' }], goto: 'amulet' },
  { text: 'Was weißt du über die Warte?', conditions: [...atStage('q_ruin', ...BEFORE_DECIDE), { notItem: 'amulet_star' }], goto: 'ruin_hints' },
  // ── Themen ──
  { text: 'Was führt dich nach Eichenfurt?', goto: 'why' },
  { text: 'Woher kommst du eigentlich?', goto: 'origin' },
  { text: 'Wie lebt es sich hier als Tiefling?', conditions: [{ race: 'tiefling' }], goto: 'tiefling' },
  { text: 'Was hältst du von den Leuten hier?', goto: 'people' },
  { text: 'Ich habe Fragen an dich – und ich hätte gern klare Antworten.', conditions: [{ notFlag: 'vex.leaving' }, ANSWERS_LEFT], goto: 'probe' },
  {
    text: 'Berthold sagt, du wolltest ihm Silber zum Einschmelzen verkaufen.',
    conditions: [{ flag: 'rumor.vex_coins' }, { notVisited: `${D}.coins_confronted` }],
    goto: 'coins_confronted',
  },
  {
    text: 'Die Stadt, die auf keiner Karte steht – ich kenne ihre Gassen.',
    conditions: [{ background: 'criminal' }, { visited: `${D}.origin` }, { notVisited: `${D}.criminal` }],
    goto: 'criminal',
  },
  { text: 'Du liest ein Tagebuch, ich lese Zauberbücher.', conditions: [{ class: 'wizard' }, { visited: `${D}.book` }, { notVisited: `${D}.wizard` }], goto: 'wizard' },
  { text: 'Dein Mantel hat ein doppeltes Futter. Hübsche Arbeit.', conditions: [{ class: 'rogue' }, { notVisited: `${D}.rogue` }], goto: 'rogue' },
  { text: 'Ich will dich nicht länger stören.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'vex',
  entries: [{ when: [{ notFlag: 'met.vex' }], node: 'first' }, { node: 'start' }],
  nodes: {
    ...MAIN_VEX.nodes,
    first: {
      mood: 'smug',
      text: [
        {
          when: [{ hasItem: 'amulet_star' }],
          text: 'Oh. Oh, sieh einer an. Ich höre es singen, bis hierher. Ich bin Vex – und du trägst etwas bei dir, das ich seit sehr langer Zeit suche.',
        },
        {
          when: [{ race: 'tiefling' }],
          text: 'Sieh an. Noch jemand mit Hörnern in diesem Dorf – die Leute werden bald glauben, wir verschwören uns. … Tun wir das? Wer weiß. Ich bin Vex, Sammlerin vergessenen Wissens.',
        },
        {
          text: 'Oh. Ein neues Gesicht, und eines, das nicht sofort wegschaut. Wie erfrischend. Ich bin Vex, Sammlerin vergessenen Wissens. Und du bist {player}, nicht wahr? Man spricht schon von dir.',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'smug',
      text: [
        {
          when: [{ flag: 'vex.leaving' }],
          text: 'Meine Bücher sind gepackt, mein Zimmer ist bezahlt. Morgen früh bin ich fort, {player}. Es war mir ein Vergnügen – ein ausgesprochen einträgliches.',
        },
        {
          when: [{ hasItem: 'amulet_star' }],
          text: 'Da ist es. Ich höre es singen, bis hierher. Du hast es tatsächlich gefunden.',
        },
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Du hast ihn der Priesterin gegeben. Natürlich hast du das. Edel, berechenbar und so furchtbar … verschwenderisch.',
        },
        {
          when: [{ flag: 'amulet.kept' }],
          text: 'Er steht dir. Wirklich. Pass nur auf, dass du nicht irgendwann ihm gehörst.',
        },
        {
          when: [AT_BRIDGE],
          text: 'Der Silberlauf. Wusstest du, dass Valdrun mit seinem Wasser die Tinte für seine Siegel mischte? Mit Flusswasser und Sternenstaub, sagt man. Nun – was willst du?',
        },
        {
          when: [AT_TEMPLE],
          text: 'Psst. Wir sind in einem Tempel. Die Priesterin hört alles – besonders das, was sie nicht hören soll. Was gibt’s?',
        },
        { when: [AT_TABLE], text: '{player}. Setz dich. Ich beiße nur, wenn man mich beim Lesen unterbricht. Oh – zu spät.' },
        { text: '{player}. Du hast eine Frage, das sehe ich dir an der Nasenspitze an. Nur zu.' },
      ],
      options: HUB,
    },
    hub: {
      mood: 'smug',
      text: 'Noch eine Frage? Ich sammle Fragen genauso gern wie Antworten.',
      options: HUB,
    },

    // ── Quest-Einstieg ──
    why: {
      mood: 'thinking',
      text: [
        {
          when: [{ quest: 'q_ruin', status: 'completed' }],
          text: 'Ich kam wegen eines Liedes, das nur ich hören konnte. Jetzt ist es verstummt – oder es singt woanders. Wie auch immer: Mein Grund, hier zu sein, schwindet.',
        },
        {
          text: 'Die Alte Warte. Etwas darin ruft, und ich bin nun einmal neugierig. Leider mag mich die Warte nicht: Siegel dieser Art spüren, was in einem fließt – und mein Blut riecht für sie nach Rauch.',
        },
      ],
      options: [
        {
          text: 'Soll ich für dich nachsehen?',
          conditions: [{ quest: 'q_ruin', status: 'notStarted' }, { notItem: 'amulet_star' }],
          goto: 'offer',
        },
        { text: 'Ich bin schon dabei – Aldric hat mich geschickt.', conditions: [{ quest: 'q_ruin', status: 'active' }], goto: 'already' },
        { text: 'Interessant.', goto: 'hub' },
      ],
    },
    offer: {
      mood: 'smug',
      text: 'Wie freundlich. Ja. Geh zur Warte im Dämmerwald, sieh nach, woher das Licht kommt. Lies, was die Alten in den Stein geschrieben haben – sie liebten Rätsel. Und was immer du dort findest: Zeig es zuerst mir. Ich zahle besser als jeder Dorfvorsteher.',
      options: [
        { text: 'Abgemacht. Ich sehe nach.', effects: [{ type: 'startQuest', quest: 'q_ruin' }], goto: 'accepted' },
        { text: 'Warum gehst du nicht selbst?', goto: 'offer_why' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    offer_why: {
      text: 'Ich sagte es doch: Die Siegel mögen mein Blut nicht. Beim letzten Versuch hat mich ein Stein drei Schritt weit geworfen, und mein Lieblingsumhang hat seitdem ein Brandloch. Du dagegen … du riechst nach nichts Besonderem. Das ist ein Kompliment.',
      options: [
        { text: 'Na gut. Ich sehe nach.', effects: [{ type: 'startQuest', quest: 'q_ruin' }], goto: 'accepted' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    accepted: {
      mood: 'smug',
      text: 'Wunderbar. Über die Brücke, durch den Wald, an der Lichtung vorbei den Hügel hinauf. Ach, und erzähl dem Vorsteher ruhig davon – er zahlt auch, und doppelt bezahlt schläft es sich besser.',
      options: [{ text: 'Bis bald, Vex.', goto: 'hub' }],
    },
    already: {
      text: 'Der Vorsteher? Wie … bürgerlich. Dann tu, was er sagt. Aber wenn du findest, was dort leuchtet – zeig es zuerst mir. Ich mache dir ein Angebot, das kein Rat der Welt überbieten kann.',
      options: [{ text: 'Mal sehen.', goto: 'hub' }],
    },
    ruin_hints: {
      mood: 'smug',
      text: [
        {
          when: [{ quest: 'q_ruin', stage: 'open_seal' }],
          text: 'Die Alten liebten Reihenfolgen. Mond, Fluss, Eiche – oder war es umgekehrt? Lies die Tafel noch einmal. Ich bin nicht dein Kindermädchen.',
        },
        {
          when: [{ quest: 'q_ruin', stage: 'find_source' }],
          text: 'Das Siegel ist offen? Ich habe es gespürt – wie ein Seufzen im Boden. Steig hinab. Und wenn du etwas Kaltes findest, das leuchtet … du weißt, wo du mich findest.',
        },
        {
          text: 'Valdrun war eitel. Er hat alles beschriftet, was stillhielt. Wenn du in der Warte bist, suche nach einer Tafel – er wird dir genau verraten, wie man in seine Gruft gelangt. Eitle Männer können nicht anders.',
        },
      ],
      options: [{ text: 'Danke für den Hinweis.', goto: 'hub' }],
    },

    // ── Quest: Amulett ──
    amulet_found: {
      mood: 'smug',
      text: 'Du warst schon dort, ganz ohne dass jemand dich geschickt hat. Ich wusste, dass du mir gefällst. Und da ist er: Valdruns Stern. Lass ihn mich ansehen … nur ansehen.',
      options: [
        {
          text: 'Sieh ihn dir an.',
          conditions: atStage('q_ruin', ...BEFORE_DECIDE),
          effects: [{ type: 'setStage', quest: 'q_ruin', stage: 'decide' }],
          goto: 'amulet',
        },
        { text: 'Sieh ihn dir an.', conditions: atStage('q_ruin', 'decide'), goto: 'amulet' },
        { text: 'Lieber nicht.', goto: 'hub' },
      ],
    },
    amulet: {
      mood: 'thinking',
      text: 'Ein Splitter von etwas, das vor tausend Jahren vom Himmel fiel und seither nach Hause will. Ich biete dir neunzig Gold – gutes, neues Gold. Oder, wenn du ihn behalten willst, binde ich ihn an dich; dann weicht die Kälte. Nur in einem Tempel verstauben soll er nicht.',
      options: [
        {
          text: 'Neunzig Gold. Abgemacht.',
          conditions: atStage('q_ruin', 'decide'),
          requires: [HAS_AMULET],
          effects: [
            { type: 'takeItem', item: 'amulet_star' },
            { type: 'giveGold', amount: 90 },
            { type: 'setFlag', flag: 'amulet.vex' },
            { type: 'setFlag', flag: 'vex.leaving' },
            { type: 'setFlag', flag: 'q_ruin.decided' },
          ],
          goto: 'sold',
        },
        {
          text: 'Binde ihn an mich. Ich behalte ihn.',
          conditions: atStage('q_ruin', 'decide'),
          requires: [HAS_AMULET],
          effects: [
            { type: 'takeItem', item: 'amulet_star' },
            { type: 'giveItem', item: 'amulet_star_bound' },
            { type: 'setFlag', flag: 'amulet.kept' },
            { type: 'setCurse', value: false },
            { type: 'setFlag', flag: 'q_ruin.decided' },
          ],
          goto: 'bound',
        },
        { text: 'Was willst du damit anfangen?', goto: 'purpose' },
        { text: 'Ich muss darüber nachdenken.', goto: 'hub' },
      ],
    },
    purpose: {
      mood: 'thinking',
      text: 'Anfangen? Ich will ihn verstehen. Er ruft nach seinesgleichen, und ich will wissen, wer antwortet. Gelehrte nennen das Forschung. Priesterinnen nennen es Ketzerei. Ich nenne es Dienstag.',
      options: [{ text: 'Zurück zum Amulett.', goto: 'amulet' }],
    },
    sold: {
      mood: 'smug',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Kluge Wahl. Hier – neunzig, gezählt und gewogen. Die Kälte in deinen Knochen? Die vergeht nicht von allein, fürchte ich. Die Priesterin hilft dir gewiss – gegen eine Spende. Ich reise ab, sobald der Morgen graut. Leb wohl, {player}.',
        },
        {
          text: 'Kluge Wahl. Hier – neunzig, gezählt und gewogen. Ich reise ab, sobald der Morgen graut. Leb wohl, {player}. Vielleicht kreuzen sich unsere Wege wieder – irgendwo, wo es mehr Sterne gibt.',
        },
      ],
      options: [{ text: 'Gute Reise, Vex.', goto: 'hub' }],
    },
    bound: {
      mood: 'thinking',
      text: 'Halt still. Sieh mir in die Augen … So. Er schlägt jetzt mit deinem Herzen, die Kälte ist fort. Schade – ich hätte ihn gern gehabt. Aber vielleicht ist er bei dir besser aufgehoben, als ich dachte. Vielleicht auch nicht. Wir werden sehen.',
      options: [{ text: 'Danke, Vex.', goto: 'hub' }],
    },

    // ── Antworten (Talente) ──
    probe: {
      mood: 'smug',
      text: 'Antworten. Wie erfrischend direkt. Dann frag – aber ich sage dir gleich: Ich verschenke nur, was ich doppelt habe. Und Wahrheiten habe ich selten doppelt. Du wirst sie dir verdienen müssen.',
      options: [
        {
          text: 'Du suchst nicht nur Wissen. Was willst du wirklich?',
          conditions: [{ notVisited: `${D}.reveal_motive` }],
          requires: [talent('menschenkenntnis')],
          effects: [xp('Vex’ wahres Motiv')],
          goto: 'reveal_motive',
        },
        {
          text: 'Die Siegel der Warte prüfen das Blut, nicht wahr?',
          conditions: [{ notVisited: `${D}.reveal_arcana` }],
          requires: [talent('arkanes')],
          effects: [xp('Valdruns Siegel verstanden')],
          goto: 'reveal_arcana',
        },
        {
          text: 'Elinor hat mir erzählt, dass du schon am Siegel warst.',
          conditions: [{ notVisited: `${D}.reveal_bluff` }],
          requires: [talent('taeuschen')],
          effects: [xp('Vex aus der Reserve gelockt')],
          goto: 'reveal_bluff',
        },
        {
          text: 'Genug der Rätsel. Rede – oder Rhogar hört davon.',
          conditions: [{ notVisited: `${D}.reveal_threat` }],
          requires: [talent('einschuechtern')],
          effects: [xp('Vex unter Druck gesetzt')],
          goto: 'reveal_threat',
        },
        {
          text: 'Valdruns Tagebuch – warum liegt dir so viel daran?',
          conditions: [{ notVisited: `${D}.reveal_motive` }, { visited: `${D}.book` }],
          goto: 'reveal_motive',
        },
        { text: 'Ein andermal.', goto: 'hub' },
      ],
    },
    reveal_motive: {
      mood: 'sad',
      text: '… Du bist aufmerksamer, als dir guttut. Gut. Meine Großmutter war Valdruns letzte Schülerin. Sie hat sein Tagebuch gerettet, als man die Warte versiegelte; Jahre später wurde es ihr gestohlen, und ich habe es zurückgeholt. Geblieben ist mir eine Frage: Wer antwortet, wenn der Stern ruft? Ich will es wissen. Nicht für Gold. Für sie.',
      options: [{ text: 'Noch eine Frage.', goto: 'probe', conditions: [ANSWERS_LEFT] }, { text: 'Danke für die Wahrheit.', goto: 'hub' }],
    },
    reveal_arcana: {
      mood: 'surprised',
      text: 'Sieh an, du kennst dich aus. Ja: Die Siegel prüfen das Blut. Valdrun hatte Grund, Leute wie mich fernzuhalten – sein Stern lockt alles an, was aus den unteren Ebenen stammt. Und meine Münzen? Silber aus dem alten Stollen im Nordwesten, von Zwergen geschürft und für Valdruns Wächter geprägt. Jede trägt einen Eid. Ich höre sie flüstern, wenn ich sie zähle.',
      options: [{ text: 'Noch eine Frage.', goto: 'probe', conditions: [ANSWERS_LEFT] }, { text: 'Das erklärt einiges.', goto: 'hub' }],
    },
    reveal_bluff: {
      mood: 'surprised',
      text: 'Hat sie das? … Dann hat sie gut aufgepasst, die alte Eule. Ja, ich war oben am Siegel, in der ersten Nacht nach meiner Ankunft. Der Stein hat mich zurückgeworfen, und mein Umhang hat Feuer gefangen. Aber ich habe ihn gehört, {player}. Den Stern. Er hat meinen Namen gesagt – den, den nicht einmal Berthold kennt.',
      options: [{ text: 'Noch eine Frage.', goto: 'probe', conditions: [ANSWERS_LEFT] }, { text: 'Das klingt nicht gut.', goto: 'hub' }],
    },
    reveal_threat: {
      mood: 'smug',
      text: 'Rhogar? Der Mann grüßt jeden Morgen einen Stein. … Na gut. Du meinst es ernst, und ich mag mein Zimmer. Ich bin nicht hier, um jemandem zu schaden. Ich bin hier, weil der Stern mich gerufen hat, schon bevor ich das Tal sah. Zufrieden? Dann hör auf, mich so anzusehen.',
      options: [{ text: 'Noch eine Frage.', goto: 'probe', conditions: [ANSWERS_LEFT] }, { text: 'Für den Moment.', goto: 'hub' }],
    },
    coins_confronted: {
      mood: 'worried',
      text: 'Berthold, der alte Schwätzer. Ja, ich wollte das Silber loswerden. Es flüstert. Jede Münze trägt den Eid von Hauptmann Varn und seinen Männern – Valdruns Wache –, und Eide sind schwer, wenn man sie in der Tasche trägt. Wenn du alte Münzen findest: Behalte sie nicht zu lange.',
      options: [
        {
          text: 'Danke für die Warnung.',
          once: true,
          effects: [xp('Der Eid im Silber', 25)],
          goto: 'hub',
        },
        { text: 'Du hättest sie behalten können.', goto: 'coins_why' },
      ],
    },
    coins_why: {
      mood: 'sad',
      text: 'Und mir jede Nacht anhören, wie tote Männer nach ihrem Hauptmann rufen? Ich sammle Wissen, {player}, keine Gespenster. Obwohl … manchmal ist das dasselbe.',
      options: [{ text: 'Verstehe.', goto: 'hub' }],
    },
    criminal: {
      mood: 'happy',
      text: 'Du kennst … Oh. Oh, das ist köstlich. Dann weißt du ja, dass man dort nicht nach Namen fragt, sondern nach Preisen. Unter Kollegen also: Valdruns Tagebuch habe ich dem Hehler abgekauft, der es meiner Großmutter gestohlen hatte. Mit Zinsen. Er wird nie wieder etwas stehlen. Er hat jetzt sehr zitternde Hände.',
      options: [
        {
          text: 'Ich werde mir merken, dich nicht zu bestehlen.',
          once: true,
          effects: [xp('Vex’ Vergangenheit', 25)],
          goto: 'hub',
        },
        { text: 'Erinnere mich, dich nie zu verärgern.', goto: 'hub' },
      ],
    },
    wizard: {
      mood: 'surprised',
      text: 'Ein Zauberbuch! Darf ich …? Nein, natürlich nicht, ich würde meines auch niemandem zeigen. Aber unter uns Gelehrten: Valdrun schrieb seine Siegel in Spiegelschrift. Falls du je eine seiner Tafeln liest, halt einen Spiegel daneben. Oswin hat mir übrigens seinen letzten verkauft. Pech.',
      options: [{ text: 'Danke für den Hinweis, Kollegin.', goto: 'hub' }],
    },

    rogue: {
      mood: 'surprised',
      text: 'Du hast es gesehen? Niemand sieht es. … Unter uns Leuten mit flinken Fingern: In dem alten Stollen soll eine Zwergentruhe stehen, mit einem Schloss, das sich zweimal dreht – erst links, dann rechts. Valdrun hat darüber geschrieben, mit großem Ärger. Er hat sie nie aufbekommen. Vielleicht hast du mehr Glück. Oder bessere Dietriche.',
      options: [{ text: 'Links, dann rechts. Danke, Kollegin.', goto: 'hub' }],
    },

    // ── Hintergrund ──
    origin: {
      text: 'Von hier und dort. Zuletzt aus einer Stadt, die auf keiner Karte steht, weil die Kartenzeichner sie nicht mögen. Davor aus einem Buch, das ich nicht hätte öffnen sollen.',
      options: [
        { text: 'Was für ein Buch?', goto: 'book' },
        { text: 'Und die alten Silbermünzen?', conditions: [KNOWS_COINS], goto: 'coins' },
        { text: 'Du redest gern in Rätseln.', goto: 'hub' },
      ],
    },
    book: {
      text: 'Ein Tagebuch. Valdruns, um genau zu sein – oder was davon übrig ist. Die letzte Seite endet mitten im Satz: „Der Stern ruft, und ich …“ Ich möchte wissen, wie der Satz weitergeht.',
      options: [
        { text: 'Und die alten Silbermünzen?', conditions: [KNOWS_COINS], goto: 'coins' },
        { text: 'Das erklärt einiges.', goto: 'hub' },
      ],
    },
    coins: {
      text: 'Die lagen zwischen den Seiten. Valdrun hat offenbar gern im Voraus bezahlt. Berthold beschwert sich nicht – Silber ist Silber, auch wenn ein Turm daraufgeprägt ist.',
      options: [{ text: 'Praktisch.', goto: 'hub' }],
    },
    tiefling: {
      mood: 'smug',
      text: 'Ganz gut, wenn man sich daran gewöhnt, dass Kinder Glücksbringer nach einem werfen. Berthold behandelt mich wie jeden Gast, das rechne ich ihm hoch an. Die Priesterin betet für mich. Laut. Unter uns, {player}: Lass sie schauen. Wir haben Schlimmeres überstanden als Blicke.',
      options: [{ text: 'Danke, Vex.', goto: 'hub' }],
    },
    people: {
      text: 'Berthold ist gastfreundlich, Oswin geschäftstüchtig, und die Priesterin hält mich für einen Dämon mit Lesebrille. Die Kräuterfrau mustert mich, als wäre ich Unkraut. Und Rhogar hat mir zugenickt. Ich glaube, das war ein Kompliment.',
      options: [{ text: 'Du beobachtest genau.', goto: 'hub' }],
    },
  },
};
