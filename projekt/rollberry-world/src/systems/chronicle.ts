import { CLASS_MAP } from '../data/hero/classes';
import { QUESTS, START_QUEST } from '../data/quests';
import { raceLabel } from '../data/races';
import type { GameState } from './state';

/**
 * Epilog „Chronik von Eichenfurt“ (Hauptgeschichte q_main): Nach dem Bericht bei Aldric schreibt er das Jahr des
 * Sterns in die Chronik – aus den Entscheidungen dieses Spielstands. Reine Funktion über dem Spielstand; das Spiel
 * zeigt den Text einmal nach dem Abschluss und danach als letztes Kapitel der Chronik im Rathaus.
 */

/** Lesbares Objekt, dessen Text um das Kapitel ergänzt wird */
export const CHRONICLE_READABLE = 'read.chronicle';
export const MAIN_QUEST = 'q_main';

/** Hat Aldric das Kapitel geschrieben (Hauptgeschichte abgeschlossen)? */
export function chronicleWritten(state: GameState): boolean {
  return state.quests[MAIN_QUEST]?.status === 'completed';
}

/** Ein Satz je abgeschlossenem Auftrag und Ausgang (fehlt ein Eintrag, steht der Titel des Ausgangs) */
const DEEDS: Record<string, Record<string, string>> = {
  q_mead: {
    delivered: 'Der Goldene Krug bekam seinen Met vom Hof Grünwiese zurück, und Berthold schenkte wieder aus.',
    sold: 'Das Fass Met vom Hof Grünwiese fand einen anderen Käufer als den Goldenen Krug; Berthold spricht bis heute ungern darüber.',
  },
  q_moonwort: {
    gold: 'Mirella Tauglanz erhielt frisches Mondkraut von der Lichtung und zahlte in Gold und Tränken.',
    cloak: 'Mirella Tauglanz erhielt frisches Mondkraut von der Lichtung und gab dafür den Umhang aus dem Hain.',
  },
  q_letter: { default: 'Ein versiegelter Brief des Rates erreichte die Brückenwache ungeöffnet.' },
  q_wool: { default: 'Im Weiler Lindenbruch fand der Leithammel Hadmar seine Glocke wieder, und der Webstuhl der Garnwebers klapperte wie zuvor.' },
  q_council: { default: 'Am Feuer der Gefährten wurde beschlossen, erst zu fragen und dann zu graben. Jeder der sieben legte etwas für den Weg unter das Silber dazu.' },
  q_thorwall: { default: 'Hinter der dritten Fuge der Silberlaufbrücke lag ein Schlusskeil vom Grauen Joch: gebaut für die, die nach dem Wächter kommen.' },
  q_milo: {
    advance: 'Als ein Handel zwischen Weberin und Hausierer feststeckte, legte jemand das Salz aus – und wurde gut dafür bezahlt.',
    fence: 'Seit jenem Mittag legt man im Tal strittige Ware auf Almas Weidezaun: beide gleichzeitig, und keiner schuldet keinem etwas.',
  },
  q_pelaios: { default: 'Im Lager der Gefährten hielt beim nächsten Sturm jeder Hering. Bezahlt wurde, was abgemacht war: zwölf Gold.' },
  q_tibba: { default: 'An der Alten Warte verblasste ein Kreidezeichen an genau einer Stelle. Die Gnomin, der es gehörte, nannte das die beste Nachricht seit dem Pass.' },
  q_yaevis: { default: 'Die Füchsin Fyra kam aus einer Hasenschlinge am Südforst frei, weil sich jemand erst hinsetzte.' },
  q_lionora: { default: 'Eine Magierin stellte die Frage, die dreihundert Jahre lang niemand gestellt hatte: Wo ist der zweite?' },
  q_allanon: { default: 'Die lahme Wölfin am Wolfspfad zog ihre Welpen groß; in Lindenbruch brannte nachts kein Feuer am Zaun.' },
  q_shaft: { default: 'Am Nordhang wurde der Wetterschacht des Silberstollens wiedergefunden und mit einem Knotenseil versehen. Seither hat der Stollen zwei Ausgänge.' },
  q_tracks: { default: 'Eine Waldelfe las am Stollentor die Spur des Vorstehers, der dort Nacht für Nacht gehorcht hatte. Er gab den Gefährten den Hang frei – und schlief wieder.' },
  q_year: { default: 'Aus Zwergenkerben, einem Ratsbuch und dem Satz einer Gnomin wurde klar, was Valdrun im Jahr zwischen Sternennacht und Schließen getan hatte: Er war hingegangen.' },
  q_company: { default: 'Mit den sieben Gefährten am Silberlauf sprach zuerst niemand aus dem Dorf – dann einer, dann alle. Am Feuer blieb fortan ein achter Platz besetzt.' },
  q_reply: { default: 'Aus dem Archiv von Hohenstein kam Antwort: Der Grenzvertrag hat eine zweite Hälfte und einen zweiten Kreis jenseits des Passes, den niemand mehr hält. Der Chronist vermerkt es für die, die nach uns den Pass gehen.' },
  q_salt: { default: 'Die Salzstraße nach Hohenstein wurde wieder befahren, und zum ersten Mal fragte ein Fuhrmann das Tal, was es braucht: Härtesalz für die Esse, grobes für die Kräuter, feines für die Schwelle des Tempels.' },
  q_oath: {
    renewed: 'Der Grenzvertrag, den Hadmar einst mit denen unter den Kronen schloss, wurde am Steinkreis erneuert, wie er war: mit Glut aus dem Meiler, dem Siegel des Rates und einer Abschrift der Zöllnerin. Seither hält der Hang am Pass.',
    yielded: 'Der Grenzvertrag, den Hadmar einst mit denen unter den Kronen schloss, wurde am Steinkreis erneuert – und das Dorf gab dem Wald den Hang über der Köhlerei zurück. Seither hält der Wald auch, was jenseits des Passes liegt.',
  },
  q_circle: {
    archive: 'Die Inschrift des Steinkreises im Südforst – ein Grenzvertrag der ersten Siedler mit dem Wald – wurde abgerieben und für das Archiv von Hohenstein verwahrt.',
    oath: 'Die Inschrift des Steinkreises im Südforst – ein Grenzvertrag der ersten Siedler mit dem Wald – hängt seither über dem Kamin des Köhlers, der den Kreis wieder hält.',
  },
  q_delivery: { default: 'Die erste Kohle aus dem neuen Meiler erreichte die Schmiede, und Thorgrims Amboss klang wieder hell.' },
  q_coal: { default: 'Der Meiler des Köhlers Ruprecht am Südforst, drei Nächte kalt, zog wieder – und die Schmiede bekam ihre Kohle.' },
  q_ruin: {
    temple: 'Das Sternenamulett aus Valdruns Gruft kam in den Tempel des Morgenlichts, in die Obhut von Schwester Elinor.',
    vex: 'Das Sternenamulett aus Valdruns Gruft wurde an die reisende Gelehrte Vex verkauft, die damit nach Süden zog.',
    kept: 'Das Sternenamulett aus Valdruns Gruft blieb bei dem, der es gefunden hatte, gebunden an das eigene Herz.',
  },
  q_wolves: {
    driven: 'Das Wolfsrudel am Westhang wurde mit Lärm und Feuer vertrieben und kehrte nicht zurück.',
    calmed: 'Das Wolfsrudel am Westhang wurde besänftigt; seither meidet es die Weiden von selbst.',
  },
  q_goblins: {
    parley: 'Mit Krummzahn, dem Häuptling der Goblins im Silberstollen, wurde ein Handel geschlossen, und er hielt Wort.',
    paid: 'Krummzahn, der Häuptling der Goblins im Silberstollen, zog gegen einen Tribut ab und hielt Wort.',
  },
  q_prisoner: { default: 'Till, der Lehrjunge des Krämers, kam lebend aus dem Käfig der Goblins nach Hause.' },
  q_undead: { default: 'Hauptmann Varn und seine Wache wurden in der Alten Warte bestattet und fanden Ruhe.' },
};

