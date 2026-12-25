import { expect, it, vi } from 'vitest';

vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });

/** A sheet of a name `wide` px on a line of 200, its figures ending at `bottom` px in a panel of 140. */
function sheet(wide: number, bottom: number, mobile = false) {
  const on = new Set<string>();
  const name = { scrollWidth: wide, clientWidth: 200 };
  const figures = { getBoundingClientRect: () => ({ bottom }) };
  const details = {
    classList: { remove: (...c: string[]) => c.forEach((x) => on.delete(x)), toggle: (c: string, v: boolean) => (v ? on.add(c) : on.delete(c)) },
    querySelector: (s: string) => (s === '.name' ? name : figures),
    parentElement: { getBoundingClientRect: () => ({ bottom: 140 }), scrollHeight: bottom, clientHeight: 140 },
  };
  return { h: { mobile, details } as never, on };
}

it('lays out closer only the sheet that does not fit; a phone’s with a pixel to spare for rounding', async () => {
  const { fitSheet } = await import('./hud-panel');
  const classes = (...a: Parameters<typeof sheet>) => {
    const { h, on } = sheet(...a);
    fitSheet(h);
    return [...on];
  };
  expect(classes(200, 140)).toEqual([]);
  expect(classes(201, 140)).toEqual(['longname']);
  expect(classes(200, 141)).toEqual(['tall']);
  expect(classes(201, 141, true)).toEqual([]);
  expect(classes(202, 142, true)).toEqual(['longname', 'tall']);
});
