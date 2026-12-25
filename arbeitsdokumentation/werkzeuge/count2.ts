import { BARKS } from '../proj/rollberry-world/src/data/barks';
console.log('gebunden', BARKS.filter((b) => b.at || b.hour || b.walking !== undefined).length, 'gesamt', BARKS.length);
