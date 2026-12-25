/**
 * Ganze Sätze bis zu einer Zeichengrenze (Version 2.24). Einblendungen zeigen einen Tagebucheintrag an – bisher nach
 * 217 Zeichen mitten im Wort abgeschnitten und dann noch einmal nach drei Zeilen. Beim allerersten Eintrag fiel so
 * genau der Satz weg, der Tagebuch und Karte erklärt.
 *
 * Regeln: mindestens der erste Satz, auch wenn er länger ist als die Grenze; nie mitten im Satz enden; ein Nachsatz
 * hinter wörtlicher Rede („…“, sagt er.) gehört zu seinem Satz.
 */
export function wholeSentences(text: string, max = 250): string {
  const raw = text.trim();
  if (raw.length <= max) return raw;
  const parts = raw.match(/[^.!?…]*[.!?…]+[“”"’')\]]*\s*/g);
  if (!parts) return raw;
  // Rest ohne Satzzeichen am Ende mitnehmen
  const used = parts.join('').length;
  if (used < raw.length) parts.push(raw.slice(used));
  // Nachsätze („, sagt er.“ / „– und blieb.“) an den vorigen Teil hängen
  const sentences: string[] = [];
  for (const p of parts) {
    if (sentences.length && /^[,;:–a-zäöüß(]/.test(p.trimStart())) sentences[sentences.length - 1] += p;
    else sentences.push(p);
  }
  let out = '';
  for (const s of sentences) {
    if (out && (out + s).trimEnd().length > max) break;
    out += s;
  }
  return out.trimEnd();
}

/** Anzeigedauer einer Einblendung in Millisekunden: genug Zeit zum Lesen (etwa 17 Zeichen je Sekunde), 5 bis 13 s */
export function readingTime(text: string, base = 2500): number {
  return Math.round(Math.min(13000, Math.max(5000, base + text.length * 45)));
}
