import * as THREE from 'three';
import './shaderFixes';
import './lightFx';
import { AutoRaise } from './perf/autoRaise';
import { FrameLimiter, type FrameLimitSetting } from './perf/frameLimiter';
import { percentile } from './perf';
import { sections } from './perf/sections';
import { GpuTimer } from './perf/benchmark';
import { PostPipeline } from './post';
import { lightAtFace } from './faceLight';
import { higherQuality, lowerQuality, qualityProfile, qualityRank } from './quality';
import type { LightAnchor } from './types';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

/**
 * Bildbedarf (Rendern nur bei Bedarf):
 * - `full`: jedes Bild (Spiel, Gespräch, Charaktererstellung)
 * - `menu`: Hauptmenü-Hintergrund – höchstens `MENU_FPS` Bilder/s in `MENU_SCALE`-facher Auflösung
 * - `covered`: ein bildschirmfüllendes Fenster liegt über der Szene (Inventar, Karte, Heldenbogen, Tagebuch, Handel,
 *   Einstellungen, Spielstände) – das letzte Bild bleibt stehen und wird nur mit `COVERED_FPS` erneuert
 *   (Einstellungsänderungen werden so trotzdem sofort sichtbar).
 * Ist der Tab unsichtbar, wird gar nicht gezeichnet.
 */
export type RenderDemand = 'full' | 'menu' | 'covered';

const MENU_FPS = 30;
const MENU_SCALE = 0.75;
const COVERED_FPS = 5;
/** kleinstes effektives Pixelverhältnis (Schutz vor völlig verwaschenem Bild) */
const MIN_PIXEL_RATIO = 0.35;

/**
 * Renderer, Kamera, Größenanpassung, Nachbearbeitung, dynamische Auflösung, Rendern nur bei Bedarf und
 * automatische Qualität.
 *
 * Bildschleife: `frameStart(dt)` am Anfang jedes Bildes, `render(scene, camera)` am Ende. `render` zeichnet nur,
 * wenn das Bild fällig ist (`frameDue`, siehe `RenderDemand`). Die dynamische Auflösung (`setAdaptive(true)`)
 * senkt die Render-Skalierung, wenn die Bildzeit dauerhaft über dem Ziel liegt und die Grafikkarte (nicht die
 * CPU) bremst, und hebt sie mit Verzögerung wieder an (Hysterese). Mit `setAutoQuality(true)` meldet `Graphics`
 * über `onAutoQuality` eine niedrigere Stufe, wenn selbst die kleinste Auflösung nicht reicht.
 *
 * Kontext: ohne MSAA (`antialias: false` – geglättet wird im HDR-Ziel der Nachbearbeitung, wo es nötig ist),
 * ohne Stencil, undurchsichtig, mit Leistungs-Vorgabe „high-performance“ (Laptops: eigenständige Grafikkarte).
 */
