/**
 * Stimmungen von Sprechzeilen: Farbe, Anzeige und Ableitung aus dem Text (rein, ohne three.js).
 * Annotierte Stimmungen (`DialogNode.mood`, `TextVariant.mood`) haben immer Vorrang; nur wenn nichts annotiert ist,
 * wird die Stimmung heuristisch aus dem Text geschätzt (Ausrufe, Fragen, Auslassungen, Schlüsselwörter, Regieanweisungen).
 */
import type { DialogDef, DialogMood, DialogNode } from '../../data/types';

export type Mood = DialogMood;

export const MOODS: readonly Mood[] = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'thinking', 'worried', 'smug'];

/** Farbe und deutsches Wort je Stimmung (Namensschild, Verlauf) */
export const MOOD_STYLE: Record<Mood, { color: string; label: string }> = {
  neutral: { color: '#d2b47a', label: 'gelassen' },
  happy: { color: '#f2c447', label: 'heiter' },
  sad: { color: '#6f95cc', label: 'betrübt' },
  angry: { color: '#dc5a3e', label: 'aufgebracht' },
  surprised: { color: '#4ec2c4', label: 'überrascht' },
  thinking: { color: '#9284dc', label: 'nachdenklich' },
  worried: { color: '#b884c8', label: 'besorgt' },
  smug: { color: '#e27ca4', label: 'verschmitzt' },
};

export function isMood(x: unknown): x is Mood {
  return typeof x === 'string' && (MOODS as readonly string[]).includes(x);
}

// ───────────────────────────── Heuristik ─────────────────────────────

type Cue = [RegExp, number];

/** Muster am Wortanfang (auch vor Umlauten, daher keine Wortgrenze per Rückstrich-b) */
function cue(src: string, w: number): Cue {
  return [new RegExp(`(?:^|[^\\p{L}])(?:${src})`, 'iu'), w];
}

/** Schlüsselwörter (Wortanfänge, ohne Groß-/Kleinschreibung) mit Gewicht je Stimmung */
const RAW: Record<Exclude<Mood, 'neutral'>, [string, number][]> = {
  happy: [
    ['(danke|dank dir|vielen dank|habt dank)', 1.6],
    ['(wunderbar|herrlich|großartig|prächtig|prima|fantastisch|hervorragend|famos|wundervoll|köstlich|bravo)', 2],
    ['(freut|freue|freude|froh|glücklich|erleichtert|willkommen|schön, dich|wie schön|gut gemacht|gut so)', 1.6],
    ['(ha(ha)+|he(he)+|hihi|juhu|hurra)', 2.4],
    ['(liebste[nr]?|mein liebster|mein freund|meine freundin|stammgast|legende|held(in)?\\b)', 1],
    ['(lacht|lächelt|strahlt|grinst breit|kichert)', 2.6],
    ['(segen|gesegnet|morgenlicht sei mit)', 0.8],
  ],
  sad: [
    ['(leider|traurig|trauer|kummer|vermiss|verloren|verlust|tot\\b|tote[nr]?\\b|gestorben|starb|weint|tränen|seufz|einsam|grab\\b|nie wieder|fehlt mir|bedauer|schade)', 1.8],
    ['(schwer ums herz|das herz bricht|armer|arme\\b|ach je|ach,)', 1.6],
    ['(senkt den blick|schluckt|wischt sich (die |eine )?(träne|tränen|augen))', 2.4],
  ],
  angry: [
    ['(verschwinde|raus hier|hau ab|wage es|wagst du|unverschämt|frechheit|schande|lügner|dieb\\b|betrüger|betrogen|verrat|verräter)', 2.6],
    ['(verflucht|verdammt|zum henker|beim donner|zornig|wütend|wut\\b|ärger|zorn)', 1.8],
    ['(genug!|schweig|halt den mund|in den rücken|preise für dich)', 2.2],
    ['(knurrt|faucht|ballt die faust|funkelt|schnaubt)', 2.6],
  ],
  surprised: [
    ['(was\\?!|wie bitte|wirklich\\?|tatsächlich\\?|ernsthaft\\?|unglaublich|kaum zu glauben|nicht zu fassen|donnerwetter|potz|bei allen|bei den göttern|beim morgenlicht|heilige[rs]?\\b|meine güte|du meine güte|ach du)', 2.2],
    ['(oh|oha|huch|ah)!', 1.6],
    ['(staunt|reißt die augen auf|zuckt zusammen|stutzt)', 2.6],
  ],
  thinking: [
    ['(hm+|hmm+|nun ja|nun,|tja|also,|naja)', 1.6],
    ['(überleg|vielleicht|möglicherweise|womöglich|frage mich|seltsam|merkwürdig|rätsel|gerücht|angeblich|wer weiß|soweit ich|wenn ich mich recht|lass mich|denk(e)? nach|sonderbar|eigenartig)', 1.3],
    ['(kratzt sich|reibt sich das kinn|runzelt die stirn|grübelt|blättert)', 2.4],
  ],
  worried: [
    ['(sorge|sorgen|fürcht|furcht|angst|gefahr|gefährlich|unheimlich|bedroh|beunruhig|verschwunden|vermisst|hilfe|pass auf|sei vorsichtig|vorsicht|hoffentlich|ich bitte dich|bitte,|nicht mehr sicher)', 1.6],
    ['(wölfe|wolf\\b|goblins?|untote|skelett|spinnen|fluch|verflucht|nachts|dunkelheit|schatten)', 0.6],
    ['(zittert|blickt sich um|flüstert|nervös|knetet)', 2.4],
  ],
  smug: [
    ['(natürlich|selbstverständlich|wie erwartet|ich wusste es|hab ich doch gesagt|hab ich\'s nicht gesagt|keine sorge, ich)', 1.2],
    ['(hah|pah|tz+)\\b', 1.8],
    ['(kleiner\\b|kleine\\b|mein lieber|meine liebe|schätzchen|wenn du wüsstest|nicht wahr\\?|zwinkert|grinst|schmunzelt|feixt|verschmitzt)', 1.8],
    ['(für den richtigen preis|ein kleines geschäft|unter uns|geheimnis)', 1.2],
  ],
};

