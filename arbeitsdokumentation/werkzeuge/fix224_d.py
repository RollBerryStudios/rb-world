import sys
sys.path.insert(0, sys.argv[1])
from edit import F
D = 'src/data/dialogs/'

# ───────── Marek ─────────
f = F(D + 'marek.ts')
f.rep("""        {
          text: 'Ha! Ein Kunde, und ich habe noch nicht einmal abgeschirrt! Marek Salzfuhr, erster Wagen über den Pass seit dem Frühjahr. Die Zöllnerin hat geweint, als sie mich sah – und dann hat sie mir den Zehnten abgenommen, auf den Pfennig. Salz, Wurst, Brezeln, Seil: Sag an.',
        },""",
"""        {
          when: [{ npcAt: 'toll.cart' }],
          text: 'Ha! Ein Kunde, und ich habe noch nicht einmal abgeschirrt! Marek Salzfuhr, erster Wagen über den Pass seit dem Frühjahr. Die Zöllnerin hat geweint, als sie mich sah – und dann hat sie mir den Zehnten abgenommen, auf den Pfennig. Salz, Wurst, Brezeln, Seil: Sag an.',
        },
        {
          text: 'Ha! Ein Kunde! Marek Salzfuhr, erster Wagen über den Pass seit dem Frühjahr. Die Zöllnerin hat geweint, als sie mich sah – und dann hat sie mir den Zehnten abgenommen, auf den Pfennig. Salz, Wurst, Brezeln, Seil: Sag an.',
        },""")
f.rep("{ when: [{ hour: [20, 24] }], text: 'Die Zöllnerin lässt mich am Kamin schlafen.", "{ when: [{ npcAt: 'toll.floor' }], text: 'Die Zöllnerin lässt mich am Kamin schlafen.")
f.save()

# ───────── Alma ─────────
f = F(D + 'alma.ts')
f.rep("      text: [{ text: '(Sie hebt eine Hand, ohne die Herde aus den Augen zu lassen.)", "      text: [{ when: [AT_MEADOW], text: '(Sie hebt eine Hand, ohne die Herde aus den Augen zu lassen.)")
f.rep("Hadmar ist der Hammel. Er führt, wenn er Lust hat.' }],", "Hadmar ist der Hammel. Er führt, wenn er Lust hat.' }, { text: 'Ich bin Alma. Schäferin, hier in Lindenbruch. Sechs Schafe auf der Weide hinter dem Weiler, und Hadmar, der Hammel, der führt, wenn er Lust hat. Was gibt es?' }],")
f.rep("{ when: [{ flag: 'alma.bell_returned' }], mood: 'happy', text: 'Hörst du ihn? Bim, bim.", "{ when: [{ flag: 'alma.bell_returned' }, AT_MEADOW], mood: 'happy', text: 'Hörst du ihn? Bim, bim.")
f.rep("        { when: [{ hour: [19, 23] }], text: 'Die Schafe schlafen. Ich auch gleich. Was gibt es?' },\n        { text: 'Du wieder. Langsam, ja? Distel ist heute schreckhaft.' },",
      "        { when: [{ npcAt: 'shepherd.hearth' }], text: 'Die Schafe schlafen. Ich auch gleich. Was gibt es?' },\n        { when: [AT_MEADOW], text: 'Du wieder. Langsam, ja? Distel ist heute schreckhaft.' },\n        { text: 'Du wieder. Was gibt es?' },")
f.rep("const BYE = (): DialogOption => ({ text: 'Ich lasse dich bei deinen Schafen, Alma.', goto: 'end' });",
      "/** bei der Herde auf der Weide (Version 2.24: was die Herde voraussetzt, gilt nur dort) */\nconst AT_MEADOW: Condition = { npcAt: 'hamlet.meadow*' };\nconst BYE = (): DialogOption => ({ text: 'Mach’s gut, Alma.', goto: 'end' });")
f.save()

