// Draws the village green in every season and festival into docs/images/village-green/.
// `node tools/shots/green.cjs [name...]`: all of them, or only the ones named. See README.md beside this file.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../..');
const out = process.env.SHOTS_OUT || path.join(root, 'docs/images/village-green');
const SHOTS = [
  { name: 'spring', season: 'spring' },
  { name: 'summer', season: 'summer' },
  { name: 'autumn', season: 'autumn' },
  { name: 'winter', season: 'winter' },
  { name: 'easter', season: 'spring', look: 'easter' },
  { name: 'greenGeorge', season: 'spring', look: 'greenGeorge' },
  { name: 'orthodoxEaster', season: 'spring', look: 'orthodoxEaster' },
  { name: 'may', season: 'spring', look: 'may' },
  { name: 'midsummer', season: 'summer', look: 'midsummer', dusk: true },
  { name: 'harvest', season: 'autumn', look: 'harvest' },
  { name: 'szuret', season: 'autumn', look: 'szuret' },
  { name: 'stMartin', season: 'autumn', look: 'stMartin', dusk: true },
  { name: 'carolling', season: 'winter', look: 'carolling', dusk: true },
  { name: 'farsang', season: 'winter', look: 'farsang', dusk: true },
];

/** Runs in the page, on the game's own modules as Vite serves them. */
async function draw({ shots, W, H }) {
  const source = await (await fetch('/src/view/greenModel.ts')).text();
  const THREE = await import(source.match(/"(\/node_modules\/\.vite\/deps\/three\.js[^"]*)"/)[1]);
  const { GREEN, buildGreen, dressGreen } = await import('/src/view/greenModel.ts');
  const { buildLinden, leafTint } = await import('/src/view/ezTreeLibrary.ts');
  const { LOOKS } = await import('/src/view/looks.ts');
  const { makePerson, animatePerson, figureScale } = await import('/src/view/people.ts');
  // The library as Vite serves it to the game's own lazy import.
  const lib = await (await fetch('/src/view/ezTreeLibrary.ts')).text();
  const linden = buildLinden(await import(lib.match(/import\("([^"]*ez-tree[^"]*)"\)/)[1]), 1);

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const load = async (name) => {
    const t = await new THREE.TextureLoader().loadAsync(`/textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(24, 24);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const [grassTex, dirtTex] = await Promise.all([load('grass'), load('dirt')]);
  const noise = (x, z) => Math.sin(x * 5.1 + z * 2.3) * 0.5 + Math.sin(z * 7.7 - x * 3.1) * 0.3 + Math.sin(x * 13 + z * 11) * 0.2;
  const rand = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  /** How trodden the ground is: the dance ring, before the stage, round the seat and the way in. */
  const { ring, stage, tree } = GREEN;
  const worn = (x, z) => {
    const soft = (d, edge) => Math.max(0, Math.min(1, (edge - d + noise(x, z) * 0.05) / 0.16));
    const way = z > ring.z ? soft(Math.abs(x - ring.x - Math.sin(z * 1.3) * 0.12), 0.3) : 0;
    return Math.max(soft(Math.hypot(x - ring.x, z - ring.z), ring.r), soft(Math.hypot(x - tree[0], z - tree[1]), 0.5) * 0.85, soft(Math.max(Math.abs(x - stage.x) - stage.w / 2, Math.abs(z - stage.z) - stage.d / 2), 0.14), way, soft(Math.abs(z - 2.5), 0.35));
  };
  const mask = document.createElement('canvas');
  mask.width = mask.height = 1024;
  const mc = mask.getContext('2d');
  const img = mc.createImageData(1024, 1024);
  for (let j = 0; j < 1024; j++) for (let i = 0; i < 1024; i++) {
    const v = worn((i / 1024 - 0.5) * 12, (j / 1024 - 0.5) * 12) * 255;
    img.data.set([v, v, v, 255], (j * 1024 + i) * 4);
  }
  mc.putImageData(img, 0, 0);
  const wornTex = new THREE.CanvasTexture(mask);

  const pictures = {};
  for (const shot of shots) {
    const { season, look, dusk } = shot;
    const L = LOOKS[season];
    const winter = season === 'winter';
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(dusk ? '#232c48' : winter ? '#dfe7ec' : L.skyHorizon);
    scene.fog = new THREE.Fog(scene.background, 9, 26);
    scene.add(new THREE.HemisphereLight(dusk ? '#6c7fb8' : L.hemiSky, dusk ? '#2c2a30' : L.hemiGround, dusk ? (winter ? 1.5 : 3) : L.hemiIntensity * (winter ? 1.5 : 3)));
    const sun = new THREE.DirectionalLight(dusk ? '#8fa3dc' : L.sun, dusk ? 1.1 : L.sunIntensity);
    sun.position.set(4, 5.5, 3.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.01;
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, far: 16 });
    scene.add(sun);
    const plane = new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2);
    const grassColor = { spring: '#a9cf86', summer: '#a8bd74', autumn: '#b5ae74', winter: '#ffffff' }[season];
    const lawn = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ color: winter ? '#e9eff3' : grassColor, map: winter ? null : grassTex, roughness: 1 }));
    lawn.receiveShadow = true;
    scene.add(lawn);
    const earth = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: winter ? '#d9d5d0' : '#d8c09a', map: dirtTex.clone(), alphaMap: wornTex, transparent: true, opacity: winter ? 0.62 : 0.95, roughness: 1 }));
    earth.material.map.repeat.set(5, 5);
    earth.position.y = 0.006;
    earth.receiveShadow = true;
    scene.add(earth);
    // Tufts, thinner where feet go.
    if (!winter) {
      const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.3, 0.55, 0.1, -0.5, 0, 0, 0.3, 0.55, 0.1, -0.3, 0.55, 0.1, -0.3, 0.55, 0.1, 0.3, 0.55, 0.1, 0, 1, 0.35], 3)).setAttribute('normal', new THREE.Float32BufferAttribute(Array(9).fill([0, 1, 0]).flat(), 3));
      const spots = [];
      for (let i = 0; i < 260000; i++) {
        const [x, z] = [(rand(i, 1) - 0.5) * 18, (rand(i, 2) - 0.62) * 15];
        const w = worn(x, z);
        if (rand(i, 3) < w * 1.4) continue;
        const inside = Math.max(Math.abs(x), Math.abs(z)) < 1.5;
        spots.push([x, z, (inside ? 0.024 : 0.055) * (0.6 + rand(i, 4) * 0.7) * (1 - w * 0.6), i]);
      }
      const field = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }), spots.length);
      const [m, q, e, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Color()];
      const greens = { spring: ['#52802f', '#6b9a3f', '#7fae4a'], summer: ['#557a2e', '#71913c', '#8f9f4a'], autumn: ['#7a7a3c', '#968c48', '#ab9b58'] }[season];
      spots.forEach(([x, z, h, i], n) => {
        q.setFromEuler(e.set((rand(i, 5) - 0.5) * 0.5, rand(i, 6) * 6.28, 0));
        field.setMatrixAt(n, m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(0.009, h, h)));
        field.setColorAt(n, c.set(greens[i % 3]));
      });
      field.receiveShadow = true;
      scene.add(field);
    }

    const tall = new THREE.Group();
    const wood = new THREE.Mesh(linden.branches, linden.bark);
    tall.add(wood);
    if (!winter) {
      const leaf = linden.leaf.clone();
      leaf.onBeforeCompile = linden.leaf.onBeforeCompile;
      leaf.customProgramCacheKey = linden.leaf.customProgramCacheKey;
      leaf.color.copy(leafTint('oak', new THREE.Color({ spring: '#6c9f3f', summer: '#4c7f33', autumn: '#dca72f' }[season])));
      tall.add(new THREE.Mesh(linden.leaves, leaf));
    }
    tall.traverse((o) => o.isMesh && ((o.castShadow = true), (o.receiveShadow = true)));
    tall.scale.setScalar(1.6);
    scene.add(buildGreen(season, tall));
    if (look) scene.add(dressGreen(look));

    // The villagers: fiddlers on the stage, dancers in the ring, one or two looking on.
    const folk = [];
    const person = (id, sex, age, job, x, z, doing, focus, y = 0) => folk.push({ id, sex, age, job, x, z, doing, focus, y });
    person(3, 'm', 35, 'musician', stage.x - 0.1, stage.z + 0.1, 'fiddle', [ring.x, ring.z], stage.top);
    if (look) {
      person(8, 'm', 28, 'musician', stage.x + 0.13, stage.z + 0.08, 'fiddle', [ring.x, ring.z], stage.top);
      const sitting = look === 'stMartin';
      const r = look === 'midsummer' ? 0.72 : 0.68;
      if (look === 'carolling') for (let i = 0; i < 5; i++) person(20 + i, i % 2 ? 'f' : 'm', 19 + i * 4, 'idle', ring.x + 0.05 + i * 0.17, ring.z - 0.1 + (i % 2) * 0.16, 'rest', [stage.x, stage.z]);
      else if (sitting) for (let i = 0; i < 6; i++) person(20 + i, i % 2 ? 'f' : 'm', 24 + i * 5, 'idle', ring.x - 0.55 + (i % 3) * 0.52, ring.z + (i < 3 ? -0.29 : 0.35), 'rest', [ring.x - 0.55 + (i % 3) * 0.52, ring.z]);
      else for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        person(20 + i, i % 2 ? 'f' : 'm', 19 + i, 'idle', ring.x + Math.cos(a) * r, ring.z + Math.sin(a) * r, 'dance', [ring.x, ring.z]);
      }
      person(40, 'f', 45, 'idle', -0.45, -0.32, 'rest', [ring.x, ring.z]);
      person(41, 'f', 8, 'idle', -0.32, -0.24, 'rest', [ring.x, ring.z]);
    } else {
      person(40, 'f', 45, 'idle', 0.02, 0.5, 'rest', [0.25, 0.42]);
      person(43, 'm', 50, 'idle', 0.27, 0.42, 'rest', [0.02, 0.5]);
    }
    for (const f of folk) {
      const p = makePerson({ id: f.id, familyId: 1 + (f.id % 4), name: 'x', age: f.age, sex: f.sex, job: f.job, skills: {} }, ['hungarian', 'romanian', 'saxon'][look === 'orthodoxEaster' ? 1 : f.id % 2 ? 0 : f.id % 3]);
      p.scale.setScalar(figureScale(f.age) * p.userData.size);
      p.position.set(f.x, f.y, f.z);
      for (let t = 0; t < 12; t++) animatePerson(p, f.x, f.z, 3 + t * 0.09, f.doing, f.focus);
      p.position.set(f.x, f.y + (p.position.y || 0) * 0, f.z);
      scene.add(p);
    }

    const camera = new THREE.PerspectiveCamera(look === 'may' ? 29 : 25, W / H, 0.1, 60);
    camera.position.set(2.5, 3.15, 5.7);
    camera.lookAt(0.05, look === 'may' ? 0.72 : 0.6, 0.05);
    renderer.render(scene, camera);
    pictures[shot.name] = renderer.domElement.toDataURL('image/jpeg', 0.9);
  }
  return pictures;
}

async function main() {
  const names = process.argv.slice(2);
  const shots = SHOTS.filter((s) => !names.length || names.includes(s.name));
  const { createServer } = await import('vite');
  const server = await createServer({ root, server: { port: 0, watch: null, hmr: false }, logLevel: 'warn' });
  let browser;
  try {
    await server.listen();
    const origin = `http://localhost:${server.httpServer.address().port}`;
    browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => void (m.type() === 'error' && errors.push(m.text())));
    await page.route('**/blank.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>shots</title>' }));
    await page.goto(`${origin}/blank.html`);
    const pictures = await page.evaluate(draw, { shots, W: 1200, H: 860 });
    if (errors.length) throw new Error(errors.join('\n'));
    fs.mkdirSync(out, { recursive: true });
    for (const [name, url] of Object.entries(pictures)) fs.writeFileSync(path.join(out, `${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(`Wrote ${Object.keys(pictures).join(', ')} to ${out}`);
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
