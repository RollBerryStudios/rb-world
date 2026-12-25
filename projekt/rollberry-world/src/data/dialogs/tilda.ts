import type { Condition, DialogDef, DialogOption } from '../types';
import { talent, xp } from './hurdles';

/**
 * Tilda Mahlstein – Bäuerin, verheiratet mit Wendel, beste Freundin von Ida.
 * Lacht laut, arbeitet hart und weiß über jede Familie Bescheid.
 * Kennt den alten Abzählreim zur Alten Warte (Hinweis auf die Runenreihenfolge Mond → Fluss → Eiche).
 *
 * Eigene Flags: tilda.told_rhyme (Reim gehört), tilda.gave_bread (Brot geschenkt), tilda.fed_hero (Volksheld bewirtet),
 * tilda.back_helped (Rücken eingerenkt bzw. Salbe gebracht).
 * Liest: met.tilda, q_mead (Status/Stufen), berthold.angry, amulet.temple, amulet.kept,
 * vex.departed, ruin.tablet_read, ruin.seal_open, q_moonwort, q_prisoner, till.freed, {background}, {cursed}.
 * Tildas Rücken: [Heilkunde] oder Ringelblumen für eine Salbe → zwei Päckchen Proviant; Gastfreundschaft für Volkshelden.
 */

const MEAD_DONE: Condition = { quest: 'q_mead', status: 'completed' };
const MEAD_SOLD: Condition = { any: [{ quest: 'q_mead', status: 'failed' }, { flag: 'berthold.angry' }] };
const MEAD_ACTIVE: Condition = { quest: 'q_mead', status: 'active' };

const RHYME =
  '„Mond, Mond, wach als Erster auf, / dann der Fluss in seinem Lauf, / dann die Eiche, alt und breit – / und das Tor steht offen weit! / Wer’s vertauscht, der fliegt hinaus!“';

const BYE = (): DialogOption => ({ text: 'Ich will dich nicht länger aufhalten. Bis bald, Tilda!', goto: 'end' });
const BACK = (): DialogOption => ({ text: 'Erzähl mir was anderes.', goto: 'hub' });

const hub = (): DialogOption[] => [
  { text: 'Erzähl mir von dir und Wendel.', conditions: [{ flag: 'met.wendel' }], goto: 'wendel' },
  { text: 'Du bist mit Ida befreundet?', conditions: [{ flag: 'met.ida' }], goto: 'ida' },
  { text: 'Was gibt es Neues im Dorf?', goto: 'gossip' },
  { text: 'Kennst du Geschichten über die Alte Warte?', goto: 'ruin' },
  { text: 'Verkaufst du mir etwas von deinem Gemüse?', goto: 'veg' },
  { text: 'Feld, Markt, Haus – macht dein Rücken das alles mit?', conditions: [{ notFlag: 'tilda.back_helped' }], goto: 'back' },
  {
    text: 'Die Bauern im Süden singen ein Lied über mich.',
    conditions: [{ background: 'folk_hero' }, { notVisited: 'dlg.tilda.folk_hero' }],
    goto: 'folk_hero',
  },
  BYE(),
];

