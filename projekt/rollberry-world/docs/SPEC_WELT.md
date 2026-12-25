# RollBerry World – Fantasy-Erweiterung „Helden & Gefahren“ (verbindlich)

> **Hinweis zur Übergabe (2.1.0):** Dieses Dokument ist der Bauplan aus der Entstehung des Heldensystems (Arbeitspakete,
> Modulbesitz, Regeln). Die Regeln gelten weiter; maßgeblich für Werte und Verhalten ist heute der Code
> (`src/data/hero/`, `src/rules/`, `src/config.ts`). Später hinzugekommene Teile beschreiben README, ERWEITERN und
> UEBERGABE. `docs/SPEC_DND.md`, auf das unten verwiesen wird, ist nicht mehr Teil des Projekts.

**Ersetzt `docs/SPEC_DND.md`.** Die Spielerin hat entschieden: D&D-Stimmung in der Welt, Völker und Klassen –
aber **kein Kampf, keine Würfel, keine Regelmenüs**. Das Spiel heißt jetzt **„RollBerry World“** (das Dorf in der Welt
heißt weiterhin Eichenfurt).

Leitsätze
- Wer du bist (Volk, Klasse, Hintergrund, Stufe) entscheidet, **welche Wege dir offenstehen** – nicht der Zufall.
  Kann deine Figur etwas, gelingt es. Fehlt etwas, siehst du den Grund („Benötigt: Talent Überreden“) und suchst einen anderen Weg.
  Jede Hürde hat mindestens einen Weg, den **jede** Figur gehen kann (Gegenstand kaufen, Gold, Umweg, Hilfe einer Person).
- Monster sind **Atmosphäre und Gefahr, keine Gegner**: Sie leben in der Welt, bemerken dich, verfolgen dich, und Berührung kostet Leben.
  Man schleicht vorbei, rennt weg, verscheucht, beruhigt, bannt oder verhandelt. **Nichts wird getötet.** Bei 0 Leben wirst du gerettet
  (Tempel, wie bisher die Ohnmacht).
- Wenige, verständliche Werte. Kein Punktekauf, keine Rüstungsklasse, keine Zauberplätze, keine sichtbaren Würfel.

---

## 1. Modulbesitz (zweite Welle)

| Kürzel | Bereich | Besitz |
|---|---|---|
| **R2** | Heldensystem & Datenumbau | `src/data/hero/**` (neu), `src/rules/**` (Altlasten entfernen, neu aufbauen), `src/data/items.ts`, `src/data/types.ts` (D&D-Abschnitt ersetzen – siehe §9), `src/systems/{state,stats,newgame,save,conditions,dialog,inventory,quests,trade}.ts`, `src/config.ts` (Block `hero` statt `dnd`), Tests `tests/hero_*.test.ts`, bestehende Tests anpassen, alte `tests/{rules_*,combat_*}.test.ts` + Fixtures entfernen |
| **C2** | Inhalte umbauen | `src/data/quests.ts`, `src/data/dialogs/**`, `src/data/npcs.ts`, `src/data/merchants.ts`, `src/data/questMarkers.ts`, Welt-Daten-Inhalte in `src/data/world/eichenfurt/{exterior,interiors,mine,encounters}.ts` **nur die Felder für Proben/Schlösser/Fallen/Begegnungen** (Positionen/Geometrie nicht), Tests `tests/{content,content_dnd→content_hero,dialogs_d2}.test.ts` |
| **U2** | Oberfläche | `src/ui/**` außer `api.ts` und Dialogfenster (`src/ui/dialog.ts` + Dialog-CSS gehören D), `dev/ui.*` |
| **A** | Kreaturen & Fähigkeiten (Laufzeit) | `src/engine/creatures/**`, `src/engine/abilities/**`, `dev/creatures.*`, additive Klänge in `src/engine/audio.ts` |
| **P** | Leistung & Nachbearbeitung | siehe Auftrag P (graphics, world, nature, builders, npcs, animals, interaction, post, perf, vite.config, make-standalone) |
| **L** | Lebendige Welt | `src/engine/ambient/**`, `src/data/barks.ts`, `src/ui/barks.ts`, `src/engine/camera.ts`, additive Klänge in `src/engine/audio.ts` |
| **D** | Filmische Dialoge | `src/ui/dialog.ts` + Dialog-CSS, `src/engine/dialogCamera.ts`, `src/engine/character/**` (Mimik/Gesten) |
| **I** | Integration | `src/game.ts`, `src/main.ts`, `src/settings.ts`, `src/ui/api.ts`, `index.html`, `package.json`, Doku, E2E |

