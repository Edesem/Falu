/**
 * The meadow grass's shader code, patched into three's standard material (see `grassMaterial` in `grass.ts`). The blade
 * shape, the three layers of wind, the shaded roots and the light shining through follow the procedural-grass skill
 * (`.claude/skills/procedural-grass`); three's own lights, shadows and fog are kept, so the grass sits in the same light
 * as the rest of the village.
 */
export const GRASS_DECLARATIONS = /* glsl */ `
attribute vec4 faluPlace;
attribute vec4 faluLook;
uniform float uWind;
uniform sampler2D faluGrassW1;
uniform sampler2D faluGrassW2;
uniform sampler2D faluGrassFog;
uniform vec2 faluGrassMap;
uniform highp sampler2D faluGrassLand;
uniform sampler2D faluGrassClear;
uniform sampler2D faluGrassBend;
uniform vec3 faluGrassBendWindow;
uniform vec2 faluGrassLandInfo;
uniform vec2 faluGrassPixels;
uniform vec2 faluGrassShare;
uniform vec4 faluGrassLod;
uniform vec4 faluGrassFar;
uniform vec4 faluGrassFade;
uniform vec4 faluGrassBlade;
uniform vec4 faluGrassStyle;
uniform vec4 faluGrassWindDir;
uniform vec4 faluGrassWindMix;
uniform vec4 faluGrassSize;
uniform vec4 faluGrassKinds;
uniform vec4 faluGrassPatch;
uniform vec4 faluGrassMask;
uniform vec2 faluGrassMask2;
uniform vec2 faluGrassHeads;
uniform vec4 faluGrassFlower;
uniform float faluGrassHeadWidth;
uniform float faluGrassBloomCut;
uniform vec3 faluGrassSeed;
uniform vec3 faluGrassFlowers[4];
uniform vec3 faluGrassDry;
varying float vFaluH;
varying vec3 vFaluCol;
varying vec3 vFaluHeadCol;
varying float vFaluHead;
varying float vFaluHeadFrom;
varying vec3 vFaluGroundCol;
varying float vFaluGround;
varying float vFaluGust;

float faluHash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float faluVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(faluHash2(i), faluHash2(i + vec2(1.0, 0.0)), f.x), mix(faluHash2(i + vec2(0.0, 1.0)), faluHash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The land texture has a texel on every lattice point; blended by hand, as float textures cannot always be filtered.
vec4 faluLandAt(vec2 p) {
  ivec2 last = textureSize(faluGrassLand, 0) - 1;
  vec2 g = clamp((p + faluGrassLandInfo.x) * faluGrassLandInfo.y, vec2(0.0), vec2(last));
  ivec2 i = min(ivec2(g), last - 1);
  vec2 f = g - vec2(i);
  return mix(
    mix(texelFetch(faluGrassLand, i, 0), texelFetch(faluGrassLand, i + ivec2(1, 0), 0), f.x),
    mix(texelFetch(faluGrassLand, i + ivec2(0, 1), 0), texelFetch(faluGrassLand, i + ivec2(1, 1), 0), f.x), f.y);
}
`;

/**
 * Places, sizes, bends and lights one blade. Runs where three sets up the normal, since the normal is part of it. A blade
 * that is thinned out or stands where no grass grows collapses to a point before any of the costly work.
 */
