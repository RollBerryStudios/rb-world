import sys
sys.path.insert(0, sys.argv[1])
from edit import F
D = 'src/data/dialogs/'

# ───────── Brakka ─────────
f = F(D + 'brakka.ts')
f.rep("text: 'Du riechst nach Grabstaub, und deine Hände zittern. Ich bin Brakka, Lehrling beim Meister. Und du gehörst nicht in eine Schmiede, sondern zu Elinor in den Tempel.',",
      "text: 'Du riechst nach Grabstaub, und deine Hände zittern. Ich bin Brakka, Lehrling bei Thorgrim, dem Schmied. Und du gehörst zu Schwester Elinor in den Tempel – jetzt gleich.',")
f.rep("Hier fragt keiner danach, und das ist gut so. Brakka. Lehrling beim Meister.',", "Hier fragt keiner danach, und das ist gut so. Brakka. Lehrling bei Thorgrim, dem Schmied.',")
f.rep("text: 'Zwergenvolk. Der Meister wird sich freuen – er zeigt’s nur nicht. Er zeigt nie was. Ich bin Brakka, sein Lehrling.',",
      "text: 'Zwergenvolk. Thorgrim, mein Meister, wird sich freuen – er zeigt’s nur nicht. Er zeigt nie was. Ich bin Brakka, sein Lehrling in der Schmiede.',")
f.rep("""        {
          text: 'Pass auf, wo du hintrittst, hier liegt überall Zunder. Ich bin Brakka, Lehrling beim Meister. Wenn du was kaufen willst, red mit ihm. Wenn du reden willst … na gut. Red mit mir.',
        },""",
"""        {
          when: [AT_FORGE],
          text: 'Pass auf, wo du hintrittst, hier liegt überall Zunder. Ich bin Brakka, Lehrling bei Meister Thorgrim. Wenn du was kaufen willst, red mit ihm. Wenn du reden willst … na gut. Red mit mir.',
        },
        {
          text: 'Hm. Dich kenn ich nicht. Ich bin Brakka, Lehrling bei Thorgrim, dem Schmied. Wenn du was kaufen willst, red mit ihm. Wenn du reden willst … na gut. Red mit mir.',
        },""")
f.rep("""        {
          when: [{ hour: [18, 19] }],
          text: 'Feierabend. Pip zeigt mir gerade, wie man Hufe auskratzt. Als ob ich das nicht wüsste. Ich lass ihn trotzdem.',
        },
        {
          when: [{ hour: [20, 22] }],
          text: 'Setz dich, wenn du willst, {player}. Aber nicht auf Pips Platz – der kommt gleich mit seinem „Bier“ zurück.',
        },
        {
          when: [{ hour: [6, 18] }],
          text: 'Moment – das Eisen wird kalt. … So. Was gibt’s, {player}?',
        },""",
"""        {
          when: [{ npcAt: 'smithy.yard' }],
          text: 'Feierabend – für mich. Der Meister hämmert noch, ich räum den Hof auf. Was gibt’s, {player}?',
        },
        {
          when: [{ npcAt: 'tavern.seat5' }, { withNpcs: ['pip'] }],
          text: 'Setz dich, wenn du willst, {player}. Pip erklärt mir gerade, warum das in seinem Krug Bier ist. Es ist keins.',
        },
        {
          when: [{ npcAt: 'tavern.seat5' }],
          text: 'Setz dich, wenn du willst, {player}. Aber nicht auf den Platz neben mir – der ist für Pip und sein „Bier“.',
        },
        {
          when: [AT_FORGE],
          text: 'Moment – das Eisen wird kalt. … So. Was gibt’s, {player}?',
        },""")
f.rep("        { when: [{ hour: [6, 18] }], text: 'Noch was? Die Esse wartet nicht ewig.' },", "        { when: [AT_FORGE], text: 'Noch was? Die Esse wartet nicht ewig.' },")
f.rep("    conditions: [{ class: 'fighter' }, { notVisited: 'dlg.brakka.fighter' }],", "    conditions: [{ class: 'fighter' }, AT_FORGE, { notVisited: 'dlg.brakka.fighter' }],")
f.rep("const BYE = (): DialogOption => ({ text: 'Ich lass dich in Ruhe. Bis dann, Brakka.', goto: 'end' });",
      "/** Begrüßungen, die Esse und Amboss voraussetzen, gelten nur dort (Version 2.24) */\nconst AT_FORGE: Condition = { npcAt: 'smithy.forge' };\nconst BYE = (): DialogOption => ({ text: 'Ich lass dich in Ruhe. Bis dann, Brakka.', goto: 'end' });")
f.save()