Bestehende Module der ersten Welle: Kreaturmodelle `src/engine/monsters/**` (M) und Effekte `src/engine/fx/**` (M) werden weiterverwendet
(Angriffs-/Todesanimationen werden nur noch für „Zuschnappen“, „Zurückweichen“, „Zusammensinken“ (Untote zur Ruhe) genutzt).
Silberstollen, Wolfsbau, Goblinlager usw. (W) bleiben.

---

## 2. Heldenwerte

### 2.1 Werte
| Wert | ID | Bedeutung |
|---|---|---|
| Leben | `hp` | Lebenspunkte. Max = 20 + Klassenbonus + 2 × Kraft + 4 × (Stufe − 1) (+4 Zwerge, +5 Segen Elinors, + Gegenstände) |
| Kraft | `kraft` | körperliche Hürden (Felsbrocken, Tor aufbrechen, Armdrücken), mehr Leben |
| Geschick | `geschick` | Balancieren, Klettern, schnelleres Schleichen, Fallen eher ausweichen (halber Schaden ab 4) |
| Magie | `magie` | magische Hürden (Runen, Barrieren), stärkere/längere Fähigkeiten |

Werte 1–6. Startwert = Klassenwert + Volksbonus. Jede Stufe: +1 auf einen Wert nach Wahl (max. 6).

### 2.2 Klassen (`src/data/hero/classes.ts`)
| ID | Name | Kraft/Geschick/Magie | Leben-Bonus | Talente | Fähigkeiten (Stufe) | Startausrüstung (Optik) |
|---|---|---|---|---|---|---|
| fighter | Kämpfer | 3/2/1 | +8 | einschuechtern, geschichte | 1 Kampfschrei · 3 Standhaft · 5 Unaufhaltsam | chain_mail_heavy, sword_long, shield_round |
| wizard | Magier | 1/2/3 | +2 | arkanes, geschichte | 1 Licht · 3 Funkenflug · 5 Nebelschritt | staff_oak, spellbook, robe_scholar |
| rogue | Schurke | 1/4/1 | +4 | schloesser, fallen, schleichen, taeuschen | 1 Schatten · 3 Ablenkung · 5 Rauchbombe | leather_armor, rapier, thieves_tools (Rucksack) |
| cleric | Kleriker | 2/1/3 | +6 | glaube, heilkunde, menschenkenntnis | 1 Heilendes Licht · 3 Untote bannen · 5 Schutzsegen | scale_mail, mace, shield_heater, holy_symbol |
| ranger | Waldläufer | 2/3/1 | +6 | faehrten, tiere, natur, schleichen | 1 Fährtensicht · 3 Tiere besänftigen · 5 Tarnmantel | leather_armor, bow_long |
| bard | Barde | 1/3/2 | +4 | ueberreden, auftreten, taeuschen, menschenkenntnis | 1 Beruhigende Melodie · 3 Inspiration · 5 Ablenkendes Echo | leather_armor, rapier, lute |

### 2.3 Hintergründe (`backgrounds.ts`)
| ID | Name | Talente | Merkmal | Start |
|---|---|---|---|---|
| acolyte | Akolyth | glaube, menschenkenntnis | Elinor heilt kostenlos | candle ×2, 10 Gold |
| folk_hero | Volksheld | tiere, natur | Hof Grünwiese gewährt Rabatt (Flag bg.folk_hero) | bread ×3, 10 Gold |
| criminal | Krimineller | schloesser, schleichen | Kontakte zu Vex und Jasper | thieves_tools, 15 Gold |
| sage | Gelehrter | arkanes, geschichte | Hinweise an der Alten Warte und im Stollen | candle ×2, 10 Gold |
| soldier | Soldat | einschuechtern, heilkunde | Rhogar vertraut dir, Rabatt bei Thorgrim (bg.soldier) | rations ×2, 10 Gold |
| entertainer | Unterhalter | auftreten, taeuschen | abends im Goldenen Krug auftreten (Gold) | 15 Gold |

