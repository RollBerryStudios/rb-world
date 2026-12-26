import * as THREE from 'three';

/**
 * Licht-Bausteine aller Standardmaterialien (3.4): Umgebungsspiegelung und – auf „Ultra“ – feine Schatten rund um die
 * Figur sowie Raumlicht mit Richtung. Alles hängt an den gemeinsamen Shader-Bausteinen von three.js 0.187; muss wie
 * `shaderFixes` vor dem Übersetzen der ersten Materialien geladen sein (Import in graphics.ts).
 *
 * Umgebung (`scene.environment`, siehe envLight.ts): three.js nähme daraus auch das Grundlicht. Das Grundlicht stammt
 * hier aber aus dem Himmelslicht (`HemisphereLight`), auf das alle Farben abgestimmt sind – die Umgebung liefert
 * deshalb nur die Spiegelung.
 *
 * „Ultra“ erkennt der Shader an einem zweiten Richtungslicht mit Schatten (`sky.near`, siehe sky.ts). Es beleuchtet
 * nichts, sondern trägt die zweite Schattenkarte und in seiner Farbe zwei Werte: r = Phase des Rauschens in diesem
 * Bild, g = Anteil des gerichteten Raumlichts. So bleiben die anderen Stufen Zeichen für Zeichen beim alten Shader.
 */

const missed: string[] = [];
type Chunk = 'lights_fragment_begin' | 'lights_fragment_maps' | 'shadowmap_pars_fragment';

/**
 * Ersetzt genau eine Stelle, Leerraum beliebig (die gebaute Fassung von three.js hat andere Leerzeilen als die
 * Quelle). Fehlt die Stelle, schlägt `tests/licht_3_4.test.ts` an.
 */
