import type { Condition, DialogDef, DialogOption, Effect } from '../types';
import { atStage } from '../quests';
import { anyTalent, gold, talent, xp } from './hurdles';
import { MAIN_THORGRIM } from './mainStory';

/**
 * Thorgrim Ambossbart – zwergischer Schmied. Handel, Radbeschlag für q_mead, Freundschaft mit Zwergen.
 * Kennt den alten Silberstollen: [Geschichte]/[Steinkunde] oder eine alte Silbermünze → goblins.mine_known,
 * Hinweis auf die Schatzkammer. Grubenschlüssel: frei bei thorgrim.friend oder Soldat-Hintergrund, sonst
 * [Überreden], [Einschüchtern] oder 20 Gold Pfand.
 * Eigene Flags: thorgrim.key_given.
 */
const D = 'dlg.thorgrim';
const GIVE_KEY: Effect[] = [
  { type: 'giveItem', item: 'mine_key' },
  { type: 'setFlag', flag: 'thorgrim.key_given' },
];
const NOT_DWARF = { not: { race: 'dwarf' as const } };
/** Thorgrim gibt den Schlüssel ohne Weiteres: Freund (Zwerg) oder gedienter Soldat */
const TRUSTED = { any: [{ flag: 'thorgrim.friend' }, { background: 'soldier' }] };
/** Der Schlüssel wird gebraucht: Goblin- oder Gefangenen-Quest läuft bzw. der Befehl aus dem Lager liegt vor */
const NEEDS_KEY = [
  { notItem: 'mine_key' },
  { notFlag: 'thorgrim.key_given' },
  { any: [{ quest: 'q_goblins', status: 'active' as const }, { quest: 'q_prisoner', status: 'active' as const }, { hasItem: 'goblin_orders' }] },
];
const GOBLINS_DONE = { any: [{ flag: 'goblins.parley_fled' }, { flag: 'goblins.parley_paid' }] };
/** Thorgrim sitzt abends im Goldenen Krug. */
const AT_TAVERN: Condition = { npcAt: 'tavern.seat1' };
/** am Amboss in der Schmiede */
const AT_ANVIL: Condition = { npcAt: 'smithy.anvil' };

const HUB: DialogOption[] = [
  // ── Hauptgeschichte „Was aus den Sternen fällt“ (mainStory.ts) ──
  ...MAIN_THORGRIM.options,
  { text: 'Ich brauche einen Radbeschlag für Idas Karren.', conditions: atStage('q_mead', 'get_fitting'), goto: 'fitting' },
  { text: 'Zeig mir deine Waren.', effects: [{ type: 'openTrade', merchant: 'merchant.smith' }] },
  { text: 'Wie hat es dich nach Eichenfurt verschlagen?', goto: 'about' },
  { text: 'Erzähl mir von der Silberlaufbrücke.', goto: 'bridge' },
  { text: 'Was weißt du über den alten Silberstollen?', goto: 'mine' },
  { text: 'Der Stollen deiner Ahnen ist frei von Goblins.', conditions: [GOBLINS_DONE, { notVisited: `${D}.goblins_gone` }], goto: 'goblins_gone' },
  { text: 'Wie macht sich dein Lehrling?', goto: 'brakka' },
  { text: 'Was hältst du von der Alten Warte?', goto: 'ruin' },
  { text: 'Das war alles. Bis bald, Thorgrim.' },
];

