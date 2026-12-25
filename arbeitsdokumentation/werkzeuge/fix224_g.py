import sys
sys.path.insert(0, sys.argv[1])
from edit import F

# ───────── Bezeichnungen nach Körperbau: „Zwergin · Kämpferin“ statt „Zwerg · Kämpfer“ bei weiblichen Figuren ─────────
f = F('src/data/races.ts')
f.rep("export function getRace(id: RaceId): RaceDef {", """/** weibliche Form der Volksbezeichnung, wo es eine gibt („Mensch“, „Halbling“ und „Tiefling“ gelten für beide) */
const RACE_NAME_F: Partial<Record<RaceId, string>> = {
  high_elf: 'Hochelfe',
  wood_elf: 'Waldelfe',
  dwarf: 'Zwergin',
  gnome: 'Gnomin',
  half_elf: 'Halbelfe',
  orc: 'Orkin',
  dragonborn: 'Drachengeborene',
};

/**
 * Volksbezeichnung einer einzelnen Figur, passend zu ihrem Körperbau: neben Namen und Beruf steht „Hexenmeisterin ·
 * Gnomin“, nicht „Hexenmeisterin · Gnom“ (Version 2.24). Listen und Regeltexte verwenden weiter `RaceDef.name`.
 */
export function raceLabel(id: RaceId, bodyType: 'm' | 'f' | undefined): string {
  return (bodyType === 'f' ? RACE_NAME_F[id] : undefined) ?? RACE_MAP[id]?.name ?? id;
}

export function getRace(id: RaceId): RaceDef {""")
f.save()

f = F('src/data/types.ts')
f.rep("""export interface ClassDef {
  id: ClassId;
  name: string;
""", """export interface ClassDef {
  id: ClassId;
  name: string;
  /** weibliche Form für Anzeigen an der eigenen Figur („Kämpferin“) */
  nameF: string;
""")
f.rep("""export interface BackgroundDef {
  id: string;
  name: string;
""", """export interface BackgroundDef {
  id: string;
  name: string;
  /** weibliche Form für Anzeigen an der eigenen Figur („Soldatin“) */
  nameF: string;
""")
f.save()

f = F('src/data/hero/classes.ts')
for m, w in [('Kämpfer', 'Kämpferin'), ('Magier', 'Magierin'), ('Schurke', 'Schurkin'), ('Kleriker', 'Klerikerin'), ('Waldläufer', 'Waldläuferin'), ('Barde', 'Bardin')]:
    f.rep(f"    name: '{m}',\n", f"    name: '{m}',\n    nameF: '{w}',\n")
f.save()
f = F('src/data/hero/backgrounds.ts')
for m, w in [('Akolyth', 'Akolythin'), ('Volksheld', 'Volksheldin'), ('Krimineller', 'Kriminelle'), ('Gelehrter', 'Gelehrte'), ('Soldat', 'Soldatin'), ('Unterhalter', 'Unterhalterin')]:
    f.rep(f"    name: '{m}',\n", f"    name: '{m}',\n    nameF: '{w}',\n")
f.save()

f = F('src/rules/requirements.ts')
f.rep("""const className = (id: ClassId) => CLASS_MAP[id]?.name ?? id;
const raceName = (id: RaceId) => RACE_MAP[id]?.name ?? id;
const racePlural = (id: RaceId) => RACE_MAP[id]?.plural ?? id;
const bgName = (id: string) => BACKGROUND_MAP[id]?.name ?? id;
""", """const className = (id: ClassId, f = false) => (f ? CLASS_MAP[id]?.nameF : CLASS_MAP[id]?.name) ?? id;
const raceName = (id: RaceId, f = false) => raceLabel(id, f ? 'f' : 'm');
const racePlural = (id: RaceId) => RACE_MAP[id]?.plural ?? id;
const bgName = (id: string, f = false) => (f ? BACKGROUND_MAP[id]?.nameF : BACKGROUND_MAP[id]?.name) ?? id;
""")
f.rep("function tagOne(c: Condition): ConditionTag | undefined {", "function tagOne(c: Condition, f = false): ConditionTag | undefined {")
f.rep("  if ('class' in c) return { label: asArray(c.class).map(className).join(' / '), kind: 'class' };\n  if ('race' in c) return { label: asArray(c.race).map(raceName).join(' / '), kind: 'race' };\n  if ('background' in c) return { label: asArray(c.background).map(bgName).join(' / '), kind: 'background' };",
      "  if ('class' in c) return { label: asArray(c.class).map((x) => className(x, f)).join(' / '), kind: 'class' };\n  if ('race' in c) return { label: asArray(c.race).map((x) => raceName(x, f)).join(' / '), kind: 'race' };\n  if ('background' in c) return { label: asArray(c.background).map((x) => bgName(x, f)).join(' / '), kind: 'background' };")
