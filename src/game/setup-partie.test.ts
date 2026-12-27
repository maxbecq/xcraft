import { describe, expect, it, vi } from "vitest";

describe("the setup screen", () => {
  it("has no empty « Partie » frame on a computer (Bac à sable), and keeps it on a phone and to watch", async () => {
    let compact = false;
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return compact;
      },
      addEventListener: () => {},
    }));
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("location", {
      search: "",
      hash: "",
      href: "http://x/",
      pathname: "/",
    });
    // The map cards' thumbnails draw on a canvas: a stand-in that takes anything.
    const any: unknown = new Proxy(() => any, {
      get: (_, k) => (k === "toDataURL" ? () => "" : any),
      apply: () => any,
    });
    vi.stubGlobal(
      "document",
      new Proxy(
        {},
        {
          get: (_, k) =>
            k === "createElement"
              ? () => ({ getContext: () => any, toDataURL: () => "" })
              : any,
        },
      ),
    );
    const { showSetup } = await import("./menus");
    const menu = {
      className: "",
      innerHTML: "",
      querySelector: () => null,
    } as unknown as HTMLElement;
    const s = {
      map: "x",
      speed: 1,
      sides: [0, 1, 2, 3].map((i) => ({
        control: i ? "normal" : "you",
        faction: "humains",
        team: i,
      })),
    };
    showSetup(menu, s as never, "map", true);
    expect(menu.innerHTML).toContain("Options du bac à sable");
    expect(menu.innerHTML).not.toContain("<legend>Partie</legend>");
    // Adrien 26/12: « Aucun » among the inert enemies' camps, for the Bac à sable alone.
    expect(menu.innerHTML).toContain('value="aucun"');
    showSetup(menu, s as never, "players", false);
    expect(menu.innerHTML).not.toContain('value="aucun"');
    compact = true;
    showSetup(menu, s as never, "players", true);
    expect(menu.innerHTML).toContain("<legend>Partie</legend>");
    vi.unstubAllGlobals();
  });
});