### 2.4 Völker (`races.ts` – ergänzt `src/data/races.ts`)
| Volk | Bonus | Talent | Besonderheit (passiv, ID) |
|---|---|---|---|
| Menschen | +1 Kraft | 1 Talent frei wählbar (`bonusTalent`) | Weltgewandt: 5 % Rabatt bei allen Händlern (`worldly`) |
| Hochelfen | +1 Magie | arkanes | Elfensinne: Kreaturen bemerken dich 15 % später (`keen_elf`) |
| Waldelfen | +1 Geschick | natur, spuersinn | Waldgänger: im Wald schleichend fast unsichtbar (`woodwalker`) |
| Zwerge | +1 Kraft | steinkunde | Zäh: +4 Leben, Spinnengift halbiert (`dwarven_tough`) |
| Halblinge | +1 Geschick | schleichen | Glückspilz: Fallenschaden halbiert, findet manchmal Extra-Münzen (`lucky`) |
| Gnome | +1 Magie | fallen | Tüftler: Mechanismen und Fallen erkennen (`tinker`) |
| Halbelfen | +1 Geschick | ueberreden | Zwei Welten: Elfen und Menschen vertrauen dir (Dialog) (`two_worlds`) |
| Orks | +1 Kraft | einschuechtern | Furchteinflößend: Tiere fliehen bei Kampfschrei/Einschüchtern länger (`fearsome`) |
| Tieflinge | +1 Magie | taeuschen | Feuerfest: Feuer schadet nicht, kann Netze anzünden (`fire_touched`) |
| Drachengeborene | +1 Kraft | einschuechtern | Fähigkeit **Drachenodem** (wie Funkenflug, ab Stufe 1) (`dragon_breath`) |

### 2.5 Talente (`talents.ts`) – Ja/Nein, keine Stufen
ueberreden „Überreden“ · taeuschen „Täuschen“ · einschuechtern „Einschüchtern“ · menschenkenntnis „Menschenkenntnis“ · auftreten „Auftreten“ ·
geschichte „Geschichte“ · arkanes „Arkanes Wissen“ · glaube „Glaube“ · natur „Naturkunde“ · heilkunde „Heilkunde“ · tiere „Tierkunde“ ·
faehrten „Fährtenlesen“ · spuersinn „Spürsinn“ · schleichen „Schleichen“ · schloesser „Schlösser knacken“ · fallen „Fallenkunde“ ·
steinkunde „Steinkunde“. Jede mit einem Satz Beschreibung, wofür sie in der Welt taugt.
Talente einer Figur = Klasse ∪ Hintergrund ∪ Volk (∪ bonusTalent). Doppelte zählen einfach.

### 2.6 Erfahrung & Stufen (1–5)
`CONFIG.hero.xpTable = [0, 250, 650, 1200, 2000]`. EP: Quests (`QuestReward.xp`), entdeckte Orte (25), friedlich gelöste Gefahren
(Gruppe vertrieben/beruhigt/zur Ruhe gebettet: 50–150, Feld `xp` der Gruppe), Talent-Proben in Dialog/Welt (Feld `xp`, Standard 15),
Schlösser 15, Fallen entschärfen 20, versteckte Funde 10. Stufenaufstieg nur über das Fenster (Taste L), nicht in Gefahr:
+4 Leben (über die Formel), +1 auf einen Wert, neue Fähigkeit laut Klasse (Stufe 3 und 5) bzw. Stärkung der vorhandenen
(Stufe 2 und 4: Abklingzeit −20 %, Wirkung +25 %).

---

## 3. Fähigkeiten (`src/data/hero/abilities.ts`, Laufzeit A)

