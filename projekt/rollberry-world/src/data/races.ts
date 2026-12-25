import type { BodyPresetDef, FacePresetDef, RaceDef, RaceId } from './types';

/** Körpervorlagen – für alle Rassen gültig, wirken relativ zu deren Grundproportionen. */
export const BODY_PRESETS: BodyPresetDef[] = [
  { id: 'slender', label: 'Schlank', shoulders: 0.9, chest: 0.88, belly: 0.85, hips: 0.92, limbs: 0.88 },
  { id: 'average', label: 'Ausgewogen', shoulders: 1, chest: 1, belly: 1, hips: 1, limbs: 1 },
  { id: 'athletic', label: 'Athletisch', shoulders: 1.12, chest: 1.08, belly: 0.92, hips: 0.98, limbs: 1.1 },
  { id: 'sturdy', label: 'Stämmig', shoulders: 1.1, chest: 1.12, belly: 1.25, hips: 1.1, limbs: 1.15 },
];

const face = (id: string, label: string, v: Partial<FacePresetDef>): FacePresetDef => ({
  id,
  label,
  eyeSize: 0.5,
  eyeSpacing: 0.5,
  noseSize: 0.5,
  noseLength: 0.5,
  jaw: 0.5,
  brow: 0.5,
  cheek: 0.5,
  mouthWidth: 0.5,
  ...v,
});

const HUMAN_SKIN = ['#f3d5bf', '#e8c0a0', '#d9a882', '#c48a64', '#a96f4c', '#8a5536', '#6b3f27', '#4d2c1c'];
const NATURAL_HAIR = ['#1c1410', '#3b2516', '#5a3a22', '#8a5a32', '#b07a43', '#d6b06a', '#e8d29a', '#9a3a1e', '#c25a2a', '#8c8c8c', '#e6e6e0'];
const EYES = ['#5a3a20', '#2f5d8a', '#4f7a3a', '#6b6b6b', '#8a6a2a', '#3b2a1a'];

