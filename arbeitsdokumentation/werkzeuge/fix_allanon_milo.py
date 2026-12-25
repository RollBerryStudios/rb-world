import sys; sys.path.insert(0,'<ARBEITSORDNER>/tools')
from dlgedit import F

# ───────────────────────── Allanon
f=F('allanon')
f.node('intro', """    intro: {
      text: [
        { when: [{ npcAt: 'road.branch' }], text: '(Er zieht einen heruntergebrochenen Ast das letzte Stück von der Straße und richtet sich auf.) So – jetzt kommt hier wieder ein Karren durch. Guten Tag! Ich bin Allanon, Druide. Ich gehöre zu den sieben, die drüben am Fluss lagern. Wo es etwas anzupacken gibt, bin ich meistens schon dabei. Und du bist neu im Tal? Frag ruhig, was du wissen willst.' },
        { text: '(Er sieht von seiner Arbeit auf und kommt einen Schritt auf dich zu.) Guten Tag! Ich bin Allanon, Druide. Ich gehöre zu den sieben, die drüben am Fluss lagern. Wo es etwas anzupacken gibt, bin ich meistens schon dabei. Frag ruhig, was du wissen willst.' },
      ],
      options: hub(),
    },""")
f.node('start', """    start: {
      text: [
        { when: [{ npcAt: 'mine.wait' }], text: '(Er steht bei der Laterne am Stollentor und prüft den Docht.) {player}. Ich warte hier, bis du so weit bist. Was gibt es?' },
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: '(Er legt ein Scheit nach und rückt ein Stück zur Seite.) {player}. Das Feuer hält. Erzähl mir, was du heute gemacht hast – und wie.' },
        { when: [{ npcAt: 'hamlet.bench' }], text: '(Er bindet einen losen Ast der Linde mit Bast hoch und sieht herüber.) {player}! Der wäre beim nächsten Sturm auf die Bank gefallen. Was gibt es?' },
        { text: '{player}. Schön, dich zu sehen. Was liegt an?' },
      ],
      options: hub(),
    },""")
f.rep("    hub: { text: [{ text: 'Sprich ruhig weiter, ich arbeite nebenher.' }], options: hub() },", "    hub: { text: [{ text: 'Was möchtest du noch wissen?' }], options: hub() },")
f.rep("  { text: 'Du packst an, bevor einer fragt?', goto: 'work' },\n  { text: 'Was lernst du hier im Tal?', goto: 'learn' },", "  { text: 'Du packst überall mit an?', goto: 'work' },\n  { text: 'Was führt einen Druiden in dieses Tal?', goto: 'learn' },")
f.rep(" Sprich mit jedem von uns einmal – mit mir hast du schon angefangen. (Er nimmt den nächsten Ast auf.)' }],", " Sprich mit jedem von uns einmal – mit mir hast du schon angefangen.' }],")
f.rep("{ text: 'Alles, was es im Wald nicht gibt. Der Müller", "{ text: 'Neugier. Ich komme aus dem Wald und will alles lernen, was es dort nicht gibt. Der Müller")
f.save()

# ───────────────────────── Milo
f=F('milo')
f.node('intro', """    intro: {
      text: [{ text: '(Sein Blick geht kurz an dir vorbei – zum Weg, dann zum Ufer – und erst dann zu dir.) Entschuldige, alte Gewohnheit: Ich schaue immer zuerst, wo es wieder hinausgeht. Ich bin Milo. Ich gehöre zu den sieben, die am Fluss lagern; die anderen sechs sind die Ernsten. Wenn du etwas brauchst oder etwas loswerden willst: Ich kenne meistens jemanden.' }],
      options: hub(),
    },""")
f.node('start', """    start: {
      text: [
        { when: [{ quest: 'q_company', status: 'completed' }, { npcAt: 'camp.f*' }], mood: 'happy', text: '{player}! Dein Platz ist der mit dem Blick auf den Pfad – den habe ich dir ausgesucht. Hab ich dir erzählt, wie Thorwall am Pass seinen Hammer gesucht hat? Er hatte ihn in der Hand. Beide Male.' },
        { when: [{ npcAt: ['market.stall2', 'smithy.yard', 'road.e1'] }, { hour: [11, 14] }], text: '(Er tritt einen Schritt aus der Sonne in den Schatten.) Zu hell hier, zu viele Stimmen. So ist es besser. Was gibt es, {player}?' },
        { text: '(Sein Blick geht kurz zum Weg und wieder zurück.) {player}. Gut, dich zu sehen. Was gibt es?' },
      ],
      options: hub(),
    },""")
f.rep("    hub: { text: [{ text: '(Er schiebt eine Münze mit einem Finger über sein Knie und fängt sie wieder.) Und sonst?' }], options: hub() },", "    hub: { text: [{ text: '(Er lässt eine Münze über die Fingerknöchel wandern und fängt sie wieder.) Und sonst?' }], options: hub() },")
# Perle: nicht mehr als Behauptung in der Themenliste, sondern aus dem Gespräch über seine Geschäfte heraus
f.rep("  { text: 'Was hältst du da in der Hand?', once: true, effects: [{ type: 'giveItem', item: 'glass_bead' }, { type: 'setFlag', flag: 'milo.gave_bead' }], goto: 'bead' },\n", "")
f.rep("  { text: 'Du sitzt immer so, dass du alles im Blick hast.', goto: 'light' },", "  { text: 'Warum schaust du immer zuerst nach dem Ausgang?', goto: 'light' },")
f.rep("und ich kann morgen weiterziehen, wenn mir danach ist.' }],\n      options: [\n        { text: 'Und wenn ein Handel feststeckt?', goto: 'second' },", "und ich kann morgen weiterziehen, wenn mir danach ist. (Beim Reden dreht er eine blaue Glasperle zwischen den Fingern.)' }],\n      options: [\n        { text: 'Und wenn ein Handel feststeckt?', goto: 'second' },\n        { text: 'Was ist das für eine Perle?', conditions: [{ notFlag: 'milo.gave_bead' }], effects: [{ type: 'giveItem', item: 'glass_bead' }, { type: 'setFlag', flag: 'milo.gave_bead' }], goto: 'bead' },")
f.rep("{ text: '… Hm? (Er hat eine blaue Glasperle zwischen den Fingern und sieht sie einen Augenblick zu lange an.) Lag am Ufer.", "{ text: 'Die? (Er hält sie gegen das Licht und sieht sie einen Augenblick zu lange an.) Lag am Ufer.")
f.rep("(Er atmet aus und rollt die Schultern, als hätte er etwas Schweres abgestellt.) Besser. Frag nicht.' }],", "(Er atmet aus und rollt die Schultern, als hätte er etwas Schweres abgestellt.) So ist es besser. Frag nicht, warum.' }],")
f.rep("{ text: 'Mittags auf dem Markt sehe ich nichts.", "{ text: 'Weil ich einmal an einem Ort war, der nur einen hatte. Seither will ich sehen, wer kommt, und wissen, wo es hinausgeht. Mittags auf dem Markt sehe ich nichts.")
f.save()
print('ok')
