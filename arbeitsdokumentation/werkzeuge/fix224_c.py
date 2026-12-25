import sys
sys.path.insert(0, sys.argv[1])
from edit import F
D = 'src/data/dialogs/'

# ───────── Ida ─────────
f = F(D + 'ida.ts')
f.rep("{ text: 'Du wirkst bedrückt, Ida.', conditions:", "{ text: 'Wie steht es um deinen Hof, Ida?', conditions:")
f.rep("          text: 'Bedrückt? Wölfe, {player}. Drei Schafe", "          text: 'Schlecht, wenn du es genau wissen willst. Wölfe, {player}. Drei Schafe")
f.rep("{ text: 'Was ist denn mit deinem Karren passiert?', conditions:", "{ text: 'Auf dem Hofweg steht ein Karren mit gebrochenem Rad. Ist das deiner?', conditions:")
f.rep("""      text: 'Schau dir den Karren an! Der Radbeschlag ist gebrochen, mitten auf dem Hofweg. Bertholds Met steht fertig im Keller, fünf Fässer, und ich kriege sie nicht ins Dorf. Berthold geht bestimmt schon die Wände hoch.',""",
"""      text: [
        {
          when: [{ quest: 'q_mead', status: 'notStarted' }],
          text: 'Meiner, leider. Der Radbeschlag ist gebrochen, mitten auf dem Hofweg. Der Met für Berthold, den Wirt vom Goldenen Krug, steht fertig im Keller, fünf Fässer, und ich kriege sie nicht ins Dorf. Er geht bestimmt schon die Wände hoch.',
        },
        {
          text: 'Auf dem Hofweg, da bleibt er! Der Radbeschlag am Karren ist gebrochen, mitten auf dem Weg. Bertholds Met steht fertig im Keller, fünf Fässer, und ich kriege sie nicht ins Dorf. Berthold geht bestimmt schon die Wände hoch.',
        },
      ],""")
f.rep("          when: [{ quest: 'q_wolves', status: 'completed' }, { hour: [19, 21] }],", "          when: [{ quest: 'q_wolves', status: 'completed' }, { npcAt: 'farm.yard' }, { hour: [19, 21] }],")
f.rep("          when: [{ hour: [5, 7] }],\n          text: 'Guten Morgen! Die Hühner", "          when: [{ npcAt: 'farm.yard' }, { hour: [5, 7] }],\n          text: 'Guten Morgen! Die Hühner")
f.save()

# ───────── Pip ─────────
f = F(D + 'pip.ts')
f.rep("          when: [{ hour: [20, 22] }],\n          text: 'Psst, {player}! Sag Rosa nicht", "          when: [AT_TAVERN],\n          text: 'Psst, {player}! Sag Rosa nicht")
f.rep("          when: [{ any: [{ hour: [6, 9] }, { hour: [13, 16] }] }],", "          when: [{ npcAt: 'stable.front' }],")
f.rep("          when: [{ hour: [9, 13] }],", "          when: [{ npcAt: 'stable.paddock' }],")
f.rep("          when: [{ hour: [16, 20] }],", "          when: [{ npcAt: ['market.sw', 'market.se', 'village.s', 'market.fountain_rest'] }],")
f.rep("        { when: [{ hour: [20, 22] }], text: 'Noch was? Aber leise", "        { when: [AT_TAVERN], text: 'Noch was? Aber leise")
f.rep("\nconst hub = (): DialogOption[] => [", "\n/** abends am Tisch im Goldenen Krug (Version 2.24: Begrüßungen hängen am Ort, nicht an der Uhrzeit) */\nconst AT_TAVERN: Condition = { npcAt: 'tavern.seat6' };\n\nconst hub = (): DialogOption[] => [")
f.rep("Jeden Mittag sitzt sie am Ostende der Brücke und schreibt in ihr dickes Buch, nachmittags im Tempel.", "Jeden Mittag steht sie am Ostende der Brücke und liest in ihrem dicken Buch, nachmittags sitzt sie im Tempel.")
f.save()

# ───────── Vex ─────────
f = F(D + 'vex.ts')
f.rep("const AT_BRIDGE = { hour: [11, 14] as [number, number] };\nconst AT_TEMPLE = { hour: [14, 16] as [number, number] };",
      "const AT_BRIDGE: Condition = { npcAt: 'bridge.e' };\nconst AT_TEMPLE: Condition = { npcAt: 'temple.pew2' };\n/** an ihrem Tisch im Goldenen Krug */\nconst AT_TABLE: Condition = { npcAt: 'tavern.seat9' };")
