import * as THREE from 'three';

/**
 * Multiplier for the sky and reflected light that is all a shaded surface receives. The sky light is
 * blue-grey; leaning it warm-violet gives the painted, coloured shadows of the art direction instead of grey ones.
 */
export const SHADE_TINT: [number, number, number] = [1.04, 0.86, 0.98];

const MARK = '// falu: shade tint';

/** Patches three's shared lighting chunk once, so every lit material (standard, lambert, phong) gets coloured shade. */
export function installShadeTint(): void {
  if (THREE.ShaderChunk.lights_fragment_end.includes(MARK)) return;
  const [r, g, b] = SHADE_TINT.map((v) => v.toFixed(3));
  THREE.ShaderChunk.lights_fragment_end += `\n${MARK}\nreflectedLight.indirectDiffuse *= vec3(${r}, ${g}, ${b});\n`;
}