function patch(chunk: Chunk, from: string, to: string): void {
  const lib = THREE.ShaderChunk as Record<string, string>;
  const re = new RegExp(from.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g');
  if ((lib[chunk].match(re) ?? []).length === 1) lib[chunk] = lib[chunk].replace(re, () => to);
  else missed.push(chunk);
}
/** Bausteine, deren Stelle nicht gefunden wurde (Prüfung) */
export const lightFxMissed: readonly string[] = missed;

// ───────────────────────── Umgebung ─────────────────────────

patch(
  'lights_fragment_maps',
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  /* glsl */ `
			#if NUM_DIR_LIGHT_SHADOWS > 1 && NUM_HEMI_LIGHTS > 0
			{
				// Raumlicht mit Richtung: gleiche mittlere Stärke wie bisher, verteilt wie das Licht der Umgebung
				vec3 rbE = getIBLIrradiance( geometryNormal );
				vec3 rbM = vec3( 0.0 );
				rbM += textureLod( envMap, vec3( 1.0, 0.0, 0.0 ), ENVMAP_MAX_LOD ).rgb + textureLod( envMap, vec3( - 1.0, 0.0, 0.0 ), ENVMAP_MAX_LOD ).rgb;
				rbM += textureLod( envMap, vec3( 0.0, 1.0, 0.0 ), ENVMAP_MAX_LOD ).rgb + textureLod( envMap, vec3( 0.0, - 1.0, 0.0 ), ENVMAP_MAX_LOD ).rgb;
				rbM += textureLod( envMap, vec3( 0.0, 0.0, 1.0 ), ENVMAP_MAX_LOD ).rgb + textureLod( envMap, vec3( 0.0, 0.0, - 1.0 ), ENVMAP_MAX_LOD ).rgb;
				vec3 rbL = vec3( 0.2126, 0.7152, 0.0722 );
				float rbHemi = 0.5 * dot( hemisphereLights[ 0 ].skyColor + hemisphereLights[ 0 ].groundColor, rbL );
				float rbMean = max( dot( rbM, rbL ) * envMapIntensity * PI / 6.0, 1e-3 );
				float rbEl = max( dot( rbE, rbL ), 1e-3 );
				// Farbe zu einem Drittel aus der Umgebung, sonst aus dem Himmelslicht (Holzräume kippen sonst ins Rote)
				vec3 rbTint = mix( irradiance / max( dot( irradiance, rbL ), 1e-3 ), rbE / rbEl, 0.35 );
				irradiance = mix( irradiance, rbTint * rbHemi * min( rbEl / rbMean, 3.0 ), directionalLights[ 1 ].color.g );
			}
			#endif
`,
);

// ───────────────────────── Schatten nahe der Figur ─────────────────────────

const FAR_SHADOW =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif\n\n\t\tRE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
patch(
  'lights_fragment_begin',
  FAR_SHADOW,
  /* glsl */ `#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0 && defined( SHADOWMAP_TYPE_PCF )
		directLight.color *= ( directLight.visible && receiveShadow ) ? rbSunShadow() : 1.0;
		#else
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		#endif

		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1
		// Träger der nahen Schattenkarte: leuchtet nicht
		#else
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif`,
);
// Der nächste Aufruf von RE_Direct ist das Gesichtslicht (Auswertung im Figurenmaterial, character/materials.ts)
(THREE.ShaderChunk as Record<string, string>).lights_pars_begin = `bool rbKeyNow = false;\n${THREE.ShaderChunk.lights_pars_begin}`;

// Das Gesichtslicht belegt immer den letzten Platz des Lichterpools (graphics.ts, OVERRIDE_ORDER)
patch(
  'lights_fragment_begin',
  'getPointLightInfo( pointLight, geometryPosition, directLight );',
  /* glsl */ `getPointLightInfo( pointLight, geometryPosition, directLight );
		#if NUM_DIR_LIGHT_SHADOWS > 1 && defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && UNROLLED_LOOP_INDEX == NUM_POINT_LIGHTS - 1
		if ( receiveShadow && directLight.visible && directionalLights[ 1 ].color.b > 0.0 ) directLight.color *= rbKeyShadow();
		rbKeyNow = true;
		#endif`,
);
patch(
  'shadowmap_pars_fragment',
  '#if NUM_SUN_LIGHT_SHADOWS > 0\n\n\t\tfloat getSunShadow(',
  /* glsl */ `#if NUM_DIR_LIGHT_SHADOWS > 1 && defined( SHADOWMAP_TYPE_PCF )

		// zwei Schattenkarten der Sonne: nah fein (rund 1 cm je Texel), dahinter die weite Karte; weicher Übergang
		float rbDisk( sampler2DShadow map, vec2 size, float radius, vec3 c, float phi ) {
			vec2 r = radius / size;
			float s = 0.0;
			for ( int k = 0; k < 10; k ++ ) s += textureLod( map, vec3( c.xy + vogelDiskSample( k, 10, phi ) * r, c.z ), 0.0 );
			return s * 0.1;
		}
		float rbSunShadow() {
			float phi = interleavedGradientNoise( gl_FragCoord.xy + 5.588238 * directionalLights[ 1 ].color.r ) * PI2;
			vec3 n = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
			n.z += directionalLightShadows[ 1 ].shadowBias;
			vec2 e = abs( n.xy * 2.0 - 1.0 );
			// im Porträtlicht gehört die nahe Karte dem Gesichtslicht
			float edge = directionalLights[ 1 ].color.b > 0.0 ? 2.0 : max( e.x, e.y );
			float s = 1.0;
			if ( edge > 0.8 || n.z > 1.0 ) {
				vec3 f = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
				f.z += directionalLightShadows[ 0 ].shadowBias;
				if ( all( greaterThanEqual( f.xy, vec2( 0.0 ) ) ) && all( lessThanEqual( f, vec3( 1.0 ) ) ) ) s = rbDisk( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowRadius, f, phi );
			}
			if ( edge < 1.0 && n.z <= 1.0 ) s = mix( rbDisk( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowRadius, n, phi ), s, smoothstep( 0.8, 1.0, edge ) );
			return mix( 1.0, s, directionalLightShadows[ 0 ].shadowIntensity );
		}
		// Schatten des Gesichtslichts im Gespräch (nur Figuren, siehe SkySystem.portrait)
		float rbKeyShadow() {
			vec3 n = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
			n.z += directionalLightShadows[ 1 ].shadowBias;
			if ( any( greaterThan( abs( n.xy * 2.0 - 1.0 ), vec2( 1.0 ) ) ) || n.z > 1.0 ) return 1.0;
			float phi = interleavedGradientNoise( gl_FragCoord.xy + 5.588238 * directionalLights[ 1 ].color.r ) * PI2;
			return mix( 1.0, rbDisk( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowRadius, n, phi ), directionalLights[ 1 ].color.b );
		}

	#endif

	#if NUM_SUN_LIGHT_SHADOWS > 0

		float getSunShadow(`,
);
