import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, ShaderMaterial, SkinnedMesh, Vector3 } from 'three';
import { cards, type Clump } from './leaves';
import { veinTime } from './models';
import { isLite } from './textures';

/**
 * Gaïa's dress over her Meshy model (the user, 03/12): her forest's leaves as the Yggdrasill's leaf cards, a halo round
 * her bust a few centimetres out, a water-green light circling her with a fine trail (the user 05/12, after the VFX boards;
 * it replaces small lights round her head that read as flies). After procRig (render/godrig.ts): the halo is a skin
 * on her skeleton, so it follows her bones in the same frame; the light circles her bust as it stands at rest, carried
 * with her body (its drift too); the forest at her feet does not move (RIGS.gaia rooted), so its
 * cards sit on the model as they are. Render only.
 */
export function gaiaDress(scene: Object3D): void {
  const body = findBody(scene);
  if (!body) return;
  scene.updateMatrixWorld(true);
  // positions in the scene's space (the scene is not placed yet)
  const leaves = forestClumps(body).map((k) => ({ ...k, c: k.c.applyMatrix4(body.matrixWorld) }));
  if (leaves.length) scene.add(cards(leaves, 0, new Color(0xb8f0a0), false));
  const shell = new SkinnedMesh(body.geometry, haloMaterial((body.material as MeshStandardMaterial).map));
  shell.name = 'fx_gaiahalo';
  // As her body (procRig: detached). Left attached, the halo was drawn at the world's origin, a pale ghost in the black
  // off the map's corner (05/12).
  shell.bindMode = body.bindMode;
  shell.bind(body.skeleton, body.bindMatrix);
  shell.frustumCulled = false;
  shell.userData.noPick = true;
  shell.userData.noShadow = true;
  shell.userData.noAo = true;
  shell.userData.godRig = true; // rebound to each copy's own skeleton (models.ts), as her body
  body.parent!.add(shell);
  const [centre, reach] = bustOf(body);
  scene.add(wisp(centre.applyMatrix4(body.matrixWorld), reach * body.matrixWorld.getMaxScaleOnAxis()));
}

function findBody(scene: Object3D): SkinnedMesh | undefined {
  let body: SkinnedMesh | undefined;
  scene.traverse((o) => {
    if (!body && o instanceof SkinnedMesh && (o.material as MeshStandardMaterial).name === 'meshy') body = o;
  });
  return body;
}

/** The texture read back, small, to tell the forest's greens from the robe (sRGB, 0–1). */
function texels(body: Mesh): ((u: number, v: number) => [number, number, number]) | undefined {
  const img = (body.material as MeshStandardMaterial).map?.image as CanvasImageSource | undefined;
  if (!img || typeof document === 'undefined') return undefined;
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return undefined;
  g.drawImage(img, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S).data;
  // glTF textures are not flipped: v down the image
  return (u, v) => {
    const x = Math.min(S - 1, Math.max(0, Math.floor(u * S))), y = Math.min(S - 1, Math.max(0, Math.floor(v * S)));
    const i = (y * S + x) * 4;
    return [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255];
  };
}

/**
 * The forest round her hem (model below 1.05 of 3.5, climbing to FRONT_TOP in front and BACK_TOP behind): points on its surface, area-weighted, kept where the texture is
 * a leaf green (not the pale robe), spread at least a clump apart; each a clump pushed a little out of the surface,
 * tinted by its texel, lifted to the Yggdrasill's leaf light.
 */
/** How high the forest climbs over her robe (model units, of 3.5; Meshy's own stops near 1.05): higher behind, the
 * sash (2.1) clear in front (the user 03/12: the forest higher, all round). */
const FRONT_TOP = 1.35, BACK_TOP = 1.75;

