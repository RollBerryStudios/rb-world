// Antworten der zweiten Ebene (Knoten, die vom ersten Gespräch aus erreichbar sind) – zum Gegenlesen auf Voraussetzungen
import { DIALOGS } from '../proj/rollberry-world/src/data/dialogs';
import { NPC_MAP } from '../proj/rollberry-world/src/data/npcs';
const only = process.argv.slice(2);
const COMPANY = ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon'];
const short = (w: unknown) => JSON.stringify(w ?? []).replace(/"/g, '').replace(/dlg\.[a-z_]+\./g, '~').slice(0, 70);
for (const d of DIALOGS) {
  if (!NPC_MAP[d.npc] || COMPANY.includes(d.npc)) continue;
  if (only.length && !only.includes(d.npc)) continue;
  console.log(`\n##### ${d.npc}`);
  const seen = new Set<string>();
  for (const [id, n] of Object.entries(d.nodes)) {
    for (const o of n.options ?? []) {
      const key = o.text;
      if (seen.has(key)) continue;
      seen.add(key);
      const cond = o.conditions?.length ? ' ' + short(o.conditions) : '';
      if (/^(Etwas anderes|Zurück|Danke|Ich muss|Bis |Mach.s gut|Vielleicht später|Nicht jetzt)/.test(o.text)) continue;
      console.log(`  ${id.padEnd(16)} ${o.text}${cond}`);
    }
  }
}
