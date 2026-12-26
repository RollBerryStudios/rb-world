import * as THREE from 'three';
import { sections } from '../perf/sections';
import { qualityProfile, qualityRank } from '../quality';
import { AO_BLUR_FRAG, AO_COMMON, AO_COMPOSITE, AO_FADE_END, AO_FADE_START, AO_FRAG, AO_RADIUS, AO_STRENGTH } from './ao';
import { DOF_BLUR_FRAG, DOF_COMPOSITE, DOF_MAX, DOF_PRE_FRAG, DOF_RADIUS } from './dof';
import { createGrade, gradeFor, gradeInput } from './grade';
import { inScene, lateObjects } from './late';
import { UltraPasses, type ShaftLight } from './ultra';

export { createGrade, gradeFor, gradeInput, type Grade, type GradeInput } from './grade';

export type PostQuality = 'low' | 'medium' | 'high' | 'ultra';

/**
 * Nachbearbeitung (Rolle P, überarbeitet in PERF2): ACES-Tonemapping mit Farbabstimmung je Tageszeit, sanfter
 * Bloom für Laternen/Feuer/Magie/Fenster, Vignette und ein steuerbarer Gefahr-/Treffer-Rand mit Herzschlag.
 *
 * Ablauf (Mittel/Hoch): Szene → HDR-Ziel (HalfFloat, MSAA nur bei niedriger Pixeldichte, Tiefentextur) →
 * Bloom-Kette ab viertel Auflösung (Dual-Filter: abwärts 5 Abgriffe, aufwärts 8 Abgriffe, additiv; entfällt ganz,
 * wenn die Bloom-Stärke unter der Schwelle des Profils liegt) → genau ein Vollbild-Durchgang auf den Bildschirm
 * (Tonemapping, Farbabstimmung, Vignette, Gefahr, sRGB, Dithering). Weitere Kopien gibt es nicht; mit MSAA löst
 * three das Ziel einmal auf (Farbe + Tiefe), ohne MSAA wird direkt in die Texturen gezeichnet.
 * Himmelspixel (Tiefe = fern) werden wie bisher NICHT tonegemappt – die Himmelskuppel sieht exakt aus wie ohne
 * Nachbearbeitung.
 *
 * Niedrig: Die Szene wird direkt gerendert (kein Zwischenziel, Tonemapping im Material-Shader). Nur solange
 * Gefahr/Treffer aktiv sind, legt ein einzelner Überblend-Durchgang den roten Rand über das Bild.
 *
 * Neutral (`render(…, { neutral: true })`, z. B. Charaktererstellung): gleicher Weg über das MSAA-Ziel, aber ohne
 * Bloom, Farbabstimmung, Vignette und Gefahr – sieht aus wie direktes Rendern, nur kantengeglättet.
 *
 * Umgebungsverdeckung (LICHT 1, nur Stufen mit `ao`): zwei Durchgänge in halber Auflösung aus der Tiefentextur
 * (siehe ao.ts); der Abschluss-Durchgang multipliziert das Ergebnis vor dem Tonemapping ins Bild – auch neutral.
 *
 * „Ultra“ (3.4, Stufen mit `taa`): Verdeckung mit Lichtabprall, Dunst und ruhige Kanten, siehe ultra.ts – dafür entfallen
 * dort die einfache Verdeckung und FXAA.
 *
 * Schärfentiefe (LICHT 1, nur Stufen mit `dof` und nur im Gespräch, siehe dof.ts): Unschärfe-Ebene in halber
 * Auflösung, im Abschluss-Durchgang je Pixel nach dessen Entfernung zur Schärfe-Ebene beigemischt.
 */
