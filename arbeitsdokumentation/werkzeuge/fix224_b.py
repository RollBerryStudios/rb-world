import sys
sys.path.insert(0, sys.argv[1])
from edit import F
D = 'src/data/dialogs/'

# ───────── Mirella ─────────
f = F(D + 'mirella.ts')
f.rep("/** Nachmittags arbeitet Mirella draußen auf der Mondlichtung. */\nconst AT_CLEARING = { hour: [15, 18] as [number, number] };",
      "/** in der Kräuterstube am Kessel bzw. draußen im Kräutergarten (früh am Morgen und nachmittags) */\nconst AT_STUBE: Condition = { npcAt: 'herbal.cauldron' };\nconst AT_GARDEN: Condition = { npcAt: 'herb_garden' };")
f.rep("""          when: [{ race: 'half_elf' }],
          text: 'Ah, halb Wald, halb Wiese. Die besten Kräuter wachsen genau dazwischen. Mirella Tauglanz – willkommen in meiner Kräuterstube.',
        },
        {
          when: [AT_CLEARING],
          text: 'Psst – nicht auf die Blüten treten! Ich bin Mirella Tauglanz, Kräuterkundige aus dem Dorf. Hier draußen auf der Lichtung höre ich den Wald am besten.',
        },
        {
          text: 'Willkommen in meiner Kräuterstube. Ich bin Mirella Tauglanz. Fass ruhig alles an – außer dem Topf mit dem Totenkopf. Und dem blauen da. Und … ach, frag lieber vorher.',
        },""",
"""          when: [{ race: 'half_elf' }],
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
        },""")
f.rep("""        {
          when: [AT_CLEARING],
          text: 'Psst – tritt nicht auf die Blüten. Hier draußen auf der Lichtung höre ich den Wald am besten. Was gibt’s?',
        },""",
"""        {
          when: [AT_GARDEN],
          text: 'Vorsicht mit den Beeten, {player}. Der Salbei ist beleidigt, seit Pip hindurchgerannt ist. Was gibt’s?',
        },""")
f.rep("""          when: [{ quest: 'q_moonwort', status: 'completed' }],
          text: 'Ah, {player}! Der Reinigungstrank brodelt schon, riechst du ihn? Was kann ich für dich tun?',
        },
        { text: 'Willkommen zurück. Brauchst du Tränke, Rat oder nur etwas, das gut riecht?' },""",
"""          when: [{ quest: 'q_moonwort', status: 'completed' }, AT_STUBE],
          text: 'Ah, {player}! Der Reinigungstrank brodelt schon, riechst du ihn? Was kann ich für dich tun?',
        },
        { when: [AT_STUBE], text: 'Willkommen zurück. Brauchst du Tränke, Rat oder nur etwas, das gut riecht?' },
        { text: 'Schön, dich zu sehen, {player}. Brauchst du Tränke, Rat oder nur etwas, das gut riecht?' },""")
f.rep("""      text: 'Noch etwas? Der Kessel kocht nicht von allein über – das schafft er nur, wenn ich wegsehe.',""",
      """      text: [{ when: [AT_STUBE], text: 'Noch etwas? Der Kessel kocht nicht von allein über – das schafft er nur, wenn ich wegsehe.' }, { text: 'Noch etwas?' }],""")
f.save()

