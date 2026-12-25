import balance from '../sim/balance.json';
import * as THREE from 'three';
import type { HungarianStyle } from '../sim/regionalStyles';
import type { AgeGroup, Culture, Job, Villager } from '../sim/state';
import { JOB_COLORS } from '../ui/labels';
import { workOf, type Activity } from './activity';
import { blob, cone, footGeometry, fullBeard, HEAD, headGeometry, headscarf, lambskinCap, mensHair, moustacheHalf, revolve, stitches, sickleBlade, womensHair, type Band, type Ring } from './figureParts';
import { motifGrid } from './embroidery';
import { box, cyl, mat, part } from './materials';
import { hash2 } from './noise';
import { outfitFor, type Outfit } from './outfits';
import { mergeStatic } from './mergeStatic';
import { blendPose, cadence, carry, legRise, poseFor, SHIN, THIGH, walkPose, type Pose, type ToolKind } from './personPose';
import { ADULT_HEIGHT } from './scale';
import { sexOf } from '../sim/names';

const FAIR_TO_TANNED = ['#e8bd97', '#d9a67f', '#bf8a66'];
/** Skin tones by people; a family has one of them. */
const SKIN: Record<Culture, string[]> = {
  hungarian: FAIR_TO_TANNED,
  saxon: FAIR_TO_TANNED,
  romanian: ['#e8c4a4', '#e4be9c'],
  roma: ['#9c6d4f'],
};
const HAIR = ['#2a1d14', '#3b2717', '#1a1410', '#5a3a20', '#6e4a2a'];
const GREY = ['#a8a29a', '#c9c4bb', '#8a847c'];

/** Heights of the joints above the ground, and how far out from the middle they sit. */
const HIP = 0.18;
const LEG_TOP = THIGH + SHIN;
const SHOULDER = 0.268;
const NECK = 0.284;
/** Shoulder to elbow and elbow to palm. */
const UPPER_ARM = 0.056;
const FOREARM = 0.058;

/** A darker or lighter shade of a colour, for hems, seams and lips. */
const shade = (hex: string, k: number) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/** Whether a hat is cloth that hides the hair and ears. */
const coversHair = (o: Outfit) => o.hat === 'kerchief' || o.hat === 'tiedCap';

/** Hats by culture, sitting on a head whose middle is at the origin: felt hats and caps, a headscarf, a tied cap or a maiden's beaded crown. */
function hat(g: THREE.Object3D, o: Outfit, hair: THREE.Material, woman: boolean): void {
  const c = mat(o.hatColor || '#22201e');
  const band = mat(o.hatBand || o.hatColor || '#22201e');
  const depth = 1.16;
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, HEAD.y * 0.5, -0.001);
  hatGroup.rotation.x = -0.07;
  g.add(hatGroup);
  /** Brim and crown in one turned piece, from the band out under the brim, back over it and up the crown. */
  const felt = (brim: number, curl: number, crown: Ring[]) =>
    part(hatGroup, revolve([[0, 0.02], [0, brim * 0.8], [curl, brim], [curl + 0.0014, brim], [0.002, brim * 0.8], [0.002, crown[0][1]], ...crown], { seg: 22, depth }), c);
  const ribbon = (r: number, h: number) => part(hatGroup, revolve([[0.002, r], [0.002 + h, r - 0.0004]], { seg: 22, depth }), band);
  switch (o.hat) {
    case 'fedora':
      felt(0.041, 0.0035, [[0.004, 0.0258], [0.018, 0.0242], [0.0255, 0.0205], [0.0275, 0.0145], [0.0245, 0.006], [0.0235, 0]]);
      ribbon(0.0264, 0.006);
      break;
    case 'lambCap':
      part(hatGroup, lambskinCap(), c, 0, -0.002, 0);
      break;
    case 'wideBrim':
      felt(0.052, 0.002, [[0.004, 0.0256], [0.016, 0.0246], [0.0235, 0.0205], [0.027, 0.0115], [0.0278, 0]]);
      ribbon(0.0262, 0.004);
      break;
    case 'felt':
      felt(0.0355, 0.005, [[0.004, 0.0258], [0.02, 0.0238], [0.026, 0.019], [0.028, 0.01], [0.0284, 0]]);
      ribbon(0.0264, 0.0055);
      break;
    case 'featherHat':
      felt(0.043, 0.002, [[0.004, 0.0258], [0.02, 0.024], [0.027, 0.018], [0.029, 0.01], [0.029, 0]]);
      ribbon(0.0264, 0.006);
      // A beaded posy at the side of the band, with an ostrich feather curling up from it.
      part(hatGroup, blob(0.0055, 0.0055, 0.0045), band, 0.026, 0.008, 0.006);
      part(hatGroup, cone(0.0045, 0.045, 6), mat('#e8e4da'), 0.03, 0.028, -0.002, [-0.35, 0, -0.35]).scale.z = 0.35;
      break;
    case 'clop':
      felt(0.033, 0.001, [[0.004, 0.0256], [0.03, 0.0215], [0.034, 0.015], [0.0355, 0]]);
      ribbon(0.0262, 0.007);
      break;
    case 'parta':
      // A maiden's crown: a stiff band set with beads, open over the hair.
      part(hatGroup, revolve([[0.002, 0.0258], [0.016, 0.028], [0.017, 0.026], [0.003, 0.0242]], { seg: 22, depth }), c);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        part(hatGroup, blob(0.003, 0.0036, 0.003, 6), band, Math.sin(a) * 0.028, 0.017, Math.cos(a) * 0.028 * depth);
      }
      break;
    case 'tiedCap':
    case 'kerchief': {
      // Knotted under the chin, with the point of the cloth lying down the back.
      hatGroup.removeFromParent();
      part(g, headscarf(), c);
      const fold = mat(shade(o.hatColor, 0.8));
      part(g, blob(0.0045, 0.0038, 0.0038), fold, 0, -HEAD.y - 0.0035, 0.0165);
      for (const side of [-1, 1]) part(g, cone(0.0042, 0.019, 5), c, side * 0.0052, -HEAD.y - 0.012, 0.0185, [0.1, 0, side * 0.38]);
      part(g, cone(0.0235, 0.046, 8), c, 0, -0.03, -0.021, [Math.PI + 0.12, 0, 0]).scale.z = 0.3;
      // A tied cap is edged with lace round the face.
      if (o.hat === 'tiedCap') {
        for (let i = 0; i <= 10; i++) {
          const a = -1.9 + i * 0.38;
          part(g, blob(0.0026, 0.0026, 0.002, 6), band, Math.sin(a) * 0.0225, Math.cos(a) * 0.027 - 0.001, 0.0215);
        }
      }
      break;
    }
    default:
      hatGroup.removeFromParent();
  }
  // Hair goes by sex, not by the hat: parted in the middle, a low knot at the nape and a plait down the back. A kerchief covers it.
  if (woman && !coversHair(o)) {
    part(g, womensHair(), hair);
    part(g, blob(0.0115, 0.0105, 0.0085), hair, 0, -0.006, -0.0275);
    for (let i = 0; i < 6; i++) part(g, blob(0.0062 - i * 0.0004, 0.0068, 0.0052), hair, (i % 2 ? 1 : -1) * 0.0012, -0.018 - i * 0.0095, -0.0275 - Math.min(i, 2) * 0.0018);
  }
}

