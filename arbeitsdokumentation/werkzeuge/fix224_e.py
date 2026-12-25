import sys
sys.path.insert(0, sys.argv[1])
from edit import F
D = 'src/data/dialogs/'

# ───────── Anrede nach Körperbau der Spielfigur: {männlich|weiblich} ─────────
f = F('src/systems/dialog.ts')
f.rep("""export function formatText(state: GameState, text: string, npcId: string): string {
  if (typeof text !== 'string') return '';
  return text.replace(/\\{(player|race|npc|gold)\\}/g, (_m, key: string) => {""",
"""/**
 * Anreden und Bezeichnungen, die es in zwei Formen gibt: `{Landsmann|Landsfrau}`, `{der Erste, der|die Erste, die}`.
 * Gewählt wird nach dem Körperbau der Spielfigur (Version 2.24 – vorher war jede Zwergin ein „Landsmann“).
 */
export function genderForm(text: string, female: boolean): string {
  return text.replace(/\\{([^{}|]*)\\|([^{}|]*)\\}/g, (_m, m: string, f: string) => (female ? f : m));
}

export function formatText(state: GameState, text: string, npcId: string): string {
  if (typeof text !== 'string') return '';
  return genderForm(text, state.character.appearance.bodyType === 'f').replace(/\\{(player|race|npc|gold)\\}/g, (_m, key: string) => {""")
f.save()

f = F('src/game.ts')
f.rep("this.barkLayer?.show(ev.npc, ev.text, {", "this.barkLayer?.show(ev.npc, genderForm(ev.text, s.character.appearance.bodyType === 'f'), {")
f.rep("import { applyEffects, chooseOption, performService, startDialog, type DialogServices, type DialogView } from './systems/dialog';",
      "import { applyEffects, chooseOption, genderForm, performService, startDialog, type DialogServices, type DialogView } from './systems/dialog';")
f.save()

f = F(D + 'berthold.ts')
f.rep("Ich rieche Grünwiese-Met! Fremder, wer du auch bist:", "Ich rieche Grünwiese-Met! {Fremder|Fremde}, wer du auch bist:")
f.rep("text: 'Ein Zwerg! Thorgrim wird sich freuen", "text: '{Ein Zwerg|Eine Zwergin}! Thorgrim wird sich freuen")
f.rep("Willkommen im Goldenen Krug, Fremder! Berthold Krugmann", "Willkommen im Goldenen Krug, {Fremder|Fremde}! Berthold Krugmann")
f.rep("endlich mal wieder einen Halbling zu bekochen.", "endlich mal wieder jemanden vom Hügelvolk zu bekochen.")
f.save()
f = F(D + 'brakka.ts')
f.rep("Kämpfer erkennt Kämpfer. …", "{Kämpfer erkennt Kämpfer|Kämpferin erkennt Kämpferin}. …")
f.save()
f = F(D + 'gundula.ts')
f.rep("text: 'Der Vertragsleser! Seit du da warst", "text: '{Der Vertragsleser|Die Vertragsleserin}! Seit du da warst")
f.rep("Du bist seit dem Frühjahr der Erste, der diese Straße nimmt,", "Du bist seit dem Frühjahr {der Erste, der|die Erste, die} diese Straße nimmt,")
f.save()
f = F(D + 'jasper.ts')
f.rep("Dann bist du nach mir der Zweite am Silberlauf, der das von sich sagen kann – und der Erste, dem ich es glaube.",
      "Dann bist du nach mir {der Zweite am Silberlauf, der|die Zweite am Silberlauf, die} das von sich sagen kann – und {der Erste, dem|die Erste, der} ich es glaube.")
