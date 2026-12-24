import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, type Material, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor } from 'three';

/**
 * A fire's own beat, from where it stands (the same every game, on every machine): where it is in the flicker, in
 * seconds, and how fast it runs through it, 0.8 to 1.25 of the common pace. All the braziers of the Sanctuaire
 * abandonné flickered as one (the user, 06/12: « désynchroniser les animations de feu pour ajouter de la variété »).
 */
export function fireBeat(x: number, z: number): [phase: number, rate: number] {
  const hash = (n: number) => {
    const s = Math.sin(n) * 43758.5453;
    return s - Math.floor(s);
  };
  return [hash(x * 127.1 + z * 311.7) * 40, 0.8 + hash(x * 269.5 + z * 183.3) * 0.45];
}

/** `geo` as a part of the fire at (x, z): its beat on every vertex (the fires are merged into one mesh). */
export function ofFire<G extends BufferGeometry>(geo: G, x: number, z: number): G {
  const beat = fireBeat(x, z);
  const n = geo.getAttribute('position').count;
  return geo.setAttribute('fire', new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => beat[i % 2]), 2));
}

/** The flicker of a fire at `fireT` (its own time, see ofFire), about 0.85: shared by its flame and its pool of light. */
const FLICKER = 'float fireFlicker(float t) { return 0.85 + sin(t * 9.3) * 0.06 + sin(t * 23.7) * 0.05 + sin(t * 3.1) * 0.04; }';

/**
 * A material shared by every fire's pool of light, its opacity breathing with the flame, each fire on its own beat
 * (the `fire` attribute, see ofFire), still in one draw call. `time`: the scene's clock, in seconds.
 */