f.rep("    const tags = c.any.map(tagOne).filter((t): t is ConditionTag => !!t);", "    const tags = c.any.map((x) => tagOne(x, f)).filter((t): t is ConditionTag => !!t);")
f.rep("      const t = tagOne(x);\n      if (t) return t;\n    }\n  }\n  return undefined;\n}", "      const t = tagOne(x, f);\n      if (t) return t;\n    }\n  }\n  return undefined;\n}")
f.rep("export function tagOf(conds: (Condition | Requirement)[] | undefined): ConditionTag | undefined {", "export function tagOf(conds: (Condition | Requirement)[] | undefined, female = false): ConditionTag | undefined {")
f.rep("    const t = tagOne(c);\n    if (t) return t;\n  }\n  return undefined;\n}\n\n/** Etikett in eckigen Klammern", "    const t = tagOne(c, female);\n    if (t) return t;\n  }\n  return undefined;\n}\n\n/** Etikett in eckigen Klammern")
f.save()

f = F('src/systems/dialog.ts')
f.rep("    const tag = tagOf(tagConditions(opt));", "    const tag = tagOf(tagConditions(opt), state.character.appearance.bodyType === 'f');")
f.rep("        return RACE_MAP[state.character.appearance.race]?.name ?? state.character.appearance.race;", "        return raceLabel(state.character.appearance.race, state.character.appearance.bodyType);")
f.save()

f = F('src/rules/hero.ts')
f.rep("    raceName: race.name,\n    className: cls.name,", "    raceName: raceLabel(race.id, state.character.appearance.bodyType),\n    className: female ? cls.nameF : cls.name,")
f.rep("    backgroundName: bg?.name ?? '',\n    backgroundFeature:", "    backgroundName: (female ? bg?.nameF : bg?.name) ?? '',\n    backgroundFeature:")
f.rep("  if (bg) passives.push({ name: bg.feature.name, description: bg.feature.description, source: `Hintergrund: ${bg.name}` });", "  const female = state.character.appearance.bodyType === 'f';\n  if (bg) passives.push({ name: bg.feature.name, description: bg.feature.description, source: `Hintergrund: ${female ? bg.nameF : bg.name}` });")
f.rep("  const out: LevelUpUI = { from, to, className: cls?.name ?? '', hpGain:", "  const out: LevelUpUI = { from, to, className: (state.character.appearance.bodyType === 'f' ? cls?.nameF : cls?.name) ?? '', hpGain:")
f.rep("""export function classNameOf(state: GameState): string {
  return CLASS_MAP[state.character.hero?.classId]?.name ?? '';
}""", """export function classNameOf(state: GameState): string {
  const cls = CLASS_MAP[state.character.hero?.classId];
  return (state.character.appearance.bodyType === 'f' ? cls?.nameF : cls?.name) ?? '';
}""")
f.save()

f = F('src/game.ts')
f.rep("        sub: () => `${n.def.title} · ${RACE_MAP[n.def.appearance.race].name}`,", "        sub: () => `${n.def.title} · ${raceLabel(n.def.appearance.race, n.def.appearance.bodyType)}`,")
f.rep("npcRace: npc ? RACE_MAP[npc.appearance.race]?.name : undefined };", "npcRace: npc ? raceLabel(npc.appearance.race, npc.appearance.bodyType) : undefined };")
f.rep("      raceName: RACE_MAP[n.appearance.race].name,", "      raceName: raceLabel(n.appearance.race, n.appearance.bodyType),")
f.save()

f = F('src/systems/save.ts')
f.rep("    raceName: RACE_MAP[race]?.name ?? race,", "    raceName: raceLabel(race, state.character.appearance.bodyType),")
f.save()

f = F('src/systems/chronicle.ts')
f.rep("  const race = RACE_MAP[state.character.appearance.race]?.name ?? '';\n  const cls = CLASS_MAP[state.character.hero.classId]?.name ?? '';",
      "  const female = state.character.appearance.bodyType === 'f';\n  const race = raceLabel(state.character.appearance.race, state.character.appearance.bodyType);\n  const cls = (female ? CLASS_MAP[state.character.hero.classId]?.nameF : CLASS_MAP[state.character.hero.classId]?.name) ?? '';")
# Die Spielfigur kommt über die Weststraße (Startpunkt westlich des Dorfes) – die Straße nach Hohenstein ist bis zum Auftrag „Der alte Eid“ verschüttet
f.rep("über die Straße von Hohenstein nach Eichenfurt, kehrte im Goldenen Krug ein – und blieb.", "über die Weststraße nach Eichenfurt, kehrte im Goldenen Krug ein – und blieb.")
f.save()

f = F('src/ui/creator.ts')
f.rep("text: `Als ${cls.name} trägst du außerdem:", "text: `Als ${this.app.bodyType === 'f' ? cls.nameF : cls.name} trägst du außerdem:")
f.save()
print('ok')
