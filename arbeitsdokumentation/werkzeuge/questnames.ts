import { QUESTS } from '../proj/rollberry-world/src/data/quests';
for (const q of QUESTS as any[]) console.log(q.id, '|', q.name ?? q.title, '|', String(q.summary ?? q.description ?? '').slice(0, 150), '| Enden:', Object.keys(q.endings ?? {}).join(','));