# ───────── Elinor ─────────
f = F(D + 'elinor.ts')
f.rep("""          when: [{ race: 'tiefling' }],
          text: 'Sei willkommen im Haus des Morgenlichts. Das Licht fragt nicht nach Hörnern, nur nach dem Herzen. Ich bin Schwester Elinor Silberhain.',
        },
        {
          when: [{ race: 'orc' }],
          text: 'Willkommen. Brakka, der Lehrling des Schmieds, kam vor Jahren auch voller Misstrauen durch diese Tür. Heute singt sie im Morgengebet am lautesten – und am schiefsten. Ich bin Schwester Elinor.',
        },
        {
          text: 'Sei willkommen im Tempel des Morgenlichts. Ich bin Schwester Elinor Silberhain. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },""",
"""          when: [{ race: 'tiefling' }, IN_TEMPLE],
          text: 'Sei willkommen im Haus des Morgenlichts. Das Licht fragt nicht nach Hörnern, nur nach dem Herzen. Ich bin Schwester Elinor Silberhain.',
        },
        {
          when: [{ race: 'orc' }, IN_TEMPLE],
          text: 'Willkommen. Brakka, der Lehrling des Schmieds, kam vor Jahren auch voller Misstrauen durch diese Tür. Heute singt sie im Morgengebet am lautesten – und am schiefsten. Ich bin Schwester Elinor.',
        },
        {
          when: [IN_TEMPLE],
          text: 'Sei willkommen im Tempel des Morgenlichts. Ich bin Schwester Elinor Silberhain. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },
        {
          when: [{ npcAt: 'cemetery' }],
          text: 'Sei gegrüßt. Du triffst mich bei den Toten von Eichenfurt – sie bekommen jeden Nachmittag Besuch. Ich bin Schwester Elinor Silberhain, Priesterin des Morgenlichts. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },
        {
          text: 'Sei gegrüßt. Ich bin Schwester Elinor Silberhain, Priesterin des Morgenlichts; der Tempel steht nördlich vom Markt. Wenn dich Wunden plagen – sichtbare oder unsichtbare –, so sprich.',
        },""")
f.rep("""          when: [{ hour: [16, 17] }],
          text: 'Ich spreche gerade mit den Toten.""", """          when: [{ npcAt: 'cemetery' }],
          text: 'Ich spreche gerade mit den Toten.""")
f.rep("""          when: [{ hour: [6, 8] }],
          text: 'Die Morgenandacht ist fast vorüber. Tritt näher, das Licht hat Platz für alle.',
        },
        { text: 'Sei gegrüßt, {player}. Was führt dich ins Haus des Morgenlichts?' },""",
"""          when: [IN_TEMPLE, { hour: [6, 8] }],
          text: 'Die Morgenandacht ist fast vorüber. Tritt näher, das Licht hat Platz für alle.',
        },
        { when: [IN_TEMPLE], text: 'Sei gegrüßt, {player}. Was führt dich ins Haus des Morgenlichts?' },
        { text: 'Sei gegrüßt, {player}. Was führt dich zu mir?' },""")
f.rep("{ text: 'Darf ich die Morgenandacht mit dir halten?', conditions: [{ talent: 'glaube' }, { hour: [6, 8] }], goto: 'prayer' },",
      "{ text: 'Darf ich die Morgenandacht mit dir halten?', conditions: [{ talent: 'glaube' }, IN_TEMPLE, { hour: [6, 8] }], goto: 'prayer' },")
f.rep("\nconst HUB: DialogOption[] = [", "\n/** im Tempel (Altar): Begrüßungen, die das Haus des Morgenlichts voraussetzen, gelten nur dort (Version 2.24) */\nconst IN_TEMPLE: Condition = { npcAt: 'temple.*' };\n\nconst HUB: DialogOption[] = [")
f.save()

# ───────── Aldric ─────────
f = F(D + 'aldric.ts')
f.rep("const EVENING = { hour: [18, 22] as [number, number] };\nconst NOON = { hour: [12, 14] as [number, number] };",
      "const EVENING: Condition = { npcAt: 'tavern.seat7' };\nconst NOON: Condition = { npcAt: ['market.n', 'market.e', 'market.s', 'market.w'] };")
f.rep("    text: 'Du wirkst bedrückt, Vorsteher.',", "    text: 'Was beschäftigt den Vorsteher von Eichenfurt zurzeit?',")
f.save()