export class Graphics {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly post: PostPipeline;
  readonly adaptive = new AdaptiveResolution();
  private renderScale = 1;
  /**
   * Leistungstest: feste Zeichenfläche (CSS-Pixel bei Gerät-Pixelverhältnis 1), unabhängig von der Fenstergröße –
   * damit Messungen in kleinen Fenstern einem 1080p-Bildschirm entsprechen. null = Fenstergröße.
   */
  private fixedSize: [number, number] | null = null;
  /** Leistungstest: ohne Nachbearbeitung direkt in den Canvas (Kostenaufteilung) */
  debugNoPost = false;
  /** GPU-Zeitmessung je Bild (nur während des Leistungstests) */
  gpuTimer: GpuTimer | null = null;
  private viewOffsetX = 0;
  private quality: GraphicsQuality = 'high';
  private qualitySet = false;
  private frameT0 = 0;
  private frameDt = 1 / 60;
  /** frameStart wurde mindestens einmal gerufen (sonst zeichnet render immer – z. B. Mess-Harness) */
  private managed = false;
  private due = true;
  /** Bildtakt: Drosselung je Bildbedarf, unsichtbarer Tab, erzwungene Bilder */
  readonly pacer = new FramePacer();
  private autoQuality = false;
  private autoBlockedUntil = 0;
  /** höchste Stufe, auf die die Automatik anheben darf (erkannte Stufe + 1; Software-Darstellung: nie) */
  autoCeiling: GraphicsQuality = 'high';
  /** Anhebung bei nachgewiesener Reserve (nur mit GPU-Zeitmessung) */
  readonly autoRaise = new AutoRaise();
  /** Bildratenbegrenzung im Spiel (Einstellung „Bildrate“, Akku, gleichmäßiger Takt) */
  readonly limiter = new FrameLimiter();
  /** Meldung bei automatischem Wechsel der Obergrenze (Anzeige) */
  onFrameCap: ((cap: number, reason: string) => void) | null = null;
  /** eigene GPU-Zeitmessung der Automatik (unabhängig vom Leistungstest) */
  private autoTimer: GpuTimer | null = null;
  private autoTimerTried = false;
  /** Zähler: automatische Abstufungen in dieser Sitzung */
  autoSteps = 0;
  /** Zähler: tatsächlich gezeichnete bzw. ausgelassene Bilder (Messung) */
  drawnFrames = 0;
  skippedFrames = 0;
  /**
   * Automatische Qualität: wird mit der nächstniedrigeren Stufe gerufen, wenn die Bildrate selbst bei kleinster
   * dynamischer Auflösung nicht reicht – bzw. mit der nächsthöheren, wenn die Grafikkarte nachweislich viel Reserve
   * hat (`AutoRaise`). Das Spiel übernimmt die Stufe (Einstellungen, Welt, Graphics).
   */
  onAutoQuality: ((q: GraphicsQuality, dir: 'down' | 'up') => void) | null = null;
  /** CPU-Zeit (ms) des letzten Bildes von `frameStart` bis Ende `render` */
  lastCpuMs = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    // Undurchsichtige Zeichenfläche selbst anfordern: three.js legt sie sonst immer mit Alphakanal an. Gelände und Laub
    // legen im Alphawert den Anteil der Umgebungsverdeckung ab; auf „Niedrig“ (ohne Nachbearbeitung) schien dadurch die
    // Seite samt Startanzeige durch das Bild. Ohne Kontext (`null`) meldet three.js den Fehler wie bisher selbst.
    const context = canvas.getContext('webgl2', {
      alpha: false, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance',
    });
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: context ?? undefined,
      antialias: false,
      stencil: false,
      depth: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Leistungstest: Zeit der Schattenkarten (Teil von „rendern.szene“) getrennt ausweisen
    {
      const sm = this.renderer.shadowMap as unknown as { render: (...a: unknown[]) => void };
      const orig = sm.render.bind(sm);
      sm.render = (...a: unknown[]) => {
        if (!sections.enabled) return orig(...a);
        const t = performance.now();
        orig(...a);
        sections.add('davon schatten', performance.now() - t);
      };
    }
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, qualityProfile('high').drawDistance);
    this.post = new PostPipeline(this.renderer);
    this.adaptive.verify = true;
    this.adaptive.boost(8);
    window.addEventListener('resize', () => this.resize());
    this.watchContext(canvas);
    if (typeof document !== 'undefined') {
      this.pacer.setHidden(document.visibilityState === 'hidden');
      document.addEventListener('visibilitychange', () => {
        this.pacer.setHidden(document.visibilityState === 'hidden');
        // nach dem Zurückkehren: Messfenster neu beginnen (die Pause ist kein Ruckler)
        if (!this.pacer.hidden) this.adaptive.skip(5);
      });
    }
    this.resize();
  }

  /** Qualitätsstufe: Pixelverhältnis, MSAA, Nachbearbeitung, Schattenfilter, Sichtweite */
  setQuality(q: GraphicsQuality): void {
    if (q === this.quality && this.qualitySet) return;
    this.quality = q;
    this.qualitySet = true;
    const p = qualityProfile(q);
    this.post.setQuality(q);
    this.renderer.shadowMap.type = p.shadowFilter === 'basic' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    this.camera.far = Math.max(p.drawDistance, 900); // mindestens bis zur hinteren Bergkette
    // neue Stufe → neue Kosten: Auflösung neu einpendeln (schnell), Ladeschluckauf nicht werten
    this.adaptive.reset();
    this.adaptive.boost(6);
    this.adaptive.skip(10);
    this.autoRaise.reset();
    this.resize();
  }

  get currentQuality(): GraphicsQuality {
    return this.quality;
  }

  /** Nutzer-Skalierung (Einstellung „Auflösung“, 0,5–1) */
  setRenderScale(s: number): void {
    if (s === this.renderScale) return;
    this.renderScale = s;
    this.resize();
  }

  /** Dynamische Auflösung an/aus (Einstellung „Auflösung anpassen“) */
  setAdaptive(on: boolean): void {
    if (on === this.adaptive.enabled) return;
    this.adaptive.enabled = on;
    if (on) this.ensureAutoTimer();
    if (!on) this.adaptive.reset();
    else this.adaptive.boost(6);
    this.resize();
  }

  /**
   * Automatische Qualität an/aus. An: Abstufung über `onAutoQuality`, sobald die dynamische Auflösung mehrere
   * Sekunden am Minimum anschlägt und es trotzdem ruckelt (höchstens alle 8 s eine Stufe); Anhebung nur bei
   * gemessener GPU-Reserve (`AutoRaise`, höchstens bis `autoCeiling`).
   */
  setAutoQuality(on: boolean): void {
    this.autoQuality = on;
    this.adaptive.floorSlow = 0;
    this.autoRaise.reset();
    if (on) this.ensureAutoTimer();
  }

  /** eigene GPU-Zeitmessung (dynamische Auflösung, automatische Qualität) – einmal anlegen, falls verfügbar */
  private ensureAutoTimer(): void {
    if (this.autoTimerTried) return;
    this.autoTimerTried = true;
    this.autoTimer = GpuTimer.create(this.renderer.getContext());
  }

  /** letzte GPU-Zeiten der eigenen Messung (Median → dynamische Auflösung) */
  private readonly gpuRing = new Float32Array(24);
  private gpuRingN = 0;
  private gpuRingI = 0;
  private gpuQuietFrames = 0;
  private benchRead = 0;

  private feedGpuSamples(samples: readonly number[]): void {
    if (samples.length) {
      this.gpuQuietFrames = 0;
      for (const v of samples) {
        this.gpuRing[this.gpuRingI] = v;
        this.gpuRingI = (this.gpuRingI + 1) % this.gpuRing.length;
        this.gpuRingN = Math.min(this.gpuRing.length, this.gpuRingN + 1);
      }
    } else if (++this.gpuQuietFrames > 30) {
      this.gpuRingN = 0;
    }
    this.adaptive.gpuMs = this.gpuRingN >= 8 ? percentile(this.gpuRing.subarray(0, this.gpuRingN), 50) : NaN;
  }

  /** Anhebung möglich: Automatik an, unter der Obergrenze, nicht gesperrt, GPU-Zeitmessung vorhanden */
  private raisePossible(): boolean {
    return this.autoQuality && !!this.onAutoQuality && !!this.autoTimer && !this.autoRaise.locked && qualityRank(this.quality) < qualityRank(this.autoCeiling);
  }

  setFov(fov: number): void {
    if (fov === this.camera.fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.pacer.force();
  }

  /** Verschiebt den Bildausschnitt horizontal (z. B. Charaktererstellung: Figur rechts der UI) */
  setViewOffset(fractionX: number): void {
    if (fractionX === this.viewOffsetX) return;
    this.viewOffsetX = fractionX;
    this.resize();
  }

  /**
   * Bildbedarf setzen (jedes Bild aufrufbar, kostet nichts ohne Wechsel). Beim Wechsel wird sofort ein Bild
   * gezeichnet; die dynamische Auflösung misst im neuen Modus neu.
   */
  setDemand(d: RenderDemand): void {
    const prev = this.pacer.demand;
    if (d === prev) return;
    this.pacer.setDemand(d);
    this.adaptive.setTarget(d === 'menu' ? MENU_FPS : this.fullTargetFps(), d !== 'menu');
    this.adaptive.skip(3);
    if (d === 'full' && prev !== 'covered') this.adaptive.boost(4);
    if (prev === 'menu' || d === 'menu') this.resize();
  }

  /** Zielbildrate der dynamischen Auflösung im Spiel: knapp unter der Obergrenze (60 → 55, 30 → 27,5) */
  private fullTargetFps(): number {
    const cap = this.pacer.cap;
    return cap > 0 && cap < 60 ? (cap * 55) / 60 : 55;
  }

  /** Einstellung „Bildrate“ */
  setFrameLimit(s: FrameLimitSetting): void {
    if (s === this.limiter.setting) return;
    this.limiter.setting = s;
    this.limiter.reset();
    this.applyFrameCap();
  }

  /** Akkubetrieb (Battery Status API) */
  setOnBattery(b: boolean): void {
    if (b === this.limiter.onBattery) return;
    this.limiter.onBattery = b;
    this.limiter.reset();
    this.applyFrameCap(true);
  }

  private applyFrameCap(announce = false): void {
    const cap = this.limiter.cap;
    if (cap === this.pacer.cap) return;
    this.pacer.cap = cap;
    if (this.pacer.demand === 'full') {
      this.adaptive.setTarget(this.fullTargetFps(), true);
      this.adaptive.skip(5);
    }
    if (announce || this.limiter.setting === 'auto') this.onFrameCap?.(cap, this.limiter.reason);
  }

  get renderDemand(): RenderDemand {
    return this.pacer.demand;
  }

  /** aktuelle Obergrenze der Bildrate im Spiel (0 = unbegrenzt) */
  get frameCap(): number {
    return this.pacer.cap;
  }

  /**
   * Szene/Bereich gewechselt (Spielstart, Regions- oder Raumwechsel): sofort zeichnen, die nächsten Bilder nicht
   * werten (Shader, Hochladen) und die dynamische Auflösung einige Sekunden schneller reagieren lassen.
   */
  sceneChanged(): void {
    this.pacer.force();
    this.adaptive.skip(8);
    this.adaptive.boost(6);
  }

  /** Nächstes Bild sicher zeichnen (z. B. nach einer sichtbaren Änderung bei verdecktem Bild) */
  invalidate(): void {
    this.pacer.force();
  }

  /** Nenn-Pixelverhältnis ohne dynamische Anteile (bestimmt MSAA) */
  private get basePixelRatio(): number {
    const p = qualityProfile(this.quality);
    const dpr = this.fixedSize ? 1 : window.devicePixelRatio || 1;
    const [w, h] = this.cssSize;
    // Pixelbudget der Stufe: höchstens so viele Pixel wie `maxPixels` (vor Nutzer-Skalierung/dynamischer Auflösung)
    const budget = w > 0 && h > 0 ? Math.sqrt(p.maxPixels / (w * h)) : Infinity;
    return Math.min(Math.min(dpr, p.pixelRatioCap) * p.pixelRatioFactor, budget) * this.renderScale;
  }

  /** Größe der Zeichenfläche in CSS-Pixeln (fest im Leistungstest, sonst Fenster) */
  private get cssSize(): [number, number] {
    return this.fixedSize ?? [window.innerWidth, window.innerHeight];
  }

  /**
   * Heldenerschaffung: Die Bühne zeigt nur eine Figur – billig genug für volle Schärfe auf jeder Stufe (sonst wirkt
   * die Vorschau auf „Niedrig“ pixelig). Ohne Qualitätsfaktor, Pixelbudget und dynamische Auflösung.
   */
  private studio = false;

  setStudio(on: boolean): void {
    if (on === this.studio) return;
    this.studio = on;
    this.resize();
  }

  /** Tatsächliches Pixelverhältnis (Gerät × Qualität × Nutzer × dynamisch × Menü) */
  get pixelRatio(): number {
    if (this.studio) return Math.max(MIN_PIXEL_RATIO, Math.min(this.fixedSize ? 1 : window.devicePixelRatio || 1, 1.5) * this.renderScale);
    const menu = this.pacer.demand === 'menu' ? MENU_SCALE : 1;
    return Math.max(MIN_PIXEL_RATIO, this.basePixelRatio * this.adaptive.scale * menu);
  }

  /**
   * Kantenglättung: MSAA nur bei niedriger Pixeldichte (hohe Dichte glättet selbst). MSAA ist zugleich die erste
   * Sparstufe: Sobald die dynamische Auflösung unter 1 geht oder das Menü gedrosselt läuft, ersetzt das billige
   * FXAA im Abschluss-Durchgang das MSAA (kein Neuübersetzen von Shadern, nur das Ziel wird neu angelegt).
   */
  private applyAntialias(): void {
    const p = qualityProfile(this.quality);
    const wanted = this.msaaOn && !p.taa && p.msaa > 0 && this.basePixelRatio < p.msaaMaxPixelRatio;
    const saving = this.adaptive.scale < 0.999 || this.pacer.demand === 'menu';
    const samples = wanted && !saving ? p.msaa : 0;
    this.post.setSamples(samples);
    // FXAA, solange kein MSAA glättet (Standard ab Mittel; auf Hoch auch, wenn MSAA aus ist oder gespart wird)
    this.post.setFxaa(samples === 0 && (p.fxaa || wanted));
  }

  /** Einstellung „Kantenglättung: MSAA“ (Standard aus = FXAA) */
  private msaaOn = false;

  setMsaa(on: boolean): void {
    if (on === this.msaaOn) return;
    this.msaaOn = on;
    this.resize();
  }

  /** Einstellung „Umgebungsverdeckung“ (Standard an; wirkt nur auf Stufen, deren Profil sie vorsieht) */
  setAo(on: boolean): void {
    this.post.setAo(on);
    this.invalidate();
  }

  /** Zahl der Größenwechsel (Leistungstest: wie oft die dynamische Auflösung Renderziele neu anlegt) */
  resizeCount = 0;

  resize(): void {
    this.resizeCount++;
    const [w, h] = this.cssSize;
    const pr = this.pixelRatio;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.applyAntialias();
    this.post.setSize(w, h, pr);
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;
    this.camera.aspect = w / h;
    if (this.viewOffsetX !== 0) this.camera.setViewOffset(w, h, -this.viewOffsetX * w, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    // Größenänderung leert den Zeichenpuffer → auch bei verdecktem Bild sofort neu zeichnen
    this.pacer.force();
  }

  /** Leistungstest: feste Zeichenfläche (z. B. 1920×1080) oder null für die Fenstergröße */
  setFixedSize(size: [number, number] | null): void {
    this.fixedSize = size;
    this.resize();
  }

  /** Größe der Zeichenfläche in Pixeln (Messung) */
  get drawingSize(): [number, number] {
    const v = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return [v.x, v.y];
  }

  /** Ist in diesem Bild zu zeichnen? (für optionales Überspringen teurer Aktualisierungen im Spiel) */
  frameDue(now = performance.now()): boolean {
    // Kontext verloren (Treiber-Neustart, GPU-Wechsel, Ruhezustand): nichts zeichnen, Spiel ruht bis zur Rückkehr;
    // ebenso, solange Shader vorab übersetzt werden (`hold`)
    if (this.contextLost || this.hold) return false;
    return this.pacer.due(now);
  }

  /**
   * WebGL-Kontext verloren? Browser und Treiber können ihn jederzeit entziehen (Grafiktreiber-Absturz oder
   * -Update, Wechsel der Grafikkarte am Laptop, Ruhezustand, zu viele Tabs mit WebGL). Pflicht für Browserspiele:
   * Verlust abfangen (`preventDefault`, sonst kommt er nie zurück), anhalten, nach der Rückkehr Shader und
   * Zeitmessung neu aufbauen. three.js lädt Geometrien, Texturen und Renderziele dann von selbst neu hoch.
   */
  contextLost = false;
  /** keine Bilder (Shader werden vorab übersetzt) – das letzte Bild bleibt stehen */
  hold = false;
  onContextLost: (() => void) | null = null;
  onContextRestored: (() => void) | null = null;

  private watchContext(canvas: HTMLCanvasElement): void {
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        this.contextLost = true;
        this.onContextLost?.();
      },
      false,
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.contextLost = false;
        // Abfrage-Objekte gehören zum alten Kontext
        this.autoTimer = null;
        this.autoTimerTried = false;
        if (this.adaptive.enabled || this.autoQuality) this.ensureAutoTimer();
        this.gpuRingN = 0;
        this.adaptive.skip(10);
        this.pacer.force();
        this.resize();
        this.onContextRestored?.();
      },
      false,
    );
  }

  /** Am Anfang jedes Bildes aufrufen (dt = Zeit seit dem letzten Bild in s) */
  frameStart(dt: number): void {
    const now = performance.now();
    this.managed = true;
    this.due = this.frameDue(now);
    if (!this.due) return;
    this.frameT0 = now;
    this.gpuTimer?.poll();
    this.autoTimer?.poll();
    // echter Abstand zum letzten gezeichneten Bild (das Spiel übergibt ein gedeckeltes dt)
    const last = this.pacer.lastDrawn;
    this.frameDt = last > 0 ? (now - last) / 1000 : dt;
    // Zähler gelten dann für das ganze Bild (Szene + Schatten + Nachbearbeitung) statt nur für den letzten Durchgang
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
  }

  /**
   * Bild zeichnen (mit Nachbearbeitung je Qualität) und die dynamische Auflösung nachführen. Ohne fälliges Bild
   * (Menü-/Fenster-Drosselung, unsichtbarer Tab) geschieht nichts – der Canvas zeigt weiter das letzte Bild.
   * `opts.post = false`: ohne Bloom/Farbabstimmung/Vignette (z. B. Charaktererstellung mit eigener
   * Lichtabstimmung); auf Mittel/Hoch trotzdem über das kantengeglättete HDR-Ziel.
   * @returns true, wenn gezeichnet wurde
   */
  /** Wird in diesem Durchlauf ein Bild gezeichnet (siehe `render`)? */
  get willDraw(): boolean {
    return !this.managed || this.due;
  }

  /**
   * Nebenszene (Heldenporträt) bildfüllend in den Canvas zeichnen – ohne Zeitmessung, Bildzählung und dynamische
   * Auflösung. Nur sinnvoll, wenn im selben Durchlauf noch das eigentliche Bild folgt (`willDraw`).
   */
  renderAside(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.post.enabled && !this.debugNoPost) this.post.render(scene, camera, { neutral: true });
    else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
    }
  }

  render(scene: THREE.Scene, camera: THREE.Camera, opts?: { post?: boolean }): boolean {
    if (this.managed && !this.due) {
      this.skippedFrames++;
      return false;
    }
    if (!this.managed && !this.renderer.info.autoReset) this.renderer.info.reset();
    // Leistungstest misst selbst; sonst die Automatik, solange eine Anhebung (oder die Bewährung danach) ansteht
    const timer = this.gpuTimer ?? (this.managed && (this.adaptive.enabled || this.raisePossible() || this.autoRaise.probation > 0) ? this.autoTimer : null);
    timer?.begin();
    sections.mark('rendern.szene');
    if (this.debugNoPost) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
    } else if (opts?.post === false) {
      if (this.post.enabled) this.post.render(scene, camera, { neutral: true });
      else {
        this.renderer.setRenderTarget(null);
        this.renderer.render(scene, camera);
      }
    } else this.post.render(scene, camera);
    timer?.end();
    sections.mark('rendern.rest');
    this.drawnFrames++;
    if (!this.managed) return true;
    const now = performance.now();
    const wasForced = this.pacer.drawn(this.frameT0);
    this.due = false;
    this.lastCpuMs = now - this.frameT0;
    // Messung nur bei gleichmäßigem Bildtakt (verdeckt: 5 Bilder/s sagen nichts über die Grafiklast)
    if (this.pacer.demand !== 'covered' && !wasForced) {
      let gpu: readonly number[] = NO_SAMPLES;
      if (this.gpuTimer) {
        // Leistungstest misst selbst: neue Werte nur mitlesen (seine Liste bleibt vollständig)
        const s = this.gpuTimer.samples;
        if (s.length < this.benchRead) this.benchRead = 0;
        if (s.length > this.benchRead) gpu = s.slice(this.benchRead);
        this.benchRead = s.length;
        this.feedGpuSamples(gpu);
        gpu = NO_SAMPLES;
      } else {
        if (this.autoTimer && this.autoTimer.samples.length) gpu = this.autoTimer.samples.splice(0);
        this.feedGpuSamples(gpu);
      }
      if (this.pacer.demand === 'full' && this.limiter.sample(this.frameDt, this.lastCpuMs, this.adaptive.gpuMs)) this.applyFrameCap();
      if (this.adaptive.sample(this.frameDt, this.lastCpuMs)) this.resize();
      this.checkAutoQuality(now);
      this.checkAutoRaise(now, gpu);
    }
    return true;
  }

  private checkAutoQuality(now: number): void {
    if (!this.autoQuality || !this.onAutoQuality || this.quality === 'low') return;
    // im Menü (Startphase, wirkt wie ein Messlauf) schneller, im Spiel vorsichtiger – ein Wechsel übersetzt Shader neu
    const need = this.pacer.demand === 'menu' ? AUTO_QUALITY_WINDOWS : AUTO_QUALITY_WINDOWS * 2;
    if (this.adaptive.floorSlow < need || now < this.autoBlockedUntil) return;
    this.adaptive.floorSlow = 0;
    this.autoBlockedUntil = now + 8000;
    this.autoSteps++;
    // nach einer Absenkung nie wieder automatisch anheben (kein Hin und Her)
    this.autoRaise.lock();
    this.onAutoQuality(lowerQuality(this.quality), 'down');
  }

  /** Anhebung bei Reserve bzw. Rücknahme, wenn die angehobene Stufe die Bewährung nicht besteht */
  private checkAutoRaise(now: number, gpu: readonly number[]): void {
    if (!this.autoQuality || !this.onAutoQuality || this.gpuTimer) return;
    // nur im Spiel (Menü und Dialog-Szenen sind billiger als die Welt); verdeckt/gedrosselt zählt nicht
    const inGame = this.pacer.demand === 'full';
    const v = this.autoRaise.sample(this.frameDt, this.lastCpuMs, gpu, this.adaptive.enabled ? this.adaptive.scale : 1, inGame && this.raisePossible());
    if (v === 'none') return;
    this.autoSteps++;
    this.autoBlockedUntil = now + 8000;
    if (v === 'revert') this.onAutoQuality(lowerQuality(this.quality), 'down');
    else this.onAutoQuality(higherQuality(this.quality), 'up');
  }

  /** Kennzahlen der Pipeline (Messung, Anzeige) */
  stats(): { quality: GraphicsQuality; pixelRatio: number; adaptiveScale: number; msaa: number; ao: boolean; post: boolean; bloom: boolean; demand: RenderDemand; drawn: number; skipped: number; autoSteps: number } {
    return {
      quality: this.quality,
      pixelRatio: Math.round(this.renderer.getPixelRatio() * 1000) / 1000,
      adaptiveScale: this.adaptive.scale,
      msaa: this.post.msaa,
      ao: this.post.ao,
      post: this.post.enabled,
      bloom: this.post.bloomStrength > 0,
      demand: this.pacer.demand,
      drawn: this.drawnFrames,
      skipped: this.skippedFrames,
      autoSteps: this.autoSteps,
    };
  }
}