export const dialog: DialogDef = {
  id: 'dlg.tilda',
  npc: 'tilda',
  entries: [
    { when: [{ any: [{ notFlag: 'met.tilda' }, { notVisited: 'dlg.tilda.intro' }] }], node: 'intro' },
    { when: [{ cursed: true }], node: 'start' },
    { when: [MEAD_DONE, { notVisited: 'dlg.tilda.react_mead_done' }], node: 'react_mead_done' },
    { when: [MEAD_SOLD, { notVisited: 'dlg.tilda.react_mead_sold' }], node: 'react_mead_sold' },
    { when: [{ flag: 'amulet.temple' }, { notVisited: 'dlg.tilda.react_temple' }], node: 'react_temple' },
    { when: [{ flag: 'amulet.kept' }, { notVisited: 'dlg.tilda.react_kept' }], node: 'react_kept' },
    { when: [{ flag: 'vex.departed' }, { notVisited: 'dlg.tilda.react_vex_gone' }], node: 'react_vex_gone' },
    { node: 'start' },
  ],
  nodes: {
    // ───────── Begrüßungen ─────────
    intro: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: 'Ach du meine Güte, du bist ja weiß wie Wendels Mehl! Ich bin Tilda Mahlstein, Bäuerin – und du gehörst sofort zu Schwester Elinor, nicht zu mir zum Schwatzen.',
        },
        {
          when: [{ race: 'halfling' }],
          text: 'Ha! Hügellandvolk! Bist du mit Rosa verwandt? Nein? Macht nichts, die Hälfte des Dorfes hält sich inzwischen für mit Rosa verwandt. Ich bin Tilda Mahlstein, Bäuerin und Marktfrau. Und du musst {player} sein – ein neuer Name bleibt in Eichenfurt keinen halben Tag geheim, dafür sorge ich schon.',
        },
        {
          text: 'Ha! Ein neues Gesicht! Tilda Mahlstein – Bäuerin, Marktfrau und Ehefrau des schweigsamsten Müllers diesseits der Berge. Und du musst {player} sein – ein neuer Name bleibt in Eichenfurt keinen halben Tag geheim, dafür sorge ich schon.',
        },
      ],
      options: hub(),
    },
    start: {
      mood: 'happy',
      text: [
        {
          when: [{ cursed: true }],
          text: '{player}, du bist ja weiß wie Wendels Mehl! Das kuriert man nicht mit Hühnerbrühe – geh zu Schwester Elinor, und zwar flott!',
        },
        {
          when: [{ npcAt: 'mahlstein.hearth' }],
          text: 'Morgen, {player}! Erst ein Becher was Warmes, dann der Markt. So hält man’s aus.',
        },
        {
          when: [{ npcAt: 'market.stall1' }],
          text: 'Rüben, Lauch, Kohl – alles frisch vom Feld! Na, {player}, willst du kaufen oder schwatzen? Schwatzen ist billiger.',
        },
        {
          when: [{ npcAt: ['fields.v1', 'fields.veg'] }],
          text: 'Puh! Der Boden ist heute hart wie Thorgrims Dickschädel. Gut, dass du kommst, da kann ich mich mal auf die Hacke stützen. Was gibt’s, {player}?',
        },
        {
          when: [{ npcAt: 'mahlstein.table' }],
          text: 'Komm rein, {player}, aber putz dir die Füße ab! Wendel ist noch unterwegs – Mühle, Krug oder irgendwas dazwischen. Herrlich still hier. Zu still eigentlich.',
        },
        { text: 'Na, {player}! Schön, dich zu sehen. Was gibt’s Neues? Oder soll ich anfangen? Ich fang an.' },
      ],
      options: hub(),
    },
    hub: {
      text: 'Noch was, {player}? Ich hab Zeit – na ja, ein bisschen.',
      options: hub(),
    },

    // ───────── Einmalige Reaktionen ─────────
    react_mead_done: {
      mood: 'happy',
      text: 'Ida war bei mir und hat alles erzählt – vom Karren, vom Beschlag und von dir! Danke, dass du ihr geholfen hast. Sie würde ja nie selbst um Hilfe bitten, dieser Sturkopf.',
      options: hub(),
    },
    react_mead_sold: {
      mood: 'sad',
      text: 'Du hast Idas Met an Oswin verscherbelt. Ida hat danach in meiner Küche gesessen und kein einziges Wort gesagt. Das ist schlimmer, als wenn sie getobt hätte.',
      options: hub(),
    },
    react_temple: {
      mood: 'happy',
      text: 'Keine blauen Lichter mehr über dem Wald! Ich hab geschlafen wie ein Stein, und Wendel hat geschnarcht wie sein Mahlwerk. Das ganze Dorf redet von dir, {player} – und ich am lautesten!',
      options: hub(),
    },
    react_kept: {
      mood: 'worried',
      text: 'Du hast das Ding aus der Warte also behalten, erzählt man sich. Na, solange es dir keinen Kummer macht. Und wenn doch, gehst du zu Elinor – versprochen?',
      options: hub(),
    },
    react_vex_gone: {
      mood: 'smug',
      text: 'Die Gelehrte ist fort, sagt man, ohne ein Wort des Abschieds. Ich hab ihr nie getraut. Wer so freundlich lächelt und so wenig erzählt, hat was zu verbergen.',
      options: hub(),
    },

    // ───────── Wendel ─────────
    wendel: {
      text: 'Wendel redet am Tag zehn Worte, und neun davon sind „Mhm“. Aber wenn er das zehnte sagt, dann lohnt es sich. Zwanzig Jahre sind wir verheiratet – angehalten hat er um mich, indem er mir einen Sack Mehl vor die Tür gestellt hat. Mit einer Schleife dran!',
      options: [{ text: 'Und wo finde ich Wendel?', goto: 'wendel_where' }, BACK(), BYE()],
    },
    wendel_where: {
      text: 'Den ganzen Tag an der Mühle, nordöstlich vom Markt am Fluss. Mittags isst er auf dem Klotz vor der Mühle, was ich ihm mitgebe, und abends sitzt er mit Thorgrim und Jasper im Krug. Aber geh bloß nicht an sein Mahlwerk – da wird selbst Wendel gesprächig, und zwar laut.',
      options: [BACK(), BYE()],
    },

    // ───────── Ida (Hinweise für q_mead) ─────────
    ida: {
      mood: 'sad',
      text: [
        {
          when: [MEAD_DONE],
          text: 'Beste Freundinnen, seit wir zusammen Kühe gehütet haben – oder die Kühe uns. Nach dem Tod ihres Vaters führt sie Grünwiese ganz allein. Und jetzt, wo der Met wieder fließt, lacht sie auch wieder.',
        },
        {
          when: [MEAD_SOLD],
          text: 'Beste Freundinnen, von klein auf. Nach dem Tod ihres Vaters führt sie Grünwiese ganz allein, und sie braucht jeden Kupferling, den der Met einbringt. Sie hat dir vertraut. Mehr sag ich dazu nicht.',
        },
        {
          when: [MEAD_ACTIVE, { quest: 'q_mead', stage: ['get_fitting', 'bring_fitting'] }],
          text: 'Beste Freundinnen, von klein auf! Ihr Karren ist kaputt, sagst du? Dann geh zu Thorgrim – der flickt alles, was aus Eisen ist, und er mag Ida, auch wenn er’s niemals zugeben würde.',
        },
        {
          text: 'Beste Freundinnen, seit wir zusammen Kühe gehütet haben – oder die Kühe uns. Nach dem Tod ihres Vaters führt sie Hof Grünwiese ganz allein. Seit Tagen war sie nicht auf dem Markt, das sieht ihr gar nicht ähnlich. Wenn du Richtung Südwesten gehst, schau doch nach ihr.',
        },
      ],
      options: [{ text: 'Wie komme ich zum Hof Grünwiese?', goto: 'ida_way' }, BACK(), BYE()],
    },
    ida_way: {
      text: 'Vom Markt aus die Feldstraße nach Südwesten, an unseren Weizenfeldern vorbei. Wo die Bienen summen und die Vogelscheuche schief guckt, da bist du richtig. Grüß sie von mir!',
      options: [BACK(), BYE()],
    },

    // ───────── Dorfklatsch ─────────
    gossip: {
      mood: 'smug',
      text: [
        {
          when: [{ quest: 'q_prisoner', status: 'active' }, { notFlag: 'till.freed' }],
          text: 'Hast du’s gehört? Oswins Till ist seit fast zwei Wochen verschwunden, mit Karren und Maultier! Oswin sagt, der Junge trödelt. Aber Oswin hat gestern auf dem Markt vergessen zu feilschen. Vergessen! Da stimmt was nicht, das sag ich dir.',
        },
        {
          when: [{ flag: 'till.freed' }],
          text: 'Till ist zurück, gesund und hungrig! Er war bei Goblins eingesperrt, stell dir vor, und hat ihnen das Zählen beigebracht – sagt er. Seitdem hängt Oswin ihm an den Fersen wie eine Glucke. Und Rosa füttert ihn, bis er platzt.',
        },
        {
          when: [{ flag: 'vex.departed' }],
          text: 'Die Witwe Gerlinde hat wieder Fremde mit dem Besen von ihrer Tür gescheucht. Oswin hat seine Apfelschälmaschine vorgeführt – jetzt klebt Apfelmus an der Rathausdecke. Und seit die Gelehrte abgereist ist, sucht er verzweifelt eine neue Kundin, die in alten Silbermünzen zahlt.',
        },
        {
          text: 'Die Witwe Gerlinde hat wieder Fremde mit dem Besen von ihrer Tür gescheucht. Oswin hat seine Apfelschälmaschine vorgeführt – jetzt klebt Apfelmus an der Rathausdecke. Und die Gelehrte im Krug zahlt mit Münzen, die älter sind als Elinor. Das will was heißen!',
        },
      ],
      options: [
        { text: 'Erzähl mir mehr über die Gelehrte.', conditions: [{ notFlag: 'vex.departed' }], goto: 'vex' },
        { text: 'Rhogar läuft nachts durchs Dorf, hab ich gesehen.', goto: 'rhogar' },
        { text: 'Weißt du, wo Mondkraut wächst?', goto: 'moonwort' },
        BACK(),
        BYE(),
      ],
    },
    vex: {
      text: 'Vex heißt sie. Fragt jeden über die Alte Warte aus – mich auch, und ich weiß ja nun wirklich alles. Ich hab ihr nur die Hälfte erzählt. Mirella traut ihr nicht, und Mirella ist sonst die Freundlichkeit selbst.',
      options: [BACK(), BYE()],
    },
    rhogar: {
      text: 'Seit die Lichter an der Warte aufgetaucht sind, macht Rhogar jede Nacht seine Runde, mit Laterne und Schwert, bis kurz vor Mitternacht. Er sagt kaum ein Wort, aber er nickt jedem Fenster zu, hinter dem noch Licht brennt. Und Pip schleicht ihm hinterher und glaubt, keiner merkt’s.',
      options: [BACK(), BYE()],
    },
    moonwort: {
      text: 'Drüben im Dämmerwald, am Rand der Mondlichtung, wo die alten Bäume Schatten werfen. Nachts leuchtet es ein bisschen blau – Wendel sagt, wie „Funken, die sich verlaufen haben“. Das war das Poetischste, was er je gesagt hat.',
      options: [{ text: 'Wie komme ich zur Mondlichtung?', goto: 'moonwort_way' }, BACK(), BYE()],
    },
    moonwort_way: {
      text: 'Über die Brücke nach Osten, dann an der Weggabelung beim Wegweiser nach Norden in den Wald. Der Pfad führt geradewegs zum alten Steinkreis. Und nimm dir was zu essen mit, im Wald wird man hungrig.',
      options: [BACK(), BYE()],
    },

    // ───────── Alte Warte (Abzählreim) ─────────
    ruin: {
      effects: [{ type: 'setFlag', flag: 'tilda.told_rhyme' }],
      text: [
        {
          when: [{ flag: 'ruin.seal_open' }],
          text: `Geschichten? Nur unseren alten Abzählreim vom Seilspringen: ${RHYME} Und jetzt erzählt man sich, das Tor an der Warte steht wirklich offen. Großmutter hätte gesagt: Hab ich’s doch gewusst.`,
        },
        {
          text: `Geschichten? Nur einen Abzählreim, den wir als Mädchen beim Seilspringen gesungen haben: ${RHYME}`,
        },
      ],
      options: [
        { text: 'Hat der Reim etwas mit der Warte zu tun?', goto: 'ruin_meaning' },
        {
          text: 'Auf der Tafel in der Ruine steht etwas ganz Ähnliches!',
          conditions: [{ flag: 'ruin.tablet_read' }, { notFlag: 'ruin.seal_open' }],
          goto: 'ruin_tablet',
        },
        { text: 'Sing ihn bitte noch einmal.', goto: 'ruin' },
        BACK(),
        BYE(),
      ],
    },
    ruin_meaning: {
      text: 'Großmutter sagte, er sei älter als der Tempel, und man solle ihn nicht nach Sonnenuntergang singen – natürlich haben wir genau das getan. Sie erzählte auch von drei alten Steinen da oben: einer für den Mond, einer für den Fluss, einer für die Eiche. Wer beim Eichen-Vers stolperte, flog raus. Ich bin nie rausgeflogen!',
      options: [BACK(), BYE()],
    },
    ruin_tablet: {
      mood: 'surprised',
      text: 'Wirklich? Dann hatte Großmutter recht, und der Reim ist mehr als Kinderkram! Mond, Fluss, Eiche – in genau der Reihenfolge, sonst fliegst du raus. Das wusste ich schon mit sieben.',
      options: [BACK(), BYE()],
    },

    // ───────── Gemüse & Brot ─────────
    veg: {
      text: 'Gemüse kaufst du bei mir nur, wenn du einen Kochtopf dabeihast – sonst geh zu Rosa in den Krug, die macht was Anständiges draus. Sie kauft mir jeden Morgen um neun den schönsten Lauch weg.',
      options: [
        {
          text: 'Hast du vielleicht etwas Proviant für unterwegs?',
          once: true,
          conditions: [{ notFlag: 'tilda.gave_bread' }],
          effects: [
            { type: 'giveItem', item: 'bread', qty: 1 },
            { type: 'setFlag', flag: 'tilda.gave_bread' },
          ],
          goto: 'veg_bread',
        },
        BACK(),
        BYE(),
      ],
    },
    back: {
      mood: 'neutral',
      text: 'Der Rücken? Ach was. Er knirscht nur, seit ich gestern die Rübensäcke allein geschleppt hab. Wendel war ja im Krug. Mirella hätte eine Salbe dafür, aber dafür braucht sie Ringelblumen, und wann soll ich die pflücken? Zwischen Hacken und Markt?',
      options: [
        {
          text: 'Halt still – ich weiß, wo es klemmt.',
          once: true,
          conditions: [{ notFlag: 'tilda.back_helped' }],
          requires: [talent('heilkunde')],
          effects: [
            { type: 'giveItem', item: 'rations', qty: 2 },
            { type: 'setFlag', flag: 'tilda.back_helped' },
            xp('Tildas Rücken eingerenkt'),
          ],
          goto: 'back_better',
        },
        {
          text: 'Hier sind Ringelblumen. Für Mirellas Salbe.',
          once: true,
          conditions: [{ notFlag: 'tilda.back_helped' }],
          requires: [{ cond: { hasItem: 'flower_marigold' }, reason: 'Du hast keine Ringelblumen dabei.' }],
          effects: [
            { type: 'takeItem', item: 'flower_marigold' },
            { type: 'giveItem', item: 'rations', qty: 2 },
            { type: 'setFlag', flag: 'tilda.back_helped' },
          ],
          goto: 'back_flowers',
        },
        BACK(),
        BYE(),
      ],
    },
    back_better: {
      mood: 'surprised',
      text: 'Oh! Oh, da hat’s geknackt – und jetzt … jetzt ist es weg! Du hast goldene Hände, {player}. Hier, nimm zwei Päckchen Proviant: Brot, Speck und Käse, in Tuch eingeschlagen. Wer so hilft, soll unterwegs nicht hungern.',
      options: [{ text: 'Danke, Tilda!', goto: 'hub' }, BYE()],
    },
    back_flowers: {
      mood: 'happy',
      text: 'Ringelblumen! Für mich? … Ach, jetzt werd ich ganz rührselig. Die bring ich Mirella heute Abend, und morgen bin ich wieder wie neu. Hier, nimm zwei Päckchen Proviant: Brot, Speck und Käse, in Tuch eingeschlagen. Wer so an andere denkt, soll unterwegs nicht hungern.',
      options: [{ text: 'Gute Besserung, Tilda!', goto: 'hub' }, BYE()],
    },
    folk_hero: {
      mood: 'surprised',
      text: 'Ein Lied? Über … Moment. DU bist das? Die Fuhrleute aus dem Süden singen von jemandem, der sich für die Bauern gegen den Vogt gestellt hat! Ha! Bei mir isst du jederzeit mit, und kein Wort dagegen. Hier, nimm wenigstens etwas für unterwegs.',
      options: [
        {
          text: 'Danke, Tilda. Das bedeutet mir viel.',
          once: true,
          conditions: [{ notFlag: 'tilda.fed_hero' }],
          effects: [
            { type: 'giveItem', item: 'bread', qty: 1 },
            { type: 'giveItem', item: 'cheese', qty: 1 },
            { type: 'setFlag', flag: 'tilda.fed_hero' },
          ],
          goto: 'hub',
        },
        BACK(),
        BYE(),
      ],
    },
    veg_bread: {
      text: 'Hier, ein Laib Roggenbrot – Wendels Mehl, mein Ofen, das beste Brot im Tal. Erzähl’s nicht weiter, sonst steht morgen das halbe Dorf vor meiner Tür.',
      options: [{ text: 'Danke, Tilda!', goto: 'hub' }, BYE()],
    },
  },
};