# ───────── Berthold ─────────
f = F(D + 'berthold.ts')
f.rep("""    when: [{ hour: [6, 8] }],
    text: 'Früh auf den Beinen, was? Ich fege noch""", """    when: [{ npcAt: 'tavern.floor2' }],
    text: 'Früh auf den Beinen, was? Ich fege noch""")
f.rep("{ text: 'Du siehst besorgt aus. Was ist los?', conditions: [{ quest: 'q_mead', status: 'notStarted' }], goto: 'mead_offer' },",
      "{ text: 'Wie laufen die Geschäfte im Krug?', conditions: [{ quest: 'q_mead', status: 'notStarted' }], goto: 'mead_offer' },")
f.rep("text: 'Besorgt? Ich bin verzweifelt! Mein Honigmet", "text: 'Die Geschäfte? Frag lieber nicht – ich bin verzweifelt! Mein Honigmet")
f.save()

# ───────── Rosa ─────────
f = F(D + 'rosa.ts')
f.rep("""          when: [{ hour: [9, 10] }],
          text: 'Morgenmarkt!""", """          when: [{ npcAt: 'market.stall1_front' }],
          text: 'Morgenmarkt!""")
f.rep("""          when: [MEAD_SOLD],
          text: 'Ach, {player}. Hunger hast du sicher trotzdem, was? Setz dich""", """          when: [MEAD_SOLD, AT_HEARTH],
          text: 'Ach, {player}. Hunger hast du sicher trotzdem, was? Setz dich""")
f.rep("""          when: [{ hour: [6, 9] }],
          text: 'Früh auf den Beinen, {player}?""", """          when: [AT_HEARTH, { hour: [6, 9] }],
          text: 'Früh auf den Beinen, {player}?""")
f.rep("""          when: [{ hour: [18, 22] }],
          text: 'Abendgeschäft, {player}!""", """          when: [AT_HEARTH, { hour: [18, 22] }],
          text: 'Abendgeschäft, {player}!""")
f.rep("""        { when: [{ hour: [18, 22] }], text: 'Noch was? Schnell, bevor die nächste Runde Eintopf bestellt wird.' },
        { text: 'Noch etwas auf dem Herzen, {player}? Raus damit, solange nichts anbrennt.' },""",
"""        { when: [AT_HEARTH, { hour: [18, 22] }], text: 'Noch was? Schnell, bevor die nächste Runde Eintopf bestellt wird.' },
        { when: [AT_HEARTH], text: 'Noch etwas auf dem Herzen, {player}? Raus damit, solange nichts anbrennt.' },
        { text: 'Noch etwas auf dem Herzen, {player}? Raus damit.' },""")
# die Frage nach dem Met setzt voraus, dass man davon gehört hat: vom Wirt selbst oder weil der Auftrag läuft
f.rep("{ text: 'Ich hab gehört, dem Krug geht der Met aus?', conditions: [MEAD_OPEN], goto: 'mead' },",
      "{ text: 'Ich hab gehört, dem Krug geht der Met aus?', conditions: [MEAD_OPEN, { any: [MEAD_ACTIVE, { visited: 'dlg.berthold.mead_offer' }] }], goto: 'mead' },")
f.rep("const BYE = (): DialogOption => ({ text: 'Ich muss weiter. Bis bald, Rosa!', goto: 'end' });",
      "/** am Herd im Goldenen Krug: Begrüßungen, die Kessel und Küche voraussetzen, gelten nur dort (Version 2.24) */\nconst AT_HEARTH: Condition = { npcAt: 'tavern.hearth' };\n\nconst BYE = (): DialogOption => ({ text: 'Ich muss weiter. Bis bald, Rosa!', goto: 'end' });")
f.save()

# ───────── Oswin ─────────
f = F(D + 'oswin.ts')
f.rep("const EVENING = { hour: [19, 22] as [number, number] };", "/** abends am Tisch im Goldenen Krug */\nconst AT_TAVERN: Condition = { npcAt: 'tavern.seat4' };\n/** hinter dem Tresen im eigenen Laden */\nconst AT_STORE: Condition = { npcAt: 'store.counter' };")
f.rep("""        {
          when: [EVENING],
          text: 'Ein neues Gesicht! Oswin Kesselflick, Gemischtwaren aller Art. Der Laden hat zwar Feierabend, aber für ein gutes Geschäft bin ich nie zu müde.',
        },
        {
          text: 'Kundschaft! Herein, herein! Oswin Kesselflick, Gemischtwaren aller Art – von Kerzen bis Kettenhemd. Na gut, Kettenhemden hat Thorgrim. Aber Kerzen! Was suchst du?',
        },""",
"""        {
          when: [AT_TAVERN],
          text: 'Ein neues Gesicht! Oswin Kesselflick, Gemischtwaren aller Art. Der Laden hat zwar Feierabend, aber für ein gutes Geschäft bin ich nie zu müde.',
        },
        {
          when: [AT_STORE],
          text: 'Kundschaft! Herein, herein! Oswin Kesselflick, Gemischtwaren aller Art – von Kerzen bis Kettenhemd. Na gut, Kettenhemden hat Thorgrim. Aber Kerzen! Was suchst du?',
        },
        {
          text: 'Ein neues Gesicht! Oswin Kesselflick, Gemischtwaren aller Art – von Kerzen bis Kettenhemd. Na gut, Kettenhemden hat Thorgrim. Aber Kerzen! Mein Laden steht gleich nordöstlich vom Markt. Was suchst du?',
        },""")
