import { DirectionalLight, HemisphereLight, InstancedBufferAttribute, OrthographicCamera, Scene, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { drawXray, gate } from './xray';
import { sendFirst } from './sendfirst';

it('only the items drawn are sent, none when none is, and those of a frame not drawn are replaced', () => {
  const a = new InstancedBufferAttribute(new Float32Array(900 * 16), 16);
  sendFirst(0, a, null);
  expect(a.version).toBe(0);
  sendFirst(12, a, null);
  sendFirst(3, a, null);
  expect([a.version, a.updateRanges]).toEqual([2, [{ start: 0, count: 48 }]]);
});

it("the silhouettes' draws see the scene's own lights: three picked every lit material's program again twice a frame without (680)", () => {
  const scene = new Scene();
  const lights = [new DirectionalLight(), new HemisphereLight()];
  const body = new Scene();
  scene.add(...lights, body);
  const camera = new OrthographicCamera();
  gate(body); // so there is something to draw
  const seen: number[] = [];
  const renderer = {
    info: { render: { frame: 9 } }, autoClear: true, setRenderTarget() {}, clear() {},
    getDrawingBufferSize: (v: { set(x: number, y: number): unknown }) => v.set(4, 4),
    render: () => void seen.push(lights.filter((l) => l.layers.test(camera.layers)).length),
  } as unknown as WebGLRenderer;
  drawXray(renderer, scene, camera);
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set([2]));
});