const MAIN_END: Record<string, string[]> = {
  dawn: [
    'Unter dem Silberstollen aber lag der zweite Stern, den die Zwerge der Sippe Silberader einst vermauert hatten. Er wurde nicht geweckt und nicht gebrochen: Vor ihm brennt nun eine Kerze des ersten Morgens, und er schläft.',
    'Seither läutet die Tempelglocke morgens einen Schlag mehr. Der Silberlauf schimmert nicht mehr, und Thorgrims Amboss klingt wieder, wie ein Amboss klingen soll.',
  ],
  sealed: [
    'Unter dem Silberstollen aber lag der zweite Stern, den die Zwerge der Sippe Silberader einst vermauert hatten. Die Mauer wurde mit sechs Keilen aus kaltem Eisen geschlossen, von unten nach oben, jeder nur einmal geschlagen.',
    'Der Rat hat beschlossen, dass diese Seite der Chronik niemals herausgetrennt werden darf: Wer in dreihundert Jahren fragt, warum im Nordwald ein Stollen vermauert ist, soll es hier lesen.',
  ],
  sold: [
    'Unter dem Silberstollen aber lag der zweite Stern, den die Zwerge der Sippe Silberader einst vermauert hatten. Er wurde in einer Kassette aus Blei und Mondsilber der reisenden Gelehrten Vex überlassen, gegen zweihundert Gold.',
    'Das Tal ist seither still. Wohin der Stern gegangen ist, weiß der Rat nicht; es heißt, nach Süden. Der Chronist vermerkt es, damit es niemand vergisst.',
  ],
  vigil: [
    'Unter dem Silberstollen aber lag der zweite Stern, den die Zwerge der Sippe Silberader einst vermauert hatten. Er wurde nicht vermauert, nicht verkauft und nicht getäuscht: Sieben Fremde vom Lager am Fluss und einer aus dem Dorf saßen acht Nächte bei ihm, wie es der Turmherr Valdrun ein Jahr lang getan hatte. In der achten schlief er ein.',
    'Der Rat hat beschlossen, dass zu jedem dunklen Mond jemand aus Eichenfurt mit einer Laterne in den Stollen geht und die Nacht dort sitzt. Die Liste hängt an der Ratstür. Die ersten sieben Namen darauf sind nicht von hier.',
  ],
  keeper: [
    'Unter dem Silberstollen aber lag der zweite Stern, den die Zwerge der Sippe Silberader einst vermauert hatten. Er folgte dem ersten – zu dem, der ihn schon trug.',
    'Valdrun brauchte einen Turm, um einen Stern zu hüten. Eichenfurt hat nun jemanden, der zwei trägt und dabei über den Markt geht und Eintopf isst. Der Chronist weiß nicht, was er davon halten soll, und schreibt es deshalb genau so auf.',
  ],
};