export const RACES: RaceDef[] = [
  {
    id: 'human',
    name: 'Mensch',
    plural: 'Menschen',
    description:
      'Menschen sind das anpassungsfähigste Volk des Tals. Sie bestellen die Felder, bauen Dörfer und Burgen und finden sich in jedem Handwerk zurecht. Was ihnen an Lebensjahren fehlt, machen sie durch Ehrgeiz wett.',
    traits: ['Vielseitig: +2 Rucksackplätze', 'Zäh: +5 Lebenspunkte'],
    bonus: { slots: 2, maxHp: 5 },
    body: { height: 1.78, legRatio: 0.47, headScale: 1, width: 1, limbThickness: 1 },
    heightRange: [0.93, 1.07],
    skin: { label: 'Hautfarbe', colors: HUMAN_SKIN },
    hair: { styles: ['short', 'cropped', 'long', 'ponytail', 'braid', 'bun', 'curly', 'wild', 'bald'], colors: NATURAL_HAIR },
    beard: { styles: ['none', 'stubble', 'short', 'full', 'goatee', 'mustache'] },
    eyeColors: EYES,
    ears: 'round',
    features: {},
    options: [
      { id: 'freckles', label: 'Sommersprossen', type: 'slider', min: 0, max: 1, step: 0.1, default: 0 },
      {
        id: 'scar',
        label: 'Narbe',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keine' },
          { id: 'cheek', label: 'Wange' },
          { id: 'brow', label: 'Augenbraue' },
        ],
        default: 'none',
      },
    ],
    facePresets: [
      face('h1', 'Freundlich', { eyeSize: 0.55, cheek: 0.6, jaw: 0.45 }),
      face('h2', 'Kantig', { jaw: 0.8, brow: 0.7, noseSize: 0.6 }),
      face('h3', 'Fein', { eyeSize: 0.6, noseSize: 0.35, jaw: 0.3, mouthWidth: 0.4 }),
      face('h4', 'Wettergegerbt', { brow: 0.75, noseLength: 0.7, cheek: 0.35, eyeSize: 0.42 }),
    ],
    names: { m: ['Aldo', 'Bertram', 'Konrad', 'Lukas', 'Matthis', 'Wendel'], f: ['Adela', 'Gerlinde', 'Hanna', 'Margret', 'Ute', 'Wiebke'] },
  },
  {
    id: 'high_elf',
    name: 'Hochelf',
    plural: 'Hochelfen',
    description:
      'Die Hochelfen stammen aus den Kristallhallen jenseits der Berge. Hochgewachsen, anmutig und uralt, hüten sie das Wissen um die alte Magie – und blicken manchmal ein wenig zu lange auf die kurzlebigen Völker herab.',
    traits: ['Arkanes Gespür: +15 Ausdauer', 'Leichtfüßig: +4 % Tempo'],
    bonus: { maxStamina: 15, speed: 1.04 },
    body: { height: 1.9, legRatio: 0.5, headScale: 0.95, width: 0.88, limbThickness: 0.85 },
    heightRange: [0.95, 1.06],
    skin: { label: 'Hautfarbe', colors: ['#f6e3d3', '#efd6c0', '#e9cfae', '#dcc29a', '#cfd8e0', '#c9b7a0'] },
    hair: { styles: ['long', 'ponytail', 'braid', 'bun', 'short', 'topknot'], colors: ['#f2ecd8', '#e8d29a', '#d9d9e0', '#c0c8d8', '#2a1d14', '#7a3a1e', '#9aa6c8'] },
    beard: { styles: ['none'] },
    eyeColors: ['#6aa6c8', '#8ac8b0', '#b0a0d8', '#d8c070', '#7a8a9a'],
    ears: 'long',
    features: {},
    options: [
      { id: 'earLength', label: 'Ohrenlänge', type: 'slider', min: 0.6, max: 1.4, step: 0.05, default: 1 },
      {
        id: 'circlet',
        label: 'Stirnzeichen',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keines' },
          { id: 'dot', label: 'Sternpunkt' },
          { id: 'line', label: 'Silberlinie' },
        ],
        default: 'none',
      },
    ],
    facePresets: [
      face('he1', 'Erhaben', { eyeSize: 0.55, noseSize: 0.35, noseLength: 0.6, jaw: 0.3, cheek: 0.7 }),
      face('he2', 'Streng', { brow: 0.7, jaw: 0.45, eyeSize: 0.45, cheek: 0.8 }),
      face('he3', 'Sanft', { eyeSize: 0.65, mouthWidth: 0.4, jaw: 0.25 }),
      face('he4', 'Alterslos', { eyeSize: 0.5, noseLength: 0.7, cheek: 0.75, brow: 0.55 }),
    ],
    names: { m: ['Aerendil', 'Caelion', 'Ithrandor', 'Saelor'], f: ['Elanor', 'Lirien', 'Naerys', 'Sylvaris'] },
  },
  {
    id: 'wood_elf',
    name: 'Waldelf',
    plural: 'Waldelfen',
    description:
      'Waldelfen leben in den tiefen Forsten und kennen jedes Kraut beim Namen. Sie sind schnell, leise und geduldig. Mit Fremden sind sie vorsichtig, mit Freunden aber von tiefer Treue.',
    traits: ['Waldläufer: +8 % Tempo', 'Ausdauernd: +10 Ausdauerregeneration'],
    bonus: { speed: 1.08, staminaRegen: 10 },
    body: { height: 1.74, legRatio: 0.5, headScale: 0.97, width: 0.9, limbThickness: 0.88 },
    heightRange: [0.94, 1.06],
    skin: { label: 'Hautfarbe', colors: ['#e3c29a', '#c99a6a', '#b07a4a', '#946038', '#7a4a2a', '#a8a070'] },
    hair: { styles: ['long', 'braid', 'wild', 'ponytail', 'short', 'topknot'], colors: ['#3b2516', '#5a3a22', '#8a5a32', '#c25a2a', '#4a6a2a', '#2a3a1a', '#d6b06a'] },
    beard: { styles: ['none'] },
    eyeColors: ['#4f7a3a', '#8a6a2a', '#3a6a5a', '#a07a3a', '#6a8a3a'],
    ears: 'pointed',
    features: {},
    options: [
      { id: 'earLength', label: 'Ohrenlänge', type: 'slider', min: 0.7, max: 1.3, step: 0.05, default: 1 },
      {
        id: 'facepaint',
        label: 'Waldbemalung',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keine' },
          { id: 'stripes', label: 'Streifen' },
          { id: 'leaves', label: 'Blattranken' },
        ],
        default: 'none',
      },
      { id: 'paintColor', label: 'Farbe der Bemalung', type: 'color', colors: ['#2f5a2a', '#7a2a1a', '#d8d0b0', '#2a3a5a'], default: '#2f5a2a' },
    ],
    facePresets: [
      face('we1', 'Wachsam', { eyeSize: 0.55, brow: 0.6, jaw: 0.35 }),
      face('we2', 'Wild', { cheek: 0.75, noseSize: 0.45, mouthWidth: 0.6 }),
      face('we3', 'Jugendlich', { eyeSize: 0.65, jaw: 0.25, noseSize: 0.35 }),
      face('we4', 'Ernst', { brow: 0.7, noseLength: 0.65, eyeSize: 0.45 }),
    ],
    names: { m: ['Faelar', 'Thalion', 'Rowan', 'Elric'], f: ['Mirella', 'Sariel', 'Ylva', 'Aranel'] },
  },
  {
    id: 'dwarf',
    name: 'Zwerg',
    plural: 'Zwerge',
    description:
      'Zwerge sind Meister von Stein, Erz und Feuer. Klein, breitschultrig und unglaublich widerstandsfähig, tragen sie ihre Bärte mit Stolz und ihre Groll-Bücher mit Sorgfalt.',
    traits: ['Stark: +4 Rucksackplätze', 'Unverwüstlich: +15 Lebenspunkte', 'Kurze Beine: −6 % Tempo'],
    bonus: { slots: 4, maxHp: 15, speed: 0.94 },
    body: { height: 1.38, legRatio: 0.39, headScale: 1.12, width: 1.32, limbThickness: 1.3 },
    heightRange: [0.94, 1.06],
    skin: { label: 'Hautfarbe', colors: ['#f0cdb0', '#e0b090', '#c99470', '#a8704c', '#8a5a3a', '#c8a8a0'] },
    hair: { styles: ['long', 'braid', 'wild', 'bald', 'short', 'topknot'], colors: ['#1c1410', '#3b2516', '#7a3a1e', '#c25a2a', '#b07a43', '#8c8c8c', '#e6e6e0'] },
    beard: { styles: ['full', 'long', 'braided', 'forked', 'short', 'mustache', 'none'] },
    eyeColors: EYES,
    ears: 'round',
    features: { bigNose: true },
    options: [
      { id: 'beardLength', label: 'Bartlänge', type: 'slider', min: 0.5, max: 1.6, step: 0.05, default: 1.1 },
      {
        id: 'beardRings',
        label: 'Bartringe',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keine' },
          { id: 'iron', label: 'Eisen' },
          { id: 'gold', label: 'Gold' },
        ],
        default: 'iron',
      },
    ],
    facePresets: [
      face('dw1', 'Grimmig', { brow: 0.85, noseSize: 0.75, eyeSize: 0.4, jaw: 0.75 }),
      face('dw2', 'Gutmütig', { cheek: 0.75, noseSize: 0.7, eyeSize: 0.5, mouthWidth: 0.6 }),
      face('dw3', 'Alt', { brow: 0.75, noseLength: 0.7, noseSize: 0.8, cheek: 0.4 }),
      face('dw4', 'Kühn', { jaw: 0.85, brow: 0.6, noseSize: 0.6 }),
    ],
    names: { m: ['Thorgrim', 'Bardin', 'Durin', 'Gimrak', 'Harbek'], f: ['Helga', 'Dagna', 'Brunhild', 'Torva'] },
  },
  {
    id: 'halfling',
    name: 'Halbling',
    plural: 'Halblinge',
    description:
      'Halblinge sind klein, gemütlich und erstaunlich mutig, wenn es darauf ankommt. Sie lieben gutes Essen, warme Herdfeuer und Geschichten. Barfuß gehen sie lautlos über jeden Boden.',
    traits: ['Glückspilz: +20 Ausdauer', 'Genügsam: +8 Ausdauerregeneration', 'Klein: −2 Rucksackplätze'],
    bonus: { maxStamina: 20, staminaRegen: 8, slots: -2 },
    body: { height: 1.05, legRatio: 0.4, headScale: 1.25, width: 0.95, limbThickness: 1 },
    heightRange: [0.92, 1.08],
    skin: { label: 'Hautfarbe', colors: HUMAN_SKIN.slice(0, 7) },
    hair: { styles: ['curly', 'short', 'long', 'ponytail', 'bun', 'wild'], colors: NATURAL_HAIR },
    beard: { styles: ['none', 'stubble', 'mustache'] },
    eyeColors: EYES,
    ears: 'small_pointed',
    features: { bigFeet: true },
    options: [
      {
        id: 'barefoot',
        label: 'Barfuß',
        type: 'choice',
        choices: [
          { id: 'yes', label: 'Ja (Schuhe ausgeblendet)' },
          { id: 'no', label: 'Nein' },
        ],
        default: 'yes',
      },
      { id: 'cheeks', label: 'Rote Wangen', type: 'slider', min: 0, max: 1, step: 0.1, default: 0.5 },
    ],
    facePresets: [
      face('ha1', 'Pausbäckig', { cheek: 0.9, eyeSize: 0.6, jaw: 0.3, mouthWidth: 0.6 }),
      face('ha2', 'Verschmitzt', { eyeSize: 0.5, brow: 0.6, mouthWidth: 0.65 }),
      face('ha3', 'Brav', { eyeSize: 0.7, noseSize: 0.35 }),
      face('ha4', 'Gemütlich', { cheek: 0.8, noseSize: 0.6, jaw: 0.5 }),
    ],
    names: { m: ['Pip', 'Merry', 'Bodo', 'Tobold'], f: ['Rosa', 'Lilli', 'Daisy', 'Mina'] },
  },
  {
    id: 'gnome',
    name: 'Gnom',
    plural: 'Gnome',
    description:
      'Gnome sind die kleinsten und neugierigsten Bewohner des Tals. Mit großen Augen, noch größeren Nasen und unerschöpflichem Erfindergeist zerlegen sie alles, was nicht festgenagelt ist – und bauen es besser wieder zusammen.',
    traits: ['Erfinderisch: +10 Ausdauerregeneration', 'Flink: +4 % Tempo', 'Winzig: −3 Rucksackplätze'],
    bonus: { staminaRegen: 10, speed: 1.04, slots: -3 },
    body: { height: 0.98, legRatio: 0.37, headScale: 1.35, width: 0.95, limbThickness: 0.95 },
    heightRange: [0.92, 1.08],
    skin: { label: 'Hautfarbe', colors: ['#f3d5bf', '#e8c0a0', '#d9a882', '#c48a64', '#a96f4c', '#d8b8a8'] },
    hair: { styles: ['wild', 'short', 'ponytail', 'bun', 'mohawk', 'curly', 'bald'], colors: ['#e6e6e0', '#c25a2a', '#e86a9a', '#5a8ad8', '#6ac86a', '#d6b06a', '#3b2516'] },
    beard: { styles: ['none', 'mustache', 'goatee', 'short', 'full'] },
    eyeColors: ['#2f5d8a', '#4f7a3a', '#8a3a8a', '#5a3a20', '#3a8a8a'],
    ears: 'large',
    features: { bigNose: true },
    options: [
      { id: 'noseSize', label: 'Nasengröße', type: 'slider', min: 0.7, max: 1.5, step: 0.05, default: 1.1 },
      { id: 'earSize', label: 'Ohrengröße', type: 'slider', min: 0.7, max: 1.4, step: 0.05, default: 1 },
      {
        id: 'goggles',
        label: 'Tüftlerbrille',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keine' },
          { id: 'brass', label: 'Messing' },
        ],
        default: 'none',
      },
    ],
    facePresets: [
      face('gn1', 'Neugierig', { eyeSize: 0.8, noseSize: 0.7, mouthWidth: 0.6 }),
      face('gn2', 'Gelehrt', { eyeSize: 0.6, brow: 0.7, noseLength: 0.75 }),
      face('gn3', 'Spitzbübisch', { eyeSize: 0.65, cheek: 0.75, mouthWidth: 0.7 }),
      face('gn4', 'Kauzig', { brow: 0.8, noseSize: 0.85, eyeSize: 0.5 }),
    ],
    names: { m: ['Oswin', 'Fizzwick', 'Bimble', 'Nackle'], f: ['Tinka', 'Wrenna', 'Pella', 'Quilla'] },
  },
  {
    id: 'half_elf',
    name: 'Halbelf',
    plural: 'Halbelfen',
    description:
      'Halbelfen vereinen menschliche Tatkraft mit elfischer Anmut. Sie gehören nie ganz zu einer Welt und sind gerade deshalb oft geschickte Vermittler, Händler und Wanderer.',
    traits: ['Vermittler: +1 Rucksackplatz', 'Ausgeglichen: +5 Lebenspunkte, +5 Ausdauer', 'Anmutig: +2 % Tempo'],
    bonus: { slots: 1, maxHp: 5, maxStamina: 5, speed: 1.02 },
    body: { height: 1.78, legRatio: 0.48, headScale: 0.98, width: 0.95, limbThickness: 0.93 },
    heightRange: [0.93, 1.07],
    skin: { label: 'Hautfarbe', colors: HUMAN_SKIN },
    hair: { styles: ['long', 'short', 'ponytail', 'braid', 'wild', 'bun', 'curly'], colors: NATURAL_HAIR },
    beard: { styles: ['none', 'stubble', 'short', 'goatee'] },
    eyeColors: [...EYES, '#6aa6c8', '#8ac8b0'],
    ears: 'small_pointed',
    features: {},
    options: [
      { id: 'earLength', label: 'Ohrenspitze', type: 'slider', min: 0.6, max: 1.3, step: 0.05, default: 1 },
      { id: 'freckles', label: 'Sommersprossen', type: 'slider', min: 0, max: 1, step: 0.1, default: 0 },
    ],
    facePresets: [
      face('hf1', 'Offen', { eyeSize: 0.58, cheek: 0.6, jaw: 0.4 }),
      face('hf2', 'Kühl', { cheek: 0.7, brow: 0.6, noseSize: 0.4 }),
      face('hf3', 'Verträumt', { eyeSize: 0.65, mouthWidth: 0.45, jaw: 0.3 }),
      face('hf4', 'Markant', { jaw: 0.7, noseLength: 0.6, brow: 0.65 }),
    ],
    names: { m: ['Jasper', 'Corin', 'Evander', 'Liam'], f: ['Ida', 'Selina', 'Maren', 'Elodie'] },
  },
  {
    id: 'orc',
    name: 'Ork',
    plural: 'Orks',
    description:
      'Orks sind groß, kräftig und von ungestümem Temperament. Lange als Grenzvolk gefürchtet, leben heute viele von ihnen als geschätzte Handwerker, Söldner und Bauern in den Tälern – auch wenn nicht jeder Nachbar das gern sieht.',
    traits: ['Kraftpaket: +4 Rucksackplätze', 'Robust: +20 Lebenspunkte'],
    bonus: { slots: 4, maxHp: 20 },
    body: { height: 1.96, legRatio: 0.46, headScale: 1.02, width: 1.28, limbThickness: 1.3 },
    heightRange: [0.94, 1.06],
    skin: { label: 'Hautfarbe', colors: ['#7a9a5a', '#5f7f45', '#4a6a3a', '#8a9a7a', '#6a7a6a', '#9aa070', '#5a6a5a'] },
    hair: { styles: ['mohawk', 'topknot', 'long', 'bald', 'braid', 'wild', 'short'], colors: ['#1c1410', '#3b2516', '#4a4a4a', '#8c8c8c', '#5a3a22'] },
    beard: { styles: ['none', 'stubble', 'short', 'goatee'] },
    eyeColors: ['#c8a020', '#b03a1a', '#5a3a20', '#3a3a3a', '#8a6a2a'],
    ears: 'small_pointed',
    features: { tusks: true },
    options: [
      { id: 'tuskLength', label: 'Hauerlänge', type: 'slider', min: 0.4, max: 1.6, step: 0.05, default: 1 },
      {
        id: 'warpaint',
        label: 'Kriegsbemalung',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keine' },
          { id: 'jaw', label: 'Kieferstreifen' },
          { id: 'eyes', label: 'Augenbalken' },
        ],
        default: 'none',
      },
      {
        id: 'scar',
        label: 'Narbe',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keine' },
          { id: 'cheek', label: 'Wange' },
          { id: 'brow', label: 'Augenbraue' },
        ],
        default: 'none',
      },
    ],
    facePresets: [
      face('or1', 'Furchteinflößend', { brow: 0.95, jaw: 0.95, noseSize: 0.7, eyeSize: 0.35 }),
      face('or2', 'Ruhig', { brow: 0.7, jaw: 0.8, eyeSize: 0.45 }),
      face('or3', 'Breit', { jaw: 1, cheek: 0.7, noseSize: 0.85, mouthWidth: 0.75 }),
      face('or4', 'Jung', { brow: 0.6, jaw: 0.7, eyeSize: 0.5 }),
    ],
    names: { m: ['Grusk', 'Ulgar', 'Dorak', 'Mog'], f: ['Brakka', 'Shagra', 'Ursa', 'Ghora'] },
  },
  {
    id: 'tiefling',
    name: 'Tiefling',
    plural: 'Tieflinge',
    description:
      'In den Adern der Tieflinge fließt ein Erbe aus alten Pakten. Hörner, ein Schwanz und leuchtende Augen machen sie unverwechselbar. Viele begegnen ihnen mit Misstrauen – umso entschlossener gehen sie ihren eigenen Weg.',
    traits: ['Infernales Erbe: +10 Lebenspunkte', 'Willensstark: +10 Ausdauer'],
    bonus: { maxHp: 10, maxStamina: 10 },
    body: { height: 1.78, legRatio: 0.48, headScale: 1, width: 0.97, limbThickness: 0.95 },
    heightRange: [0.93, 1.07],
    skin: { label: 'Hautfarbe', colors: ['#b03a3a', '#8a2a3a', '#7a3a6a', '#5a3a7a', '#3a4a7a', '#c86a5a', '#d8a890', '#6a5a6a'] },
    hair: { styles: ['long', 'short', 'wild', 'ponytail', 'braid', 'bun', 'cropped'], colors: ['#1c1410', '#2a1a3a', '#4a1a2a', '#e6e6e0', '#7a2a2a', '#3a3a6a'] },
    beard: { styles: ['none', 'stubble', 'goatee'] },
    eyeColors: ['#f0c020', '#e04020', '#c0c0c0', '#80f0ff', '#f080ff'],
    ears: 'pointed',
    features: { horns: true, tail: true },
    options: [
      {
        id: 'hornStyle',
        label: 'Hornform',
        type: 'choice',
        choices: [
          { id: 'ram', label: 'Widderhörner' },
          { id: 'straight', label: 'Gerade' },
          { id: 'swept', label: 'Zurückgeschwungen' },
          { id: 'crown', label: 'Hornkrone' },
        ],
        default: 'ram',
      },
      { id: 'hornColor', label: 'Hornfarbe', type: 'color', colors: ['#2a2020', '#4a3a30', '#8a7a6a', '#d8c8b0', '#3a2a4a'], default: '#2a2020' },
      { id: 'tailLength', label: 'Schwanzlänge', type: 'slider', min: 0.5, max: 1.5, step: 0.05, default: 1 },
      {
        id: 'eyeGlow',
        label: 'Augenleuchten',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Nein' },
          { id: 'glow', label: 'Ja' },
        ],
        default: 'glow',
      },
    ],
    facePresets: [
      face('ti1', 'Verwegen', { brow: 0.7, cheek: 0.7, jaw: 0.5, eyeSize: 0.5 }),
      face('ti2', 'Edel', { noseLength: 0.65, cheek: 0.8, jaw: 0.35 }),
      face('ti3', 'Finster', { brow: 0.9, eyeSize: 0.42, jaw: 0.65 }),
      face('ti4', 'Sanftmütig', { eyeSize: 0.62, jaw: 0.3, mouthWidth: 0.45 }),
    ],
    names: { m: ['Malachai', 'Zariel', 'Damakos', 'Ekemon'], f: ['Vex', 'Nemeia', 'Orianna', 'Kallista'] },
  },
  {
    id: 'dragonborn',
    name: 'Drachengeborener',
    plural: 'Drachengeborene',
    description:
      'Die Drachengeborenen tragen das Erbe der alten Drachen in sich: geschuppte Haut, einen echsenhaften Kopf mit Hörnern und einen kräftigen Schwanz. Ehre und Clan bedeuten ihnen alles, und ihr Wort ist so fest wie ihre Schuppen.',
    traits: ['Schuppenpanzer: +2 Rüstung (angeboren)', 'Kräftig: +3 Rucksackplätze, +10 Lebenspunkte', 'Schwer: −3 % Tempo'],
    bonus: { slots: 3, maxHp: 10, speed: 0.97 },
    body: { height: 2.0, legRatio: 0.46, headScale: 1.05, width: 1.22, limbThickness: 1.2 },
    heightRange: [0.95, 1.05],
    skin: {
      label: 'Schuppenfarbe',
      colors: ['#a83a2a', '#c8962a', '#9a6a3a', '#2a5aa8', '#3a8a4a', '#a8b0b8', '#2a2a30', '#d8c8a0', '#6a3a8a', '#c87a3a'],
      scaled: true,
    },
    hair: { styles: ['none'], colors: ['#000000'] },
    beard: { styles: ['none'] },
    eyeColors: ['#f0c020', '#e06020', '#40c0f0', '#a0f040', '#f0f0f0'],
    ears: 'none',
    features: { horns: true, tail: true, snout: true },
    options: [
      {
        id: 'hornStyle',
        label: 'Hornform',
        type: 'choice',
        choices: [
          { id: 'swept', label: 'Zurückgeschwungen' },
          { id: 'crown', label: 'Hornkranz' },
          { id: 'ram', label: 'Gebogen' },
          { id: 'straight', label: 'Spitz' },
        ],
        default: 'swept',
      },
      { id: 'snoutLength', label: 'Schnauzenlänge', type: 'slider', min: 0.7, max: 1.3, step: 0.05, default: 1 },
      { id: 'bellyColor', label: 'Kehl- und Bauchschuppen', type: 'color', colors: ['#e8d8a8', '#d8b878', '#c8c8c0', '#e8b8a0', '#a8a080'], default: '#e8d8a8' },
      {
        id: 'crest',
        label: 'Rückenkamm',
        type: 'choice',
        choices: [
          { id: 'none', label: 'Keiner' },
          { id: 'spikes', label: 'Stacheln' },
          { id: 'frill', label: 'Kopfkrause' },
        ],
        default: 'spikes',
      },
    ],
    facePresets: [
      face('db1', 'Stolz', { jaw: 0.7, brow: 0.7, eyeSize: 0.45 }),
      face('db2', 'Wild', { jaw: 0.9, brow: 0.9, eyeSize: 0.4, mouthWidth: 0.7 }),
      face('db3', 'Weise', { jaw: 0.5, brow: 0.55, eyeSize: 0.55 }),
      face('db4', 'Kantig', { jaw: 0.85, noseLength: 0.7, brow: 0.8 }),
    ],
    names: { m: ['Rhogar', 'Kriv', 'Medrash', 'Torinn'], f: ['Sora', 'Kava', 'Thava', 'Biri'] },
  },
];

