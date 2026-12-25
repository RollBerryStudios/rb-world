// 2.24: Tiefere Gesprächsknoten (nicht Begrüßung/Rückfrage): Sätze, die einen Ort, eine Tätigkeit oder etwas Sichtbares
// voraussetzen, obwohl weder die Textvariante noch alle Wege dorthin an einem Ort hängen.
async function main() {
const P = process.argv[2];
const { DIALOGS } = await import(P + '/src/data/dialogs');
const { NPC_MAP } = await import(P + '/src/data/npcs');
const FIXED = new Set(['berthold', 'ida', 'ilvara', 'till_captive', 'gundula', 'marek']);
const CUES = /\bhier (drüben|vorn|hinten|oben|unten|auf|an|in|im|am|neben|steht|liegt|hängt)|\bda (drüben|vorn|hinten|oben) |Setz dich|Komm (rein|her|mit|näher)|Tritt (ein|näher)|Sieh (dir|mal|her|hin)|Schau (dir|mal|her|hin)|Siehst du (den|die|das|dort|da)|Hörst du|Riechst du|Fass (ruhig|mal)|\b(zeigt|deutet|weist|nickt) (auf|zu|in Richtung|hinüber|zum|zur|nach)|\b(legt|stellt|hängt|wirft|schiebt|schlägt|taucht|zieht|hebt|greift|nimmt|rührt|wischt|klopft|streicht|dreht|setzt) (den|die|das|einen|eine|ein|nach|in|mit|sich)|\((am|an der|an dem|auf dem|auf der|im|in der|hinter|vor dem|vor der|neben|über dem|unter der) /;
const variants = (n: any) => (typeof n.text === 'string' ? [{ when: '[]', text: n.text }] : n.text.map((v: any) => ({ when: JSON.stringify(v.when ?? []), text: v.text })));
let total = 0, flagged = 0;
for (const d of DIALOGS) {
  if (d.id.startsWith('test_') || !NPC_MAP[d.npc] || FIXED.has(d.npc)) continue;
  const greeting = new Set([...d.entries.map((e: any) => e.node), ...Object.keys(d.nodes).filter((k) => /^hub/.test(k))]);
  // „verortet“: Jeder Weg vom Einstieg in den Knoten führt über eine Bedingung mit Ort oder Anwesenden
  const placedCond = (w: string) => w.includes('"npcAt"') || w.includes('"withNpcs"');
  const edges: { from: string; to: string; placed: boolean; text: string }[] = [];
  for (const [id, n] of Object.entries<any>(d.nodes)) {
    for (const o of n.options ?? []) if (o.goto && o.goto !== 'end') edges.push({ from: id, to: o.goto, placed: placedCond(JSON.stringify(o.conditions ?? [])), text: o.text });
  }
  const unplaced = new Set<string>();
  for (const e of d.entries as any[]) if (!placedCond(JSON.stringify(e.when ?? []))) unplaced.add(e.node);
  for (let changed = true; changed; ) {
    changed = false;
    for (const e of edges) if (unplaced.has(e.from) && !e.placed && !unplaced.has(e.to)) { unplaced.add(e.to); changed = true; }
  }
  for (const [id, n] of Object.entries<any>(d.nodes)) {
    if (greeting.has(id)) continue;
    const allPlaced = !unplaced.has(id);
    const via = edges.filter((e) => e.to === id && unplaced.has(e.from) && !e.placed).map((e) => e.text.slice(0, 60))[0] ?? '';
    for (const v of variants(n)) {
      total++;
      if (v.when.includes('"npcAt"') || allPlaced) continue;
      if (process.argv[3] === 'stage') {
        const dirs = v.text.match(/\([^()]*\)/g) ?? [];
        const obj = v.text.replace(/\([^()]*\)/g, '').match(/[^.!?…]*\b(am Amboss|an der Esse|am Herd|am Feuer|ans Feuer|am Webstuhl|auf der Bank|am Tresen|an der Theke|hinter (der Theke|dem Tresen)|im Regal|aus dem Regal|auf dem Tisch|vom Haken|aus dem Kessel|unter dem Tresen|aus der Truhe|Schublade|vom Brett|aus dem Fass|vom Stapel|vom Wagen|aus dem Korb|meinem Stand|am Stand|an meinem|auf meinem|in meinem|da hinten|dort drüben|nebenan|draußen vor|gleich hier|bei mir hier)\b[^.!?…]*[.!?…]/g) ?? [];
        for (const x of [...dirs, ...obj]) { flagged++; console.log(`${d.npc} ${id}: ${x.replace(/\s+/g, ' ').trim().slice(0, 200)}`); }
        continue;
      }
      const m = v.text.match(CUES);
      if (!m) continue;
      flagged++;
      console.log(`${d.npc} ${id} ‹${via}›: [${m[0]}] ${v.text.replace(/\s+/g, ' ').slice(0, 250)}`);
    }
  }
}
console.log(`geprüft ${total} Texte, auffällig ${flagged}`);
}
main();