Tasten 1–4 (Reihenfolge der Freischaltung), Abklingzeit in Sekunden Echtzeit, Dauer in Sekunden. „Magie“ verlängert Dauer/Radius um 10 % je Punkt über 2.
| ID | Name | Klasse / Stufe | Abkl. | Wirkung | Effekt (FX) |
|---|---|---|---|---|---|
| battle_cry | Kampfschrei | fighter 1 | 40 | Kreaturen (außer Untote, Boss) in 10 m fliehen 12 s; an einem Bau/Lager: Gruppe kann vertrieben werden (§4.3) | Schallwelle |
| stalwart | Standhaft | fighter 3 | 60 | 15 s: Berührungsschaden halbiert, kein Zurückstoßen | goldene Aura |
| unstoppable | Unaufhaltsam | fighter 5 | 90 | 15 s: Rennen ohne Ausdauer, Kreaturen weichen aus | Staubspur |
| light | Licht | wizard 1 | 20 | Lichtkugel folgt 180 s (Lichtquelle 10 m); Spinnen/Untote meiden 6 m um dich | Lichtkugel |
| sparks | Funkenflug | wizard 3, dragonborn 1 (als „Drachenodem“) | 35 | Kegel 8 m: Tiere/Goblins fliehen 15 s, Netze verbrennen | Funkenkegel |
| misty_step | Nebelschritt | wizard 5 | 25 | Teleport bis 8 m in Blickrichtung (kollisionsfrei, über Spalten) | Nebel |
| shadow | Schatten | rogue 1 | 45 | 25 s: Entdeckungsradius aller Kreaturen × 0,2 | Rauchschleier |
| distraction | Ablenkung | rogue 3 | 30 | Steinwurf an den Punkt vor dir (15 m): Kreaturen in 15 m untersuchen ihn 10 s | Steinflug + Klack |
| smoke_bomb | Rauchbombe | rogue 5 | 60 | Kreaturen in 8 m verlieren deine Spur sofort und kehren heim | Rauchwolke |
| healing_light | Heilendes Licht | cleric 1 | 30 | heilt 10 + 2 × Magie Leben | Heilglanz |
| turn_undead | Untote bannen | cleric 3 | 40 | Untote in 12 m fliehen 20 s; bei laufendem Ritus/Questziel zählt es als Bannung (§4.3) | Lichtwelle |
| sanctuary | Schutzsegen | cleric 5 | 90 | 12 s: keine Berührung möglich (Kreaturen prallen ab) | Lichtkuppel |
| track_sight | Fährtensicht | ranger 1 | 20 | 30 s: leuchtende Spur vom Spieler zum aktiven Questziel bzw. zum nächsten Bau/Lager | Leuchtspur |
| soothe_beasts | Tiere besänftigen | ranger 3 | 40 | Tiere in 12 m werden friedlich (Gruppe beruhigt, §4.3) | grüne Welle |
| camouflage | Tarnmantel | ranger 5 | 60 | 30 s unsichtbar, solange du nicht rennst | Flimmern |
| calming_song | Beruhigende Melodie | bard 1 | 35 | Tiere und Goblins in 10 m werden 20 s friedlich; Tiere-Gruppen am Bau: beruhigt (§4.3) | Notenpartikel |
| inspiration | Inspiration | bard 3 | 60 | Ausdauer voll, 20 s +20 % Tempo | goldene Funken |
| echo | Ablenkendes Echo | bard 5 | 30 | wie Ablenkung, aber Kreaturen folgen 15 s dem Klang | Klangwellen |

Gegenstände als Alternative für alle (R2 legt an, C2 verteilt an Händler):
holy_water „Weihwasser“ (Untote in 8 m fliehen 25 s; zählt beim Ritus als Bannung) · spark_powder „Funkenpulver“ (wie Funkenflug, 6 m) ·
bait_meat „Fleischköder“ (vor dich werfen: Tiere in 15 m fressen 40 s, gelten als beruhigt – am Wolfsbau löst das die Gruppe, §4.3) ·
smoke_ball „Rauchkugel“ (wie Rauchbombe) · torch „Fackel“ (Nebenhand-Licht wie Laterne; Spinnen meiden 5 m).

---

## 4. Kreaturen & Gefahren (Daten R2 `src/data/hero/creatures.ts`, Laufzeit A)

