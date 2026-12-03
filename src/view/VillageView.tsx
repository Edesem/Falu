import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { placementProblem, constructionStage } from '../sim/building';
import { calendarOf, type Season } from '../sim/calendar';
import { BUILDING_SPECS, type Building } from '../sim/map';
import type { GameState } from '../sim/state';
import type { GameStore } from '../sim/store';
import { CULTURE_COLORS, JOB_COLORS } from '../ui/labels';
import { useUi, type Tool } from '../ui/uiState';
import { isGameKey } from '../ui/useKeyboardControls';
import { shouldPaint, type Tile } from './painting';
import { useGame } from '../ui/useGame';
import { villagerPosition } from './positions';

const GROUND: Record<Season, Record<string, string>> = {
  spring: { meadow: '#9cc97a', forest: '#5d8a45', pond: '#4f86b8', clay: '#c9a06a' },
  summer: { meadow: '#a8c561', forest: '#4f7d3a', pond: '#4a80b0', clay: '#cfa46a' },
  autumn: { meadow: '#c2b061', forest: '#8a6a35', pond: '#4a7aa6', clay: '#c69a62' },
  winter: { meadow: '#eef2f4', forest: '#dfe6e8', pond: '#b9d3e6', clay: '#e6e1da' },
};
const STREET = '#a89276';
const PLOT = '#b8c98e';

const PATCH_COLORS: Record<string, string> = {
  field: '#d8b84a',
  reedBed: '#b8d99a',
  clayPit: '#c0813a',
  green: '#5fbf4f',
};

function toolSize(tool: Tool): [number, number] {
  if (tool.type === 'building') return BUILDING_SPECS[tool.kind].size as [number, number];
  return [1, 1];
}

function toolProblem(state: GameState, tool: Tool, x: number, y: number): boolean {
  if (tool.type === 'building') return placementProblem(state, tool.kind, x, y) !== null;
  const t = state.map.tiles[y * state.map.width + x];
  return !t || t.terrain !== 'meadow' || !!t.street || t.plotId !== undefined || t.buildingId !== undefined;
}

function warningIcon(color: string, offset: number): THREE.Object3D {
  const icon = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color }));
  icon.position.set(offset, 1.35, 0);
  return icon;
}

function buildingMesh(b: Building, season: Season, familyColor?: string): THREE.Object3D {
  const g = new THREE.Group();
  g.position.set(b.x + b.w / 2, 0, b.y + b.h / 2);
  g.userData = { buildingId: b.id };
  const winter = season === 'winter';
  const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });

  if (PATCH_COLORS[b.kind]) {
    const patch = new THREE.Mesh(new THREE.BoxGeometry(b.w - 0.1, 0.06, b.h - 0.1), mat(winter && b.kind !== 'green' ? '#f4f4f4' : PATCH_COLORS[b.kind]));
    patch.position.y = 0.03;
    g.add(patch);
    if (!b.done) patch.scale.set(1, 1, Math.max(0.1, b.progress / b.required));
    return g;
  }

  const large = b.house?.size === 'large';
  const w = b.kind === 'woodcutterHut' ? 0.55 : large ? 0.95 : 0.8;
  const h = b.kind === 'woodcutterHut' ? 0.4 : 0.55;

  if (!b.done) {
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h + 0.4, w)),
      new THREE.LineBasicMaterial({ color: '#666' }),
    );
    frame.position.y = (h + 0.4) / 2;
    g.add(frame);
    const f = b.progress / b.required;
    const stage = constructionStage(b);
    const fill = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(0.05, h * Math.min(1, f * 2)), w), mat(stage === 'whitewash' ? '#e9e4da' : '#9a9a9a'));
    fill.position.y = fill.geometry.parameters.height / 2;
    g.add(fill);
    if (f >= 0.5) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, 0.4 * Math.min(1, (f - 0.5) * 4), 4), mat('#8b5a2b'));
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h + 0.2;
      g.add(roof);
    }
    return g;
  }

  const wallColor = b.kind === 'woodcutterHut' ? '#8a5a32' : b.kind === 'storehouse' ? '#d7c29a' : '#f6f2ea';
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat(wallColor));
  body.position.y = h / 2;
  g.add(body);
  const roofColor = winter ? '#ffffff' : b.house?.roof === 'shingle' ? '#5b3a1e' : '#9a6b35';
  const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, 0.45, 4), mat(roofColor));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = h + 0.225;
  g.add(roof);
  if (b.house) {
    for (const side of [-1, 1]) {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.02), mat(b.house.shutters));
      shutter.position.set(side * 0.2, h * 0.55, w / 2 + 0.01);
      g.add(shutter);
    }
    if (b.house.porch) {
      const porch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.05, 0.25), mat('#8b6b47'));
      porch.position.set(0, 0.03, w / 2 + 0.13);
      g.add(porch);
    }
  }
  if (familyColor) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.03), mat(familyColor));
    sign.position.set(0, h * 0.3, w / 2 + 0.35);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.25, 0.03), mat('#5a4630'));
    post.position.set(0, 0.12, w / 2 + 0.35);
    g.add(post, sign);
  }
  return g;
}

