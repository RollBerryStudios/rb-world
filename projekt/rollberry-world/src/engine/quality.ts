/**
 * Zentrale Qualitätsprofile (Leistungs-Überarbeitung „PERF2“).
 *
 * Alle qualitätsabhängigen Budgets stehen hier an EINER Stelle: Auflösung, Kantenglättung, Nachbearbeitung,
 * Schatten, Lichter, Sichtweiten und Detailstufen. Module lesen ihre Werte über `qualityProfile(q)` und
 * verteilen keine eigenen Qualitätstabellen mehr.
 *
 * Grundsätze (gängige Echtzeit-Best-Practices):
 * - Pixelkosten begrenzen: Pixelverhältnis deckeln, MSAA nur bei niedriger Pixeldichte, wenige echte Punktlichter.
 * - Geometrie nach Entfernung: Details nur nah, Fernstufen (LOD/Impostoren) weiter weg, Schatten nur nah.
 * - Arbeit nur bei Bedarf: Schattenkarte/Culling nur bei Bewegung neu, Simulation fern seltener.
 *
 * Grafik-Pipeline je Stufe (umgesetzt in `Graphics`/`PostPipeline`):
 * - Hoch:    HDR-Ziel (HalfFloat), Umgebungsverdeckung in halber Auflösung (abschaltbar), Kantenglättung per FXAA
 *            im Abschluss-Durchgang (Standard). 4× MSAA gibt es als
 *            Einstellung „Kantenglättung: MSAA“ (schärfere Kanten, deutlich teurer) – nur bei Pixelverhältnis < 1,3
 *            (sonst glättet die Pixeldichte selbst) und als erste Sparstufe: unter voller dynamischer Auflösung und im
 *            Menü ersetzt FXAA das MSAA. Bloom in viertel Auflösung (4 Stufen), ein Abschluss-Durchgang.
 * - Mittel:  wie Hoch, aber ohne MSAA – stattdessen FXAA im Abschluss-Durchgang; Bloom 3 Stufen und nur, wenn er
 *            sichtbar beiträgt (ab der Dämmerung).
 * - Niedrig: direkt in den Canvas (Tonemapping im Material-Shader), kein Zwischenziel, keine Kantenglättung.
 * Der WebGL-Kontext selbst hat kein MSAA (`antialias: false`) – die Glättung übernimmt das HDR-Ziel.
 *
 * Sonnenschatten je Stufe (Typ setzt `Graphics`, Kartengröße/Reichweite die Himmels-/Schattenmodule):
 * - Hoch:    PCF (5 Hardware-Vergleiche mit gedrehter Vogel-Scheibe, weich), 2048², bis 70 m.
 * - Mittel:  PCF, 1024², bis 50 m.
 * - Niedrig: Basic (1 Vergleich, harte Kante), 1024², bis 35 m – sofern die Sonne dort überhaupt Schatten wirft.
 */
import type { GraphicsQuality } from './graphics';

export type ShadowFilter = 'pcf' | 'basic';