export const RACE_MAP: Record<RaceId, RaceDef> = Object.fromEntries(RACES.map((r) => [r.id, r])) as Record<RaceId, RaceDef>;

/** weibliche Form der Volksbezeichnung, wo es eine gibt („Mensch“, „Halbling“ und „Tiefling“ gelten für beide) */
const RACE_NAME_F: Partial<Record<RaceId, string>> = {
  high_elf: 'Hochelfe',
  wood_elf: 'Waldelfe',
  dwarf: 'Zwergin',
  gnome: 'Gnomin',
  half_elf: 'Halbelfe',
  orc: 'Orkin',
  dragonborn: 'Drachengeborene',
};

/**
 * Volksbezeichnung einer einzelnen Figur, passend zu ihrem Körperbau: neben Namen und Beruf steht „Hexenmeisterin ·
 * Gnomin“, nicht „Hexenmeisterin · Gnom“ (Version 2.24). Listen und Regeltexte verwenden weiter `RaceDef.name`.
 */
export function raceLabel(id: RaceId, bodyType: 'm' | 'f' | undefined): string {
  return (bodyType === 'f' ? RACE_NAME_F[id] : undefined) ?? RACE_MAP[id]?.name ?? id;
}

export function getRace(id: RaceId): RaceDef {
  const r = RACE_MAP[id];
  if (!r) throw new Error(`Unbekannte Rasse: ${id}`);
  return r;
}