### 4.1 Kreaturen
| ID | Name | Modell (M) | Art | Bemerkt (m) | Tempo gehen/jagen (m/s) | Berührung (Leben) | Verscheuchbar durch | Sonstiges |
|---|---|---|---|---|---|---|---|---|
| wolf | Wolf | wolf | beast | 15 | 1.6 / 6.0 | 4 | scare, calm, bait | heult, umkreist |
| dire_wolf | Graufell (Schreckenswolf) | dire_wolf | beast | 18 | 1.6 / 6.2 | 6 | scare (nur 6 s), calm, bait | Rudelführer |
| worg | Worg | worg | beast | 16 | 1.5 / 6.0 | 6 | scare, calm, bait | Krummzahns Begleiter |
| rat | Riesenratte | rat | beast | 6 | 1.0 / 4.0 | 1 | scare, calm, bait, light | flüchtet schnell |
| spider_small | Wolfsspinne | spider_small | beast | 8 | 1.2 / 5.0 | 3 (+ verlangsamt 3 s) | scare, light, fire | lauert an Wänden |
| spider | Riesenspinne | spider | beast | 10 | 1.0 / 4.5 | 5 (+ verlangsamt) | fire, light | spinnt Netze (Hindernis, Feuer löst) |
| goblin | Goblin | goblin | humanoid | 14 | 1.3 / 5.2 | 3 | scare, calm, smoke | ruft „Eindringling!“ |
| goblin_archer | Goblin-Späher | goblin_archer | humanoid | 18 | 1.3 / 5.0 | 2 | scare, calm, smoke | warnt die anderen (Alarmruf) |
| goblin_boss | Krummzahn | goblin_boss | humanoid | 14 | 1.2 / 4.8 | 5 | parley | sitzt auf dem Thron, steht nur auf, wenn die Unterhandlung scheitert |
| skeleton | Skelett | skeleton | undead | 12 | 1.0 / 4.2 | 5 | ward, light | knarzt, schlurft |
| skeleton_archer | Skelettwächter | skeleton_archer | undead | 14 | 1.0 / 4.0 | 4 | ward, light | |
| skeleton_captain | Hauptmann Varn | skeleton_captain | undead | 14 | 1.0 / 4.6 | 7 | ward (nur 8 s) | erst nach dem Ritus zur Ruhe |

Verhalten (A): **ruhend** (Leerlauf am Heimatpunkt, Gruppen-Choreografie: Wölfe liegen/streifen, Goblins am Feuer, Skelette starr/patrouillierend,
Spinnen an Decke/Wand) → **aufmerksam** (Spieler in Bemerk-Radius × Faktoren und Sichtlinie: 1 s Zögern, Ausrufezeichen über dem Kopf, Laut)
→ **jagen** (zum Spieler; Berührung bei < 1,1 m: Schaden, Zurückstoßen 2 m, 1,5 s Pause je Kreatur) → **heimkehren**, wenn der Spieler weiter
als `leashRadius` vom Heimatpunkt ist oder unsichtbar wird. **fliehen** (verscheucht), **friedlich** (beruhigt: ignoriert den Spieler, Leerlauf),
**gebannt** (Untote fliehen bzw. sinken zusammen). Schleichen (Taste X): Bemerk-Radius × 0,5 (Talent schleichen × 0,35; Waldgänger im Wald × 0,25);
Rennen × 1,4; nachts × 0,8 (außer Untote); Elfensinne × 0,85; Licht/Fackel an × 1,2 (außer man ist Magier mit Licht – dann meiden Untote/Spinnen).
Schaden × (1 − 0,08 × Schutz), Schutz = Summe `stats.armor` der Ausrüstung (0–6). Leben 0 → Ohnmacht/Rettung (Tempel, 10 % Gold, 4 Std.),
alle Gruppen kehren heim.

### 4.2 Gruppen (`EncounterDef` bleibt der Datentyp für Gruppen; Positionen von W)
| ID | Kreaturen | Wann | Lösung → Ergebnis |
|---|---|---|---|
| enc.wolves_den | 2× wolf, dire_wolf | immer, bis gelöst | **vertrieben** (scare am Bau, während Graufell in 12 m: Rudel zieht weg) oder **beruhigt** (calm/bait am Bau) → `done`, Flag wolves.driven_off bzw. wolves.calmed |
| enc.night_wolves | 2× wolf | 21–5 Uhr, kehrt nach 3 Tagen wieder | nur Gefahr (Scheuchen wirkt kurz) |
| enc.goblin_camp | 2× goblin, goblin_archer | bis Goblins abziehen | Gefahr; Befehl aus der Kiste holen (schleichen, ablenken, verscheuchen); bei goblins.parley_* → abgezogen |
| enc.crypt_guardians | 2× skeleton | nach ruin.amulet_taken, nur in der Gruft | Flucht nach oben; Bannen/Weihwasser verschafft Zeit; nach undead.rite_done zur Ruhe |
| enc.ruin_night | 2× skeleton, skeleton_archer, skeleton_captain | 20–5 Uhr nach ruin.amulet_taken | Ritus an den Gebeinen (§5) → alle sinken zusammen → `done`, undead.ruin_cleared |
| enc.mine_rats | 2× rat | – | Gefahr gering |
| enc.mine_spiders | 2× spider_small, spider | – | Licht/Feuer hält sie fern; Netze blockieren die Seitenhöhle bis Feuer (Funkenflug, Funkenpulver, Fackel benutzen, Tiefling) |
| enc.mine_guards | goblin, goblin_archer | bis Goblins abziehen | Gefahr; Glocken-Falle alarmiert sie |
| enc.mine_warren | 2× goblin, goblin_archer | bis Goblins abziehen | Gefahr |
| enc.mine_boss | goblin_boss, worg, goblin | bis gelöst | **Unterhandlung** (Dialog dlg.krummzahn) beim Betreten der Halle; Erfolg → alle Goblin-Gruppen ziehen ab (goblins.parley_fled / _paid); Misserfolg → Krummzahn hetzt Worg und Goblin auf dich (Gefahr), erneut ansprechbar, wenn du zurückkommst |

