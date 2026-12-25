/**
 * Zurufe („Barks“): kurze, situative Sätze der Bewohner, wenn die Spielfigur vorbeigeht.
 * Auswahl und Abklingzeiten: `src/engine/ambient/barks.ts` (BarkSystem), Anzeige: `src/ui/barks.ts`.
 *
 * Filter (alle optional, alle müssen passen):
 * - `when`: Bedingungen über den Spielstand (Quests, Flags, Volk/Klasse/Hintergrund/Talente der Figur …)
 * - `time`: Tageszeit (morning 5–10, day 10–17, evening 17–21:30, night 21:30–5 Uhr)
 * - `weather`: Wetterlage ('wet' = Niesel, Regen oder Gewitter)
 * - `activity`: Tätigkeit des Bewohners. Schlafende Bewohner sagen nur Zurufe mit activity ['sleep'].
 * - `danger`: true = nur, wenn eine Gefahr in der Nähe ist; fehlt = egal; false = nie bei Gefahr
 * - `place`: nur draußen/drinnen
 * - `at`: Ort des Bewohners (Navigationsknoten oder Präfix mit `*`) – für alles, was einen Ort voraussetzt
 *   („Fass ruhig an“ gilt am Stand, nicht auf der Landstraße); unterwegs trifft `at` nie zu
 * - `hour`: Stunden [von, bis) – feiner als `time`, über Mitternacht, wenn von > bis
 * - `walking`: true = nur unterwegs, false = nur am Ort
 * Regel (Version 2.24, tests/zurufe.test.ts): Ein Zuruf setzt nur voraus, was seine Filter sicherstellen.
 * Spezifischere Zurufe werden bevorzugt (siehe BarkSystem).
 */
import type { Activity, Condition } from './types';

export type BarkTime = 'morning' | 'day' | 'evening' | 'night';
export type BarkWeather = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'wet';

export interface BarkDef {
  id: string;
  /** NPC-ID oder '*' (alle Bewohner) */
  npc: string;
  text: string;
  when?: Condition[];
  time?: BarkTime[];
  weather?: BarkWeather[];
  activity?: Activity[];
  danger?: boolean;
  place?: 'outside' | 'inside';
  at?: string | string[];
  hour?: [number, number];
  walking?: boolean;
  /** Grundgewicht (Standard 1) */
  weight?: number;
  /** höchstens einmal je Spielsitzung */
  once?: boolean;
}

const q = (quest: string, status: 'active' | 'completed' | 'notStarted' = 'active'): Condition => ({ quest, status });
const st = (quest: string, stage: string | string[]): Condition => ({ quest, stage });
const flag = (f: string): Condition => ({ flag: f });
const elf: Condition = { race: ['high_elf', 'wood_elf', 'half_elf'] };
/** der Kohlenmeiler brennt wieder (vorher ist er kalt – Zurufe über heißen Boden wären falsch) */
const LIT: Condition = { flag: 'q_coal.lit' };
/** wo Yaevis Spuren liest: im Dämmerwald, am Ufer, am Pfad zum Stollen */
const TRAIL = ['forest.*', 'camp.bank', 'mine.watch'];
/** Almas Weide hinter dem Weiler: Was die Herde voraussetzt, gilt nur dort */
const MEADOW = 'hamlet.meadow*';

type B = Omit<BarkDef, 'npc' | 'id'>;
function group(npc: string, list: B[]): BarkDef[] {
  return list.map((b, i) => ({ ...b, npc, id: `${npc}.${i + 1}` }));
}

