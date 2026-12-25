import type { Condition, DialogDef, DialogOption, Requirement } from '../types';
import { atStage } from '../quests';
import { anyTalent, xp } from './hurdles';
import { MAIN_MIRELLA } from './mainStory';

/**
 * Mirella Tauglanz – waldelfische Kräuterkundige. Auftraggeberin von q_moonwort, Tränkehandel, Kräuterkunde.
 * Fachgespräch über Kräuter ([Naturkunde] oder [Heilkunde] → einmal ein kleiner Heiltrank), Waldläufer-Gespräch über
 * die Wölfe am Westhang, Rat zu Spinnen im Stollen (Licht und Feuer), verkauft Weihwasser gegen die Untoten.
 */
const D = 'dlg.mirella';
const FIVE: Requirement = { cond: { hasItem: 'herb_moonwort', count: 5 }, reason: 'Du hast keine fünf Mondkrautpflanzen dabei.' };
/** in der Kräuterstube am Kessel bzw. draußen im Kräutergarten (früh am Morgen und nachmittags) */
const AT_STUBE: Condition = { npcAt: 'herbal.cauldron' };
const AT_GARDEN: Condition = { npcAt: 'herb_garden' };

const HUB: DialogOption[] = [
  // ── Hauptgeschichte „Was aus den Sternen fällt“ (mainStory.ts) ──
  ...MAIN_MIRELLA.options,
  // ── Quest „Mondkraut für Mirella“ ──
  {
    text: 'Hier ist dein Mondkraut.',
    conditions: atStage('q_moonwort', 'return'),
    requires: [FIVE],
    goto: 'reward',
  },
  {
    text: 'Ich habe deinen Aushang wegen des Mondkrauts gelesen.',
    conditions: [{ quest: 'q_moonwort', status: 'notStarted' }, { flag: 'rumor.moonwort' }],
    goto: 'offer',
  },
  {
    text: 'Kann ich dir irgendwie helfen?',
    conditions: [{ quest: 'q_moonwort', status: 'notStarted' }, { notFlag: 'rumor.moonwort' }],
    goto: 'offer',
  },
  { text: 'Wo genau wächst das Mondkraut?', conditions: atStage('q_moonwort', 'collect'), goto: 'where' },
  { text: 'Kannst du diesen Fluch von mir nehmen?', conditions: [{ cursed: true }], goto: 'curse' },
  // ── Handel & Themen ──
  { text: 'Ich möchte Tränke und Kräuter kaufen.', effects: [{ type: 'openTrade', merchant: 'merchant.herbalist' }] },
  { text: 'Erzähl mir etwas über Kräuter und Tränke.', goto: 'lore' },
  { text: 'Was hältst du von den Lichtern an der Warte?', goto: 'lights' },
  { text: 'Warum hast du den Elfenhain verlassen?', goto: 'about' },
  { text: 'Ich bin {Waldläufer|Waldläuferin}. Was sagt dir der Wald zurzeit?', conditions: [{ class: 'ranger' }], goto: 'ranger' },
  { text: 'Wie stehst du zu den Leuten hier?', goto: 'people' },
  { text: 'Danke, Mirella. Bis bald.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'mirella',
  entries: [{ when: [{ notFlag: 'met.mirella' }], node: 'first' }, { node: 'start' }],
  nodes: {
    ...MAIN_MIRELLA.nodes,
    first: {
      mood: 'happy',
      text: [
        {
          when: [{ race: 'wood_elf' }],
          text: 'Oh – ein Kind des Waldes, so weit vom Hain? Mirella Tauglanz. Mögen deine Wurzeln tief und deine Wege hell sein. Was führt dich unter die Menschen?',
        },
        {
          when: [{ race: 'high_elf' }],
          text: '{Ein Hochelf|Eine Hochelfe}. Lass mich raten: Du findest es hier zu laut, zu kurzlebig und zu schmutzig. Keine Sorge, ich habe einen Tee dagegen. Mirella Tauglanz, Kräuterkundige.',
        },
        {
          when: [{ race: 'half_elf' }],
          text: 'Ah, halb Wald, halb Wiese. Die besten Kräuter wachsen genau dazwischen. Mirella Tauglanz, Kräuterkundige von Eichenfurt.',
        },
        {
          when: [AT_GARDEN],
          text: 'Vorsicht – nicht in die Beete treten! Ich bin Mirella Tauglanz, Kräuterkundige. Was hier wächst, steht morgen in meiner Stube in den Töpfen. Suchst du etwas Bestimmtes?',
        },
        {
          when: [AT_STUBE],
          text: 'Willkommen in meiner Kräuterstube. Ich bin Mirella Tauglanz. Fass ruhig alles an – außer dem Topf mit dem Totenkopf. Und dem blauen da. Und … ach, frag lieber vorher.',
        },
        {
          text: 'Ein neues Gesicht in Eichenfurt. Ich bin Mirella Tauglanz, Kräuterkundige – meine Stube steht an der Weststraße, kurz vor dem Markt. Brauchst du Tränke, Rat oder nur etwas, das gut riecht?',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Bei den Wurzeln – du strahlst Kälte aus wie ein Grab im Winter! Du trägst einen Fluch, {player}. Komm her, lass dich ansehen.',
        },
        {
          when: [...atStage('q_moonwort', 'return'), { hasItem: 'herb_moonwort', count: 5 }],
          text: 'Ich rieche Mondkraut! Ganz frisch, noch mit Tau. Hast du etwa …?',
        },
        {
          when: [AT_GARDEN],
          text: 'Vorsicht mit den Beeten, {player}. Der Salbei ist beleidigt, seit Pip hindurchgerannt ist. Was gibt’s?',
        },
        {
          when: atStage('q_moonwort', 'collect'),
          text: 'Wie steht es mit dem Mondkraut? Denk dran: im Schatten der alten Bäume, rund um die Lichtung.',
        },
        {
          when: [{ quest: 'q_moonwort', status: 'completed' }, AT_STUBE],
          text: 'Ah, {player}! Der Reinigungstrank brodelt schon, riechst du ihn? Was kann ich für dich tun?',
        },
        { when: [AT_STUBE], text: 'Willkommen zurück. Brauchst du Tränke, Rat oder nur etwas, das gut riecht?' },
        { text: 'Schön, dich zu sehen, {player}. Brauchst du Tränke, Rat oder nur etwas, das gut riecht?' },
      ],
      options: HUB,
    },
    hub: {
      mood: 'neutral',
      text: [{ when: [AT_STUBE], text: 'Noch etwas? Der Kessel kocht nicht von allein über – das schafft er nur, wenn ich wegsehe.' }, { text: 'Noch etwas?' }],
      options: HUB,
    },

    // ── Quest: Mondkraut ──
    offer: {
      mood: 'happy',
      text: 'Oh, du bist ein Segen! Ich brauche fünf frische Mondkrautpflanzen. Es wächst nur im Schatten alter Bäume an der Mondlichtung, drüben im Dämmerwald. Seit die Lichter tanzen, traut sich keiner mehr hin, und ich komme mit dem Brauen nicht hinterher.',
      options: [
        { text: 'Ich bringe dir fünf Pflanzen.', effects: [{ type: 'startQuest', quest: 'q_moonwort' }], goto: 'accepted' },
        { text: 'Wie finde ich die Mondlichtung?', goto: 'where' },
        { text: 'Was zahlst du dafür?', goto: 'pay' },
        { text: 'Vielleicht später.', goto: 'hub' },
      ],
    },
    pay: {
      text: 'Dreißig Gold und zwei meiner besten Heiltränke. Oder – falls dir Gold nicht so wichtig ist – etwas, das ich aus dem Hain mitgebracht habe und das mir nicht mehr passt. Du darfst wählen, wenn du zurück bist.',
      options: [
        { text: 'Abgemacht, ich sammle es.', effects: [{ type: 'startQuest', quest: 'q_moonwort' }], goto: 'accepted' },
        { text: 'Ich überlege es mir.', goto: 'hub' },
      ],
    },
    where: {
      text: 'Über die Brücke nach Osten, an der Weggabelung nach Norden in den Dämmerwald. Die Lichtung erkennst du am Steinkreis. Das Kraut wächst am Rand, unter den alten Bäumen – nachts leuchtet es sogar ein wenig. Pflücke nur, was du brauchst.',
      options: [
        {
          text: 'Gut, ich bringe dir fünf Pflanzen.',
          conditions: [{ quest: 'q_moonwort', status: 'notStarted' }],
          effects: [{ type: 'startQuest', quest: 'q_moonwort' }],
          goto: 'accepted',
        },
        { text: 'Danke, ich finde es.', goto: 'hub' },
      ],
    },
    accepted: {
      mood: 'happy',
      text: [
        {
          when: [{ hasItem: 'herb_moonwort', count: 5 }],
          text: 'Moment – was ist das in deinem Beutel? Du hast ja schon genug Mondkraut dabei! Du bist mir einen Schritt voraus, {player}. Gib her, bevor es welkt!',
        },
        {
          when: [{ hasItem: 'herb_moonwort' }],
          text: 'Oh, ein wenig Mondkraut hast du ja schon! Bring mir den Rest – fünf Pflanzen insgesamt. Und pflück am Rand der Lichtung, dort ist es am kräftigsten.',
        },
        {
          text: 'Danke! Über die Brücke, dann an der Gabelung nach Norden in den Dämmerwald. Das Kraut wächst am Rand der Mondlichtung unter den alten Bäumen. Und pass auf dich auf – der Wald ist zurzeit … unruhig.',
        },
      ],
      options: [
        { text: 'Hier, nimm es.', conditions: atStage('q_moonwort', 'return'), requires: [FIVE], goto: 'reward' },
        { text: 'Ich mache mich auf den Weg.', goto: 'hub' },
      ],
    },
    reward: {
      mood: 'happy',
      text: 'Wunderbar – alle fünf frisch und duftend! Daraus werden drei Phiolen Reinigungstrank. Und nun dein Lohn: Gold und Heiltränke, oder mein alter Waldläuferumhang aus dem Hain? Er ist leicht, warm und lässt dich langsamer ermüden.',
      options: [
        {
          text: 'Gold und Heiltränke, bitte.',
          conditions: atStage('q_moonwort', 'return'),
          requires: [FIVE],
          effects: [
            { type: 'takeItem', item: 'herb_moonwort', qty: 5 },
            { type: 'setFlag', flag: 'q_moonwort.delivered' },
            { type: 'completeQuest', quest: 'q_moonwort', ending: 'gold' },
          ],
          goto: 'done_gold',
        },
        {
          text: 'Ich nehme den Umhang.',
          conditions: atStage('q_moonwort', 'return'),
          requires: [FIVE],
          effects: [
            { type: 'takeItem', item: 'herb_moonwort', qty: 5 },
            { type: 'setFlag', flag: 'q_moonwort.delivered' },
            { type: 'completeQuest', quest: 'q_moonwort', ending: 'cloak' },
          ],
          goto: 'done_cloak',
        },
        { text: 'Lass mich kurz überlegen.', goto: 'hub' },
      ],
    },
    done_gold: {
      text: 'Gute Wahl – Gold verdirbt nicht, Tränke irgendwann schon. Ab heute findest du Reinigungstränke in meinem Regal. Und wenn du noch mehr Mondkraut findest: Ich kaufe es dir jederzeit ab.',
      options: [{ text: 'Danke, Mirella.', goto: 'hub' }],
    },
    done_cloak: {
      text: 'Er stand mir nie so gut wie dir. Trag ihn mit Stolz – die Weberinnen im Hain würden sich freuen. Ab heute findest du Reinigungstränke in meinem Regal. Und weiteres Mondkraut kaufe ich dir jederzeit ab.',
      options: [{ text: 'Danke, Mirella.', goto: 'hub' }],
    },

    // ── Fluch ──
    curse: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'mirella.cleanse_unlocked' }],
          text: 'Dieser Fluch riecht nach Grabstaub und Sternenlicht – uralt. Ein Reinigungstrank sollte ihn lösen. Ich habe welche im Regal, gebraut aus deinem Mondkraut.',
        },
        {
          when: [{ quest: 'q_moonwort', status: 'active' }],
          text: 'Aus Mondkraut könnte ich einen Reinigungstrank brauen – bring mir die fünf Pflanzen, dann kümmere ich mich darum. Oder geh zu Schwester Elinor in den Tempel; ihr Licht bannt so etwas auch, gegen eine Spende.',
        },
        {
          text: 'Ich könnte einen Reinigungstrank brauen – aus frischem Mondkraut. Doch mein Vorrat ist leer, und niemand traut sich mehr auf die Lichtung. Wenn es eilt: Schwester Elinor im Tempel kann Flüche bannen.',
        },
      ],
      options: [
        {
          text: 'Dann verkauf mir einen Reinigungstrank.',
          conditions: [{ flag: 'mirella.cleanse_unlocked' }],
          effects: [{ type: 'openTrade', merchant: 'merchant.herbalist' }],
        },
        { text: 'Ich hole dir das Mondkraut.', conditions: [{ quest: 'q_moonwort', status: 'notStarted' }], goto: 'offer' },
        { text: 'Danke für den Rat.', goto: 'hub' },
      ],
    },

    // ── Kräuterkunde ──
    lore: {
      mood: 'thinking',
      text: 'Kräuter sind wie Leute: Jedes kann heilen oder schaden, es kommt nur darauf an, wer es wie behandelt. Was möchtest du wissen?',
      options: [
        { text: 'Was ist Mondkraut?', goto: 'lore_moonwort' },
        { text: 'Welche Tränke braust du?', goto: 'lore_potions' },
        { text: 'Welche Kräuter kaufst du an?', goto: 'lore_buy' },
        {
          text: 'Lass uns fachsimpeln – über Wundkräuter und Heilsalben.',
          conditions: [{ notFlag: 'mirella.shoptalk' }],
          requires: [anyTalent('natur', 'heilkunde')],
          effects: [
            { type: 'giveItem', item: 'potion_heal_small', qty: 1 },
            { type: 'setFlag', flag: 'mirella.shoptalk' },
            xp('Fachgespräch mit Mirella'),
          ],
          goto: 'lore_shoptalk',
        },
        { text: 'Was weißt du über die Spinnen im alten Stollen?', goto: 'lore_spiders' },
        { text: 'Das genügt mir.', goto: 'hub' },
      ],
    },
    lore_shoptalk: {
      mood: 'happy',
      text: 'Du kennst dich aus! Endlich jemand, der Eisenhut nicht für eine Kopfbedeckung hält und weiß, dass Schafgarbe nicht gegen Schafe hilft. Hier – ein kleiner Heiltrank aus meinem letzten Ansatz, Ringelblume und Weidenrinde. Wer so gut zuhört, soll ihn auch trinken.',
      options: [
        { text: 'Was weißt du über die Spinnen im alten Stollen?', goto: 'lore_spiders' },
        { text: 'Und sonst?', goto: 'lore' },
      ],
    },
    lore_spiders: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'mine.webs_burned' }],
          text: 'Die Netze im Stollen sind verbrannt, sagt Wendel – und klingt dabei glücklicher als bei seiner Hochzeit. Die Spinnen selbst hocken noch in ihrer Höhle, aber sie meiden seitdem den Gang zur Mühle. Halte trotzdem eine Flamme bereit, wenn du dort unten bist. Und wenn du ihre Seide findest: Ich kaufe sie dir ab.',
        },
        {
          text: 'Wolfsspinnen, so groß wie ein Hund, und eine noch größere, die Netze spinnt, dick wie Seile. Sie spüren jedes Zittern ihrer Fäden, auch das deiner Schritte. Ihr Biss brennt und macht die Beine schwer. Aber sie hassen Licht und fürchten Feuer – eine Fackel hält sie dir vom Leib, und ihre Netze brennen wie Zunder. Funkenpulver gibt es bei Oswin.',
        },
      ],
      options: [{ text: 'Und sonst?', goto: 'lore' }],
    },
    lore_moonwort: {
      text: 'Mondkraut wächst nur im Schatten alter Bäume und blüht silberblau. In klaren Nächten leuchtet es. Richtig destilliert löst es die Bande dunkler Flüche – aber getrocknet verliert es binnen eines Mondes seine Kraft. Darum brauche ich es frisch.',
      options: [{ text: 'Und sonst?', goto: 'lore' }],
    },
    lore_potions: {
      text: [
        {
          when: [{ flag: 'mirella.cleanse_unlocked' }],
          text: 'Kleine und große Heiltränke, Ausdauertränke für Leute, die zu viel rennen – und jetzt endlich wieder Reinigungstränke gegen Flüche. Weihwasser fülle ich für Elinor ab. Ein Tipp: Ausdauertränke wirken am besten, bevor du außer Atem bist.',
        },
        {
          text: 'Kleine und große Heiltränke, Ausdauertränke für Leute, die zu viel rennen, und Weihwasser, das ich für Elinor abfülle. Reinigungstränke gegen Flüche könnte ich auch brauen – wenn ich nur frisches Mondkraut hätte.',
        },
      ],
      options: [{ text: 'Und sonst?', goto: 'lore' }],
    },
    lore_buy: {
      text: 'Salbei, Ringelblumen, Waldpilze – und Mondkraut, immer! Was du unterwegs findest, bring es mir. Ich zahle fair, und das ist mehr, als Oswin von sich behaupten kann.',
      options: [{ text: 'Und sonst?', goto: 'lore' }],
    },

    // ── Themen ──
    lights: {
      mood: 'worried',
      text: [
        {
          when: [{ hasItem: 'amulet_star' }],
          text: 'Was trägst du da bei dir? Ich spüre es bis hierher – kalt wie Mondkraut im Frost. Bring es zu Elinor, bevor es dich auffrisst. Und lass es um aller Wurzeln willen nicht in Vex’ Hände fallen.',
        },
        {
          when: [{ flag: 'amulet.temple' }],
          text: 'Sie sind erloschen. Der Wald atmet wieder ruhig – ich höre es nachts. Danke, {player}. Und richte Elinor aus … ach, nichts. Sie weiß es.',
        },
        {
          when: [{ quest: 'q_ruin', status: 'completed' }],
          text: 'Die Lichter sind fort. Der Wald ist ruhiger, aber er erinnert sich. Wälder vergessen nie – sie verzeihen nur langsam.',
        },
        {
          text: 'Sie haben dieselbe Farbe wie das Mondkraut. Das ist kein Zufall. Seit sie tanzen, singen die Vögel leiser, und das Kraut wächst schneller, als es sollte. Etwas in der Warte ist erwacht. Frag Elinor nach Valdrun – sie weiß mehr, als sie sagt.',
        },
      ],
      options: [{ text: 'Ich behalte das im Hinterkopf.', goto: 'hub' }],
    },
    ranger: {
      mood: 'worried',
      text: [
        {
          when: [{ quest: 'q_wolves', status: 'completed' }],
          text: 'Er atmet ruhiger. Das Rudel vom Westhang ist fort, und das Wild kehrt langsam zurück. Du hast den Wald gehört, {Waldläufer|Waldläuferin}. Nicht jeder tut das.',
        },
        {
          text: 'Er hat Hunger. Seit die Lichter über der Warte tanzen, ist das Wild nach Osten gezogen, und die Wölfe am Westhang finden nichts mehr zu fressen – also holen sie sich Idas Schafe. Sie sind nicht böse, nur verzweifelt. Ein Rudel, das man beruhigt oder sattmacht, wird zum Nachbarn. Ein Rudel, das man mit Feuer vertreibt, sucht sich ein anderes Tal. Du weißt, wie man mit ihnen spricht, {Waldläufer|Waldläuferin} – Ida weiß es nicht.',
        },
      ],
      options: [{ text: 'Ich werde daran denken.', goto: 'hub' }],
    },
    about: {
      mood: 'smug',
      text: 'Im Hain wachsen die Kräuter von allein, und alle sind gesund, uralt und furchtbar gelangweilt. Hier brauchen mich die Leute: Ida gegen Bienenstiche, Wendel gegen Mehlhusten, Berthold gegen … Berthold. Ich wollte nützlich sein, nicht nur weise.',
      options: [{ text: 'Das ist dir gelungen.', goto: 'hub' }],
    },
    people: {
      text: 'Die Leute hier? Frag nach jemand Bestimmtem – ich rede nicht gern im Allgemeinen über andere. Im Besonderen schon.',
      options: [
        { text: 'Was hältst du von Schwester Elinor?', goto: 'people_elinor' },
        { text: 'Und von Vex?', goto: 'people_vex' },
        { text: 'Kennst du Ida vom Hof?', goto: 'people_ida' },
        { text: 'Schon gut.', goto: 'hub' },
      ],
    },
    people_elinor: {
      text: 'Elinor ist klug, gütig und älter als die meisten Bäume hier. Ihre Göttin ist mir ein wenig zu … hell. Alles Licht und kein Schatten – dabei wächst das Beste im Halbschatten. Aber wenn jemand krank ist, stehen wir nebeneinander am Bett. Das zählt.',
      options: [{ text: 'Und die anderen?', goto: 'people' }],
    },
    people_vex: {
      mood: 'worried',
      text: [
        {
          when: [{ flag: 'vex.departed' }],
          text: 'Sie ist fort. Gut so. Ich habe nichts gegen Hörner – nur gegen Leute, die Fragen stellen, deren Antworten sie längst kennen.',
        },
        {
          text: 'Die Tieflingsfrau? Sie riecht nach Asche und altem Pergament und fragt nach Kräutern, die niemand für etwas Gutes braucht. Ich verkaufe ihr nichts davon. Pass auf, was du ihr erzählst.',
        },
      ],
      options: [{ text: 'Und die anderen?', goto: 'people' }],
    },
    people_ida: {
      text: 'Ida? Ein Sonnenschein mit Bienenstichen. Ich mische ihr Salbe aus Ringelblume und Salbei, sie bringt mir Honig. Der beste Tausch im ganzen Tal.',
      options: [{ text: 'Und die anderen?', goto: 'people' }],
    },
  },
};
