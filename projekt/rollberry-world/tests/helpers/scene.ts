import { NPC_MAP } from '../../src/data/npcs';
import { setDialogScene } from '../../src/systems/conditions';

/**
 * Gesprächsort für Tests, die Aufträge über die echten Dialoge durchspielen: Die Figur steht an ihrem Arbeitsplatz.
 * Seit Version 2.24 hängt am Ort, was den Ort braucht (Thorgrim schmiedet am Amboss, Rosa kocht am Herd) – ohne Ort
 * (`null`, wie unterwegs) gibt es dort nur die Auskunft, wohin man kommen soll.
 */
const WORKPLACE: Record<string, string> = { mirella: 'herbal.cauldron', tilda: 'market.stall1', berthold: 'tavern.counter' };

export function workplace(npcId: string): string | null {
  if (WORKPLACE[npcId]) return WORKPLACE[npcId];
  const def = NPC_MAP[npcId];
  const first = def?.schedule
    .filter((e) => !e.when)
    .sort((a, b) => a.at - b.at)
    .find((e) => e.activity !== 'sleep' && !e.node.startsWith('home.'));
  return first?.node ?? null;
}

/** vor `startDialog` aufrufen: stellt die Figur an ihren Arbeitsplatz */
export function atWork(npcOrDialogId: string): void {
  const id = npcOrDialogId.replace(/^dlg\./, '');
  const place = workplace(id);
  setDialogScene(place ? { place } : null);
}
