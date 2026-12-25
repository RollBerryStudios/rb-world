import type { Condition, DialogDef, DialogOption, Effect } from '../types';
import { atStage } from '../quests';
import { talent, xp } from './hurdles';

/**
 * Ida Grünwiese – Bäuerin und Imkerin auf Hof Grünwiese. Schritte von q_mead, Hofladen.
 * Auftraggeberin von q_wolves (Wölfe vom Westhang): erklärt die friedlichen Wege (verscheuchen, beruhigen, Köder),
 * schenkt beim Annehmen zwei Fleischköder (mehr im Hofladen). Spuren deuten: [Tierkunde] (Schafe beruhigen) oder
 * ohne Hürde über Vaters Erzählungen → wolves.tracked. Bericht: vertrieben (driven) oder beruhigt (calmed).
 * Gastfreundschaft für Volkshelden (Rabatt über bg.folk_hero in merchants.ts).
 */
const D = 'dlg.ida';
const seen = (node: string) => `${D}.${node}`;
/** Beim Annehmen von q_wolves: zwei Fleischköder als Starthilfe */
const ACCEPT_WOLVES: Effect[] = [
  { type: 'startQuest', quest: 'q_wolves' },
  { type: 'giveItem', item: 'bait_meat', qty: 2 },
];
const WOLVES_OPEN = [...atStage('q_wolves', 'find_den', 'deal'), { not: { encounterDone: 'enc.wolves_den' } }];

