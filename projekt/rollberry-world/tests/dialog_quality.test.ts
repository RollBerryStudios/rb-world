import { describe, expect, it } from 'vitest';
import { DIALOGS } from '../src/data/dialogs';
import { CLASS_MAP } from '../src/data/hero/classes';
import { NPC_MAP } from '../src/data/npcs';
import { defaultAppearance, raceLabel } from '../src/data/races';
import type { Condition, DialogDef, DialogNode, DialogOption } from '../src/data/types';
import { heroSheet } from '../src/rules/hero';
import { evalAll, setDialogScene, setFlag } from '../src/systems/conditions';
import { chooseOption, startDialog, type DialogServices } from '../src/systems/dialog';
import { createNewGame } from '../src/systems/newgame';

/**
 * Strenge Prüfung der Gespräche (Version 2.23). Anlass: Begrüßungen setzten Handlungen der Spielfigur voraus
 * („fass mal mit an … danke“), Figuren antworteten auf Antworten, die niemand gegeben hatte, in Szenen mit mehreren
 * stand der falsche Name auf dem Schild, und Szenen liefen, obwohl die Beteiligten nicht da waren.
 *
 * Regeln:
 *  R1 Regieanweisungen (in Klammern) beschreiben die Figur, nie die Spielfigur als Handelnde.
 *  R2 Niemand reagiert auf eine Antwort, die die Spielfigur nicht gegeben hat („…? … Gut.“).
 *  R3 Begrüßungen behaupten nichts über Weg und Herkunft der Spielfigur und setzen kein Mittun voraus.
 *  R4 Im ersten Gespräch nennt die Figur ihren Namen.
 *  R5 Ein Knoten, ein Sprecher: Wer spricht, steht im Feld `speaker`, nicht als „NAME (…):“ im Text.
 *  R6 Szenen mit mehreren Sprechern beginnen nur, wenn alle Sprecher beim Gesprächspartner stehen (`withNpcs`).
 *  R7 Begrüßungen der Gefährten hängen am Ort (`npcAt`), nicht an der Uhrzeit.
 *  R8 Der Text passt ohne Blättern in das Gesprächsfeld.
 *  R9 Das erste Gespräch überfordert nicht: höchstens acht Antworten.
 *  R10 Im ersten Gespräch nennt keine Antwort eine Person, die die Spielfigur noch nicht kennt.
 */
const REAL = DIALOGS.filter((d) => !d.id.startsWith('test_'));
const COMPANY = ['yaevis', 'tibba', 'thorwall', 'pelaios', 'milo', 'lionora', 'allanon'];
const texts = (n: DialogNode): string[] => (typeof n.text === 'string' ? [n.text] : n.text.map((v) => v.text));
const allTexts = (d: DialogDef): { node: string; text: string }[] => Object.entries(d.nodes).flatMap(([id, n]) => texts(n).map((text) => ({ node: `${d.id}.${id}`, text })));
const stage = (t: string): string[] => t.match(/\([^()]*\)/g) ?? [];
/** Knoten, mit denen ein Gespräch beginnen kann */
const entryNodes = (d: DialogDef): string[] => [...new Set(d.entries.map((e) => e.node))];
/** Einstiegsknoten des ersten Gesprächs (Bedingung auf `met.<npc>`), sonst der erste Einstieg */
const firstNodes = (d: DialogDef): string[] => {
  const first = d.entries.filter((e) => JSON.stringify(e.when ?? []).includes(`"notFlag":"met.${d.npc}"`)).map((e) => e.node);
  return first.length ? first : [];
};

