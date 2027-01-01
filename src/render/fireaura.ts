import { AdditiveBlending, CanvasTexture, NormalBlending, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, type Scene, Sprite, SpriteMaterial, SRGBColorSpace, type Texture, TextureLoader, type Vector3 } from 'three';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';

/** The flipbook of drawn flame (xcraft-revues/dieux/elementaire-feu: a 4×4 sheet on black, for additive). */
const SHEET = 4;
const FRAMES = SHEET * SHEET;
const FPS = 18;
/** Tongues of flame round the body: where round it (turns), how far out (body radii), how tall (body heights). */
const TONGUES: [turn: number, out: number, tall: number][] = [
  [0.1, 0.45, 1.0],
  [0.55, 0.5, 0.85],
];

/**
 * A damaged building's flames in its side's colour (the user 29/12: « Mettre les feux Isdaris en bleu, les feux Dieux en
 * vert »): the same drawn flames (tools/fx-flammes-teintes.py), laid over what is behind them and not added to it, as
 * light added to white marble stays white. `disc`: the glow at their foot, from its heart outwards.
 */
export type FireTint = 'bleu' | 'vert';
const DISC = {
  orange: ['255,220,120', '255,130,40', '220,50,10', '160,20,0'],
  bleu: ['120,215,255', '0,140,250', '0,155,225', '0,160,200'],
  vert: ['170,255,150', '50,225,60', '10,150,40', '0,90,20'],
};

type Aura = { disc: Mesh; tongues: Sprite[]; phase: number; seen: boolean; lift: number };