function buildScene(store: GameStore, scene: THREE.Scene) {
  const { state } = store;
  const { width, height } = state.map;
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshLambertMaterial(), width * height);
  const m = new THREE.Matrix4();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const isPond = state.map.tiles[y * width + x].terrain === 'pond';
      m.makeTranslation(x + 0.5, isPond ? -0.08 : -0.05, y + 0.5);
      tiles.setMatrixAt(y * width + x, m);
    }
  tiles.name = 'ground';
  scene.add(tiles);

  const forest = state.map.tiles.map((t, i) => (t.terrain === 'forest' ? i : -1)).filter((i) => i >= 0);
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(0.35, 1.1, 6), new THREE.MeshLambertMaterial({ color: '#2f5d2a' }), forest.length);
  forest.forEach((i, n) => {
    const jx = ((i * 37) % 10) / 25 - 0.2;
    const jz = ((i * 53) % 10) / 25 - 0.2;
    m.makeTranslation((i % width) + 0.5 + jx, 0.55, Math.floor(i / width) + 0.5 + jz);
    trees.setMatrixAt(n, m);
  });
  trees.name = 'trees';
  scene.add(trees);

  const dynamic = new THREE.Group();
  dynamic.name = 'dynamic';
  scene.add(dynamic);
  const people = new THREE.Group();
  people.name = 'people';
  scene.add(people);
  return { tiles, trees, dynamic, people };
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
    renderer.setPixelRatio(window.devicePixelRatio);
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#cfe3f0');
    scene.add(new THREE.AmbientLight('#ffffff', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(-10, 20, 8);
    scene.add(sun);

    const { width, height } = store.state.map;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
    const centre = new THREE.Vector3(width / 2, 0, height / 2);
    camera.position.set(centre.x, 15, centre.z + 13);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(centre);
    controls.minDistance = 6;
    controls.maxDistance = 45;
    controls.maxPolarAngle = 1.35;
    controls.mouseButtons = { LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    // Arrow keys pan the camera, but not while typing in a field or using a shortcut.
    const cameraKeys = new EventTarget() as HTMLElement;
    const forwardKey = (e: KeyboardEvent) => {
      if (isGameKey(e)) cameraKeys.dispatchEvent(new KeyboardEvent('keydown', { code: e.code, key: e.key, shiftKey: e.shiftKey }));
    };
    window.addEventListener('keydown', forwardKey);
    controls.listenToKeyEvents(cameraKeys);
    controls.keyPanSpeed = 20;
    controls.screenSpacePanning = false;
    controls.update();

    const { tiles, dynamic, people } = buildScene(store, scene);
    const hover = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.15, 1),
      new THREE.MeshBasicMaterial({ color: '#3c3', transparent: true, opacity: 0.45 }),
    );
    hover.visible = false;
    scene.add(hover);

    const villagerMeshes = new Map<number, THREE.Group>();

    function refresh() {
      const s = store.state;
      const season = calendarOf(s.day).season;
      const color = new THREE.Color();
      s.map.tiles.forEach((t, i) => {
        color.set(t.street ? STREET : t.plotId !== undefined && season !== 'winter' ? PLOT : GROUND[season][t.terrain]);
        tiles.setColorAt(i, color);
      });
      tiles.instanceColor!.needsUpdate = true;

      dynamic.clear();
      for (const b of s.buildings) {
        const fam = s.families.find((f) => f.id === b.familyId);
        const mesh = buildingMesh(b, season, fam?.color);
        if (fam?.cold) mesh.add(warningIcon('#3aa0ff', -0.18));
        if (fam?.hungry) mesh.add(warningIcon('#ff8a1f', 0.18));
        dynamic.add(mesh);
      }

      const alive = new Set(s.villagers.map((v) => v.id));
      for (const [id, mesh] of villagerMeshes) if (!alive.has(id)) { people.remove(mesh); villagerMeshes.delete(id); }
      for (const v of s.villagers) {
        let g = villagerMeshes.get(v.id);
        const fam = s.families.find((f) => f.id === v.familyId)!;
        if (!g) {
          g = new THREE.Group();
          g.userData = { villagerId: v.id };
          const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.2, 4, 8), new THREE.MeshLambertMaterial());
          body.name = 'body';
          body.position.y = 0.2;
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 10), new THREE.MeshLambertMaterial({ color: CULTURE_COLORS[fam.culture] }));
          band.position.y = 0.33;
          g.add(body, band);
          people.add(g);
          villagerMeshes.set(v.id, g);
        }
        const scale = v.age < 15 ? 1.1 : 1.6;
        g.scale.setScalar(scale);
        ((g.getObjectByName('body') as THREE.Mesh).material as THREE.MeshLambertMaterial).color.set(JOB_COLORS[v.job]);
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
      hover.position.set(tile[0] + w / 2, 0.05, tile[1] + h / 2);
      const blocked = toolProblem(store.state, tool, tile[0], tile[1]);
      (hover.material as THREE.MeshBasicMaterial).color.set(blocked ? '#d33' : '#3c3');
      if (painting && tool.type === 'street' && shouldPaint(lastPainted, tile, blocked)) {
        lastPainted = tile;
        applyTool(tile[0], tile[1]);
      }
    }

    function onDown(e: PointerEvent) {
      if (e.button !== 0) return;
      const { tool, select } = uiRef.current;
      const tile = tileUnder(e);
      if (tool) {
        if (tile) applyTool(tile[0], tile[1]);
        painting = tool.type === 'street';
        lastPainted = tile;
        return;
      }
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
    const onUp = () => {
      painting = false;
      lastPainted = null;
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

    let raf = 0;
    const animate = () => {
      const s = store.state;
      const frac = store.dayFraction;
      const green = s.festival.result?.held ? s.buildings.find((b) => b.kind === 'green' && b.done) : undefined;
      s.villagers.forEach((v, i) => {
        const g = villagerMeshes.get(v.id);
        if (!g) return;
        let [x, z] = villagerPosition(s, v, frac);
        if (green) {
          // Festival: everyone gathers in a ring on the green and bobs to the music.
          const a = (i / s.villagers.length) * Math.PI * 2 + performance.now() / 4000;
          x = green.x + green.w / 2 + Math.cos(a) * 0.9;
          z = green.y + green.h / 2 + Math.sin(a) * 0.9;
          g.position.y = Math.abs(Math.sin(performance.now() / 200 + i)) * 0.08;
        } else g.position.y = 0;
        const jitter = green ? 0 : ((v.id * 97) % 7) / 20 - 0.15;
        g.position.x = x + jitter;
        g.position.z = z - jitter;
      });
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, 0, width);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, 0, height);
      controls.target.y = 0;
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
      window.removeEventListener('keydown', forwardKey);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [game]);

  return <div className="view" ref={mountRef} />;
}