`EncounterDef` erhält: `xp` (EP bei friedlicher Lösung), `resolvedBy?: ('scare'|'calm'|'ward'|'parley'|'rite')[]`,
`homeRadius` (Bereich des Baus/Lagers für Lösungen). Kampf-Felder (`onDefeat`, `music`, `killed`) entfallen bzw. werden umgedeutet:
`onDefeat` → `onResolve`.

### 4.3 Lösen von Gruppen (A meldet, R2-Funktion verbucht)
`resolveEncounter(state, id, how)` setzt `world.encounters[id] = { done: true, outcome: how, day }`, vergibt `xp`, führt `onResolve` aus.
Gruppen mit `done` erscheinen nicht mehr (Ausnahme: `respawnDays`).

---

## 5. Hürden ohne Würfel

### 5.1 Bedingungen (neu, ersetzen die D&D-Varianten)
`{ talent: TalentId }` · `{ stat: 'kraft'|'geschick'|'magie'; min: number }` · `{ class }` · `{ background }` · `{ level }` · `{ race }` (gibt es) ·
`{ encounterDone }` · `{ check: id, result? }` (Ergebnis einer Talent-Aktion) · `{ hasAbility: AbilityId }`. Entfallen: `alignment`, `proficient`, `ability`, `inCombat`.

### 5.2 Dialoge
`DialogCheck` entfällt. Talentoptionen = normale `DialogOption` mit `requires: [{ cond: {talent:'ueberreden'}, reason: 'Benötigt Talent: Überreden' }]`
(oder stat/class/race/background). Das Dialogsystem setzt automatisch ein **Etikett** vor den Text, abgeleitet aus der ersten Talent-/Wert-/Klassen-/
Volks-/Hintergrund-Bedingung (`requires` **und** `conditions`): „[Überreden]“, „[Kraft 3]“, „[Schurke]“, „[Zwerg]“, „[Soldat]“. Das Etikett wird
in `DialogViewUI.options[].tag` (neu) geliefert (D gestaltet es farbig), nicht in den Text geschrieben. Erfolg ist sicher; Lohn-EP über `giveXp`.
Talent-Optionen ohne Erfüllung bleiben **sichtbar, aber deaktiviert** mit Grund (Neugier auf andere Klassen!).
Effekte: `giveXp`, `heal`, `damage`, `resolveEncounter {encounter, how, xp?}`, `alertEncounter {encounter}` (Gruppe jagt dich sofort),
`addStatus` entfällt, `startCombat`/`giveInspiration` entfallen.