/** so viele langsame Messfenster in Folge am Auflösungsminimum lösen im Menü eine automatische Abstufung aus (im Spiel doppelt so viele) */
const AUTO_QUALITY_WINDOWS = 3;
const NO_SAMPLES: readonly number[] = [];

/**
 * Bildtakt für „Rendern nur bei Bedarf“ (reine Logik, ohne WebGL testbar): Im Spiel jedes Bild, im Menü höchstens
 * `MENU_FPS`, bei verdeckter Szene `COVERED_FPS`, bei unsichtbarem Tab gar nicht. `force()` erzwingt das nächste
 * Bild (Größenänderung leert den Zeichenpuffer, Einstellungen sollen sofort sichtbar werden).
 */
export class FramePacer {
  demand: RenderDemand = 'full';
  hidden = false;
  /** Obergrenze im Spiel (Bilder/s, 0 = Bildwiederholrate; siehe FrameLimiter) */
  cap = 0;
  private forced = true;
  private last = 0;

  /** Zeitpunkt (ms) des letzten gezeichneten Bildes, 0 = noch keins */
  get lastDrawn(): number {
    return this.last;
  }

  setDemand(d: RenderDemand): void {
    if (d === this.demand) return;
    this.demand = d;
    this.forced = true;
  }

  setHidden(h: boolean): void {
    if (h === this.hidden) return;
    this.hidden = h;
    // nach dem Zurückkehren sofort ein Bild; der lange Abstand zählt nicht als Bildzeit
    if (!h) {
      this.forced = true;
      this.last = 0;
    }
  }