export interface QualityProfile {
  /** Obergrenze für devicePixelRatio und Grundfaktor der Auflösung */
  pixelRatioCap: number;
  pixelRatioFactor: number;
  /**
   * Pixelbudget der Zeichenfläche (vor Nutzer-Skalierung und dynamischer Auflösung): Hochauflösende Laptop-Bildschirme
   * (1440p/4K bei Pixelverhältnis 1,5–2,5) und große Monitore zeichnen nicht mehr Pixel als nötig – die Kosten der
   * Onboard-Grafik wachsen mit der Pixelzahl, die sichtbare Schärfe darüber kaum. Hoch ≈ 2560×1440, Mittel ≈ 1080p,
   * Niedrig ≈ 1536×864.
   */
  maxPixels: number;
  /** Nachbearbeitung (HDR, Bloom, Farbabstimmung); aus = direkt in den Canvas */
  post: boolean;
  /**
   * Format des HDR-Ziels: 'half' = RGBA16F (8 Byte je Pixel), 'compact' = R11F_G11F_B10F (4 Byte, ohne Alpha –
   * gängiges HDR-Format für bandbreitenarme Grafik). Messung Onboard-Grafik: Nachbearbeitung ≈ 30–37 % der GPU-Zeit,
   * großteils Speicherbandbreite des Ziels (Schreiben mit Überzeichnung, Lesen im Abschluss).
   */
  hdrFormat: 'half' | 'compact';
  bloom: boolean;
  /** Stufen der Bloom-Kette (beginnend bei viertel Auflösung) */
  bloomLevels: number;
  /** Bloom-Stärke, unter der die Bloom-Kette ganz entfällt (tagsüber kaum sichtbar) */
  bloomMinStrength: number;
  /**
   * MSAA-Stufen des HDR-Ziels, wenn die Einstellung „Kantenglättung: MSAA“ an ist – nur genutzt, wenn das effektive
   * Pixelverhältnis < msaaMaxPixelRatio. Ohne MSAA glättet FXAA (sofern `fxaa`).
   */
  msaa: number;
  msaaMaxPixelRatio: number;
  /** schnelle Kantenglättung (FXAA) im Abschluss-Durchgang – nur mit Nachbearbeitung */
  fxaa: boolean;
  /**
   * Umgebungsverdeckung (LICHT 1, post/ao.ts): weiche Schatten in Ecken und unter Gegenständen aus der Tiefentextur,
   * in halber Auflösung. Nur mit Nachbearbeitung; für Onboard-Grafik (Mittel) zu teuer im Verhältnis zum Gewinn.
   */
  ao: boolean;
  /** Abgriffe je Pixel der Verdeckung (halbe Auflösung); 0 = aus */
  aoSamples: number;
  /**
   * Schärfentiefe im Gespräch (LICHT 1, post/dof.ts): Hintergrund und Vordergrund weich, das Gesicht scharf. Nur
   * während filmischer Gespräche aktiv (drei Durchgänge in halber Auflösung), sonst kostenfrei.
   */
  dof: boolean;
  /** Filter der Sonnenschatten (PCF weich, Basic hart und billig) */
  shadowFilter: ShadowFilter;
  /** Sonnenschatten: Kartengröße und Radius (m) um die Kamera, in dem Objekte Schatten werfen */
  shadowMapSize: number;
  shadowDistance: number;
  /** Schattenkarte im Stand nur jedes n-te Bild neu */
  shadowIdleEvery: number;
  /**
   * Bewegen sich nur Figuren/Tiere, wird die Schattenkarte höchstens jedes n-te Bild neu gezeichnet (1 = jedes).
   * Sonnenwechsel, Bereichswechsel u. Ä. wirken sofort.
   */
  shadowMoveEvery: number;
  /**
   * Raster (m), in dem der Schattenausschnitt der Spielfigur folgt (0 = je Schattentexel – flüssig, aber beim Gehen
   * fast jedes Bild eine neue Schattenkarte). Der Ausschnitt reicht ohnehin vor die Figur; ein Versatz um
   * wenige Meter fällt nicht auf. Immer ein Vielfaches der Texelgröße (kein Flimmern).
   */
  shadowSnap: number;
  /** gleichzeitig echte Punktlichter (Rest: nur Leuchtmaterial/Glühen) */
  pointLights: number;
  /**
   * Fernebene der Kamera (m). Der Nebel ist tagsüber bei 400 m dicht, die Bergkulisse steht aber bis ≈ 500 m vom
   * Talzentrum und bleibt als Silhouette sichtbar – von üblichen Spielerpositionen bis ≈ 700 m entfernt. Kürzer
   * spart kaum (Details/Vegetation haben eigene Reichweiten), würde aber Bergkämme abschneiden.
   */
  drawDistance: number;
  /** kleine Details (Fensterrahmen, Balken, Kleinkram) sichtbar bis (m) */
  detailDistance: number;
  /** Gebäude in voller Form bis (m), danach vereinfachte Fernform */
  buildingLodDistance: number;
  /** Bäume: volle Form bis, vereinfachte Form bis, danach Impostor (m) */
  treeLod0: number;
  treeLod1: number;
  /** Gras: Reichweite (m) und Dichtefaktor */
  grassDistance: number;
  grassDensity: number;
  /** Bewohner/Kreaturen: volle Animation bis, ausgeblendet ab (m) */
  characterAnimDistance: number;
  characterHideDistance: number;
  /**
   * Feinste Figuren- und Kreaturenstufe (Finger, Haarsträhnen, Wimpern, Stoffsäume, Fell …) bis (m);
   * im Gespräch und in der Charaktererstellung immer. 0 = nie (nur mittlere Stufe).
   */
  characterDetailDistance: number;
  /**
   * Höchstens so viele Bewohner (bzw. Kreaturen) gleichzeitig in der feinsten Stufe – die nächsten zuerst. Der
   * Gesprächspartner und die Spielfigur zählen nicht mit. Begrenzt die Kosten in vollen Räumen (Taverne am Abend).
   */
  characterDetailMax: number;
  /** Partikel-/Regenbudget-Faktor */
  particles: number;
  /** Umgebungsspiegelung aus Himmel bzw. Raum (envLight.ts): ein Abgriff einer Würfeltextur je Bildpunkt */
  environment: boolean;
  /** Feinstruktur der Bauflächen (Faser, Korn, Gewebe): ein Abgriff mehr, dafür entfallen zwei für das Relief */
  surfaceDetail: boolean;
  /** Schärfe schräg gesehener Bautexturen */
  anisotropy: number;
  /**
   * „Ultra“ (3.4): zweite, feine Schattenkarte rund um die Figur – Kantenlänge und halbe Reichweite (m); 0 = aus.
   * Schaltet zugleich das Raumlicht mit Richtung ein (lightFx.ts).
   */
  nearShadowSize: number;
  nearShadowExtent: number;
  /** Lichtabprall und Verdeckung aus dem Bild (post/gi.ts): Abgriffe je Bildpunkt der halben Auflösung; 0 = aus */
  giSamples: number;
  /** Dunst mit Lichtbahnen (post/shafts.ts): Schritte je Bildpunkt der halben Auflösung; 0 = aus */
  shaftSteps: number;
  /** Kanten über mehrere Bilder beruhigen (post/taa.ts) statt FXAA */
  taa: boolean;
}