describe('Gespräche: nichts wird vorausgesetzt', () => {
  it('R1 Regieanweisungen machen die Spielfigur nicht zur Handelnden', () => {
    const bad: string[] = [];
    for (const d of REAL) {
      for (const { node, text } of allTexts(d)) {
        for (const s of stage(text)) if (/\b(du|euch|gemeinsam)\b/i.test(s) || /\bihr (beide|zwei|hebt|tragt|legt|geht|setzt)\b/i.test(s)) bad.push(`${node}: ${s}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('R2 niemand reagiert auf eine Antwort, die nicht gegeben wurde', () => {
    const bad: string[] = [];
    // Geprüft bei den Gefährten, wo das Stilmittel („Wer hält oben? … Ein Pflock. Gut.“) Antworten der Spielfigur
    // vorwegnahm. Die älteren Gespräche nutzen „? …“ nur als Echo auf die eben gewählte Antwort („Ein Pfand? … Hm.“).
    for (const d of REAL.filter((x) => COMPANY.includes(x.npc))) for (const { node, text } of allTexts(d)) if (/\? … /.test(text)) bad.push(`${node}: ${text.slice(Math.max(0, text.indexOf('? … ') - 50), text.indexOf('? … ') + 40)}`);
    expect(bad).toEqual([]);
  });

  it('R3 Begrüßungen behaupten nichts über Weg, Herkunft oder Mittun der Spielfigur', () => {
    const FORBIDDEN = [/\bDu kommst (gerade |eben )?(von|vom|aus)\b/, /\bDu bist (über|durch|von|aus)\b[^.?!]*gekommen/, /\bfass mal mit an\b/i, /\bHalt kurz\b/, /… Danke\./, /\bRück ein Stück\b/, /\bKomm einen Schritt\b/, /\bDu stehst mir\b/];
    const bad: string[] = [];
    for (const d of REAL) {
      for (const id of entryNodes(d)) for (const t of texts(d.nodes[id])) for (const re of FORBIDDEN) if (re.test(t)) bad.push(`${d.id}.${id}: ${re.source}`);
    }
    expect(bad).toEqual([]);
  });

  it('R4 im ersten Gespräch nennt die Figur ihren Namen', () => {
    const bad: string[] = [];
    for (const d of REAL) {
      const npc = NPC_MAP[d.npc];
      // Till lernt man im Käfig kennen (eigenes Gespräch `till_captive`); `dlg.till` ist das Wiedersehen
      if (!npc || d.id === 'dlg.till') continue;
      const first = npc.name.split(' ')[0];
      for (const id of firstNodes(d)) for (const t of texts(d.nodes[id])) if (!t.includes(first)) bad.push(`${d.id}.${id}: „${t.slice(0, 60)}…“ nennt ${first} nicht`);
    }
    expect(bad).toEqual([]);
  });
});

describe('Gespräche: wer spricht, ist da und steht auf dem Schild', () => {
  it('R5 kein Sprecherwechsel im Text – dafür gibt es `speaker` am Knoten', () => {
    const bad: string[] = [];
    for (const d of REAL) {
      for (const { node, text } of allTexts(d)) if (/(^|[ –])[A-ZÄÖÜ]{3,} \(/.test(text)) bad.push(node);
      for (const [id, n] of Object.entries(d.nodes)) if (n.speaker && !NPC_MAP[n.speaker]) bad.push(`${d.id}.${id}: unbekannter Sprecher ${n.speaker}`);
    }
    expect(bad).toEqual([]);
  });

  it('R6 Szenen mit mehreren Sprechern beginnen nur, wenn alle Sprecher anwesend sind', () => {
    const bad: string[] = [];
    for (const d of REAL) {
      /** alle fremden Sprecher, die von diesem Knoten aus ohne Rückkehr zur Themenliste zu Wort kommen */
      const speakersFrom = (start: string): Set<string> => {
        const out = new Set<string>();
        const seen = new Set<string>();
        const walk = (id: string): void => {
          const n = d.nodes[id];
          if (!n || seen.has(id)) return;
          seen.add(id);
          if (n.speaker && n.speaker !== d.npc) out.add(n.speaker);
          for (const o of n.options) if (o.goto && o.goto !== 'hub' && o.goto !== 'end' && o.goto !== 'start') walk(o.goto);
        };
        walk(start);
        return out;
      };
      const scene = new Set(Object.entries(d.nodes).filter(([, n]) => n.speaker && n.speaker !== d.npc).map(([id]) => id));
      // Auftakt einer Szene: ein Knoten des Gesprächspartners, den man nur über eine Antwort mit `withNpcs` erreicht
      const into = (id: string): DialogOption[] => Object.values(d.nodes).flatMap((n) => n.options).filter((o) => o.goto === id);
      for (const id of Object.keys(d.nodes)) {
        const ways = into(id);
        if (ways.length && ways.every((o) => JSON.stringify(o.conditions ?? []).includes('"withNpcs"'))) scene.add(id);
      }
      for (const [id, n] of Object.entries(d.nodes)) {
        if (scene.has(id)) continue; // innerhalb der Szene selbst
        for (const o of n.options) {
          if (!o.goto || ['hub', 'start', 'end'].includes(o.goto)) continue;
          const need = speakersFrom(o.goto);
          if (!need.size) continue;
          const cond = JSON.stringify(o.conditions ?? []);
          const m = /"withNpcs":\[([^\]]*)\]/.exec(cond);
          const have = new Set((m?.[1] ?? '').split(',').map((x) => x.replace(/"/g, '')).filter(Boolean));
          for (const s of need) if (!have.has(s)) bad.push(`${d.id}.${id} → ${o.goto}: ${s} spricht, wird aber nicht vorausgesetzt`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('R7 Begrüßungen der Gefährten hängen am Ort, nicht an der Uhrzeit', () => {
    const bad: string[] = [];
    for (const id of COMPANY) {
      const d = REAL.find((x) => x.npc === id)!;
      for (const nodeId of entryNodes(d)) {
        const n = d.nodes[nodeId];
        if (typeof n.text === 'string') continue;
        for (const v of n.text) {
          const cond = JSON.stringify(v.when ?? []);
          if (cond.includes('"hour"') && !cond.includes('"npcAt"')) bad.push(`${d.id}.${nodeId}: ${cond}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('Ortsbedingung: nur am genannten Ort, nie unterwegs und nie außerhalb eines Gesprächs', () => {
    const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
    const at: Condition[] = [{ npcAt: 'camp.f*' }];
    const near: Condition[] = [{ withNpcs: ['milo', 'tibba'] }];
    setDialogScene(null);
    expect(evalAll(s, at)).toBe(false);
    expect(evalAll(s, near)).toBe(false);
    setDialogScene({ place: 'camp.f3', near: ['milo', 'tibba', 'yaevis'] });
    expect(evalAll(s, at)).toBe(true);
    expect(evalAll(s, near)).toBe(true);
    setDialogScene({ place: 'market.nw', near: ['milo'] });
    expect(evalAll(s, at)).toBe(false);
    expect(evalAll(s, near)).toBe(false);
    setDialogScene({ place: null, near: [] }); // unterwegs
    expect(evalAll(s, [{ npcAt: ['camp.f*', 'market.nw'] }])).toBe(false);
    setDialogScene(null);
  });
});

describe('Gespräche: Darstellung', () => {
  /** fünf Zeilen im Gesprächsfeld; darüber müsste man blättern, ohne es zu merken */
  const MAX = 560;
  it(`R8 kein Text ist länger als ${MAX} Zeichen`, () => {
    const bad: string[] = [];
    for (const d of REAL) for (const { node, text } of allTexts(d)) if (text.length > MAX) bad.push(`${node}: ${text.length}`);
    expect(bad).toEqual([]);
  });

  it('R9 das erste Gespräch bietet höchstens acht Antworten', () => {
    const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
    const bad: string[] = [];
    for (const d of REAL) {
      if (!NPC_MAP[d.npc]) continue;
      const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
      setFlag(s, 'met.none');
      const v = startDialog(s, d.id, svc);
      if (v.ended) continue;
      if (v.options.length > 8) bad.push(`${d.id}: ${v.options.length} Antworten`);
    }
    expect(bad).toEqual([]);
  });

  it('R10 im ersten Gespräch nennt keine Antwort jemanden, den die Spielfigur noch nicht kennt', () => {
    const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
    const names = Object.values(NPC_MAP).map((n) => [n.id, n.name.split(' ')[0]] as const);
    const bad: string[] = [];
    for (const d of REAL) {
      // Till lernt man im Käfig kennen; `dlg.till` ist das Wiedersehen
      if (!NPC_MAP[d.npc] || d.id === 'dlg.till') continue;
      const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
      const v = startDialog(s, d.id, svc);
      if (v.ended) continue;
      for (const o of v.options) {
        for (const [id, name] of names) {
          if (id === d.npc || v.text.includes(name)) continue; // im Text eben genannt: bekannt
          if (new RegExp(`\\b${name}s?\\b`).test(o.text)) bad.push(`${d.id}: „${o.text}“ nennt ${name}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

/**
 * Globale Nachprüfung (Version 2.24): dieselben Regeln für ALLE Bewohner. Anlass: Die älteren Gespräche wählten ihre
 * Begrüßung nach der Uhrzeit („Feierabendbier …“ von zwölf bis eins) – die Figur war zu der Zeit aber oft noch
 * unterwegs, denn die Wege dauern bis zu zwei Spielstunden. Wer Thorgrim auf der Straße ansprach, wurde gebeten, sich
 * zu setzen.
 *
 *  R11 Begrüßungen und Rückfragen (Einstiegs- und „hub“-Knoten) hängen am Ort (`npcAt`), nicht an der Uhrzeit. Reine
 *      Zeitangaben („Spät geworden“) stehen in einer kurzen, geprüften Liste.
 *  R12 Was einen Ort, eine Tätigkeit oder einen Sitzplatz voraussetzt, steht nur in einer Variante mit Ortsbedingung –
 *      und es gibt immer eine Variante ohne, für unterwegs.
 *  R13 Im ersten Gespräch unterstellt keine Antwort der Spielfigur eine Stimmung, ein Vorwissen oder ein früheres Treffen.
 *  R14 Abschiede setzen keine Tätigkeit voraus („Ich lass dich weiterarbeiten“).
 */
describe('Gespräche aller Bewohner: Ort statt Uhrzeit', () => {
  const VILLAGERS = REAL.filter((d) => NPC_MAP[d.npc]);
  /** Figuren, die ihren Ort nie verlassen (Wirt im Krug, Ida auf dem Hof, Ilvara im Kreis, Till im Käfig) */
  const FIXED = new Set(['berthold', 'ida', 'ilvara', 'till_captive']);
  /** Einstiegsknoten und Rückfrage-Knoten: Was hier steht, wird ohne Zutun der Spielfigur gesagt */
  const greetingNodes = (d: DialogDef): string[] => [...new Set([...entryNodes(d), ...Object.keys(d.nodes).filter((k) => /^hub/.test(k))])];
  const variants = (n: DialogNode): { when: string; text: string }[] => (typeof n.text === 'string' ? [{ when: '[]', text: n.text }] : n.text.map((v) => ({ when: JSON.stringify(v.when ?? []), text: v.text })));

  it('R11 Begrüßungen hängen am Ort, nicht an der Uhrzeit', () => {
    // reine Zeitaussagen ohne Ort und Tätigkeit
    const TIME_ONLY = [/^Spät geworden, hm\?/, /^Spät unterwegs\./];
    const bad: string[] = [];
    for (const d of VILLAGERS) {
      for (const id of greetingNodes(d)) {
        for (const v of variants(d.nodes[id])) {
          if (!v.when.includes('"hour"') || v.when.includes('"npcAt"')) continue;
          if (TIME_ONLY.some((r) => r.test(v.text))) continue;
          bad.push(`${d.id}.${id}: ${v.when} :: ${v.text.slice(0, 70)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('R12 was einen Ort voraussetzt, steht nur in Varianten mit Ortsbedingung', () => {
    const CUES = /Setz dich|Komm rein|Tritt ein|\bHerein\b|Willkommen (in|im|auf) (meine|dem|der|Hof)|Sei willkommen im (Haus|Tempel)|hier draußen|in meiner (Schmiede|Kräuterstube)|Fass ruhig|wo du hintrittst|Pssst?[!.]|Kundschaft|ins Haus des Morgenlichts|\bIch fege\b|auf Botengang|drehe meine Runde|mach gerade meine Runde|Am Wasser|Die Esse wartet|Das Eisen wird|Der Kessel kocht|solange nichts anbrennt|Meine Hände reden/;
    // geprüft: Der Satz gilt an jedem Ort der Figur
    const OK = [
      /^Hörst du das\? Nichts\. So muss ein Meiler klingen\./, // Ruprecht, Meiler brennt: gilt am Meiler wie in der Hütte daneben
    ];
    const bad: string[] = [];
    for (const d of VILLAGERS) {
      if (FIXED.has(d.npc)) continue;
      for (const id of greetingNodes(d)) {
        const vs = variants(d.nodes[id]);
        for (const v of vs) {
          if (!CUES.test(v.text) || v.when.includes('"npcAt"') || OK.some((r) => r.test(v.text))) continue;
          bad.push(`${d.id}.${id}: ${v.when} :: ${v.text.slice(0, 90)}`);
        }
        // letzte Variante = Rückfall für unterwegs: ohne Ortsbedingung
        const last = vs[vs.length - 1];
        if (last.when.includes('"npcAt"')) bad.push(`${d.id}.${id}: keine Variante für unterwegs`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('R12 jeder genannte Ort ist ein Platz aus dem Tagesplan der Figur', () => {
    const bad: string[] = [];
    const collect = (c: unknown, out: string[]): void => {
      if (Array.isArray(c)) for (const x of c) collect(x, out);
      else if (c && typeof c === 'object') {
        const o = c as Record<string, unknown>;
        if ('npcAt' in o) out.push(...(typeof o.npcAt === 'string' ? [o.npcAt] : (o.npcAt as string[])));
        for (const v of Object.values(o)) collect(v, out);
      }
    };
    for (const d of VILLAGERS) {
      const def = NPC_MAP[d.npc];
      const planned = def.schedule.flatMap((e) => [e.node, ...(e.wander ?? [])]);
      const places: string[] = [];
      collect(d, places);
      for (const p of new Set(places)) {
        const hit = planned.some((n) => (p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : n === p));
        if (!hit) bad.push(`${d.id}: ${p} steht nicht im Tagesplan von ${d.npc}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('R13 im ersten Gespräch unterstellt keine Antwort Stimmung, Vorwissen oder ein früheres Treffen', () => {
    const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
    const PRESUME = [/^Du (wirkst|siehst)\b[^.?!]*(bedrückt|besorgt|müde|traurig|aus)/, /\bdiesmal\b/, /\bschon wieder\b/, /^Ich hab(e)? gehört\b/, /\bwie (neulich|letztes Mal|beim letzten Mal)\b/];
    const bad: string[] = [];
    for (const d of VILLAGERS) {
      if (d.id === 'dlg.till') continue;
      const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'q', now: '2026-01-01T00:00:00.000Z' });
      const v = startDialog(s, d.id, svc);
      if (v.ended) continue;
      for (const o of v.options) if (PRESUME.some((r) => r.test(o.text))) bad.push(`${d.id}: „${o.text}“`);
    }
    expect(bad).toEqual([]);
  });

  it('R14 Abschiede setzen keine Tätigkeit voraus', () => {
    const bad: string[] = [];
    for (const d of VILLAGERS) {
      if (FIXED.has(d.npc)) continue;
      for (const [id, n] of Object.entries(d.nodes)) {
        for (const o of n.options ?? []) {
          if ((o.goto && o.goto !== 'end') || o.effects?.length || o.conditions?.length) continue;
          if (/weiterlesen|weiterarbeiten|bei deinen (Schafen|Pferden|Fischen)|an deine Arbeit|am Amboss/.test(o.text)) bad.push(`${d.id}.${id}: „${o.text}“`);
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  /**
   * R15 Auch in tieferen Knoten (nach der Begrüßung) gilt: Sitzplatz, Feuer, Arbeit am Platz und das Rathaus stehen
   * nur dort im Text, wo jeder Weg in den Knoten über eine Ortsbedingung führt – oder die Textvariante selbst eine
   * hat. Anlass: Aldric bat auf dem Markt „Setz dich“ und zeigte unterwegs auf den Rand der Chronik, Milo hielt an
   * der Brücke einen Bernstein „gegen das Feuer“, Alma rief in ihrer Hütte den Leithammel heran.
   */
  it('R15 tiefere Knoten: Sitzplatz, Feuer und Arbeit am Platz nur mit Ortsbedingung', () => {
    const CUES = /\bSetz dich\b(?! erst hin)|\bnimm Platz\b|hier im Rathaus|In meinem Rathaus\?|Komm her, Hadmar|\((?:[^()]*\b)?(setzt sich|arbeitet weiter|hört auf zu arbeiten|über (sein|ihr|die) Knie|neben dem Feuer|gegen das Feuer|Docht der Laterne|legt das Seil hin|quer über dem Pfad)\b[^()]*\)/;
    const placed = (c: unknown): boolean => /"npcAt"|"withNpcs"/.test(JSON.stringify(c ?? [])) && !/"not":\{"npcAt"/.test(JSON.stringify(c ?? []));
    const bad: string[] = [];
    for (const d of VILLAGERS) {
      if (FIXED.has(d.npc)) continue;
      // „ohne Ort erreichbar“: vom Einstieg aus über Antworten ohne Ortsbedingung
      const open = new Set(d.entries.filter((e) => !placed(e.when)).map((e) => e.node));
      for (let changed = true; changed; ) {
        changed = false;
        for (const [id, n] of Object.entries(d.nodes)) {
          if (!open.has(id)) continue;
          for (const o of n.options ?? []) if (o.goto && o.goto !== 'end' && !placed(o.conditions) && !open.has(o.goto)) (open.add(o.goto), (changed = true));
        }
      }
      const greet = new Set(greetingNodes(d));
      for (const [id, n] of Object.entries(d.nodes)) {
        if (greet.has(id) || !open.has(id)) continue;
        for (const v of variants(n)) if (CUES.test(v.text) && !v.when.includes('"npcAt"')) bad.push(`${d.id}.${id}: ${v.text.match(CUES)![0]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('Aldrics Chronik: aufgeschlagen wird sie nur im Rathaus – sonst sagt er, wann man kommen soll, und die Frage bleibt', () => {
    const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
    const ask = (place: string | null) => {
      const s = createNewGame({ name: 'Alrik', appearance: defaultAppearance('human', 'm'), outfitId: 'traveler', id: 'c', now: '2026-01-01T00:00:00.000Z', hero: { classId: 'wizard', background: 'sage', bonusTalent: 'natur' } });
      setDialogScene(place ? { place } : null);
      let v = startDialog(s, 'dlg.aldric', svc);
      const i = v.options.findIndex((o) => /Valdruns Chronik/.test(o.text));
      expect(i).toBeGreaterThanOrEqual(0);
      v = chooseOption(s, v, v.options[i].index, svc);
      const text = v.text;
      v = chooseOption(s, v, v.options[v.options.length - 1].index, svc);
      return { text, again: v.options.some((o) => /Valdruns Chronik/.test(o.text)) };
    };
    const desk = ask('townhall.desk');
    expect(desk.text).toMatch(/nimm Platz/);
    expect(desk.again).toBe(false);
    for (const place of ['market.n', 'tavern.seat7', null]) {
      const away = ask(place);
      expect(away.text).toMatch(/liegt im Rathaus/);
      expect(away.text).not.toMatch(/nimm Platz|Sieh nur/);
      expect(away.again).toBe(true);
    }
    setDialogScene(null);
  });
});

/**
 * Bezeichnungen passen zur Figur (Version 2.24): „Landsfrau“ für die Zwergin, „Hexenmeisterin · Gnomin“ neben dem Namen,
 * „Zwergin · Kämpferin“ auf dem Heldenbogen.
 */
describe('Anrede und Bezeichnungen nach Körperbau', () => {
  const svc: DialogServices = { openTrade: () => undefined, service: () => undefined, notify: () => undefined, sound: () => undefined, questEvents: () => undefined, itemsGained: () => undefined };
  const hero = (body: 'm' | 'f') => createNewGame({ name: 'Dís', appearance: defaultAppearance('dwarf', body), outfitId: 'traveler', id: 'g', now: '2026-01-01T00:00:00.000Z' });

  it('`{männlich|weiblich}` im Gesprächstext folgt dem Körperbau der Spielfigur', () => {
    setDialogScene({ place: 'smithy.anvil' });
    const f = startDialog(hero('f'), 'dlg.thorgrim', svc).text;
    const m = startDialog(hero('m'), 'dlg.thorgrim', svc).text;
    setDialogScene(null);
    expect(f).toContain('eine Zwergin! Wie lange hab ich keine Landsfrau mehr gesehen');
    expect(m).toContain('ein Zwerg! Wie lange hab ich keinen Landsmann mehr gesehen');
    expect(f + m).not.toMatch(/[{}|]/);
  });

  it('jede Zwei-Formen-Stelle ist vollständig und bleibt nach dem Einsetzen ohne Klammern', () => {
    const bad: string[] = [];
    for (const d of REAL) {
      for (const [id, n] of Object.entries(d.nodes)) {
        for (const t of [...texts(n), ...(n.options ?? []).map((o) => o.text)]) {
          for (const m of t.matchAll(/\{([^{}]*)\}/g)) {
            if (['player', 'race', 'npc', 'gold'].includes(m[1])) continue;
            const parts = m[1].split('|');
            if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) bad.push(`${d.id}.${id}: {${m[1]}}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('Volk neben Namen und Beruf: „Hexenmeisterin · Gnomin“, nicht „Hexenmeisterin · Gnom“', () => {
    expect(raceLabel('gnome', 'f')).toBe('Gnomin');
    expect(raceLabel('gnome', 'm')).toBe('Gnom');
    expect(raceLabel('human', 'f')).toBe('Mensch');
    const label = (id: string) => raceLabel(NPC_MAP[id].appearance.race, NPC_MAP[id].appearance.bodyType);
    expect([label('tibba'), label('lionora'), label('yaevis'), label('brakka'), label('rosa'), label('allanon'), label('thorwall')]).toEqual(['Gnomin', 'Hochelfe', 'Waldelfe', 'Orkin', 'Halbling', 'Mensch', 'Zwerg']);
    // der Heldenbogen einer Zwergin
    const sheet = heroSheet(hero('f'));
    expect([sheet.raceName, sheet.className]).toEqual(['Zwergin', CLASS_MAP[hero('f').character.hero.classId].nameF]);
  });

  it('niemand spricht eine Spielfigur ungeprüft männlich an („Fremder“, „Landsmann“, „Soldat“ als Anrede)', () => {
    const ADDRESS = /(, |^)(Fremder|Landsmann|Soldat|Waldläufer|Kollege|Bruder|mein Freund)[.!?,]/;
    const bad: string[] = [];
    for (const d of REAL) {
      if (!NPC_MAP[d.npc]) continue;
      for (const { node, text } of allTexts(d)) {
        const plain = text.replace(/\{[^{}]*\}/g, '');
        if (ADDRESS.test(plain)) bad.push(`${node}: ${plain.slice(0, 80)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
