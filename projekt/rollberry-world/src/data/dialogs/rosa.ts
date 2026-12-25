import type { Condition, DialogDef, DialogOption } from '../types';
import { FISH, FISH_MAP, RECIPES } from '../fishing';
import { gold, talent, xp } from './hurdles';

/**
 * Rosa Hügelfuß – Köchin im Goldenen Krug, ältere Schwester von Pip.
 * Warmherzig, geschäftig, füttert jeden. Morgens um neun kauft sie bei Tilda Gemüse.
 *
 * Eigene Flags: rosa.gave_stew (Eintopf geschenkt), rosa.gave_cake (Honigkuchen nach der Warte),
 * rosa.gave_till_cake (Honigkuchen nach Tills Rückkehr), rosa.gave_extra (Nachschlag).
 * Liest: met.rosa, q_mead (Status/Stufen), berthold.angry, tavern.regular, amulet.temple,
 * amulet.kept, amulet.vex, vex.departed, q_ruin.decided, mirella.cleanse_unlocked, {cursed},
 * q_prisoner, till.freed (Rosa über Till), goblins.parley_* (Klatsch).
 * Nachschlag: [Überreden] oder ein Bund Salbei aus dem Kräutergarten.
 */

const MEAD_DONE: Condition = { quest: 'q_mead', status: 'completed' };
const MEAD_SOLD: Condition = { any: [{ quest: 'q_mead', status: 'failed' }, { flag: 'berthold.angry' }] };
const MEAD_OPEN: Condition = { quest: 'q_mead', status: ['notStarted', 'active'] };
const MEAD_ACTIVE: Condition = { quest: 'q_mead', status: 'active' };
/** Till wird vermisst: Oswins Quest läuft, aber er ist noch nicht frei */
const TILL_MISSING: Condition = { all: [{ quest: 'q_prisoner', status: 'active' }, { notFlag: 'till.freed' }] };

/** am Herd im Goldenen Krug: Begrüßungen, die Kessel und Küche voraussetzen, gelten nur dort (Version 2.24) */
const AT_HEARTH: Condition = { npcAt: 'tavern.hearth' };

const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Bis bald, Rosa!', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Lass uns über etwas anderes reden.', goto: 'hub' });

/** Fisch im Rucksack – oder schon einmal bei Jasper die Angel geholt */
const HAS_CATCH: Condition = { any: [...FISH.map((f) => ({ hasItem: f.item })), { flag: 'jasper.rod_lent' }] };

/** Rezeptzeilen: Fisch und Feuerholzgeld gegen das Gericht (gesperrt mit Grund, wenn die Zutat fehlt) */
const recipes = (): DialogOption[] =>
  RECIPES.map((r) => {
    const fish = FISH_MAP[r.fish];
    const what = r.count > 1 ? `${r.count} ${fish.plural ?? fish.name}` : fish.name;
    return {
      text: `${r.name} (${what}, ${r.fee} Gold)`,
      requires: [{ cond: { hasItem: fish.item, count: r.count }, reason: `Dir fehlt: ${what}` }, gold(r.fee)],
      effects: [
        { type: 'takeItem', item: fish.item, qty: r.count },
        { type: 'takeGold', amount: r.fee },
        { type: 'giveItem', item: r.item, qty: 1 },
      ],
      goto: 'cook_done',
    };
  });