const CUES = Object.fromEntries(Object.entries(RAW).map(([k, list]) => [k, list.map(([src, w]) => cue(src, w))])) as Record<Exclude<Mood, 'neutral'>, Cue[]>;

/**
 * Schätzt die Stimmung einer Sprechzeile aus ihrem Text.
 * Zeichen: „!“ verstärkt Freude/Zorn/Überraschung, „?!“ Überraschung, „…“ Nachdenken/Sorge, viele Fragen Nachdenken.
 * Regieanweisungen in *Sternchen* oder (Klammern) zählen doppelt.
 */
export function inferMood(text: string): Mood {
  if (!text) return 'neutral';
  const t = text.replace(/\s+/g, ' ').trim();
  const score: Record<Mood, number> = { neutral: 1.1, happy: 0, sad: 0, angry: 0, surprised: 0, thinking: 0, worried: 0, smug: 0 };
  const stage = (t.match(/\*[^*]{2,60}\*|\([^)]{2,60}\)/g) ?? []).join(' ');
  for (const mood of Object.keys(CUES) as (keyof typeof CUES)[]) {
    for (const [re, w] of CUES[mood]) {
      if (re.test(t)) score[mood] += w;
      if (stage && re.test(stage)) score[mood] += w;
    }
  }
  const sentences = t.split(/(?<=[.!?…])\s+/).filter((s) => s.length > 0);
  const n = Math.max(1, sentences.length);
  const excl = (t.match(/!/g) ?? []).length;
  const quest = (t.match(/\?/g) ?? []).length;
  const ellipsis = (t.match(/…|\.\.\./g) ?? []).length;
  const interrobang = (t.match(/\?!|!\?/g) ?? []).length;
  const first = sentences[0] ?? '';
  if (interrobang) score.surprised += 1.6 * interrobang;
  if (excl) {
    const k = Math.min(3, excl) / Math.sqrt(n);
    // Ausrufe verstärken die bereits erkannte Richtung, sonst leichte Freude
    if (score.angry >= Math.max(score.happy, 1)) score.angry += 0.9 * k;
    else if (score.surprised > 0 || /^(oh|ah|was|wie|bei)\b/i.test(first)) score.surprised += 0.9 * k;
    else score.happy += 0.7 * k;
  }
  if (quest >= 2 && quest / n >= 0.5) score.thinking += 0.6;
  if (ellipsis) {
    score.thinking += 0.5 * Math.min(2, ellipsis);
    score.worried += 0.3 * Math.min(2, ellipsis);
  }
  // Großbuchstaben-Rufe („HALT!“)
  if (/\b[A-ZÄÖÜ]{4,}\b/.test(t)) score.angry += 0.8;
  let best: Mood = 'neutral';
  for (const m of MOODS) if (score[m] > score[best] + 1e-6) best = m;
  return best;
}

// ───────────────────────────── Annotationen ─────────────────────────────

/** Platzhalter-Text einer Variante → Prüfmuster für den formatierten Text */
function variantPattern(raw: string): RegExp {
  const parts = raw.split(/\{(?:player|race|npc|gold)\}/g).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp('^' + parts.join('[\\s\\S]*?') + '$');
}

/**
 * Stimmung eines Dialogknotens für den tatsächlich angezeigten Text:
 * passende Variante mit `mood` → `DialogNode.mood` → Heuristik aus dem Text.
 */
export function moodForNode(node: DialogNode | undefined, shownText: string, fallback?: Mood): Mood {
  if (node) {
    if (Array.isArray(node.text)) {
      const shown = shownText.trim();
      const v = node.text.find((x) => variantPattern(x.text.trim()).test(shown));
      if (v?.mood) return v.mood;
    }
    if (node.mood) return node.mood;
  }
  // `fallback`: Gespräche mit festgelegter Stimmung (DialogDef.plainMood) schätzen nicht aus dem Text
  return fallback ?? inferMood(shownText);
}

/** Wie moodForNode, aber über Dialog- und Knoten-ID */
export function moodForDialog(def: DialogDef | undefined, nodeId: string, shownText: string): Mood {
  return moodForNode(def?.nodes[nodeId], shownText, def?.plainMood ? 'neutral' : undefined);
}