export const GRASS_SHAPE = /* glsl */ `
vec3 objectNormal = vec3(0.0, 1.0, 0.0);
vec3 faluP = vec3(0.0);
vFaluH = position.y;
vFaluCol = vFaluHeadCol = vFaluGroundCol = vec3(0.0);
vFaluHead = vFaluHeadFrom = vFaluGround = vFaluGust = 0.0;
// Tiles share their blades; each is turned a quarter or more, and shifts every blade's looks by a number of its own.
float faluTile = faluHash2(modelMatrix[3].xz * 0.137);
// The blades that can flower are few and evenly spaced: each tile moves them its own way, so no pattern repeats. One
// that would leave the tile comes back in from the other side, so the tile's bounds still hold it.
vec2 faluSpot = faluPlace.xy;
if (faluPlace.z < faluGrassBloomCut && faluGrassKinds.z > 0.0) {
  vec2 faluNudge = vec2(faluHash2(faluLook.xy + faluTile * 17.0), faluHash2(faluLook.zw + faluTile * 29.0)) * 2.0 - 1.0;
  faluSpot = mod(faluSpot + faluNudge * faluGrassFlower.x + 0.5 * faluGrassFlower.y, faluGrassFlower.y) - 0.5 * faluGrassFlower.y;
}
vec3 faluRoot = (modelMatrix * vec4(faluSpot.x, 0.0, faluSpot.y, 1.0)).xyz;
vec3 faluToCam = cameraPosition - faluRoot;
float faluDist = length(faluToCam);
float faluView = 0.5 * projectionMatrix[1][1] / max(faluDist, 0.05);
float faluPx = faluGrassPixels.x * faluView;
// The same maths as grassKeep in grass.ts, on the distance to the root.
float faluKeep = clamp(pow(faluPx / faluGrassLod.x, faluGrassLod.y), faluGrassLod.z, 1.0) * faluGrassShare.x;
vec2 faluOutV = faluRoot.xz - clamp(faluRoot.xz, vec2(0.0), faluGrassMap);
float faluOut = length(faluOutV);
float faluEdge = clamp(1.0 - faluOut / faluGrassLandInfo.x, 0.0, 1.0);
float faluStay = faluKeep * faluGrassShare.y * faluEdge;
// A blade on its way out shrinks into the grass round it instead of vanishing.
float faluGrow = clamp((faluStay - faluPlace.z) / (faluStay * 0.15 + 1e-5), 0.0, 1.0);
vec4 faluMeadowTex = vec4(0.0);
if (faluGrow > 0.0) {
  // Where the ground says there is no meadow, where something stands, and where the fog has not lifted, nothing grows.
  vec2 faluUv = faluRoot.xz / faluGrassMap;
  // Past the map's edge the hills are the ground's own shader, which reads its maps mirrored there: so do the blades,
  // for the meadow's colour and the forest floor. Paths, plots, shores and clay fade out, as they do on the ground.
  vec2 faluMir = 1.0 - abs(mod(faluUv, 2.0) - 1.0);
  vec4 faluW1 = texture2D(faluGrassW1, faluMir);
  faluMeadowTex = texture2D(faluGrassW2, faluMir);
  float faluBare = max(max(faluW1.r, faluW1.b), max(faluW1.a, faluMeadowTex.a));
  faluBare *= 1.0 - smoothstep(0.0, 3.0, faluOut);
  float faluOpen = (1.0 - smoothstep(faluGrassMask.x, faluGrassMask.y, faluBare)) * (1.0 - smoothstep(faluGrassMask.z, faluGrassMask.w, faluW1.g));
  faluGrow *= faluOpen;
  faluGrow *= smoothstep(faluGrassMask2.x, faluGrassMask2.y, texture2D(faluGrassFog, faluUv).r);
  faluGrow *= smoothstep(0.35, 0.8, texture2D(faluGrassClear, (faluRoot.xz + faluGrassLandInfo.x) / (faluGrassMap + 2.0 * faluGrassLandInfo.x)).r);
  faluGrow *= 1.0 - smoothstep(faluGrassFade.x - faluGrassFade.y * 0.25, faluGrassFade.x, faluDist);
}
if (faluGrow > 0.02) {
  vec4 faluRand = fract(faluLook + faluTile * vec4(1.0, 1.7, 2.3, 3.1));
  vec4 faluLand = faluLandAt(faluRoot.xz);
  faluRoot.y = faluLand.x - 0.015;

  // What grows here: grass, tall where the land is lush; now and then a seed stalk among it, or a flower.
  float faluTall = step(fract(faluRand.x * 7.31 + faluRand.y), faluLand.y * faluGrassKinds.x);
  float faluSeedy = step(faluRand.w, faluGrassKinds.y) * faluTall;
  // Flowers are picked from the blades that are never thinned out, so as many show far off as close up.
  // The grass setting and the map's edge thin the flowers as they thin the grass.
  float faluCut = faluGrassBloomCut * faluGrassShare.x * faluGrassShare.y * faluEdge;
  float faluBloom = step(faluPlace.z, faluCut) * step(1.0 - faluGrassKinds.z * faluLand.z / (faluGrassBloomCut * faluGrassShare.y), faluRand.w) * (1.0 - faluSeedy);
  float faluStalk = max(faluSeedy, faluBloom);
  // A flower's rows crowd up towards the tip, where its head is. The one-triangle blade has no rows to spare: its
  // flower is the head alone, pointed like the near one and as wide as its widest part.
  float faluFlat = faluBloom * position.z;
  float faluX = position.x;
  float faluY = mix(mix(position.y, sqrt(position.y), faluBloom), mix(faluGrassFlower.w + 0.01, 1.0, position.y), faluFlat);
  vFaluH = faluY;

  // Tufts: neighbours grow to a like height and lie the same way.
  float faluTuft = faluVNoise(faluRoot.xz * 2.3);
  // The few stalks above the snow stand in tufts: evenly spread they would show as a grid.
  if (faluGrassShare.y < 0.3) faluGrow *= smoothstep(0.62, 0.75, faluTuft);
  vec2 faluSize = mix(faluGrassSize.xy, faluGrassSize.zw, faluTall);
  float faluFull = mix(faluSize.x, faluSize.y, faluRand.x * 0.55 + faluTuft * 0.45) * mix(1.0, mix(faluGrassHeads.x, faluGrassHeads.y, faluBloom), faluStalk);
  float faluHt = faluFull * faluGrow;
  // Blades that stay as the field thins grow wider to cover for the ones that went, and none is too thin to draw.
  // The grass setting's thinning is made up for only down to a share of faluGrassFar.w: past that blades would turn to spikes.
  // A flower is never thinned, so it has no gaps to widen for, and far off its stem may be finer than a pixel.
  float faluHalf = faluFull / (2.0 * faluGrassBlade.x) * pow(faluKeep * max(1.0, faluGrassFar.w / faluGrassShare.x), -faluGrassLod.w * (1.0 - 0.6 * faluStalk) * (1.0 - faluBloom)) * faluGrow;
  float faluNeed = faluGrassBlade.w / (2.0 * faluPx) * faluGrow * mix(1.0, 0.6, faluBloom);
  float faluThinned = clamp(1.0 - faluHalf / faluNeed, 0.0, 1.0);
  faluHalf = max(faluHalf, faluNeed);
  // A stalk is a thin stem with its head near the top.
  float faluHeadRow = step(0.6, faluY);
  faluHalf *= mix(mix(1.0, mix(0.35, mix(1.3, faluGrassHeadWidth, faluBloom), faluHeadRow), faluStalk), faluGrassFlower.z, faluFlat);

  // Which way it lies: roughly with the wind, drifting from place to place (never all the way round: that drew bright
  // rings on the field from afar). Which way it faces: nearly edge-on blades turn a little to the camera, so none vanishes.
  float faluWay = atan(faluGrassWindDir.y, faluGrassWindDir.x) + (faluVNoise(faluRoot.xz * 0.4) - 0.5) * 1.6 + (faluRand.y - 0.5) * 2.0 * 3.1416 * faluGrassBlade.z;
  float faluRot = faluWay - 1.5708;
  float faluDelta = mod(atan(-faluToCam.x, faluToCam.z) - faluRot + 1.5707963, 3.1415927) - 1.5707963;
  faluRot += faluDelta * smoothstep(faluGrassStyle.z, 1.5707963, abs(faluDelta));
  vec3 faluR = vec3(cos(faluRot), 0.0, sin(faluRot));

  // Wind in three layers: the whole field leans, gusts roll across it as fronts, and each blade flutters.
  float faluMove = smoothstep(faluGrassFar.x, faluGrassFar.y, faluGrassPixels.y * faluView);
  float faluAlong = dot(faluRoot.xz, faluGrassWindDir.xy);
  float faluAcross = dot(faluRoot.xz, vec2(-faluGrassWindDir.y, faluGrassWindDir.x));
  float faluEnv = smoothstep(0.35, 0.8, faluVNoise(vec2(faluAlong - uWind * faluGrassWindDir.w, faluAcross * 0.6) * faluGrassWindDir.z));
  vFaluGust = faluEnv;
  float faluSway = sin(faluAlong * 0.5 + uWind * 1.2) * faluGrassWindMix.x + faluEnv * (0.75 + 0.25 * sin(faluAlong * 1.8 - uWind * 2.5)) * faluGrassWindMix.y;
  float faluPhase = uWind * 3.0 + faluRand.z * 6.2832;
  vec2 faluWind = (faluGrassWindDir.xy * faluSway + vec2(sin(faluPhase), cos(faluPhase * 0.7)) * faluGrassWindMix.z) * faluMove;

  // How far the tip leans, as a share of the blade's length; then whoever walks here pushes it aside and down.
  vec2 faluLean = vec2(cos(faluWay), sin(faluWay)) * faluGrassBlade.y * (0.35 + 0.65 * faluRand.z) * (1.0 - 0.6 * faluStalk) + faluWind;
  vec2 faluBendUv = (faluRoot.xz - faluGrassBendWindow.xy) / faluGrassBendWindow.z;
  if (all(greaterThan(faluBendUv, vec2(0.0))) && all(lessThan(faluBendUv, vec2(1.0)))) {
    vec4 faluPush = texture2D(faluGrassBend, faluBendUv);
    vec2 faluPushDir = faluPush.xy * (255.0 / 127.0) - 128.0 / 127.0;
    float faluPushed = length(faluPushDir);
    if (faluPush.b > 0.01) faluLean = mix(faluLean, faluPushDir / max(faluPushed, 0.05) * 0.96, min(1.0, faluPush.b * 1.3));
  }
  float faluTip = length(faluLean);
  faluLean *= min(1.0, 0.96 / max(faluTip, 1e-4));
  float faluDrop = sqrt(1.0 - dot(faluLean, faluLean));

  // The blade follows a quadratic curve: straight up at the root, leaning more the higher it goes.
  vec3 faluCurve = vec3(faluLean.x * faluY * faluY, faluY * mix(1.0, faluDrop, faluY), faluLean.y * faluY * faluY);
  faluP = faluRoot + faluCurve * faluHt + faluR * (faluX * 2.0 * faluHalf);

  // The normal follows the curve, rounded across the blade and leaning up like the meadow; far off it is the ground's own.
  vec3 faluTangent = vec3(2.0 * faluY * faluLean.x, 1.0 + 2.0 * faluY * (faluDrop - 1.0), 2.0 * faluY * faluLean.y);
  vec3 faluN = normalize(cross(faluR, faluTangent) + vec3(0.0, 1e-4, 0.0));
  float faluFace = dot(faluN, faluToCam) >= 0.0 ? 1.0 : -1.0;
  vec3 faluSoftN = normalize(faluFace * faluN + faluR * (sign(faluX) * faluGrassStyle.x) + vec3(0.0, faluGrassStyle.y, 0.0));
  // Three turns the normal round on back faces, so it is handed over turned already.
  objectNormal = faluFace * normalize(mix(vec3(0.0, 1.0, 0.0), faluSoftN, smoothstep(faluGrassFade.z, faluGrassFade.w, faluPx)));

  // The colour of the meadow at the root, in broad greener and yellower patches.
  vec3 faluMeadow = faluMeadowTex.rgb;
  float faluPatch = faluVNoise(faluRoot.xz * faluGrassPatch.x);
  vec3 faluTint = mix(vec3(1.0 - faluGrassPatch.y * 0.55, 1.0 + faluGrassPatch.y * 0.2, 1.0 - faluGrassPatch.y * 0.45), vec3(1.0 + faluGrassPatch.y * 0.45, 1.0 + faluGrassPatch.y * 0.05, 1.0 - faluGrassPatch.y * 0.8), faluPatch);
  float faluSoft = (1.0 - faluMove) * faluGrassFar.z;
  vFaluCol = faluMeadow * faluTint * (1.0 + faluGrassPatch.z * (faluPatch - 0.5) * 2.0);
  vFaluCol = mix(vFaluCol, faluGrassDry, step(fract(faluRand.z * 5.7 + faluRand.x), faluGrassKinds.w) * faluGrassPatch.w);
  vFaluCol *= 1.0 + faluGrassStyle.w * (faluRand.y - 0.5) * (1.0 - faluSoft);
  vFaluHead = faluStalk;
  // A flower's colour starts lower than a seed head's, so it reads as a round head and not a sharp point.
  vFaluHeadFrom = mix(0.62, faluGrassFlower.w, faluBloom);
  vFaluHeadCol = mix(faluGrassSeed, faluGrassFlowers[int(faluVNoise(faluRoot.xz * 0.5) * 3.99)], faluBloom);
  vFaluGroundCol = faluMeadow;
  // Flowers keep their own colour far off; only at the field's edge do they join the ground.
  vFaluGround = max(smoothstep(faluGrassFade.x - faluGrassFade.y, faluGrassFade.x, faluDist), max(faluThinned * 0.35, faluSoft) * (1.0 - faluBloom));
} else {
  faluP = faluRoot;
}
// Everything above is in the world; three expects it in the tile's own space.
mat3 faluToTile = transpose(mat3(modelMatrix));
faluP = faluToTile * (faluP - modelMatrix[3].xyz);
objectNormal = faluToTile * objectNormal;
`;