# ───────── Tilda ─────────
f = F(D + 'tilda.ts')
f.rep("Ich bin Tilda Mahlstein, Bäuerin und Marktfrau. Und wie heißt du? {player}? Das merk ich mir.',",
      "Ich bin Tilda Mahlstein, Bäuerin und Marktfrau. Und du musst {player} sein – ein neuer Name bleibt in Eichenfurt keinen halben Tag geheim, dafür sorge ich schon.',")
f.rep("text: 'Ha! Ein neues Gesicht! Tilda Mahlstein – Bäuerin, Marktfrau und Ehefrau des schweigsamsten Müllers diesseits der Berge. Und wie heißt du? {player}? Das merk ich mir. Ich merk mir alles.',",
      "text: 'Ha! Ein neues Gesicht! Tilda Mahlstein – Bäuerin, Marktfrau und Ehefrau des schweigsamsten Müllers diesseits der Berge. Und du musst {player} sein – ein neuer Name bleibt in Eichenfurt keinen halben Tag geheim, dafür sorge ich schon.',")
f.rep("          when: [{ hour: [6, 7] }],\n", "          when: [{ npcAt: 'mahlstein.hearth' }],\n")
f.rep("          when: [{ hour: [7, 12] }],\n", "          when: [{ npcAt: 'market.stall1' }],\n")
f.rep("          when: [{ hour: [12, 18] }],\n", "          when: [{ npcAt: ['fields.v1', 'fields.veg'] }],\n")
f.rep("          when: [{ hour: [18, 21] }],\n", "          when: [{ npcAt: 'mahlstein.table' }],\n")
f.rep("Mittags kommt er zum Essen heim, abends sitzt er mit Thorgrim und Jasper im Krug.", "Mittags isst er auf dem Klotz vor der Mühle, was ich ihm mitgebe, und abends sitzt er mit Thorgrim und Jasper im Krug.")
f.save()

# ───────── Wendel ─────────
f = F(D + 'wendel.ts')
f.rep("""          when: [{ race: 'gnome' }],
          text: 'Ein Gnom. … Fass nichts an.""", """          when: [{ race: 'gnome' }, AT_MILL],
          text: 'Ein Gnom. … Fass nichts an.""")
f.rep("        { text: 'Mhm. … Wendel. Müller. … Nicht ans Mahlwerk.' },", "        { when: [AT_MILL], text: 'Mhm. … Wendel. Müller. … Nicht ans Mahlwerk.' },\n        { text: 'Mhm. … Wendel. Müller.' },")
f.rep("""        { when: [{ hour: [19, 22] }], text: 'Setz dich. Oder nicht. … Thorgrim schweigt heute besonders laut.' },
        { when: [{ hour: [12, 14] }], text: 'Mittag. Tilda hat Suppe gemacht. … Red ruhig. Ich hör zu.' },
        { when: [{ hour: [6, 12] }], text: 'Wasser steht gut heute. Rad läuft. … Was willst du, {player}?' },""",
"""        { when: [{ npcAt: 'tavern.seat2' }, { withNpcs: ['thorgrim'] }], text: 'Setz dich. Oder nicht. … Thorgrim schweigt heute besonders laut.' },
        { when: [{ npcAt: 'tavern.seat2' }], text: 'Setz dich. Oder nicht.' },
        { when: [{ npcAt: 'mill.rest' }], text: 'Mittag. Tilda hat Suppe mitgegeben. … Red ruhig. Ich hör zu.' },
        { when: [AT_MILL], text: 'Wasser steht gut heute. Rad läuft. … Was willst du, {player}?' },""")
f.rep("\nconst hub = (): DialogOption[] => [", "\n/** bei der Arbeit vor der Mühle (Version 2.24: Begrüßungen hängen am Ort, nicht an der Uhrzeit) */\nconst AT_MILL: Condition = { npcAt: 'mill.work' };\n\nconst hub = (): DialogOption[] => [")
f.save()
print('ok')