export function ownFire<M extends Material>(m: M, time: { value: number }): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uFireTime = time;
    s.vertexShader = `attribute vec2 fire;\nuniform float uFireTime;\nvarying float vFire;\n${FLICKER}\n${s.vertexShader}`.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvFire = fireFlicker(uFireTime * fire.y + fire.x);',
    );
    s.fragmentShader = `varying float vFire;\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.a *= 1.0 + (vFire - 0.85) * 0.6 / 0.38;',
    );
  };
  m.customProgramCacheKey = () => 'fire-pool';
  return m;
}

/** Size of a flame's quad (world units): FLAME_H tall from its root, which sits a little down in its bowl. */
export const FLAME_W = 0.6;
export const FLAME_H = 1.2;

/** Value noise, smooth, 0..1 (the flame's tongues and the grains' drift). */
const NOISE = `
float fireHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fireNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fireHash(i), fireHash(i + vec2(1.0, 0.0)), f.x), mix(fireHash(i + vec2(0.0, 1.0)), fireHash(i + 1.0), f.x), f.y);
}`;

/** Light (premultiplied) over what is behind, plus how much of it the fire hides: hot parts add, cool smoky edges darken. */
const premultiplied = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, fog: false } as const;

/**
 * The braziers' flames (backlog 231, the user 07/12: « shader (bruit, déformation, dégradé de température), pas un
 * empilement de sprites lumineux »): one quad per fire, a PlaneGeometry(FLAME_W, FLAME_H) added upright and unturned
 * (ofFire, then Batch.add with no rotation), turned to face the camera round its upright axis in the vertex shader;
 * the flame drawn in the fragment shader: a teardrop eaten by rising noise into licks that bend and sway more towards
 * the tip, coloured by its heat from a white-yellow core through orange to dark red edges that dim what is behind.
 * Each fire on its own beat (the `fire` attribute), all of them in one draw call. On a model turned on its upright
 * axis, the quads turn back to face the camera. `close`: small tongues standing close together (unitfx.ts artefactFx),
 * each quad's width and height its own (the `flame` attribute), more torn, and hiding what is behind them, or their
 * light added up to white.
 */
export function flameMaterial(time: { value: number }, close = false): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ ...premultiplied, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFireTime = time;
    s.vertexShader = `${close ? 'attribute vec2 flame;' : ''}\nattribute vec2 fire;\nuniform float uFireTime;\nvarying float vFireT;\nvarying float vFire;\nvarying vec2 vFlameUv;\n${FLICKER}\n${s.vertexShader}`.replace(
      '#include <project_vertex>',
      // wrapped every 10 minutes or so (an unseen jump in a flame's noise), lest a long game's clock blur the noise
      `vFireT = mod(uFireTime * fire.y, 600.0) + fire.x;
      vFire = fireFlicker(vFireT);
      vFlameUv = uv;
      vec2 flameOff = (uv - 0.5) * ${close ? 'flame' : `vec2(${FLAME_W.toFixed(3)}, ${FLAME_H.toFixed(3)})`};
      vec3 flameSide = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * mat3(modelMatrix); // the camera's right, in the model
      flameSide = normalize(vec3(flameSide.x, 0.0, flameSide.z) + vec3(1e-5, 0.0, 0.0));
      transformed = transformed - vec3(flameOff, 0.0) + flameSide * flameOff.x + vec3(0.0, flameOff.y, 0.0);
      #include <project_vertex>`,
    );
    s.fragmentShader = `varying float vFireT;\nvarying float vFire;\nvarying vec2 vFlameUv;\n${NOISE}\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float t = vFireT, y = vFlameUv.y; // each fire's own time: its beat's phase sets its noise apart too
      // Turbulence rising through it, three octaves, quicker and finer each: it bends the tongue (more towards the tip)
      // and eats it into licks and torn-off tips.
      float u = vFlameUv.x;
      float n1 = fireNoise(vec2(u * 3.0 + t * 0.11, y * 2.0 - t * 2.2));
      float n2 = fireNoise(vec2(u * 7.0 - n1 * 1.5, y * 4.5 - t * 3.6));
      float n3 = fireNoise(vec2(u * 15.0, y * 9.0 - t * 6.1));
      float turb = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
      float x = u - 0.5 + (turb - 0.5) * ${close ? '1.5' : '0.6'} * y + sin(t * 2.3 + y * 4.0) * 0.035 * y;
      // Its height breathes with the flicker; a teardrop, round at the root (down in the bowl), widest low, tapering.
      float yy = y / (0.78 + 0.25 * (vFire - 0.85) / 0.15);
      float wide = 0.44 * smoothstep(0.0, 0.2, yy) * max(1.0 - yy, 0.0);
      float body = 1.0 - abs(x) / max(wide, 1e-3);
      float heat = body * (1.1 - 0.4 * yy) - turb * (0.15 + ${close ? '1.5' : '1.05'} * yy) - n3 * 0.12${close ? ' - 0.3 * smoothstep(0.45, 0.85, yy)' : ''}; // up close, no torn-off bit adrift far over the hearth
      float T = clamp(heat * 1.3, 0.0, 1.2);
      vec3 col = mix(vec3(0.22, 0.015, 0.0), vec3(1.0, 0.2, 0.015), smoothstep(0.0, 0.3, T));
      col = mix(col, vec3(1.0, 0.55, 0.1), smoothstep(0.28, 0.62, T));
      col = mix(col, vec3(1.0, 0.9, 0.62), smoothstep(0.62, 1.05, T));
      float inside = smoothstep(0.0, 0.05, heat);
      // Light given (premultiplied), and the dark red rim's smoky dimming of what is behind.
      diffuseColor = vec4(col * (0.25 + 0.95 * T) * inside, inside * ${close ? '0.9 * smoothstep(0.12, 0.5, T)' : '0.5 * (1.0 - smoothstep(0.2, 0.7, T))'});`,
    );
  };
  m.customProgramCacheKey = () => `fire-flame${close ? '-close' : ''}`;
  return m;
}

/**
 * Grains thrown up by the braziers (the user's rule, 06/12: grains of matter, lit, never round glows): embers, short
 * hot streaks rising fast and cooling to dark red before they go out, and ash, grey flakes drifting up slowly and
 * tumbling, warm when the flame below still lights them. Each a tiny hard-edged quad turned to the camera, moved by the
 * graphics card from the clock alone: one mesh, one draw call for every fire. `spots`: where they leave each fire
 * (world, the flame's root). `lite`: the low graphics level, a few embers and no ash.
 */
