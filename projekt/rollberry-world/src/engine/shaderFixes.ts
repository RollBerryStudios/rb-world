import * as THREE from 'three';

/**
 * Absicherung der three.js-Standardshader: `normalize` eines Nullvektors ist in GLSL undefiniert (meist NaN). Eine
 * einzige entartete Normale – Kappen, zusammenfallende Ecken – ergäbe einen ungültigen Bildpunkt, den die
 * Leuchtkette (Bloom) zu einem hellen Fleck mit schwarzem Kern aufbläst. Solche Punkte bekommen stattdessen die
 * Richtung zum Betrachter. Muss vor dem Übersetzen der ersten Materialien geladen sein (Import in graphics.ts).
 */
function patch(chunk: 'normal_vertex' | 'normal_fragment_begin' | 'bumpmap_pars_fragment', from: string, to: string): void {
  const src = THREE.ShaderChunk[chunk];
  if (src.includes(from)) (THREE.ShaderChunk as Record<string, string>)[chunk] = src.replace(from, to);
}

patch('normal_vertex', 'vNormal = normalize( transformedNormal );', 'vNormal = dot( transformedNormal, transformedNormal ) > 1e-12 ? normalize( transformedNormal ) : vec3( 0.0, 0.0, 1.0 );');
patch('normal_fragment_begin', 'vec3 normal = normalize( vNormal );', 'vec3 normal = dot( vNormal, vNormal ) > 1e-10 ? normalize( vNormal ) : normalize( vViewPosition );');
// Relief aus Höhenbildern: Bildschirm-Ableitungen sind an haarfeinen Dreiecken null
patch('bumpmap_pars_fragment', 'vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );', 'vec3 vSigmaX = dFdx( surf_pos.xyz ); vSigmaX /= max( length( vSigmaX ), 1e-9 );');
patch('bumpmap_pars_fragment', 'vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );', 'vec3 vSigmaY = dFdy( surf_pos.xyz ); vSigmaY /= max( length( vSigmaY ), 1e-9 );');
patch('bumpmap_pars_fragment', 'return normalize( abs( fDet ) * surf_norm - vGrad );', 'vec3 nn = abs( fDet ) * surf_norm - vGrad; return dot( nn, nn ) > 1e-12 ? normalize( nn ) : surf_norm;');