f.rep("""          when: [{ flag: 'oswin.grateful' }],
          text: '{player}! Mein Lieblingskunde – und diesmal meine ich es ernst! Till, einen Stuhl""", """          when: [{ flag: 'oswin.grateful' }, AT_STORE],
          text: '{player}! Mein Lieblingskunde – und diesmal meine ich es ernst! Till, einen Stuhl""")
f.rep("""        {
          when: [EVENING],
          text: 'Ah, {player}! Setz dich, aber erwarte nicht""", """        {
          when: [{ flag: 'oswin.grateful' }],
          text: '{player}! Mein Lieblingskunde – und diesmal meine ich es ernst! Was darf’s sein?',
        },
        {
          when: [AT_TAVERN],
          text: 'Ah, {player}! Setz dich, aber erwarte nicht""")
f.save()

# ───────── Thorgrim ─────────
f = F(D + 'thorgrim.ts')
f.rep("const AT_TAVERN = { any: [{ hour: [12, 13] as [number, number] }, { hour: [19, 23] as [number, number] }] };",
      "const AT_TAVERN: Condition = { npcAt: 'tavern.seat1' };\n/** am Amboss in der Schmiede */\nconst AT_ANVIL: Condition = { npcAt: 'smithy.anvil' };")
f.rep("          when: [{ race: 'dwarf' }],\n          text: 'Beim Bart meiner Ahnen – ein Zwerg! Wie lange hab ich keinen Landsmann mehr gesehen. Thorgrim Ambossbart, Schmied. Setz dich, wenn du willst. Nur nicht auf den Amboss.',",
      "          when: [{ race: 'dwarf' }, AT_ANVIL],\n          text: 'Beim Bart meiner Ahnen – ein Zwerg! Wie lange hab ich keinen Landsmann mehr gesehen. Thorgrim Ambossbart, Schmied. Setz dich, wenn du willst. Nur nicht auf den Amboss.',\n        },\n        {\n          when: [{ race: 'dwarf' }],\n          text: 'Beim Bart meiner Ahnen – ein Zwerg! Wie lange hab ich keinen Landsmann mehr gesehen. Thorgrim Ambossbart, Schmied in Eichenfurt, seit vierzig Jahren.',")
f.rep("          when: [{ race: 'orc' }],\n          text: 'Hm. Noch jemand mit Hauern in meiner Schmiede.", "          when: [{ race: 'orc' }, AT_ANVIL],\n          text: 'Hm. Noch jemand mit Hauern in meiner Schmiede.")
f.rep("""        {
          text: 'Hm? Kundschaft. Thorgrim Ambossbart, Schmied. Ich mache Klingen, Beschläge und Ärger, wenn man mich beim Härten stört. Was willst du?',
        },""",
"""        {
          when: [AT_TAVERN],
          text: 'Hm. Ein neues Gesicht am Tisch. Thorgrim Ambossbart, Schmied. Wenn’s um Eisen geht, mach’s kurz. Wenn’s um Bier geht, setz dich.',
        },
        {
          when: [AT_ANVIL],
          text: 'Hm? Kundschaft. Thorgrim Ambossbart, Schmied. Ich mache Klingen, Beschläge und Ärger, wenn man mich beim Härten stört. Was willst du?',
        },
        {
          text: 'Hm? Thorgrim Ambossbart, Schmied. Ich mache Klingen, Beschläge und Ärger, wenn man mich beim Härten stört. Was willst du?',
        },""")
f.rep("          when: [{ flag: 'thorgrim.friend' }],\n          text: 'Ah, {player}! Komm rein, Landsmann.", "          when: [{ flag: 'thorgrim.friend' }, AT_ANVIL],\n          text: 'Ah, {player}! Komm rein, Landsmann.")
f.rep("""    hub: {
      text: 'Noch was? Das Eisen wird nicht wärmer, während wir plaudern.',""", """    hub: {
      text: [{ when: [AT_ANVIL], text: 'Noch was? Das Eisen wird nicht wärmer, während wir plaudern.' }, { text: 'Noch was?' }],""")
f.rep("  { text: 'Ich lass dich weiterarbeiten.' },", "  { text: 'Das war alles. Bis bald, Thorgrim.' },")
f.save()
print('ok')