f.rep("{ text: 'Ich habe Fragen – und diesmal will ich Antworten.', conditions:", "{ text: 'Ich habe Fragen an dich – und ich hätte gern klare Antworten.', conditions:")
f.rep("    conditions: [{ background: 'criminal' }, { notVisited: `${D}.criminal` }],", "    conditions: [{ background: 'criminal' }, { visited: `${D}.origin` }, { notVisited: `${D}.criminal` }],")
f.rep("conditions: [{ class: 'wizard' }, { notVisited: `${D}.wizard` }], goto: 'wizard' },", "conditions: [{ class: 'wizard' }, { visited: `${D}.book` }, { notVisited: `${D}.wizard` }], goto: 'wizard' },")
f.rep("  { text: 'Ich lasse dich weiterlesen.' },", "  { text: 'Ich will dich nicht länger stören.' },")
f.rep("Tun wir das? Wer weiß. Ich bin Vex. Setz dich, wenn du magst.',", "Tun wir das? Wer weiß. Ich bin Vex, Sammlerin vergessenen Wissens.',")
f.rep("        { text: '{player}. Setz dich. Ich beiße nur, wenn man mich beim Lesen unterbricht. Oh – zu spät.' },",
      "        { when: [AT_TABLE], text: '{player}. Setz dich. Ich beiße nur, wenn man mich beim Lesen unterbricht. Oh – zu spät.' },\n        { text: '{player}. Du hast eine Frage, das sehe ich dir an der Nasenspitze an. Nur zu.' },")
f.save()

f = F(D + 'rosa.ts')
f.rep("Mittags sitzt sie an der Brücke, nachmittags im Tempel", "Mittags steht sie mit ihrem Buch an der Brücke, nachmittags sitzt sie im Tempel")
f.save()

# ───────── Rhogar ─────────
f = F(D + 'rhogar.ts')
f.rep("const PATROL = { hour: [20, 24] as [number, number] };", "/** nachts auf Streife: an einem der Punkte seiner Runde oder zwischen zweien */\nconst PATROL: Condition = { all: [{ hour: [20, 24] }, { npcAt: ['watch.patrol1', 'market.w', 'watch.patrol2', 'market.s', 'watch.patrol3'] }] };")
f.save()

# ───────── Jasper ─────────
f = F(D + 'jasper.ts')
f.rep("""        {
          when: [{ hour: [19, 23] }],
          text: 'Neu im Krug, was? Setz dich ruhig – Thorgrim beißt nicht, und Wendel merkt es gar nicht. Jasper Weidenrute, Fischer, und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          text: 'Pssst! Nicht so laut, die Forellen hören mit. … Na, jetzt sind sie eh weg. Jasper Weidenrute, Fischer, Geschichtenerzähler und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },""",
"""        {
          when: [AT_TAVERN, TRIO],
          text: 'Neu im Krug, was? Setz dich ruhig – Thorgrim beißt nicht, und Wendel merkt es gar nicht. Jasper Weidenrute, Fischer, und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          when: [AT_TAVERN],
          text: 'Neu im Krug, was? Setz dich ruhig. Jasper Weidenrute, Fischer, und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          when: [AT_PIER],
          text: 'Pssst! Nicht so laut, die Forellen hören mit. … Na, jetzt sind sie eh weg. Jasper Weidenrute, Fischer, Geschichtenerzähler und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },
        {
          text: 'Ein neues Gesicht am Silberlauf! Jasper Weidenrute, Fischer, Geschichtenerzähler und der einzige Mann im Tal, der je einen Hecht mit bloßen Händen gefangen hat. Wahrscheinlich.',
        },""")
f.rep("""        {
          when: [{ hour: [5, 8] }],
          text: 'Früh auf, was?""", """        {
          when: [AT_PIER, { hour: [5, 8] }],
          text: 'Früh auf, was?""")
f.rep("""        {
          when: [{ hour: [12, 13] }],
          text: 'Mittagspause, {player}.""", """        {
          when: [{ npcAt: 'fisher.door' }],
          text: 'Mittagspause, {player}.""")
f.rep("""        {
          when: [{ hour: [19, 23] }],
          text: '{player}! Setz dich zu uns. Thorgrim brummt, Wendel nickt, und ich erzähle – wir sind ein eingespieltes Trio.',
        },
        {
          text: 'Ah, {player}! Komm ruhig näher, aber leise. Am Wasser redet man mit gedämpfter Stimme – oder man isst abends Brot statt Forelle.',
        },""",
"""        {
          when: [AT_TAVERN, TRIO],
          text: '{player}! Setz dich zu uns. Thorgrim brummt, Wendel nickt, und ich erzähle – wir sind ein eingespieltes Trio.',
        },
        {
          when: [AT_TAVERN],
          text: '{player}! Setz dich. Der Krug ist voll, und die Geschichten sind es auch.',
        },
        {
          when: [AT_PIER],
          text: 'Ah, {player}! Komm ruhig näher, aber leise. Am Wasser redet man mit gedämpfter Stimme – oder man isst abends Brot statt Forelle.',
        },
        { text: 'Ah, {player}! Eine Frage, ein Geschäft – oder soll ich dir eine Geschichte erzählen?' },""")
f.rep("        { when: [{ hour: [19, 23] }], text: 'Noch was? Mein Krug ist noch halb voll", "        { when: [AT_TAVERN], text: 'Noch was? Mein Krug ist noch halb voll")
f.rep("\nconst hub = (): DialogOption[] => [", "\n/** Orte seines Tages (Version 2.24: Begrüßungen hängen am Ort, nicht an der Uhrzeit) */\nconst AT_TAVERN: Condition = { npcAt: 'tavern.seat3' };\nconst AT_PIER: Condition = { npcAt: 'fisher.pier' };\n/** die Runde am Stammtisch ist vollzählig */\nconst TRIO: Condition = { withNpcs: ['thorgrim', 'wendel'] };\n\nconst hub = (): DialogOption[] => [")
f.save()
print('ok')
