import sys
sys.path.insert(0, sys.argv[1])
from edit import F
f = F('src/data/barks.ts')
R = f.rep
# Berthold
R("{ text: 'Der Krug ist offen, die Bänke sind warm – nur herein!', time: ['day', 'evening'] },", "{ text: 'Der Krug ist offen, die Bänke sind warm – such dir einen Platz!', time: ['day', 'evening'] },")
R("{ text: 'Letzte Runde ist längst vorbei … aber für dich drück ich ein Auge zu.', time: ['night'] },", "{ text: 'Letzte Runde ist längst vorbei … aber für dich drück ich ein Auge zu.', hour: [23, 5] },")
# Rosa
R("{ text: 'Riechst du das? Linseneintopf, frisch vom Feuer!', time: ['day', 'evening'] },", "{ text: 'Riechst du das? Linseneintopf, frisch vom Feuer!', activity: ['work_stir'] },")
R("{ text: 'Pip! Wo steckt der Junge schon wieder …' },", "{ text: 'Pip! Wo steckt der Junge schon wieder …', time: ['morning', 'day'] },")
R("{ text: 'Regen auf dem Dach – das beste Gewürz für Eintopf.', weather: ['wet'], weight: 2 },", "{ text: 'Regen auf dem Dach – das beste Gewürz für Eintopf.', weather: ['wet'], at: 'tavern.hearth', weight: 2 },")
R("{ text: 'Honigkuchen gibt’s erst, wenn der Teller leer ist!', time: ['evening'] },", "{ text: 'Honigkuchen gibt’s erst, wenn der Teller leer ist!', time: ['evening'], at: 'tavern.hearth' },")
R("    { text: 'Du siehst hungrig aus. Alle Helden sehen hungrig aus.' },\n  ]),", "    { text: 'Du siehst hungrig aus. Alle Helden sehen hungrig aus.' },\n    { text: 'Den dicksten Lauch zuerst, Tilda. Berthold merkt den Unterschied nicht, ich schon.', at: 'market.stall1_front', weight: 2 },\n  ]),")
# Oswin
R("{ text: 'Preise wie vor hundert Jahren! Na ja … fast.' },", "{ text: 'Preise wie vor hundert Jahren! Na ja … fast.', at: 'store.counter' },")
R("{ text: 'Seil, Laternenöl, Kerzen – alles, was ein Held so braucht!', time: ['morning', 'day'] },", "{ text: 'Seil, Laternenöl, Kerzen – alles, was ein Held so braucht!', at: 'store.counter' },")
R("{ text: 'Geschlossen! Komm morgen wieder – am besten mit Gold.', time: ['night'] },", "{ text: 'Der Laden ist zu! Komm morgen wieder – am besten mit Gold.', at: 'tavern.seat4' },")
# Thorgrim
R("{ text: 'Feierabend. Ein Krug Dunkles wartet.', time: ['evening'] },", "{ text: 'Feierabend. Ein Krug Dunkles wartet.', hour: [19, 20], walking: true, weight: 2 },\n    { text: 'Das Dunkle hier ist gut. Sag’s dem Wirt nicht, sonst wird es teurer.', at: 'tavern.seat1' },")
R("{ text: 'Na, Freund? Die Esse brennt, wenn du was brauchst.', when: [flag('thorgrim.friend')], weight: 2 },", "{ text: 'Na, Freund? Die Esse brennt, wenn du was brauchst.', when: [flag('thorgrim.friend')], at: 'smithy.anvil', weight: 2 },")
# Brakka
R("{ text: 'Regen zischt so schön auf heißem Eisen.', weather: ['wet'], weight: 2 },", "{ text: 'Regen zischt so schön auf heißem Eisen.', weather: ['wet'], activity: ['work_hammer'], weight: 2 },")
# Mirella
R("{ text: 'Nebel am Morgen – die Pilze werden heute prächtig.', weather: ['fog'], weight: 3 },", "{ text: 'Nebel am Morgen – die Pilze werden heute prächtig.', weather: ['fog'], time: ['morning'], weight: 3 },")
# Elinor
R("{ text: 'Die Morgenandacht beginnt gleich. Du bist willkommen.', time: ['morning'] },", "{ text: 'Die Morgenandacht hat begonnen. Du bist willkommen.', hour: [6, 8], at: 'temple.altar' },")
# Tilda
R("{ text: 'Schöner Tag zum Hacken! Oder zum Zuschauen, ganz wie du willst.', weather: ['clear', 'cloudy'], time: ['morning', 'day'] },", "{ text: 'Schöner Tag zum Hacken! Oder zum Zuschauen, ganz wie du willst.', weather: ['clear', 'cloudy'], activity: ['work_hoe'] },")
R("{ text: 'Frisches Gemüse am Markt, gleich nach dem Hahnenschrei!', time: ['morning'] },", "{ text: 'Frisches Gemüse! Rüben, Lauch, Kohl – heute früh noch im Boden!', at: 'market.stall1' },")
R("{ text: 'Ab ins Haus, bei dem Wetter holt einen der Blitz!', weather: ['storm'], weight: 4 },", "{ text: 'Ab ins Haus, bei dem Wetter holt einen der Blitz!', weather: ['storm'], place: 'outside', weight: 4 },")
# Wendel
R("{ text: 'Früh. Mühle läuft schon.', time: ['morning'] },", "{ text: 'Früh. Mühle läuft schon.', time: ['morning'], at: 'mill.work' },")
# Pip
R("{ text: 'Die Pferde sind unruhig heute. Die riechen bestimmt was.', weather: ['storm', 'fog'], weight: 2 },", "{ text: 'Die Pferde sind unruhig heute. Die riechen bestimmt was.', weather: ['storm', 'fog'], at: ['stable.front', 'stable.paddock'], weight: 2 },")
R("{ text: 'Nasse Pferde riechen wie … nasse Pferde.', weather: ['wet'], weight: 2 },", "{ text: 'Nasse Pferde riechen wie … nasse Pferde.', weather: ['wet'], at: ['stable.front', 'stable.paddock'], weight: 2 },")
R("{ text: 'Rosa ruft gleich zum Essen. Wenn ich mich nicht verstecke.', time: ['evening'] },", "{ text: 'Rosa ruft gleich zum Essen. Wenn ich mich nicht verstecke.', hour: [16.5, 19.5] },")
# Hilde
R("{ text: 'Lindenbrucher Tuch! Zweimal gewalkt, hält dreißig Winter!' },", "{ text: 'Lindenbrucher Tuch! Zweimal gewalkt, hält dreißig Winter!', at: 'market.stall2' },")
R("{ text: 'Fass ruhig an. Das ist Wolle, kein Glas.' },", "{ text: 'Fass ruhig an. Das ist Wolle, kein Glas.', at: ['market.stall2', 'weaver.wheel'] },")
R("{ text: 'Der Weg ins Dorf ist jeden Morgen gleich lang. Leider.', time: ['morning'] },", "{ text: 'Der Weg ins Dorf ist jeden Morgen gleich lang. Leider.', time: ['morning'], walking: true, weight: 2 },\n    { text: 'Anderthalb Stunden hin, anderthalb zurück. Das Tuch trägt sich nicht von selbst.', walking: true },")
R("{ text: 'Der Webstuhl klappert wieder. Hörst du es bis hierher?', when: [{ quest: 'q_wool', status: 'completed' }], weight: 2 },", "{ text: 'Der Webstuhl klappert wieder. So muss ein Tag klingen.', when: [{ quest: 'q_wool', status: 'completed' }], at: 'weaver.wheel', weight: 2 },")
# Alma
R("{ text: 'Langsam. Wenn du rennst, rennen sie auch.' },", "{ text: 'Langsam. Wenn du rennst, rennen sie auch.', at: MEADOW },")
R("{ text: 'Wolke, Distel, Hinkebein … wo ist Hadmar?' },", "{ text: 'Wolke, Distel, Hinkebein … wo ist Hadmar?', at: MEADOW },")
R("{ text: 'Sie liegen. Es bleibt trocken.', weather: ['clear', 'cloudy'] },", "{ text: 'Sie liegen. Es bleibt trocken.', weather: ['clear', 'cloudy'], at: MEADOW },")
R("{ text: 'Hintern zum Wind. Der Regen hört bald auf.', weather: ['wet'], weight: 2 },", "{ text: 'Hintern zum Wind. Der Regen hört bald auf.', weather: ['wet'], at: MEADOW, weight: 2 },")
R("{ text: 'Bim, bim. So muss das klingen.', when: [{ flag: 'alma.bell_returned' }], weight: 2 },", "{ text: 'Bim, bim. So muss das klingen.', when: [{ flag: 'alma.bell_returned' }], at: MEADOW, weight: 2 },")
R("{ text: 'Früh ist das Gras am süßesten. Sagen die Schafe.', time: ['morning'] },", "{ text: 'Früh ist das Gras am süßesten. Sagen die Schafe.', time: ['morning'], at: MEADOW },")
R("    { text: 'Hadmar! Nicht dorthin!' },\n  ]),", "    { text: 'Hadmar! Nicht dorthin!', at: MEADOW },\n    { text: 'Mittag. Die Schafe kauen. Ich auch.', at: 'hamlet.yard' },\n    { text: 'Die Schafe schlafen. Ich zähle sie trotzdem noch einmal.', at: 'shepherd.hearth' },\n  ]),")
R("const elf: Condition = { race: ['high_elf', 'wood_elf', 'half_elf'] };", "const elf: Condition = { race: ['high_elf', 'wood_elf', 'half_elf'] };\n/** Almas Weide hinter dem Weiler: Was die Herde voraussetzt, gilt nur dort */\nconst MEADOW = 'hamlet.meadow*';")
# Brakk
R("{ text: 'Nadeln, Garn, Kerzen, Zunder! Alles, was in einen Korb passt!' },", "{ text: 'Nadeln, Garn, Kerzen, Zunder! Alles, was in einen Korb passt!', at: ['hamlet.bench', 'market.*', 'smithy.front', 'road.fork'] },")
R("{ text: 'Unter der Linde sitzt es sich besser als auf jedem Markt.', time: ['morning'] },", "{ text: 'Unter der Linde sitzt es sich besser als auf jedem Markt.', at: 'hamlet.bench' },")
R("{ text: 'Am Wegkreuz kommt jeder vorbei, der irgendwohin will.', time: ['day'] },", "{ text: 'Am Wegkreuz kommt jeder vorbei, der irgendwohin will.', at: 'road.fork' },")
R("{ text: 'Die Füße hoch und ein Krug davor. Dafür läuft man.', time: ['evening'] },", "{ text: 'Die Füße hoch und ein Krug davor. Dafür läuft man.', time: ['evening'], at: 'tavern.seat8' },")
# Thorwall
R("{ text: 'Thorwall. Wer ist hier zuständig?' },", "{ text: 'Thorwall. Wer ist hier zuständig?', when: [{ notFlag: 'met.thorwall' }] },")
R("{ text: 'Halt das ins Licht. Wo wurde es gefunden?' },", "{ text: 'Die Niete ist zwergisch, der Griff nicht. Wer hat das neu gefasst?', at: 'smithy.floor' },")
R("{ text: 'Ich bin gleich bei dir. Das Morgenlicht hat hier Hausrecht.', time: ['morning'] },", "{ text: 'Ich bin gleich bei dir. Das Morgenlicht hat hier Hausrecht.', at: 'temple.aisle' },")
R("{ text: 'Zwergenarbeit. Sieh dir die Fuge an.', time: ['day'] },", "{ text: 'Zwergenarbeit. Sieh dir die Fuge an.', at: 'bridge.joint_t' },")
R("{ text: 'Sieben. Alle da.', time: ['evening'] },", "{ text: 'Sieben. Alle da.', at: 'camp.f1', hour: [19.5, 21.5] },")
# Yaevis
R("{ text: 'Geknickter Halm. Vor dir war schon jemand hier.' },", "{ text: 'Geknickter Halm. Vor dir war schon jemand hier.', at: TRAIL },")
R("{ text: 'Die Spur führt weiter.' },", "{ text: 'Die Spur führt weiter.', at: TRAIL },")
R("{ text: 'Hier hat jemand angehalten und zurückgeschaut.' },", "{ text: 'Hier hat jemand angehalten und zurückgeschaut.', at: TRAIL },")
R("/** Almas Weide hinter dem Weiler", "/** wo Yaevis Spuren liest: im Dämmerwald, am Ufer, am Pfad zum Stollen */\nconst TRAIL = ['forest.*', 'camp.bank', 'mine.watch'];\n/** Almas Weide hinter dem Weiler")
# Pelaios
R("{ text: 'Der Knoten hält. Der nächste.' },", "{ text: 'Der Knoten hält. Der nächste.', at: 'camp.store' },")
R("{ text: 'Sechs schlafen. Einer wacht.', time: ['night'] },", "{ text: 'Sechs schlafen. Einer wacht.', at: 'camp.lookout', hour: [22.75, 1.5] },")
R("{ text: 'Nasse Leinen ziehen sich fest. Gut so.', weather: ['wet'], weight: 2 },", "{ text: 'Nasse Leinen ziehen sich fest. Gut so.', weather: ['wet'], at: 'camp.*', weight: 2 },")
# Milo
R("{ text: 'Setz dich. Von hier sieht man, wer kommt.' },", "{ text: 'Setz dich. Von hier sieht man, wer kommt.', at: 'camp.f6' },")
R("{ text: 'Zu hell hier. Ich stelle mich in den Schatten.', time: ['day'] },", "{ text: 'Zu hell hier. Ich stelle mich in den Schatten.', hour: [11, 15], place: 'outside', weather: ['clear'] },")
# Lionora
R("{ text: 'Zeig es mir noch einmal. Langsam.', time: ['day'] },", "{ text: 'Eine Zeile noch. Dann höre ich dir zu.', activity: ['read'] },")
R("{ text: 'Der Mond … Schau einfach eine Weile hin.', time: ['evening'] },", "{ text: 'Der Mond … Schau einfach eine Weile hin.', hour: [19.5, 22.25], at: 'camp.*' },")
# Allanon
R("{ text: 'Fass mal mit an.' },", "{ text: 'Fass mal mit an.', at: ['road.branch', 'hamlet.linden', 'fisher.l2'] },")
R("{ text: 'Holz liegt nach. Setz dich.', time: ['evening'] },", "{ text: 'Holz liegt nach. Setz dich.', time: ['evening'], at: 'camp.f5' },")
# Marek
R("{ text: 'Salz! Frisches Salz aus Hohenstein! … Na ja. Altes Salz. Aber gutes.' },", "{ text: 'Salz! Frisches Salz aus Hohenstein! … Na ja. Altes Salz. Aber gutes.', at: 'toll.cart' },")
R("{ text: 'Brezeln, Wurst, Seil! Wer etwas braucht, soll es sagen.' },", "{ text: 'Brezeln, Wurst, Seil! Wer etwas braucht, soll es sagen.', at: 'toll.cart' },")
# Gundula
R("{ text: 'Halt! Zoll! … Ach, du bist es nur.' },", "{ text: 'Halt! Zoll! … Ach, du bist es nur.', at: 'toll.gate' },")
# Ruprecht: der Meiler ist kalt, bis die Spielfigur ihn neu entzündet (q_coal.lit)
R("{ text: 'Bleib auf dem Weg. Der Boden um den Meiler ist heiß.' },", "{ text: 'Bleib auf dem Weg. Der Boden um den Meiler ist heiß.', when: [LIT], at: 'koehler.kiln' },\n    { text: 'Kalt. Seit Wochen kalt. So klingt kein Meiler.', when: [{ notFlag: 'q_coal.lit' }], at: 'koehler.kiln', weight: 2 },")
R("{ text: 'Nachts kommen die Rehe bis an die Hütte. Der Boden ist warm.', time: ['night', 'evening'] },", "{ text: 'Nachts kommen die Rehe bis an die Hütte. Der Boden ist warm.', when: [LIT], time: ['night', 'evening'] },")
R("{ text: 'Früh am Morgen sieht man, ob er die Nacht gehalten hat.', time: ['morning'] },", "{ text: 'Früh am Morgen sieht man, ob er die Nacht gehalten hat.', when: [LIT], time: ['morning'] },")
R("/** wo Yaevis Spuren liest", "/** der Kohlenmeiler brennt wieder (vorher ist er kalt – Zurufe über heißen Boden wären falsch) */\nconst LIT: Condition = { flag: 'q_coal.lit' };\n/** wo Yaevis Spuren liest")
# Jasper
R("{ text: 'Frühnebel auf dem Wasser – da schwimmen die Silberforellen.', time: ['morning'], weather: ['fog', 'cloudy', 'clear'] },", "{ text: 'Frühnebel auf dem Wasser – da schwimmen die Silberforellen.', time: ['morning'], weather: ['fog', 'cloudy', 'clear'], at: 'fisher.pier' },")
R("{ text: 'Abends springen die Fische. Siehst du die Kreise auf dem Wasser?', time: ['evening'], weight: 2 },", "{ text: 'Abends springen die Fische. Siehst du die Kreise auf dem Wasser?', time: ['evening'], at: 'fisher.pier', weight: 2 },")
R("{ text: 'Nachts glitzert der Fluss wie Vex’ Silbermünzen.', time: ['night'] },", "{ text: 'Nachts glitzert der Fluss wie altes Silber.', time: ['night'], place: 'outside' },")
# Till
R("{ text: 'Onkel Oswin lässt mich nicht mal mehr allein zum Brunnen.' },", "{ text: 'Onkel Oswin zählt jeden Abend nach, ob ich noch da bin.' },")
f.save()
print('ok')
