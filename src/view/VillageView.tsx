import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { placementProblem } from '../sim/building';
import { calendarOf, type Season } from '../sim/calendar';
import { BUILDING_SPECS } from '../sim/map';
import type { GameState } from '../sim/state';
import { useUi, type Tool } from '../ui/uiState';
import { HeldKeys, mouseButtonsFor, panStep, selectsOnRelease } from './cameraPan';
import { shouldPaint, type Tile } from './painting';
import { useGame } from '../ui/useGame';
import { villagerPosition } from './positions';
import { buildingKey, buildingModel, facing, plotFences, type BuildingLook } from './buildings';
import { Birds, Smoke, Weather } from './effects';
import { buildSurroundings, groundSignature, LOOKS, paintGround, skyTexture } from './ground';
import { buildPond, buildRocks, buildTrees } from './nature';
import { animatePerson, makePerson, type Person } from './people';

function toolSize(tool: Tool): [number, number] {
  if (tool.type === 'building') return BUILDING_SPECS[tool.kind].size as [number, number];
  return [1, 1];
}

function toolProblem(state: GameState, tool: Tool, x: number, y: number): boolean {
  if (tool.type === 'building') return placementProblem(state, tool.kind, x, y) !== null;
  const t = state.map.tiles[y * state.map.width + x];
  return !t || t.terrain !== 'meadow' || !!t.street || t.plotId !== undefined || t.buildingId !== undefined;
}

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
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.SpriteMaterial({ map: t, depthTest: false });
    badgeCache.set(kind, m);
  }
  const s = new THREE.Sprite(m);
  s.scale.set(0.32, 0.32, 1);
  s.renderOrder = 10;
  return s;
}

/** Sky, fog, lights and reflections for a season. */
function applySeasonLook(
  scene: THREE.Scene,
  season: Season,
  sun: THREE.DirectionalLight,
  hemi: THREE.HemisphereLight,
  envs: Map<Season, THREE.Texture>,
  pmrem: THREE.PMREMGenerator,
) {
  const look = LOOKS[season];
  const old = scene.background as THREE.Texture | null;
  scene.background = skyTexture(season);
  old?.dispose();
  scene.fog = new THREE.Fog(look.fog, 55, 230);
  sun.color.set(look.sun);
  sun.intensity = look.sunIntensity;
  hemi.color.set(look.hemiSky);
  hemi.groundColor.set(look.hemiGround);
  hemi.intensity = look.hemiIntensity;
  let env = envs.get(season);
  if (!env) {
    const envScene = new THREE.Scene();
    const sky = skyTexture(season);
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide })));
    env = pmrem.fromScene(envScene, 0.02).texture;
    sky.dispose();
    envs.set(season, env);
  }
  scene.environment = env;
}