const HIGH: QualityProfile = {
  pixelRatioCap: 1.5,
  pixelRatioFactor: 1,
  maxPixels: 3_700_000,
  post: true,
  hdrFormat: 'half',
  bloom: true,
  bloomLevels: 4,
  bloomMinStrength: 0,
  msaa: 4,
  msaaMaxPixelRatio: 1.3,
  // Standard FXAA: 4× MSAA auf HalfFloat war der größte Einzelposten auf Hoch (Messung: ≈ −40…60 % Bildzeit)
  fxaa: true,
  ao: true,
  aoSamples: 10,
  dof: true,
  shadowFilter: 'pcf',
  shadowMapSize: 2048,
  shadowDistance: 70,
  shadowIdleEvery: 4,
  shadowMoveEvery: 1,
  shadowSnap: 0,
  pointLights: 6,
  drawDistance: 1000,
  detailDistance: 90,
  buildingLodDistance: 140,
  treeLod0: 45,
  treeLod1: 160,
  // NATUR 1: dichte Wiese für eigenständige Grafikkarten (≈ 12 Büschel/m² nah statt 5; im Blickfeld ≈ +70 k
  // Dreiecke). Onboard-Grafik läuft auf Mittel/Niedrig mit den bisherigen Werten.
  grassDistance: 55,
  grassDensity: 2.4,
  characterAnimDistance: 45,
  characterHideDistance: 100,
  characterDetailDistance: 14,
  characterDetailMax: 2,
  particles: 1,
  environment: true,
  surfaceDetail: true,
  anisotropy: 4,
  nearShadowSize: 0,
  nearShadowExtent: 0,
  giSamples: 0,
  shaftSteps: 0,
  taa: false,
};