f.save()
f = F(D + 'mirella.ts')
f.rep("{ text: 'Ich bin Waldläufer. Was sagt dir der Wald zurzeit?',", "{ text: 'Ich bin {Waldläufer|Waldläuferin}. Was sagt dir der Wald zurzeit?',")
f.rep("text: 'Ein Hochelf. Lass mich raten:", "text: '{Ein Hochelf|Eine Hochelfe}. Lass mich raten:")
f.rep("Du hast den Wald gehört, Waldläufer. Nicht jeder tut das.", "Du hast den Wald gehört, {Waldläufer|Waldläuferin}. Nicht jeder tut das.")
f.rep("Du weißt, wie man mit ihnen spricht, Waldläufer –", "Du weißt, wie man mit ihnen spricht, {Waldläufer|Waldläuferin} –")
f.save()
f = F(D + 'rhogar.ts')
f.rep("text: '… Ein Drachengeborener. Lange keinen mehr gesehen.", "text: '… {Ein Drachengeborener. Lange keinen|Eine Drachengeborene. Lange keine} mehr gesehen.")
f.rep("Du stehst wie einer, der gedient hat. Gerader Rücken, Blick auf die Hände. Rhogar Flammenschild, Brückenwache. Sprich, Soldat.", "Du stehst wie {einer, der|eine, die} gedient hat. Gerader Rücken, Blick auf die Hände. Rhogar Flammenschild, Brückenwache. Sprich, {Soldat|Soldatin}.")
f.rep("text: 'Gut, Soldat. Lage:", "text: 'Gut, {Soldat|Soldatin}. Lage:")
f.rep("Dein Wort gilt hier wie meins, Soldat.", "Dein Wort gilt hier wie meins, {Soldat|Soldatin}.")
f.save()
f = F(D + 'thorgrim.ts')
f.rep("text: 'Beim Bart meiner Ahnen – ein Zwerg! Wie lange hab ich keinen Landsmann mehr gesehen.", "text: 'Beim Bart meiner Ahnen – {ein Zwerg! Wie lange hab ich keinen Landsmann|eine Zwergin! Wie lange hab ich keine Landsfrau} mehr gesehen.", 2)
f.rep("text: 'Hm. Ein Elf. Ihr lebt zu lange", "text: 'Hm. {Ein Elf|Eine Elfe}. Ihr lebt zu lange")
f.rep("Komm rein, Landsmann. Die Esse ist heiß", "Komm rein, {Landsmann|Landsfrau}. Die Esse ist heiß")
f.rep("Für einen Landsmann mach ich das umsonst.", "Für {einen Landsmann|eine Landsfrau} mach ich das umsonst.")
f.rep("text: 'Für einen Landsmann? Ohne Frage.", "text: 'Für {einen Landsmann|eine Landsfrau}? Ohne Frage.")
# Radbeschlag: geschmiedet wird am Amboss – im Krug oder unterwegs gibt es nur die Auskunft
f.rep("""        {
          text: 'Ein Radbeschlag. Pah, den schmiede ich mit verbundenen Augen. Aber Eisen wächst nicht auf Bäumen. Zwanzig Gold. Oder du bringst mir zwei Eisenbarren, dann will ich nur fünf für die Kohle.',
        },
      ],""",
"""        {
          when: [AT_ANVIL],
          text: 'Ein Radbeschlag. Pah, den schmiede ich mit verbundenen Augen. Aber Eisen wächst nicht auf Bäumen. Zwanzig Gold. Oder du bringst mir zwei Eisenbarren, dann will ich nur fünf für die Kohle.',
        },
        {
          text: 'Ein Radbeschlag. Pah, den schmiede ich mit verbundenen Augen – aber am Amboss, nicht hier. Komm in die Schmiede, gleich östlich vom Markt. Zwanzig Gold. Oder du bringst mir zwei Eisenbarren, dann will ich nur fünf für die Kohle.',
        },
      ],""")
f.rep("""          when: [{ race: 'dwarf' }],
          text: 'Ein Radbeschlag für Ida? Für""", """          when: [{ race: 'dwarf' }, AT_ANVIL],
          text: 'Ein Radbeschlag für Ida? Für""")
