import { describe, expect, it, vi } from "vitest";

// hud-card.ts listens for keys as it loads: a bare window is enough.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { keyboardFocus } = await import("./hud");

describe("Tab in a mixed selection", () => {
  it("is left to the keyboard focus on a HUD control, not to a control clicked or to the page", () => {
    class El {
      constructor(private visible: boolean) {}
      matches = (q: string) => q === ":focus-visible" && this.visible;
    }
    const body = new El(true);
    vi.stubGlobal("HTMLElement", El);
    vi.stubGlobal("document", { body });
    expect(keyboardFocus(new El(true) as never)).toBe(true); // a god's portrait reached by Tab
    expect(keyboardFocus(new El(false) as never)).toBe(false); // a button just clicked
    expect(keyboardFocus(body as never)).toBe(false);
    expect(keyboardFocus(null)).toBe(false);
    vi.unstubAllGlobals();
  });
});
