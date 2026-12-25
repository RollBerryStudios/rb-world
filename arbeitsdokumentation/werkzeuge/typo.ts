// Typografie-Lint über alle Texte (Zeichenketten mit Leerzeichen und Buchstaben) in src/data, src/ui, src/game.ts, src/systems
import ts from '../proj/rollberry-world/node_modules/typescript';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = process.argv[2];
const files: string[] = [];
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.ts$/.test(f)) files.push(p); } };
for (const d of ['src/data', 'src/ui', 'src/systems', 'src/rules']) walk(join(ROOT, d));
files.push(join(ROOT, 'src/game.ts'));
const RULES: [string, RegExp][] = [
  ['gerade Anführungszeichen', /"/],
  ['gerader Apostroph', /[A-Za-zäöüß]'[a-zäöü]/],
  ['drei Punkte statt …', /\.\.\./],
  ['doppeltes Leerzeichen', /\S  +\S/],
  ['Leerzeichen vor Satzzeichen', /[A-Za-zäöüß] [,.;:!?](\s|$)/],
  ['fehlendes Leerzeichen nach Satzzeichen', /[a-zäöüß][,;:!?][A-Za-zÄÖÜäöü]/],
  ['fehlendes Leerzeichen nach Punkt', /[a-zäöüß]{3}\.[A-ZÄÖÜ][a-zäöü]/],
  ['Bindestrich statt Gedankenstrich', /\s-\s/],
  ['doppeltes Satzzeichen', /!!|\?\?|,,|\.\.(?!\.)|;;/],
  ['Leerzeichen am Anfang/Ende', /^\s|\s$/],
  ['alte Rechtschreibung daß/muß', /\b(daß|muß|mußt|läßt|Kuß|Schluß|bißchen)\b/],
  ['Anführung unten ohne Schluss', /„[^“”]*$/],
  ['Schlusszeichen ohne Anfang', /^[^„]*“/],
  ['Leerzeichen nach „ / vor “', /„\s|\s“/],
  ['Klammer mit Leerzeichen', /\(\s|\s\)/],
  ['Großes Du mitten im Satz', /[a-zäöüß,] (Du|Dich|Dir|Dein|Deine|Deinen|Deinem|Deiner|Ihr|Euch|Euer)\b(?! (Gnaden))/],
  ['Tippfehler-Kandidat', /\b(villeicht|nähmlich|wiederrum|Standart|garnicht|desweiteren|vorraus|Vorraus|wärend|entgültig|seperat|Rythmus|agressiv|wiederspr|Wiederspr|ebend|einzigst|zumindestens|nichtmal|aufjedenfall|sodas\b|ersteinmal|ausversehen|villt)\b/],
  ['Leerzeichen vor …am Wortende?', /\w…\w/],
];
let n = 0; let total = 0;
const seen = new Set<string>();
for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const t = node.text;
      // nur Fließtext: enthält Leerzeichen und Kleinbuchstaben, keine Farb-/Pfad-/Kennungen
      if (/[a-zäöü] [A-Za-zäöüÄÖÜ„(]/.test(t) && !/^[a-z_.\-/0-9 ]+$/.test(t) && !/^(#|rgba?\(|M\d|translate|url\()/.test(t) && !/[{};=]\s*$|=>|\bconst\b|px\b|rgba\(|\bvar\(--|font-|<\/?[a-z]+/.test(t)) {
        total++;
        for (const [name, re] of RULES) {
          if (re.test(t)) {
            const key = name + '|' + t;
            if (seen.has(key)) continue;
            seen.add(key);
            const { line } = src.getLineAndCharacterOfPosition(node.getStart());
            const m = re.exec(t)!;
            console.log(`${file.replace(ROOT + '/', '')}:${line + 1} [${name}] …${t.slice(Math.max(0, m.index - 30), m.index + 40)}…`);
            n++;
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
}
console.log("Befunde", n, "geprüfte Texte", total);