  force(): void {
    this.forced = true;
  }

  /** Höchstbildrate im aktuellen Bedarf (0 = unbegrenzt) */
  get maxFps(): number {
    return this.demand === 'menu' ? MENU_FPS : this.demand === 'covered' ? COVERED_FPS : this.cap;
  }

  due(now: number): boolean {
    if (this.hidden) return false;
    if (this.forced || this.last === 0) return true;
    const fps = this.maxFps;
    if (fps <= 0) return true;
    // kleine Toleranz, damit 30 Bilder/s bei 60 Hz nicht auf 20 Bilder/s fallen
    return now - this.last >= 1000 / fps - 4;
  }

  /** Bild wurde gezeichnet (Startzeit des Bildes); Rückgabe: war es ein erzwungenes Bild? */
  drawn(now: number): boolean {
    const f = this.forced || this.last === 0;
    this.forced = false;
    this.last = now;
    return f;
  }
}

/**
 * Dynamische Render-Skalierung nach Bildzeit (Ziel ≈ 55 fps) mit Hysterese:
 * - senkt in 10-%-Schritten, wenn zwei 1-s-Fenster in Folge langsamer als 48 fps waren und die CPU-Zeit
 *   deutlich unter der Bildzeit liegt (sonst bremst die CPU – kleinere Auflösung hilft dann nicht);
 * - hebt in 5-%-Schritten erst nach 6 s stabil über 58 fps; führt ein Anheben binnen 4 s wieder zum Senken,
 *   bleibt das Anheben 30 s gesperrt (kein Pendeln an der Grenze).
 * Ergänzungen (PERF2):
 * - `boost(s)`: nach Spielstart/Bereichs- oder Qualitätswechsel einige Sekunden halb so lange Messfenster und ein
 *   anteiliger Schritt (Pixelzahl ∝ Skalierung², Ziel: Bildzeit aufs Ziel) – findet die passende Stufe in ~1–2 s.
 * - `skip(n)`: die nächsten n Bilder nicht werten (Ladeschluckauf, Shader).
 * - `setTarget(fps, raise)`: anderes Ziel (Menü mit 30 Bildern/s, dann ohne Anheben).
 * - `verify`: Wirkungskontrolle – bringen drei Absenkungen in Folge keine kürzere Bildzeit (Bildwiederholrate
 *   gedeckelt, CPU/Treiber bremst), kehrt die Skalierung auf 1 zurück und das Senken ruht 60 s.
 * - `floorSlow`: Zahl langsamer Fenster in Folge am Minimum (für die automatische Qualität).
 */