const hub = (): DialogOption[] => [
  { text: 'Was kochst du heute Gutes?', goto: 'kitchen' },
  // ── Kochen aus dem Fang (src/data/fishing.ts) ──
  // gekocht und gekostet wird am Herd, nicht auf dem Markt
  { text: 'Kochst du mir etwas aus meinem Fang?', conditions: [HAS_CATCH, AT_HEARTH], goto: 'cook' },
  { text: 'Erzähl mir ein wenig von dir.', goto: 'family' },
  { text: 'Was gibt es Neues im Dorf?', goto: 'gossip' },
  { text: 'Ich hab gehört, dem Krug geht der Met aus?', conditions: [MEAD_OPEN, { any: [MEAD_ACTIVE, { visited: 'dlg.berthold.mead_offer' }] }], goto: 'mead' },
  { text: 'Mir ist so seltsam kalt, Rosa …', conditions: [{ cursed: true }], goto: 'curse' },
  {
    text: 'Wie hältst du es unter all den Langbeinen aus?',
    conditions: [{ race: 'halfling' }, { notVisited: 'dlg.rosa.halfling' }],
    goto: 'halfling',
  },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.rosa',
  npc: 'rosa',
  entries: [
    { when: [{ any: [{ notFlag: 'met.rosa' }, { notVisited: 'dlg.rosa.intro' }] }], node: 'intro' },
    { when: [{ cursed: true }], node: 'start' },
    { when: [MEAD_DONE, { notVisited: 'dlg.rosa.react_mead_done' }], node: 'react_mead_done' },
    { when: [MEAD_SOLD, { notVisited: 'dlg.rosa.react_mead_sold' }], node: 'react_mead_sold' },
    { when: [{ flag: 'amulet.temple' }, { notVisited: 'dlg.rosa.react_temple' }], node: 'react_temple' },
    { when: [{ flag: 'amulet.kept' }, { notVisited: 'dlg.rosa.react_kept' }], node: 'react_kept' },
    { when: [{ flag: 'vex.departed' }, { notVisited: 'dlg.rosa.react_vex_gone' }], node: 'react_vex_gone' },
    { when: [{ flag: 'till.freed' }, { notVisited: 'dlg.rosa.react_till' }], node: 'react_till' },
    { node: 'start' },
  ],
  nodes: {
    // ── Kochen aus dem Fang ──
    cook: {
      mood: 'happy',
      text: 'Aus dem Silberlauf? Her damit! Der Fisch gehört dir, das Feuerholz kostet ein paar Münzen – und roh isst mir hier keiner etwas, solange ich einen Herd habe. Was darf es sein?',
      options: [...recipes(), BACK(), BYE()],
    },
    cook_done: {
      mood: 'happy',
      text: 'So. Heiß essen, langsam kauen und nicht dem Wirt zeigen, sonst will er es auf die Karte setzen. Noch etwas in die Pfanne?',
      options: [{ text: 'Ja, noch etwas.', goto: 'cook' }, BACK(), BYE()],
    },
    // ───────── Begrüßungen ─────────
    intro: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Ach du liebe Zeit, du bist ja ganz grau um die Nase! Ich bin Rosa, die Köchin im Goldenen Krug – und als Köchin sag ich dir: Das ist kein gewöhnlicher Hunger, was du da hast.',
        },
        {
          when: [{ race: 'halfling' }],
          text: 'Ja, da brat mir doch einer einen Storch – Hügellandvolk! Komm her, lass dich ansehen! Ich bin Rosa Hügelfuß, Köchin im Goldenen Krug. Endlich mal jemand mit vernünftigen Füßen in diesem Dorf!',
        },
        {
          when: [{ race: 'orc' }],
          text: 'Oh! Du erinnerst mich an Brakka, als sie damals ankam – derselbe Blick, als hätte dir seit Wochen niemand eine anständige Suppe vorgesetzt. Ich bin Rosa, die Köchin im Goldenen Krug. Das lässt sich ändern.',
        },
        {
          when: [{ race: 'dragonborn' }],
          text: 'Hui, bist du groß! Im Krug musst du den Kopf einziehen – Berthold hat die Balken für Menschen gezimmert, nicht für Drachenvolk. Ich bin Rosa, die Köchin. Und du hast bestimmt einen Drachenhunger, was?',
        },
        {
          text: 'Na, wen haben wir denn da? Ein neues Gesicht – und so ein schmales! Ich bin Rosa Hügelfuß, Köchin im Goldenen Krug. Wer bei mir isst, bleibt nicht lange schmal, versprochen.',
        },
      ],
      options: hub(),
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: '{player}, Schätzchen, du siehst aus wie drei Tage alter Haferbrei – und kalt bist du, ich spür’s bis hierher. Das ist kein Schnupfen. Das ist etwas Schlimmeres.',
        },
        {
          when: [{ npcAt: 'market.stall1_front' }],
          text: 'Morgenmarkt! Tilda hat heute Lauch, so dick wie mein Arm, und ich krieg immer den schönsten, bevor Berthold ihn sieht. Was gibt’s, {player}?',
        },
        {
          when: [MEAD_SOLD, AT_HEARTH],
          text: 'Ach, {player}. Hunger hast du sicher trotzdem, was? Setz dich – aber nicht in Bertholds Blickfeld. Der ist noch immer nicht gut auf dich zu sprechen.',
        },
        {
          when: [AT_HEARTH, { hour: [6, 9] }],
          text: 'Früh auf den Beinen, {player}? Recht so! Der Eintopf zieht schon seit dem ersten Hahnenschrei, und der Teig für die Honigkuchen geht gerade auf.',
        },
        {
          when: [AT_HEARTH, { hour: [18, 22] }],
          text: 'Abendgeschäft, {player}! Das halbe Dorf will Eintopf, die andere Hälfte Eintopf mit Brot. Für dich hab ich trotzdem immer ein Ohr frei – nur leider keine Hand.',
        },
        {
          when: [{ flag: 'tavern.regular' }],
          text: '{player}! Für dich ist immer ein Platz am warmen Herd frei. Berthold sagt, du gehörst jetzt zum Krug wie der Kessel – und der Kessel ist hier das Wichtigste.',
        },
        {
          when: [{ hpBelowMax: true }],
          text: '{player}, du siehst mitgenommen aus! Eine Schüssel Eintopf wirkt Wunder, und für den Rest gibt’s Schwester Elinor im Tempel.',
        },
        { text: 'Da bist du ja wieder, {player}! Hunger? Du siehst hungrig aus. Ehrlich gesagt siehst du immer hungrig aus.' },
      ],
      options: hub(),
    },
    hub: {
      text: [
        { when: [AT_HEARTH, { hour: [18, 22] }], text: 'Noch was? Schnell, bevor die nächste Runde Eintopf bestellt wird.' },
        { when: [AT_HEARTH], text: 'Noch etwas auf dem Herzen, {player}? Raus damit, solange nichts anbrennt.' },
        { text: 'Noch etwas auf dem Herzen, {player}? Raus damit.' },
      ],
      options: hub(),
    },

    // ───────── Einmalige Reaktionen auf den Weltzustand ─────────
    react_mead_done: {
      mood: 'happy',
      text: '{player}! Du hast Idas Met zurück in den Krug gebracht! Berthold summt seit Tagen beim Zapfen – grässlich falsch, aber glücklich. Danke dir, von Herzen.',
      options: hub(),
    },
    react_mead_sold: {
      mood: 'angry',
      text: 'Soso. Wegen dir knallt Berthold also neuerdings jeden Krug auf den Tresen. Idas Met an Oswin verkauft … Ich sag nichts dazu. Ich koche nur. Laut.',
      options: hub(),
    },
    react_temple: {
      mood: 'surprised',
      text: 'Hast du’s gehört? Die Lichter an der Warte sind fort! Pip hat die halbe Nacht am Stallfenster gehockt, um sicherzugehen. Und alle sagen, das warst du – na, dann gibt’s heute was Süßes.',
      options: [
        {
          text: 'Zu einem Honigkuchen sag ich nicht nein!',
          once: true,
          conditions: [{ notFlag: 'rosa.gave_cake' }],
          effects: [
            { type: 'giveItem', item: 'honey_cake', qty: 1 },
            { type: 'setFlag', flag: 'rosa.gave_cake' },
          ],
          goto: 'cake_given',
        },
        ...hub(),
      ],
    },
    cake_given: {
      text: 'Frisch vom Blech und noch warm. Iss ihn, bevor Pip ihn riecht – der hat eine Nase wie ein Jagdhund.',
      options: [{ text: 'Danke, Rosa!', goto: 'hub' }, BYE()],
    },
    react_kept: {
      mood: 'worried',
      text: 'Man erzählt sich, du hättest etwas aus der Warte mitgebracht und behalten. Ich frag nicht, was. Aber falls dir nachts kalt wird – in meiner Küche ist es immer warm.',
      options: hub(),
    },
    react_till: {
      mood: 'happy',
      text: '{player}! Till ist zurück – mager wie ein Rechen, aber heil! Er hat sich bei mir einmal quer durch die Vorratskammer gegessen. Er sagt, du hättest ihn aus einem Goblinkäfig geholt. Dafür gibt es von mir eine Umarmung. Und etwas Süßes.',
      options: [
        {
          text: 'Zu einer Umarmung sag ich nicht nein!',
          once: true,
          conditions: [{ notFlag: 'rosa.gave_till_cake' }],
          effects: [
            { type: 'giveItem', item: 'honey_cake', qty: 1 },
            { type: 'setFlag', flag: 'rosa.gave_till_cake' },
          ],
          goto: 'cake_given',
        },
        ...hub(),
      ],
    },
    react_vex_gone: {
      mood: 'surprised',
      text: 'Die gehörnte Gelehrte ist abgereist! Hat ihre Rechnung bezahlt, sogar mit Trinkgeld – in alten Silbermünzen. Berthold weiß nicht, ob er sie ausgeben oder lieber erst im Tempel segnen lassen soll.',
      options: hub(),
    },

    // ───────── Küche ─────────
    kitchen: {
      mood: 'happy',
      text: 'Linseneintopf nach Großmutters Rezept: mit Speck, Lauch von Tilda und einer Prise Salbei, die mir Mirella abzweigt. Das Geheimnis? Geduld. Und dass Berthold nicht darin herumrühren darf.',
      options: [
        {
          text: 'Darf ich mal probieren?',
          once: true,
          conditions: [{ notFlag: 'rosa.gave_stew' }, AT_HEARTH],
          effects: [
            { type: 'giveItem', item: 'stew', qty: 1 },
            { type: 'setFlag', flag: 'rosa.gave_stew' },
          ],
          goto: 'kitchen_taste',
        },
        {
          text: 'Für einen Nachschlag würde ich sogar den Kessel schrubben.',
          once: true,
          conditions: [{ flag: 'rosa.gave_stew' }, { notFlag: 'rosa.gave_extra' }, AT_HEARTH],
          requires: [talent('ueberreden')],
          effects: [
            { type: 'giveItem', item: 'stew', qty: 1 },
            { type: 'setFlag', flag: 'rosa.gave_extra' },
            xp('Rosa einen Nachschlag abgeschwatzt'),
          ],
          goto: 'kitchen_extra',
        },
        {
          text: 'Ich hab dir frischen Salbei mitgebracht. Für den Eintopf.',
          once: true,
          conditions: [{ flag: 'rosa.gave_stew' }, { notFlag: 'rosa.gave_extra' }, AT_HEARTH],
          requires: [{ cond: { hasItem: 'herb_sage' }, reason: 'Du hast keinen Salbei dabei.' }],
          effects: [
            { type: 'takeItem', item: 'herb_sage' },
            { type: 'giveItem', item: 'stew', qty: 1 },
            { type: 'setFlag', flag: 'rosa.gave_extra' },
          ],
          goto: 'kitchen_sage',
        },
        { text: 'Und die Honigkuchen, von denen alle reden?', goto: 'cakes' },
        BACK(),
        BYE(),
      ],
    },
    kitchen_extra: {
      text: 'Den Kessel schrubben? Ha! Das lass ich mir nicht zweimal sagen – aber weißt du was, behalt deine Hände sauber. Hier, noch eine Schüssel, randvoll. Wer so schmeichelt, kriegt auch das Stück Speck von ganz unten.',
      options: [{ text: 'Rosa, du bist die Beste!', goto: 'hub' }, BYE()],
    },
    kitchen_sage: {
      text: 'Salbei! Frisch gepflückt, das riecht man! Mirella zweigt mir immer nur ein Fitzelchen ab. Komm her, dafür kriegst du eine Schüssel, randvoll – und das Stück Speck von ganz unten.',
      options: [{ text: 'Rosa, du bist die Beste!', goto: 'hub' }, BYE()],
    },
    kitchen_taste: {
      text: 'Hier, eine Schüssel für unterwegs – aber Vorsicht, heiß! Und kein Wort zu Berthold, sonst rechnet er mir wieder jeden Löffel vor.',
      options: [{ text: 'Danke, Rosa! Das duftet himmlisch.', goto: 'hub' }, BYE()],
    },
    cakes: {
      text: 'Die backe ich für die Dorfkinder. Der kleine Weber-Junge hat letzte Woche sieben Stück verdrückt und hinterher geschworen, es wären nur zwei gewesen. Wenn du welche willst: Berthold verkauft sie am Tresen, und Ida auf Grünwiese backt sie mit ihrem eigenen Honig.',
      options: [BACK(), BYE()],
    },

    // ───────── Familie ─────────
    family: {
      text: 'Ich bin die Älteste von neun Geschwistern aus dem Hügelland, Pip ist der Jüngste. Als ich hierherzog, um zu kochen, ist er mir einfach nachgelaufen – drei Tage lang, barfuß, mit einem Laib Brot unterm Arm. Jetzt versorgt er die Pferde und träumt davon, Ritter zu werden.',
      options: [
        { text: 'Wo finde ich Pip?', goto: 'pip_where' },
        { text: 'Arbeitest du schon lange für Berthold?', goto: 'berthold' },
        BACK(),
        BYE(),
      ],
    },
    pip_where: {
      mood: 'neutral',
      text: 'Morgens fegt er vor dem Stall, dann hängt er am Pferch bei den Pferden, und nachmittags streunt er über den Markt und sammelt Neuigkeiten. Abends sitzt er hier und tut, als tränke er Bier. Es ist Apfelsaft – verrat’s ihm bloß nicht.',
      options: [{ text: 'Was hältst du von seinem Traum, Ritter zu werden?', goto: 'pip_knight' }, BACK(), BYE()],
    },
    pip_knight: {
      mood: 'worried',
      text: 'Ehrlich? Er hat das Herz dafür, aber nicht die Vorsicht. Wenn Rhogar nachts seine Runde dreht, schleicht Pip ihm hinterher und glaubt, ich merk das nicht. Pass ein bisschen auf ihn auf, ja?',
      options: [{ text: 'Versprochen, Rosa.', goto: 'hub' }, BYE()],
    },
    berthold: {
      text: [
        {
          when: [MEAD_SOLD],
          text: 'Seit zwölf Jahren. Berthold ist ein alter Brummbär, aber ein guter – nur brummt er im Moment vor allem wegen dir. Das wird schon wieder. Irgendwann. Mit viel Geduld und noch mehr Met.',
        },
        {
          text: 'Seit zwölf Jahren. Berthold ist ein alter Brummbär, aber ein guter: Er hat mir die Küche gegeben, als ich nichts hatte als einen Kochlöffel und große Pläne. Und er weiß genau, ohne meinen Eintopf wäre sein Krug nur ein Haus voller Durst.',
        },
      ],
      options: [BACK(), BYE()],
    },

    // ───────── Dorfklatsch ─────────
    gossip: {
      mood: 'worried',
      text: [
        {
          when: [TILL_MISSING],
          text: 'Ach, mir ist gar nicht nach Klatsch. Oswins Till ist seit fast zwei Wochen fort – der lange Lulatsch mit den Sommersprossen, der mir immer Pfeffer aus Hohenstein mitbringt. Oswin tut, als wär nichts. Aber er hat gestern sein Wechselgeld zweimal falsch gezählt. Oswin! Falsch gezählt!',
        },
        {
          when: [{ any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] }],
          text: 'Krummzahn ist fort, und die Fuhrleute kommen wieder über den Ostweg! Gestern kam der erste Karren aus Hohenstein seit Wochen – mit Pfeffer, Zimt und einem Brief vom Grafen, den keiner lesen konnte, weil Pip ihn in den Eintopf hat fallen lassen.',
        },
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Seit die Lichter an der Warte fort sind, schläft das ganze Dorf wieder durch. Nur Oswin nicht – der grübelt, wie er daraus ein Geschäft macht. Und die Weber-Kinder haben die Ziege der Witwe Gerlinde aufs Dach des Kornspeichers gelockt. Frag nicht, wie.',
        },
        {
          when: [{ any: [{ flag: 'amulet.vex' }, { flag: 'amulet.kept' }] }],
          text: 'Seit die Sache mit der Warte ausgestanden ist, reden alle nur noch über dich. Rhogar läuft trotzdem jede Nacht Streife – sicher ist sicher. Und die Weber-Kinder haben die Ziege der Witwe Gerlinde aufs Dach des Kornspeichers gelockt. Frag nicht, wie.',
        },
        {
          text: 'Ach, wo fang ich an? Seit dem letzten Neumond tanzen blaue Lichter an der Alten Warte, und keiner traut sich hin. Rhogar läuft nachts mit der Laterne Streife. Und oben im Gästezimmer wohnt eine gehörnte Gelehrte, die Fragen stellt, wie andere Leute atmen.',
        },
      ],
      options: [
        { text: 'Was weißt du über die Alte Warte?', conditions: [{ notFlag: 'q_ruin.decided' }], goto: 'ruin' },
        { text: 'Wer ist diese gehörnte Gelehrte?', conditions: [{ notFlag: 'vex.departed' }], goto: 'vex' },
        { text: 'Rhogar läuft nachts Streife?', goto: 'rhogar' },
        { text: 'Was weißt du über Till?', conditions: [TILL_MISSING], goto: 'till_missing' },
        BACK(),
        BYE(),
      ],
    },
    till_missing: {
      mood: 'worried',
      text: 'Er ist mit Oswins Karren über den Ostweg los, nach Hohenstein. Und Pip sagt, auf dem Ostweg treibt sich Gesindel herum – Goblins! Bei allen Kochlöffeln, wenn denen der Junge in die Hände gefallen ist … Bring ihn heim, {player}. Ich koch ihm seinen Lieblingsbrei, und dir auch.',
      options: [{ text: 'Ich finde ihn, Rosa.', goto: 'hub' }, BYE()],
    },
    ruin: {
      text: 'Mich kriegen keine zehn Pferde zu dem alten Gemäuer – und so viele hat Pip gar nicht. Aber die Kinder singen beim Seilspringen einen uralten Abzählreim über die Warte. Tilda kann ihn noch ganz, die hat ihn schon als Mädchen gehüpft.',
      options: [{ text: 'Wo finde ich Tilda?', goto: 'tilda_where' }, BACK(), BYE()],
    },
    tilda_where: {
      text: 'Vormittags steht sie mit ihrem Gemüse am Markt, am roten Stand. Danach hackt sie auf den Feldern südlich vom Dorf, und abends sitzt sie zu Hause – das Fachwerkhaus mit den Blumenkästen, gleich südlich vom Markt.',
      options: [BACK(), BYE()],
    },
    vex: {
      text: 'Vex heißt sie, und sie wohnt seit einer Woche oben im Gästezimmer. Zahlt in alten Silbermünzen und isst meinen Eintopf mit einem Gesicht, als würde sie ihn katalogisieren. Mittags steht sie mit ihrem Buch an der Brücke, nachmittags sitzt sie im Tempel – und Schwester Elinor schaut sie an wie Mehltau auf den Rosen.',
      options: [BACK(), BYE()],
    },
    rhogar: {
      text: 'Jede Nacht geht Rhogar mit der Laterne durchs Dorf, ab acht bis kurz vor Mitternacht – seit die Lichter an der Warte aufgetaucht sind, ohne Ausnahme. Er sagt nicht viel, aber man schläft besser, wenn man seine Schritte hört.',
      options: [BACK(), BYE()],
    },

    // ───────── Met (nur solange q_mead offen ist) ─────────
    mead: {
      text: [
        {
          when: [MEAD_ACTIVE, { quest: 'q_mead', stage: 'deliver_barrel' }],
          text: 'Du hast das Fass? Dann nichts wie hin zu Berthold, bevor er vor Kummer den Tresen anknabbert! Und lass dich unterwegs von niemandem beschwatzen – schon gar nicht von Oswin.',
        },
        {
          when: [MEAD_ACTIVE, { quest: 'q_mead', stage: 'bring_fitting' }],
          text: 'Du hast den Beschlag schon? Dann ab damit zu Ida! Die steht bestimmt auf dem Hof und schimpft mit ihrem Karren.',
        },
        {
          when: [MEAD_ACTIVE, { quest: 'q_mead', stage: 'get_fitting' }],
          text: 'Idas Karren hat’s erwischt? Wundert mich nicht, das Ding klappert seit Jahren wie Großmutters Gebiss. Thorgrim in der Schmiede kriegt so was hin – er ist zwar nie gut gelaunt, aber er macht’s trotzdem.',
        },
        {
          when: [MEAD_ACTIVE, { quest: 'q_mead', stage: 'ask_ida' }],
          text: 'Ida hätte den Met schon vor Tagen bringen sollen, und sie ist zuverlässig wie der Sonnenaufgang. Wenn sie nicht kommt, ist etwas passiert. Ihr Hof liegt im Südwesten – immer der Feldstraße nach.',
        },
        {
          text: 'Der Honigmet von Hof Grünwiese ist überfällig, und ohne Met ist der Goldene Krug nur halb so golden. Berthold läuft seit Tagen im Kreis. Ida ist sonst pünktlich wie der Sonnenaufgang – da muss etwas passiert sein.',
        },
      ],
      options: [BACK(), BYE()],
    },

    // ───────── Fluch ─────────
    curse: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'mirella.cleanse_unlocked' }],
          text: 'Kalt? Bei allen Kochlöffeln, das ist ein Fluch – da hilft kein Eintopf! Geh zu Schwester Elinor in den Tempel, die bannt so was. Oder lauf zu Mirella, die braut wieder ihren Reinigungstrank aus Mondkraut.',
        },
        {
          text: 'Kalt? Bei allen Kochlöffeln, das ist ein Fluch – da hilft kein Eintopf! Geh zu Schwester Elinor in den Tempel, die bannt so was. Mirella hätte auch einen Trank dagegen, sagt man, aber ihr fehlt das Mondkraut dafür.',
        },
      ],
      options: [{ text: 'Danke, Rosa. Ich mach mich auf den Weg.', goto: 'end' }, BACK()],
    },

    // ───────── Halblinge unter sich ─────────
    halfling: {
      mood: 'smug',
      text: 'Ach, man gewöhnt sich dran. Ich stell mich auf einen Schemel, und wer über meinen Kopf hinweg bestellt, kriegt die Suppe kalt. Aber unter uns: Vom zweiten Frühstück haben die Langbeine erstaunlich wenig Ahnung.',
      options: [{ text: 'Das zweite Frühstück ist heilig.', goto: 'hub' }, BYE()],
    },
  },
};