### 5.3 Welt-Aktionen (`SpecialDef.kind 'check'` → `action`)
```ts
interface WorldActionDef {
  id: string;                 // wird in world.checks als 'success' gespeichert
  prompt: string;             // „Felsbrocken wegschieben“
  /** Alternativen: eine erfüllte reicht (z. B. Kraft 4 ODER Steinkunde) */
  ways: { requires: Condition[]; label: string /* „[Kraft 4]“ */; text?: string }[];
  successText: string;
  /** Text, wenn kein Weg offensteht (nennt die Möglichkeiten) */
  blockedText: string;
  effects?: Effect[];
  when?: Condition[];
  hideAfterSuccess?: boolean;
  xp?: number;
}
```
Mehrere Wege → kleine Auswahl im Spiel (Integrator: `ui.confirm`). Beispiele (C2 stellt die Daten der W-Objekte um):
chk.farm_tracks: [faehrten] | [tiere] | [natur] → wolves.tracked · chk.cart_tracks: [faehrten] | [spuersinn] → goblins.tracked ·
chk.wolves_drive entfällt (Lösung über Fähigkeiten/Köder am Bau) – stattdessen „Wolfsbau beobachten“ ohne Hürde (Hinweistext, welche Wege es gibt) ·
chk.mine_beam: [Geschick 3] | Fähigkeit misty_step → Abkürzung (Teleport auf die andere Seite) · chk.mine_boulder: [Kraft 4] | [steinkunde] („lockeren Keilstein finden“) ·
chk.mine_loose_stones: [steinkunde] | [spuersinn] | [geschichte] · Spinnennetz-Sperre `mine.webs` (neu, kind 'check'): [Funkenflug/Drachenodem] | [Tiefling] | Gegenstand torch/spark_powder → Flag mine.webs_burned.

### 5.4 Schlösser
`LockDef = { key?: string; talent?: TalentId (Standard 'schloesser', zusätzlich Diebeswerkzeug im Rucksack ODER Talent genügt?) ; breakKraft?: number; tinker?: boolean }`
Regel: Schlüssel → offen. Talent `schloesser` **und** Diebeswerkzeug im Rucksack → offen (+15 EP). Kraft ≥ `breakKraft` → aufgebrochen (+15 EP).
Gnome (`tinker`) öffnen mechanische Schlösser mit Diebeswerkzeug auch ohne Talent, wenn `tinker: true`.
portal.mine: key mine_key, breakKraft 4 · mine.cage: key cage_key, breakKraft 5 · chest.mine_warren: breakKraft 3 · chest.mine_vault: breakKraft 5, tinker.

### 5.5 Fallen
`TrapDef = { id, name, area, pos, radius, kind, damage: number, onTrigger?: Effect[] }` – Entdecken: automatisch in 5 m, wenn Talent `fallen` oder
`spuersinn` oder Gnom (`tinker`) oder Zwerg im Stollen (`steinkunde`); sonst löst sie bei Betreten aus (Schaden; Glückspilz/Geschick ≥ 4 halbiert;
Glocke: alarmiert Gruppe). Entdeckte Fallen werden umgangen und können mit Talent `fallen` (+ Diebeswerkzeug) entschärft werden (+20 EP).

### 5.6 Verstecke
`hiddenDc` → `hidden: true`: gefunden in 6 m mit Talent `spuersinn`, Waldelf, im Stollen Zwerg; sonst nicht sichtbar (Hinweise in Dialogen/Texten).
Fährtensicht zeigt Verstecke ebenfalls.

---

## 6. Quests (C2 stellt um, IDs bleiben)
- **q_wolves**: find_den (Ort) → deal (Gruppe enc.wolves_den gelöst: vertrieben oder beruhigt) → return. Ausgänge `driven` (40 Gold, 200 EP), `calmed`
  (30 Gold, honey_cake ×3, 250 EP). Ida verkauft/schenkt Fleischköder; Hinweise im Dialog, welche Wege es gibt.
- **q_goblins**: find_camp → camp (goblin_orders aus der Lagerkiste) → mine (enc.mine_boss gelöst per Unterhandlung) → report.
  Ausgänge `parley` (Goblins ziehen ab: 80 Gold, 450 EP) und `paid` (Tribut gezahlt: 60 Gold, 400 EP). Krummzahn-Unterhandlung: Wege
  [einschuechtern], [ueberreden] + 30 Gold Tribut ODER 60 Gold ohne Talent,
  [taeuschen] („Die Armee des Grafen kommt“), [Kraft 5] (Armdrücken mit dem Boss – Goblin-Ehre), [Barde] (Spottlied), [Ork]/[Drachengeborene] (Respekt).
  Misserfolg gibt es nicht – fehlt alles, bleibt nur Gold oder Rückzug.