/** Moustache and beard, on the face (local +z). */
function facialHair(g: THREE.Object3D, o: Outfit, hair: THREE.Material): void {
  if (o.facialHair === 'none') return;
  const whiskers = new THREE.Group();
  whiskers.name = 'facialHair';
  g.add(whiskers);
  // A handlebar sweeps out past the mouth and turns up; an ordinary moustache droops a little.
  const wide = o.facialHair === 'wideMoustache';
  for (const side of [-1, 1]) {
    const half = part(whiskers, moustacheHalf(wide ? 0.0165 : 0.0115, wide ? 0.0035 : -0.0035), hair, 0, -0.0115, 0.0252);
    // Turned about, not mirrored: a mirrored part cannot be merged.
    if (side < 0) half.geometry = moustacheHalf(wide ? -0.0165 : -0.0115, wide ? 0.0035 : -0.0035);
  }
  if (o.facialHair === 'beard') part(whiskers, fullBeard(), hair);
}

/** The face and what grows or sits on it, about the middle of the head. */
function buildHead(o: Outfit, skinColor: string, hairColor: string, woman: boolean, child: boolean): THREE.Group {
  const g = new THREE.Group();
  const skin = mat(skinColor);
  const hair = mat(hairColor);
  part(g, headGeometry(), skin).name = 'face';
  const white = mat('#d8cfc2');
  const iris = mat('#1f1611');
  const lip = mat(shade(skinColor, woman ? 0.62 : 0.68));
  const lid = mat(shade(skinColor, 0.8));
  for (const side of [-1, 1]) {
    part(g, blob(0.0037, 0.0021, 0.002), white, side * 0.0083, 0.0022, 0.0206);
    part(g, blob(0.0017, 0.002, 0.0012, 6), iris, side * 0.0081, 0.0021, 0.022);
    part(g, box(0.008, 0.0012, 0.0024), lid, side * 0.0083, 0.0046, 0.0212, [0.2, side * 0.25, side * -0.04]);
    part(g, box(0.0092, woman ? 0.0013 : 0.002, 0.002), hair, side * 0.0086, 0.0076, 0.0224, [0, side * 0.3, side * -0.015]);
    if (!coversHair(o)) part(g, blob(0.0022, 0.0058, 0.0038, 6), skin, side * 0.0228, 0.0002, -0.001, [0, side * 0.3, 0]);
  }
  // Nose: a bridge widening to the tip.
  part(g, cone(woman ? 0.0035 : 0.0042, 0.0155, 6), skin, 0, -0.0012, 0.0232, [-0.2, 0, 0]);
  part(g, blob(woman ? 0.0029 : 0.0036, 0.0024, 0.0028, 8), skin, 0, -0.0074, 0.0252);
  part(g, box(0.0095, 0.0014, 0.0022), lip, 0, -0.0152, 0.0228);
  if (!woman) part(g, mensHair(), hair);
  if (!child) facialHair(g, o, hair);
  hat(g, o, hair, woman);
  return g;
}

/** How far apart two colours must be for a stitch to show on the cloth. */
const LEGIBLE = 0.3;

/** A thread that would be lost against its cloth is paled on dark cloth, darkened on pale, only as far as it takes to show. */
function legible(thread: string, cloth: string): string {
  const srgb = (c: THREE.Color) => c.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const under = srgb(new THREE.Color(cloth));
  const dark = new THREE.Color(cloth).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l < 0.5;
  const end = new THREE.Color(dark ? '#f4efe4' : '#1c1a19');
  let out = new THREE.Color(thread);
  for (let k = 0.1; k <= 1; k += 0.1) {
    const t = srgb(out);
    if (Math.hypot(t.r - under.r, t.g - under.g, t.b - under.b) > LEGIBLE) break;
    out = new THREE.Color(thread).lerp(end, k);
  }
  return `#${out.getHexString()}`;
}

/** Stitches a motif along a band of clothing, one mesh a thread colour, which the figure's merging takes in. */
function embroider(g: THREE.Object3D, stitch: NonNullable<Outfit['stitch']>, cloth: string, band: Band): void {
  const threads = stitch.threads.map((t) => legible(t, cloth));
  const grid = motifGrid(stitch.motif, stitch.seed, threads);
  for (const thread of new Set(threads)) {
    const geometry = stitches(`${stitch.motif}|${stitch.seed}|${threads.join()}`, grid, thread, band);
    if (!geometry) continue;
    const m = part(g, geometry, mat(thread));
    m.name = 'embroidery';
    m.userData.on = cloth;
  }
}