/** Zahl friedlich gelöster Gefahren je Art */
function resolvedCounts(state: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(state.world.encounters ?? {})) {
    if (!e?.done) continue;
    const k = e.outcome ?? 'other';
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

const HOW: [string, string][] = [
  ['scare', 'vertrieben'],
  ['calm', 'besänftigt'],
  ['ward', 'gebannt'],
  ['parley', 'durch Verhandeln gelöst'],
  ['rite', 'zur Ruhe gebettet'],
];

/** „eine“, „zwei“ … für kleine Zahlen (Chronikstil), sonst Ziffern */
function numWord(n: number): string {
  return ['keine', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'][n] ?? String(n);
}

/**
 * Das Kapitel „Das Jahr des Sterns“ als Fließtext (Absätze durch Leerzeilen getrennt). Liefert auch vor dem
 * Abschluss der Hauptgeschichte einen sinnvollen Text (dann ohne Schlussabsatz) – das Spiel zeigt ihn aber erst danach.
 */
export function chronicleText(state: GameState): string {
  const name = state.character.name;
  const female = state.character.appearance.bodyType === 'f';
  const race = raceLabel(state.character.appearance.race, state.character.appearance.bodyType);
  const cls = (female ? CLASS_MAP[state.character.hero.classId]?.nameF : CLASS_MAP[state.character.hero.classId]?.name) ?? '';
  const who = [race, cls].filter(Boolean).join(', ');
  const paras: string[] = [];
  paras.push('DAS JAHR DES STERNS');
  paras.push(`In diesem Jahr kam ${name}${who ? ` (${who})` : ''} über die Weststraße nach Eichenfurt, kehrte im Goldenen Krug ein – und blieb.`);

  // Taten in der Reihenfolge der Aufträge
  const deeds: string[] = [];
  const open: string[] = [];
  for (const q of QUESTS) {
    if (q.id === START_QUEST || q.id === MAIN_QUEST) continue;
    const st = state.quests[q.id];
    if (st?.status === 'completed') {
      const end = st.ending ?? 'default';
      deeds.push(DEEDS[q.id]?.[end] ?? `„${q.title}“: ${q.endings[end]?.title ?? 'erledigt'}.`);
    } else open.push(`„${q.title}“`);
  }
  if (deeds.length) paras.push(deeds.join(' '));

  // Gefahren: nichts wurde getötet
  const counts = resolvedCounts(state);
  const parts = HOW.filter(([k]) => counts[k]).map(([k, word]) => `${numWord(counts[k])} ${word}`);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > 0) {
    paras.push(
      `Es sei vermerkt, dass in all dem keine Klinge Blut sah: ${parts.length ? `Von den Gefahren des Tals wurden ${parts.join(', ')}` : `${numWord(total)} Gefahren des Tals wurden ohne Gewalt gelöst`}.`,
    );
  }

  if (state.world.flags['jasper.fish_master']) paras.push(`Am Rande: ${name} fing jeden Fisch, den der Silberlauf kennt, auch die Silberschuppe. Jasper Weidenrute bezeugt es, und diesmal glaubt ihm der Rat.`);

  const end = state.quests[MAIN_QUEST]?.status === 'completed' ? (state.quests[MAIN_QUEST]?.ending ?? '') : '';
  const fin = MAIN_END[end];
  if (fin) paras.push(...fin);

  if (open.length) paras.push(`Offen blieb in diesem Jahr: ${open.join(', ')}. Der Rat hängt es wieder aus.`);
  paras.push(`Aufgezeichnet am ${state.world.day}. Tag nach der Ankunft von Aldric von Eichenfurt, Dorfvorsteher, Nachfahre Hadmars. ${name} stand dabei daneben und hat zweimal die Rechtschreibung verbessert.`);
  return paras.join('\n\n');
}