const HUB: DialogOption[] = [
  // ── Quest „Met für den Goldenen Krug“ ──
  { text: 'Auf dem Hofweg steht ein Karren mit gebrochenem Rad. Ist das deiner?', conditions: [{ quest: 'q_mead', status: 'notStarted' }], goto: 'mead_cart' },
  { text: 'Berthold schickt mich. Wo bleibt sein Met?', conditions: atStage('q_mead', 'ask_ida'), goto: 'mead_cart' },
  { text: 'Was brauchst du noch mal?', conditions: atStage('q_mead', 'get_fitting'), goto: 'mead_reminder' },
  {
    text: 'Hier ist dein neuer Radbeschlag.',
    conditions: atStage('q_mead', 'bring_fitting'),
    requires: [{ cond: { hasItem: 'wheel_fitting' }, reason: 'Du hast den Radbeschlag nicht dabei.' }],
    effects: [
      { type: 'takeItem', item: 'wheel_fitting' },
      { type: 'giveItem', item: 'mead_barrel' },
      { type: 'setFlag', flag: 'q_mead.fitting_delivered' },
    ],
    goto: 'mead_barrel',
  },
  { text: 'Was mache ich mit dem Fass?', conditions: atStage('q_mead', 'deliver_barrel'), goto: 'mead_deliver' },
  {
    text: 'Berthold ist glücklich – der Met ist angekommen.',
    conditions: [{ quest: 'q_mead', status: 'completed' }, { notFlag: 'ida.gift_given' }],
    effects: [
      { type: 'giveItem', item: 'honey_cake', qty: 2 },
      { type: 'setFlag', flag: 'ida.gift_given' },
    ],
    goto: 'gift',
  },
  {
    text: 'Es tut mir leid, Ida. Wegen des Fasses.',
    conditions: [{ quest: 'q_mead', status: 'failed' }, { notVisited: seen('sold_sorry') }],
    goto: 'sold_sorry',
  },
  // ── Quest „Heulen am Waldrand“ ──
  {
    text: 'Die Wölfe sind fort – vertrieben, nicht getötet.',
    conditions: [...atStage('q_wolves', 'return'), { flag: 'wolves.driven_off' }],
    effects: [
      { type: 'setFlag', flag: 'wolves.reported' },
      { type: 'completeQuest', quest: 'q_wolves', ending: 'driven' },
    ],
    goto: 'wolves_driven',
  },
  {
    text: 'Das Rudel ist satt und friedlich. Es lässt deine Schafe in Ruhe.',
    conditions: [...atStage('q_wolves', 'return'), { flag: 'wolves.calmed' }, { notFlag: 'wolves.driven_off' }],
    effects: [
      { type: 'setFlag', flag: 'wolves.reported' },
      { type: 'completeQuest', quest: 'q_wolves', ending: 'calmed' },
    ],
    goto: 'wolves_calmed',
  },
  {
    // Rückfall: Gruppe gelöst, aber die Art (vertrieben/beruhigt) wurde nicht als Flag vermerkt – dann erzählt die Figur selbst
    text: 'Ich habe sie mit Lärm und Feuer über die Berge gejagt.',
    conditions: [...atStage('q_wolves', 'return'), { encounterDone: 'enc.wolves_den' }, { notFlag: 'wolves.driven_off' }, { notFlag: 'wolves.calmed' }],
    effects: [
      { type: 'setFlag', flag: 'wolves.driven_off' },
      { type: 'setFlag', flag: 'wolves.reported' },
      { type: 'completeQuest', quest: 'q_wolves', ending: 'driven' },
    ],
    goto: 'wolves_driven',
  },
  {
    text: 'Ich habe sie mit Ködern und ruhiger Hand besänftigt.',
    conditions: [...atStage('q_wolves', 'return'), { encounterDone: 'enc.wolves_den' }, { notFlag: 'wolves.driven_off' }, { notFlag: 'wolves.calmed' }],
    effects: [
      { type: 'setFlag', flag: 'wolves.calmed' },
      { type: 'setFlag', flag: 'wolves.reported' },
      { type: 'completeQuest', quest: 'q_wolves', ending: 'calmed' },
    ],
    goto: 'wolves_calmed',
  },
  { text: 'Wie steht es um deinen Hof, Ida?', conditions: [{ quest: 'q_wolves', status: 'notStarted' }, { notFlag: 'bounty.read' }], goto: 'wolves_offer' },
  { text: 'Am Wachturm hängt ein Kopfgeld für deine Wölfe.', conditions: [{ quest: 'q_wolves', status: 'notStarted' }, { flag: 'bounty.read' }], goto: 'wolves_offer' },
  {
    // Sicherung: Rudel bereits gelöst, ohne dass der Bau als Ort entdeckt wurde
    text: 'Ich war schon am Westhang. Das Rudel macht keinen Ärger mehr.',
    conditions: [...atStage('q_wolves', 'find_den'), { encounterDone: 'enc.wolves_den' }],
    effects: [{ type: 'setStage', quest: 'q_wolves', stage: 'return' }],
    goto: 'wolves_heard',
  },
  { text: 'Wegen der Wölfe …', conditions: WOLVES_OPEN, goto: 'wolves_progress' },
  {
    text: 'Ich weiß, wie es ist, wenn einem keiner hilft.',
    // erst, wenn Ida erzählt hat, dass sie den Hof allein führt
    conditions: [{ background: 'folk_hero' }, { visited: seen('farm') }, { notVisited: seen('folk_hero') }],
    goto: 'folk_hero',
  },
  // ── Hofladen & Themen ──
  { text: 'Was verkaufst du hier auf dem Hof?', effects: [{ type: 'openTrade', merchant: 'merchant.farm' }] },
  { text: 'Erzähl mir von deinen Bienen.', goto: 'bees' },
  { text: 'Führst du den Hof ganz allein?', goto: 'farm' },
  { text: 'Hast du Freunde im Dorf?', goto: 'friends' },
  { text: 'Ich will dich nicht länger aufhalten.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'ida',
  entries: [{ when: [{ notFlag: 'met.ida' }], node: 'first' }, { node: 'start' }],
  nodes: {
    first: {
      mood: 'surprised',
      text: [
        {
          when: atStage('q_mead', 'ask_ida'),
          text: 'Oh! Besuch! Entschuldige, ich hab Honig an den Fingern. Ida Grünwiese. Lass mich raten – Berthold schickt dich wegen des Mets?',
        },
        {
          when: [{ race: 'half_elf' }],
          text: 'Oh, noch {ein Halbelf|eine Halbelfe}! Dann weißt du ja, wie das ist: für die Elfen zu rund, für die Menschen zu spitz. Ida Grünwiese – willkommen auf meinem Hof!',
        },
        {
          text: 'Oh! Besuch! Entschuldige, ich hab Honig an den Fingern. Ida Grünwiese – willkommen auf Hof Grünwiese. Was führt dich so weit hier raus?',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ quest: 'q_mead', status: 'failed' }],
          text: 'Oh. Du bist es. Berthold war hier, ganz außer sich. Oswin will meinen Met jetzt in Flaschen nach Hohenstein verkaufen – mit seinem Namen drauf. Ich hab dir vertraut, weißt du?',
        },
        {
          when: [{ quest: 'q_mead', status: 'completed' }, { notFlag: 'ida.gift_given' }],
          text: '{player}! Berthold hat mir geschrieben – drei Seiten, nur über den Met. Ich glaube, er hat dabei geweint. Danke dir!',
        },
        {
          when: atStage('q_mead', 'bring_fitting'),
          text: 'Klirrt da etwas in deiner Tasche? Sag, dass es mein Radbeschlag ist!',
        },
        {
          when: atStage('q_mead', 'get_fitting'),
          text: 'Und? Hat Thorgrim schon den Hammer geschwungen? Die Bienen fragen auch schon.',
        },
        {
          when: atStage('q_wolves', 'return'),
          text: 'Du bist zurück! Und du siehst aus, als hättest du etwas erlebt. Sag schon – was ist am Westhang passiert?',
        },
        {
          when: [{ quest: 'q_wolves', status: 'active' }],
          text: 'Hörst du das? Nein? Gut. Wenn du nachts hier wärst, würdest du sie hören. Ich schlafe kaum noch.',
        },
        {
          when: [{ quest: 'q_wolves', status: 'completed' }, { npcAt: 'farm.yard' }, { hour: [19, 21] }],
          text: 'Siehst du die Schafe? Sie liegen im Gras, als gehöre ihnen die Welt. Seit die Wölfe fort sind, schlafen wir alle wieder – die Schafe, die Hühner und ich.',
        },
        {
          when: [{ npcAt: 'farm.yard' }, { hour: [5, 7] }],
          text: 'Guten Morgen! Die Hühner sind schon wach, die Bienen noch nicht. Die Klügeren von uns.',
        },
        { text: 'Schön, dich zu sehen, {player}! Brauchst du etwas vom Hof?' },
      ],
      options: HUB,
    },
    hub: {
      text: 'Sonst noch etwas? Die Kühe warten, aber sie sind geduldig.',
      options: HUB,
    },

    // ── Quest: Met ──
    mead_cart: {
      mood: 'worried',
      text: [
        {
          when: [{ quest: 'q_mead', status: 'notStarted' }],
          text: 'Meiner, leider. Der Radbeschlag ist gebrochen, mitten auf dem Hofweg. Der Met für Berthold, den Wirt vom Goldenen Krug, steht fertig im Keller, fünf Fässer, und ich kriege sie nicht ins Dorf. Er geht bestimmt schon die Wände hoch.',
        },
        {
          text: 'Auf dem Hofweg, da bleibt er! Der Radbeschlag am Karren ist gebrochen, mitten auf dem Weg. Bertholds Met steht fertig im Keller, fünf Fässer, und ich kriege sie nicht ins Dorf. Berthold geht bestimmt schon die Wände hoch.',
        },
      ],
      effects: [{ type: 'setFlag', flag: 'q_mead.ida_talked' }],
      options: [
        {
          text: 'Ich kümmere mich darum.',
          conditions: [{ quest: 'q_mead', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_mead' }],
          goto: 'mead_help',
        },
        { text: 'Ich besorge dir einen neuen Beschlag.', conditions: [{ quest: 'q_mead', status: 'active' }], goto: 'mead_help' },
        { text: 'Kann man den nicht flicken?', goto: 'mead_repair' },
        { text: 'Dafür habe ich gerade keine Zeit.', conditions: [{ quest: 'q_mead', status: 'notStarted' }], goto: 'hub' },
      ],
    },
    mead_repair: {
      mood: 'thinking',
      text: 'Mit Honig vielleicht? Nein – der Beschlag ist mittendurch. Das muss ein Schmied machen. Thorgrim im Dorf hat Vater früher alles beschlagen, was Räder hatte.',
      options: [
        {
          text: 'Dann gehe ich zu Thorgrim.',
          conditions: [{ quest: 'q_mead', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_mead' }],
          goto: 'mead_help',
        },
        { text: 'Dann gehe ich zu Thorgrim.', conditions: [{ quest: 'q_mead', status: 'active' }], goto: 'mead_help' },
        { text: 'Viel Glück damit.', conditions: [{ quest: 'q_mead', status: 'notStarted' }], goto: 'hub' },
      ],
    },
    mead_help: {
      mood: 'happy',
      text: 'Wirklich? Du bist ein Schatz! Thorgrims Schmiede liegt östlich vom Marktplatz, das Haus mit dem Amboss-Schild. Ich würde ja selbst gehen, aber die Bienen schwärmen, und die Kühe melken sich nicht von allein. Und sag Berthold, dass sein Met wartet!',
      options: [{ text: 'Bin schon unterwegs.', goto: 'hub' }],
    },
    mead_reminder: {
      text: 'Einen neuen Radbeschlag von Thorgrim, dem Schmied – östlich vom Markt. Ohne den rollt hier gar nichts. Außer meinen Augen, wenn ich an Berthold denke.',
      options: [{ text: 'Ich bin dran.', goto: 'hub' }],
    },
    mead_barrel: {
      mood: 'happy',
      text: 'Oh, ist der schön! Thorgrim ist ein Brummbär, aber ein Künstler. Einen Augenblick … So, der Karren läuft wieder. Hier – dieses Fass nimmst du gleich mit zu Berthold, das ist sein bester Jahrgang. Die anderen fahre ich morgen selbst.',
      options: [{ text: 'Ich bringe es ihm sofort.', goto: 'hub' }],
    },
    mead_deliver: {
      mood: 'happy',
      text: 'Ab damit zu Berthold in den Goldenen Krug! Und nicht unterwegs anzapfen – ich merk das am Gewicht. Ach, und lass dich nicht von Oswin beschwatzen. Der riecht Met auf eine Meile.',
      options: [{ text: 'Keine Sorge.', goto: 'hub' }],
    },
    gift: {
      mood: 'happy',
      text: 'Nein, nein, keine Widerrede – nimm die Honigkuchen. Frisch aus dem Ofen, mit Honig vom besten Stock. Du hast Berthold vor dem Verdursten gerettet und mich vor seinen Briefen.',
      options: [{ text: 'Danke, Ida!', goto: 'hub' }],
    },
    sold_sorry: {
      mood: 'sad',
      text: 'Schon gut. Gold ist Gold, und der Winter ist lang – ich verstehe das sogar. Aber nächstes Mal sag es mir ins Gesicht, ja? Das schulden sich Nachbarn.',
      options: [{ text: 'Versprochen.', goto: 'hub' }],
    },

    // ── Quest: Heulen am Waldrand ──
    wolves_offer: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'bounty.read' }],
          text: 'Du hast den Aushang gelesen? Gut – dann muss ich es nicht noch einmal erzählen, ohne zu heulen. Wölfe, {player}. Drei Schafe in zwei Wochen, immer nachts, immer von der unteren Weide. Ich hab Feuer gemacht, mit Töpfen geklappert und die halbe Nacht am Zaun gesessen. Sie kommen trotzdem.',
        },
        {
          text: 'Schlecht, wenn du es genau wissen willst. Wölfe, {player}. Drei Schafe in zwei Wochen, immer nachts, immer von der unteren Weide. Ich hab Feuer gemacht, mit Töpfen geklappert und die halbe Nacht am Zaun gesessen. Sie kommen trotzdem. Wenn das so weitergeht, hab ich im Frühjahr keine Wolle mehr – und keine Nerven.',
        },
      ],
      options: [
        {
          text: 'Ich kümmere mich um die Wölfe.',
          conditions: [{ quest: 'q_wolves', status: 'notStarted' }],
          effects: ACCEPT_WOLVES,
          goto: 'wolves_accepted',
        },
        { text: 'Weißt du, woher sie kommen?', goto: 'wolves_where' },
        { text: 'Das tut mir leid. Vielleicht später.', goto: 'hub' },
      ],
    },
    wolves_where: {
      text: 'Wenn ich das wüsste! Am Weidezaun im Süden sind Spuren, aber ich lese Bienenwaben, keine Pfoten. Vater konnte das. Er hätte dir gesagt, wo der Bau ist, noch bevor er seine Pfeife gestopft hätte.',
      options: [
        {
          text: 'Dann lese ich die Spuren für dich.',
          conditions: [{ quest: 'q_wolves', status: 'notStarted' }],
          effects: ACCEPT_WOLVES,
          goto: 'wolves_accepted',
        },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    wolves_accepted: {
      mood: 'happy',
      text: [
        {
          when: [{ quest: 'q_wolves', stage: ['deal', 'return'] }],
          text: 'Du weißt schon, wo sie hausen? Am Westhang? Dann hast du mehr herausgefunden als ich in zwei Wochen. Hier, nimm die zwei Fleischköder aus der Räucherkammer – ein satter Wolf jagt keine Schafe. Wie du es anstellst, überlasse ich dir. Nur … tu ihnen nichts, wenn es irgend geht.',
        },
        {
          text: 'Danke! Fang am Weidezaun an, unten bei den Schafen. Und nimm die zwei Fleischköder aus der Räucherkammer mit – ein satter Wolf jagt keine Schafe. Sei vorsichtig: Der Größte ist grau wie Asche und so groß wie ein Kalb. Ich hab ihn einmal im Mondlicht gesehen. Einmal reicht.',
        },
      ],
      options: [
        { text: 'Wie werde ich das Rudel los, ohne ihm zu schaden?', goto: 'wolves_ways' },
        { text: 'Bin schon unterwegs.', goto: 'hub' },
      ],
    },
    wolves_ways: {
      mood: 'thinking',
      text: [
        {
          when: [{ talent: 'tiere' }],
          text: 'Das fragst ausgerechnet du? Du hast doch Hände, denen Tiere vertrauen – das sieht man. Geh langsam, sprich leise, und lass sie zu dir kommen. Wer das Rudel beruhigt, hat es für immer zum Nachbarn, nicht zum Feind. Und wenn das nicht reicht: Köder. Oder Lärm und Feuer, dass sie freiwillig weiterziehen.',
        },
        {
          text: 'Vater sagte immer: Einen Wolf kriegst du auf drei Arten los. Du machst ihm mehr Angst als er dir – Lärm, Feuer, eine Stimme wie Donner, und zwar dort, wo der Graue es sieht, sonst kommen sie wieder. Oder du nimmst ihm den Hunger: Köder vor den Bau, dann fressen sie und lassen meine Schafe in Ruhe. Oder du hast eine Gabe, die Tiere sanft macht – Lieder, ruhige Hände. Fleischköder hab ich im Hofladen, Berthold auch. Funkenpulver gibt’s bei Oswin.',
        },
      ],
      options: [
        { text: 'Und wenn sie mich bemerken?', goto: 'wolves_danger' },
        { text: 'Danke, Ida.', goto: 'hub' },
      ],
    },
    wolves_danger: {
      mood: 'worried',
      text: 'Dann lauf, {player}! Ein Wolf beißt zu, wenn man ihm in die Quere kommt – aber er jagt nicht ewig. Weit genug weg vom Bau verliert das Rudel die Lust und kehrt um. Duck dich, schleich, bleib im Wind. Und komm heil zurück, sonst muss ich Berthold einen Brief schreiben, und das will niemand.',
      options: [{ text: 'Ich passe auf mich auf.', goto: 'hub' }],
    },
    wolves_progress: {
      text: [
        {
          when: atStage('q_wolves', 'deal'),
          text: 'Du hast den Bau gefunden? Unter einer Felsnase am Westhang? … Ich hab Vater immer gesagt, das Heulen kommt von dort. Er hat gesagt, das sei nur der Wind. Pass auf dich auf, {player}.',
        },
        {
          when: [{ flag: 'wolves.tracked' }],
          text: 'Westhang, sagst du? Natürlich – von da kommt das Heulen! Der Hang hinter dem Hof, wo die Tannen so dicht stehen. Da geh ich nicht mal am Tag gern hin.',
        },
        {
          text: 'Hast du die Spuren am Zaun schon gesehen? Unten bei der Weide, im Süden. Und die Schafe sind seit heute früh ganz verrückt – vielleicht spüren sie mehr als wir.',
        },
      ],
      options: [
        {
          text: 'Lass mich die Schafe beruhigen. Vielleicht verraten sie etwas.',
          conditions: [...atStage('q_wolves', 'find_den'), { notFlag: 'wolves.tracked' }],
          requires: [talent('tiere')],
          effects: [{ type: 'setFlag', flag: 'wolves.tracked' }, xp('Die Schafe beruhigt')],
          goto: 'sheep_calm',
        },
        {
          text: 'Was hat dein Vater über das Heulen gesagt?',
          conditions: [...atStage('q_wolves', 'find_den'), { notFlag: 'wolves.tracked' }],
          effects: [{ type: 'setFlag', flag: 'wolves.tracked' }],
          goto: 'father_howl',
        },
        { text: 'Wie werde ich das Rudel los, ohne ihm zu schaden?', goto: 'wolves_ways' },
        { text: 'Hast du noch Fleischköder?', effects: [{ type: 'openTrade', merchant: 'merchant.farm' }] },
        { text: 'Ich bin dran.', goto: 'hub' },
      ],
    },
    wolves_heard: {
      text: 'Schon erledigt? Und ich hab hier jede Nacht am Zaun gesessen und mit Töpfen geklappert! Erzähl – was ist am Westhang passiert?',
      options: HUB,
    },
    sheep_calm: {
      mood: 'surprised',
      text: 'Erstaunlich – sie lassen sich von dir anfassen! Und sieh nur: Sie drängen sich alle an den Ostzaun und starren nach Westen, zum Hang hinter dem Hof. Da oben muss es sein. Vater hat immer gesagt, Schafe sind dumm, aber nicht blind.',
      options: [{ text: 'Dann sehe ich mir den Westhang an.', goto: 'hub' }],
    },
    father_howl: {
      mood: 'sad',
      text: 'Dass es nur der Wind sei, der über den Westhang streicht – vom Hang hinter dem Hof, wo die Tannen so dicht stehen. Er hat gelogen, damit ich als Kind schlafen konnte. Aber den Hang hat er dabei immer angesehen. Immer. Wenn du den Bau suchst: Dort oben, unter den Felsen.',
      options: [{ text: 'Dann sehe ich mir den Westhang an.', goto: 'hub' }],
    },
    wolves_driven: {
      mood: 'surprised',
      text: 'Vertrieben? Über die Berge, ohne dass einem von ihnen ein Haar gekrümmt wurde? Und der Graue hat es mit angesehen? Dann kommen sie nicht wieder – das hat Vater immer gesagt. Hier, vierzig Gold aus dem Strumpf. Mehr hab ich nicht, aber das ist es mir wert.',
      options: [{ text: 'Danke, Ida.', goto: 'hub' }],
    },
    wolves_calmed: {
      mood: 'happy',
      text: 'Satt und friedlich? Sie liegen in der Sonne am Westhang wie die Hofhunde und schauen meinen Schafen nicht mal nach? … Vater hat einmal einen Bären mit einer Honigwabe bestochen – und du zähmst ein ganzes Rudel! Hier, dreißig Gold und Honigkuchen, so viele du tragen kannst. Na ja – drei.',
      options: [{ text: 'Danke, Ida.', goto: 'hub' }],
    },
    folk_hero: {
      mood: 'surprised',
      text: 'Wirklich? … Warte. Du bist doch die Person aus dem Lied! Die Fuhrleute aus dem Süden singen es: von jemandem, der sich für Bauern gegen den Vogt gestellt hat. Bei allen Bienen – auf meinem Hof! Für dich gibt’s auf Grünwiese ab sofort Gastpreise, und wehe, du widersprichst.',
      options: [{ text: 'Ich widerspreche nicht.', goto: 'hub' }],
    },

    // ── Themen ──
    bees: {
      mood: 'happy',
      text: 'Vier Stöcke, an die zwanzigtausend Schwestern pro Stock. Sie fliegen über Klee, Linde und den Waldrand. Seit die Lichter bei der Warte tanzen, kreisen sie abends, als hätten sie den Heimweg vergessen. Unheimlich ist das.',
      options: [
        { text: 'Stechen sie oft?', goto: 'bees2' },
        { text: 'Hoffentlich beruhigen sie sich bald.', goto: 'hub' },
      ],
    },
    bees2: {
      text: 'Jeden Tag! Aber Mirella mischt mir eine Salbe aus Ringelblume und Salbei, die wirkt Wunder. Ohne sie sähe ich aus wie ein Hefekloß. Wenn du Salbei oder Ringelblumen findest – ich kaufe sie dir ab.',
      options: [{ text: 'Ich halte die Augen offen.', goto: 'hub' }],
    },
    farm: {
      mood: 'sad',
      text: 'Seit Vater tot ist, ja. Zwei Winter jetzt. Er hat mir alles beigebracht: Bienen, Met, und dass man mit Kühen höflich redet. Jasper, der Fischer, kommt manchmal vorbei und erzählt Geschichten über ihn.',
      options: [
        { text: 'Was für Geschichten?', goto: 'farm2' },
        { text: 'Das tut mir leid.', goto: 'hub' },
      ],
    },
    farm2: {
      mood: 'happy',
      text: 'Dass Vater einmal einen Bären mit einer Honigwabe bestochen hat, damit er den Hof in Ruhe lässt. Die Hälfte ist sicher erfunden. Aber welche Hälfte, verrät Jasper nie.',
      options: [{ text: 'Klingt nach einem klugen Mann.', goto: 'hub' }],
    },
    friends: {
      text: 'Tilda Mahlstein – seit wir Kinder waren. Sie verkauft morgens am Markt Gemüse und weiß alles über jeden. Wenn du Klatsch willst, frag Tilda. Wenn du Ruhe willst, frag Wendel, ihren Mann. Der redet sowieso nicht.',
      options: [{ text: 'Gut zu wissen.', goto: 'hub' }],
    },
  },
};
