import * as THREE from 'three';

/** Test helper: runs a material's onBeforeCompile on a copy of three's standard shader, as the renderer would. */
export function compile(m: THREE.Material): THREE.WebGLProgramParametersWithUniforms {
  const lib = THREE.ShaderLib.standard;
  const shader = {
    uniforms: THREE.UniformsUtils.clone(lib.uniforms),
    vertexShader: lib.vertexShader,
    fragmentShader: lib.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

/** Uniform names a GLSL source declares. */
export const declaredUniforms = (src: string) => [...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]);