export function VillageView() {
  const game = useGame();
  const ui = useUi();
  const mountRef = useRef<HTMLDivElement>(null);
  const uiRef = useRef(ui);
  uiRef.current = ui;

  useEffect(() => {
    const mount = mountRef.current!;
    const store = game;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envs = new Map<Season, THREE.Texture>();
    scene.environmentIntensity = 0.45;

    const { width, height } = store.state.map;
    const centre = new THREE.Vector3(width / 2, 0, height / 2);
    const hemi = new THREE.HemisphereLight('#cfe6ff', '#5d6b3a', 1);
    const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
    sun.position.set(centre.x - 16, 24, centre.z + 9);
    sun.target.position.copy(centre);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 19, bottom: -19, near: 1, far: 80 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    scene.add(hemi, sun, sun.target);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    camera.position.set(centre.x - 2, 12, centre.z + 15);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(centre);
    controls.minDistance = 4;
    controls.maxDistance = 45;
    controls.maxPolarAngle = 1.35;
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.mouseButtons = mouseButtonsFor(false) as typeof controls.mouseButtons;
    // WASD and the arrow keys glide the camera over the ground while held.
    const heldKeys = new HeldKeys(() => !!document.querySelector('.modal-backdrop'));
    const onPanKey = (e: KeyboardEvent) => heldKeys.handle(e);
    const onBlur = () => heldKeys.clear();
    window.addEventListener('keydown', onPanKey);
    window.addEventListener('keyup', onPanKey);
    window.addEventListener('blur', onBlur);
    controls.screenSpacePanning = false;
    controls.update();

    // The painted ground of the map, and the hills and mountains around it.
    const groundCanvas = document.createElement('canvas');
    const groundTex = new THREE.CanvasTexture(groundCanvas);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(width / 2, 0, height / 2);
    ground.receiveShadow = true;
    ground.name = 'ground';
    const surroundings = buildSurroundings(width, height);
    const trees = buildTrees(store.state);
    const pond = buildPond();
    const smoke = new Smoke();
    const weather = new Weather(width, height);
    const birds = new Birds(centre.x, centre.z);
    scene.add(ground, surroundings.hills, surroundings.mountains, trees.group, buildRocks(store.state), pond.group, smoke.group, weather.points, birds.group);

    const dynamic = new THREE.Group();
    dynamic.name = 'dynamic';
    const people = new THREE.Group();
    people.name = 'people';
    let fences = new THREE.Group();
    scene.add(dynamic, people, fences);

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
    hover.add(hoverFill, hoverEdge);
    hover.visible = false;
    scene.add(hover);

    // A pulsing ring under whatever is selected.
    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffd35a', transparent: true, opacity: 0.9, depthWrite: false }),
    );
    selectRing.visible = false;
    scene.add(selectRing);

    const villagerMeshes = new Map<number, Person>();
    const buildingMeshes = new Map<number, { key: string; obj: THREE.Group }>();
    let season: Season | null = null;
    let groundSig = '';
    let badges: THREE.Sprite[] = [];

    function disposeInstances(o: THREE.Object3D) {
      o.traverse((c) => {
        if (c instanceof THREE.InstancedMesh) c.dispose();
      });
    }

    function refresh() {
      const s = store.state;
      const now = calendarOf(s.day).season;
      if (now !== season) {
        season = now;
        applySeasonLook(scene, now, sun, hemi, envs, pmrem);
        surroundings.recolor(now);
        trees.recolor(now);
        pond.setSeason(now);
        weather.setSeason(now);
        birds.setSeason(now);
      }
      const sig = groundSignature(s, now);
      if (sig !== groundSig) {
        groundSig = sig;
        paintGround(groundCanvas, s, now);
        groundTex.needsUpdate = true;
        scene.remove(fences);
        disposeInstances(fences);
        fences = plotFences(s);
        scene.add(fences);
      }

      const festive = !!s.festival.result?.held;
      badges = badges.filter((b) => b.parent?.parent && dynamic.children.includes(b.parent.parent));
      const present = new Set<number>();
      const chimneys: THREE.Vector3[] = [];
      for (const b of s.buildings) {
        present.add(b.id);
        const fam = s.families.find((f) => f.id === b.familyId);
        const look: BuildingLook = { season: now, familyColor: fam?.color, inhabited: !!fam && fam.leftOnDay === undefined, festive };
        const key = `${buildingKey(b, look)}|${fam?.cold}|${fam?.hungry}`;
        let entry = buildingMeshes.get(b.id);
        if (!entry || entry.key !== key) {
          if (entry) {
            dynamic.remove(entry.obj);
            disposeInstances(entry.obj);
          }
          const obj = buildingModel(s, b, look);
          const icons = [fam?.cold && badge('cold'), fam?.hungry && badge('hungry')].filter(Boolean) as THREE.Sprite[];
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
      smoke.setSources(chimneys, now);

      const alive = new Set(s.villagers.map((v) => v.id));
      for (const [id, mesh] of villagerMeshes)
        if (!alive.has(id)) {
          people.remove(mesh);
          villagerMeshes.delete(id);
        }
      for (const v of s.villagers) {
        let g = villagerMeshes.get(v.id);
        if (g && g.userData.job !== v.job) {
          people.remove(g);
          g = undefined;
        }
        if (!g) {
          const fam = s.families.find((f) => f.id === v.familyId)!;
          const old = villagerMeshes.get(v.id);
          g = makePerson(v, fam.culture);
          if (old) g.rotation.y = old.rotation.y;
          people.add(g);
          villagerMeshes.set(v.id, g);
        }
        g.scale.setScalar(v.age < 15 ? 0.8 : 1.15);
      }
    }
    refresh();
    const unsub = store.subscribe(refresh);

    function resize() {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    function tileUnder(e: PointerEvent): [number, number] | null {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
      const x = Math.floor(hit.x);
      const y = Math.floor(hit.z);
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      return [x, y];
    }

    let painting = false;
    let lastPainted: Tile | null = null;
    function applyTool(x: number, y: number) {
      const { tool, notify } = uiRef.current;
      if (!tool) return;
      const err =
        tool.type === 'street'
          ? store.dispatch({ type: 'placeStreet', x, y })
          : tool.type === 'plot'
            ? store.dispatch({ type: 'markPlot', x, y })
            : store.dispatch({ type: 'placeBuilding', kind: tool.kind, x, y, house: tool.house });
      notify(err);
      if (!err && tool.type === 'building') uiRef.current.setTool(null);
    }

    function onMove(e: PointerEvent) {
      const tile = tileUnder(e);
      const tool = uiRef.current.tool;
      if (!tile || !tool) {
        hover.visible = false;
        return;
      }
      const [w, h] = toolSize(tool);
      hover.visible = true;
      hover.scale.set(w, 1, h);
      hover.position.set(tile[0] + w / 2, 0.04, tile[1] + h / 2);
      const blocked = toolProblem(store.state, tool, tile[0], tile[1]);
      (hoverFill.material as THREE.MeshBasicMaterial).color.set(blocked ? '#e0473a' : '#4fd34f');
      (hoverEdge.material as THREE.LineBasicMaterial).color.set(blocked ? '#ff6a5a' : '#8dff8d');
      if (painting && tool.type === 'street' && shouldPaint(lastPainted, tile, blocked)) {
        lastPainted = tile;
        applyTool(tile[0], tile[1]);
      }
    }

    // Without a tool, a left press may start a drag that pans the map: select only on a click.
    let pressedAt: { x: number; y: number } | null = null;
    function onDown(e: PointerEvent) {
      if (e.button !== 0) return;
      const { tool } = uiRef.current;
      if (tool) {
        const tile = tileUnder(e);
        if (tile) applyTool(tile[0], tile[1]);
        painting = tool.type === 'street';
        lastPainted = tile;
        return;
      }
      pressedAt = { x: e.clientX, y: e.clientY };
    }
    function selectAt(e: PointerEvent) {
      const { select } = uiRef.current;
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([...people.children, ...dynamic.children], true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o && o.userData.villagerId === undefined && o.userData.buildingId === undefined) o = o.parent;
        if (o?.userData.villagerId !== undefined) return select({ type: 'villager', id: o.userData.villagerId });
        if (o?.userData.buildingId !== undefined) return select({ type: 'building', id: o.userData.buildingId });
      }
      select(null);
    }
    const onUp = (e: PointerEvent) => {
      painting = false;
      lastPainted = null;
      const down = pressedAt;
      pressedAt = null;
      if (selectsOnRelease(down, { x: e.clientX, y: e.clientY }, e.button, !!uiRef.current.tool)) selectAt(e);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        uiRef.current.setTool(null);
        hover.visible = false;
      }
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('contextmenu', onContext);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);

    // Home for a villager is beside the door on the yard side, not inside the walls.
    const yard = ([hx, hz]: [number, number]): [number, number] => {
      const s = store.state;
      const b = s.buildings.find((o) => o.kind === 'house' && o.x === Math.floor(hx) && o.y === Math.floor(hz));
      if (!b) return [hx, hz];
      const a = facing(s, b);
      const lx = 0.46;
      const lz = 0.12;
      return [hx + Math.cos(a) * lx + Math.sin(a) * lz, hz - Math.sin(a) * lx + Math.cos(a) * lz];
    };

    let raf = 0;
    let lastFrame = performance.now() / 1000;
    const animate = () => {
      const s = store.state;
      const frac = store.dayFraction;
      const t = performance.now() / 1000;
      const green = s.festival.result?.held ? s.buildings.find((b) => b.kind === 'green' && b.done) : undefined;
      s.villagers.forEach((v, i) => {
        const g = villagerMeshes.get(v.id);
        if (!g) return;
        let [x, z] = villagerPosition(s, v, frac, yard);
        if (green) {
          // Festival: everyone gathers in a ring on the green and dances to the music.
          const a = (i / s.villagers.length) * Math.PI * 2 + t / 4;
          x = green.x + green.w / 2 + Math.cos(a) * 0.9;
          z = green.y + green.h / 2 + Math.sin(a) * 0.9;
          g.position.y = Math.abs(Math.sin(t * 5 + i)) * 0.08;
        } else g.position.y = 0;
        const jitter = green ? 0 : ((v.id * 97) % 7) / 20 - 0.15;
        g.position.x = x + jitter;
        g.position.z = z - jitter;
        animatePerson(g, g.position.x, g.position.z, t, !!green);
      });

      const sel = uiRef.current.selection;
      let target: THREE.Object3D | undefined;
      let ringSize = 0.5;
      if (sel?.type === 'villager') target = villagerMeshes.get(sel.id);
      else if (sel?.type === 'building') {
        target = buildingMeshes.get(sel.id)?.obj;
        const b = s.buildings.find((o) => o.id === sel.id);
        ringSize = b ? Math.max(b.w, b.h) * 1.15 : 1;
      }
      selectRing.visible = !!target;
      if (target) {
        const pulse = 1 + Math.sin(t * 4) * 0.06;
        selectRing.position.set(target.position.x, 0.03, target.position.z);
        selectRing.scale.setScalar(ringSize * pulse);
      }
      for (const b of badges) b.position.y = Math.sin(t * 2.5) * 0.05;

      smoke.animate(t);
      weather.animate(t);
      birds.animate(t);
      pond.animate(t);
      // Held pan keys: speed grows with zoom so the view moves at the same pace on screen.
      const dt = Math.min(0.1, t - lastFrame);
      lastFrame = t;
      const pressed = heldKeys.pressed();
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
      controls.mouseButtons.LEFT = mouseButtonsFor(!!uiRef.current.tool).LEFT as THREE.MOUSE;
      const before = controls.target.clone();
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, 0, width);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, 0, height);
      controls.target.y = 0;
      // Clamping moves the camera with its target, so the view slides along the edge instead of tilting.
      camera.position.add(controls.target.clone().sub(before));
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      unsub();
      ro.disconnect();
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onPanKey);
      window.removeEventListener('keyup', onPanKey);
      window.removeEventListener('blur', onBlur);
      controls.dispose();
      for (const env of envs.values()) env.dispose();
      pmrem.dispose();
      groundTex.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [game]);

  return <div className="view" ref={mountRef} />;
}