const PROFILES: Record<GraphicsQuality, QualityProfile> = {
  /**
   * Ultra (3.4): für kräftige eigene Grafikkarten, nur von Hand wählbar. Gleiche Welt wie „Hoch“, dazu feine
   * Schatten nahe der Figur, Raumlicht mit Richtung und Farbabprall, Dunst mit Lichtbahnen und Kantenglättung über
   * mehrere Bilder. Rahmen: höchstens 11 ms Grafikzeit bei 2560×1440 auf einer RTX 5060 Ti.
   */
  ultra: {
    ...HIGH,
    shadowMapSize: 4096,
    pointLights: 8,
    detailDistance: 120,
    buildingLodDistance: 180,
    treeLod0: 60,
    grassDistance: 70,
    grassDensity: 3,
    characterAnimDistance: 60,
    characterDetailDistance: 20,
    characterDetailMax: 4,
    anisotropy: 16,
    nearShadowSize: 2048,
    nearShadowExtent: 13,
    giSamples: 20,
    shaftSteps: 20,
    taa: true,
  },
  high: HIGH,
  medium: {
    pixelRatioCap: 1.25,
    pixelRatioFactor: 1,
    maxPixels: 2_100_000,
    post: true,
    hdrFormat: 'compact',
    bloom: true,
    bloomLevels: 3,
    // Tagsüber (Stärke ≈ 0,1) entfällt der Bloom; ab der Dämmerung leuchten Laternen/Fenster wie gewohnt
    bloomMinStrength: 0.16,
    // MSAA auf HalfFloat ist für integrierte Grafik teuer (Bandbreite, Auflösen); FXAA im Abschluss-Durchgang
    // glättet Kanten fast gleich gut für einen Bruchteil (SwiftShader-Messung: −42…55 % je Bild gegenüber 2× MSAA)
    msaa: 0,
    msaaMaxPixelRatio: 0,
    fxaa: true,
    ao: false,
    aoSamples: 0,
    dof: false,
    shadowFilter: 'pcf',
    shadowMapSize: 1024,
    shadowDistance: 50,
    shadowIdleEvery: 6,
    // Messung Onboard-Grafik (Haswell): Schattenkarte ≈ 15–20 % der Render-CPU-Zeit, meist ausgelöst durch Gehen
    shadowMoveEvery: 2,
    shadowSnap: 1.5,
    pointLights: 4,
    drawDistance: 800,
    detailDistance: 65,
    buildingLodDistance: 100,
    treeLod0: 32,
    treeLod1: 110,
    grassDistance: 32,
    grassDensity: 0.6,
    characterAnimDistance: 32,
    characterHideDistance: 75,
    characterDetailDistance: 9,
    characterDetailMax: 0,
    particles: 0.6,
    environment: false,
    surfaceDetail: false,
    anisotropy: 4,
    nearShadowSize: 0,
    nearShadowExtent: 0,
    giSamples: 0,
    shaftSteps: 0,
    taa: false,
  },
  low: {
    pixelRatioCap: 1,
    pixelRatioFactor: 0.8,
    maxPixels: 1_330_000,
    post: false,
    hdrFormat: 'compact',
    bloom: false,
    bloomLevels: 0,
    bloomMinStrength: Infinity,
    msaa: 0,
    msaaMaxPixelRatio: 0,
    fxaa: false,
    ao: false,
    aoSamples: 0,
    dof: false,
    shadowFilter: 'basic',
    shadowMapSize: 1024,
    shadowDistance: 35,
    shadowIdleEvery: 8,
    shadowMoveEvery: 3,
    shadowSnap: 3,
    pointLights: 2,
    drawDistance: 700,
    detailDistance: 45,
    buildingLodDistance: 70,
    treeLod0: 22,
    treeLod1: 70,
    grassDistance: 22,
    grassDensity: 0.35,
    characterAnimDistance: 22,
    characterHideDistance: 55,
    characterDetailDistance: 0,
    characterDetailMax: 0,
    particles: 0.35,
    environment: false,
    surfaceDetail: false,
    anisotropy: 4,
    nearShadowSize: 0,
    nearShadowExtent: 0,
    giSamples: 0,
    shaftSteps: 0,
    taa: false,
  },
};

export function qualityProfile(q: GraphicsQuality): QualityProfile {
  return PROFILES[q] ?? PROFILES.high;
}

/** Nächstniedrigere Stufe (automatische Qualität); Niedrig bleibt Niedrig */
export function lowerQuality(q: GraphicsQuality): GraphicsQuality {
  return q === 'ultra' ? 'high' : q === 'high' ? 'medium' : 'low';
}

/** Namen der Stufen in der Oberfläche */
export const QUALITY_NAME: Record<GraphicsQuality, string> = { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', ultra: 'Ultra' };

/** Nächsthöhere Stufe (automatische Anhebung); Hoch bleibt Hoch – „Ultra“ wählt nur der Spieler selbst */
export function higherQuality(q: GraphicsQuality): GraphicsQuality {
  return q === 'ultra' ? 'ultra' : q === 'low' ? 'medium' : 'high';
}

/** Rang einer Stufe (Niedrig 0, Mittel 1, Hoch 2, Ultra 3) */
export function qualityRank(q: GraphicsQuality): number {
  return q === 'low' ? 0 : q === 'medium' ? 1 : q === 'high' ? 2 : 3;
}
