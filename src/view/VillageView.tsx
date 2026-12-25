import { isGone, isLent } from '../sim/events';
import { plotSiteAt } from '../sim/sites';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { isWorn } from '../sim/upkeep';
import { decorationsOf } from '../sim/decor';
import { canWork } from '../sim/jobs';
import type { OrderTarget } from '../sim/orders';
import { calendarOf, type Season } from '../sim/calendar';
import { underPhoneNote } from '../ui/useKeyboardControls';
import { dropsOnLeave, hoverPoint, placeBuildingTool, previewStale, rememberedPoint, stagesOnTap, takesBack } from '../ui/placing';
import { selectedVillagerIds, useUi } from '../ui/uiState';
import { canBeDragged, villagerDrag } from '../ui/villagerDrag';
import { boxRect, idsInRect, selectionOf, startsBoxDrag } from './boxSelect';
import { isLongPress, moveMarkerAt } from './moveMarker';
import { CameraSlide } from './cameraSlide';
import { CameraFollow, PressTravel } from './cameraFollow';
import { HeldKeys, appliesOnRelease, Fingers, leftLetGoInChord, mouseButtonsFor, touchesFor, isClick, ordersOnRelease, panStep, putsToolAway, selectsOnRelease, startTarget } from './cameraPan';
import balance from '../sim/balance.json';
import { PathStroke } from './pathInput';
import { committedPoints, previewStroke, strokeReleaseAction, type StrokePreview } from './pathPreview';
import { ribbonGeometry } from './pathRibbon';
import { buildPlannedPaths } from './plannedPaths';
import { useGame } from '../ui/useGame';
import { activeFamilies, type GameState } from '../sim/state';
import { fonoGlow } from './fonoLight';
import { festivalHeldToday, festivalIdToday, unreadFestivalHeld, preparedToday, choicesToday } from '../sim/festival';
import { leaveWorkOn } from '../sim/dayHours';
import { routeBetween, blockedAt } from '../sim/pathfinding';
import { carolling, festivalDancing, festivalEvening, festivalMasked, festivalCrowned, marchingMusician, villagerPosition } from '../sim/positions';
import { atBed, bedOf } from '../sim/bedtime';
import { buildCamp, Camps } from './camps';
import { wearCarnivalMask } from './masks';
import { wearFlowerCrown } from './flowerCrown';
import { DepartingCarts } from './departingCarts';
import { ParadeCart } from './paradeCart';
import { Geese } from './geese';
import { paradeHead } from '../sim/parade';
import { floatWarnings } from './houseWarnings';
import { aside } from '../sim/solid';
import { createWalkers } from './walker';
import { applyCameraView, applyFigureViews, cameraView, figureViews } from './viewSnapshot';
import { buildGhost, disposeGhost, ghostKey, ghostPose } from './buildingGhost';
import { isMature } from '../sim/vintage';
import { villageStitchers } from './embroideredGoods';
import { disposeInstances } from './disposeInstances';
import { NeighbourPeople } from './neighbourPeople';
import { NeighbourScenes } from './neighbourSceneView';
import { buildingKey, buildingModel, fonoGlass, litGlass, plotFences, type BuildingLook } from './buildings';
import { obbCorners, type Obb } from '../sim/geom';
import { toolPreview } from './toolPreview';
import { compileInBackground, warmUpBuildings } from './warmUp';
import { warmUpPreviews } from './buildingPreview';
import { removeAt, removeTarget } from './removeTarget';
import { wind } from './crops';
import { Birds, carryCarolLantern, Smoke, Weather } from './effects';
import { animateFestivalDecor } from './greenFire';
import { dressGreen } from './greenDress';
import { mayTreeUp, stageLift } from '../sim/greenLayout';
import { workBars } from './workBars';
import { WorkBarSprites } from './workBarSprites';
import { celestialLight, daylight, skyColors, timeOfDay } from './daylight';
import { PostFx } from './postFx';
import { PHOTO_MIN_DISTANCE, photoRatio, photoSeason, photoTimeOfDay } from '../ui/photoSettings';
import { setPhotoCapture } from '../ui/photoCapture';
import { markOverlay, seeAllLayers } from './aoLayer';
import { lookParams } from './postLook';
import { installShadeTint } from './shadeTint';
import { installRimLight, rimStrength, setRimLight } from './rimLight';
import { graphics } from './graphics';
import { AdaptiveResolution, canvasRendering, grassPixelRatio, isAdaptiveMode, pixelRatioCap } from './resolution';
import { hasSwayingCasters, ShadowSchedule, shadowsOnDemand } from './shadowSchedule';
import { placeShadowLight, ShadowFocus } from './shadowFocus';
import { makeMoon } from './moon';
import { buildSurroundings, LOOKS, skyTexture, surroundScale } from './ground';
import { bakeSkyEnv } from './seasonEnv';
import { groundMaterial, loadGroundTextures } from './groundMaterial';
import { createGroundWeights, syncGroundWeights } from './groundWeights';
import { hash2 } from './noise';
import type { Walker } from './grassBend';
import { Meadow, bindGrassMasks, grassDensity, grassDirtyBoxes, grassFeatures, grassPixelsPerUnit, grassViewHeight, setGrassRenderHeight, setGrassViewHeight } from './grass';
import { ADULT_HEIGHT } from './scale';
import { CAMERA_FOV, CAMERA_MAX_DISTANCE, CAMERA_MIN_DISTANCE, START_CAMERA_OFFSET } from './cameraLimits';
import type { Feature } from './dirtyRect';
import { buildFog } from './fogLayer';
import { FOG_RANGE } from './looks';
import { isExplored } from '../sim/fog';
import { MARK_HEIGHT, markSprite, placeKey, placeModel } from './places';
import { placeMark, type Mark } from '../sim/places';
import { buildPond, buildRocks, buildTrees } from './nature';
import { buildVineyardSlopes } from './vineyardSlopes';
import { buildCrossings, buildStreams } from './streams';
import { buildOutline } from './selectionOutline';
import { outlineGeometry } from './fieldOutline';
import { addCorner, dragRectangle, fieldTool, finishDraft, hoverDraft, snapPoint, stepBack, undoCorner, type FieldTool } from './fieldDraft';
import { fieldPreview } from './fieldPreview';
import { shapeHash } from '../sim/map';
import { freeze } from './staticMatrix';
import { disposeScene } from './disposeScene';
import { FestivalDecorations } from './festivalDecor';
import { isShared, markShared } from './materials';
import { buildGroundMesh, footingHeight, groundPointAt, seat, updateGroundHeights } from './terrain';
import { terrainHeight } from '../sim/terrain';
import { pick, type Picked, selectionFor } from './picking';
import { allBadges, badgeText, houseBadges, villageBadges } from './nameBadge';
import { HOUSE_STYLE, NameOverlay, NameSprites } from './nameSprites';
import { IDLE_MARKER_RADIUS, placeIdleMarker } from './idleMarker';
import { sheepKey, sheepModel, sheepPose } from './sheep';
import type { GameNode } from '../sim/nodes';
import { SheepDrag } from './sheepDrag';
import { bushKey, bushLaden, bushModel, setBushLibrary } from './bushes';
import { plantedKey, plantedModel, setPlantedTreeLibrary } from './plantedTrees';
import { loadBushLibrary, loadTreeLibrary } from './ezTreeLibrary';
import { startEzBushes, startEzTrees } from './ezTreeLoad';
import { hallKey, loadHall, startHall } from './hallModel';
import { loadLongHouse, startLongHouse } from './longHouse';
import { outcropKey, outcropModel, stoneKey, stoneModel } from './stones';
import { turnSails } from './mill';
import { heardFrom, type Heard } from '../audio/hearing';
import { useAudio, type GameAudio } from '../ui/audio';
import { activityOf, festivalActivity } from './activity';
import { listenerAt, soundMade } from './workSounds';
import { festivalFocus, workFocus } from './workFocus';
import { styleOf } from '../sim/regionalStyles';
import { houseHome } from './houseStyles';
import { animatePerson, disposePerson, figureScale, inheritMotion, makePerson, needsRebuild, type Person } from './people';

// Coloured shade for every lit material; must run before the first material compiles.
installShadeTint();
installRimLight();