function forestClumps(body: SkinnedMesh): Clump[] {
  const at = texels(body);
  const g = body.geometry;
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv'), idx = g.index;
  if (!uv) return [];
  const n = idx ? idx.count / 3 : pos.count / 3;
  const v = (k: number) => (idx ? idx.getX(k) : k);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), nor = new Vector3();
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cand: { p: Vector3; n: Vector3; t: [number, number, number] }[] = [];
  for (let f = 0; f < n; f++) {
    const [i, j, k] = [v(f * 3), v(f * 3 + 1), v(f * 3 + 2)];
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, j);
    c.fromBufferAttribute(pos, k);
    if (Math.min(a.y, b.y, c.y) > BACK_TOP) continue;
    nor.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
    const area = nor.length() / 2;
    nor.normalize();
    if (nor.y < -0.3) continue; // under a branch
    // One point per 0.01 of area, at least a chance for the small ones.
    for (let s = area / 0.01 + rnd(); s >= 1; s--) {
      let r1 = rnd(), r2 = rnd();
      if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
      const p = a.clone().addScaledVector(e1, r1).addScaledVector(e2, r2);
      // The forest climbs over the cloth, higher behind (-z), thinning out towards its top edge.
      const top = FRONT_TOP + (BACK_TOP - FRONT_TOP) * Math.min(1, Math.max(0, -nor.z));
      if (p.y < 0.06 || p.y > top) continue;
      const rising = p.y > 1.05;
      if (rising && rnd() > ((top - p.y) / (top - 1.05)) ** 1.5) continue;
      const tu = uv.getX(i) + (uv.getX(j) - uv.getX(i)) * r1 + (uv.getX(k) - uv.getX(i)) * r2;
      const tv = uv.getY(i) + (uv.getY(j) - uv.getY(i)) * r1 + (uv.getY(k) - uv.getY(i)) * r2;
      const t = at ? at(tu, tv) : ([0.2, 0.36, 0.16] as [number, number, number]);
      const mx = Math.max(...t), mn = Math.min(...t);
      // a leaf green: green first, not pale, not the blue sash
      if (!rising && !(t[1] >= t[0] && t[1] >= t[2] && mx < 0.62 && mx - mn > 0.04)) continue;
      if (rising) t.splice(0, 3, 0.16, 0.3, 0.12); // the forest's own green over the pale cloth
      cand.push({ p, n: nor.clone(), t });
    }
  }
  for (let i = cand.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  const out: Clump[] = [];
  const LEAF = new Color(0x6fb04a);
  for (const q of cand) {
    const r = 0.13 + rnd() * 0.06;
    // close on the cloth, so the outline stays as it is
    const centre = q.p.clone().addScaledVector(q.n, r * (q.p.y > 1.05 ? 0.15 : 0.45));
    if (out.some((k) => k.c.distanceTo(centre) < (k.r + r) * 0.8)) continue;
    const tint = new Color().setRGB(q.t[0], q.t[1], q.t[2]).lerp(LEAF, 0.55).multiplyScalar(1.15);
    out.push({ c: centre, r, tint });
    if (out.length >= 240) break;
  }
  return out;
}

/** Her bust (2.0 to 3.0 of 3.5, arms held out included): its middle, and how far it reaches from there. */
function bustOf(body: SkinnedMesh): [Vector3, number] {
  const pos = body.geometry.getAttribute('position');
  const mid = new Vector3(), p = new Vector3();
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (p.y >= 2.0 && p.y <= 3.0) mid.add(p), n++;
  }
  if (!n) return [new Vector3(0, 2.5, 0), 0.8];
  mid.divideScalar(n);
  let reach = 0;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (p.y >= 2.0 && p.y <= 3.0) reach = Math.max(reach, Math.hypot(p.x - mid.x, p.z - mid.z));
  }
  return [mid.setY(2.45), reach];
}

/**
 * A soft light round her bust: her skin once more, pushed a few centimetres out along its normals, drawn on its back
 * faces only (so seen just past her outline), a pale water-green that breathes, strongest at the outline.
 */