- **q_prisoner**: unverändert (Käfig per Schlüssel, Schlösser oder Kraft 5).
- **q_undead**: slay → **rite**: nachts an den Gebeinen `ruin.bones` mit sacred_oil (jede Figur; Skelette müssen dabei auf Abstand gehalten werden –
  Bannen/Weihwasser/Schutzsegen/Licht oder schleichen; der Ritus dauert 6 s, Unterbrechung durch Berührung) → alle Skelette sinken zusammen →
  `enc.ruin_night` done (`rite`), undead.rite_done. Stufe `slay` entfällt (oder wird zu „Erlebe die Untoten bei Nacht“ – Ort bei Nacht betreten).
- **q_ruin**: Gruft – nach dem Amulett erheben sich die Wächter: Flucht nach oben (Hinweis-Banner „Flieh!“).
- EP-Werte der alten Quests bleiben.

## 7. Oberfläche (U2)
Charaktergenerator: Volk (bestehend) → Aussehen (bestehend) → **Klasse** (Karten mit Bild/Symbol, Werte als Balken, Talente, Fähigkeiten-Vorschau)
→ **Hintergrund** (Talente, Merkmal) → (Menschen: Bonustalent) → Zusammenfassung „Dein Held“ (Werte, Leben, Talente, erste Fähigkeit).
Heldenbogen (Taste C): Kopf (Name, Volk, Klasse, Stufe, EP-Balken), Werte (Leben/Kraft/Geschick/Magie als Balken mit Erklärung),
Talente (Liste mit Herkunft und Nutzen), Fähigkeiten (Taste, Abklingzeit, Beschreibung), Ausrüstung/Schutz. Fähigkeitenleiste im HUD
(1–4, Abklingring, Tooltip), Gefahren-Anzeige (rote Vignette/Herzschlag kommt aus P/A; UI: kleiner Hinweis „Du wurdest bemerkt!“),
Schleichen-Symbol, Stufenaufstieg-Fenster (Wert wählen, neue Fähigkeit zeigen), Setup-Fenster für alte Spielstände (Klasse + Hintergrund).
Würfel-, Kampf- und Rast-Oberflächen entfallen.

## 8. Spielstand
Version 2: `character.hero: HeroState` statt `character.dnd`; `world.encounters[id] = { done, outcome?, day?, parleyDone? }`, `world.traps`
(`'spotted'|'disarmed'|'triggered'`), `world.unlocked`, `world.found`, `world.checks` (Erfolge von Talent-Aktionen). Migration v1 → v2: Klasse aus
Outfit geraten, `needsSetup: true`, EP aus erledigten Quests.
```ts
interface HeroState {
  classId: ClassId; background: string; bonusTalent?: TalentId;
  level: number; xp: number;
  /** Erhöhungen aus Stufenaufstiegen */
  statUps: Partial<Record<StatId, number>>;
  needsSetup?: boolean;
}
```

## 9. Vertragsänderungen (R2 setzt um, Integrator prüft)
`src/data/types.ts`: D&D-Abschnitt ersetzen durch StatId, TalentId, ClassId, AbilityId, ClassDef, BackgroundDef, RaceHeroDef, AbilityDef,
CreatureDef, EncounterDef (neu wie §4.2), TrapDef, LockDef, WorldActionDef; Condition/Effect wie §5; `DialogOption.check` entfernen;
`SpecialDef.check` → `action`; ItemDef: `weapon`/`armor`/`tool`/`magic` vereinfachen (Rüstung → `stats.armor` = Schutz 0–3, `tool` bleibt,
`magic` bleibt als Kennzeichnung); `ItemUse.healDice` → feste `hp`; `use.ability?: AbilityId | ItemAbilityId` für Weihwasser/Pulver/Köder/Rauchkugel.
`src/ui/api.ts` (Integrator): `NewCharacterHero`, `HeroSheetUI`, `LevelUpUI`, `AbilityBarUI`, HUD-Felder; Kampf-/Würfeltypen entfernt.

## 10. Tests
R2: Werte/Leben/Talente je Volk×Klasse×Hintergrund, Bedingungen, Dialog-Etiketten, Welt-Aktionen, Schlösser, Fallen, Gruppen lösen, EP/Stufen,
Migration, Speichern/Laden. C2: Integrität + Durchspielen aller Quests auf mehreren friedlichen Wegen (mit passenden Figuren).
A: Verhaltensautomaten rein testbar (ohne three), Entdeckung, Verfolgung, Verscheuchen/Beruhigen/Bannen, Heimkehr, Schaden mit Schutz.