/** A soft disc of light, yellow at its heart, red-orange out to nothing (or a tint's): the glow on the ground under it. */
function discTexture([heart, near, far, end]: string[]): CanvasTexture {
  const [c, ctx] = canvas2d(128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${heart},1)`);
  g.addColorStop(0.3, `rgba(${near},0.75)`);
  g.addColorStop(0.65, `rgba(${far},0.3)`);
  g.addColorStop(1, `rgba(${end},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new KeptTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * The fire Élémentaire's aura (mock-up, the user 05/12, after a reference): a red-orange disc of light on the ground
 * under it, breathing, and tongues of drawn flame licking up round its body, the flipbook looping, each at its own
 * pace. Its body's glow is its own material's (models.ts ETHER_FLOW); its embers are particles (effects.ts). Two
 * tongues and the disc: three draws an Élémentaire (one tongue at a lower particle density).
 */
export class FireAuras {
  private readonly auras = new Map<number, Aura>();
  private readonly sheets = new Map<string, Texture>();
  private readonly discs = new Map<string, Texture>();
  private readonly discGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  constructor(
    private readonly fx: Scene,
    private readonly ground: Scene,
  ) {}

  private sheet(tint?: FireTint): Texture {
    const name = tint ? `fx-flammes-${tint}.webp` : 'fx-flammes.jpg';
    let t = this.sheets.get(name);
    if (!t) {
      this.sheets.set(name, (t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}`, tint ? undefined : (map) => this.send(map))));
      t.colorSpace = SRGBColorSpace; // at once: a flame lit before it has loaded copies it
    }
    return t;
  }

  /** The orange flames sent to the graphics chip as soon as they are loaded, and kept there: each tongue draws a clone, and
   * with the last one gone they were sent again, 10 ms, at the next fire (730). A sprite that shows nothing, drawn once. */
  private send(map: Texture): void {
    const s = new Sprite(new SpriteMaterial({ map, opacity: 0, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
    s.frustumCulled = false;
    s.userData.noPick = true;
    s.onAfterRender = (renderer) => {
      if (!(renderer.properties.get(map) as { __webglTexture?: unknown }).__webglTexture) return; // not sent by that draw
      s.removeFromParent();
      s.material.dispose();
    };
    this.fx.add(s);
  }

  /**
   * For the warm-up (render/prewarm.ts): a tongue of flame, whose program the first fire in play compiled (a burning
   * heap's). No fog: the effects' layer it is drawn in has none, so its program is the same.
   */
  sample(): Object3D {
    const s = new Sprite(new SpriteMaterial({ map: this.sheet(), blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
    // In the effects' scene, as the flames are: it has no lights, and a program compiled with the world's (in the
    // warm-up's scene) was not the one the flames take; the first fire of a match compiled theirs (render/prewarm.ts).
    // Left shown there (compiling skips what is hidden), so nothing to see.
    s.material.opacity = 0;
    Object.assign(s.userData, { keep: true, noPick: true, ownScene: true });
    this.fx.add(s);
    return s;
  }

  /**
   * A fire Élémentaire this frame: its body as drawn (world, render/units.ts body: its float's lean, bob and bank in
   * it), the ground's height under it, the way it faces, its height and radius (world units). `hidden`: its tongues
   * drawn in the world's scene, tested against its depth, so a body in front hides them (the Minotaure Roi's axe:
   * Adrien 22/12, 524, « la flamme sur la hache se voit par transparence au travers du corps »).
   */
  step(id: number, body: Vector3, ground: number, heading: number, height: number, radius: number, density: number, hidden = false, tint?: FireTint): void {
    let a = this.auras.get(id);
    if (!a) {
      const sheet = this.sheet(tint), kind = tint ?? 'orange', blending = tint ? NormalBlending : AdditiveBlending;
      if (!this.discs.has(kind)) this.discs.set(kind, discTexture(DISC[kind]));
      const disc = new Mesh(this.discGeo, new MeshBasicMaterial({ map: this.discs.get(kind), blending, depthWrite: false, transparent: true, toneMapped: false }));
      disc.renderOrder = 2;
      this.ground.add(disc);
      const { source } = sheet, { version } = source;
      const tongues = TONGUES.slice(0, density < 1 ? 1 : TONGUES.length).map(() => {
        const map = sheet.clone();
        source.version = version; // a clone marks the picture they share as changed: each tongue sent it again, 10 ms (730)
        map.repeat.set(1 / SHEET, 1 / SHEET);
        // No depth test, as the particles: the effects' layer has no depth of the world's to test against.
        const s = new Sprite(new SpriteMaterial({ map, blending, depthWrite: false, depthTest: hidden, transparent: true, toneMapped: false }));
        s.center.set(0.5, 0.08); // the flame's foot at the bottom of its cell
        s.renderOrder = 3;
        (hidden ? this.ground : this.fx).add(s);
        return s;
      });
      a = { disc, tongues, phase: Math.random() * 10, seen: true, lift: body.y - ground };
      this.auras.set(id, a);
    }
    a.seen = true;
    const t = performance.now() / 1000 + a.phase;
    const breath = 1 + 0.08 * Math.sin(t * 2.2) + 0.04 * Math.sin(t * 6.3);
    // Under its body, wherever its float carries it; its tongues rise with its bob and turn with it.
    a.disc.position.set(body.x, ground + 0.04, body.z);
    const foot = body.y - a.lift;
    a.disc.scale.setScalar(radius * 5.5 * breath);
    (a.disc.material as MeshBasicMaterial).opacity = 0.75 * breath;
    a.tongues.forEach((s, i) => {
      const [turn, out, tall] = TONGUES[i];
      // Each tongue loops the sheet at its own offset and drifts round the body slowly.
      const frame = Math.floor(t * FPS + i * 7) % FRAMES;
      const m = s.material as SpriteMaterial;
      m.map!.offset.set((frame % SHEET) / SHEET, 1 - (Math.floor(frame / SHEET) + 1) / SHEET);
      const ang = (turn + t * 0.05) * Math.PI * 2 - heading;
      s.position.set(body.x + Math.cos(ang) * radius * out, foot + height * 0.05, body.z + Math.sin(ang) * radius * out);
      s.scale.set(height * tall * 0.6, height * tall, 1);
    });
  }

  /** After the frame's Élémentaires: those not seen (gone, hidden, dead, turned to another form) lose their aura. */
  sweep(): void {
    for (const [id, a] of this.auras) {
      if (a.seen) {
        a.seen = false;
        continue;
      }
      this.ground.remove(a.disc);
      (a.disc.material as MeshBasicMaterial).dispose();
      for (const s of a.tongues) {
        s.removeFromParent();
        s.material.map!.dispose();
        s.material.dispose();
      }
      this.auras.delete(id);
    }
  }
}
