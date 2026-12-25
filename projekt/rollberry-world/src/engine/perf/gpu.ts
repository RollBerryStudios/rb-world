/**
 * Grafikleistung schätzen (automatische Qualität, PERF2).
 *
 * Beim Start wird die Grafikkarte über `WEBGL_debug_renderer_info` (bzw. den maskierten Namen) und die Frage
 * „gibt es einen großen Leistungsnachteil?“ (`failIfMajorPerformanceCaveat`, d. h. Software-Rendering) grob
 * eingestuft. Die Einstufung ist nur der Startwert: zur Laufzeit stuft `Graphics` weiter ab, wenn die dynamische
 * Auflösung am Minimum anschlägt (siehe `AutoQualityGovernor`).
 */
import type { GraphicsQuality } from '../graphics';

export interface GpuInfo {
  /** Name der Grafikkarte (unmaskiert, falls verfügbar), z. B. „ANGLE (Intel, Intel(R) UHD Graphics 620 …)“ */
  renderer: string;
  vendor: string;
  /** Browser meldet einen großen Leistungsnachteil (Software-Rendering, Sperrliste) */
  majorCaveat: boolean;
  /** Mobilgerät (Telefon/Tablet) */
  mobile: boolean;
}

export interface QualityGuess {
  tier: GraphicsQuality;
  /** kurze, deutsche Begründung für die Anzeige im Einstellungsfenster */
  reason: string;
  /**
   * höchste Stufe, auf die die Automatik bei gemessener Reserve anheben darf (`AutoRaise`): eine über der Startstufe,
   * Software-Darstellung nie, Mobilgeräte nicht über Mittel (Wärmedrosselung)
   */
  ceiling: GraphicsQuality;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|microsoft basic|mesa offscreen|gdi generic/i;
/** schwache Mobil-/Einstiegs-GPUs */
const WEAK = /mali-?(4|t[678])|adreno[^0-9]*[1-4]\d\d\b|powervr|sgx|videocore|vivante|tegra|intel.*(gma|(?<!u)hd graphics(?! ?\d)|(?<!u)hd graphics ([23]000|2500|4000|40[05]|50[05])\b)/i;
/**
 * typische integrierte Grafik (Intel HD/UHD/Iris, AMD-APU, schwache NVIDIA MX/GT, Snapdragon-Laptops).
 * „Apple GPU“ (Safari maskiert jeden Mac so) zählt bewusst nicht dazu – die meisten Macs haben M-Chips.
 */
const INTEGRATED = /intel|uhd graphics|iris|radeon(\(tm\))? (\d{3}m )?graphics|radeon vega \d+|vega \d+ graphics|radeon r[2-7] graphics|geforce (mx|gt) ?\d|adreno|mali/i;
/** kräftige Grafik (eigenständige Karten, Apple M-Serie) */
const STRONG = /geforce (gtx|rtx)|nvidia (rtx|quadro|tesla|a\d{2,4})|quadro|radeon (rx|pro|r9|vii)|\bintel.*\barc\b|apple m\d/i;

/** Ordnet die Grafikkarte einer Startstufe zu (reine Funktion, testbar) */
export function classifyGpu(info: GpuInfo): QualityGuess {
  const name = `${info.renderer} ${info.vendor}`.trim();
  if (SOFTWARE.test(name) || info.majorCaveat) return { tier: 'low', ceiling: 'low', reason: 'Software-Darstellung ohne Grafikbeschleunigung erkannt' };
  if (WEAK.test(name)) return { tier: 'low', ceiling: 'medium', reason: 'Einfache Grafik erkannt' };
  if (info.mobile) return { tier: 'medium', ceiling: 'medium', reason: 'Mobilgerät erkannt' };
  if (STRONG.test(name)) return { tier: 'high', ceiling: 'high', reason: 'Leistungsstarke Grafikkarte erkannt' };
  if (INTEGRATED.test(name)) return { tier: 'medium', ceiling: 'high', reason: 'Integrierte Grafik erkannt' };
  // Safari maskiert jeden Mac als „Apple GPU“ – meist M-Chips; die Absenkung fängt ältere Intel-Macs ab
  if (/^apple gpu\b/i.test(name)) return { tier: 'high', ceiling: 'high', reason: 'Apple-Grafik erkannt' };
  // nicht erkannt (maskiert, unbekanntes Modell): vorsichtig starten – die Anhebung prüft die echte Reserve
  return { tier: 'medium', ceiling: 'high', reason: info.renderer ? 'Grafikkarte nicht eingeordnet – vorsichtiger Start' : 'Grafikkarte unbekannt – vorsichtiger Start' };
}

/**
 * Liest die Grafikkarten-Daten über einen kurzlebigen Kontext (wird sofort wieder freigegeben).
 * Liefert `null`, wenn gar kein WebGL verfügbar ist.
 */
export function probeGpu(): GpuInfo | null {
  if (typeof document === 'undefined') return null;
  const mobile =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));
  const tryCtx = (opts: WebGLContextAttributes): WebGLRenderingContext | WebGL2RenderingContext | null => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      return (c.getContext('webgl2', opts) as WebGL2RenderingContext | null) ?? (c.getContext('webgl', opts) as WebGLRenderingContext | null);
    } catch {
      return null;
    }
  };
  // gleiche Leistungsvorgabe wie der Spielkontext (Laptops mit zwei Grafikchips melden sonst den schwachen)
  let gl = tryCtx({ failIfMajorPerformanceCaveat: true, antialias: false, depth: false, powerPreference: 'high-performance' });
  let majorCaveat = false;
  if (!gl) {
    gl = tryCtx({ antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    majorCaveat = true;
  }
  let renderer = '';
  let vendor = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    vendor = String(gl.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : gl.VENDOR) ?? '');
  } catch {
    /* Angaben gesperrt – Einstufung nach Standard */
  }
  try {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    /* egal */
  }
  return { renderer, vendor, majorCaveat, mobile };
}