export class AdaptiveResolution {
  enabled = false;
  scale = 1;
  readonly min = 0.5;
  /** Wirkungskontrolle (siehe oben); aus = Verhalten ohne Kontrolle */
  verify = false;
  /** langsame, grafikgebundene Fenster in Folge am Minimum */
  floorSlow = 0;
  /** mittlere Bildzeit (ms) des letzten Messfensters */
  lastFrameMs = 0;
  private acc = 0;
  private frames = 0;
  private cpuAcc = 0;
  private slow = 0;
  private fast = 0;
  private sinceRaise = Infinity;
  private blockedUntil = 0;
  private dropBlockedUntil = 0;
  private clock = 0;
  private boostLeft = 0;
  private skipN = 0;
  private targetFps = 55;
  private allowRaise = true;
  /** Bildzeit vor der letzten Absenkung (Wirkungskontrolle) */
  private msBeforeDrop = 0;
  private noGain = 0;
  /** Zahl der Sperren nach wirkungslosen Absenkungen (Sitzung): jede weitere sperrt doppelt so lange */
  private noGainEpisodes = 0;
  /**
   * Wirkungskontrolle der Anhebung bei „freier“ GPU (unter dem Ziel, CPU-gebunden): Onboard-Grafik teilt sich Strom-
   * budget und Speicherbandbreite mit der CPU – mehr Pixel können die Bildzeit dann doch verlängern. Wird das Bild nach
   * so einer Anhebung langsamer, geht es zurück, und diese Anhebung ruht (30 s, dann doppelt so lange).
   */
  private msBeforeIdleRaise = 0;
  private idleRaiseBlockedUntil = 0;
  private idleRaiseEpisodes = 0;
  /**
   * GPU-Zeit je Bild (ms, Median des letzten Messfensters), falls gemessen – sonst NaN. Liegt sie deutlich unter dem
   * Bildbudget, bremst die CPU (Zeichenaufrufe, Spiel-Logik): kleinere Auflösung brächte nichts.
   */
  gpuMs = NaN;