/** Bezeichnungen für Frisuren und Bärte (UI) */
export const HAIR_STYLE_LABELS: Record<string, string> = {
  none: 'Keine (Kopfschuppen)',
  bald: 'Kahl',
  short: 'Kurz',
  cropped: 'Gestutzt',
  long: 'Lang offen',
  ponytail: 'Pferdeschwanz',
  braid: 'Zopf',
  bun: 'Dutt',
  curly: 'Locken',
  wild: 'Wild',
  mohawk: 'Irokese',
  topknot: 'Haarknoten',
};

export const BEARD_STYLE_LABELS: Record<string, string> = {
  none: 'Kein Bart',
  stubble: 'Stoppeln',
  short: 'Kurzer Bart',
  full: 'Vollbart',
  long: 'Langer Bart',
  braided: 'Geflochtener Bart',
  forked: 'Gegabelter Bart',
  goatee: 'Spitzbart',
  mustache: 'Schnurrbart',
};

/** Erzeugt ein vollständiges Standardaussehen für eine Rasse. */
export function defaultAppearance(race: RaceId, bodyType: 'm' | 'f' = 'm'): import('./types').Appearance {
  const r = getRace(race);
  const raceOptions: Record<string, number | string> = {};
  for (const o of r.options) raceOptions[o.id] = o.default;
  const beard = bodyType === 'f' ? 'none' : r.beard.styles.includes('short') && race === 'human' ? 'short' : r.beard.styles[0];
  return {
    race,
    bodyType,
    bodyPreset: 'average',
    facePreset: r.facePresets[0].id,
    height: 0.5,
    skin: r.skin.colors[Math.min(1, r.skin.colors.length - 1)],
    hairStyle: r.hair.styles[0],
    hairColor: r.hair.colors[Math.min(2, r.hair.colors.length - 1)],
    beardStyle: r.beard.styles.includes(beard) ? beard : 'none',
    eyeColor: r.eyeColors[0],
    raceOptions,
  };
}

