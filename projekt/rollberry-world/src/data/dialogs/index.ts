import type { DialogDef } from '../types';
import { dialog as berthold } from './berthold';
import { dialog as rosa } from './rosa';
import { dialog as oswin } from './oswin';
import { dialog as thorgrim } from './thorgrim';
import { dialog as brakka } from './brakka';
import { dialog as mirella } from './mirella';
import { dialog as elinor } from './elinor';
import { dialog as aldric } from './aldric';
import { dialog as tilda } from './tilda';
import { dialog as wendel } from './wendel';
import { dialog as ida } from './ida';
import { dialog as pip } from './pip';
import { dialog as vex } from './vex';
import { dialog as rhogar } from './rhogar';
import { dialog as jasper } from './jasper';
import { dialog as marek } from './marek';
import { dialog as allanon } from './allanon';
import { dialog as alma } from './alma';
import { dialog as lionora } from './lionora';
import { dialog as milo } from './milo';
import { dialog as pelaios } from './pelaios';
import { dialog as thorwall } from './thorwall';
import { dialog as tibba } from './tibba';
import { dialog as yaevis } from './yaevis';
import { dialog as brakk } from './brakk';
import { dialog as gundula } from './gundula';
import { dialog as hilde } from './hilde';
import { dialog as ilvara } from './ilvara';
import { dialog as ruprecht } from './ruprecht';
import { dialog as tillCaptive } from './till_captive';
import { dialog as till } from './till';
import { dialog as krummzahn } from './krummzahn';

/**
 * Alle Dialoge (ein Dialog pro NPC, ID `dlg.<npcId>`), in der Reihenfolge von src/data/npcs.ts,
 * danach Unterhandlungen ohne NPC-Eintrag (Sprecher aus `EncounterDef.parley`).
 */
export const DIALOGS: DialogDef[] = [
  berthold,
  rosa,
  oswin,
  thorgrim,
  brakka,
  mirella,
  elinor,
  aldric,
  tilda,
  wendel,
  ida,
  pip,
  vex,
  rhogar,
  jasper,
  marek,
  allanon,
  alma,
  lionora,
  milo,
  pelaios,
  thorwall,
  tibba,
  yaevis,
  brakk,
  gundula,
  hilde,
  ilvara,
  ruprecht,
  tillCaptive,
  till,
  // ── Unterhandlungen (kein NPC) ──
  krummzahn,
];

/** Dialoge, die zu keinem NPC gehören, sondern über `EncounterDef.parley.dialog` gestartet werden */
export const PARLEY_DIALOG_IDS: readonly string[] = [krummzahn.id];

export const DIALOG_MAP: Record<string, DialogDef> = Object.fromEntries(DIALOGS.map((d) => [d.id, d]));