# ───────── Brakk ─────────
f = F(D + 'brakk.ts')
f.rep("      text: [{ text: 'Moment, Moment – erst die Kiepe ab. … So. Vierzig Pfund Kleinkram und ein Rücken, der es mir jeden Abend vorrechnet. Brakk. Ich verkaufe alles,",
      "      text: [{ text: 'Ein neues Gesicht! Die merke ich mir, davon lebe ich. Brakk. Vierzig Pfund Kleinkram in der Kiepe und ein Rücken, der es mir jeden Abend vorrechnet. Ich verkaufe alles,")
f.rep("{ when: [{ hour: [7, 10] }], text: 'Unter der Linde", "{ when: [{ npcAt: 'hamlet.bench' }], text: 'Unter der Linde")
f.rep("{ when: [{ hour: [13, 17] }], text: 'Am Wegkreuz", "{ when: [{ npcAt: 'road.fork' }], text: 'Am Wegkreuz")
f.rep("{ when: [{ hour: [17, 23] }], mood: 'happy', text: 'Die Füße hoch", "{ when: [{ npcAt: 'tavern.seat8' }, { hour: [17, 23] }], mood: 'happy', text: 'Die Füße hoch")
f.save()

# ───────── Gundula ─────────
f = F(D + 'gundula.ts')
f.rep("""        {
          text: 'Halt! Zoll! … Verzeihung. Gewohnheit. Du bist seit dem Frühjahr der Erste, der diese Straße nimmt, und du hast nicht einmal einen Wagen. Gundula Zehnt, Zöllnerin Ihrer Gnaden von Hohenstein. Zu verzollen gibt es nichts, also komm ruhig näher.',
        },""",
"""        {
          when: [{ npcAt: 'toll.gate' }],
          text: 'Halt! Zoll! … Verzeihung. Gewohnheit. Du bist seit dem Frühjahr der Erste, der diese Straße nimmt, und du hast nicht einmal einen Wagen. Gundula Zehnt, Zöllnerin Ihrer Gnaden von Hohenstein. Zu verzollen gibt es nichts, also komm ruhig näher.',
        },
        {
          text: 'Besuch! Im Zollhaus! … Verzeihung. Seit dem Frühjahr hat niemand mehr diese Straße genommen. Gundula Zehnt, Zöllnerin Ihrer Gnaden von Hohenstein. Zu verzollen gibt es nichts, also komm ruhig näher.',
        },""")
f.rep("{ when: [{ hour: [20, 24] }], text: 'Um diese Zeit kommt erst recht niemand mehr. Setz dich,", "{ when: [{ npcAt: 'toll.desk' }, { hour: [18, 24] }], text: 'Um diese Zeit kommt erst recht niemand mehr. Setz dich,")
f.save()

# ───────── Hilde ─────────
f = F(D + 'hilde.ts')
f.rep("      text: [{ text: 'Oh, Besuch! Fass ruhig an, das ist Lindenbrucher Tuch – zweimal gewalkt, hält dreißig Winter. Hilde Garnweber. Wenn du mich hier nicht findest, stehe ich auf dem Markt von Eichenfurt und lasse mir von Oswin erklären, dass Wolle aus der Stadt billiger sei.' }],",
      """      text: [
        { when: [AT_LOOM], text: 'Oh, Besuch! Fass ruhig an, das ist Lindenbrucher Tuch – zweimal gewalkt, hält dreißig Winter. Hilde Garnweber. Wenn du mich hier nicht findest, stehe ich auf dem Markt von Eichenfurt und lasse mir von Oswin erklären, dass Wolle aus der Stadt billiger sei.' },
        { when: [AT_MARKET], text: 'Lindenbrucher Tuch! Fass ruhig an – zweimal gewalkt, hält dreißig Winter. Hilde Garnweber. Vormittags stehe ich hier am Tuchstand, sonst sitze ich am Webstuhl in Lindenbruch, die Weststraße hinaus.' },
        { text: 'Hilde Garnweber, Weberin aus Lindenbruch. Vormittags stehe ich am Tuchstand auf dem Markt von Eichenfurt, sonst sitze ich am Webstuhl im Weiler an der Weststraße. Mein Tuch ist zweimal gewalkt und hält dreißig Winter.' },
      ],""")