export const GRASS_FRAGMENT_DECLARATIONS = /* glsl */ `
varying float vFaluH;
varying vec3 vFaluCol;
varying vec3 vFaluHeadCol;
varying float vFaluHead;
varying float vFaluHeadFrom;
varying vec3 vFaluGroundCol;
varying float vFaluGround;
varying float vFaluGust;
uniform vec3 faluGrassRoot;
uniform vec3 faluGrassTip;
uniform vec4 faluGrassLight;
`;

/** From a dark root to a bright tip, shaded at the foot where the blades crowd, and paler where a gust turns it over. */
export const GRASS_COLOUR = /* glsl */ `
{
  vec3 faluBlade = vFaluCol * mix(faluGrassRoot, faluGrassTip, vFaluH);
  faluBlade *= mix(1.0 - faluGrassLight.x, 1.0, smoothstep(0.0, 0.35, vFaluH));
  faluBlade = mix(faluBlade, vFaluHeadCol, step(vFaluHeadFrom, vFaluH) * vFaluHead);
  faluBlade = mix(faluBlade, vFaluGroundCol * mix(faluGrassRoot, faluGrassTip, faluGrassLight.w), vFaluGround);
  diffuseColor.rgb *= faluBlade * (1.0 + vFaluGust * faluGrassLight.z * vFaluH);
}
`;

/** Sunlight coming through the blade towards the eye, strongest at the thin tip, and only where the sun reaches it. */
export const GRASS_LIGHT = /* glsl */ `
{
  vec3 faluSun = normalize((viewMatrix * vec4(faluRimDir, 0.0)).xyz);
  float faluThrough = pow(max(dot(-geometryViewDir, faluSun), 0.0), 3.0);
  reflectedLight.directDiffuse += faluThrough * vFaluH * faluGrassLight.y * faluRimColor * faluSunLit * diffuseColor.rgb;
}
`;
