import { NPCS } from '../proj/rollberry-world/src/data/npcs';
for (const id of ['thorwall','milo','pelaios','tibba','yaevis','lionora','allanon']) {
  const n = NPCS.find((x) => x.id === id)!;
  console.log(id.padEnd(9), n.schedule.filter((e) => !e.when).map((e) => `${Math.floor(e.at/60)}:${String(Math.round(e.at%60)).padStart(2,'0')} ${e.node}${e.wander ? '+'+e.wander.join('/') : ''}`).join(' | '));
}