/** A skirt flaring from the waist in pleats, in horizontal bands of colour, with an apron lying over its front. */
function buildSkirt(o: Outfit): THREE.Group {
  const g = new THREE.Group();
  const bands = o.skirt ?? ['#2c3f5c'];
  // Heights are measured from the hips, where the skirt swings.
  const top = 0.024;
  const bottom = 0.014 - HIP;
  const radius = (y: number, grow = 0) => {
    const k = (top - y) / (top - bottom);
    return +(0.0305 + 0.0175 * Math.min(1, k * 4) ** 0.6 + 0.0215 * k ** 1.1 + grow).toFixed(5);
  };
  const strip = (from: number, to: number, grow = 0): Ring[] => {
    const n = Math.max(2, Math.ceil((from - to) / 0.018));
    return Array.from({ length: n + 1 }, (_, i) => {
      const y = +(to + ((from - to) * i) / n).toFixed(5);
      return [y, radius(y, grow)] as Ring;
    });
  };
  const pleats = { n: 13, depth: 0.012 };
  const h = (top - bottom) / bands.length;
  bands.forEach((color, i) => part(g, revolve(strip(top - h * i, top - h * (i + 1)), { seg: 40, depth: 0.88, pleats }), mat(color)));
  // Upright stripes woven into the cloth.
  if (o.stripes) {
    const thread = mat(o.stripes);
    for (let i = 0; i < 14; i++) part(g, revolve(strip(top - 0.004, bottom, 0.0008), { seg: 1, depth: 0.88, pleats, front: 0.045, turn: (i / 14) * Math.PI * 2 }), thread);
  }
  // A bound hem.
  part(g, revolve(strip(bottom + 0.006, bottom - 0.001, 0.0012), { seg: 40, depth: 0.88 }), mat(shade(bands[bands.length - 1], 0.6)));
  if (o.apron) {
    const cloth = mat(o.apron);
    const border = mat(shade(o.apron, new THREE.Color(o.apron).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l < 0.2 ? 5 : 0.72));
    for (const turn of o.backApron ? [0, Math.PI] : [0]) {
      part(g, revolve(strip(top - 0.002, bottom + 0.03, 0.0024), { seg: 12, depth: 0.9, front: 0.62, turn }), cloth);
      part(g, revolve(strip(bottom + 0.038, bottom + 0.033, 0.0032), { seg: 12, depth: 0.9, front: 0.62, turn }), border);
    }
    // Embroidery across the foot of the front apron, above its border.
    const [low, high] = [bottom + 0.04, bottom + 0.062];
    if (o.stitch) embroider(g, o.stitch, o.apron, { from: [low, radius(low, 0.0036)], to: [high, radius(high, 0.0036)], front: 0.6, depth: 0.9, repeat: 3 });
  }
  return g;
}

/** How far forward the cloth of a vest lies at `x` across and `y` up, between two of its rings. */
function onVest(rings: Ring[], x: number, y: number): number {
  const i = rings.findIndex(([top]) => top >= y);
  const [[y0, r0], [y1, r1]] = [rings[i - 1], rings[i]];
  const r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  return Math.sqrt(r * r - x * x) * 0.7 + 0.0006;
}

/** A short cloak round the shoulders with a pale hem, open at the front: what tells people of other villages from yours. */
function buildCloak(colour: string, woman: boolean): THREE.Group {
  const g = new THREE.Group();
  const k = woman ? 0.92 : 1;
  const cut = { gap: 0.5, seg: 24, depth: 0.74 };
  const rings: Ring[] = [[0.024, 0.073 * k], [0.05, 0.071 * k], [0.074, 0.0685 * k], [0.09, 0.0615 * k], [0.1, 0.046 * k], [0.107, 0.0205]];
  part(g, revolve(rings, cut), mat(colour, { side: THREE.DoubleSide }));
  part(g, revolve([[0.0235, 0.0738 * k], [0.0305, 0.0733 * k]], cut), mat('#efe6cf', { side: THREE.DoubleSide }));
  return g;
}

