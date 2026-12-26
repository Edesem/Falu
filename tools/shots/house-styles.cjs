// Draws every house style into one sheet per season: docs/images/house-styles/{summer,winter}.png.
// Run with `npm run shots:houses`; see README.md beside this file.
const path = require('node:path');
const fs = require('node:fs');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('This script needs Playwright and its Chromium, which are not dependencies of the game.\nInstall them (`npm install --no-save playwright && npx playwright install chromium`) and run it again.');
  process.exit(1);
}

const root = path.resolve(__dirname, '../..');
const out = path.join(root, 'docs/images/house-styles');
const upgraded = { size: 'small', roof: 'shingle', porch: false, gate: true, shutters: '#3b6ea5' };
const rows = [
  { label: 'thatch', house: { roof: 'thatch' } },
  { label: 'shingle', house: {} },
  { label: 'shingle + porch', house: { porch: true } },
  { label: 'thatch + porch', house: { roof: 'thatch', porch: true } },
  { label: 'large + porch', house: { size: 'large', porch: true }, back: 1.2 },
].map((r) => ({ label: r.label, back: r.back ?? 1, house: { ...upgraded, ...r.house } }));

/** Runs in the page, on the game's own modules as Vite serves them. */
async function draw({ rows }) {
  // The same copy of three.js the game's modules use: a second one would not draw their meshes.
  const source = await (await fetch('/src/view/buildings.ts')).text();
  const THREE = await import(source.match(/"(\/node_modules\/\.vite\/deps\/three\.js[^"]*)"/)[1]);
  const { buildingModel } = await import('/src/view/buildings.ts');
  const { housePicturesReady } = await import('/src/view/house/surfaces.ts');
  const { STYLE_SAMPLES } = await import('/src/view/houseStyles.ts');
  const { createInitialState } = await import('/src/sim/state.ts');
  const { addBuilding } = await import('/src/sim/building.ts');
  await housePicturesReady();

  const state = createInitialState(1, 'x');
  const house = addBuilding(state, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
  const [W, H, LEFT, TOP] = [360, 340, 160, 40];
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const camera = new THREE.PerspectiveCamera(28, W / H, 0.1, 20);
  const target = new THREE.Vector3(0, 0.44, 0.1);
  const eye = new THREE.Vector3(1.5, 1.7, -4);

  const sheets = {};
  for (const season of ['summer', 'winter']) {
    const sheet = document.createElement('canvas');
    sheet.width = LEFT + W * STYLE_SAMPLES.length;
    sheet.height = TOP + H * rows.length;
    const ctx = sheet.getContext('2d');
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = '#2a2018';
    ctx.font = 'bold 18px sans-serif';
    ctx.textBaseline = 'middle';
    STYLE_SAMPLES.forEach((s, i) => ctx.fillText(s.label, LEFT + i * W + 12, TOP / 2));
    rows.forEach((r, j) => ctx.fillText(r.label, 8, TOP + j * H + H / 2));
    for (const [j, row] of rows.entries()) {
      for (const [i, sample] of STYLE_SAMPLES.entries()) {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(season === 'winter' ? '#c4d2de' : '#bcd8ea');
        scene.add(new THREE.HemisphereLight('#ffffff', '#8a7a60', 1.6));
        const sun = new THREE.DirectionalLight('#fff2da', 2.8);
        sun.position.set(-2, 3, -2.6);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.bias = -0.0005;
        Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5 });
        scene.add(sun);
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: season === 'winter' ? '#eef2f5' : '#86a64e' }));
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);
        // Each stands on ground of its own, as no two houses of a village are alike.
        const look = { season, inhabited: true, festive: false, familyColor: '#3b6ea5', home: sample.home };
        const model = buildingModel(state, { ...house, id: -1, x: 30 + i * 2.3, y: 30 + j * 1.7, plotWidth: 1.75, house: row.house }, look);
        model.position.set(0, 0, 0);
        model.updateMatrix();
        scene.add(model);
        // The yard is on the left of some houses: they are seen from that side.
        const side = model.userData.parts.gate[0].min.x + model.userData.parts.gate[0].max.x < 0 ? -1 : 1;
        sun.position.x = -2 * side;
        // A longer house is seen from further off (`back`), so its yard fits too.
        camera.position.set(eye.x * side, eye.y, eye.z).sub(target).multiplyScalar(row.back).add(target);
        camera.lookAt(target);
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, LEFT + i * W, TOP + j * H);
      }
    }
    sheets[season] = sheet.toDataURL('image/png');
  }
  return sheets;
}

async function main() {
  const { createServer } = await import('vite');
  // Port 0: any free one. No watching, so nothing reloads the page while it draws.
  const server = await createServer({ root, server: { port: 0, watch: null, hmr: false }, logLevel: 'warn' });
  let browser;
  try {
    await server.listen();
    const origin = `http://localhost:${server.httpServer.address().port}`;
    browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // three.js reports a shader that does not build here, and draws nothing in its place.
    page.on('console', (m) => void (m.type() === 'error' && errors.push(m.text())));
    // A blank page on the game's origin, so the game itself does not start.
    await page.route('**/blank.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>shots</title>' }));
    await page.goto(`${origin}/blank.html`);
    const sheets = await page.evaluate(draw, { rows });
    if (errors.length) throw new Error(errors.join('\n'));
    fs.mkdirSync(out, { recursive: true });
    for (const [season, url] of Object.entries(sheets)) {
      fs.writeFileSync(path.join(out, `${season}.png`), Buffer.from(url.split(',')[1], 'base64'));
      console.log(`Wrote docs/images/house-styles/${season}.png`);
    }
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