function haloMaterial(map: MeshStandardMaterial['map']): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ map, side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
  m.name = 'gaiahalo';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `uniform float veinTime;\nvarying float vHaloRim;\nvarying float vHaloY;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vHaloY = position.y;
        transformed += normal * (0.07 + 0.012 * sin(veinTime * 0.9 + position.y * 2.0));`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vHaloRim = 1.0 - abs(normalize(normalMatrix * normal).z);`);
    shader.fragmentShader = `uniform float veinTime;\nvarying float vHaloRim;\nvarying float vHaloY;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `// her bust and head only, fading in under the chest: not the robe nor the forest
        float bust = smoothstep(1.9, 2.35, vHaloY) * (1.0 - 0.4 * smoothstep(3.0, 3.5, vHaloY));
        float breath = 0.75 + 0.25 * sin(veinTime * 0.9);
        gl_FragColor = vec4(vec3(0.5, 1.0, 0.82) * bust * pow(vHaloRim, 1.6) * ${isLite() ? '0.3' : '0.45'} * breath, 1.0);`,
    );
  };
  m.customProgramCacheKey = () => 'gaiahalo';
  return m;
}

/**
 * A water-green light circling her bust slowly on a tilted, gently waving orbit, `reach` out from its middle, trailing
 * a fine fading streak (the user 05/12, after the VFX boards: g05's glows and trails). The trail is a row of soft dots
 * close enough to blend into a line, each a little further back along the same orbit, smaller and dimmer; all placed
 * by the shader, one draw. Hidden by her body as it passes behind. On the low level a shorter, coarser trail.
 */
function wisp(at: Vector3, reach: number): Mesh {
  const N = isLite() ? 14 : 40;
  const pos: number[] = [], corner: number[] = [], trail: number[] = [], idx: number[] = [];
  for (let i = 0; i < N; i++) {
    const base = pos.length / 3;
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(at.x, at.y, at.z);
      corner.push(u, w);
      trail.push(i / (N - 1));
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aCorner', new BufferAttribute(new Float32Array(corner), 2));
  g.setAttribute('aTrail', new BufferAttribute(new Float32Array(trail), 1));
  g.setIndex(idx);
  const m = new ShaderMaterial({
    uniforms: { veinTime, reach: { value: reach + 0.35 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float veinTime;
      uniform float reach;
      attribute vec2 aCorner;
      attribute float aTrail;
      varying vec2 vCorner;
      varying float vFade;
      void main() {
        // a slow round (about 9 s), the trail a third of it behind
        float a = veinTime * 0.7 - aTrail * 1.9;
        float r = reach * (1.0 + 0.07 * sin(a * 3.0 + veinTime * 0.4));
        vec3 o = vec3(cos(a) * r, 0.12 * sin(a * 2.0 + veinTime * 0.5), sin(a) * r);
        // its plane tilted, and turning slowly, so it does not draw the same ring each round
        float tilt = 0.32, spin = veinTime * 0.11;
        o = vec3(o.x, o.y * cos(tilt) - o.z * sin(tilt), o.y * sin(tilt) + o.z * cos(tilt));
        o = vec3(o.x * cos(spin) - o.z * sin(spin), o.y, o.x * sin(spin) + o.z * cos(spin));
        vFade = pow(1.0 - aTrail, 1.7);
        vCorner = aCorner;
        vec4 mv = modelViewMatrix * vec4(position + o, 1.0);
        mv.xy += aCorner * length(modelMatrix[0].xyz) * mix(0.16, 0.035, sqrt(aTrail));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 vCorner;
      varying float vFade;
      void main() {
        float r = length(vCorner);
        if (r > 1.0) discard;
        vec3 c = vec3(0.3, 0.95, 0.75);
        float glow = exp(-r * r * 5.0);
        // the head: a small whiter core in its glow; the trail: the glow alone, thinning
        float core = vFade > 0.97 ? exp(-r * r * 30.0) : 0.0;
        gl_FragColor = vec4((c * glow * 0.32 + mix(c, vec3(1.0), 0.5) * core * 0.9) * vFade, 1.0);
      }`,
  });
  m.name = 'gaiawisp';
  const mesh = new Mesh(g, m);
  mesh.name = 'fx_gaiawisp';
  mesh.frustumCulled = false;
  mesh.userData.noPick = true;
  mesh.userData.noShadow = true;
  mesh.userData.noAo = true;
  mesh.castShadow = false;
  return mesh;
}