/** Everything between hips and neck, measured from the hips. */
function buildTorso(o: Outfit, woman: boolean, skin: THREE.Material, kerchief: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shirt = mat(o.shirt);
  const depth = 0.66;
  const turned = (rings: Ring[], m: THREE.Material, extra: Parameters<typeof revolve>[1] = {}) => part(g, revolve(rings, { seg: 20, depth, ...extra }), m);
  // The shirt over chest and shoulders, closing in to the collar.
  if (woman) turned([[-0.02, 0.03], [0.022, 0.0285], [0.04, 0.032], [0.056, 0.0365], [0.072, 0.0365], [0.086, 0.034], [0.095, 0.0245], [0.1, 0.0125]], shirt);
  else turned([[-0.004, 0.036], [0.018, 0.0355], [0.045, 0.039], [0.068, 0.0425], [0.084, 0.0405], [0.095, 0.03], [0.102, 0.0145]], shirt);
  if (!woman) {
    // A long shirt worn outside the trousers with a broad belt, or trousers up to the waist.
    if (o.longShirt) turned([[-0.052, 0.045], [-0.03, 0.0425], [0.004, 0.037]], shirt, { depth: 0.82, pleats: { n: 9, depth: 0.05 }, seg: 36 });
    else turned([[-0.03, 0.02], [-0.022, 0.033], [-0.008, 0.0375], [0.008, 0.037]], mat(o.legs), { depth: 0.74 });
  }
  const waist = woman ? 0.024 : 0.006;
  const belt = o.belt ?? '#3a2a1e';
  const beltHalf = woman ? 0.004 : o.longShirt ? 0.0085 : 0.005;
  const beltR = woman ? 0.0315 : o.longShirt ? 0.0395 : 0.0385;
  const beltDepth = woman ? 0.8 : o.longShirt ? 0.84 : 0.74;
  turned([[waist - beltHalf, beltR - 0.001], [waist - beltHalf, beltR], [waist + beltHalf, beltR], [waist + beltHalf, beltR - 0.002]], mat(belt), { depth: beltDepth });
  if (!woman) part(g, box(0.009, beltHalf * 1.7, 0.002), mat('#a08a52'), 0, waist, beltR * beltDepth + 0.0008);
  if (o.vest) {
    // Open at the front so the white shirt shows, with a stitched edge and two rows of buttons.
    // A woman's starts at her higher waist and follows her blouse.
    const rings: Ring[] = woman
      ? [[0.022, 0.0312], [0.04, 0.0345], [0.056, 0.039], [0.072, 0.039], [0.086, 0.0362], [0.092, 0.0305], [0.097, 0.022]]
      : [[-0.006, 0.0395], [0.018, 0.0385], [0.045, 0.0418], [0.068, 0.0448], [0.083, 0.043], [0.093, 0.0335], [0.098, 0.0245]];
    turned(rings, mat(o.vest), { gap: 0.42, seg: 24, depth: 0.7 });
    const trim = mat(o.trim ?? shade(o.vest, 2.4));
    for (const side of [-1, 1]) {
      // The trim follows the chest: one short piece from ring to ring.
      for (let i = 0; i < 4; i++) {
        const at = ([y, r]: Ring) => new THREE.Vector3(side * r * Math.sin(0.42), y, r * Math.cos(0.42) * 0.7 + 0.0006);
        const a = at(rings[i]);
        const b = at(rings[i + 1]);
        const strip = part(g, box(0.0028, +(a.distanceTo(b) * 1.06).toFixed(5), 0.0014), trim);
        strip.position.copy(a).add(b).multiplyScalar(0.5);
        strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      }
      for (let i = 0; i < 4; i++) {
        const [x, y] = woman ? [0.0185, 0.036 + i * 0.012] : [0.0212, 0.012 + i * 0.0165];
        const z = woman ? onVest(rings, x, y) : 0.0258 + [0, 0.0006, 0.0018, 0.0026][i];
        part(g, blob(0.0019, 0.0019, 0.0014, 6), mat('#b59f68'), side * x, y, z);
      }
    }
  } else if (!woman) {
    // The shirt's front slit.
    part(g, box(0.0014, 0.034, 0.0012), mat(shade(o.shirt, 0.62)), 0, 0.072, 0.0278, [-0.05, 0, 0]);
  }
  if (o.coat && !woman) {
    // Open down the front, ending at the thigh so a sitting or striding leg stays clear of it, with a coloured edge at the hem and either side of the opening.
    const rings: Ring[] = [[-0.045, 0.047], [-0.02, 0.044], [0.018, 0.0405], [0.045, 0.0438], [0.068, 0.0468], [0.083, 0.045], [0.093, 0.0355], [0.098, 0.0255]];
    turned(rings, mat(o.coat), { gap: 0.6, seg: 24, depth: 0.76 });
    const edge = mat(o.trim ?? shade(o.coat, 1.6));
    turned([[-0.046, 0.0476], [-0.039, 0.0468]], edge, { gap: 0.6, seg: 24, depth: 0.76 });
    for (const side of [-1, 1]) turned(rings.map(([y, r]) => [y, r + 0.0008] as Ring), edge, { front: 0.035, turn: side * 0.63, seg: 1, depth: 0.76 });
  }
  if (o.ribbon && woman) {
    const silk = mat(o.ribbon);
    for (const side of [-1, 1]) {
      part(g, blob(0.0045, 0.0045, 0.004, 6), silk, side * 0.031, 0.09, 0.015);
      for (const lean of [-1, 1]) part(g, cone(0.0038, 0.02, 4), silk, side * 0.031 + lean * 0.004, 0.08, 0.019, [Math.PI, 0, lean * 0.35]);
    }
  }
  part(g, revolve([[0.092, 0.013], [0.112, 0.0118]], { seg: 10 }), skin);
  // A neckerchief in the colour of their work, matching the job board: rolled round the neck, knotted, its ends hanging.
  turned([[0.09, 0.0165], [0.094, 0.0205], [0.1, 0.0195], [0.1045, 0.0145], [0.104, 0.0125]], kerchief, { depth: 0.92, seg: 14 });
  part(g, blob(0.0044, 0.0042, 0.0036, 6), kerchief, 0, 0.0945, 0.0205);
  for (const side of [-1, 1]) part(g, cone(0.0042, 0.0215, 4), kerchief, side * 0.0042, 0.0825, 0.0258, [Math.PI + 0.12, 0, side * -0.22]);
  return g;
}

/** A tool in the hand. The hand is at the origin and the handle runs down (-y), on from the line of the forearm; its working side faces forward (+z); a pose's `roll` turns it for the blow. */
interface Tool {
  /** How it is held on the road and at rest (see `carry` and `poseFor`). */
  kind: ToolKind;
  /** How far down the handle the left hand takes hold. */
  grip?: number;
  build: (g: THREE.Object3D) => void;
}

const WOOD = '#7d5f3f';
const IRON = '#7f868b';
const handle = (g: THREE.Object3D, r: number, up: number, down: number, color = WOOD) => part(g, cyl(r * 0.9, r, +(up + down).toFixed(4), 7), mat(color), 0, (up - down) / 2, 0);

