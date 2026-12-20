import { Group, Mesh, MeshStandardMaterial, NoColorSpace, SRGBColorSpace, Texture } from 'three';
import { expect, it } from 'vitest';
import { fit, quick } from './gltf';

it('a model\'s picture is brought within the phone\'s size, its shape kept, and never made bigger', () => {
  expect(fit(4096, 4352, 1024)).toEqual([964, 1024]); // Thor's
  expect(fit(2048, 1024, 1024)).toEqual([1024, 512]);
  expect(fit(512, 512, 1024)).toEqual([512, 512]);
  expect(fit(4096, 1, 1024)).toEqual([1024, 1]);
});

it('a big colour picture is sent as plain bytes and read back in the shader; a small one, or a normal map, is left alone', () => {
  const tex = (w: number, h: number, srgb = true) => Object.assign(new Texture({ width: w, height: h }), { colorSpace: srgb ? SRGBColorSpace : NoColorSpace });
  const big = tex(2048, 2560), small = tex(1024, 1024), glow = tex(2048, 2048), normal = tex(2048, 2048, false);
  const scene = new Group().add(new Mesh(undefined, new MeshStandardMaterial({ map: big, emissiveMap: glow, normalMap: normal })), new Mesh(undefined, new MeshStandardMaterial({ map: small })));
  quick([scene]);
  expect([big, glow, small, normal].map((t) => (t as { isVideoTexture?: boolean }).isVideoTexture === true)).toEqual([true, true, false, false]);
});
