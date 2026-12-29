import { BoxGeometry, DoubleSide, InstancedMesh, type Material, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Object3D, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { keepPicks } from './picks';

/** three's own checks before a draw (setProgram), and its two passes (renderObject): how many programs it picked, and which it drew with. */
function fake() {
  const props = new WeakMap<object, Record<string, unknown>>();
  const r = {
    lights: 1, picked: 0, drawn: [] as string[],
    properties: { get: (m: object) => props.get(m) ?? (props.set(m, {}), props.get(m)!) },
    renderBufferDirect(_c: unknown, _s: unknown, _g: unknown, m: Material, o: Object3D) {
      const p = props.get(m)!;
      const instancing = !!(o as InstancedMesh).isInstancedMesh;
      const lit = m instanceof MeshLambertMaterial;
      if (p.__version !== m.version || p.instancing !== instancing || (lit && p.lightsStateVersion !== r.lights)) {
        r.picked++;
        Object.assign(p, { __version: m.version, instancing, needsLights: lit, lightsStateVersion: r.lights, currentProgram: `${m.side}${instancing}${m.name}${lit ? r.lights : ''}`, uniforms: (p.uniforms ??= {}), uniformsList: [] });
      }
      r.drawn.push(p.currentProgram as string);
    },
  };
  keepPicks(r as unknown as WebGLRenderer);
  const geometry = new BoxGeometry();
  const draw = (m: Material, o: Object3D) => {
    const pass = () => r.renderBufferDirect(null, null, geometry, m, o);
    if (!(m.transparent && m.side === DoubleSide && !m.forceSinglePass)) return pass();
    for (const side of [1, 0] as const) {
      m.side = side;
      m.needsUpdate = true;
      pass();
    }
    m.side = DoubleSide;
  };
  /** The programs picked and drawn with while `f` runs. */
  const during = (f: () => void) => {
    [r.picked, r.drawn] = [0, []];
    f();
    return [r.picked, r.drawn];
  };
  return { r, draw, during };
}

describe("a material's programs kept, not picked again each frame (backlog 680)", () => {
  const [simple, many] = [new Mesh(), new InstancedMesh(undefined, undefined, 2)];

  it('one material over several kinds of objects', () => {
    const { draw, during } = fake();
    const m = new MeshBasicMaterial({ name: 'm' });
    const frame = () => [simple, many, simple, many].forEach((o) => draw(m, o));
    expect(during(frame)).toEqual([2, ['0falsem', '0truem', '0falsem', '0truem']]);
    expect(during(frame)).toEqual([0, ['0falsem', '0truem', '0falsem', '0truem']]);
  });

  it('a see-through one drawn back then front; picked again once it is changed', () => {
    const { draw, during } = fake();
    const m = new MeshBasicMaterial({ name: 'm', transparent: true, side: DoubleSide });
    const frame = () => [simple, many].forEach((o) => draw(m, o));
    const drawn = ['1falsem', '0falsem', '1truem', '0truem'];
    expect(during(frame)).toEqual([4, drawn]);
    expect(during(frame)).toEqual([0, drawn]);
    m.name = 'n';
    m.needsUpdate = true;
    expect(during(frame)).toEqual([4, drawn.map((d) => d.replace('m', 'n'))]);
  });

  it('a change to a one-sided see-through one is never taken for a pass', () => {
    const { draw, during } = fake();
    const m = new MeshBasicMaterial({ name: 'm', transparent: true });
    draw(m, simple);
    m.name = 'n';
    m.needsUpdate = true;
    expect(during(() => draw(m, simple))).toEqual([1, ['0falsen']]);
  });

  it('other lights: a lit one picked again, for each kind', () => {
    const { r, draw, during } = fake();
    const m = new MeshLambertMaterial({ name: 'm' });
    const frame = () => [simple, many].forEach((o) => draw(m, o));
    frame();
    r.lights = 2;
    expect(during(frame)).toEqual([2, ['0falsem2', '0truem2']]);
    expect(during(frame)).toEqual([0, ['0falsem2', '0truem2']]);
  });
});