const HOE: Tool = {
  kind: 'staff',
  grip: 0.035,
  build: (g) => {
    handle(g, 0.0032, 0.05, 0.19);
    part(g, box(0.004, 0.005, 0.02), mat(IRON), 0, -0.187, 0.008);
    part(g, box(0.034, 0.0025, 0.026), mat(IRON), 0, -0.186, 0.026, [0.35, 0, 0]);
  },
};

const TOOL: Partial<Record<Job, Tool>> = {
  woodcutter: {
    kind: 'axe',
    grip: 0.025,
    build: (g) => {
      handle(g, 0.0034, 0.03, 0.145);
      // A wedge of a head: thick at the eye, broad at the edge.
      part(g, box(0.009, 0.016, 0.016), mat(shade(IRON, 0.7)), 0, -0.136, 0);
      part(g, box(0.006, 0.022, 0.014), mat(IRON), 0, -0.136, 0.013);
      part(g, box(0.003, 0.03, 0.012), mat(shade(IRON, 1.25)), 0, -0.136, 0.024);
    },
  },
  miner: {
    kind: 'axe',
    grip: 0.025,
    build: (g) => {
      handle(g, 0.0036, 0.03, 0.15);
      part(g, box(0.008, 0.012, 0.014), mat(shade(IRON, 0.7)), 0, -0.142, 0);
      for (const side of [-1, 1]) part(g, cone(0.005, 0.044, 5), mat(IRON), 0, -0.139, side * 0.026, [side * 1.42, 0, 0]);
    },
  },
  farmer: HOE,
  clayDigger: HOE,
  reedCutter: {
    kind: 'short',
    build: (g) => {
      handle(g, 0.0036, 0.012, 0.03);
      part(g, sickleBlade(), mat(IRON), 0, -0.05, 0.02);
    },
  },
  fisher: {
    kind: 'rod',
    grip: 0.03,
    build: (g) => {
      handle(g, 0.0034, 0.06, 0.09);
      part(g, cyl(0.0024, 0.0009, 0.22, 5), mat('#93754f'), 0, -0.2, 0);
    },
  },
  shepherd: {
    kind: 'staff',
    build: (g) => {
      handle(g, 0.0034, 0.115, 0.185);
      // The crook at the top.
      for (let i = 0; i < 6; i++) {
        const a = i * 0.62;
        part(g, box(0.0052, 0.0125, 0.0052), mat(WOOD), 0, 0.117 + Math.sin(a) * 0.0145, -0.0145 + Math.cos(a) * 0.0145, [-a, 0, 0]);
      }
    },
  },
  musician: {
    kind: 'short',
    // The bow; the fiddle itself is in the left hand.
    build: (g) => {
      handle(g, 0.0016, 0.012, 0.115, '#5a3a22');
      part(g, box(0.0022, 0.118, 0.0008), mat('#d9d2c0'), 0, -0.05, 0.005);
    },
  },
  builder: {
    kind: 'short',
    build: (g) => {
      handle(g, 0.0034, 0.015, 0.07);
      part(g, box(0.011, 0.012, 0.022), mat(IRON), 0, -0.07, 0.004);
      part(g, cone(0.0055, 0.018, 4), mat(IRON), 0, -0.07, -0.014, [-Math.PI / 2, 0, 0]);
    },
  },
};
TOOL.smith = TOOL.builder;
TOOL.pondKeeper = TOOL.fisher;
TOOL.fruitGrower = TOOL.gatherer;

/** A fiddle held by its neck at the left hand, its body towards the shoulder. */
function buildFiddle(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat('#7a3d1c');
  for (const [y, r] of [[0.044, 0.0125], [0.066, 0.015]]) part(g, blob(r, 0.0135, 0.0055, 12), wood, 0, y, 0);
  part(g, box(0.0145, 0.016, 0.0085), wood, 0, 0.055, 0);
  part(g, box(0.0045, 0.075, 0.003), mat('#1c1512'), 0, 0.02, 0.006);
  part(g, blob(0.0035, 0.005, 0.0035, 6), wood, 0, -0.018, 0.005);
  return g;
}

function buildArm(side: number, o: Outfit, woman: boolean, skin: THREE.Material): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } {
  const shirt = mat(o.shirt);
  const k = woman ? 0.9 : 1;
  const shoulder = new THREE.Group();
  // Full linen sleeves, gathered at the shoulder and the cuff.
  // A woman's blouse has its embroidered band round the upper arm.
  if (o.stitch && woman) embroider(shoulder, o.stitch, o.shirt, { from: [-0.038, 0.0149 * k], to: [-0.022, 0.0154 * k], front: Math.PI, depth: 1, repeat: 4 });
  part(shoulder, revolve([[-UPPER_ARM, 0.0112 * k], [-0.04, 0.0142 * k], [-0.018, 0.0148 * k], [-0.002, 0.0138 * k], [0.007, 0.0095 * k], [0.0105, 0]], { seg: 12 }), shirt);
  const elbow = new THREE.Group();
  elbow.position.y = -UPPER_ARM;
  part(elbow, blob(0.0114 * k, 0.0114 * k, 0.0114 * k), shirt);
  part(elbow, revolve([[-0.0445, 0.008], [-0.0435, 0.0112], [-0.034, 0.0142 * k], [-0.015, 0.0128 * k], [0, 0.0112 * k]], { seg: 12 }), shirt);
  // A man's shirt has it at the cuff.
  if (o.stitch && !woman) embroider(elbow, o.stitch, o.shirt, { from: [-0.043, 0.0124], to: [-0.032, 0.0148], front: Math.PI, depth: 1, repeat: 4 });
  part(elbow, revolve([[-0.0485, 0.0082], [-0.0435, 0.0088]], { seg: 10 }), mat(o.vest && !woman ? shade(o.shirt, 0.8) : (o.belt ?? shade(o.shirt, 0.72))));
  // A half-closed hand: palm, curled fingers and a thumb.
  part(elbow, blob(0.0052, 0.0082, 0.0072, 8), skin, 0, -0.0535, 0);
  part(elbow, blob(0.0048, 0.0062, 0.0056, 8), skin, side * -0.0022, -0.0615, 0.0024);
  part(elbow, blob(0.0021, 0.006, 0.0024, 6), skin, side * -0.0028, -0.054, 0.0072, [0.5, 0, 0]);
  const hand = new THREE.Group();
  hand.position.set(side * -0.003, -FOREARM, 0.002);
  elbow.add(hand);
  shoulder.add(elbow);
  return { shoulder, elbow, hand };
}