f.rep("          conditions: [...atStage('q_mead', 'get_fitting'), { race: 'dwarf' }],", "          conditions: [...atStage('q_mead', 'get_fitting'), { race: 'dwarf' }, AT_ANVIL],")
f.rep("          conditions: [...atStage('q_mead', 'get_fitting'), NOT_DWARF],", "          conditions: [...atStage('q_mead', 'get_fitting'), NOT_DWARF, AT_ANVIL],", 2)
f.rep("        { text: 'Später.', goto: 'hub' },\n      ],\n    },\n    iron_where: {", "        { text: 'Ich komme in die Schmiede.', conditions: [{ not: AT_ANVIL }], goto: 'hub' },\n        { text: 'Später.', conditions: [AT_ANVIL], goto: 'hub' },\n      ],\n    },\n    iron_where: {")
f.save()
f = F(D + 'oswin.ts')
f.rep("text: 'Ein Gnom! Endlich jemand, der nicht auf meinen Tresen herabschaut!", "text: '{Ein Gnom|Eine Gnomin}! Endlich jemand, der nicht auf meinen Tresen herabschaut!")
f.save()
f = F(D + 'wendel.ts')
f.rep("text: 'Ein Gnom. … Fass nichts an.", "text: '{Ein Gnom|Eine Gnomin}. … Fass nichts an.")
f.save()
f = F(D + 'ida.ts')
f.rep("text: 'Oh, noch ein Halbelf! Dann weißt du ja", "text: 'Oh, noch {ein Halbelf|eine Halbelfe}! Dann weißt du ja")
f.save()
f = F(D + 'tibba.ts')
f.rep("Dann bist du der Erste, den ich fragen kann,", "Dann bist du {der Erste, den|die Erste, die} ich fragen kann,")
f.rep("Du könntest der Erste sein, der uns alle selbst gesehen hat.", "Du könntest {der Erste sein, der|die Erste sein, die} uns alle selbst gesehen hat.")
f.rep("aber du bist der Erste, der es selbst gehört hat.", "aber du bist {der Erste, der|die Erste, die} es selbst gehört hat.")
f.save()
f = F('src/data/barks.ts')
f.rep("{ text: 'Ein Zwerg! Im Keller liegt noch ein Fass Dunkelbier", "{ text: '{Ein Zwerg|Eine Zwergin}! Im Keller liegt noch ein Fass Dunkelbier")
f.rep("{ text: 'Ein Gnom! Endlich jemand, der meine Apfelschälmaschine", "{ text: '{Ein Gnom|Eine Gnomin}! Endlich jemand, der meine Apfelschälmaschine")
f.rep("{ text: 'Ein Diener des Lichts! Der Tempel steht dir jederzeit offen.'", "{ text: '{Ein Diener|Eine Dienerin} des Lichts! Der Tempel steht dir jederzeit offen.'")
f.rep("alles, was ein Held so braucht!'", "alles, was man unterwegs so braucht!'")
f.rep("{ text: 'Seit du an der Warte warst, schlafe ich wieder wie ein Kind.', when: [q('q_ruin', 'completed')], weight: 2 },", "{ text: 'Die Warte ist dunkel. Das verdanken wir dir.', when: [q('q_ruin', 'completed')], weight: 2 },")
f.save()

# ───────── Elinor: Frage statt unterstellter Stimmung ─────────
f = F(D + 'elinor.ts')
f.rep("{ text: 'Du siehst sorgenvoll aus, Schwester.', conditions:", "{ text: 'Ist an der Alten Warte wieder Ruhe eingekehrt, Schwester?', conditions:")
f.save()

# ───────── Aldric: Begrüßung und Hauptgeschichte widersprachen sich („schlafe wie ein Säugling“) ─────────
f = F(D + 'aldric.ts')
f.rep("""        {
          when: [EVENING],
          text: 'Ah, {player}. Selbst ein Dorfvorsteher""", """        {
          // Aufhänger der Hauptgeschichte: Er sagt selbst, dass er nicht schläft – die Antwort darauf fragt nur nach
          when: [{ quest: 'q_ruin', status: 'completed' }, { quest: 'q_main', status: 'notStarted' }],
          text: '{player}. Die Warte ist dunkel, und ich sollte schlafen wie ein Säugling. Ich tue es nicht. Aber das ist meine Sorge – was kann der Vorsteher für dich tun?',
        },
        {
          when: [EVENING],
          text: 'Ah, {player}. Selbst ein Dorfvorsteher""")
f.rep("""          when: [{ quest: 'q_ruin', status: 'completed' }],
          text: 'Seit du die Sache mit der Warte geregelt hast, schlafe ich wie ein Säugling. Was kann ich für dich tun, {player}?',""",
"""          when: [{ quest: 'q_ruin', status: 'completed' }, { quest: 'q_main', status: 'completed' }, { notFlag: 'main.end.sold' }],
          text: 'Warte und Stollen sind still, und ich schlafe wie ein Säugling. Was kann ich für dich tun, {player}?',""")
f.save()
f = F(D + 'mainStory.ts')
f.rep("text: 'Die Warte ist dunkel – aber du siehst nicht aus, als würdest du besser schlafen.',", "text: 'Die Warte ist dunkel. Was hält dich nachts trotzdem wach?',")
f.rep("text: 'Scharf beobachtet. Seit die Lichter über der Warte erloschen sind,", "text: 'Der Fluss. Seit die Lichter über der Warte erloschen sind,")
f.save()