export const dialog: DialogDef = {
  id: D,
  npc: 'thorgrim',
  entries: [{ when: [{ notFlag: 'met.thorgrim' }], node: 'first' }, { node: 'start' }],
  nodes: {
    ...MAIN_THORGRIM.nodes,
    first: {
      mood: 'neutral',
      text: [
        {
          when: [{ race: 'dwarf' }, AT_ANVIL],
          text: 'Beim Bart meiner Ahnen – {ein Zwerg! Wie lange hab ich keinen Landsmann|eine Zwergin! Wie lange hab ich keine Landsfrau} mehr gesehen. Thorgrim Ambossbart, Schmied. Setz dich, wenn du willst. Nur nicht auf den Amboss.',
        },
        {
          when: [{ race: 'dwarf' }],
          text: 'Beim Bart meiner Ahnen – {ein Zwerg! Wie lange hab ich keinen Landsmann|eine Zwergin! Wie lange hab ich keine Landsfrau} mehr gesehen. Thorgrim Ambossbart, Schmied in Eichenfurt, seit vierzig Jahren.',
        },
        {
          when: [{ race: 'orc' }, AT_ANVIL],
          text: 'Hm. Noch jemand mit Hauern in meiner Schmiede. Brakka, mein Lehrling, ist die beste Hand an der Esse, die ich seit Jahren hatte. Sag ihr das nicht. Thorgrim Ambossbart. Was willst du?',
        },
        {
          when: [{ race: ['high_elf', 'wood_elf'] }],
          text: 'Hm. {Ein Elf|Eine Elfe}. Ihr lebt zu lange, um euch über eine gute Klinge zu freuen – ihr wartet einfach, bis die schlechte rostet. Thorgrim Ambossbart, Schmied. Was willst du?',
        },
        {
          when: [AT_TAVERN],
          text: 'Hm. Ein neues Gesicht am Tisch. Thorgrim Ambossbart, Schmied. Wenn’s um Eisen geht, mach’s kurz. Wenn’s um Bier geht, setz dich.',
        },
        {
          when: [AT_ANVIL],
          text: 'Hm? Kundschaft. Thorgrim Ambossbart, Schmied. Ich mache Klingen, Beschläge und Ärger, wenn man mich beim Härten stört. Was willst du?',
        },
        {
          text: 'Hm? Thorgrim Ambossbart, Schmied. Ich mache Klingen, Beschläge und Ärger, wenn man mich beim Härten stört. Was willst du?',
        },
      ],
      options: HUB,
    },
    start: {
      mood: 'neutral',
      text: [
        {
          when: atStage('q_mead', 'get_fitting'),
          text: 'Du schon wieder. Ida schickt dich wegen ihrem Karren, was? Hab’s schon gehört – in diesem Dorf hört man alles, sogar durchs Hämmern.',
        },
        {
          when: [AT_TAVERN],
          text: 'Feierabendbier. Wenn’s um Eisen geht, mach’s kurz. Wenn’s um Bier geht, setz dich.',
        },
        {
          when: [GOBLINS_DONE, { notVisited: `${D}.goblins_gone` }],
          text: 'Die Goblins sind raus aus dem Stollen, hört man. Gut. Die Silberader können wieder ruhig in ihren Gräbern liegen.',
        },
        {
          when: [{ flag: 'thorgrim.friend' }, AT_ANVIL],
          text: 'Ah, {player}! Komm rein, {Landsmann|Landsfrau}. Die Esse ist heiß und das Bier ist kalt – so muss es sein.',
        },
        {
          when: [{ quest: 'q_mead', status: ['completed', 'failed'] }],
          text: 'Idas Karren rollt wieder, hab ich gehört. Gut. Mein Beschlag hält länger als der Karren. Was brauchst du?',
        },
        { text: 'Hm. Du. Was brauchst du?' },
      ],
      options: HUB,
    },
    hub: {
      text: [{ when: [AT_ANVIL], text: 'Noch was? Das Eisen wird nicht wärmer, während wir plaudern.' }, { text: 'Noch was?' }],
      options: HUB,
    },

    // ── Radbeschlag (q_mead) ──
    fitting: {
      mood: 'smug',
      text: [
        {
          when: [{ race: 'dwarf' }, AT_ANVIL],
          text: 'Ein Radbeschlag für Ida? Für {einen Landsmann|eine Landsfrau} mach ich das umsonst. Zwerge lassen Zwerge nicht im Regen stehen – und Ida backt die besten Honigkuchen im Tal.',
        },
        {
          when: [AT_ANVIL],
          text: 'Ein Radbeschlag. Pah, den schmiede ich mit verbundenen Augen. Aber Eisen wächst nicht auf Bäumen. Zwanzig Gold. Oder du bringst mir zwei Eisenbarren, dann will ich nur fünf für die Kohle.',
        },
        {
          text: 'Ein Radbeschlag. Pah, den schmiede ich mit verbundenen Augen – aber am Amboss, nicht hier. Komm in die Schmiede, gleich östlich vom Markt. Zwanzig Gold. Oder du bringst mir zwei Eisenbarren, dann will ich nur fünf für die Kohle.',
        },
      ],
      options: [
        {
          text: 'Danke, Meister Ambossbart. Ich schulde dir was.',
          conditions: [...atStage('q_mead', 'get_fitting'), { race: 'dwarf' }, AT_ANVIL],
          effects: [
            { type: 'giveItem', item: 'wheel_fitting' },
            { type: 'setFlag', flag: 'thorgrim.friend' },
          ],
          goto: 'fitting_friend',
        },
        {
          text: 'Hier sind zwanzig Gold. (20 Gold)',
          conditions: [...atStage('q_mead', 'get_fitting'), NOT_DWARF, AT_ANVIL],
          requires: [gold(20)],
          effects: [
            { type: 'takeGold', amount: 20 },
            { type: 'giveItem', item: 'wheel_fitting' },
          ],
          goto: 'fitting_done',
        },
        {
          text: 'Hier sind zwei Eisenbarren. (2 Eisenbarren, 5 Gold)',
          conditions: [...atStage('q_mead', 'get_fitting'), NOT_DWARF, AT_ANVIL],
          requires: [
            { cond: { hasItem: 'iron_ingot', count: 2 }, reason: 'Du hast keine zwei Eisenbarren.' },
            gold(5),
          ],
          effects: [
            { type: 'takeItem', item: 'iron_ingot', qty: 2 },
            { type: 'takeGold', amount: 5 },
            { type: 'giveItem', item: 'wheel_fitting' },
          ],
          goto: 'fitting_done',
        },
        { text: 'Wo bekomme ich Eisenbarren?', conditions: [NOT_DWARF], goto: 'iron_where' },
        { text: 'Ich komme in die Schmiede.', conditions: [{ not: AT_ANVIL }], goto: 'hub' },
        { text: 'Später.', conditions: [AT_ANVIL], goto: 'hub' },
      ],
    },
    iron_where: {
      text: 'Oswin hat welche im Laden, der Halsabschneider. Hinter meiner Schmiede liegt Altmetall – vielleicht findest du dort einen Barren, den Brakka verbummelt hat. Und Jasper faselt was von einer angespülten Kiste unten am Fluss, südlich seiner Hütte.',
      options: [
        { text: 'Zurück zum Radbeschlag.', goto: 'fitting' },
        { text: 'Ich sehe mich um.', goto: 'hub' },
      ],
    },
    fitting_done: {
      text: 'Wart kurz. … So. Noch warm, also nicht in die Hosentasche stecken. Sag Ida, sie soll die Nabe schmieren, sonst quietscht der Karren bis Hohenstein.',
      options: [{ text: 'Danke, Thorgrim.', goto: 'hub' }],
    },
    fitting_friend: {
      text: 'Schulden? Unter Zwergen? Bring mir irgendwann einen Krug Met vom Hof, dann sind wir quitt. … So, hier, noch warm. Und ab heute kriegst du bei mir Freundschaftspreise.',
      options: [{ text: 'Auf die Ahnen!', goto: 'hub' }],
    },

    // ── Themen ──
    about: {
      mood: 'thinking',
      text: 'Vom Grauen Joch runter, vor vierzig Jahren. Wollte nur durch. Dann hab ich das Wasser im Silberlauf probiert: kalt, klar, voller Eisen. Bestes Härtewasser diesseits der Berge. Also bin ich geblieben. Das Bier war auch nicht schlecht.',
      options: [
        { text: 'Vermisst du die Berge nie?', goto: 'about2' },
        { text: 'Verstehe.', goto: 'hub' },
      ],
    },
    about2: {
      text: 'Jeden Tag. Aber die Berge laufen nicht weg – und seit dem Steinschlag am Joch komme ich eh nicht rüber. Wenn der Pass im Frühjahr frei ist, schick ich meinem Vetter ein Fass Met. Damit er weiß, was er verpasst.',
      options: [{ text: 'Eine gute Rache.', goto: 'hub' }],
    },
    bridge: {
      mood: 'smug',
      text: 'Meine Ahnen haben sie gebaut. Ohne Mörtel, Stein auf Stein, so genau gehauen, dass kein Messer dazwischen passt. Unzählige Fluten hat sie gesehen und nicht mal gewackelt. Der Drachengeborene an der Brücke grüßt jeden Morgen den Schlussstein. Anständiger Kerl.',
      options: [{ text: 'Deine Ahnen wären stolz.', goto: 'hub' }],
    },
    brakka: {
      mood: 'thinking',
      text: 'Brakka? Kam als wütende Halbwüchsige hierher, hat mir in der ersten Woche zwei Hämmer zerbrochen. Heute ist sie die beste Hand an der Esse, die ich in vierzig Jahren gesehen hab. Hitzkopf, ja. Aber Eisen braucht Hitze.',
      options: [
        { text: 'Hast du ihr das je gesagt?', goto: 'brakka2' },
        { text: 'Sie hat Glück, dich zu haben.', goto: 'hub' },
      ],
    },
    brakka2: {
      text: 'Gesagt? Ich bin Zwerg, kein Barde. Ich hab ihr meinen alten Hammer geschenkt. Das reicht. … Erzähl ihr nichts davon.',
      options: [{ text: 'Kein Wort.', goto: 'hub' }],
    },
    // ── Alter Silberstollen (q_goblins / q_prisoner) ──
    mine: {
      text: [
        {
          when: [{ any: [{ hasItem: 'goblin_orders' }, { quest: 'q_goblins', stage: ['mine', 'report'] }] }],
          text: '„Silberloch“? So nennen diese Biester unseren Stollen? Pah! Der alte Silberstollen liegt nordwestlich vom Dorf – am Ende der Gasse hinter dem Krug den Hang hinauf. Zwergenarbeit, älter als Eichenfurt. Und jetzt hausen da Goblins. Ich könnte in meinen Amboss beißen.',
        },
        {
          when: [GOBLINS_DONE],
          text: 'Der Stollen ist wieder leer, seit die Goblins fort sind. Leer und still, wie es sich gehört. Wer da unten noch etwas sucht, findet höchstens Spinnweben – und vielleicht, was meine Ahnen zurückgelassen haben.',
        },
        {
          text: 'Der alte Silberstollen? Nordwestlich vom Dorf, den Pfad am Ende der Gasse hinter dem Krug hinauf. Zwergenarbeit. Seit hundert Jahren leer – das Silber ist ausgegraben, die Stützbalken sind morsch, und vorn hängt ein rostiges Gitter. Kein Ort für Leute ohne Bart.',
        },
      ],
      options: [
        {
          text: 'Wer hat den Stollen ursprünglich gegraben?',
          conditions: [{ notVisited: `${D}.mine_lore` }],
          requires: [anyTalent('geschichte', 'steinkunde')],
          effects: [{ type: 'setFlag', flag: 'goblins.mine_known' }, xp('Die Geschichte der Silberader')],
          goto: 'mine_lore',
        },
        {
          text: 'Kennst du die Prägung auf dieser alten Silbermünze?',
          conditions: [{ notVisited: `${D}.mine_lore` }],
          requires: [{ cond: { hasItem: 'old_coin' }, reason: 'Du hast keine alte Silbermünze dabei.' }],
          effects: [{ type: 'setFlag', flag: 'goblins.mine_known' }],
          goto: 'mine_lore',
        },
        {
          text: 'Wer hat den Stollen gegraben?',
          conditions: [{ notVisited: `${D}.mine_lore` }, { notVisited: `${D}.mine_lore_fail` }, { not: { any: [{ talent: 'geschichte' }, { talent: 'steinkunde' }] } }],
          goto: 'mine_lore_fail',
        },
        { text: 'Erzähl mir noch mal von der Sippe Silberader.', conditions: [{ visited: `${D}.mine_lore` }], goto: 'mine_lore' },
        {
          text: 'Ich brauche den Schlüssel zum Gittertor.',
          once: true,
          conditions: [...NEEDS_KEY, TRUSTED],
          effects: GIVE_KEY,
          goto: 'key_given',
        },
        {
          text: 'Gib mir den Schlüssel. Ich bringe die Goblins aus dem Stollen.',
          conditions: [...NEEDS_KEY, { not: TRUSTED }],
          requires: [talent('ueberreden')],
          effects: [...GIVE_KEY, xp('Thorgrim überzeugt')],
          goto: 'key_given',
        },
        {
          text: 'Den Schlüssel. Sofort. Oder ich hole ihn mir.',
          conditions: [...NEEDS_KEY, { not: TRUSTED }],
          requires: [talent('einschuechtern')],
          effects: [...GIVE_KEY, xp('Thorgrim eingeschüchtert')],
          goto: 'key_scared',
        },
        {
          text: 'Ich hinterlege dir zwanzig Gold als Pfand für den Schlüssel.',
          conditions: [...NEEDS_KEY, { not: TRUSTED }],
          requires: [gold(20)],
          effects: [{ type: 'takeGold', amount: 20 }, ...GIVE_KEY],
          goto: 'key_pledge',
        },
        { text: 'Danke, Thorgrim.', goto: 'hub' },
      ],
    },
    mine_lore: {
      mood: 'sad',
      text: 'Meine Leute. Die Sippe Silberader, vor dreihundert Jahren. Sie haben für Valdrun Silber gegraben, und er hat daraus Münzen schlagen lassen, um seine Wächter zu bezahlen. Jede Münze ein Eid. Als der Magier starb, haben die Silberader ihre Schatzkammer zugemauert, tief hinten, wo der Stollen eingebrochen ist. Ich hab sie nie gesucht. Ich hab genug Silber im Bart.',
      options: [
        {
          text: 'Eine zugemauerte Schatzkammer?',
          once: true,
          effects: [xp('Die Schatzkammer der Silberader', 25)],
          goto: 'mine_vault',
        },
        { text: 'Zurück zum Stollen.', goto: 'mine' },
        { text: 'Danke für die Geschichte.', goto: 'hub' },
      ],
    },
    mine_vault: {
      text: 'Wenn es sie noch gibt, liegt sie hinter dem Geröll im eingestürzten Gang. Den Felsen kriegt man mit Kraft weg – oder mit Verstand: Jeder Brocken hat einen Keilstein, der ihn hält. Dann such nach Steinen, die nicht passen. Zwerge mauern ordentlich – wenn bei uns ein Stein schief sitzt, ist es Absicht. Und was du findest, gehört dem, der es findet. So ist das Gesetz unter Tage.',
      options: [{ text: 'Zurück zum Stollen.', goto: 'mine' }, { text: 'Danke, Thorgrim.', goto: 'hub' }],
    },
    mine_lore_fail: {
      text: 'Wer? Zwerge, wer sonst. Wer hätte sonst den Verstand, einen Berg auszuhöhlen, ohne dass er einem auf den Kopf fällt? Mehr erzähl ich nicht jedem, der fragt. Zwergensachen. … Es sei denn, du bringst mir etwas aus jener Zeit. Altes Silber, zum Beispiel. Liegt genug davon in der Warte herum.',
      options: [{ text: 'Zurück zum Stollen.', goto: 'mine' }, { text: 'Schon gut.', goto: 'hub' }],
    },
    key_given: {
      mood: 'thinking',
      text: [
        {
          when: [{ background: 'soldier' }, { notFlag: 'thorgrim.friend' }],
          text: 'Ein Soldat. Das sieht man an der Art, wie du stehst. Du weißt, was man mit Schlüsseln macht: aufschließen, wieder abschließen, nicht verlieren. Hier. Mein Großvater hat das Gitter geschmiedet.',
        },
        {
          when: [{ flag: 'thorgrim.friend' }],
          text: 'Für {einen Landsmann|eine Landsfrau}? Ohne Frage. Hier, nimm. Mein Großvater hat das Gitter geschmiedet, und der Schlüssel hängt seit fünfzig Jahren über meiner Esse. Bring ihn heil zurück – und die Goblins nicht.',
        },
        {
          text: 'Hm. Du hast recht. Lieber du als die Goblins. Hier – der Schlüssel hängt seit fünfzig Jahren über meiner Esse. Er ist älter als du, also behandle ihn mit Respekt.',
        },
      ],
      options: [{ text: 'Ich passe darauf auf.', goto: 'hub' }],
    },
    key_pledge: {
      text: 'Ein Pfand? … Hm. Ehrlich gedacht. Zwanzig Gold, und der Schlüssel geht über den Tresen. Das Gold behalte ich, falls du nicht wiederkommst – dann kauf ich davon ein neues Schloss. Und Blumen für dein Grab. Kleine.',
      options: [{ text: 'Ich komme wieder.', goto: 'hub' }],
    },
    key_scared: {
      mood: 'surprised',
      text: '… Du meinst es ernst. Gut. Wer so guckt, jagt vielleicht auch Goblins aus einem Stollen. Nimm ihn. Und jetzt raus aus meiner Schmiede, bevor ich es mir anders überlege.',
      options: [{ text: 'Danke.', goto: 'hub' }],
    },
    goblins_gone: {
      mood: 'happy',
      text: 'Die Ahnen grüßen dich, sagt man bei uns, wenn jemand ihre Hallen gesäubert hat. Ich sag das nicht oft. Eigentlich nie. … Die Ahnen grüßen dich.',
      options: [{ text: 'Und ich grüße sie zurück.', goto: 'hub' }],
    },

    ruin: {
      mood: 'smug',
      text: 'Valdruns Turm? Magierpfusch. Kein Fundament, das den Namen verdient – kein Wunder, dass er eingestürzt ist. Aber die Siegelsteine im Hof … die hat ein Steinmetz gehauen, der sein Handwerk verstand. Wer dort unten etwas eingesperrt hat, wollte, dass es dort bleibt.',
      options: [{ text: 'Das klingt nicht beruhigend.', goto: 'hub' }],
    },
  },
};
