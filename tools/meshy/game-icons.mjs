// HUD icons of models dressed at load (leaf cards, the Porte's vortex), which tools/meshy/icons.py (Blender, the bare glb) cannot show.
// Needs the dev server and playwright (not a dependency): node tools/meshy/game-icons.mjs http://localhost:5173/xcraft/ <outdir> type...
// Writes <type>-512.png; scale to 128 for public/icons (ffmpeg -vf scale=128:128:flags=lanczos).
// node icones.mjs <url-base> <outdir> type...: HUD icons from the game's own models (render/models.ts preview, as the
// selection portrait), lit as the portrait, from icons.py's angle (front-right, 35° down), 512 px then 128.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, ...types] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
p.on('pageerror', (e) => console.error('pageerror', e.message));
await p.goto(`${base}?sandbox&camp=dieux&map=carrefour-remastered&biome=desert&outils=unlimited,reveal&nostats&ai0=none`);
await p.waitForFunction(() => window.xcraft && (!document.getElementById('loading') || document.getElementById('loading').classList.contains('done')), null, { timeout: 180000 });
await p.waitForTimeout(1500);
const shots = await p.evaluate(async (types) => {
  const T = await import('/xcraft/node_modules/three/build/three.module.js').catch(() => import('three'));
  const M = await import('/xcraft/src/render/models.ts');
  const { AmbientLight, DirectionalLight, OrthographicCamera, Scene, WebGLRenderer, Box3, Vector3 } = T;
  const canvas = document.createElement('canvas');
  const r = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(512, 512, false);
  const out = {};
  for (const type of types) {
    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 1.4));
    const sun = new DirectionalLight(0xffffff, 2.6); sun.position.set(2, 4, 3); scene.add(sun);
    const { object } = M.preview(type, 0);
    // Falling pollen and additive glows laid flat on the ground: on a transparent background they draw dark squares.
    object.updateMatrixWorld(true);
    object.traverse((o) => {
      if (o.name === 'fx_sparkles') o.visible = false;
      const m = o.material;
      if (o.isMesh && m && !Array.isArray(m) && m.blending === T.AdditiveBlending) {
        const s = new Box3().setFromObject(o).getSize(new Vector3());
        if (s.y < 0.1 * Math.max(s.x, s.z)) o.visible = false;
      }
    });
    scene.add(object);
    object.updateMatrixWorld(true);
    const box = new Box3().setFromObject(object, true);
    const c = box.getCenter(new Vector3()), rad = box.getSize(new Vector3()).length() / 2;
    const k = rad * 1.75 / 2;
    const cam = new OrthographicCamera(-k, k, k, -k, 0.01, rad * 10);
    const a = 35 * Math.PI / 180;
    cam.position.copy(c).add(new Vector3(Math.sin(a), Math.tan(a), Math.cos(a)).normalize().multiplyScalar(rad * 4));
    cam.lookAt(c);
    r.setClearColor(0x000000, 0);
    r.render(scene, cam);
    out[type] = canvas.toDataURL('image/png');
    M.freePreview(object);
  }
  return out;
}, types);
fs.mkdirSync(out, { recursive: true });
for (const [t, u] of Object.entries(shots)) fs.writeFileSync(`${out}/${t}-512.png`, Buffer.from(u.split(',')[1], 'base64'));
await b.close();
console.log('ok', Object.keys(shots).join(' '));