# ───────── Tilda: Frage statt behaupteter Beobachtung ─────────
f = F(D + 'tilda.ts')
f.rep("{ text: 'Du hältst dir ständig den Rücken. Tut er weh?', conditions:", "{ text: 'Feld, Markt, Haus – macht dein Rücken das alles mit?', conditions:")
f.rep("text: 'Weh? Ach was. Er knirscht nur,", "text: 'Der Rücken? Ach was. Er knirscht nur,")
f.save()

# ───────── Wendel: Mühlstein nur an der Mühle, und er spricht ihn selbst an ─────────
f = F(D + 'wendel.ts')
f.rep("""      text: 'Wasserrad, Welle, Kammrad, Mahlgang. Läuft seit meinem Großvater. … Ich hör, wenn was nicht stimmt, bevor’s kaputtgeht.',""",
"""      text: [
        {
          when: [AT_MILLSITE, { notFlag: 'wendel.millstone' }],
          text: 'Wasserrad, Welle, Kammrad, Mahlgang. Läuft seit meinem Großvater. … Ich hör, wenn was nicht stimmt, bevor’s kaputtgeht. Nur der alte Mühlstein muss noch weg. Liegt hinterm Haus im Weg. Schwer.',
        },
        { text: 'Wasserrad, Welle, Kammrad, Mahlgang. Läuft seit meinem Großvater. … Ich hör, wenn was nicht stimmt, bevor’s kaputtgeht.' },
      ],""")
f.rep("""          text: 'Soll ich mit dem alten Mühlstein da anpacken?',
          once: true,
          conditions: [{ notFlag: 'wendel.millstone' }],""", """          text: 'Soll ich mit dem alten Mühlstein anpacken?',
          once: true,
          conditions: [{ notFlag: 'wendel.millstone' }, AT_MILLSITE],""")
f.rep("""          text: 'Den Mühlstein kantet man, man hebt ihn nicht. Lass mich mal.',
          once: true,
          conditions: [{ notFlag: 'wendel.millstone' }],""", """          text: 'Den Mühlstein kantet man, man hebt ihn nicht. Lass mich mal.',
          once: true,
          conditions: [{ notFlag: 'wendel.millstone' }, AT_MILLSITE],""")
f.rep("      text: 'Mhm. Nein. … Aber da drüben bei den Mehlsäcken liegt ein altes Seil. Nimm’s, wenn du’s brauchst. Hab neue.',",
      "      text: [\n        { when: [AT_MILLSITE], text: 'Mhm. Nein. … Aber da drüben bei den Mehlsäcken liegt ein altes Seil. Nimm’s, wenn du’s brauchst. Hab neue.' },\n        { text: 'Mhm. Nein. … Aber bei den Mehlsäcken vor der Mühle liegt ein altes Seil. Nimm’s, wenn du’s brauchst. Hab neue.' },\n      ],")
f.rep("const AT_MILL: Condition = { npcAt: 'mill.work' };", "const AT_MILL: Condition = { npcAt: 'mill.work' };\n/** an der Mühle, auch in der Mittagspause auf dem Klotz davor */\nconst AT_MILLSITE: Condition = { npcAt: 'mill.*' };")
f.save()

# ───────── Oswin: was den Laden voraussetzt, gilt nur im Laden ─────────
f = F(D + 'oswin.ts')
import re
s = f.s
for old in ["{ text: 'Was ist das für eine Maschine da hinten?',", "{ text: 'Was hast du für Abenteurer im Regal?',"]:
    assert s.count(old) == 1, old
i = s.index("{ text: 'Was ist das für eine Maschine da hinten?',")
line_end = s.index("\n", i)
print('OSWIN machine:', s[i:line_end])
i = s.index("{ text: 'Was hast du für Abenteurer im Regal?',")
line_end = s.index("\n", i)
print('OSWIN regal:', s[i:line_end])
i = s.index("Deine Türschlösser taugen nichts, Oswin.")
print('OSWIN locks:', s[i-20:s.index("\n", i)+120])
i = s.index("Ich schau später wieder rein.")
print('OSWIN bye:', s[i-12:s.index("\n", i)])
