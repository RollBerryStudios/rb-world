import sys
sys.path.insert(0, sys.argv[1])
from edit import F
f = F('src/data/barks.ts')
R = f.rep
R("{ text: 'Du bist doch die Heldengestalt, von der alle erzählen? Hier, eine Rübe für dich.', when: [{ background: 'folk_hero' }], weight: 2, once: true },",
  "{ text: 'Du bist doch die Heldengestalt, von der alle erzählen? Hier, eine Rübe für dich.', when: [{ background: 'folk_hero' }], at: ['market.stall1', 'fields.v1', 'fields.veg'], weight: 2, once: true },")
R("{ npc: 'allanon', text: 'Ich warte hier. Geh voraus – ich komme nach und löse dich ab.', when: [flag('thorwall.vigil_ready'), { notFlag: 'main.heart_resting' }], time: ['morning', 'day'] as BarkTime[], weight: 5 },",
  "{ npc: 'allanon', text: 'Ich warte hier. Geh voraus – ich komme nach und löse dich ab.', when: [flag('thorwall.vigil_ready'), { notFlag: 'main.heart_resting' }], at: 'mine.wait', weight: 5 },")
def add(group_last_line, extra):
    R(group_last_line + "\n  ]),", group_last_line + "\n" + "\n".join("    " + e for e in extra) + "\n  ]),")
add("    { text: 'Der Laden ist zu! Komm morgen wieder – am besten mit Gold.', at: 'tavern.seat4' },", ["{ text: 'Ein Krug am Abend rechnet sich. Zwei schon nicht mehr.', at: 'tavern.seat4' },"])
add("    { text: 'Du kennst dich mit Kräutern aus? Dann schau dir meine Salbeibeete an.', when: [{ talent: 'heilkunde' }], weight: 2 },", ["{ text: 'Salbei, Minze, Baldrian. Wer sie verwechselt, schläft drei Tage.' },", "{ text: 'Nicht in die Beete, bitte. Der Thymian nimmt das persönlich.', at: 'herb_garden' },"])
add("    { text: 'Fürchte die Blicke nicht, Kind. Im Licht sind alle gleich.', when: [{ race: 'tiefling' }], weight: 2, once: true },", ["{ text: 'Das Licht hat Geduld. Mit jedem.' },", "{ text: 'Ich lese den Toten ihre Namen vor. Damit sie wissen, dass man sie noch kennt.', at: 'cemetery' },"])
add("    { text: 'Ab ins Haus, bei dem Wetter holt einen der Blitz!', weather: ['storm'], place: 'outside', weight: 4 },", ["{ text: 'Wendel sagt drei Worte am Tag. Den Rest übernehme ich.' },"])
add("    { text: 'Die Schafe schlafen. Ich zähle sie trotzdem noch einmal.', at: 'shepherd.hearth' },", ["{ text: 'Sechs Schafe und ein Hammel. Mehr braucht kein Mensch.' },"])
add("    { text: 'Fyra? … Sie kommt, wenn sie will.', time: ['evening'] },", ["{ text: 'Wer still sitzt, hört mehr als der, der sucht.' },"])
add("    { text: 'Bleib nicht zu lange draußen – die Wölfe streunen nah am Hof!', danger: true, weight: 5 },", ["{ text: 'Ein Hof ist nie fertig. Nur der Tag.' },", "{ text: 'Schluss ist, wenn die Hühner drin sind.', time: ['evening'] },"])
add("    { text: 'Ich erkenne Leute, die Schlösser mögen. Psst.', when: [{ any: [{ background: 'criminal' }, { talent: 'schloesser' }] }], weight: 2 },", ["{ text: 'Stör mich ruhig. Die Seite läuft nicht weg.', activity: ['read'] },", "{ text: 'Jedes Dorf hat ein Geheimnis. Dieses hat mehrere.' },"])
add("    { text: 'Achtung! Da draußen bewegt sich etwas!', danger: true, weight: 5 },", ["{ text: 'Die Brücke ist frei. So soll es bleiben.', at: 'bridge.guard' },", "{ text: 'Marktrunde. Wer etwas gesehen hat, sagt es mir.', hour: [12, 14], at: ['market.*', 'road.w1', 'temple.lane'] },"])
add("    { text: 'Leise! Du verscheuchst mir die Forellen.', activity: ['fish'], weight: 1.5 },", ["{ text: 'Der Krug macht aus jedem Fisch einen größeren.', at: 'tavern.seat3' },", "{ text: 'Brot und Räucherforelle. Rate, was davon ich gekauft habe.', at: 'fisher.door' },"])
f.save()
f = F('tests/zurufe.test.ts')
f.rep("    'Hörst du das? Der Amboss klingt wieder, wie er soll.', // Thorgrim nach der Hauptgeschichte: der Klang trägt durchs Dorf\n",
      "    'Hörst du das? Der Amboss klingt wieder, wie er soll.', // Thorgrim nach der Hauptgeschichte: der Klang trägt durchs Dorf\n    'Du kennst dich mit Kräutern aus? Dann schau dir meine Salbeibeete an.', // Einladung, kein Hinweis auf etwas im Bild\n    'Thorwall. Wer ist hier zuständig?', // nur vor dem ersten Gespräch; „hier“ = im Dorf\n")
f.save()
print('ok')
