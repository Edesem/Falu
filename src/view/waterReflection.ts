import * as THREE from 'three';

/**
 * What the water mirrors: the last frame. The post-processing chain draws each frame into one of two targets in turn, so while a
 * scene is being drawn the other still holds the whole frame before it, colour and depth. The water's shader follows the mirrored
 * look through that picture (`SCENERY`), so reflections cost a few texture reads on the water's own pixels and no second drawing
 * of the village. Without the lighting effects there is no such picture, and the water mirrors the plain sky.
 *
 * One set of uniforms, shared by every water material and filled in by `FrameMirror`.
 */
export const mirroredFrame = {
  /** The last frame's colours, linear and before haze, bloom and grade. */
  faluFrame: { value: null as THREE.Texture | null },
  faluFrameDepth: { value: null as THREE.Texture | null },
  /** 1 while there is a frame to mirror. */
  faluFrameReady: { value: 0 },
  /** World to the last frame's clip space: the camera may have moved since. */
  faluFrameView: { value: new THREE.Matrix4() },
  /** The near and far plane its depth is measured between. */
  faluFrameRange: { value: new THREE.Vector2(0.1, 400) },
};

/** Keeps track of which target holds the last frame, and shows it to the water only while the scene is drawn. */
export class FrameMirror {
  private last: { target: THREE.WebGLRenderTarget; view: THREE.Matrix4; range: [number, number] } | null = null;

  /** Before the scene is drawn into `into`. A target cannot be read while it is drawn into, so it never mirrors itself. */
  show(into: THREE.WebGLRenderTarget): void {
    const { last } = this;
    if (!last || last.target === into || !last.target.depthTexture) return this.hide();
    mirroredFrame.faluFrame.value = last.target.texture;
    mirroredFrame.faluFrameDepth.value = last.target.depthTexture;
    mirroredFrame.faluFrameView.value.copy(last.view);
    mirroredFrame.faluFrameRange.value.set(...last.range);
    mirroredFrame.faluFrameReady.value = 1;
  }

  hide(): void {
    mirroredFrame.faluFrame.value = null;
    mirroredFrame.faluFrameDepth.value = null;
    mirroredFrame.faluFrameReady.value = 0;
  }

  /** After the scene is drawn into `target` through `camera`. */
  remember(target: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera): void {
    this.last = { target, view: new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), range: [camera.near, camera.far] };
  }

  /** The targets were resized, which empties them. */
  forget(): void {
    this.last = null;
  }
}

/** GLSL: follows a mirrored look through the last frame. */
export const SCENERY = /* glsl */ `
uniform highp sampler2D faluFrame;
uniform highp sampler2D faluFrameDepth;
uniform float faluFrameReady;
uniform mat4 faluFrameView;
uniform vec2 faluFrameRange;

// How far a world point lies behind what the last frame shows at its place (negative: in front of it), and that place.
float faluBehind(vec3 p, out vec2 uv) {
  vec4 clip = faluFrameView * vec4(p, 1.0);
  uv = clip.xy / clip.w * 0.5 + 0.5;
  if (clip.w <= 0.0) uv = vec2(-1.0);
  float d = textureLod(faluFrameDepth, uv, 0.0).r;
  float near = faluFrameRange.x;
  float far = faluFrameRange.y;
  return clip.w - near * far / (far - d * (far - near));
}

// The last frame's colour, glints held back.
vec3 faluSeen(vec2 uv) {
  return min(textureLod(faluFrame, uv, 0.0).rgb, vec3(1.5));
}

// What a look from the water along dir meets: its colour, and how sure we are of it (0: nothing found, the open sky).
// The steps grow, so that reeds on the bank and trees far behind it are both found in a few of them.
vec4 faluScenery(vec3 from, vec3 dir) {
  const int STEPS = 18;
  const float DEEP = 2.0;
  float t = 0.0;
  float stride = 0.14;
  vec2 uv;
  for (int i = 0; i < STEPS; i++) {
    float next = t + stride;
    float behind = faluBehind(from + dir * next, uv);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    // Behind a surface: the look went into it. Far behind: it passed at the back of something, and goes on. Things count as
    // deep, since from above only the top of a tree is known, and the water sees its underside.
    if (behind > 0.0 && behind < stride + DEEP) {
      // Halve the last step until the place is exact.
      float a = t;
      float b = next;
      for (int j = 0; j < 4; j++) {
        float m = (a + b) * 0.5;
        if (faluBehind(from + dir * m, uv) > 0.0) b = m;
        else a = m;
      }
      // The farther behind an edge it slipped, the less we know of what is really there.
      float sure = 1.0 - smoothstep(DEEP * 0.4, DEEP, faluBehind(from + dir * b, uv));
      if (sure > 0.0) {
        // Fades towards the picture's edge, past which nothing is known.
        vec2 rim = smoothstep(vec2(0.0), vec2(0.08), min(uv, 1.0 - uv));
        // Five reads a little apart, softer the farther away: moving water shows no single leaves.
        vec2 blur = vec2(textureSize(faluFrame, 0).y) / vec2(textureSize(faluFrame, 0)) * (0.002 + 0.0006 * min(b, 6.0));
        vec3 sum = faluSeen(uv) * 2.0 + faluSeen(uv + blur) + faluSeen(uv - blur) + faluSeen(uv + blur * vec2(1.0, -1.0)) + faluSeen(uv + blur * vec2(-1.0, 1.0));
        return vec4(sum / 6.0, rim.x * rim.y * sure);
      }
    }
    t = next;
    stride *= 1.25;
  }
  return vec4(0.0);
}`;