  reset(): void {
    this.scale = 1;
    this.msBeforeIdleRaise = 0;
    this.acc = this.frames = this.cpuAcc = this.slow = this.fast = 0;
    this.sinceRaise = Infinity;
    this.blockedUntil = 0;
    this.dropBlockedUntil = 0;
    this.floorSlow = 0;
    this.msBeforeDrop = 0;
    this.noGain = 0;
  }

  /** einige Sekunden schneller reagieren (kürzere Fenster, anteiliger Schritt) */
  boost(seconds: number): void {
    this.boostLeft = Math.max(this.boostLeft, seconds);
    this.acc = this.frames = this.cpuAcc = 0;
  }

  /** die nächsten n Bilder nicht werten */
  skip(n: number): void {
    this.skipN = Math.max(this.skipN, n);
  }

  /** Ziel-Bildrate; `raise = false`: nur senken (gedeckelte Bildrate, z. B. Menü) */
  setTarget(fps: number, raise: boolean): void {
    this.targetFps = fps;
    this.allowRaise = raise;
    this.acc = this.frames = this.cpuAcc = this.slow = this.fast = 0;
  }

  /** Rückgabe true, wenn sich `scale` geändert hat */
  sample(dt: number, cpuMs: number): boolean {
    if (!this.enabled) return false;
    // Ausreißer (Ladepausen, verdeckter Tab) nicht werten
    if (dt <= 0 || dt > 0.25) return false;
    if (this.skipN > 0) {
      this.skipN--;
      return false;
    }
    this.clock += dt;
    this.sinceRaise += dt;
    this.acc += dt;
    this.cpuAcc += cpuMs;
    this.frames++;
    const boosting = this.boostLeft > 0;
    if (boosting) this.boostLeft -= dt;
    if (this.acc < (boosting ? 0.5 : 1)) return false;
    const frameMs = (this.acc * 1000) / this.frames;
    const cpu = this.cpuAcc / this.frames;
    this.acc = this.cpuAcc = this.frames = 0;
    this.lastFrameMs = frameMs;
    // grafikgebunden? Mit GPU-Zeitmessung direkt (GPU-Zeit nahe am Bildbudget), sonst geschätzt über die CPU-Zeit
    const gpuBound = Number.isFinite(this.gpuMs) ? this.gpuMs > (1000 / this.targetFps) * 0.8 : cpu < frameMs * 0.7;
    // Schwellen relativ zum Ziel (55 fps → langsamer als 48, schneller als 58)
    const slowMs = 1000 / ((this.targetFps * 48) / 55);
    const fastMs = 1000 / ((this.targetFps * 58) / 55);
    const isSlow = frameMs > slowMs && gpuBound;

    // Wirkungskontrolle der letzten Absenkung
    if (this.verify && this.msBeforeDrop > 0) {
      if (frameMs > this.msBeforeDrop * 0.97) this.noGain++;
      else this.noGain = 0;
      this.msBeforeDrop = 0;
      if (this.noGain >= 3) {
        this.noGain = 0;
        // jede weitere wirkungslose Runde sperrt doppelt so lange (60 s … 16 min): kein periodisches „Pumpen“ der
        // Auflösung auf CPU-gebundenen Rechnern
        this.dropBlockedUntil = this.clock + 60 * 2 ** Math.min(4, this.noGainEpisodes++);
        this.slow = this.fast = this.floorSlow = 0;
        if (this.scale !== 1) {
          this.scale = 1;
          return true;
        }
        return false;
      }
    }

    // Wirkungskontrolle der letzten Anhebung bei freier GPU
    if (this.msBeforeIdleRaise > 0) {
      const before = this.msBeforeIdleRaise;
      this.msBeforeIdleRaise = 0;
      if (frameMs > before * 1.06 && frameMs > fastMs) {
        this.idleRaiseBlockedUntil = this.clock + 30 * 2 ** Math.min(5, this.idleRaiseEpisodes++);
        this.fast = 0;
        this.scale = Math.max(this.min, Math.round((this.scale - 0.05) * 100) / 100);
        return true;
      }
    }

    const atFloor = this.scale <= this.min + 1e-6;
    this.floorSlow = isSlow && atFloor ? this.floorSlow + 1 : 0;

    // Grafikkarte nachweislich unterfordert (gemessen): Auflösung darf zurück nach oben, auch wenn die Bildrate
    // an der CPU hängt – sonst bliebe das Bild nach einer grafiklastigen Szene unnötig unscharf
    const gpuIdle = Number.isFinite(this.gpuMs) && this.gpuMs < (1000 / this.targetFps) * 0.55 && this.clock >= this.idleRaiseBlockedUntil;
    if (isSlow) {
      this.slow++;
      this.fast = 0;
    } else if (frameMs < fastMs || gpuIdle) {
      this.fast++;
      this.slow = 0;
    } else {
      this.slow = 0;
      this.fast = 0;
    }
    const canDrop = !atFloor && this.clock >= this.dropBlockedUntil;
    if (boosting && isSlow && canDrop) {
      // anteilig: Pixelzahl ∝ Skalierung² – Ziel ist die Bildzeit an der Langsam-Schwelle
      const k = Math.sqrt(Math.min(1, (1000 / this.targetFps) / frameMs));
      const next = Math.max(this.min, Math.min(this.scale - 0.05, Math.round(this.scale * k * 100) / 100));
      return this.drop(next, frameMs);
    }
    if (this.slow >= 2 && canDrop) {
      if (this.sinceRaise < 4) this.blockedUntil = this.clock + 30;
      return this.drop(Math.max(this.min, Math.round((this.scale - 0.1) * 100) / 100), frameMs);
    }
    if (this.allowRaise && !boosting && this.fast >= (gpuIdle ? 2 : 6) && this.scale < 1 && this.clock >= this.blockedUntil) {
      // Anhebung nur wegen freier GPU (Ziel verfehlt): Wirkung im nächsten Fenster prüfen
      if (frameMs >= fastMs) this.msBeforeIdleRaise = frameMs;
      this.scale = Math.min(1, Math.round((this.scale + 0.05) * 100) / 100);
      this.fast = 0;
      this.sinceRaise = 0;
      return true;
    }
    return false;
  }

