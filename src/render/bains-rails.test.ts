import { expect, it } from 'vitest';
import { joinRails } from './bains';

type Rails = Parameters<typeof joinRails>[0];

it('two stairs’ parapets crossing at their feet stop where they cross, with one post', () => {
  const rails: Rails = [
    { a: [0, 0, 0.5], b: [4, 1.2, 0.5], posts: true },
    { a: [0.6, 0, 0], b: [0.6, 1.2, 4], posts: true },
  ];
  joinRails(rails);
  expect(rails[0].a[0]).toBeCloseTo(0.6);
  expect(rails[0].a[2]).toBeCloseTo(0.5);
  expect(rails[1].a).toEqual(rails[0].a);
  expect(rails[0].a[1]).toBeCloseTo(0.165);
  expect([rails[0].ends, rails[1].ends]).toEqual([undefined, [false, true]]);
});

it('leaves the two parapets of one stair, and those crossing halfway up, as they are', () => {
  const rails: Rails = [
    { a: [0, 0, 0], b: [4, 1.2, 0], posts: true },
    { a: [0, 0, 3], b: [4, 1.2, 3], posts: true },
    { a: [2, 0, -2], b: [2, 1.2, 2], posts: true },
  ];
  const before = structuredClone(rails);
  joinRails(rails);
  expect(rails).toEqual(before);
});