type BadgeKind = 'cold' | 'hungry';
const badgeCache = new Map<BadgeKind, THREE.SpriteMaterial>();
/** A round floating badge drawing a snowflake (cold) or a loaf (hungry). */
function badge(kind: BadgeKind): THREE.Sprite {
  let m = badgeCache.get(kind);
  if (!m) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const ring = kind === 'cold' ? '#2f8fe8' : '#e8781f';
    if (ctx) {
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = ring;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(32, 32, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineCap = 'round';
      if (kind === 'cold') {
        ctx.strokeStyle = ring;
        ctx.lineWidth = 4;
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI) / 3;
          const dx = Math.cos(a) * 15;
          const dy = Math.sin(a) * 15;
          ctx.beginPath();
          ctx.moveTo(32 - dx, 32 - dy);
          ctx.lineTo(32 + dx, 32 + dy);
          ctx.stroke();
          for (const sgn of [-1, 1]) {
            const ex = 32 + sgn * dx * 0.6;
            const ey = 32 + sgn * dy * 0.6;
            for (const t of [-0.6, 0.6]) {
              ctx.beginPath();
              ctx.moveTo(ex, ey);
              ctx.lineTo(ex + Math.cos(a + Math.PI / 2 + t + (sgn > 0 ? 0 : Math.PI)) * 5, ey + Math.sin(a + Math.PI / 2 + t + (sgn > 0 ? 0 : Math.PI)) * 5);
              ctx.stroke();
            }
          }
        }
      } else {
        ctx.fillStyle = '#c98a3e';
        ctx.beginPath();
        ctx.ellipse(32, 34, 17, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#8a5520';
        ctx.lineWidth = 3;
        for (const x of [24, 32, 40]) {
          ctx.beginPath();
          ctx.moveTo(x - 3, 29);
          ctx.lineTo(x + 3, 37);
          ctx.stroke();
        }
      }
    }
    const t = markShared(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    m = markShared(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    badgeCache.set(kind, m);
  }
  const s = markOverlay(new THREE.Sprite(m));
  s.scale.set(0.32, 0.32, 1);
  s.renderOrder = 10;
  return s;
}

/** Reflections and fog for a season; the sky, sun and colours follow the time of day each frame. */
function applySeasonLook(scene: THREE.Scene, season: Season, envs: Map<Season, THREE.Texture>, pmrem: THREE.PMREMGenerator, haze = 1) {
  const look = LOOKS[season];
  scene.fog = new THREE.Fog(look.fog, FOG_RANGE.near, FOG_RANGE.far * haze);
  let env = envs.get(season);
  if (!env) {
    env = bakeSkyEnv(pmrem, skyTexture(season));
    envs.set(season, env);
  }
  scene.environment = env;
}

/** How far above a villager's feet a name sits (just over a hat), and the idle marker above that. */
const HEAD_CLEAR = ADULT_HEIGHT * 1.4;
/** How wide the line round a selected or drawn field is. */
const FIELD_EDGE_WIDTH = 0.09;
/** How far over the ground a neighbouring village's name stands. */
const NEIGHBOUR_NAME_HEIGHT = 3;
const MARKER_CLEAR = ADULT_HEIGHT * 1.65;

/** A dome of stars that fades in at night. They write no depth, so the ambient occlusion (which reads the scene depth) ignores them. */
function makeStars(cx: number, cz: number): THREE.Points {
  const n = 900;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = hash2(i, 1, 5) * Math.PI * 2;
    const y = 0.08 + hash2(i, 2, 5) * 0.92;
    const r = Math.sqrt(1 - y * y);
    pos.set([cx + Math.cos(a) * r * 190, y * 190, cz + Math.sin(a) * r * 190], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: '#fffaf0', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
  return new THREE.Points(g, m);
}

export function VillageView() {
  const game = useGame();
  const ui = useUi();
  const mountRef = useRef<HTMLDivElement>(null);
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const audioRef = useRef<GameAudio | undefined>(undefined);
  audioRef.current = useAudio()?.audio;

  useEffect(() => {
    const mount = mountRef.current!;
    const store = game;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    let deviceRatio = window.devicePixelRatio;
    const adaptive = new AdaptiveResolution({ cap: pixelRatioCap(deviceRatio, graphics.settings) });
    renderer.setPixelRatio(adaptive.ratio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Redrawn only when it could have changed (see ShadowSchedule), not every frame.
    shadowsOnDemand(renderer);
    const shadowSchedule = new ShadowSchedule();
    /** Bumped whenever casters, ground, season or graphics change, so the shadow map is redrawn. */
    let shadowKey = 0;
    let swaying = false;
    mount.appendChild(renderer.domElement);
    // The pixel look draws a small buffer; the browser blows it up with hard square pixels.
    renderer.domElement.style.imageRendering = canvasRendering(graphics.settings);
    const scene = new THREE.Scene();
    let post: PostFx | null = null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envs = new Map<Season, THREE.Texture>();
    scene.environmentIntensity = 0.45;

    const { width, height } = store.state.map;
    const centre = new THREE.Vector3(width / 2, 0, height / 2);
    const hemi = new THREE.HemisphereLight('#cfe6ff', '#5d6b3a', 1);
    // The only directional light (the moon borrows it by night): the rim light and grass glow read its shadow
    // as the last directional light in three's light loop (see rimLight.ts). Keep it the only one.
    const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
    sun.position.set(centre.x - 16, 24, centre.z + 9);
    sun.target.position.copy(centre);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0003;
    sun.shadow.radius = 3;
    scene.add(hemi, sun, sun.target);
    // The shadow box follows the camera target, so shadows never end at an invisible edge in view.
    const shadowFocus = new ShadowFocus(centre.x, centre.z);
    /** Unit vector towards the shadow-casting light, kept so the sun can be re-placed when the focus moves. */
    const lightDir = new THREE.Vector3(0, 1, 0);
    function placeSun() {
      placeShadowLight(sun, shadowFocus, lightDir);
    }
    // Sets the box before the first daylight is applied.
    placeSun();

    // The sky: a gradient repainted as the day turns, stars and a moon by night.
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = skyTex;
    let skyKey = '';
    const stars = makeStars(centre.x, centre.z);
    const moon = makeMoon();
    scene.add(stars, moon);
    const nightBlue = new THREE.Color('#3a4d80');
    const moonLight = new THREE.Color('#9fb3e8');
    const duskOrange = new THREE.Color('#ff8a3c');
    const sunDir = new THREE.Vector3();
    /** Sun, moon, sky and lamplight for the current moment. */
    function applyDaylight(season: Season, tod: number, state: GameState) {
      const look = LOOKS[season];
      const d = daylight(tod, season);
      const sky = skyColors(season, d);
      const key = sky.top + sky.horizon + sky.fog;
      if (key !== skyKey) {
        skyKey = key;
        const ctx = skyCanvas.getContext('2d');
        if (ctx) {
          const g = ctx.createLinearGradient(0, 0, 0, 256);
          g.addColorStop(0, sky.top);
          g.addColorStop(0.75, sky.horizon);
          g.addColorStop(1, sky.fog);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 4, 256);
          skyTex.needsUpdate = true;
        }
        (scene.fog as THREE.Fog | null)?.color.set(sky.fog);
        pond.setSky(sky.horizon);
        streamsView.setSky(sky.horizon);
      }
      fog.setLook(sky.fog, 1 - 0.5 * d.night);
      // By night the moon takes over the shadow-casting light; both fade out near the horizon.
      const light = celestialLight(d);
      sunDir.set(...light.dir);
      lightDir.copy(sunDir);
      placeSun();
      if (light.byMoon) sun.color.copy(moonLight);
      else sun.color.set(look.sun).lerp(duskOrange, d.warmth * 0.75);
      sun.intensity = light.byMoon ? 0.5 * light.moon : look.sunIntensity * light.sun;
      hemi.color.set(look.hemiSky).lerp(nightBlue, d.night * 0.8);
      hemi.groundColor.set(look.hemiGround).lerp(nightBlue, d.night * 0.5);
      hemi.intensity = look.hemiIntensity * d.ambient;
      scene.environmentIntensity = 0.45 * (0.25 + 0.75 * (1 - d.night));
      litGlass.emissiveIntensity = d.night * 2.4 + d.warmth * 0.4;
      fonoGlass.emissiveIntensity = fonoGlow(state, d);
      (stars.material as THREE.PointsMaterial).opacity = Math.max(0, d.night * 1.2 - 0.2);
      moon.position.copy(centre).addScaledVector(sunDir.set(...light.moonDir), 170);
      moon.lookAt(centre);
      (moon.material as THREE.MeshBasicMaterial).opacity = d.night;
      moon.visible = d.night > 0.01;
      setRimLight(light.dir, sun.color, light.byMoon ? 0 : rimStrength(season, d));
      lookNow = { params: lookParams(season, d), sunDir: light.dir, hazeColor: sky.fog };
      lightNow = { dir: light.dir, byMoon: light.byMoon, dark: Math.min(1, d.night + d.warmth * 0.4) };
    }
    /** The screen look for this moment, handed to the post passes once the camera has moved for the frame. */
    let lightNow: { dir: [number, number, number]; byMoon: boolean; dark: number } | null = null;
    let lookNow: { params: ReturnType<typeof lookParams>; sunDir: [number, number, number]; hazeColor: string } | null = null;

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 400);
    const controls = new OrbitControls(camera, renderer.domElement);
    // Open on the family's house, wherever the village lies.
    const look0 = startTarget(store.state);
    controls.target.set(look0.x, terrainHeight(store.state.map, look0.x, look0.z), look0.z);
    camera.position.set(look0.x + START_CAMERA_OFFSET.x, controls.target.y + START_CAMERA_OFFSET.y, look0.z + START_CAMERA_OFFSET.z);
    controls.minDistance = CAMERA_MIN_DISTANCE;
    controls.maxDistance = CAMERA_MAX_DISTANCE;
    controls.maxPolarAngle = 1.35;
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.mouseButtons = mouseButtonsFor() as typeof controls.mouseButtons;
    controls.touches = touchesFor(undefined) as typeof controls.touches;
    // WASD and the arrow keys glide the camera over the ground while held.
    const heldKeys = new HeldKeys(() => !!document.querySelector('.modal-backdrop'));
    const onPanKey = (e: KeyboardEvent) => heldKeys.handle(e);
    const onBlur = () => heldKeys.clear();
    window.addEventListener('keydown', onPanKey);
    window.addEventListener('keyup', onPanKey);
    window.addEventListener('blur', onBlur);
    controls.screenSpacePanning = false;
    // The camera stays on the followed villager until the player moves the view.
    const cameraFollow = new CameraFollow();
    // A tap jitters the view by a few pixels before it snaps back: only a press past the click slop takes it over.
    const pressTravel = new PressTravel();
    let dragging = false;
    controls.addEventListener('start', () => (dragging = true));
    controls.addEventListener('end', () => (dragging = false));
    applyCameraView(store.restoredView('camera'), camera, controls.target);
    controls.update();
    const stopKeepingCamera = store.keep('camera', () => cameraView(camera, controls.target));
    post = new PostFx(renderer, scene, camera);
    post.setPixelLook(graphics.settings.pixelLook);

    // The painted ground of the map, and the hills and mountains around it.
    const map = store.state.map;
    const groundWeights = createGroundWeights(map);
    const groundMat = groundMaterial(groundWeights, map, loadGroundTextures(renderer.capabilities.getMaxAnisotropy()));
    const ground = buildGroundMesh(map, groundMat.material);
    const surroundings = buildSurroundings(map, groundMat.material);
    const trees = buildTrees(store.state, { holdToyTrees: true });
    const vineSlopes = buildVineyardSlopes(store.state, surroundings.hills.geometry);
    // The realistic EZ-Tree models are big, so they load after the first frame; the forest is left undrawn until then rather than showing the toy trees.
    const stopTreeLoad = startEzTrees(loadTreeLibrary(map.seed ?? 1), trees, () => refresh());
    const stopBushLoad = startEzBushes(loadBushLibrary(map.seed ?? 1), map.seed ?? 1, () => refresh());
    // Houses with a porch and a thatched roof are drawn from a Blender model that loads after the first frame.
    const longHouseLoad = loadLongHouse();
    const stopLongHouseLoad = startLongHouse(longHouseLoad, () => refresh());
    const stopHallLoad = startHall(loadHall(), () => refresh());
    let closed = false;
    // Then, in idle moments, everything the player can build is made ready, so choosing and placing it never stalls. The
    // house model comes first (or fails to), as it decides what a house looks like.
    void longHouseLoad
      .catch(() => undefined)
      .then(async () => {
        for (const tool of [hover, ghost, ribbon, buildCamp(), vineSlopes.group, geese.group, dressGreen('midsummer', {}), dressGreen('stMartin', {}), dressGreen('may', {})]) await prepare(tool);
        await warmUpBuildings(store.state, prepare, () => closed);
        if (!closed) warmUpPreviews();
      });
    const pond = buildPond(map);
    const streamsView = buildStreams(map);
    const crossings = buildCrossings();
    const plannedPaths = buildPlannedPaths();
    const fog = buildFog(map, store.state);
    const smoke = new Smoke();
    const weather = new Weather(width, height);
    // Birds wheel over the village, wherever it lies.
    const birds = new Birds(look0.x, look0.z);
    const camps = new Camps();
    const carts = new DepartingCarts();
    const paradeCart = new ParadeCart(scene);
    const geese = new Geese();
    scene.add(ground, surroundings.hills, surroundings.mountains, trees.group, vineSlopes.group, buildRocks(store.state), pond.group, streamsView.group, crossings.group, plannedPaths.group, smoke.group, weather.points, birds.group, camps.group, carts.group, geese.group, fog.group);

    // The containers sit at the origin and never move; what they hold keeps its own flags.
    const dynamic = freeze(new THREE.Group());
    dynamic.name = 'dynamic';
    const people = freeze(new THREE.Group());
    people.name = 'people';
    let fences = new THREE.Group();
    // The meadow grass reads the ground's weight maps and the fog mask on the GPU, so a path or a lifted fog needs no new grass.
    bindGrassMasks({ w1: groundMat.weightTextures.w1, w2: groundMat.weightTextures.w2, fog: fog.mask }, map);
    let meadow = new Meadow(store.state);
    /** What the grass was last set up for. */
    let grassFor: { state: typeof store.state; season: Season | null; density: number; features: Feature[] } = { state: store.state, season: null, density: 0, features: grassFeatures(store.state) };
    const villagesAround = new NeighbourScenes();
    // Not in `people`: they cannot be picked, boxed or given orders.
    const strangers = new NeighbourPeople();
    scene.add(dynamic, people, fences, meadow.group, villagesAround.group, strangers.group);
    const festivalDecor = new FestivalDecorations(scene, (x, y) => terrainHeight(store.state.map, x, y), (x, y) => blockedAt(store.state, x, y));

    // Placement preview: a tinted footprint with a bright outline.
    const hover = new THREE.Group();
    const hoverFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#3c3', transparent: true, opacity: 0.35, depthWrite: false }),
    );
    const hoverEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.3, 1).translate(0, 0.15, 0)),
      new THREE.LineBasicMaterial({ color: '#3c3' }),
    );
    markOverlay(hoverFill);
    markOverlay(hoverEdge);
    hover.add(hoverFill, hoverEdge);
    hover.visible = false;
    scene.add(hover);
    // Where the pointer itself is, drawn faintly when the box snapped away from it (to a plot front or along a path).
    const ghost = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.1, 1).translate(0, 0.05, 0)),
      new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 }),
    );
    markOverlay(ghost);
    ghost.visible = false;
    scene.add(ghost);
    // A see-through copy of the building being placed, so the player sees what it will look like, not only its footprint.
    let buildingGhost: { key: string; obj: THREE.Group } | null = null;
    const clearBuildingGhost = () => {
      if (!buildingGhost) return;
      scene.remove(buildingGhost.obj);
      disposeGhost(buildingGhost.obj);
      buildingGhost = null;
    };
    /** Stands a unit box on the highest corner of an oriented footprint so no slope hides it. */
    const seatBox = (obj: THREE.Object3D, o: Obb) => {
      obj.scale.set(o.w, 1, o.h);
      obj.rotation.y = -o.rot;
      let top = -Infinity;
      for (const [cx, cz] of obbCorners(o)) top = Math.max(top, terrainHeight(store.state.map, cx, cz));
      obj.position.set(o.x, top + 0.04, o.y);
    };

    /** Builds the shaders for something about to be drawn, for the target the frame is drawn into (see renderFrame). */
    const prepare = (o: THREE.Object3D) => compileInBackground(renderer, o, camera, scene, graphics.settings.effects && post ? post.composer.readBuffer : null);

    // The path being dragged: a soft ribbon, green while the way is clear and red from the first sample that is not.
    const ribbon = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    markOverlay(ribbon);
    ribbon.renderOrder = 2;
    ribbon.frustumCulled = false;
    ribbon.visible = false;
    scene.add(ribbon);

    // A pulsing ring under whatever is selected.
    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffd35a', transparent: true, opacity: 0.9, depthWrite: false }),
    );
    markOverlay(selectRing);
    selectRing.visible = false;
    scene.add(selectRing);

    // A selected field is shown by its own edge: a ring round its box would say little about its shape.
    const fieldEdge = new THREE.Mesh(new THREE.BufferGeometry(), selectRing.material);
    markOverlay(fieldEdge);
    fieldEdge.visible = false;
    fieldEdge.frustumCulled = false;
    scene.add(fieldEdge);
    let fieldEdgeKey = -1;

    // The field tool's drawing, rebuilt when it or the village changes.
    const draft = new THREE.Group();
    scene.add(draft);
    let drafted: unknown = null;
    let draftedVersion = -1;
    function showDraft() {
      const { tool, photo } = uiRef.current;
      const shown = photo || tool?.type !== 'field' ? null : tool;
      if (shown === drafted && (!shown || store.version === draftedVersion)) return;
      drafted = shown;
      draftedVersion = store.version;
      for (const child of [...draft.children]) {
        child.traverse((o) => o instanceof THREE.Mesh && !isShared(o.geometry) && o.geometry.dispose());
        draft.remove(child);
      }
      if (shown) draft.add(fieldPreview(store.state, shown, (x, y) => terrainHeight(store.state.map, x, y)));
    }
    // A golden halo around the selected rock, bush or tree, rebuilt when the selection changes.
    let halo: THREE.Group | null = null;
    let haloFor: THREE.Object3D | null = null;
    function setHalo(source: THREE.Object3D | null) {
      if (source === haloFor) return;
      haloFor = source;
      if (halo) scene.remove(halo);
      halo = source ? buildOutline(source) : null;
      if (halo) scene.add(halo);
    }
    // A boxed group gets a ring each, made on demand.
    const groupRings: THREE.Mesh[] = [];
    function ringFor(i: number) {
      if (!groupRings[i]) {
        const ring = new THREE.Mesh(selectRing.geometry, selectRing.material);
        markOverlay(ring);
        scene.add(ring);
        groupRings[i] = ring;
      }
      return groupRings[i];
    }

    // A flag on the ground where the selected villager was sent: a ring with a short post.
    const moveMarker = new THREE.Group();
    const moveMaterial = new THREE.MeshBasicMaterial({ color: '#7fe07f', transparent: true, opacity: 0.9, depthWrite: false });
    moveMarker.add(new THREE.Mesh(new THREE.RingGeometry(0.22, 0.28, 32).rotateX(-Math.PI / 2), moveMaterial));
    const movePost = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), moveMaterial);
    movePost.position.y = 0.25;
    moveMarker.add(movePost);
    markOverlay(moveMarker);
    moveMarker.visible = false;
    scene.add(moveMarker);

    const villagerMeshes = new Map<number, Person>();
    // A little spinning diamond over villagers who have nothing to do.
    const idleMarkers = new Map<number, THREE.Mesh>();
    const idleGeometry = new THREE.OctahedronGeometry(IDLE_MARKER_RADIUS);
    const idleMaterial = new THREE.MeshBasicMaterial({ color: '#ffd23f' });
    const buildingMeshes = new Map<number, { key: string; obj: THREE.Group }>();
    let season: Season | null = null;
    let badges: THREE.Sprite[] = [];
    const stones = freeze(new THREE.Group());
    stones.name = 'stones';
    scene.add(stones);
    const stoneMeshes = new Map<number, { key: string; obj: THREE.Object3D }>();
    const places = freeze(new THREE.Group());
    places.name = 'places';
    scene.add(places);
    /** The hidden places that have been seen, and the marks over those still to be visited. */
    const placeMeshes = new Map<number, { key: string; obj: THREE.Object3D }>();
    const placeMarks = new Map<number, { key: string; mark: Mark; sprite: THREE.Sprite }>();
    const bushes = freeze(new THREE.Group());
    bushes.name = 'bushes';
    scene.add(bushes);
    const bushMeshes = new Map<number, { key: string; obj: THREE.Object3D }>();
    // Sheep wander as a flock (the sim moves them overnight, the frame loop glides them); the group is also hit-tested for picking.
    const flock = freeze(new THREE.Group());
    flock.name = 'sheep';
    scene.add(flock);
    const sheepMeshes = new Map<number, { key: string; obj: THREE.Object3D }>();
    /** The sim's sheep as of the last rebuild, so the frame loop need not search every node for them. */
    const sheepNodes = new Map<number, GameNode>();

    /** Whether the land under a world point has been seen. */
    const seen = (x: number, z: number) => isExplored(store.state, x, z);
    /** Redraws the fog and leaves out of the draw calls everything that stands under it. */
    let fogCells = -1;
    let fogState = store.state;
    function applyFogState() {
      // A loaded or new game replaces the state: its fog is redrawn whatever the count.
      if (store.state !== fogState) {
        fogState = store.state;
        fogCells = -1;
      }
      // Only when ground was opened since the last time (or the game changed): repacking trees and grass is not free.
      const cells = store.state.explored.reduce((t, v) => t + v, 0);
      if (cells === fogCells) return;
      fogCells = cells;
      fog.update(store.state);
      trees.applyFog(seen);
      vineSlopes.applyFog(seen);
      for (const group of [stoneMeshes, bushMeshes, sheepMeshes]) for (const { obj } of group.values()) obj.visible = seen(obj.position.x, obj.position.z);
    }

    /** New grass for a new or loaded game; otherwise only its look, and the land a building, site or tree changed. */
    function refreshGrass(s: typeof store.state, now: Season) {
      const density = grassDensity(graphics.settings.grass);
      // The ground weights were just synced from this state, so their feature list is reused rather than computed again.
      const features = grassFeatures(s, groundWeights.painted?.features);
      if (grassFor.state !== s) {
        scene.remove(meadow.group);
        meadow.dispose();
        meadow = new Meadow(s);
        scene.add(meadow.group);
      } else meadow.update(s, grassDirtyBoxes(grassFor.features, features));
      if (grassFor.state !== s || grassFor.season !== now || grassFor.density !== density) meadow.setLook(now, density);
      grassFor = { state: s, season: now, density, features };
    }

    /** Hidden places appear once seen; a mark floats over each one the village knows of and has not been to. */
    function refreshPlaces(s: GameState) {
      const standing = new Set<number>();
      const marked = new Set<number>();
      for (const p of s.places) {
        const key = placeKey(p);
        if (p.seenOn !== undefined) {
          standing.add(p.id);
          const old = placeMeshes.get(p.id);
          if (old?.key !== key) {
            if (old) places.remove(old.obj);
            const obj = placeModel(p);
            seat(s.map, obj);
            placeMeshes.set(p.id, { key, obj });
            // Its shaders are made ready first, so finding a place never freezes the game.
            void prepare(obj).then(() => {
              if (placeMeshes.get(p.id)?.obj !== obj) return;
              places.add(obj);
              shadowKey++;
            });
          }
        }
        const mark = placeMark(p);
        if (!mark) continue;
        marked.add(p.id);
        const old = placeMarks.get(p.id);
        if (old?.key === key && old.mark === mark) continue;
        if (old) scene.remove(old.sprite);
        const sprite = markSprite(p, mark);
        scene.add(sprite);
        placeMarks.set(p.id, { key, mark, sprite });
      }
      for (const [id, { obj }] of placeMeshes)
        if (!standing.has(id)) {
          places.remove(obj);
          placeMeshes.delete(id);
        }
      for (const [id, { sprite }] of placeMarks)
        if (!marked.has(id)) {
          scene.remove(sprite);
          placeMarks.delete(id);
        }
    }

    function refresh() {
      const s = store.state;
      const now = photoSeason(uiRef.current.photo, calendarOf(s.day).season);
      if (now !== season) {
        season = now;
        applySeasonLook(scene, now, envs, pmrem, surroundScale(store.state.map));
        skyKey = '';
        surroundings.recolor(now);
        trees.recolor(now);
        vineSlopes.setSeason(now);
        pond.setSeason(now);
        streamsView.setSeason(now);
        weather.setSeason(now);
        birds.setSeason(now);
      }
      trees.update(s);
      crossings.update(s.map);
      plannedPaths.update(s.map);
      groundMat.setSeason(now);
      if (syncGroundWeights(groundWeights, s, now)) {
        groundMat.weightTextures.w1.needsUpdate = true;
        groundMat.weightTextures.w2.needsUpdate = true;
        groundMat.weightTextures.w3.needsUpdate = true;
      }
      // Only when the land itself changed: a new season recolours it and moves nothing.
      const landChanged = !!groundWeights.changed;
      if (landChanged) {
        // A new building may have levelled its site: the ground and everything standing on it follow.
        updateGroundHeights(ground, s.map);
        trees.reseat(s.map);
        for (const { obj } of stoneMeshes.values()) seat(s.map, obj);
        for (const { obj } of bushMeshes.values())
          seat(s.map, obj, obj.userData.planted ? footingHeight(s.map, obj.position.x, obj.position.z) - terrainHeight(s.map, obj.position.x, obj.position.z) - 0.02 : 0);
        for (const { obj } of sheepMeshes.values()) seat(s.map, obj);
        for (const { obj } of placeMeshes.values()) seat(s.map, obj);
        scene.remove(fences);
        disposeInstances(fences);
        fences = plotFences(s);
        scene.add(fences);
      }
      if (landChanged || grassFor.state !== s || grassFor.season !== now) refreshGrass(s, now);

      const festive = unreadFestivalHeld(s);
      badges = badges.filter((b) => b.parent?.parent && dynamic.children.includes(b.parent.parent));
      const present = new Set<number>();
      const chimneys: THREE.Vector3[] = [];
      for (const b of s.buildings) {
        present.add(b.id);
        const fam = s.families.find((f) => f.id === b.familyId);
        const kinds = b.kind === 'house' && b.done ? decorationsOf(s, b) : [];
        const look: BuildingLook = { season: now, familyColor: fam?.color, inhabited: !!fam && fam.leftOnDay === undefined, festive, decor: b.prideCulture && kinds.length ? { culture: b.prideCulture, kinds } : undefined, young: (b.kind === 'vineyard' || b.kind === 'orchard') && !isMature(s, b), worn: isWorn(s, b), home: houseHome(s, b), stitchers: b.kind === 'embroideryWorkshop' ? villageStitchers(s) : undefined };
        // A sign also follows the village's name and tier, and the barn grows with the tier.
        const written = b.kind === 'villageSign' ? `|${s.villageName}|${s.progression.tier}` : b.kind === 'villageHall' ? `|${hallKey(s.progression.tier)}` : '';
        const key = `${buildingKey(b, look)}|${fam?.cold}|${fam?.hungry}${written}`;
        let entry = buildingMeshes.get(b.id);
        if (!entry || entry.key !== key) {
          if (entry) {
            dynamic.remove(entry.obj);
            disposeInstances(entry.obj);
          }
          const obj = buildingModel(s, b, look);
          // The family's name stands just over the roof; measured before the badges are added.
          const roof = new THREE.Box3().setFromObject(obj).max.y - obj.position.y;
          const icons = [fam?.cold && badge('cold'), fam?.hungry && badge('hungry')].filter(Boolean) as THREE.Sprite[];
          // A cold or hungry badge floats at 1.25 in the building's own units; the name goes above it.
          obj.userData.nameHeight = Math.max(roof + 0.1, icons.length ? 1.5 * obj.scale.y : 0);
          icons.forEach((icon, i) => {
            const holder = new THREE.Group();
            holder.position.set((i - (icons.length - 1) / 2) * 0.36, 1.25, 0);
            holder.add(icon);
            badges.push(icon);
            obj.add(holder);
          });
          entry = { key, obj };
          buildingMeshes.set(b.id, entry);
          dynamic.add(obj);
        }
        const smokeAt = entry.obj.userData.smoke as THREE.Vector3 | undefined;
        if (smokeAt) {
          entry.obj.updateMatrixWorld(true);
          chimneys.push(entry.obj.localToWorld(smokeAt.clone()));
        }
      }
      for (const [id, entry] of buildingMeshes)
        if (!present.has(id)) {
          dynamic.remove(entry.obj);
          disposeInstances(entry.obj);
          buildingMeshes.delete(id);
        }
      villagesAround.update(s, now);
      strangers.update(s);
      chimneys.push(...villagesAround.chimneys);
      smoke.setSources(chimneys, now);

      // Stones shrink as they are worked and vanish when used up.
      const stonesLeft = new Set<number>();
      for (const n of s.nodes) {
        if (n.kind !== 'stone' && n.kind !== 'outcrop') continue;
        stonesLeft.add(n.id);
        const key = n.kind === 'outcrop' ? outcropKey(n) : stoneKey(n);
        const old = stoneMeshes.get(n.id);
        if (old?.key === key) continue;
        if (old) stones.remove(old.obj);
        const obj = n.kind === 'outcrop' ? outcropModel(n) : stoneModel(n);
        seat(s.map, obj);
        obj.visible = seen(obj.position.x, obj.position.z);
        stones.add(obj);
        stoneMeshes.set(n.id, { key, obj });
      }
      for (const [id, entry] of stoneMeshes)
        if (!stonesLeft.has(id)) {
          stones.remove(entry.obj);
          stoneMeshes.delete(id);
        }

      // Bushes show berries in summer and autumn and are bare once picked or out of season.
      const bushesLeft = new Set<number>();
      for (const n of s.nodes) {
        const planted = n.kind === 'tree' && n.plantedOn !== undefined;
        if (n.kind !== 'bush' && !planted) continue;
        bushesLeft.add(n.id);
        const key = planted ? plantedKey(s.day, n) : bushKey(s.day, n);
        const old = bushMeshes.get(n.id);
        if (old?.key === key) continue;
        if (old) bushes.remove(old.obj);
        const obj = planted ? plantedModel(s.day, n, s.map) : bushModel(n, bushLaden(s.day, n), s.day);
        // A planted tree stands itself on the low side of its foot; a bush sits on the land under its middle.
        if (!planted) seat(s.map, obj);
        obj.visible = seen(obj.position.x, obj.position.z);
        bushes.add(obj);
        bushMeshes.set(n.id, { key, obj });
      }
      for (const [id, entry] of bushMeshes)
        if (!bushesLeft.has(id)) {
          bushes.remove(entry.obj);
          bushMeshes.delete(id);
        }

      refreshPlaces(s);

      const sheepLeft = new Set<number>();
      sheepNodes.clear();
      for (const n of s.nodes) {
        if (n.kind !== 'sheep') continue;
        sheepLeft.add(n.id);
        sheepNodes.set(n.id, n);
        const key = sheepKey(n);
        const old = sheepMeshes.get(n.id);
        if (old?.key === key) continue;
        if (old) flock.remove(old.obj);
        const obj = sheepModel(n);
        seat(s.map, obj);
        obj.visible = seen(obj.position.x, obj.position.z);
        flock.add(obj);
        sheepMeshes.set(n.id, { key, obj });
      }
      for (const [id, entry] of sheepMeshes)
        if (!sheepLeft.has(id)) {
          flock.remove(entry.obj);
          sheepMeshes.delete(id);
        }

      const alive = new Set(s.villagers.map((v) => v.id));
      for (const [id, mesh] of villagerMeshes)
        if (!alive.has(id)) {
          people.remove(mesh);
          disposePerson(mesh);
          villagerMeshes.delete(id);
        }
      for (const v of s.villagers) {
        let g = villagerMeshes.get(v.id);
        if (g && needsRebuild(g, v)) {
          people.remove(g);
          disposePerson(g);
          g = undefined;
        }
        if (!g) {
          const fam = s.families.find((f) => f.id === v.familyId)!;
          const old = villagerMeshes.get(v.id);
          g = makePerson(v, fam.culture, s.families.find((f) => f.id === v.bornInto)?.culture, styleOf(s, fam));
          if (old) inheritMotion(g, old);
          people.add(g);
          villagerMeshes.set(v.id, g);
        }
        g.scale.setScalar(figureScale(v.age) * g.userData.size);
      }
      swaying = hasSwayingCasters(scene);
      shadowKey++;
    }
    refresh();
    applyFogState();
    const unsub = store.subscribe(() => {
      refresh();
      applyFogState();
    });
    /** Switches the render scale; resize() resizes the renderer and the post-processing targets to match. */
    function applyPixelRatio(r: number) {
      if (r !== renderer.getPixelRatio()) {
        renderer.setPixelRatio(r);
        resize();
      }
    }
    const isAdaptive = () => isAdaptiveMode(graphics.settings);
    let wasAdaptive = isAdaptive();
    function refreshCap() {
      adaptive.setCap(pixelRatioCap(deviceRatio, graphics.settings));
      // Leaving or entering adaptive mode starts again from the cap, even when the cap itself did not change.
      if (!isAdaptive() || !wasAdaptive) adaptive.restore();
      wasAdaptive = isAdaptive();
      applyPixelRatio(adaptive.ratio);
    }
    const unsubGraphics = graphics.subscribe(() => {
      // Grass density changed: refresh() would only see it on the next store change.
      if (grassFor.density !== grassDensity(graphics.settings.grass)) refreshGrass(store.state, photoSeason(uiRef.current.photo, calendarOf(store.state.day).season));
      shadowKey++;
      renderer.domElement.style.imageRendering = canvasRendering(graphics.settings);
      post?.setPixelLook(graphics.settings.pixelLook);
      refreshCap();
      // The grass's view height depends on the settings (grassPixelRatio), even when the render scale did not change.
      resize();
    });

    function resize() {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h);
      post?.setSize(w, h, renderer.getPixelRatio());
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      // The grass thins and sizes its blades by how big they look at full resolution (the screen's pixels, see grassPixelRatio), not in the adaptive
      // render scale's smaller buffer: a lower render scale must not thin the meadow, or the cheaper frame would raise the scale again.
      setGrassViewHeight(h * grassPixelRatio(deviceRatio, renderer.getPixelRatio(), graphics.settings));
      // The wind's bend fades by the pixels really drawn, so it follows the resolution setting.
      setGrassRenderHeight(h * renderer.getPixelRatio());
    }
    /** Picks up a new screen pixel density (window moved to another monitor), then resizes. */
    function checkDeviceRatio() {
      if (window.devicePixelRatio !== deviceRatio) {
        deviceRatio = window.devicePixelRatio;
        refreshCap();
      }
      resize();
    }
    const ro = new ResizeObserver(checkDeviceRatio);
    // The CSS size can stay the same when the density changes, so also watch the density itself, re-armed each time.
    let densityQuery: MediaQueryList | null = null;
    const onDensityChange = () => {
      watchDensity();
      checkDeviceRatio();
    };
    function watchDensity() {
      densityQuery?.removeEventListener('change', onDensityChange);
      densityQuery = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`) ?? null;
      densityQuery?.addEventListener('change', onDensityChange);
    }
    watchDensity();
    // A hidden tab pauses frames; the first one back is not a measure of load.
    const onVisibility = () => adaptive.reset();
    document.addEventListener('visibilitychange', onVisibility);
    ro.observe(mount);
    resize();

    const raycaster = new THREE.Raycaster();
    // Overlays, smoke, snow and birds have their own layer, drawn after the occlusion. The view and the pointer see it.
    seeAllLayers(camera, raycaster, [sun, hemi]);
    const pointer = new THREE.Vector2();
    /** The exact ground point under the pointer (floats), for drawing paths and placing buildings. */
    function pointUnder(e: { clientX: number; clientY: number }): [number, number] | null {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return groundPointAt(raycaster, ground, store.state.map);
    }

    // Dragging with the path tool: the stroke smooths the pointer, the preview shows where the path would go.
    let stroke: PathStroke | null = null;
    let strokePreview: StrokePreview | null = null;
    const GREEN = new THREE.Color('#4fd34f');
    const RED = new THREE.Color('#e0473a');
    function showPreview() {
      if (!stroke) return;
      strokePreview = previewStroke(store.state, stroke.control());
      const map = store.state.map;
      const g = ribbonGeometry(
        strokePreview.samples,
        balance.paths.width,
        balance.paths.softEdge,
        (x, y) => terrainHeight(map, x, y),
        0.03,
        strokePreview.invalidFrom ?? undefined,
      );
      const colours = new Float32Array(g.alpha.length * 4);
      for (let i = 0; i < g.alpha.length; i++) {
        const c = GREEN.clone().lerp(RED, g.colorMix[i]);
        colours.set([c.r, c.g, c.b, g.alpha[i] * 0.6], i * 4);
      }
      ribbon.geometry.dispose();
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4));
      geometry.setIndex(new THREE.BufferAttribute(g.indices, 1));
      ribbon.geometry = geometry;
      ribbon.visible = g.positions.length > 0;
    }
    function dropStroke() {
      stroke?.cancel();
      stroke = null;
      strokePreview = null;
      ribbon.visible = false;
    }
    function finishStroke(e: PointerEvent) {
      if (!stroke) return;
      const p = pointUnder(e);
      if (p) stroke.pointer({ x: p[0], y: p[1] });
      const control = stroke.finish();
      stroke = null;
      ribbon.visible = false;
      const { notify } = uiRef.current;
      const preview = previewStroke(store.state, control);
      strokePreview = null;
      if (control.length < 2) return notify('Drag to draw a path');
      const points = committedPoints(store.state, preview);
      if (!points) return notify(preview.reason ?? 'That path is too short');
      const refusal = store.dispatch({ type: 'drawPath', points });
      const noBuilder = !store.state.villagers.some((v) => v.job === 'builder');
      notify(refusal ?? (noBuilder ? 'Marked out. Give someone the builder job to pave it.' : null));
    }

    // A press with the field tool: a click sets a corner, a drag pulls out a rectangle.
    let fieldPress: { x: number; y: number; at: [number, number] } | null = null;
    /** Puts the drawing that is now in hand into the tool, so the bar and the ground both show it. */
    function setDraft(next: FieldTool) {
      uiRef.current.setTool(next);
      uiRef.current = { ...uiRef.current, tool: next };
    }
    function finishField(tool: FieldTool, points: [number, number][]) {
      const err = finishDraft(store, tool.mode, points);
      const noBuilder = tool.mode === 'add' && !store.state.villagers.some((v) => v.job === 'builder');
      uiRef.current.notify(err ?? (noBuilder ? 'Marked out. Give someone the builder job to sow it.' : null));
      // A refused drawing stays, to be put right.
      setDraft(err ? { ...tool, points, hover: undefined } : fieldTool(tool.mode));
    }
    function addFieldCorner(tool: FieldTool, at: [number, number]) {
      const next = addCorner(tool.points, snapPoint(store.state, at).point);
      if (next.closed) finishField(tool, next.closed);
      else setDraft({ ...tool, points: next.points, hover: undefined });
    }
    /** The outline follows the pointer: the rectangle being dragged, or the next corner. */
    function moveDraft(tool: FieldTool, e: PointerEvent) {
      const at = pointUnder(e);
      if (!at) return;
      const to = snapPoint(store.state, at).point;
      const dragging = fieldPress && !tool.points.length && !isClick(fieldPress, { x: e.clientX, y: e.clientY });
      // A finger has nothing to hover with.
      if (!dragging && e.pointerType === 'touch') return;
      const next = dragging ? { ...tool, hover: dragRectangle(store.state, snapPoint(store.state, fieldPress!.at).point, to) } : hoverDraft(tool, to);
      const last = tool.hover?.at(-1);
      const moved = next.hover?.at(-1);
      if (!!last !== !!moved || (last && moved && Math.hypot(last[0] - moved[0], last[1] - moved[1]) > 0.04)) setDraft(next);
    }
    function releaseField(e: PointerEvent) {
      const press = fieldPress;
      fieldPress = null;
      const { tool } = uiRef.current;
      if (!press || tool?.type !== 'field') return;
      // Let go over a panel, the press is given up.
      const at = document.elementFromPoint(e.clientX, e.clientY) === renderer.domElement ? pointUnder(e) : null;
      if (!at) return setDraft({ ...tool, hover: undefined });
      if (!tool.points.length && !isClick(press, { x: e.clientX, y: e.clientY })) {
        finishField(tool, dragRectangle(store.state, snapPoint(store.state, press.at).point, snapPoint(store.state, at).point));
      } else addFieldCorner(tool, at);
    }

    function applyTool(x: number, y: number) {
      const { tool, notify } = uiRef.current;
      if (!tool || tool.type === 'path' || tool.type === 'field') return;
      const err =
        tool.type === 'remove'
          ? removeAt(store, x, y)
          : tool.type === 'plot'
            ? store.dispatch({ type: 'markPlot', x, y })
            : tool.type === 'plant'
              ? store.dispatch({ type: 'plantTree', x, y })
              : placeBuildingTool(store, tool, x, y);
      const noBuilder = !store.state.villagers.some((v) => v.job === 'builder');
      notify(err ?? (tool.type === 'plot' && noBuilder ? 'Marked out. Send a villager to build it, or give someone the builder job.' : null));
      if (!err && tool.type === 'building') uiRef.current.setTool(null);
    }

    // The tool box follows the pointer; it is redrawn when the tool changes (a turn) while the pointer rests.
    let lastAt: [number, number] | null = null;
    let shownTool: unknown = null;
    let shownVersion = 0;
    function showTool(tool: ReturnType<typeof useUi>['tool'], pointer: [number, number] | null) {
      shownTool = tool;
      shownVersion = store.version;
      // A preview stood by a tap stays put, wherever the finger goes to move the map.
      const at: [number, number] | null = tool?.type === 'building' && tool.at ? [tool.at.x, tool.at.y] : pointer;
      if (!at || !tool || tool.type === 'path' || tool.type === 'field') {
        hover.visible = false;
        ghost.visible = false;
        if (buildingGhost) buildingGhost.obj.visible = false;
        renderer.domElement.title = '';
        return;
      }
      if (tool.type === 'remove') {
        hover.visible = false;
        ghost.visible = false;
        if (buildingGhost) buildingGhost.obj.visible = false;
        renderer.domElement.style.cursor = removeTarget(store.state, at[0], at[1]) ? 'pointer' : '';
        renderer.domElement.title = '';
        return;
      }
      const preview = toolPreview(store.state, tool, at[0], at[1]);
      if (!preview) return;
      hover.visible = true;
      seatBox(hover, preview.box);
      ghost.visible = !!preview.ghost;
      if (preview.ghost) seatBox(ghost, preview.ghost);
      if (tool.type === 'building') {
        const moving = store.state.buildings.find((b) => b.id === tool.moving);
        const tower = moving?.tower;
        const key = ghostKey(tool.kind, tool.house, calendarOf(store.state.day).season, { name: store.state.villageName, tier: store.state.progression.tier }, tower, tool.kind === 'embroideryWorkshop' ? villageStitchers(store.state) : undefined, store.state.identity === 'saxon') + (moving ? `|${moving.w}` : '');
        if (buildingGhost?.key !== key) {
          clearBuildingGhost();
          const made = { key, obj: buildGhost(store.state, tool.kind, tool.house, tower, moving && [moving.w, moving.h]) };
          buildingGhost = made;
          // Drawing it before its shaders are ready would freeze the page: until then the footprint box stands alone.
          void prepare(made.obj).then(() => {
            if (buildingGhost === made) scene.add(made.obj);
          });
        }
        const pose = ghostPose(store.state, tool.kind, preview.box);
        buildingGhost.obj.position.set(pose.x, pose.y, pose.z);
        buildingGhost.obj.rotation.y = pose.rotY;
        buildingGhost.obj.visible = true;
      } else if (buildingGhost) {
        buildingGhost.obj.visible = false;
      }
      const blocked = preview.problem !== null;
      // The refusal shows as a tooltip at the pointer, so a red box says why.
      renderer.domElement.title = preview.problem ?? '';
      (hoverFill.material as THREE.MeshBasicMaterial).color.set(blocked ? '#e0473a' : '#4fd34f');
      (hoverEdge.material as THREE.LineBasicMaterial).color.set(blocked ? '#ff6a5a' : '#8dff8d');
    }

    // A name tag follows the pointer over a villager.
    const nameTag = document.createElement('div');
    nameTag.className = 'name-badge';
    nameTag.hidden = true;
    mount.appendChild(nameTag);
    function showBadge(e: PointerEvent) {
      const hovering = !uiRef.current.showNames && e.buttons === 0 && e.pointerType !== 'touch';
      const text = hovering ? badgeText(store.state, pickAt(e), (id) => villagerMeshes.get(id)?.visible === true) : null;
      nameTag.hidden = text === null;
      if (text === null) return;
      const r = mount.getBoundingClientRect();
      nameTag.textContent = text;
      nameTag.style.left = `${e.clientX - r.left}px`;
      nameTag.style.top = `${e.clientY - r.top}px`;
    }
    const hideBadge = () => {
      nameTag.hidden = true;
    };
    // With names on (H), every villager carries a name over their head and every family house one over its roof. They are
    // sprites in the scene, so they move with the picture instead of trailing a frame behind it.
    const villagerNames = new NameSprites(scene);
    const houseNames = new NameSprites(scene, HOUSE_STYLE);
    // A found neighbour's name stands over its spot, whether or not names are on.
    const neighbourNames = new NameSprites(scene, HOUSE_STYLE);
    const sharpNames = new NameOverlay();
    mount.appendChild(sharpNames.canvas);
    function placeNameLabels(on: boolean) {
      if (on) nameTag.hidden = true; // the hover tag is redundant now
      const viewHeight = mount.clientHeight;
      const villagers = on ? allBadges(store.state, (id) => villagerMeshes.get(id)?.visible === true) : [];
      villagerNames.update(
        villagers.map(({ id, text }) => {
          const { x, y, z } = villagerMeshes.get(id)!.position;
          return { id, text, x, y: y + HEAD_CLEAR, z };
        }),
        camera,
        viewHeight,
      );
      const found = uiRef.current.photo ? [] : villageBadges(store.state);
      neighbourNames.update(
        found.map(({ id, text, x, z }) => ({ id, text, x, y: terrainHeight(store.state.map, x, z) + NEIGHBOUR_NAME_HEIGHT, z })),
        camera,
        viewHeight,
      );
      const houses = on ? houseBadges(store.state, seen) : [];
      houseNames.update(
        houses.flatMap(({ id, text }) => {
          const obj = buildingMeshes.get(id)?.obj;
          return obj ? [{ id, text, x: obj.position.x, y: obj.position.y + (obj.userData.nameHeight as number), z: obj.position.z }] : [];
        }),
        camera,
        viewHeight,
      );
    }
    const pressOnMap = (e: PointerEvent) => pressTravel.down(e.pointerId, { x: e.clientX, y: e.clientY });
    const travelPress = (e: PointerEvent) => pressTravel.move(e.pointerId, { x: e.clientX, y: e.clientY });
    function onMove(e: PointerEvent) {
      showBadge(e);
      dragSheep(e);
      // Whatever the left button was doing (a tool, a path stroke, a box, a sheep) ends here.
      if (leftLetGoInChord(e)) onUp(e);
      const tool = uiRef.current.tool;
      if (stroke && tool?.type === 'path') {
        const at = pointUnder(e);
        stroke.setShiftStraight(e.shiftKey);
        if (at) stroke.pointer({ x: at[0], y: at[1] });
        showPreview();
      }
      if (tool?.type === 'field') moveDraft(tool, e);
      const at = tool?.type === 'path' || tool?.type === 'field' ? null : pointUnder(e);
      // A selected villager: show a pointing cursor over anything they can be sent to.
      const hasVillagers = selectedVillagerIds(uiRef.current.selection).length > 0;
      renderer.domElement.style.cursor = !tool && hasVillagers && orderTarget(pickAt(e), e) ? 'pointer' : '';
      if (pressedAt && !sheepDrag.active && startsBoxDrag(pressedAt, { x: e.clientX, y: e.clientY }, 0, !!tool, e.pointerType)) showBox(e);
      const followed = hoverPoint(tool, e.pointerType, at, e.buttons);
      lastAt = rememberedPoint(e.pointerType, followed, e.buttons);
      showTool(tool, followed);
    }

    // Without a tool, a left press may start a drag that pans the map: select only on a click.
    let pressedAt: { x: number; y: number; t: number; onVillager: boolean } | null = null;
    // A right press may start a drag that turns the camera: order only on a click.
    let rightPressedAt: { x: number; y: number } | null = null;
    // A press with a tool in hand may become a drag that moves the map: the tool acts on release.
    let toolPressedAt: { x: number; y: number; mayPan: boolean } | null = null;
    const fingers = new Fingers();
    /** Whether the press being handled joined a finger already on the map. */
    let pinching = false;
    // A left press on a sheep may become a drag that carries it across the meadow; a plain click selects (or orders) as usual.
    const sheepDrag = new SheepDrag();
    /** However a press on a sheep ends, the camera gets its mouse back. Returns whether it had been a drag. */
    function endSheepPress(): boolean {
      const { wasActive, dragged } = sheepDrag.end();
      if (wasActive) {
        controls.enabled = true;
        renderer.domElement.style.cursor = '';
      }
      return dragged;
    }
    function onSheepDown(e: PointerEvent) {
      // Runs first of the two press handlers, so it counts the fingers for both.
      pinching = fingers.down(e);
      if (pinching) {
        sheepDrag.cancel();
        controls.enabled = true;
        controls.touches = touchesFor(uiRef.current.tool?.type) as typeof controls.touches;
        return;
      }
      if (e.button !== 0 || uiRef.current.tool || uiRef.current.photo) return;
      const picked = pickAt(e);
      const person = store.state.villagers.find((v) => v.id === picked?.villagerId);
      if (person && !e.altKey && canBeDragged(store.state, person)) {
        // The press may become a drag onto a job, so a finger on a villager does not move the map.
        if (e.pointerType === 'touch') controls.touches = touchesFor(undefined, true) as typeof controls.touches;
        villagerDrag.press(person.id, e);
        return;
      }
      const id = picked?.nodeId;
      if (id === undefined || store.state.nodes.find((n) => n.id === id)?.kind !== 'sheep') return;
      // The press is the sheep's, not the camera's. A finger is only stilled, not hidden from the camera, so a pinch still works.
      if (e.pointerType === 'touch') controls.touches = touchesFor(undefined, true) as typeof controls.touches;
      else controls.enabled = false;
      sheepDrag.begin(id, e.clientX, e.clientY);
    }
    function placeSheep(e: PointerEvent) {
      const at = pointUnder(e);
      // A spot the sheep cannot stand on leaves it where it last was.
      if (at) store.dispatch({ type: 'moveSheep', id: sheepDrag.id, x: at[0], y: at[1] });
    }
    function dragSheep(e: PointerEvent) {
      if (!sheepDrag.move(e.clientX, e.clientY)) return;
      // One store update per ~frame is plenty; the release applies a move held back here.
      if (!sheepDrag.throttle(e.timeStamp)) return;
      placeSheep(e);
      renderer.domElement.style.cursor = 'grabbing';
    }
    function onDown(e: PointerEvent) {
      if (uiRef.current.photo) return; // photo mode only looks: clicks never act on the village
      // A pinch is the camera's: give up whatever the first finger had begun.
      if (pinching) {
        dropBox();
        dropStroke();
        fieldPress = null;
        return;
      }
      if (e.button === 2) rightPressedAt = { x: e.clientX, y: e.clientY };
      if (e.button !== 0) return;
      const { tool } = uiRef.current;
      if (takesBack(tool, e.pointerType, e.button, e.altKey)) uiRef.current.setTool({ ...tool, at: undefined });
      if (tool?.type === 'path') {
        const at = pointUnder(e);
        if (!at) return;
        const { leash, minSpacing, simplifyEpsilon, snapRadius } = balance.paths;
        stroke = new PathStroke({ leash, minSpacing, simplifyEpsilon, snapRadius });
        stroke.setShiftStraight(e.shiftKey);
        stroke.pointer({ x: at[0], y: at[1] });
        return;
      }
      // Alt+drag is left to the camera.
      if (tool?.type === 'field' && !e.altKey) {
        const at = pointUnder(e);
        if (at) fieldPress = { x: e.clientX, y: e.clientY, at };
        return;
      }
      if (tool) {
        toolPressedAt = { x: e.clientX, y: e.clientY, mayPan: e.pointerType === 'touch' || e.altKey };
        return;
      }
      // Alt+left-drag pans the map instead of selecting.
      if (e.altKey) return;
      pressedAt = { x: e.clientX, y: e.clientY, t: e.timeStamp, onVillager: villagerDrag.held };
    }
    // Dragging with the left button and nothing in hand draws a box; letting go selects every villager inside it.
    const boxEl = document.createElement('div');
    boxEl.className = 'select-box';
    boxEl.hidden = true;
    mount.appendChild(boxEl);
    let boxing = false;
    function showBox(e: PointerEvent) {
      if (!pressedAt) return;
      const r = renderer.domElement.getBoundingClientRect();
      const box = boxRect({ x: pressedAt.x - r.left, y: pressedAt.y - r.top }, { x: e.clientX - r.left, y: e.clientY - r.top });
      boxing = true;
      boxEl.hidden = false;
      Object.assign(boxEl.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
    }
    // An interrupted drag (a cancelled pointer, alt-tab) drops the box without selecting.
    function dropBox() {
      boxing = false;
      pressedAt = null;
      toolPressedAt = null;
      boxEl.hidden = true;
    }
    function endBox(e: PointerEvent) {
      boxing = false;
      boxEl.hidden = true;
      if (!pressedAt) return;
      const r = renderer.domElement.getBoundingClientRect();
      const box = boxRect({ x: pressedAt.x, y: pressedAt.y }, { x: e.clientX, y: e.clientY });
      const spot = new THREE.Vector3();
      const people: { id: number; x: number; y: number }[] = [];
      // Only villagers: buildings, trees and stones are never swept up.
      for (const [id, mesh] of villagerMeshes) {
        if (!mesh.visible) continue;
        spot.copy(mesh.position).setY(mesh.position.y + MARKER_CLEAR).project(camera);
        people.push({ id, x: r.left + ((spot.x + 1) / 2) * r.width, y: r.top + ((1 - spot.y) / 2) * r.height });
      }
      uiRef.current.select(selectionOf(idsInRect(people, box)));
    }
    /** What is under the pointer: a villager, a building or a node (a forest tree stands for the tree node it was grown from). */
    function pickAt(e: { clientX: number; clientY: number }): Picked | null {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return pick(
        () => raycaster.intersectObjects([...people.children.filter((c) => c.visible), ...dynamic.children, ...places.children, ...[...placeMarks.values()].map((m) => m.sprite), ...stones.children.filter((c) => c.visible), ...bushes.children.filter((c) => c.visible), ...flock.children.filter((c) => c.visible)], true),
        () => raycaster.intersectObject(trees.group, true),
        (hit) => trees.treeNodeAt(hit),
      );
    }
    /** The building or plot under a screen point, for a villager dropped there; whoever stands in front does not block it. */
    function buildingUnder(x: number, y: number): number | null {
      const at = { clientX: x, clientY: y };
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const built = pick(() => raycaster.intersectObjects(dynamic.children, true), () => [], () => undefined)?.buildingId;
      if (built !== undefined) return built;
      // A plot has nothing standing to hit, so the ground under the pointer stands for it.
      const ground = pointUnder(at);
      return (ground && plotSiteAt(store.state, ground[0], ground[1])?.id) ?? null;
    }
    villagerDrag.map = { element: renderer.domElement, buildingAt: buildingUnder };
    /** With a villager selected, trees, stones, bushes and unfinished sites are valid orders. */
    function orderTarget(picked: ReturnType<typeof pickAt>, e: PointerEvent): OrderTarget | null {
      if (picked?.placeId !== undefined) return placeMarks.has(picked.placeId) ? { type: 'place', id: picked.placeId, dayFraction: store.dayFraction } : null;
      if (picked?.nodeId !== undefined) return { type: 'node', id: picked.nodeId, dayFraction: store.dayFraction };
      const site = picked?.buildingId !== undefined && store.state.buildings.find((b) => b.id === picked.buildingId);
      if (site) return site.done ? null : { type: 'building', id: site.id, dayFraction: store.dayFraction };
      // A plot has nothing standing to click on, so the ground under the pointer stands for it.
      const ground = picked ? null : pointUnder(e);
      const plot = ground && plotSiteAt(store.state, ground[0], ground[1]);
      return plot ? { type: 'building', id: plot.id, dayFraction: store.dayFraction } : null;
    }
    /** Gives the order to every selected villager (the sim starts each walk where they are drawn); the refusal is only reported when nobody took it. */
    function orderSelected(make: () => OrderTarget | null): string | null {
      let refusal: string | null = null;
      let taken = 0;
      for (const id of selectedVillagerIds(uiRef.current.selection)) {
        const target = make();
        if (!target) continue;
        const r = store.dispatch({ type: 'orderVillager', villagerId: id, target });
        if (r) refusal ??= r;
        else taken++;
      }
      return taken > 0 ? null : refusal;
    }
    /**
     * Right-click with villagers selected: work what was clicked, or walk to the ground point.
     * Returns whether an order was given (or refused), so a long press on nothing to order can select instead.
     */
    function orderAt(e: PointerEvent): boolean {
      const { selection, notify } = uiRef.current;
      if (selectedVillagerIds(selection).length === 0) return false;
      const picked = pickAt(e);
      if (picked?.villagerId !== undefined) return false;
      const at = orderTarget(picked, e) ? null : pointUnder(e);
      if (!at && !orderTarget(picked, e)) return false;
      notify(orderSelected(() => orderTarget(picked, e) ?? { type: 'point', x: at![0], y: at![1], dayFraction: store.dayFraction }));
      return true;
    }
    /** A left click only selects (so it always lets go of selected villagers); orders are the right click's. */
    function selectAt(e: PointerEvent) {
      uiRef.current.select(selectionFor(pickAt(e)));
    }
    const onUp = (e: PointerEvent) => {
      if (uiRef.current.photo) return;
      // Another button's release (a right tap during a left drag) leaves the drag alone.
      if (sheepDrag.active && e.button !== 0) return;
      if (sheepDrag.takeUnsent()) placeSheep(e);
      if (endSheepPress()) {
        pressedAt = null;
        return;
      }
      // A villager was being carried: letting go is the drag's (see `villagerDrag.ts`), and selects nothing.
      if (villagerDrag.current) {
        pressedAt = null;
        return;
      }
      if (stroke) {
        if (strokeReleaseAction(e.button, uiRef.current.tool) === 'finish') finishStroke(e);
        else dropStroke();
      }
      if (boxing && e.button === 0) endBox(e);
      if (e.button === 0 && fieldPress) return releaseField(e);
      if (e.button === 0) {
        // Let go over a panel, the press is given up.
        const onMap = document.elementFromPoint(e.clientX, e.clientY) === renderer.domElement;
        const at = onMap && appliesOnRelease(toolPressedAt, { x: e.clientX, y: e.clientY }, e.button) ? pointUnder(e) : null;
        toolPressedAt = null;
        const { tool } = uiRef.current;
        if (at && tool?.type === 'building' && stagesOnTap(tool, e.pointerType)) uiRef.current.setTool({ ...tool, at: { x: at[0], y: at[1] } });
        else if (at) applyTool(at[0], at[1]);
      }
      const down = pressedAt;
      pressedAt = null;
      const rightDown = e.button === 2 ? rightPressedAt : null;
      if (e.button === 2) rightPressedAt = null;
      if (ordersOnRelease(rightDown, { x: e.clientX, y: e.clientY }, e.button, !!uiRef.current.tool)) orderAt(e);
      // On a touch screen a still, held press stands in for the right-click order.
      const held = !uiRef.current.tool && isLongPress(down, { x: e.clientX, y: e.clientY, t: e.timeStamp }, e.pointerType);
      if (held && orderAt(e)) return;
      if (selectsOnRelease(down, { x: e.clientX, y: e.clientY }, e.button, !!uiRef.current.tool)) selectAt(e);
    };
    const onKey = (e: KeyboardEvent) => {
      controls.mouseButtons.LEFT = mouseButtonsFor(e.altKey).LEFT as THREE.MOUSE;
      // Esc first drops a path being dragged; only then does it put the tool away.
      if (e.key === 'Escape' && e.type === 'keydown' && stroke) return dropStroke();
      const { tool } = uiRef.current;
      if (tool?.type === 'field' && e.type === 'keydown' && !underPhoneNote() && !(e.target instanceof HTMLInputElement)) {
        const back = e.key === 'Escape' ? stepBack(tool) : null;
        if (back) {
          e.preventDefault();
          fieldPress = null;
          return setDraft(back);
        }
        if (e.key === 'Backspace') return setDraft({ ...tool, points: undoCorner(tool.points), hover: undefined });
        if (e.key === 'Enter') {
          // Or the focused card in the Build menu would be pressed, and put the tool away.
          e.preventDefault();
          if (tool.points.length) finishField(tool, tool.points);
          return;
        }
      }
      if (!underPhoneNote() && putsToolAway(e, !!uiRef.current.photo)) {
        uiRef.current.setTool(null);
        hover.visible = false;
        ghost.visible = false;
        renderer.domElement.title = '';
      }
      if (e.key === 'Shift' && stroke) {
        stroke.setShiftStraight(e.type === 'keydown');
        showPreview();
      }
    };
    const onContext = (e: MouseEvent) => e.preventDefault();
    function onLeave(e: PointerEvent) {
      hideBadge();
      const { tool } = uiRef.current;
      if (!dropsOnLeave(tool, e.pointerType)) return;
      lastAt = null;
      showTool(tool, null);
    }

    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    renderer.domElement.addEventListener('pointerdown', onSheepDown, { capture: true });
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('contextmenu', onContext);
    // Alt+wheel turns a building tool instead of zooming; the capture listener sees it before the camera controls do.
    const onWheel = (e: WheelEvent) => {
      if (!e.altKey || uiRef.current.tool?.type !== 'building') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // Some browsers turn Alt+wheel into a sideways scroll, so take whichever axis moved.
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      uiRef.current.rotateTool(delta > 0 ? 1 : -1);
    };
    renderer.domElement.addEventListener('wheel', onWheel, { capture: true, passive: false });
    const liftFinger = (e: PointerEvent) => {
      fingers.up(e.pointerId);
      pressTravel.up(e.pointerId);
    };
    const liftAll = () => {
      fingers.clear();
      pressTravel.clear();
    };
    renderer.domElement.addEventListener('pointerdown', pressOnMap);
    window.addEventListener('pointermove', travelPress);
    window.addEventListener('pointerup', liftFinger);
    window.addEventListener('pointercancel', liftFinger);
    window.addEventListener('blur', liftAll);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', dropBox);
    window.addEventListener('blur', dropBox);
    window.addEventListener('pointercancel', endSheepPress);
    window.addEventListener('blur', endSheepPress);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);

    let raf = 0;
    let lastFrame = performance.now() / 1000;
    // A new job or order can move someone across the village: they walk there round the buildings, not through them.
    const walkers = createWalkers((from, to) => routeBetween(store.state, from, to));
    const workBarSprites = new WorkBarSprites(scene);
    applyFigureViews(store.restoredView('figures'), villagerMeshes, walkers);
    const stopKeepingFigures = store.keep('figures', () => figureViews(villagerMeshes, walkers));
    geese.restore(store.restoredView('geese'));
    const stopKeepingGeese = store.keep('geese', () => geese.kept());
    let focusDone = uiRef.current.focus?.n ?? 0;
    const slide = new CameraSlide();
    // Taking hold of the view ends a slide.
    controls.addEventListener('start', () => slide.cancel());
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const lookAt = (x: number, z: number) => {
      // Keeping the camera's angle and distance.
      const y = terrainHeight(store.state.map, x, z);
      camera.position.add(new THREE.Vector3(x - controls.target.x, y - controls.target.y, z - controls.target.z));
      controls.target.set(x, y, z);
    };
    const animate = () => {
      const s = store.state;
      const want = uiRef.current.focus;
      if (want && want.n !== focusDone) {
        focusDone = want.n;
        slide.cancel();
        if (want.slide && !calm?.matches) slide.start(controls.target, { x: want.x, z: want.y });
        else lookAt(want.x, want.y);
      }
      controls.touches = touchesFor(uiRef.current.tool?.type, sheepDrag.active || villagerDrag.held) as typeof controls.touches;
      if (previewStale(uiRef.current.tool, shownTool, store.version, shownVersion)) showTool(uiRef.current.tool, lastAt);
      const frac = store.dayFraction;
      const t = performance.now() / 1000;
      const decorFor = festivalIdToday(s) ?? (mayTreeUp(s.day) ? 'may' : undefined);
      const decorGreen = decorFor ? s.buildings.find((b) => b.kind === 'green' && b.done) : undefined;
      festivalDecor.update(decorFor, decorGreen, activeFamilies(s).length, choicesToday(s));
      if (festivalDecor.group) animateFestivalDecor(festivalDecor.group, t, frac);
      paradeCart.update(s.map, paradeHead(s, frac), festivalDecor.group?.getObjectByName('paradeCart'));
      const frameDt = Math.min(0.5, t - lastFrame);
      const speedFactor = store.speed === 'paused' ? 0 : 1;
      walkers.prune(villagerMeshes);
      const listener = listenerAt(camera, controls.target);
      camps.update(s, frac, lightNow?.dark ?? 0, t);
      carts.update(s, frac);
      geese.update(s, frameDt * speedFactor);
      strangers.animate(s, frac, t, seen);
      let fiddler = null as Heard | null;
      s.villagers.forEach((v) => {
        const g = villagerMeshes.get(v.id);
        if (!g) return;
        let [x, z] = villagerPosition(s, v, frac, true); // on a festival day the route ends at the green
        const camp = camps.place(v.id, [x, z], frac); // campers go into their tent for the night
        const inside = camp.inside || atBed(s, [x, z], frac, bedOf(s, v));
        [x, z] = camp.at;
        // A new job or order moves the target at once; walk there instead of jumping.
        [x, z] = walkers.step(v.id, [x, z], frameDt, speedFactor);
        const dancing = festivalDancing(s, v, frac) && !walkers.isWalking(v.id);
        // In through the door (or the tent's opening) and out of sight, name and all. On the way there they make straight for it.
        // Whoever has left the village on an errand is not seen about it until they are back.
        g.visible = (!inside || walkers.isWalking(v.id)) && !isGone(s, v.id);
        const jitter = festivalEvening(s, v, frac) ? 0 : ((v.id * 97) % 7) / 20 - 0.15;
        [g.position.x, g.position.z] = aside(s.buildings, [x, z], [jitter, -jitter]);
        const hop = dancing && festivalActivity(v) === 'dance' ? Math.abs(Math.sin(t * 5 + v.id * 0.4)) * 0.02 : 0;
        seat(s.map, g, stageLift(s.buildings, g.position.x, g.position.z) + hop);
        const activity = dancing ? festivalActivity(v) : activityOf(s, v, frac);
        // Those at a festival turn to the dancing, and campers to their fire.
        const focus = festivalFocus(s, v, frac) ?? (dancing ? null : activity === 'rest' ? camps.fireOf(v.id) : workFocus(s, v, frac, [g.position.x, g.position.z]));
        animatePerson(g, g.position.x, g.position.z, t, activity, focus);
        // Heard as the tool comes down or the hand reaches out, if they are at it (not still walking there), in sight and near the camera.
        const atWork = speedFactor && g.visible && g.userData.doing === activity;
        const sound = atWork ? soundMade(v, activity, lastFrame, t) : null;
        const piping = speedFactor && g.visible && marchingMusician(s, v, frac);
        if (sound || piping || (atWork && activity === 'fiddle')) {
          const heard = heardFrom(listener, g.position.x, g.position.z);
          if (heard && sound) audioRef.current?.work(sound, heard);
          else if (heard && heard.gain > (fiddler?.gain ?? 0)) fiddler = heard;
        }
        carryCarolLantern(g, carolling(s, v, frac), preparedToday(s, 'lanterns'));
        wearCarnivalMask(g, festivalMasked(s, v, frac), v.id);
        wearFlowerCrown(g, festivalCrowned(s, v, frac));
      });
      audioRef.current?.musician(fiddler);

      // The flock glides to where the night's wander left it, with a small hop to each step.
      for (const [id, entry] of sheepMeshes) {
        const n = sheepNodes.get(id);
        if (!n) continue;
        const pose = sheepPose(n, frac);
        const hop = pose.walking && speedFactor ? Math.abs(Math.sin(t * 7 + n.id)) * 0.012 : 0;
        const { obj } = entry;
        if (obj.position.x === pose.x && obj.position.z === pose.y && obj.rotation.y === pose.turn && !hop && !obj.userData.hopped) continue;
        obj.position.x = pose.x;
        obj.position.z = pose.y;
        obj.rotation.y = pose.turn;
        obj.userData.hopped = hop > 0;
        seat(s.map, obj, hop);
        obj.visible = seen(pose.x, pose.y);
      }

      for (const v of s.villagers) {
        const g = villagerMeshes.get(v.id);
        let m = idleMarkers.get(v.id);
        const idle = !!g?.visible && canWork(v) && v.job === 'idle' && !v.task && !isLent(s, v.id) && !festivalEvening(s, v, frac);
        if (idle && !m) {
          m = markOverlay(new THREE.Mesh(idleGeometry, idleMaterial));
          scene.add(m);
          idleMarkers.set(v.id, m);
        }
        if (m) {
          m.visible = idle;
          if (g)
            placeIdleMarker(m.position, g.position, camera, {
              named: uiRef.current.showNames && !uiRef.current.photo,
              viewHeight: mount.clientHeight,
              headClear: HEAD_CLEAR,
              markerClear: MARKER_CLEAR,
              bob: Math.sin(t * 3 + v.id),
            });
          m.rotation.y = t * 2;
        }
      }
      for (const [id, m] of idleMarkers)
        if (!villagerMeshes.has(id)) {
          scene.remove(m);
          idleMarkers.delete(id);
        }

      showDraft();
      const sel = uiRef.current.selection;
      let target: THREE.Object3D | undefined;
      let ringSize = 0.5;
      if (sel?.type === 'villager') target = villagerMeshes.get(sel.id);
      else if (sel?.type === 'building') {
        target = buildingMeshes.get(sel.id)?.obj;
        const b = s.buildings.find((o) => o.id === sel.id);
        ringSize = b ? Math.max(b.w, b.h) * 1.15 : 1;
      }
      const selectedField = sel?.type === 'building' ? s.buildings.find((o) => o.id === sel.id && o.shape) : undefined;
      fieldEdge.visible = !!selectedField && !uiRef.current.photo;
      if (selectedField && shapeHash(selectedField.shape) !== fieldEdgeKey) {
        fieldEdgeKey = shapeHash(selectedField.shape);
        fieldEdge.geometry.dispose();
        fieldEdge.geometry = outlineGeometry(selectedField.shape!, FIELD_EDGE_WIDTH, (x, y) => terrainHeight(s.map, x, y) + 0.05);
      }
      else if (sel?.type === 'place') {
        target = placeMeshes.get(sel.id)?.obj;
        ringSize = 1.4;
      } else if (sel?.type === 'node') target = (stoneMeshes.get(sel.id) ?? bushMeshes.get(sel.id) ?? sheepMeshes.get(sel.id))?.obj;
      const members = sel?.type === 'villagers' ? sel.ids.map((id) => villagerMeshes.get(id)).filter((m): m is Person => !!m?.visible) : [];
      groupRings.forEach((r, i) => (r.visible = i < members.length));
      members.forEach((m, i) => {
        const ring = ringFor(i);
        ring.visible = true;
        ring.position.set(m.position.x, m.position.y + 0.03, m.position.z);
        ring.scale.setScalar(0.5 * (1 + Math.sin(t * 4) * 0.06));
      });
      // Rocks, bushes and trees get a halo around their shape (sheep keep the ring only).
      let haloSource: THREE.Object3D | null = null;
      if (sel?.type === 'node') {
        const solid = stoneMeshes.get(sel.id) ?? bushMeshes.get(sel.id);
        haloSource = solid ? solid.obj : sheepMeshes.has(sel.id) ? null : trees.outlineSource(sel.id);
      }
      setHalo(haloSource);
      selectRing.visible = !!target?.visible && !selectedField;
      if (target) {
        const pulse = 1 + Math.sin(t * 4) * 0.06;
        selectRing.position.set(target.position.x, target.position.y + 0.03, target.position.z);
        selectRing.scale.setScalar(ringSize * pulse);
      }
      const flag = moveMarkerAt(s, sel);
      moveMarker.visible = !!flag;
      if (flag) moveMarker.position.set(flag[0], terrainHeight(s.map, flag[0], flag[1]) + 0.03, flag[1]);
      // Gatherers' bars go on a festival evening; a site's bar stays, as the house is still going up.
      const bars = workBars(s, walkers.isWalking);
      workBarSprites.update(festivalHeldToday(s) && frac >= leaveWorkOn(s.day) ? bars.filter((b) => b.site) : bars, (x, y) => terrainHeight(s.map, x, y));
      for (const [id, { sprite }] of placeMarks) {
        sprite.visible = !uiRef.current.photo; // a photo shows the land, not the game's marks
        sprite.position.y = terrainHeight(s.map, sprite.position.x, sprite.position.z) + MARK_HEIGHT + Math.sin(t * 2 + id) * 0.12;
      }
      floatWarnings(badges, t, !!uiRef.current.photo);

      wind.value = t;
      // Photo mode previews another season or hour; the first frame of a new look redraws the season's colours.
      if (photoSeason(uiRef.current.photo, calendarOf(s.day).season) !== season) {
        refresh();
        shadowKey++;
      }
      if (season) applyDaylight(season, photoTimeOfDay(uiRef.current.photo, timeOfDay(s.day, frac)), s);
      smoke.animate(t);
      // The mills' sails turn, and a turning sail moves its shadow too.
      let millTurning = false;
      for (const e of buildingMeshes.values())
        if (e.obj.userData.sails) {
          turnSails(e.obj, t);
          millTurning = true;
        }
      weather.animate(t);
      birds.animate(t);
      pond.animate(t);
      fog.animate(t);
      meadow.updateLod(camera.position, grassPixelsPerUnit(grassViewHeight(), camera));
      // People and sheep part the grass they walk through.
      const treading: Walker[] = [];
      for (const [id, g] of villagerMeshes) treading.push({ id, x: g.position.x, z: g.position.z });
      for (const [id, { obj }] of sheepMeshes) treading.push({ id: -1 - id, x: obj.position.x, z: obj.position.z });
      treading.push(...camps.treads());
      for (const c of carts.group.children) treading.push({ id: -100000 - c.id, x: c.position.x, z: c.position.z });
      meadow.bend.step(t - lastFrame, controls.target.x, controls.target.z, treading);
      // Held pan keys: speed grows with zoom so the view moves at the same pace on screen.
      const dt = Math.min(0.1, t - lastFrame);
      if (isAdaptive()) {
        const next = adaptive.frame((t - lastFrame) * 1000);
        if (next !== null) applyPixelRatio(next);
      }
      lastFrame = t;
      const pressed = heldKeys.pressed();
      const { follow, followVillager } = uiRef.current;
      // Nobody to watch once they have left the village.
      if (follow && isGone(store.state, follow.id)) followVillager(null);
      const { look: person, letGo } = cameraFollow.step(follow, follow ? villagerMeshes.get(follow.id)?.position : undefined, controls.target, dragging && pressTravel.dragged, pressed.size > 0);
      if (letGo) followVillager(null);
      if (person) {
        camera.position.add(new THREE.Vector3(person.x - controls.target.x, 0, person.z - controls.target.z));
        controls.target.set(person.x, controls.target.y, person.z);
      }
      // A pan key or a follow takes the view over from a slide.
      if (pressed.size || follow) slide.cancel();
      const slid = slide.step(dt);
      if (slid) lookAt(slid.x, slid.z);
      if (pressed.size) {
        const look = controls.target.clone().sub(camera.position).setY(0);
        if (look.lengthSq() > 0) {
          look.normalize();
          const step = panStep(pressed, { x: look.x, z: look.z }, camera.position.distanceTo(controls.target) * 0.9 * dt);
          const move = new THREE.Vector3(step.x, 0, step.z);
          camera.position.add(move);
          controls.target.add(move);
        }
      }
      const before = controls.target.clone();
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, 0, width);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, 0, height);
      controls.target.y = terrainHeight(s.map, controls.target.x, controls.target.z);
      // Clamping moves the camera with its target, so the view slides along the edge instead of tilting.
      camera.position.add(controls.target.clone().sub(before));
      controls.update();
      cameraFollow.settle(controls.target);
      // The far and full tree models cast different shadows, so a repack invalidates the shadow map.
      if (trees.setFocus(controls.target.x, controls.target.z)) shadowKey++;
      if (trees.animateFade(performance.now())) shadowKey++;
      const zoomed = shadowFocus.zoom(camera.position.distanceTo(controls.target), controls.getPolarAngle());
      if (shadowFocus.follow(controls.target.x, controls.target.z) || zoomed) {
        placeSun();
        shadowKey++;
      }
      if (lightNow && shadowSchedule.decide({ now: performance.now() / 1000, dir: lightNow.dir, intensity: sun.intensity, byMoon: lightNow.byMoon, staticKey: shadowKey, dynamic: villagerMeshes.size > 0 || swaying || trees.fading() || millTurning || pond.rocking() })) {
        renderer.shadowMap.needsUpdate = true;
      }
      // Photo mode frees the camera (closer in, lower to the ground) and may blur what is away from the focus.
      const photo = uiRef.current.photo;
      controls.minDistance = photo ? PHOTO_MIN_DISTANCE : CAMERA_MIN_DISTANCE;
      controls.maxPolarAngle = photo ? 1.5 : 1.35;
      placeNameLabels(uiRef.current.showNames && !photo);
      post?.setDof(!!photo?.dof);
      if (photo?.dof) post?.focus(camera, camera.position.distanceTo(controls.target));
      renderFrame();
      raf = requestAnimationFrame(animate);
    };
    function renderFrame() {
      // In the pixel look the names are drawn over the picture, not in it, or they come out as blocks.
      sharpNames.draw([neighbourNames, houseNames, villagerNames], camera, mount.clientWidth, mount.clientHeight, graphics.settings.pixelLook);
      if (post && lookNow && graphics.settings.effects) {
        post.update(lookNow.params, { camera, sunDir: lookNow.sunDir, sunColor: sun.color, hazeColor: lookNow.hazeColor });
        post.render();
      } else renderer.render(scene, camera);
    }
    /** Draws one frame at PHOTO_SCALE times the view's size and saves it as a PNG; the view returns to its own resolution after. */
    setPhotoCapture((fileName) => {
      const before = renderer.getPixelRatio();
      const limit = renderer.capabilities.maxTextureSize;
      try {
        renderer.setPixelRatio(photoRatio(mount.clientWidth, mount.clientHeight, limit));
        resize();
        renderFrame();
        renderer.domElement.toBlob((blob) => {
          if (!blob) return uiRef.current.notify('The picture could not be saved.');
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          URL.revokeObjectURL(url);
        }, 'image/png');
      } catch {
        uiRef.current.notify('The picture could not be saved.');
      } finally {
        renderer.setPixelRatio(before);
        resize();
      }
    });
    animate();

    return () => {
      villagerDrag.reset();
      villagerDrag.map = null;
      clearBuildingGhost();
      stopTreeLoad();
      stopBushLoad();
      closed = true;
      stopLongHouseLoad();
      stopHallLoad();
      setPlantedTreeLibrary(null);
      setBushLibrary(null, map.seed ?? 1);
      cancelAnimationFrame(raf);
      audioRef.current?.musician(null);
      setPhotoCapture(null);
      unsub();
      unsubGraphics();
      villagerMeshes.clear();
      workBarSprites.dispose();
      fog.dispose();
      ro.disconnect();
      densityQuery?.removeEventListener('change', onDensityChange);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('wheel', onWheel, { capture: true });
      renderer.domElement.removeEventListener('pointerdown', onSheepDown, { capture: true });
      renderer.domElement.removeEventListener('pointerdown', pressOnMap);
      window.removeEventListener('pointermove', travelPress);
      window.removeEventListener('pointerup', liftFinger);
      window.removeEventListener('pointercancel', liftFinger);
      window.removeEventListener('blur', liftAll);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', dropBox);
      window.removeEventListener('blur', dropBox);
      window.removeEventListener('pointercancel', endSheepPress);
      window.removeEventListener('blur', endSheepPress);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      nameTag.remove();
      villagerNames.dispose();
      houseNames.dispose();
      neighbourNames.dispose();
      window.removeEventListener('keydown', onPanKey);
      window.removeEventListener('keyup', onPanKey);
      window.removeEventListener('blur', onBlur);
      stopKeepingCamera();
      stopKeepingFigures();
      stopKeepingGeese();
      controls.dispose();
      for (const env of envs.values()) env.dispose();
      pmrem.dispose();
      skyTex.dispose();
      // Everything in the scene: villagers, buildings, ground, sky objects and overlays. Cached, shared resources stay.
      disposeScene(scene);
      meadow.dispose();
      // The idle markers are not in the scene while nobody is idle.
      idleGeometry.dispose();
      idleMaterial.dispose();
      post?.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      mount.removeChild(boxEl);
      mount.removeChild(sharpNames.canvas);
    };
  }, [game]);

  return <div className="view" ref={mountRef} />;
}
