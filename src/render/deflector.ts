import { BackSide, type Box3, CylinderGeometry, FrontSide, Mesh, type Object3D, ShaderMaterial, type Side, Vector3 } from 'three';

/**
 * The Déflecteur's field (the user, 07/12: « je voulais un cylindre, qui ne monte que jusqu'en haut du bâtiment, comme
 * fait de fumée de plasma qui tournoie autour du bâtiment avec halo. Rien sur le sol »): an open cylinder round the tower
 * from its foot to its top, of plasma smoke swirling round it, clouds of deep indigo crossed by short strokes of cyan
 * light, thin enough between them to show the tower and its turning head; a soft halo along its edges. Nothing on the
 * ground, nothing above. Built in `holder`'s space round `box` (the building, in that space); returns its frame update.
 */
const NOISE = `
float dfH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float dfN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dfH(i), dfH(i + vec3(1, 0, 0)), f.x), mix(dfH(i + vec3(0, 1, 0)), dfH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dfH(i + vec3(0, 0, 1)), dfH(i + vec3(1, 0, 1)), f.x), mix(dfH(i + vec3(0, 1, 1)), dfH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float dfF(vec3 p) { return 0.55 * dfN(p) + 0.3 * dfN(p * 2.1 + 3.7) + 0.15 * dfN(p * 4.3 + 7.1); }`;

/** The cylinder's smoke, swirling round and up, its halo at the edges; back faces dimmer. `aspect`: height / radius. */
const smokeMat = (u: Record<string, { value: number }>, side: Side, aspect: number) =>
  new ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side,
    vertexShader: `uniform float uH; varying vec3 vP; varying float vRim;
void main() {
  vP = vec3(normalize(position.xz), position.y / uH).xzy; // round it (x, z) and up it (y, 0 at the foot, 1 at the top)
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform float uT; uniform float uSeed; varying vec3 vP; varying float vRim;
${NOISE}
void main() {
  // the smoke turns round the tower, twisted as it rises
  float a = -uT * 0.55 + vP.y * 1.6;
  float c = cos(a), s = sin(a);
  vec3 q = vec3(c * vP.x - s * vP.z, vP.y * ${(aspect * 0.5).toFixed(2)}, s * vP.x + c * vP.z);
  float n = dfF(q * 2.4 + vec3(uSeed, -uT * 0.18, 0.0));
  float clouds = smoothstep(0.3, 0.66, n);
  // short slanted strokes of light, broken by the clouds
  float hatch = smoothstep(0.45, 1.0, sin((q.x * 0.6 + q.y * 1.0 + q.z * 0.4) * 85.0 + n * 9.0))
    * smoothstep(0.25, 0.4, fract((q.x - q.y * 0.6 + q.z * 0.3) * 11.0 + n * 3.0));
  float streak = hatch * smoothstep(0.4, 0.7, dfN(q * 6.0 - uT * 0.3));
  vec3 col = mix(vec3(0.03, 0.02, 0.16), vec3(0.16, 0.14, 0.56), clouds);
  col = mix(col, mix(vec3(0.3, 0.75, 1.0), vec3(0.8, 0.98, 1.0), clouds * clouds), streak * (0.45 + 0.55 * clouds));
  // smoke, not glass: thin between the clouds, so the tower shows through
  float alpha = 0.1 + 0.72 * clouds + 0.2 * streak;
  // the halo: a soft cyan-white glow along its edges, wavering
  float halo = smoothstep(0.45, 1.0, vRim) * (0.7 + 0.3 * dfN(vP * 6.0 + vec3(0.0, uT * 0.6, uSeed)));
  col = mix(col, vec3(0.75, 0.92, 1.0), halo * 0.8);
  alpha = max(alpha, halo * 0.85);
  // risen from the ground, thinned out at the top of the tower, gone there
  alpha *= smoothstep(0.0, 0.06, vP.y) * (1.0 - smoothstep(0.82, 1.0, vP.y));
  gl_FragColor = vec4(col, alpha * ${side === BackSide ? '0.45' : '0.8'});
}`,
  });

export function deflectorField(holder: Object3D, box: Box3, seed: number): (t: number) => void {
  const size = box.getSize(new Vector3());
  const H = size.y;
  const R = 0.62 * Math.max(size.x, size.z);
  const t = { value: 0 };
  const u = { uT: t, uH: { value: H }, uSeed: { value: ((seed * 0.618) % 1) * 50 } };
  const g = new CylinderGeometry(R, R, H, 64, 1, true);
  g.translate(0, H / 2, 0);
  for (const [side, order] of [[BackSide, 5], [FrontSide, 7]] as const) {
    const m = new Mesh(g, smokeMat(u, side, H / R));
    m.userData.noPick = true;
    m.userData.noShadow = true;
    m.renderOrder = order;
    m.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    holder.add(m);
  }
  return (time: number) => {
    t.value = time;
  };
}