  private drop(next: number, frameMs: number): boolean {
    this.scale = next;
    this.slow = 0;
    if (this.verify) this.msBeforeDrop = frameMs;
    return true;
  }
}

/**
 * Schattenkarte der Sonne nur bei Bedarf neu zeichnen (Rolle P).
 *
 * Neu gezeichnet wird, wenn sich die Schattenkamera verschoben hat (Spieler bewegt sich), die Lichtrichtung
 * sich merklich ändert, ein angemeldetes bewegliches Objekt im Schattenbereich sich bewegt/dreht/ein- oder
 * ausgeblendet wird, `invalidate()` gerufen wurde (Türen, Bereichswechsel) – sonst nur jedes n-te Bild
 * (Wind in den Bäumen, Atembewegung; n = `shadowIdleEvery` des Qualitätsprofils). In Innenräumen gar nicht
 * (die Sonne leuchtet dort mit Intensität 0).
 * Schattentyp je Stufe setzt `Graphics.setQuality` (Hoch/Mittel PCF, Niedrig Basic), Kartengröße und
 * Reichweite die Himmels-/Schattenmodule (siehe `quality.ts`).
 */
export class ShadowScheduler {
  /** aus = jedes Bild neu (Verhalten ohne Planer) */
  enabled = true;
  /** Zähler: neu gezeichnete Schattenkarten (Messung) */
  updates = 0;
  private tracked = new Map<THREE.Object3D, Float64Array>();
  private lastCenter = new THREE.Vector3(Infinity, 0, 0);
  private lastDir = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private since = 0;
  private dirty = true;
  private idleEvery = qualityProfile('high').shadowIdleEvery;
  private moveEvery = qualityProfile('high').shadowMoveEvery;
  /** Radius (m) um den Fokus, in dem bewegte Objekte die Schattenkarte auffrischen */
  range = 60;

  setQuality(q: GraphicsQuality): void {
    this.idleEvery = qualityProfile(q).shadowIdleEvery;
    this.moveEvery = qualityProfile(q).shadowMoveEvery;
    this.dirty = true;
  }

  track(o: THREE.Object3D): void {
    if (!this.tracked.has(o)) this.tracked.set(o, new Float64Array([NaN, 0, 0, 0, 0]));
  }

  untrack(o: THREE.Object3D): void {
    if (this.tracked.delete(o)) this.dirty = true;
  }

  invalidate(): void {
    this.dirty = true;
  }

  update(sun: THREE.DirectionalLight, interior: boolean, focus: THREE.Vector3): void {
    const sh = sun.shadow;
    if (!this.enabled) {
      sh.autoUpdate = true;
      return;
    }
    sh.autoUpdate = false;
    if (interior || !sun.castShadow || !sun.visible) {
      sh.needsUpdate = false;
      this.dirty = true;
      return;
    }
    let need = this.dirty || sh.map === null;
    const t = sun.target.position;
    if (!need && !t.equals(this.lastCenter)) need = true;
    this.dir.subVectors(sun.position, t).normalize();
    if (!need && this.dir.dot(this.lastDir) < 0.99999) need = true;
    const r2 = this.range * this.range;
    let moved = false;
    for (const [o, s] of this.tracked) {
      const vis = o.visible && !!o.parent;
      const p = o.position;
      const ry = o.rotation.y;
      const inRange = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 < r2;
      const visF = vis ? 1 : 0;
      if (s[4] !== visF || (vis && inRange && (Math.abs(s[0] - p.x) > 0.004 || Math.abs(s[1] - p.y) > 0.004 || Math.abs(s[2] - p.z) > 0.004 || Math.abs(s[3] - ry) > 0.004))) {
        if (s[4] !== visF) need = true;
        else if (inRange) moved = true;
      }
      s[0] = p.x;
      s[1] = p.y;
      s[2] = p.z;
      s[3] = ry;
      s[4] = visF;
    }
    this.since++;
    if (this.since >= this.idleEvery) need = true;
    // nur Figuren bewegt: gedrosselt je Stufe (Hoch jedes Bild)
    if (moved && this.since >= this.moveEvery) need = true;
    if (need) {
      sh.needsUpdate = true;
      this.since = 0;
      this.dirty = false;
      this.updates++;
      this.lastCenter.copy(t);
      this.lastDir.copy(this.dir);
    }
  }

  /** feine Karte nahe der Figur (Ultra): zusammen mit der weiten Karte oder wenn ihr Ausschnitt weiterrückt */
  updateNear(near: THREE.DirectionalLight, sun: THREE.DirectionalLight, interior: boolean, portrait: number): void {
    if (!near.visible) return;
    const sh = near.shadow;
    sh.autoUpdate = false;
    sh.needsUpdate = portrait > 0 || (!interior && (sun.shadow.needsUpdate || sh.map === null || !near.target.position.equals(this.lastNear)));
    if (sh.needsUpdate) this.lastNear.copy(near.target.position);
  }
  private lastNear = new THREE.Vector3(Infinity, 0, 0);
}

/**
 * Begrenzter Pool echter Punktlichter, die den nächstgelegenen aktiven Lichtankern zugewiesen werden.
 * (Viele Laternen/Kerzen bleiben so bezahlbar.)
 */
/** eigene Lichter im Pool (Vorrang: Gesichtslicht vor Lichtkugel vor Laterne) */
export type LightOverride = 'key' | 'orb' | 'lantern';
const OVERRIDE_ORDER: readonly LightOverride[] = ['key', 'orb', 'lantern'];

export class LightPool {
  private lights: THREE.PointLight[] = [];
  private assigned: (LightAnchor | null)[] = [];
  private timer = 0;
  private flickerSeed: number[] = [];
  /** Helligkeitsfaktor (abgestimmt auf die Lichtwerte der Builder) */
  intensityScale = 3;
  /** Anzahl gleichzeitig genutzter Lichter (Qualitätsstufe) */
  private max: number;