export function fireGrains(spots: [number, number, number][], time: { value: number }, lite: boolean): Mesh {
  const embers = lite ? 4 : 10, ash = lite ? 0 : 5, per = embers + ash;
  const n = spots.length * per;
  const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), grain = new Float32Array(n * 16), index: number[] = [];
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let s = 0; s < spots.length; s++) {
    for (let k = 0; k < per; k++) {
      const g = s * per + k, a = rand(), b = rand(), kind = k < embers ? 0 : 1;
      for (let c = 0; c < 4; c++) {
        const v = g * 4 + c;
        pos.set(spots[s], v * 3);
        uv.set([c & 1, c >> 1], v * 2);
        grain.set([a, b, kind, 0], v * 4);
      }
      index.push(g * 4, g * 4 + 1, g * 4 + 3, g * 4, g * 4 + 3, g * 4 + 2);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  geo.setAttribute('grain', new BufferAttribute(grain, 4));
  geo.setIndex(index);
  const m = new MeshBasicMaterial({ ...premultiplied, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFireTime = time;
    s.vertexShader = `attribute vec4 grain;\nuniform float uFireTime;\nvarying float vLife;\nvarying float vAsh;\nvarying vec2 vQ;\nvarying float vShade;\n${s.vertexShader}`.replace(
      '#include <project_vertex>',
      `float ash = grain.z, a = grain.x, b = grain.y;
      float period = mix(1.3 + b * 0.9, 3.4 + b * 1.8, ash);
      float life = fract(uFireTime / period + a * 7.3);
      float spin = a * 40.0 + uFireTime * (1.4 + b * 1.6);
      // Up from the flame's root, out a little, a wobble and a lean with the draught (stronger on the light ash).
      vec3 c = transformed + vec3(sin(a * 91.0), 0.0, cos(a * 57.0)) * 0.09;
      c.y += life * mix(1.0 + b * 0.9, 1.7 + b * 0.6, ash) + 0.25;
      c += (vec3(sin(spin), 0.0, cos(spin * 0.8)) * mix(0.1, 0.28, ash) + vec3(0.16, 0.0, 0.07)) * life;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vQ = uv - 0.5;
      // Embers streak along their rise; ash flakes tumble (their width beats as they turn).
      vec2 size = mix(vec2(0.022, 0.075), vec2(0.038 * (0.25 + 0.75 * abs(cos(spin * 1.7))), 0.032), ash);
      transformed = c + right * vQ.x * size.x + up * vQ.y * size.y;
      vLife = life;
      vAsh = ash;
      vShade = 0.75 + 0.25 * sin(spin * 1.7 + 1.0); // the flake's face to the sky as it turns
      #include <project_vertex>`,
    );
    s.fragmentShader = `varying float vLife;\nvarying float vAsh;\nvarying vec2 vQ;\nvarying float vShade;\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 q = abs(vQ) * 2.0;
      float edge = (1.0 - smoothstep(0.6, 1.0, q.x)) * (1.0 - smoothstep(0.6, 1.0, q.y)); // hard-edged: a grain, not a glow
      float there = smoothstep(0.0, 0.06, vLife) * (1.0 - smoothstep(0.82, 1.0, vLife));
      float hot = 1.0 - vLife;
      vec3 ember = mix(vec3(0.28, 0.025, 0.0), vec3(1.0, 0.5, 0.1), smoothstep(0.25, 0.85, hot)) * (0.4 + 1.4 * hot * hot);
      // Ash: grey, lit by the sky, warmed by the flame while it is still low.
      vec3 ashCol = vec3(0.3, 0.29, 0.27) * vShade + vec3(0.35, 0.12, 0.02) * pow(hot, 3.0);
      float a = edge * there;
      diffuseColor = vAsh > 0.5 ? vec4(ashCol * a * 0.85, a * 0.85) : vec4(ember * a * (0.35 + 0.65 * smoothstep(-0.5, 0.4, vQ.y)), a * (1.0 - hot * 0.6));`,
    );
  };
  m.customProgramCacheKey = () => 'fire-grains';
  const mesh = new Mesh(geo, m);
  mesh.frustumCulled = false; // the grains sit on their fires' roots until the shader lifts them: no box to trust
  mesh.userData.noPick = true;
  return mesh;
}