/** A man's leg bends at the knee; under a skirt it is one piece, seen only from the ankle down. */
function buildLeg(o: Outfit, woman: boolean, side: number): { hip: THREE.Group; knee?: THREE.Group } {
  const hip = new THREE.Group();
  const cloth = mat(o.legs);
  const leather = mat('#2b221b');
  if (woman) {
    part(hip, revolve([[-0.162, 0.0075], [-0.14, 0.0105], [-0.09, 0.012]], { seg: 10 }), cloth);
    const shoe = o.boots ? mat(o.boots) : leather;
    if (o.boots) part(hip, revolve([[-LEG_TOP + 0.012, 0.0095], [-0.135, 0.0125], [-0.133, 0.0105]], { seg: 10 }), shoe);
    part(hip, footGeometry(0.012), shoe, 0, -LEG_TOP + 0.012, 0);
    return { hip };
  }
  part(hip, revolve([[-THIGH, 0.0148], [-0.05, 0.017], [-0.02, 0.0195], [0, 0.0185], [0.012, 0.01]], { seg: 12 }), cloth);
  const knee = new THREE.Group();
  knee.position.y = -THIGH;
  part(knee, blob(0.0149, 0.0149, 0.0149, 10), cloth);
  if (o.footwear === 'opinci') {
    // Woollen trousers bound at the shin with thongs, over laced leather opinci.
    part(knee, revolve([[-0.08, 0.0092], [-0.05, 0.0132], [-0.02, 0.0148], [0, 0.0147]], { seg: 12 }), cloth);
    const thong = mat('#4a3422');
    for (let i = 0; i < 4; i++) part(knee, revolve([[-0.001, 0.0104 + i * 0.0011], [0.001, 0.0106 + i * 0.0011]], { seg: 12 }), thong, 0, -0.076 + i * 0.009, 0, [0.18 * (i % 2 ? 1 : -1), 0, 0]);
    part(knee, footGeometry(0.012), thong, 0, -SHIN + 0.012, 0);
  } else {
    // Trousers tucked into tall boots.
    part(knee, revolve([[-0.03, 0.0145], [-0.015, 0.0156], [0, 0.0147]], { seg: 12 }), cloth);
    part(knee, revolve([[-0.083, 0.0098], [-0.07, 0.0102], [-0.045, 0.0136], [-0.022, 0.0158], [-0.02, 0.0158], [-0.021, 0.0135]], { seg: 12 }), leather);
    part(knee, footGeometry(0.012), leather, 0, -SHIN + 0.012, 0);
  }
  if (o.cord) {
    const cord = mat(o.cord);
    part(hip, box(0.002, THIGH, 0.0028), cord, side * 0.0182, -THIGH / 2, 0);
    part(knee, box(0.002, 0.04, 0.0028), cord, side * 0.0152, -0.02, 0);
  }
  hip.add(knee);
  return { hip, knee };
}

export interface Person extends THREE.Group {
  userData: {
    villagerId: number;
    familyId: number;
    job: Job;
    /** The trade whose tool they hold (see `workOf`). */
    work: Job;
    stage: AgeGroup;
    married: boolean;
    widowed: boolean;
    size: number;
    skirted: boolean;
    /** What they wear on their head, as their outfit names it. */
    hat: string;
    /** Limbs come right first, then left. Skirted figures have no knees. */
    legs: THREE.Object3D[];
    knees: THREE.Object3D[];
    arms: THREE.Object3D[];
    elbows: THREE.Object3D[];
    hands: THREE.Object3D[];
    torso: THREE.Object3D;
    head: THREE.Object3D;
    skirt?: THREE.Object3D;
    tool: ToolKind | 'none';
    grip: number;
    last: THREE.Vector2;
    lastT: number;
    heading: number;
    speed: number;
    phase: number;
    /** What the figure is easing into, the pose it left and how far along it is (0..1). */
    doing: Activity | 'walk' | null;
    from: Pose | null;
    pose: Pose | null;
    ease: number;
  };
}

/** How high the middle of the head is above the neck joint. */
export const HEAD_MIDDLE = ADULT_HEIGHT - HEAD.y - NECK;

/** How tall the figure is modelled, feet to crown (without the hat). */
const MODEL_HEIGHT = 0.345;
/** A grown-up's figure scale: 1.7 m tall in the world's scale (see scale.ts). */
const ADULT_SCALE = ADULT_HEIGHT / MODEL_HEIGHT;

/** How big a figure is drawn: babies small, growing to grown-up size when they come of age. */
export function figureScale(age: number): number {
  const grown = balance.comingOfAgeYears;
  if (age >= grown) return ADULT_SCALE;
  return (0.4 + (0.8 - 0.4) * (age / (grown - 1))) * (ADULT_SCALE / 1.15);
}

/** Skin runs in the family someone was born into, so it stays the same through marriage. */
export function skinTone(v: Pick<Villager, 'familyId' | 'bornInto'>, culture: Culture): string {
  const tones = SKIN[culture];
  return tones[Math.floor(hash2(v.bornInto ?? v.familyId, 1) * tones.length)];
}

const stageOf = (age: number): AgeGroup => (age < balance.comingOfAgeYears ? 'child' : age >= balance.elderFromYears ? 'elder' : 'adult');