f.rep("{ when: [{ hour: [10, 13] }], text: 'Markttag ist jeden Tag", "{ when: [AT_MARKET], text: 'Markttag ist jeden Tag")
f.rep("{ when: [{ hour: [19, 23] }], text: 'Abends zähle ich Fäden statt Schafe.", "{ when: [{ npcAt: 'weaver.table' }], text: 'Abends zähle ich Fäden statt Schafe.")
f.rep("        { text: 'Da bist du ja wieder. Tritt ein, aber nicht auf die Kettfäden.' },", "        { when: [AT_LOOM], text: 'Da bist du ja wieder. Tritt ein, aber nicht auf die Kettfäden.' },\n        { text: 'Da bist du ja wieder, {player}. Was gibt es?' },")
f.rep("    hub: { text: [{ text: 'Sonst noch etwas? Meine Hände reden ohnehin weiter, wenn der Mund Pause hat.' }], options: hub() },",
      "    hub: { text: [{ when: [AT_LOOM], text: 'Sonst noch etwas? Meine Hände reden ohnehin weiter, wenn der Mund Pause hat.' }, { text: 'Sonst noch etwas?' }], options: hub() },")
f.rep("const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Gutes Garn, Hilde.', goto: 'end' });",
      "/** am Webstuhl in Lindenbruch bzw. am Tuchstand auf dem Markt (Version 2.24) */\nconst AT_LOOM: Condition = { npcAt: 'weaver.wheel' };\nconst AT_MARKET: Condition = { npcAt: 'market.stall2' };\nconst BYE = (): DialogOption => ({ text: 'Ich muss weiter. Gutes Garn, Hilde.', goto: 'end' });")
f.save()

# ───────── Ruprecht ─────────
f = F(D + 'ruprecht.ts')
f.rep("""        {
          text: 'Bleib auf dem Weg, da drüben ist der Boden heiß. … Na ja. Wäre er, wenn der Meiler brennen würde. Ruprecht. Köhler. Wenn du Kohle willst: Die geht an den Schmied, und der wartet schon länger darauf, als ihm lieb ist.',
        },""",
"""        {
          when: [AT_KILN],
          text: 'Bleib auf dem Weg, da drüben ist der Boden heiß. … Na ja. Wäre er, wenn der Meiler brennen würde. Ruprecht. Köhler. Wenn du Kohle willst: Die geht an den Schmied, und der wartet schon länger darauf, als ihm lieb ist.',
        },
        {
          text: 'Besuch. Kommt selten vor. Ruprecht. Köhler. Wenn du Kohle willst: Die geht an den Schmied, und der wartet schon länger darauf, als ihm lieb ist.',
        },""")
f.rep("        { text: 'Du wieder. Bleib vom Meiler weg, wenn du nicht weißt, wo man hintritt.' },", "        { when: [AT_KILN], text: 'Du wieder. Bleib vom Meiler weg, wenn du nicht weißt, wo man hintritt.' },\n        { text: 'Du wieder. Was gibt es?' },")
f.rep("const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Halt den Rauch im Auge, Ruprecht.', goto: 'end' });",
      "/** draußen am Meiler (Version 2.24: Warnungen vor dem Meiler gelten nur dort, nicht in der Hütte) */\nconst AT_KILN: Condition = { npcAt: 'koehler.kiln' };\nconst BYE = (): DialogOption => ({ text: 'Ich muss weiter. Gutes Feuer, Ruprecht.', goto: 'end' });")
f.save()

# ───────── Till ─────────
f = F(D + 'till.ts')
f.rep("          when: [{ hour: [6, 11] }],", "          when: [{ npcAt: 'store.back' }],")
f.rep("          when: [{ hour: [11, 14] }],", "          when: [{ npcAt: ['market.ne', 'market.e', 'watch.patrol2', 'market.n'] }],")
f.rep("""          when: [{ hour: [18, 21] }],
          text: 'Ich sitze hier am Brunnen und zähle die Sterne. Bis zwölf. Dann denk ich an Krummzahn und fang lieber von vorn an.',""",
"""          when: [{ npcAt: 'market.bench' }],
          text: 'Abends sitze ich hier auf der Bank und zähle die Sterne, sobald sie kommen. Bis zwölf. Dann denk ich an Krummzahn und fang lieber von vorn an.',""")
f.save()
print('ok')
