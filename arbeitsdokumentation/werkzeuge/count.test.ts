import { test } from 'vitest';
test('count', async () => {
  const R = '<ARBEITSORDNER>/proj/rollberry-world/src/data/';
  const out: Record<string, unknown> = {};
  for (const [k, f] of [['items', 'items'], ['quests', 'quests'], ['npcs', 'npcs'], ['barks', 'barks'], ['merchants', 'merchants'], ['dialogs', 'dialogs/index'], ['world', 'world/index']] as const) {
    const m: any = await import(R + f);
    out[k] = Object.fromEntries(Object.entries(m).map(([n, v]: any) => [n, Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : typeof v]));
  }
  console.log(JSON.stringify(out, null, 1));
});
