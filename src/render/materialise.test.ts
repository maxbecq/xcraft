import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderLib, type Intersection, type Material } from 'three';
import { cutHits, materialise } from './materialise';

const hit = (y: number) => ({ point: { y } }) as Intersection;

describe('a building materialising takes clicks only where it is built', () => {
  it('drops the hits above the marble front, keeps those under it, leaves earlier hits alone', () => {
    const hits = [hit(9), hit(0.5), hit(2.5), hit(1.2)];
    cutHits(hits, 1, 1.5, 0.3);
    expect(hits.map((h) => h.point.y)).toEqual([9, 0.5, 1.2]);
  });
  it('while only the skeleton stands, only the footing takes clicks', () => {
    const hits = [hit(0.2), hit(1.8)];
    cutHits(hits, 0, -1e3, 0.25);
    expect(hits.map((h) => h.point.y)).toEqual([0.2]);
  });
});

it('an unlit glow is cut at the front too, without the normal its shader has not (the Pylône sanglant, 0.9.309)', () => {
  const [stone, glow] = [new Mesh(new BoxGeometry(), new MeshStandardMaterial()), new Mesh(new BoxGeometry(), new MeshBasicMaterial())];
  const body = new Group().add(stone, glow);
  materialise(body, new Group().add(body));
  const built = (m: Mesh, lib: { vertexShader: string; fragmentShader: string }) => {
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    (m.material as Material).onBeforeCompile(sh as never, undefined as never);
    return sh.vertexShader + sh.fragmentShader;
  };
  expect(built(stone, ShaderLib.standard)).toContain('objectNormal');
  expect(built(glow, ShaderLib.basic)).not.toContain('objectNormal');
  expect(built(glow, ShaderLib.basic)).toContain('if (vMatW.y > uFront) discard;');
});