export class PostPipeline {
  private q: PostQuality = 'high';
  private w = 1;
  private h = 1;
  /** gewünschte MSAA-Stufen (von `Graphics` je effektivem Pixelverhältnis gesetzt) */
  private samples = 4;
  private bloomLevels = 4;
  private bloomMinStrength = 0;
  /** Kantenglättung im Abschluss-Durchgang (FXAA, ergänzt bzw. ersetzt MSAA) */
  private fxaa = false;
  /** Umgebungsverdeckung: laut Profil möglich / vom Nutzer gewünscht (Einstellung) */
  private aoProfile = false;
  private aoWanted = true;
  private aoSamples = 0;
  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private bloomRT: THREE.WebGLRenderTarget[] = [];
  /** Verdeckung in halber Auflösung: [0] roh, [1] geglättet */
  private aoRT: THREE.WebGLRenderTarget[] = [];
  /** Schärfentiefe: laut Profil möglich; Unschärfe-Ebene in halber Auflösung (zwei Ziele im Wechsel, bei Bedarf) */
  private dofProfile = false;
  private dofRT: THREE.WebGLRenderTarget[] = [];
  private focusDist = 2;
  private focusK = 0;
  private readonly quad: THREE.Mesh;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly prefilterMat: THREE.ShaderMaterial;
  private readonly downMat: THREE.ShaderMaterial;
  private readonly upMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly overlayMat: THREE.ShaderMaterial;
  private readonly aoMat: THREE.ShaderMaterial;
  private readonly aoBlurMat: THREE.ShaderMaterial;
  private readonly dofPreMat: THREE.ShaderMaterial;
  private readonly dofBlurMat: THREE.ShaderMaterial;
  /** Zähler: Bilder mit Schärfentiefe (Messung) */
  dofFrames = 0;
  /** Zähler: Bilder mit Umgebungsverdeckung (Messung) */
  aoFrames = 0;
  private night = 0;
  private interior = false;
  private dangerTarget = 0;
  private danger = 0;
  private hit = 0;
  private beat = 0;
  private lastT = -1;
  /** Ergebnis der Farbabstimmung (wiederverwendet) */
  private readonly grade = createGrade();
  private ultra: UltraPasses | null = null;
  private readonly lateScene = new THREE.Scene();
  /** Sonnenlicht für den Dunst (nur „Ultra“; `null` = kein Dunst) */
  shaftLight: ShaftLight | null = null;
  /** Bloom-Stärke (0 = aus); wird aus Tageszeit/Innenraum abgeleitet, Faktor für eigene Abstimmung */
  bloomScale = 1;
  /** Zähler: Bilder mit Bloom-Kette (Messung) */
  bloomFrames = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const mk = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending, transparent: blending !== THREE.NoBlending, toneMapped: false, fog: false });
    this.prefilterMat = mk(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.5 } });
    this.downMat = mk(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.upMat = mk(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } }, THREE.AdditiveBlending);
    this.compositeMat = mk(COMPOSITE, {
      tScene: { value: null },
      tDepth: { value: null },
      tBloom: { value: null },
      uBloom: { value: 0 },
      uExposure: { value: 1 },
      uSaturation: { value: 1 },
      uContrast: { value: 1 },
      uShadowTint: { value: new THREE.Color(1, 1, 1) },
      uHighTint: { value: new THREE.Color(1, 1, 1) },
      uVignette: { value: 0.13 },
      uDanger: { value: 0 },
      uAspect: { value: 1 },
      uUseBloom: { value: 0 },
      uFxaa: { value: 0 },
      uTexel: { value: new THREE.Vector2(1, 1) },
      tAo: { value: null },
      uAo: { value: 0 },
      uProj: { value: new THREE.Vector4(1, 1, 0, 0) },
      uNearFar: { value: new THREE.Vector2(0.1, 1000) },
      uFadeEnd: { value: AO_FADE_END },
      tDof: { value: null },
      uDof: { value: new THREE.Vector2(2, 0) },
      uUltra: { value: 0 },
    });
    this.dofPreMat = mk(DOF_PRE_FRAG(AO_COMMON), {
      tScene: { value: null },
      tDepth: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uDof: this.compositeMat.uniforms.uDof,
      uProj: this.compositeMat.uniforms.uProj,
      uNearFar: this.compositeMat.uniforms.uNearFar,
      uFadeEnd: this.compositeMat.uniforms.uFadeEnd,
    });
    this.dofBlurMat = mk(DOF_BLUR_FRAG, { tSrc: { value: null }, uStep: { value: new THREE.Vector2() } });
    this.aoMat = mk(AO_FRAG, {
      tDepth: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uRadius: { value: AO_RADIUS },
      uFade: { value: new THREE.Vector2(AO_FADE_START, AO_FADE_END) },
      uProj: this.compositeMat.uniforms.uProj,
      uNearFar: this.compositeMat.uniforms.uNearFar,
      uFadeEnd: this.compositeMat.uniforms.uFadeEnd,
    });
    this.aoMat.defines = { AO_SAMPLES: 8 };
    this.aoBlurMat = mk(AO_BLUR_FRAG, { tAo: { value: null }, uProj: this.compositeMat.uniforms.uProj, uNearFar: this.compositeMat.uniforms.uNearFar, uFadeEnd: this.compositeMat.uniforms.uFadeEnd });
    const cu = this.compositeMat.uniforms;
    this.mkUltra = () => new UltraPasses(mk, (m, t) => this.drawQuad(m, t, false), { uProj: cu.uProj, uNearFar: cu.uNearFar, uFadeEnd: cu.uFadeEnd });
    this.lateScene.matrixAutoUpdate = this.lateScene.matrixWorldAutoUpdate = false;
    this.overlayMat = mk(OVERLAY, { uDanger: { value: 0 }, uAspect: { value: 1 } }, THREE.NormalBlending);
    const ext = renderer.extensions;
    this.supported = ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float');
    this.quad = new THREE.Mesh(geo, this.compositeMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.applyProfile();
  }

  private readonly mkUltra: () => UltraPasses;

  /** Grafikkarte kann in Fließkomma-Ziele rendern (sonst bleibt die Nachbearbeitung aus) */
  readonly supported: boolean;

  /** Nachbearbeitung aktiv (laut Profil und unterstützt)? */
  get enabled(): boolean {
    return qualityProfile(this.q).post && this.supported;
  }

  get quality(): PostQuality {
    return this.q;
  }

  /** aktuell genutzte MSAA-Stufen des HDR-Ziels (Messung/Anzeige) */
  get msaa(): number {
    return this.enabled ? this.samples : 0;
  }

  setQuality(q: PostQuality): void {
    if (q === this.q) return;
    this.q = q;
    this.applyProfile();
    this.disposeTargets();
  }

  private applyProfile(): void {
    const p = qualityProfile(this.q);
    this.bloomLevels = p.bloom ? p.bloomLevels : 0;
    this.bloomMinStrength = p.bloomMinStrength;
    this.fxaa = p.fxaa;
    this.aoProfile = p.ao;
    this.aoSamples = p.aoSamples;
    this.dofProfile = p.dof;
    if (!p.taa) {
      for (const m of this.ultra?.materials ?? []) m.dispose();
      this.ultra?.dispose();
      this.ultra = null;
    } else {
      this.ultra ??= this.mkUltra();
      this.ultra.setSamples(p.giSamples, p.shaftSteps);
    }
    if (p.ao && this.aoMat.defines.AO_SAMPLES !== p.aoSamples) {
      this.aoMat.defines.AO_SAMPLES = p.aoSamples;
      this.aoMat.needsUpdate = true;
    }
  }

  /** Einstellung „Umgebungsverdeckung“ (wirkt nur auf Stufen, deren Profil sie vorsieht) */
  setAo(on: boolean): void {
    if (on === this.aoWanted) return;
    this.aoWanted = on;
    if (this.sceneRT) this.resizeAo();
  }

  /**
   * Schärfe-Ebene der Dialogkamera: Entfernung (m, entlang der Blickrichtung) und Stärke 0…1 (0 = aus). Wirkt nur
   * auf Stufen mit Schärfentiefe; außerhalb von Gesprächen 0 – dann entstehen keine Kosten.
   */
  setFocus(distance: number, strength: number): void {
    this.focusDist = Math.max(0.3, distance);
    this.focusK = Math.min(1, Math.max(0, strength));
  }

  /** „Ultra“: Phase des Rauschens in diesem Bild (0 = ruhend, andere Stufen) */
  get phase(): number {
    return this.enabled && this.ultra ? this.ultra.phase : 0;
  }

  /** „Ultra“: Fußpunkt der Spielfigur (ihr Bild wandert mit der Kamera) */
  setFigure(p: THREE.Vector3): void {
    this.ultra?.figure.copy(p);
  }

  /** Schärfentiefe gerade aktiv? */
  get dof(): boolean {
    return this.enabled && this.dofProfile && this.focusK > 0.01;
  }

  /** Umgebungsverdeckung aktiv (Profil, Einstellung, Nachbearbeitung)? */
  get ao(): boolean {
    return this.enabled && this.aoProfile && this.aoWanted && this.aoSamples > 0;
  }

  /** FXAA im Abschluss-Durchgang an/aus (Standard laut Profil; Messung/Abstimmung) */
  setFxaa(on: boolean): void {
    this.fxaa = on;
  }

  /**
   * MSAA-Stufen des HDR-Ziels (0 = aus). Ein Wechsel legt das Ziel neu an – daher nur bei Qualitäts- oder
   * Pixeldichtewechsel aufrufen, nicht bei der dynamischen Auflösung.
   */
  setSamples(n: number): void {
    const s = Math.max(0, Math.floor(n));
    if (s === this.samples) return;
    this.samples = s;
    if (this.sceneRT) {
      this.sceneRT.depthTexture?.dispose();
      this.sceneRT.dispose();
      this.sceneRT = null;
    }
  }

  /** Zeichenfläche in CSS-Pixeln und Pixelverhältnis (wie `renderer.setPixelRatio`) */
  setSize(w: number, h: number, pr: number): void {
    const W = Math.max(1, Math.floor(w * pr));
    const H = Math.max(1, Math.floor(h * pr));
    if (W === this.w && H === this.h) return;
    this.w = W;
    this.h = H;
    if (this.sceneRT) {
      this.sceneRT.setSize(W, H);
      this.resizeBloom();
      this.resizeAo();
      this.ultra?.dispose();
      this.disposeDof();
    }
  }

  /** 0 = Tag … 1 = Nacht (steuert Farbabstimmung und Bloom-Schwelle) */
  setTimeOfDay(nightFactor: number): void {
    this.night = Math.min(1, Math.max(0, nightFactor));
  }

  /** Innenräume: Feuerschein blüht wie bei Nacht, Farbabstimmung warm */
  setInterior(on: boolean): void {
    this.interior = on;
  }

  /** Dauerhafte Gefahr 0..1 (z. B. 1 − Lebensanteil); ab 0,5 pulsiert der Rand im Herzschlag */
  setDanger(v: number): void {
    this.dangerTarget = Math.min(1, Math.max(0, v));
  }

  /** Kurzer roter Treffer-Blitz (0..1), klingt in ~0,6 s ab */
  pulseHit(strength = 0.7): void {
    this.hit = Math.min(1, Math.max(this.hit, strength));
  }

  /** Aktuelle Stärke des roten Rands (für Tests/Anzeige) */
  get dangerLevel(): number {
    return Math.min(1, this.danger * (0.55 + 0.45 * this.beat) + this.hit);
  }

  /** Bloom-Stärke im aktuellen Zustand (Tageszeit/Innenraum), 0 = Bloom-Kette entfällt */
  get bloomStrength(): number {
    if (this.bloomLevels <= 0) return 0;
    const n = this.interior ? 0.85 : this.night;
    const s = (0.1 + 0.42 * n) * this.bloomScale;
    return s > 0.005 && s >= this.bloomMinStrength ? s : 0;
  }

  /**
   * Szene zeichnen (mit Nachbearbeitung, falls aktiv).
   * `opts.neutral`: über das kantengeglättete HDR-Ziel, aber ohne Bloom/Farbabstimmung/Vignette/Gefahr.
   */
  render(scene: THREE.Scene, camera: THREE.Camera, opts?: { neutral?: boolean }): void {
    const r = this.renderer;
    const now = performance.now() / 1000;
    const dt = this.lastT < 0 ? 0 : Math.min(0.1, now - this.lastT);
    this.lastT = now;
    this.tickEffects(dt, now);
    const neutral = opts?.neutral === true;
    const edge = neutral ? 0 : this.dangerLevel;

    if (!this.enabled) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      if (edge > 0.01) {
        this.overlayMat.uniforms.uDanger.value = edge;
        this.overlayMat.uniforms.uAspect.value = this.w / this.h;
        this.drawQuad(this.overlayMat, null, false);
      }
      return;
    }

    this.ensureTargets();
    const rt = this.sceneRT!;
    const prevTarget = r.getRenderTarget();
    const persp = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true ? (camera as THREE.PerspectiveCamera) : null;
    const ultra = !neutral && persp ? this.ultra : null;
    const late: THREE.Object3D[] = [];
    if (ultra) {
      if (!ultra.ready) ultra.resize(this.w, this.h);
      for (const o of lateObjects) if (inScene(o, scene)) late.push(o);
      for (const o of late) o.visible = false;
      ultra.begin(persp!, this.w, this.h);
    }
    r.setRenderTarget(rt);
    r.render(scene, camera);
    sections.mark('rendern.nachbearbeitung');
    const cu = this.compositeMat.uniforms;
    if (persp) {
      // Projektion für die Rückrechnung der Tiefe in den Blickraum (Verdeckung, Schärfentiefe)
      const e = persp.projectionMatrix.elements;
      (cu.uProj.value as THREE.Vector4).set(e[0], e[5], e[8], e[9]);
      (cu.uNearFar.value as THREE.Vector2).set(persp.near, persp.far);
    }
    // „Ultra“: Licht im Bildraum und ruhige Kanten; danach Regen und Funken auf das ruhige Bild
    let image = rt;
    if (ultra) {
      ultra.end(persp!);
      image = ultra.run(rt, persp!, this.shaftLight, this.aoWanted);
      for (const o of late) o.visible = true;
      if (late.length) {
        ultra.copyTo(image, rt);
        image = rt;
        this.lateScene.children = late;
        this.lateScene.fog = scene instanceof THREE.Scene ? scene.fog : null;
        const ac = r.autoClear;
        r.autoClear = false;
        r.setRenderTarget(rt);
        r.render(this.lateScene, camera);
        r.autoClear = ac;
      }
    }

    // Bloom-Parameter je Tageszeit: tagsüber nur sehr Helles (Sonnenglanz), nachts/innen Laternen, Feuer, Fenster
    const n = this.interior ? 0.85 : this.night;
    const threshold = 3.2 - 2.35 * n;
    const strength = neutral ? 0 : this.bloomStrength;
    const useBloom = strength > 0 && this.bloomRT.length > 0;
    if (useBloom) {
      this.renderBloom(image.texture, threshold);
      this.bloomFrames++;
    }

    // Umgebungsverdeckung aus der Tiefe (auch neutral: Figur in der Heldenerschaffung)
    const useAo = !ultra && this.ao && this.aoRT.length === 2 && !!persp;
    if (useAo) {
      this.renderAo(rt);
      this.aoFrames++;
    }
    // Schärfentiefe nur im Gespräch (Stärke > 0)
    const useDof = !neutral && this.dof && !!persp;
    (cu.uDof.value as THREE.Vector2).set(this.focusDist, useDof ? this.focusK * DOF_MAX : 0);
    if (useDof) {
      this.renderDof(rt, image.texture);
      this.dofFrames++;
    }
    cu.tDof.value = useDof ? this.dofRT[0].texture : null;
    cu.tAo.value = useAo ? this.aoRT[1].texture : null;
    cu.uAo.value = useAo ? AO_STRENGTH : 0;
    if (neutral) {
      cu.uShadowTint.value.setRGB(1, 1, 1);
      cu.uHighTint.value.setRGB(1, 1, 1);
      cu.uSaturation.value = 1;
      cu.uContrast.value = 1;
      cu.uVignette.value = 0;
    } else {
      // Farbabstimmung (LOOK N2): Teiltonung je Tageszeit/Wetter/Innenraum, siehe grade.ts
      const g = gradeFor(gradeInput, this.interior, this.interior ? 0.16 : qualityRank(this.q) >= 2 ? 0.13 : 0.1, this.grade);
      cu.uShadowTint.value.setRGB(g.shadow[0], g.shadow[1], g.shadow[2]);
      cu.uHighTint.value.setRGB(g.high[0], g.high[1], g.high[2]);
      cu.uSaturation.value = g.saturation;
      cu.uContrast.value = g.contrast;
      cu.uVignette.value = Math.max(0, g.vignette);
    }
    cu.uExposure.value = r.toneMappingExposure;
    cu.uDanger.value = edge;
    cu.uAspect.value = this.w / this.h;
    cu.uUltra.value = ultra ? 1 : 0;
    cu.uFxaa.value = this.fxaa && !ultra ? 1 : 0;
    cu.uTexel.value.set(1 / this.w, 1 / this.h);
    cu.tScene.value = image.texture;
    cu.tDepth.value = rt.depthTexture;
    cu.uUseBloom.value = useBloom ? 1 : 0;
    cu.tBloom.value = useBloom ? this.bloomRT[0].texture : null;
    // Ausgleich für die kürzere Kette (früher ab halber Auflösung mit einer Stufe mehr)
    cu.uBloom.value = useBloom ? strength * (qualityRank(this.q) >= 2 ? BLOOM_GAIN.high : BLOOM_GAIN.medium) : 0;
    this.drawQuad(this.compositeMat, prevTarget, false);
  }

  private tickEffects(dt: number, t: number): void {
    this.danger += (this.dangerTarget - this.danger) * Math.min(1, dt * 3);
    this.hit *= Math.exp(-dt * 4.2);
    if (this.hit < 0.003) this.hit = 0;
    if (this.danger > 0.5) {
      // „lub-dub“: zwei kurze Schläge je Takt, schneller bei höherer Gefahr
      const bpm = 70 + 50 * (this.danger - 0.5) * 2;
      const ph = (t * bpm) / 60 % 1;
      const b1 = Math.exp(-((ph - 0.05) ** 2) / 0.0012);
      const b2 = Math.exp(-((ph - 0.24) ** 2) / 0.0018) * 0.7;
      this.beat = Math.min(1, b1 + b2);
    } else this.beat = 0;
  }

  private renderBloom(src: THREE.Texture, threshold: number): void {
    const levels = this.bloomRT;
    const pu = this.prefilterMat.uniforms;
    pu.tSrc.value = src;
    pu.uTexel.value.set(1 / this.w, 1 / this.h);
    pu.uThreshold.value = threshold;
    pu.uKnee.value = threshold * 0.5;
    this.drawQuad(this.prefilterMat, levels[0], true);
    const du = this.downMat.uniforms;
    for (let i = 1; i < levels.length; i++) {
      du.tSrc.value = levels[i - 1].texture;
      du.uTexel.value.set(1 / levels[i - 1].width, 1 / levels[i - 1].height);
      this.drawQuad(this.downMat, levels[i], true);
    }
    const uu = this.upMat.uniforms;
    for (let i = levels.length - 1; i > 0; i--) {
      uu.tSrc.value = levels[i].texture;
      uu.uTexel.value.set(1 / levels[i].width, 1 / levels[i].height);
      uu.uWeight.value = 1;
      this.drawQuad(this.upMat, levels[i - 1], false);
    }
  }

  /** Verdeckung (halbe Auflösung) aus der Tiefentextur des Szenenziels, danach tiefengewichtet glätten */
  private renderAo(rt: THREE.WebGLRenderTarget): void {
    const au = this.aoMat.uniforms;
    au.tDepth.value = rt.depthTexture;
    au.uTexel.value.set(1 / this.w, 1 / this.h);
    this.drawQuad(this.aoMat, this.aoRT[0], false);
    this.aoBlurMat.uniforms.tAo.value = this.aoRT[0].texture;
    this.drawQuad(this.aoBlurMat, this.aoRT[1], false);
  }

  /** Unschärfe-Ebene (halbe Auflösung): gewichtete Farbe, dann waagerecht und senkrecht weichzeichnen */
  private renderDof(rt: THREE.WebGLRenderTarget, color: THREE.Texture): void {
    if (this.dofRT.length !== 2) {
      const w = Math.max(1, Math.floor(this.w / 2));
      const h = Math.max(1, Math.floor(this.h / 2));
      for (let i = 0; i < 2; i++) {
        const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
        t.texture.name = `post.dof${i}`;
        this.dofRT.push(t);
      }
    }
    const [a, b] = this.dofRT;
    const pu = this.dofPreMat.uniforms;
    pu.tScene.value = color;
    pu.tDepth.value = rt.depthTexture;
    pu.uTexel.value.set(1 / this.w, 1 / this.h);
    this.drawQuad(this.dofPreMat, a, false);
    // Abstand der Abgriffe: Radius (Anteil der Bildhöhe) auf 3 Schritte verteilt
    const step = DOF_RADIUS / 3;
    const bu = this.dofBlurMat.uniforms;
    bu.tSrc.value = a.texture;
    bu.uStep.value.set((step * this.h) / this.w, 0);
    this.drawQuad(this.dofBlurMat, b, false);
    bu.tSrc.value = b.texture;
    bu.uStep.value.set(0, step);
    this.drawQuad(this.dofBlurMat, a, false);
  }

  private disposeDof(): void {
    for (const t of this.dofRT) t.dispose();
    this.dofRT = [];
  }

  private drawQuad(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear: boolean): void {
    const r = this.renderer;
    this.quad.material = mat;
    r.setRenderTarget(target);
    const ac = r.autoClear;
    r.autoClear = clear;
    r.render(this.quadScene, this.quadCam);
    r.autoClear = ac;
  }

  private ensureTargets(): void {
    if (this.sceneRT) return;
    const depthTexture = new THREE.DepthTexture(this.w, this.h);
    depthTexture.type = THREE.UnsignedIntType;
    const fmt = this.hdrFormat();
    this.sceneRT = new THREE.WebGLRenderTarget(this.w, this.h, {
      ...fmt,
      samples: this.samples,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    this.sceneRT.texture.name = 'post.scene';
    this.resizeBloom();
    this.resizeAo();
  }

  /** Ziele der Umgebungsverdeckung (halbe Auflösung, 8 Bit: Verdeckung + gepackte Tiefe, ohne Filterung) */
  private resizeAo(): void {
    for (const t of this.aoRT) t.dispose();
    this.aoRT = [];
    if (!this.ao) return;
    const w = Math.max(1, Math.floor(this.w / 2));
    const h = Math.max(1, Math.floor(this.h / 2));
    for (let i = 0; i < 2; i++) {
      const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      t.texture.name = `post.ao${i}`;
      this.aoRT.push(t);
    }
  }

  private resizeBloom(): void {
    for (const t of this.bloomRT) t.dispose();
    this.bloomRT = [];
    if (!this.enabled || this.bloomLevels <= 0) return;
    // Beginn bei viertel Auflösung: der Vorfilter fasst je Zielpixel 4×4 Quellpixel mit 4 bilinearen Abgriffen
    let w = Math.max(1, Math.floor(this.w / 4));
    let h = Math.max(1, Math.floor(this.h / 4));
    for (let i = 0; i < this.bloomLevels && w >= 4 && h >= 4; i++) {
      const t = new THREE.WebGLRenderTarget(w, h, { ...this.hdrFormat(), depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      t.texture.name = `post.bloom${i}`;
      this.bloomRT.push(t);
      w = Math.max(1, Math.floor(w / 2));
      h = Math.max(1, Math.floor(h / 2));
    }
  }

  /**
   * Format der HDR-Ziele je Stufe: kompakt (R11F_G11F_B10F, halbe Bandbreite) nur, wenn es als Ziel taugt
   * (`EXT_color_buffer_float`); sonst RGBA16F.
   */
  private hdrFormat(): { type: THREE.TextureDataType; format: THREE.PixelFormat } {
    if (qualityProfile(this.q).hdrFormat === 'compact' && this.compactOk()) return { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat };
    return { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
  }

  private compactOkCache: boolean | null = null;
  private compactOk(): boolean {
    if (this.compactOkCache === null) {
      const gl = this.renderer.getContext();
      this.compactOkCache = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext && !!gl.getExtension('EXT_color_buffer_float');
    }
    return this.compactOkCache;
  }

  /** Format des Szenenziels (Messung/Anzeige) */
  get hdrTarget(): 'R11G11B10F' | 'RGBA16F' | null {
    if (!this.enabled) return null;
    return this.hdrFormat().type === THREE.UnsignedInt101111Type ? 'R11G11B10F' : 'RGBA16F';
  }

  private disposeTargets(): void {
    this.sceneRT?.depthTexture?.dispose();
    this.sceneRT?.dispose();
    this.sceneRT = null;
    for (const t of this.bloomRT) t.dispose();
    this.bloomRT = [];
    for (const t of this.aoRT) t.dispose();
    this.aoRT = [];
    this.ultra?.dispose();
    this.disposeDof();
  }

  /** Renderziel, in das die Szene gezeichnet wird (für `World.precompile`); `null` = Bildschirm (Niedrig) */
  compileTarget(): THREE.WebGLRenderTarget | null {
    if (!this.enabled) return null;
    this.ensureTargets();
    return this.sceneRT;
  }

  /**
   * Shader der Nachbearbeitung vorab übersetzen (beim Laden), damit das Umschalten der Qualität bzw. der
   * erste Bloom-Durchgang nicht ruckelt.
   */
  compile(): void {
    for (const m of [this.prefilterMat, this.downMat, this.upMat, this.compositeMat, this.overlayMat, this.aoMat, this.aoBlurMat, this.dofPreMat, this.dofBlurMat, ...(this.ultra?.materials ?? [])]) {
      this.quad.material = m;
      this.renderer.compile(this.quadScene, this.quadCam);
    }
    this.quad.material = this.compositeMat;
  }

  dispose(): void {
    this.disposeTargets();
    this.quad.geometry.dispose();
    for (const m of [this.prefilterMat, this.downMat, this.upMat, this.compositeMat, this.overlayMat, this.aoMat, this.aoBlurMat, this.dofPreMat, this.dofBlurMat, ...(this.ultra?.materials ?? [])]) m.dispose();
  }
}

/**
 * Helligkeitsausgleich der kürzeren Bloom-Kette: Die Summe aller Stufen ergibt die Bloom-Helligkeit; früher
 * 5 Stufen (Hoch, ab halber Auflösung) bzw. 4 (Mittel), jetzt 4 bzw. 3 ab viertel Auflösung.
 */
const BLOOM_GAIN = { high: 5 / 4, medium: 4 / 3 };

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Helligkeitsfilter mit weichem Knie + 4 bilineare Abgriffe (16 Texel) → viertel Auflösung */
const PREFILTER = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
vec3 pick(vec2 uv) {
  vec3 c = texture2D(tSrc, uv).rgb;
  // ungültige Bildpunkte dürfen nicht in die Leuchtkette (sie breiteten sich dort zu großen Flecken aus)
  if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  // Glanzlichter begrenzen (kein Flackern einzelner Pixel)
  return min(c * contrib, vec3(24.0));
}
void main() {
  vec2 o = uTexel * 1.0;
  vec3 c = pick(vUv + vec2(-o.x, -o.y)) + pick(vUv + vec2(o.x, -o.y)) + pick(vUv + vec2(-o.x, o.y)) + pick(vUv + vec2(o.x, o.y));
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, o.y * 2.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  gl_FragColor = vec4(c / 12.0 * uWeight, 1.0);
}`;

const EDGE = /* glsl */ `
float dangerEdge(vec2 uv, float aspect) {
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  float d = length(p) / length(vec2(aspect, 1.0) * 0.5);
  return smoothstep(0.45, 1.0, d);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uUseBloom;
uniform float uExposure;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uVignette;
uniform float uDanger;
uniform float uAspect;
uniform float uFxaa;
uniform float uUltra;
uniform vec2 uTexel;
varying vec2 vUv;
${EDGE}
${AO_COMPOSITE}
${DOF_COMPOSITE}
// FXAA (nach T. Lottes, schlanke Fassung): 4 Diagonal-Abgriffe für Helligkeitskanten, nur an Kanten 4 weitere
// Abgriffe entlang der Kante. Helligkeit HDR-tauglich gestaucht (l / (1 + l)), damit Schwellen wie im LDR greifen.
float fxLuma(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return l / (1.0 + l);
}
vec3 sceneColor(vec2 uv) {
  vec3 cM = texture2D(tScene, uv).rgb;
  if (uUltra > 0.5) {
    // leicht nachschärfen: Die Glättung über mehrere Bilder nimmt Oberflächen etwas Zeichnung
    float l = fxLuma(cM), a = 0.25 * (fxLuma(texture2D(tScene, uv + vec2(uTexel.x, 0.0)).rgb) + fxLuma(texture2D(tScene, uv - vec2(uTexel.x, 0.0)).rgb) + fxLuma(texture2D(tScene, uv + vec2(0.0, uTexel.y)).rgb) + fxLuma(texture2D(tScene, uv - vec2(0.0, uTexel.y)).rgb));
    return cM * (1.0 + clamp(1.1 * (l - a) / (l + a + 1e-3), -0.14, 0.14));
  }
  if (uFxaa < 0.5) return cM;
  vec3 cNW = texture2D(tScene, uv + vec2(-uTexel.x, -uTexel.y)).rgb;
  vec3 cNE = texture2D(tScene, uv + vec2(uTexel.x, -uTexel.y)).rgb;
  vec3 cSW = texture2D(tScene, uv + vec2(-uTexel.x, uTexel.y)).rgb;
  vec3 cSE = texture2D(tScene, uv + vec2(uTexel.x, uTexel.y)).rgb;
  float lM = fxLuma(cM), lNW = fxLuma(cNW), lNE = fxLuma(cNE), lSW = fxLuma(cSW), lSE = fxLuma(cSE);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.0312, lMax * 0.125)) return cM;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
  dir = clamp(dir * rcpMin, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 a = 0.5 * (texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv - dir * 0.5).rgb + texture2D(tScene, uv + dir * 0.5).rgb);
  float lB = fxLuma(b);
  return (lB < lMin || lB > lMax) ? a : b;
}
vec3 postRrtOdt(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 postAces(vec3 color) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= uExposure / 0.6;
  color = IN * color;
  color = postRrtOdt(color);
  color = OUT * color;
  return clamp(color, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = sceneColor(vUv);
  float depth = texture2D(tDepth, vUv).r;
  // Schärfentiefe im Gespräch (sonst ohne Wirkung und ohne Abgriff)
  c = dofMix(c, vUv, depth);
  // Umgebungsverdeckung vor dem Tonemapping; Leuchtendes (Fenster, Feuer, Glut) bleibt hell
  // Alphakanal des HDR-Ziels = Anteil der Verdeckung (Gras und Gelände niedrig: dünne Halme sind keine Wände)
  float ao = mix(1.0, aoAt(vUv, depth), clamp(texture2D(tScene, vUv).a, 0.0, 1.0));
  c *= mix(ao, 1.0, smoothstep(1.4, 4.0, max(c.r, max(c.g, c.b))));
  vec3 bloom = uUseBloom > 0.5 ? texture2D(tBloom, vUv).rgb * uBloom : vec3(0.0);
  // Himmel (nichts gezeichnet → Tiefe = fern) war nie tonegemappt: unverändert übernehmen
  vec3 m;
  if (uUltra > 0.5) {
    // geglättete Kanten zum Himmel: Anteil der Welt steht im Alphakanal
    float k = clamp(texture2D(tScene, vUv).a, 0.0, 1.0);
    m = mix(clamp(c + bloom * 0.6, 0.0, 1.0), postAces(c + bloom), k);
  } else m = depth >= 0.99999 ? clamp(c + bloom * 0.6, 0.0, 1.0) : postAces(c + bloom);
  float l = dot(m, vec3(0.2126, 0.7152, 0.0722));
  // Sättigung und Teiltonung: Schatten/Lichter weich über die Helligkeit getönt
  m = mix(vec3(l), m, uSaturation) * mix(uShadowTint, uHighTint, smoothstep(0.03, 0.55, l));
  vec3 s = toSRGB(m);
  s = (s - 0.5) * uContrast + 0.5;
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float v = 1.0 - uVignette * smoothstep(0.25, 0.95, length(p) / length(vec2(uAspect, 1.0) * 0.5));
  s *= v;
  float e = dangerEdge(vUv, uAspect) * uDanger;
  s = mix(s, vec3(0.42, 0.02, 0.03), clamp(e * 0.85, 0.0, 0.85));
  s += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(s, 0.0, 1.0), 1.0);
}`;

const OVERLAY = /* glsl */ `
uniform float uDanger;
uniform float uAspect;
varying vec2 vUv;
${EDGE}
void main() {
  float e = dangerEdge(vUv, uAspect) * uDanger;
  gl_FragColor = vec4(0.42, 0.02, 0.03, clamp(e * 0.85, 0.0, 0.85));
}`;