/** Stellt sicher, dass ein (z. B. geladenes) Aussehen nur gültige Werte der Rasse enthält. */
export function sanitizeAppearance(a: import('./types').Appearance): import('./types').Appearance {
  const r = RACE_MAP[a.race];
  if (!r) return defaultAppearance('human');
  const d = defaultAppearance(a.race, a.bodyType === 'f' ? 'f' : 'm');
  const out = { ...d, ...a, raceOptions: { ...d.raceOptions, ...(a.raceOptions || {}) } };
  if (!BODY_PRESETS.some((b) => b.id === out.bodyPreset)) out.bodyPreset = d.bodyPreset;
  if (!r.facePresets.some((f) => f.id === out.facePreset)) out.facePreset = d.facePreset;
  if (!r.hair.styles.includes(out.hairStyle)) out.hairStyle = d.hairStyle;
  if (!r.beard.styles.includes(out.beardStyle)) out.beardStyle = 'none';
  if (typeof out.height !== 'number' || !isFinite(out.height)) out.height = 0.5;
  out.height = Math.min(1, Math.max(0, out.height));
  for (const o of r.options) {
    const v = out.raceOptions[o.id];
    if (o.type === 'slider') {
      if (typeof v !== 'number' || v < o.min || v > o.max) out.raceOptions[o.id] = o.default;
    } else if (o.type === 'choice') {
      if (!o.choices.some((c) => c.id === v)) out.raceOptions[o.id] = o.default;
    } else if (o.type === 'color') {
      if (typeof v !== 'string') out.raceOptions[o.id] = o.default;
    }
  }
  return out;
}