const marriedOf = (v: Pick<Villager, 'spouseId'>) => v.spouseId !== undefined;

/** A figure shows its villager's job, tool, family dress, time of life, marriage and widowhood, so any of them changing means a new figure. */
export function needsRebuild(p: Person, v: Pick<Villager, 'job' | 'task' | 'familyId' | 'age' | 'spouseId' | 'widowed'>): boolean {
  const d = p.userData;
  return d.job !== v.job || d.work !== workOf(v) || d.familyId !== v.familyId || d.stage !== stageOf(v.age) || d.married !== marriedOf(v) || d.widowed !== !!v.widowed;
}

/** The figure as many small parts, with each moving piece marked as a merge unit. `bornCulture` is the people they were born into, when they married into another; `cloak` is the colour someone of another village wears. See `makePerson` for the drawable one. */
export function makePersonUnmerged(v: Villager, culture: Culture, bornCulture = culture, style?: HungarianStyle, cloak?: string): Person {
  const g = new THREE.Group() as Person;
  const woman = sexOf(v) === 'f';
  const stage = stageOf(v.age);
  const o = outfitFor(culture, woman, v.id, { stage, married: marriedOf(v), widowed: !!v.widowed }, style);
  const skinColor = skinTone(v, bornCulture);
  const skin = mat(skinColor);
  const palette = stage === 'elder' ? GREY : HAIR;
  const hairColor = palette[Math.floor(hash2(v.id, 4) * palette.length)];
  const work = workOf(v);
  const unit = <T extends THREE.Object3D>(u: T): T => {
    u.userData.mergeUnit = true;
    return u;
  };

  const torso = unit(buildTorso(o, woman, skin, mat(JOB_COLORS[v.job])));
  if (cloak) torso.add(buildCloak(cloak, woman));
  torso.position.y = HIP;
  g.add(torso);
  // The head turns on the neck; its parts are built about its middle.
  const head = unit(new THREE.Group());
  head.position.y = NECK - HIP;
  const skull = buildHead(o, skinColor, hairColor, woman, stage === 'child');
  skull.position.set(0, HEAD_MIDDLE, 0.003);
  head.add(skull);
  // Children have bigger heads for their size.
  if (stage === 'child') head.scale.setScalar(1.22);
  torso.add(head);

  const legs: THREE.Object3D[] = [];
  const knees: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  const elbows: THREE.Object3D[] = [];
  const hands: THREE.Object3D[] = [];
  const tool = TOOL[work];
  for (const side of [-1, 1]) {
    const leg = buildLeg(o, woman, side);
    leg.hip.position.set(side * 0.0185, LEG_TOP, 0);
    g.add(unit(leg.hip));
    legs.push(leg.hip);
    if (leg.knee) knees.push(unit(leg.knee));
    const arm = buildArm(side, o, woman, skin);
    arm.shoulder.position.set(side * (woman ? 0.0375 : 0.0445), SHOULDER - HIP - (woman ? 0.006 : 0), 0);
    torso.add(unit(arm.shoulder));
    arms.push(arm.shoulder);
    elbows.push(unit(arm.elbow));
    hands.push(unit(arm.hand));
    if (side === -1) tool?.build(arm.hand);
    else if (work === 'musician') {
      const fiddle = buildFiddle();
      fiddle.position.set(-0.004, -FOREARM, 0.004);
      fiddle.rotation.set(0.72, 0, 0.3);
      arm.elbow.add(fiddle);
    }
  }
  let skirt: THREE.Group | undefined;
  if (woman) {
    skirt = unit(buildSkirt(o));
    skirt.position.y = HIP;
    g.add(skirt);
  }
  g.userData = {
    villagerId: v.id, familyId: v.familyId, job: v.job, work, stage, married: marriedOf(v), widowed: !!v.widowed, size: woman ? 0.94 : 1, skirted: woman, hat: o.hat,
    legs, knees, arms, elbows, hands, torso, head, skirt, tool: tool?.kind ?? 'none', grip: tool?.grip ?? 0,
    last: new THREE.Vector2(NaN, NaN), lastT: NaN, heading: 0, speed: 0, phase: 0, doing: null, from: null, pose: null, ease: 1,
  };
  return g;
}

/** A villager in the folk costume of their culture: trousers and hats for men, skirts and scarves for women. Merged to one mesh per moving piece. */
export function makePerson(v: Villager, culture: Culture, bornCulture = culture, style?: HungarianStyle, cloak?: string): Person {
  const g = makePersonUnmerged(v, culture, bornCulture, style, cloak);
  const d = g.userData;
  for (const piece of [...d.legs, ...d.knees, ...d.hands, ...d.elbows, ...d.arms, d.head, d.torso, d.skirt]) if (piece) mergeStatic(piece);
  return g;
}

/** Lets a rebuilt figure carry on from the one it replaces: the same place, heading, step and pose. */
export function inheritMotion(p: Person, old: Person): void {
  const { last, lastT, heading, speed, phase, doing, from: leaving, pose, ease } = old.userData;
  Object.assign(p.userData, { last: last.clone(), lastT, heading, speed, phase, doing, from: leaving, pose, ease });
  p.rotation.y = old.rotation.y;
}

/** Frees the merged geometry a figure owns. Shared, cached geometry and materials are left alone. */
export function disposePerson(p: THREE.Object3D): void {
  p.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.userData.ownGeometry) m.geometry.dispose();
  });
}

const hold = new THREE.Vector3();
const reach = new THREE.Vector3();
const aim = new THREE.Vector3();
const side1 = new THREE.Vector3();
const side2 = new THREE.Vector3();
const from = new THREE.Matrix4();
const to = new THREE.Matrix4();
const turned = new THREE.Quaternion();
const straight = new THREE.Quaternion();

