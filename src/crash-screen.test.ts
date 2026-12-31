import { expect, it } from 'vitest';
import html from '../index.html?raw';

/** index.html's own first script, on a page of nothing: what its error screen says after `event`. */
function shown(event: object): string | undefined {
  let on = (_: object) => {};
  let said: string | undefined;
  const page = { getElementById: () => null, createElement: () => ({ style: {}, children: [{}, {}] }), body: { appendChild: (d: { children: { textContent?: string }[] }) => (said = d.children[1].textContent) } };
  const window = { addEventListener: (_: string, f: typeof on) => (on = f) };
  new Function('window', 'document', html.match(/<script>([\s\S]*?)<\/script>/)![1])(window, page);
  on({ target: window, ...event });
  return said;
}

// Backlog 741 (30/12): the interface's size set on a phone ended on the error screen.
it('a browser’s notice about resizing is no crash; every real error still is, with or without its trace', () => {
  expect(shown({ message: 'ResizeObserver loop completed with undelivered notifications.', error: null })).toBeUndefined();
  expect(shown({ message: 'ResizeObserver loop limit exceeded' })).toBeUndefined();
  expect(shown({ message: 'Uncaught Error: x', error: { stack: 'Error: x at y' } })).toBe('Error: x at y');
  expect(shown({ message: 'Script error.', error: null })).toBe('Script error.');
  // One thrown inside an observer's own callback carries its error.
  expect(shown({ message: 'ResizeObserver loop', error: { stack: 'TypeError at fitSheet' } })).toBe('TypeError at fitSheet');
  expect(shown({ target: { tagName: 'SCRIPT', src: 'a.js' } })).toMatch('a.js');
});