  constructor(scene: THREE.Scene, count = 10) {
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.4);
      l.name = `lightpool.${i}`;
      l.castShadow = false;
      // Feste Anzahl sichtbarer Lichter: Ungenutzte bleiben sichtbar mit Intensität 0 – so ändert sich die
      // Lichterzahl im Shader nie (keine Neukompilierung aller Materialien beim Tag/Nacht- oder Raumwechsel).
      l.visible = true;
      l.position.set(0, -1000, 0);
      scene.add(l);
      this.lights.push(l);
      this.assigned.push(null);
      this.flickerSeed.push(Math.random() * 100);
    }
    this.max = count;
  }

  /** Begrenzt die Zahl aktiver Lichter (weniger Lichter = günstigere Shader auf schwacher Hardware) */
  setMax(n: number): void {
    this.max = Math.max(1, Math.min(this.lights.length, n));
    // nur hier ändert sich die Zahl der Lichter (Qualitätswechsel)
    for (let i = 0; i < this.lights.length; i++) this.lights[i].visible = i < this.max;
    this.timer = 0;
  }

  /** Lichterzahl laut Qualitätsprofil (`pointLights`) */
  setQuality(q: GraphicsQuality): void {
    this.setMax(qualityProfile(q).pointLights);
  }

  /** Anzahl gerade leuchtender Lichter (Messung) */
  get activeCount(): number {
    let n = 0;
    for (let i = 0; i < this.max; i++) if (this.assigned[i]) n++;
    return n;
  }

  private off(l: THREE.PointLight): void {
    l.intensity = 0;
    l.distance = 0.01;
    l.position.set(0, -1000, 0);
  }

  /**
   * @param anchors alle Anker des aktiven Bereichs
   * @param isActive Filter (Nacht, Handle sichtbar …)
   */
  update(dt: number, time: number, focus: THREE.Vector3, anchors: LightAnchor[], isActive: (a: LightAnchor) => number): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.3;
      const scored = anchors
        .map((a) => ({ a, w: isActive(a), d: a.pos.distanceToSquared(focus) }))
        .filter((x) => x.w > 0.01 && x.d < 70 * 70)
        .sort((p, q) => p.d - q.d)
        .slice(0, this.max);
      for (let i = 0; i < this.lights.length; i++) this.assigned[i] = scored[i]?.a ?? null;
      this.weights = scored.map((s) => s.w);
    }
    // eigene Lichter (Gesicht, Lichtkugel, Laterne) belegen die letzten Plätze – ersetzen die fernsten Ankerlichter
    let slot = this.max - 1;
    this.slotOf.fill(-1);
    for (let k = 0; k < OVERRIDE_ORDER.length && slot >= 0; k++) {
      const o = this.overrides[OVERRIDE_ORDER[k]];
      if (o.intensity > 0) this.slotOf[k] = slot--;
    }
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i];
      const k = this.slotOf.indexOf(i);
      if (k >= 0) {
        const o = this.overrides[OVERRIDE_ORDER[k]];
        l.position.copy(o.pos);
        l.color.setHex(o.color);
        l.distance = o.distance;
        l.intensity = o.intensity;
        continue;
      }
      const a = this.assigned[i];
      if (!a || i >= this.max) {
        this.off(l);
        continue;
      }
      const w = this.weights[i] ?? 1;
      l.position.copy(a.pos);
      l.color.setHex(a.color);
      l.distance = a.distance * 1.2;
      let f = 1;
      if (a.flicker) {
        const s = this.flickerSeed[i];
        f = 0.85 + 0.1 * Math.sin(time * 9.1 + s) + 0.06 * Math.sin(time * 23.7 + s * 2.3);
      }
      l.intensity = a.intensity * this.intensityScale * w * f;
    }
  }

  private weights: number[] = [];

  /**
   * Eigene Lichter statt zusätzlicher `PointLight`s: Gesichtslicht im Gespräch, Lichtkugel (Fähigkeit), Laterne der
   * Spielfigur. Jedes aktive belegt einen der letzten Plätze des Pools (Vorrang in `OVERRIDE_ORDER`). Ein eigenes,
   * ein- und ausgeschaltetes Licht änderte die Lichterzahl im Shader – jedes beleuchtete Material bekäme ein zweites
   * Programm (Messung: 4 statt 5 Lichter verdoppelten die Programme; Neuübersetzung beim Einschalten der Laterne).
   */
  private readonly overrides: Record<LightOverride, { pos: THREE.Vector3; intensity: number; color: number; distance: number }> = {
    key: { pos: new THREE.Vector3(), intensity: 0, color: 0xffe8d2, distance: 3 },
    orb: { pos: new THREE.Vector3(), intensity: 0, color: 0xffd890, distance: 10 },
    lantern: { pos: new THREE.Vector3(), intensity: 0, color: 0xffc070, distance: 10 },
  };
  private readonly slotOf: number[] = OVERRIDE_ORDER.map(() => -1);

  /** Eigenes Licht setzen (Intensität 0 = aus) */
  setOverride(id: LightOverride, pos: THREE.Vector3 | null, intensity: number, color?: number, distance?: number): void {
    const o = this.overrides[id];
    if (pos) o.pos.copy(pos);
    o.intensity = pos ? Math.max(0, intensity) : 0;
    if (color !== undefined) o.color = color;
    if (distance !== undefined) o.distance = distance;
  }

  /** Licht, das an einem Ort schon ankommt (ohne das Gesichtslicht selbst, siehe faceLight.ts) */
  levelAt(pos: THREE.Vector3, hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight): number {
    const k = this.slotOf[OVERRIDE_ORDER.indexOf('key')];
    return lightAtFace(pos, hemi, sun, this.lights, k >= 0 ? this.lights[k] : null);
  }

  /** Seite, von der mehr Lampenlicht kommt: +1 in Richtung (sx, sz), sonst −1 (das Gesichtslicht kommt von dort) */
  brighterSide(at: THREE.Vector3, sx: number, sz: number): 1 | -1 {
    let e = 0;
    this.assigned.forEach((a, i) => {
      if (!a || this.slotOf.includes(i)) return;
      const dx = a.pos.x - at.x, dz = a.pos.z - at.z, d2 = dx * dx + dz * dz + (a.pos.y - at.y) ** 2;
      e += (a.intensity * (dx * sx + dz * sz)) / Math.max(0.3, d2 * Math.sqrt(d2));
    });
    return e < 0 ? -1 : 1;
  }

  /** Stärke eines eigenen Lichts (0 = aus) */
  overrideIntensity(id: LightOverride): number {
    return this.overrides[id].intensity;
  }

  /**
   * Gesichtslicht setzen (Intensität 0 = aus). Es ersetzt das am weitesten entfernte Ankerlicht – die Zahl der
   * Lichter im Shader bleibt gleich (kein Neubau der Materialien, keine Zusatzkosten je Bildpunkt).
   */
  setKey(pos: THREE.Vector3, intensity: number, color = 0xffe8d2, distance = 3): void {
    this.setOverride('key', pos, intensity, color, distance);
  }

  clear(): void {
    for (let i = 0; i < this.lights.length; i++) {
      this.off(this.lights[i]);
      this.assigned[i] = null;
    }
    this.timer = 0;
  }
}