/** Bends the left arm so its hand meets the tool in the right hand, as far as `k` (0..1) of the way from its own pose. */
function gripWithLeft(d: Person['userData'], k: number): void {
  const [right, left] = d.arms;
  // Where the left hand should be, measured from the left shoulder.
  hold.set(0, -d.grip, 0).applyQuaternion(d.hands[0].quaternion).add(d.hands[0].position);
  hold.applyQuaternion(d.elbows[0].quaternion).add(d.elbows[0].position).applyQuaternion(right.quaternion).add(right.position).sub(left.position);
  const far = THREE.MathUtils.clamp(hold.length(), 0.02, (UPPER_ARM + FOREARM) * 0.995);
  const flex = Math.PI - Math.acos(THREE.MathUtils.clamp((UPPER_ARM ** 2 + FOREARM ** 2 - far ** 2) / (2 * UPPER_ARM * FOREARM), -1, 1));
  // The arm as bent, before turning: hand direction and the side the elbow sticks out on.
  reach.set(0, -UPPER_ARM - FOREARM * Math.cos(flex), FOREARM * Math.sin(flex)).normalize();
  side1.set(0, -1, 0).addScaledVector(reach, reach.y).add(aim.set(0, 0, -1e-4)).normalize();
  aim.crossVectors(reach, side1);
  from.makeBasis(reach, side1, aim);
  // The same after turning: towards the tool, elbow down and out.
  reach.copy(hold).normalize();
  side2.set(0.6, -1, -0.2).normalize();
  side2.addScaledVector(reach, -side2.dot(reach)).normalize();
  aim.crossVectors(reach, side2);
  to.makeBasis(reach, side2, aim);
  turned.setFromRotationMatrix(to.multiply(from.transpose()));
  left.quaternion.slerp(turned, k);
  d.elbows[1].quaternion.slerp(straight.setFromAxisAngle(aim.set(1, 0, 0), -flex), k);
}

/** Puts the figure's joints where a pose has them. */
function applyPose(p: Person, pose: Pose): void {
  const d = p.userData;
  const rise = legRise(pose.hipR, pose.kneeR, pose.hipL, pose.kneeL, !d.skirted);
  const stoop = d.stage === 'elder' ? 0.13 : 0;
  d.torso.position.y = HIP + rise;
  d.torso.rotation.set(pose.lean + stoop, pose.twist, pose.tilt);
  d.head.rotation.set(pose.nod - (pose.lean + stoop) * 0.45, pose.turn, -pose.tilt * 0.6, 'YXZ');
  [pose.hipR, pose.hipL].forEach((hip, i) => {
    d.legs[i].rotation.x = -hip;
    d.legs[i].position.y = LEG_TOP + rise;
  });
  if (d.knees.length) {
    d.knees[0].rotation.x = pose.kneeR;
    d.knees[1].rotation.x = pose.kneeL;
  }
  d.arms[0].rotation.set(-pose.armR, 0, -pose.outR);
  d.arms[1].rotation.set(-pose.armL, 0, pose.outL);
  d.elbows[0].rotation.set(-pose.elbowR, 0, pose.inR);
  d.elbows[1].rotation.set(-pose.elbowL, 0, -pose.inL);
  d.hands[0].rotation.set(-pose.wrist, pose.roll, 0);
  if (pose.grip > 0 && d.grip) gripWithLeft(d, pose.grip);
  if (d.skirt) {
    d.skirt.position.y = HIP + rise;
    d.skirt.rotation.set((pose.lean + stoop) * 0.22, pose.twist * -0.5, pose.sway);
  }
}

/** How long a figure takes to go from one movement to another, in seconds. */
const EASE_SECONDS = 0.35;

/**
 * Moves the figure's limbs: a walk paced by how fast it is going, or, standing still, whatever `activity` it is at,
 * turned towards `focus` (a point on the ground, see `workFocus`) when there is one.
 */
export function animatePerson(p: Person, x: number, z: number, t: number, activity: Activity, focus?: readonly [number, number] | null): void {
  const d = p.userData;
  const dx = x - d.last.x;
  const dz = z - d.last.y;
  const first = !Number.isFinite(dx);
  // A hidden tab can leave a long gap: treat it as a moment.
  const dt = first ? 0 : Math.min(0.1, Math.max(0, t - d.lastT));
  const step = first ? 0 : Math.hypot(dx, dz);
  const moving = step > 0.0005;
  const facing = !moving && focus ? focus : null;
  if (moving) d.heading = Math.atan2(dx, dz);
  else if (facing) d.heading = Math.atan2(facing[0] - x, facing[1] - z);
  if (first) p.rotation.y = d.heading = facing ? d.heading : d.heading || hash2(d.villagerId, 2) * 6.28;
  d.last.set(x, z);
  d.lastT = t;
  // Turn smoothly towards the heading.
  let diff = d.heading - p.rotation.y;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  p.rotation.y += diff * (1 - Math.exp(-dt * 13));

  const doing = moving ? 'walk' : activity;
  if (doing !== d.doing) {
    d.from = d.pose;
    d.ease = d.from ? 0 : 1;
    d.doing = doing;
  }
  let pose: Pose;
  if (moving) {
    if (dt > 0) d.speed += (step / dt - d.speed) * (1 - Math.exp(-dt * 8));
    d.phase = (d.phase + dt * cadence(d.speed, p.scale.x)) % (Math.PI * 2);
    pose = carry(walkPose(d.phase, d.skirted), d.tool);
  } else {
    d.speed = 0;
    pose = poseFor(activity, t, d.villagerId, d.skirted, d.tool);
  }
  if (d.ease < 1 && d.from) {
    d.ease = Math.min(1, d.ease + dt / EASE_SECONDS);
    const k = d.ease * d.ease * (3 - 2 * d.ease);
    pose = blendPose(d.from, pose, k);
  }
  d.pose = pose;
  applyPose(p, pose);
}