export const BARKS: BarkDef[] = [
  ...group('berthold', [
    { text: 'Der Krug ist offen, die Bänke sind warm – such dir einen Platz!', time: ['day', 'evening'] },
    { text: 'Zwölf Schürzen im Jahr von Hilde aus Lindenbruch. Zehn, wenn Rosa fragt.' },
    { text: 'Früh auf den Beinen? Rosas Eintopf braucht noch ein Stündchen.', time: ['morning'] },
    { text: 'Bei dem Wetter schmeckt der Met gleich doppelt so gut.', weather: ['wet'], weight: 2 },
    { text: 'Ohne Idas Honig bleibt mein Metfass trocken … Warst du schon auf Hof Grünwiese?', when: [st('q_mead', 'ask_ida')], weight: 3 },
    { text: 'Der Krug ist wieder voll – und das verdanke ich dir!', when: [q('q_mead', 'completed'), { notFlag: 'berthold.angry' }], weight: 2 },
    { text: 'Hmpf. Du schon wieder.', when: [flag('berthold.angry')], weight: 4 },
    { text: '{Ein Zwerg|Eine Zwergin}! Im Keller liegt noch ein Fass Dunkelbier – nur für Kenner.', when: [{ race: 'dwarf' }], weight: 2, once: true },
    { text: 'Abends ist die Bühne frei, falls dir die Finger jucken.', when: [{ any: [{ class: 'bard' }, { background: 'entertainer' }] }], weight: 2 },
    { text: 'Letzte Runde ist längst vorbei … aber für dich drück ich ein Auge zu.', hour: [23, 5] },
    { text: 'Gerüchte gibt’s hier umsonst. Den Met nicht.', weight: 0.8 },
  ]),
  ...group('rosa', [
    { text: 'Riechst du das? Linseneintopf, frisch vom Feuer!', activity: ['work_stir'] },
    { text: 'Pip! Wo steckt der Junge schon wieder …', time: ['morning', 'day'] },
    { text: 'Ach, eine vom Hügelvolk! Für dich gibt’s die doppelte Portion.', when: [{ race: 'halfling' }], weight: 3, once: true },
    { text: 'Regen auf dem Dach – das beste Gewürz für Eintopf.', weather: ['wet'], at: 'tavern.hearth', weight: 2 },
    { text: 'Honigkuchen gibt’s erst, wenn der Teller leer ist!', time: ['evening'], at: 'tavern.hearth' },
    { text: 'Mehl, Zwiebeln, Linsen … irgendwas vergesse ich doch immer.', time: ['morning'] },
    { text: 'Die Wölfe sind fort, sagt man. Endlich kann Ida wieder ruhig schlafen.', when: [q('q_wolves', 'completed')], weight: 2 },
    { text: 'Du siehst hungrig aus. Alle Helden sehen hungrig aus.' },
    { text: 'Den dicksten Lauch zuerst, Tilda. Berthold merkt den Unterschied nicht, ich schon.', at: 'market.stall1_front', weight: 2 },
  ]),
  ...group('oswin', [
    { text: 'Preise wie vor hundert Jahren! Na ja … fast.', at: 'store.counter' },
    { text: 'Hildes Tuch aus Lindenbruch ist gut. Sag ihr bloß nicht, dass ich das gesagt habe.', time: ['day'] },
    { text: 'Seil, Laternenöl, Kerzen – alles, was man unterwegs so braucht!', at: 'store.counter' },
    { text: 'Hast du etwas von Till gehört? Er ist nie aus dem Stollen zurückgekommen …', when: [q('q_prisoner'), { notFlag: 'till.freed' }], weight: 4 },
    { text: 'Mein Till ist wieder da! Für dich gibt’s immer Rabatt. Einen kleinen.', when: [flag('till.freed')], weight: 2 },
    { text: '{Ein Gnom|Eine Gnomin}! Endlich jemand, der meine Apfelschälmaschine zu würdigen weiß.', when: [{ race: 'gnome' }], weight: 3, once: true },
    { text: 'Ich hab ein Auge auf dich, Freundchen. Und auf meine Ware.', when: [{ any: [{ class: 'rogue' }, { background: 'criminal' }] }], weight: 2 },
    { text: 'Regen ist gut fürs Geschäft – die Leute kaufen Kerzen und bleiben daheim.', weather: ['wet'], weight: 2 },
    { text: 'Der Laden ist zu! Komm morgen wieder – am besten mit Gold.', at: 'tavern.seat4' },
    { text: 'Ein Krug am Abend rechnet sich. Zwei schon nicht mehr.', at: 'tavern.seat4' },
  ]),
  ...group('thorgrim', [
    { text: 'Hmpf. Aus dem Weg, die Esse wartet nicht.', activity: ['work_hammer'], weight: 2 },
    { text: 'Gutes Eisen braucht Geduld. Schlechtes noch mehr.' },
    { text: 'Ein Kind der Berge! Bei Stein und Amboss, sei gegrüßt.', when: [{ race: 'dwarf' }], weight: 3, once: true },
    { text: 'Pass auf deine Klinge auf, dann passt sie auf dich auf.', when: [{ any: [{ class: 'fighter' }, { background: 'soldier' }] }], weight: 2 },
    { text: 'Regen. Gut fürs Härten, schlecht für die Knie.', weather: ['wet'], weight: 2 },
    { text: 'Na, Freund? Die Esse brennt, wenn du was brauchst.', when: [flag('thorgrim.friend')], at: 'smithy.anvil', weight: 2 },
    { text: 'Feierabend. Ein Krug Dunkles wartet.', hour: [19, 20], walking: true, weight: 2 },
    { text: 'Das Dunkle hier ist gut. Sag’s dem Wirt nicht, sonst wird es teurer.', at: 'tavern.seat1' },
    { text: 'Spitzohren kommen und gehen. Gutes Eisen bleibt.', when: [elf], weight: 1.5 },
  ]),
  ...group('brakka', [
    { text: 'Thorgrim sagt, ich soll weniger fluchen. Verdammt schwer.' },
    { text: 'Eine aus meinem Volk! Lass dich von den Dörflern nicht anstarren.', when: [{ race: 'orc' }], weight: 3, once: true },
    { text: 'Noch hundert Nägel, dann darf ich ein Schwert schmieden. Sagt er.', activity: ['work_hammer'], weight: 1.5 },
    { text: 'Lust auf Armdrücken? Später, wenn der Alte nicht hinsieht.', when: [{ stat: 'kraft', min: 3 }], weight: 2 },
    { text: 'Die Goblins sind abgezogen? Schade. Ich hätte ihnen gern meine Meinung gesagt.', when: [q('q_goblins', 'completed')], weight: 2 },
    { text: 'Früh am Amboss, spät im Bett. So ist das Schmiedeleben.', time: ['morning'] },
    { text: 'Regen zischt so schön auf heißem Eisen.', weather: ['wet'], activity: ['work_hammer'], weight: 2 },
  ]),
  ...group('mirella', [
    { text: 'Der Wald flüstert heute unruhig.' },
    { text: 'Mondkraut blüht nur, wo das Licht der Nacht hinfällt – denk daran.', when: [st('q_moonwort', 'collect')], weight: 3 },
    { text: 'Eine Schwester aus den Hainen! Der Wald hat dich hergeführt.', when: [{ race: 'wood_elf' }], weight: 3, once: true },
    { text: 'Du riechst nach Moos und Wind. Eine Waldläuferin, ein Waldläufer?', when: [{ class: 'ranger' }], weight: 2 },
    { text: 'Nebel am Morgen – die Pilze werden heute prächtig.', weather: ['fog'], time: ['morning'], weight: 3 },
    { text: 'Die Lichter an der Warte … sie tanzen wieder.', time: ['night', 'evening'], when: [{ not: q('q_ruin', 'completed') }] },
    { text: 'Regen tränkt die Wurzeln. Die Kräuter danken es.', weather: ['wet'], weight: 2 },
    { text: 'Du kennst dich mit Kräutern aus? Dann schau dir meine Salbeibeete an.', when: [{ talent: 'heilkunde' }], weight: 2 },
    { text: 'Salbei, Minze, Baldrian. Wer sie verwechselt, schläft drei Tage.' },
    { text: 'Nicht in die Beete, bitte. Der Thymian nimmt das persönlich.', at: 'herb_garden' },
  ]),
  ...group('elinor', [
    { text: 'Möge das Morgenlicht deinen Weg erhellen.' },
    { text: '{Ein Diener|Eine Dienerin} des Lichts! Der Tempel steht dir jederzeit offen.', when: [{ any: [{ class: 'cleric' }, { background: 'acolyte' }] }], weight: 3 },
    { text: 'Die Toten an der Warte finden keine Ruhe … Bring das geweihte Öl, wenn du bereit bist.', when: [q('q_undead')], weight: 3 },
    { text: 'Die Gebeine ruhen wieder. Das Licht dankt dir.', when: [flag('undead.rite_done')], weight: 2 },
    { text: 'Auch die Nacht gehört dem Licht – sie wartet nur auf den Morgen.', time: ['night'] },
    { text: 'Die Morgenandacht hat begonnen. Du bist willkommen.', hour: [6, 8], at: 'temple.altar' },
    { text: 'Fürchte das Gewitter nicht. Es ist nur der Himmel, der seufzt.', weather: ['storm'], weight: 4 },
    { text: 'Fürchte die Blicke nicht, Kind. Im Licht sind alle gleich.', when: [{ race: 'tiefling' }], weight: 2, once: true },
    { text: 'Das Licht hat Geduld. Mit jedem.' },
    { text: 'Ich lese den Toten ihre Namen vor. Damit sie wissen, dass man sie noch kennt.', at: 'cemetery' },
  ]),
  ...group('aldric', [
    { text: 'Ah, unser Gast! Ich hoffe, Eichenfurt gefällt dir.', weight: 0.8 },
    { text: 'Diese Lichter an der Alten Warte … ich habe seit Tagen kaum geschlafen.', when: [q('q_ruin')], weight: 3 },
    { text: 'Die Warte ist dunkel. Das verdanken wir dir.', when: [q('q_ruin', 'completed')], weight: 2 },
    { text: 'Der Brief an Rhogar – nicht vergessen, ja?', when: [q('q_letter')], weight: 3 },
    { text: 'Schon wieder eine Ratssitzung. Es geht um … Ziegen. Wieder.', time: ['morning', 'day'] },
    { text: 'Regen. Dann tagt der Rat eben drinnen. Wie immer.', weather: ['wet'], weight: 2 },
    { text: 'Du kennst dich mit Geschichte aus? Frag mich einmal nach Hadmar, dem Gründer!', when: [{ talent: 'geschichte' }], weight: 2 },
    { text: 'Ein Pfeifchen am Abend, und die Welt ist in Ordnung.', time: ['evening'] },
  ]),
  ...group('tilda', [
    { text: 'Schöner Tag zum Hacken! Oder zum Zuschauen, ganz wie du willst.', weather: ['clear', 'cloudy'], activity: ['work_hoe'] },
    { text: 'Regen! Endlich! Die Rüben haben schon gebettelt.', weather: ['drizzle', 'rain'], weight: 3 },
    { text: 'Frisches Gemüse! Rüben, Lauch, Kohl – heute früh noch im Boden!', at: 'market.stall1' },
    { text: 'Du bist doch die Heldengestalt, von der alle erzählen? Hier, eine Rübe für dich.', when: [{ background: 'folk_hero' }], at: ['market.stall1', 'fields.v1', 'fields.veg'], weight: 2, once: true },
    { text: 'Mein Rücken dankt dir immer noch!', when: [flag('tilda.back_helped')], weight: 2 },
    { text: 'Nachts hör ich die Wölfe am Westhang. Mir wird ganz anders.', when: [q('q_wolves')], weight: 2 },
    { text: 'Bei uns gibt’s heut Kohlsuppe. Wie jeden Tag.', time: ['evening'] },
    { text: 'Ab ins Haus, bei dem Wetter holt einen der Blitz!', weather: ['storm'], place: 'outside', weight: 4 },
    { text: 'Wendel sagt drei Worte am Tag. Den Rest übernehme ich.' },
    { text: 'Erst ein Becher was Warmes. Vorher rede ich mit niemandem. Fast niemandem.', at: 'mahlstein.hearth' },
  ]),
  ...group('wendel', [
    { text: 'Hm.' },
    { text: 'Der Fluss redet heute viel.' },
    { text: 'Mehr Wasser, mehr Mehl.', weather: ['wet'], weight: 2 },
    { text: 'Der Mühlstein läuft rund. Gut.', when: [flag('wendel.millstone')], weight: 2 },
    { text: 'Du verstehst was von Zahnrädern? … Komm mal zur Mühle.', when: [{ any: [{ race: 'gnome' }, { talent: 'fallen' }] }], weight: 2, once: true },
    { text: 'Früh. Mühle läuft schon.', time: ['morning'], at: 'mill.work' },
    { text: 'Geh heim. Ist spät.', time: ['night'] },
    { text: 'Nebel. Pass auf am Ufer.', weather: ['fog'], weight: 2 },
  ]),
  ...group('ida', [
    { text: 'Pass auf die Bienen auf – sie mögen keine Eile.', time: ['morning', 'day'] },
    { text: 'Das Rudel war wieder an meinen Schafen … Hast du den Bau gefunden?', when: [st('q_wolves', ['find_den', 'deal'])], weight: 3 },
    { text: 'Die Wölfe sind ruhig geworden. Und niemandem ist etwas geschehen.', when: [flag('wolves.calmed')], weight: 2 },
    { text: 'Das Heulen ist fort. Ich schlafe endlich wieder durch.', when: [flag('wolves.driven_off')], weight: 2 },
    { text: 'Du hast ein Händchen für Tiere, das seh ich sofort.', when: [{ talent: 'tiere' }], weight: 2 },
    { text: 'Bei Regen bleiben die Bienen daheim. Kluge Tierchen.', weather: ['wet'], weight: 2 },
    { text: 'Die Bienen sind schon wach. Und ich leider auch.', time: ['morning'] },
    { text: 'Bleib nicht zu lange draußen – die Wölfe streunen nah am Hof!', danger: true, weight: 5 },
    { text: 'Ein Hof ist nie fertig. Nur der Tag.' },
    { text: 'Schluss ist, wenn die Hühner drin sind.', time: ['evening'] },
  ]),
  ...group('pip', [
    { text: 'Eines Tages reite ich für den Grafen!' },
    { text: 'Ist das ein echtes Schwert? Darf ich mal halten? Nur ganz kurz?', when: [{ class: 'fighter' }], weight: 2 },
    { text: 'Die Pferde sind unruhig heute. Die riechen bestimmt was.', weather: ['storm', 'fog'], at: ['stable.front', 'stable.paddock'], weight: 2 },
    { text: 'Nasse Pferde riechen wie … nasse Pferde.', weather: ['wet'], at: ['stable.front', 'stable.paddock'], weight: 2 },
    { text: 'Hey, du bist ja nicht größer als ich! Herrlich.', when: [{ race: ['halfling', 'gnome'] }], weight: 3, once: true },
    { text: 'Kannst du Feuer spucken? Zeig mal! Bitte!', when: [{ race: 'dragonborn' }], weight: 3, once: true },
    { text: 'Rosa ruft gleich zum Essen. Wenn ich mich nicht verstecke.', hour: [16.5, 19.5] },
    { text: 'Rhogar sagt, Goblins lauern im Osten. Ich hab keine Angst. Fast keine.', when: [q('q_goblins')], weight: 2 },
  ]),
  ...group('vex', [
    { text: 'Alte Steine, alte Geschichten … faszinierend.' },
    { text: 'Du riechst nach Pergament und Tinte. Eine verwandte Seele.', when: [{ any: [{ class: 'wizard' }, { talent: 'arkanes' }] }], weight: 2 },
    { text: 'Eine von uns. Die Blicke hier gewöhnst du dir ab – irgendwann.', when: [{ race: 'tiefling' }], weight: 3, once: true },
    { text: 'Die Warte birgt etwas Wertvolles. Wir sollten uns unterhalten.', when: [q('q_ruin')], weight: 2 },
    { text: 'Die Nacht ist die ehrlichste Zeit. Niemand sieht genau hin.', time: ['night'] },
    { text: 'Ein Handel ist ein Handel. Ich vergesse dich nicht.', when: [flag('amulet.vex')], weight: 3 },
    { text: 'Regen verwischt Spuren. Praktisch, nicht wahr?', weather: ['wet'], weight: 2 },
    { text: 'Ich erkenne Leute, die Schlösser mögen. Psst.', when: [{ any: [{ background: 'criminal' }, { talent: 'schloesser' }] }], weight: 2 },
    { text: 'Stör mich ruhig. Die Seite läuft nicht weg.', activity: ['read'] },
    { text: 'Jedes Dorf hat ein Geheimnis. Dieses hat mehrere.' },
  ]),
  ...group('rhogar', [
    { text: 'Halt. … Ach, du bist es. Weiter.' },
    { text: 'Nachts bleibt man auf den Wegen. Befehl ist Befehl.', time: ['night', 'evening'] },
    { text: 'Diese Haltung … du hast gedient. Wo?', when: [{ background: 'soldier' }], weight: 3, once: true },
    { text: 'Blut vom selben Feuer. Ehre deinem Clan.', when: [{ race: 'dragonborn' }], weight: 3, once: true },
    { text: 'Ich erwarte Nachricht vom Vorsteher.', when: [q('q_letter')], weight: 3 },
    { text: 'Die Krummzahn-Bande wird frecher. Halte die Augen offen, östlich der Brücke.', when: [q('q_goblins')], weight: 2 },
    { text: 'Die Goblins sind fort, ohne dass Blut floss. Gute Arbeit.', when: [q('q_goblins', 'completed')], weight: 2 },
    { text: 'Sturm zieht auf. Die Brücke hält. Sie hat Schlimmeres gesehen.', weather: ['storm'], weight: 4 },
    { text: 'Achtung! Da draußen bewegt sich etwas!', danger: true, weight: 5 },
    { text: 'Die Brücke ist frei. So soll es bleiben.', at: 'bridge.guard' },
    { text: 'Marktrunde. Wer etwas gesehen hat, sagt es mir.', hour: [12, 14], at: ['market.*', 'road.w1', 'temple.lane'] },
  ]),
  ...group('hilde', [
    { text: 'Lindenbrucher Tuch! Zweimal gewalkt, hält dreißig Winter!', at: 'market.stall2' },
    { text: 'Fass ruhig an. Das ist Wolle, kein Glas.', at: ['market.stall2', 'weaver.wheel'] },
    { text: 'Stadtwolle. Pah. Die fusselt, wenn man sie schief ansieht.' },
    { text: 'Der Weg ins Dorf ist jeden Morgen gleich lang. Leider.', time: ['morning'], walking: true, weight: 2 },
    { text: 'Anderthalb Stunden hin, anderthalb zurück. Das Tuch trägt sich nicht von selbst.', walking: true },
    { text: 'Bei Regen filzt mir das Garn auf der Leine.', weather: ['wet'], weight: 2 },
    { text: 'Der Webstuhl klappert wieder. So muss ein Tag klingen.', when: [{ quest: 'q_wool', status: 'completed' }], at: 'weaver.wheel', weight: 2 },
    { text: 'Abends zähle ich Fäden. Besser als Schafe.', time: ['evening', 'night'] },
  ]),
  ...group('alma', [
    { text: 'Langsam. Wenn du rennst, rennen sie auch.', at: MEADOW },
    { text: 'Wolke, Distel, Hinkebein … wo ist Hadmar?', at: MEADOW },
    { text: 'Sie liegen. Es bleibt trocken.', weather: ['clear', 'cloudy'], at: MEADOW },
    { text: 'Hintern zum Wind. Der Regen hört bald auf.', weather: ['wet'], at: MEADOW, weight: 2 },
    { text: 'Bim, bim. So muss das klingen.', when: [{ flag: 'alma.bell_returned' }], at: MEADOW, weight: 2 },
    { text: 'Früh ist das Gras am süßesten. Sagen die Schafe.', time: ['morning'], at: MEADOW },
    { text: 'Hadmar! Nicht dorthin!', at: MEADOW },
    { text: 'Mittag. Die Schafe kauen. Ich auch.', at: 'hamlet.yard' },
    { text: 'Die Schafe schlafen. Ich zähle sie trotzdem noch einmal.', at: 'shepherd.hearth' },
    { text: 'Sechs Schafe und ein Hammel. Mehr braucht kein Mensch.' },
  ]),
  ...group('brakk', [
    { text: 'Nadeln, Garn, Kerzen, Zunder! Alles, was in einen Korb passt!', at: ['hamlet.bench', 'market.*', 'smithy.front', 'road.fork'] },
    { text: 'Was ich nicht habe, braucht man nicht. Meistens.' },
    { text: 'Grüß mir Brakka in der Schmiede. Meine Schwester – sie hat den Hammer geerbt, ich die Füße.' },
    { text: 'Vierzig Pfund auf dem Rücken. Fünfzig, wenn es regnet.', weather: ['wet'], weight: 2 },
    { text: 'Morgens Lindenbruch, mittags Markt, abends Krug. Seit elf Jahren.' },
    { text: 'Unter der Linde sitzt es sich besser als auf jedem Markt.', at: 'hamlet.bench' },
    { text: 'Am Wegkreuz kommt jeder vorbei, der irgendwohin will.', at: 'road.fork' },
    { text: 'Die Füße hoch und ein Krug davor. Dafür läuft man.', time: ['evening'], at: 'tavern.seat8' },
  ]),
  ...group('thorwall', [
    { text: 'Thorwall. Wer ist hier zuständig?', when: [{ notFlag: 'met.thorwall' }] },
    { text: 'Die Niete ist zwergisch, der Griff nicht. Wer hat das neu gefasst?', at: 'smithy.floor' },
    { text: 'Erst klären, was erwartet wird. Dann zusagen.' },
    { text: 'Ich bin gleich bei dir. Das Morgenlicht hat hier Hausrecht.', at: 'temple.aisle' },
    { text: 'Zwergenarbeit. Sieh dir die Fuge an.', at: 'bridge.joint_t' },
    { text: 'Sieben. Alle da.', at: 'camp.f1', hour: [19.5, 21.5] },
    { text: 'Zugesagt ist zugesagt. Dein Platz ist frei.', when: [{ quest: 'q_company', status: 'completed' }], weight: 2 },
  ]),
  ...group('yaevis', [
    { text: 'Geknickter Halm. Vor dir war schon jemand hier.', at: TRAIL },
    { text: 'Die Spur führt weiter.', at: TRAIL },
    { text: 'Hier hat jemand angehalten und zurückgeschaut.', at: TRAIL },
    { text: 'Hörst du den Häher? Am Waldrand bewegt sich etwas.', time: ['day'] },
    { text: 'Regen nimmt die Spuren. Morgen fange ich neu an.', weather: ['wet'], weight: 2 },
    { text: 'Fyra? … Sie kommt, wenn sie will.', time: ['evening'] },
    { text: 'Wer still sitzt, hört mehr als der, der sucht.' },
  ]),
  ...group('tibba', [
    { text: 'Hast du es selbst gesehen? Oder nur gehört?' },
    { text: 'Erzähl mir genau, wo du standest.' },
    { text: 'Warte – … Entschuldige. Noch einmal von vorn.' },
    { text: 'Was man sich erzählt, zählt nicht. Wer war dort?', time: ['day'] },
    { text: 'Frag mich nachher noch mal.', time: ['evening'] },
    { text: 'Bei Regen bleiben die Leute stehen. Dann erzählen sie mehr.', weather: ['wet'], weight: 2 },
  ]),
  ...group('pelaios', [
    { text: 'Wer zahlt das am Ende?' },
    { text: 'Sag, was zu tun ist. Und wann wir quitt sind.' },
    { text: 'Der Knoten hält. Der nächste.', at: 'camp.store' },
    { text: 'Abgemacht ist abgemacht.', time: ['day'] },
    { text: 'Sechs schlafen. Einer wacht.', at: 'camp.lookout', hour: [22.75, 1.5] },
    { text: 'Nasse Leinen ziehen sich fest. Gut so.', weather: ['wet'], at: 'camp.*', weight: 2 },
  ]),
  ...group('milo', [
    { text: 'Zwei Wege raus. Gut.' },
    { text: 'Das war dein erster Vorschlag. Was ist der zweite?' },
    { text: 'Setz dich. Von hier sieht man, wer kommt.', at: 'camp.f6' },
    { text: 'Zu hell hier. Ich stelle mich in den Schatten.', hour: [11, 15], place: 'outside', weather: ['clear'] },
    { text: 'Man kann tauschen. Man kann außen herumgehen.' },
    { text: 'Die Geschichte wird jedes Mal besser. Ich schwöre.', time: ['evening'] },
  ]),
  ...group('lionora', [
    { text: 'Eine Frage, wenn du erlaubst.' },
    { text: 'Wann genau? Und was geschah davor?' },
    { text: 'Dieses eine Detail passt nicht ins Bild.' },
    { text: 'Eine Zeile noch. Dann höre ich dir zu.', activity: ['read'] },
    { text: 'Der Mond … Schau einfach eine Weile hin.', hour: [19.5, 22.25], at: 'camp.*' },
    { text: 'Regen. Die Bücher bleiben heute in der Kiste.', weather: ['wet'], weight: 2 },
  ]),
  ...group('allanon', [
    { text: 'Fass mal mit an.', at: ['road.branch', 'hamlet.linden', 'fisher.l2'] },
    { text: 'Ich gehe zuerst hin.' },
    { text: 'Wie macht ihr das hier? Zeig es mir.' },
    { text: 'Warte. Lass ihn erst zeigen, was er will.', when: [{ quest: 'q_wolves', status: 'active' }], weight: 3 },
    { text: 'Regen. Der Boden nimmt ihn gern.', weather: ['wet'], weight: 2 },
    { text: 'Holz liegt nach. Setz dich.', time: ['evening'], at: 'camp.f5' },
    { text: 'Dafür meldet sich keiner? Dann mache ich es.', time: ['day'] },
  ]),
  ...group('marek', [
    { text: 'Salz! Frisches Salz aus Hohenstein! … Na ja. Altes Salz. Aber gutes.', at: 'toll.cart' },
    { text: 'Erster Wagen seit dem Frühjahr. Das erzähle ich noch meinen Enkeln.' },
    { text: 'Brezeln, Wurst, Seil! Wer etwas braucht, soll es sagen.', at: 'toll.cart' },
    { text: 'Ein halbes Jahr Karten gespielt. Ich kann keine Könige mehr sehen.' },
    { text: 'Der Hang hält. Fragt mich nicht, warum.' },
    { text: 'Bei Regen fahre ich nicht. Bei Regen fährt niemand.', weather: ['wet'], weight: 2 },
    { text: 'Abends liest sie mir aus dem Zollbuch vor. Jeden Abend.', time: ['evening', 'night'] },
  ]),
  ...group('ilvara', [
    { text: 'Der Wind steht gut. Man hört bis zum Pass.' },
    { text: 'Fass die äußeren Steine nicht an. Sie schlafen leicht.' },
    { text: 'Vier Menschenalter. Für uns ein langer Nachmittag.' },
    { text: 'Der Köhler war heute oben. Er hat gegrüßt.', when: [{ quest: 'q_oath', status: 'completed' }], weight: 2 },
    { text: 'Feuer, Wort und Schrift. Ich warte.', when: [{ quest: 'q_oath', status: 'active' }], weight: 2 },
    { text: 'Nachts sprechen die Kronen miteinander. Hör hin.', time: ['night', 'evening'] },
    { text: 'Regen ist kein Wetter. Regen ist eine Antwort.', weather: ['wet'], weight: 2 },
  ]),
  ...group('gundula', [
    { text: 'Halt! Zoll! … Ach, du bist es nur.', at: 'toll.gate' },
    { text: 'Zwölf Salzwagen am Tag waren es früher. Zwölf!' },
    { text: 'Ich trage dich ins Buch ein. Der Ordnung halber.' },
    { text: 'Bei dem Regen kommt erst recht keiner über den Pass.', weather: ['wet'], weight: 2 },
    { text: 'Im Archiv von Hohenstein war es wenigstens trocken.' },
    { text: 'Abends zähle ich Rehe. Die zahlen auch keinen Zoll.', time: ['evening', 'night'] },
    { text: 'Ein Wagen! Ein ganzer Wagen! Zwölf waren es früher, aber einer ist ein Anfang.', when: [{ quest: 'q_oath', status: 'completed' }], weight: 3 },
    { text: 'Der Hang „hält plötzlich“. Ich schreibe „Wald“ daneben.', when: [{ quest: 'q_oath', status: 'completed' }], weight: 3 },
    { text: 'Ein Vertrag mit dem Wald. Das glaubt mir in Hohenstein keiner.', when: [{ quest: 'q_circle', status: 'completed' }], weight: 2 },
  ]),
  ...group('ruprecht', [
    { text: 'Bleib auf dem Weg. Der Boden um den Meiler ist heiß.', when: [LIT], at: 'koehler.kiln' },
    { text: 'Kalt. Seit Wochen kalt. So klingt kein Meiler.', when: [{ notFlag: 'q_coal.lit' }], at: 'koehler.kiln', weight: 2 },
    { text: 'Weißer Rauch ist nasser Rauch. Blauer Rauch ist guter Rauch.' },
    { text: 'Regen. Wieder Regen. Das Holz säuft mir ab.', weather: ['wet'], weight: 2 },
    { text: 'Nachts kommen die Rehe bis an die Hütte. Der Boden ist warm.', when: [LIT], time: ['night', 'evening'] },
    { text: 'Zehn Tage brennt so ein Meiler. Wer einschläft, hat Asche.' },
    { text: 'Jedes Frühjahr. Mit der Bürste, nicht mit dem Messer.', when: [{ quest: 'q_oath', status: 'completed' }], weight: 3 },
    { text: 'Sag dem Schmied, die Kohle kommt, wenn sie fertig ist.', when: [{ quest: 'q_coal', status: 'completed' }], weight: 2 },
    { text: 'Hörst du ihn knacken? So klingt er, wenn er gesund ist.', when: [{ flag: 'q_coal.lit' }], weight: 2 },
    { text: 'Früh am Morgen sieht man, ob er die Nacht gehalten hat.', when: [LIT], time: ['morning'] },
  ]),
  ...group('jasper', [
    { text: 'Gestern hab ich einen Hecht gefangen, so groß wie ein Pferd! Ehrlich!' },
    { text: 'Bei Regen beißen sie am besten. Sagt mein Großvater. Der hat nie was gefangen.', weather: ['wet'], weight: 2 },
    { text: 'Frühnebel auf dem Wasser – da schwimmen die Silberforellen.', time: ['morning'], weather: ['fog', 'cloudy', 'clear'], at: 'fisher.pier' },
    { text: 'Abends springen die Fische. Siehst du die Kreise auf dem Wasser?', time: ['evening'], at: 'fisher.pier', weight: 2 },
    { text: 'Psst … falls du mal was „findest“, ich kenn da Leute.', when: [{ background: 'criminal' }], weight: 2 },
    { text: 'Elfen fischen mit Liedern, hab ich gehört. Klappt das?', when: [elf], weight: 2, once: true },
    { text: 'Nachts glitzert der Fluss wie altes Silber.', time: ['night'], place: 'outside' },
    { text: 'Leise! Du verscheuchst mir die Forellen.', activity: ['fish'], weight: 1.5 },
    { text: 'Der Krug macht aus jedem Fisch einen größeren.', at: 'tavern.seat3' },
    { text: 'Brot und Räucherforelle. Rate, was davon ich gekauft habe.', at: 'fisher.door' },
  ]),
  ...group('till', [
    { text: 'Danke nochmal! Ohne dich säße ich noch im Käfig.', weight: 1.5 },
    { text: 'Onkel Oswin zählt jeden Abend nach, ob ich noch da bin.' },
    { text: 'Die Goblins waren gar nicht so übel. Nur der Gestank.' },
    { text: 'Regen ist schön. Im Stollen hat’s immer nur getropft.', weather: ['wet'], weight: 2 },
    { text: 'Seit dem Stollen schlafe ich nur noch mit Licht.', time: ['night', 'evening'] },
    { text: 'Bring mir bei, wie man so mutig wird wie du!', when: [{ level: 2 }] },
  ]),
  ...group('till_captive', [
    { text: 'Hallo? Ist da jemand? Hilfe!', weight: 2 },
    { text: 'Bitte … hol mich hier raus!' },
    { text: 'Leise! Die Goblins hören alles.' },
    { text: 'Der Schlüssel … der Große trägt ihn am Gürtel.' },
  ]),
  // Schläfer murmeln höchstens
  // ── Hauptgeschichte „Was aus den Sternen fällt“: Vorzeichen und Nachklang je Ausgang ──
  ...[
    { npc: 'wendel', text: 'Der Stollen summt wieder. Ich bilde mir das nicht ein!', when: [q('q_main')], weight: 3 },
    { npc: 'thorgrim', text: 'Einen halben Ton zu hoch. Seit Tagen. Das ist kein Amboss mehr, das ist eine Glocke.', when: [q('q_main')], weight: 3 },
    { npc: '*', text: 'Hast du letzte Nacht den Fluss gesehen? Wie Mondlicht unter Wasser.', when: [q('q_main')], time: ['evening', 'night'] as BarkTime[], weight: 2 },
    { npc: 'aldric', text: 'Die Chronik hat eine neue Seite. Deine.', when: [q('q_main', 'completed')], weight: 3 },
    { npc: 'thorgrim', text: 'Hörst du das? Der Amboss klingt wieder, wie er soll.', when: [q('q_main', 'completed')], weight: 3 },
    { npc: 'berthold', text: 'Der Fluss leuchtet nicht mehr. Schade eigentlich – es sah hübsch aus.', when: [q('q_main', 'completed')], weight: 2 },
    { npc: 'elinor', text: 'Ein Schlag mehr auf der Glocke – für den, der unter dem Berg schläft.', when: [q('q_main', 'completed'), flag('main.end.dawn')], weight: 4 },
    { npc: 'thorgrim', text: 'Sechs Keile, sechs Schläge. So macht man das.', when: [q('q_main', 'completed'), flag('main.end.sealed')], weight: 4 },
    { npc: 'aldric', text: 'Zweihundert Gold in der Dorfkasse … und trotzdem schlafe ich nicht besser.', when: [q('q_main', 'completed'), flag('main.end.sold')], weight: 4 },
    { npc: 'mirella', text: 'Ist dir kalt? Nein? Gut. Sag Bescheid, wenn doch.', when: [q('q_main', 'completed'), flag('main.end.keeper')], weight: 4 },
    { npc: 'thorwall', text: 'Acht Nächte. Ich habe sie in den Hammerstiel gekerbt.', when: [q('q_main', 'completed'), flag('main.end.vigil')], weight: 4 },
    { npc: 'milo', text: 'Zwei Wege hinaus, und keinen davon gebraucht. So mag ich es.', when: [q('q_main', 'completed'), flag('main.end.vigil')], weight: 4 },
    { npc: 'lionora', text: 'Zum nächsten dunklen Mond gehe ich wieder hinunter. Nur sitzen.', when: [q('q_main', 'completed'), flag('main.end.vigil')], weight: 4 },
    { npc: 'aldric', text: 'Die Liste für die Mondwache hängt an der Ratstür. Ich stehe als Achter darauf.', when: [q('q_main', 'completed'), flag('main.end.vigil')], weight: 4 },
    { npc: 'pelaios', text: 'Keiner hat draufgezahlt. Das kommt selten vor.', when: [q('q_main', 'completed'), flag('main.end.vigil')], weight: 4 },
    { npc: 'milo', text: 'Erst klären, wie man herauskommt. Dann, wie man hineingeht.', when: [q('q_shaft')], weight: 3 },
    { npc: 'allanon', text: 'Ich warte hier. Geh voraus – ich komme nach und löse dich ab.', when: [flag('thorwall.vigil_ready'), { notFlag: 'main.heart_resting' }], at: 'mine.wait', weight: 5 },
    { npc: 'yaevis', text: 'Heute Nacht kam keiner den Pfad herauf. Er schläft.', when: [flag('yaevis.tracks_done')], time: ['night'] as BarkTime[], weight: 5 },
    { npc: 'yaevis', text: 'Erst die Ränder. Dann die Tiefe. Dann das, was fehlt.', when: [q('q_tracks')], weight: 3 },
    { npc: 'lionora', text: 'Zwei Sätze, und dazwischen ein Jahr. Niemand liest das Dazwischen.', when: [q('q_year')], weight: 3 },
    { npc: '*', text: 'Das ist doch … aus der Chronik!', when: [q('q_main', 'completed')], weight: 1.5 },
  ].map((b, i) => ({ ...b, id: `story.${i + 1}` })),
  ...group('*', [
    { text: 'Chrrr … Honigmet … chrrr …', activity: ['sleep'], weight: 1 },
    { text: 'Mmh … nur noch fünf Minuten …', activity: ['sleep'], weight: 1 },
  ]),
];
