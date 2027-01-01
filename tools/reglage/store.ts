/**
 * Where the settings are kept between visits: the artifact's own database when the page is served with one, this
 * browser's storage always (at once, and when there is no database). One document a model; the later writing wins.
 */
import type { Edits } from './model';

type One = Edits[string];
interface Kept { layers: One; at: number }
interface Snap { id: string; data(): Record<string, unknown> | undefined }
interface Db { collection(p: string): { doc(id: string): { set(d: object): Promise<void> }; onSnapshot(f: (s: { docs: Snap[]; metadata: { fromCache: boolean } }) => void, e: (e: { code: string }) => void): void } }
const claude = () => (window as { claude?: { use(n: string): Promise<unknown> } }).claude;

const KEY = 'xcraft.reglage';
const local = {
  get: (): Record<string, Kept> => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Kept>) : {};
    } catch {
      return {};
    }
  },
  set: (v: Record<string, Kept>): boolean => {
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
let mine = local.get();
let db: Db | null = null;
let ready = false; // the database has answered in full: what it lacks may be written to it
/** `read`: kept where the vigie reads them, to put them in the game. */
let tell: (s: string, read?: boolean) => void = () => {};
/** One writing at a time a model, its latest settings. */
const busy = new Set<string>();
const late = new Set<string>();
async function send(type: string): Promise<void> {
  if (!db || !ready) return;
  if (busy.has(type)) return void late.add(type);
  busy.add(type);
  try {
    const { layers, at } = mine[type];
    await db.collection('reglages').doc(type).set({ layers, at });
    tell('Réglages enregistrés.', true);
  } catch (e) {
    tell(`Réglages gardés dans ce navigateur seulement (${(e as { code?: string }).code ?? 'écriture refusée'}) : la vigie ne les voit pas.`);
  } finally {
    busy.delete(type);
    if (late.delete(type)) void send(type);
  }
}

export const store = {
  async open(on: { edits: (type: string, e: One) => void; state: (s: string, read?: boolean) => void }): Promise<string> {
    tell = on.state;
    for (const [t, k] of Object.entries(mine)) if (k?.layers) on.edits(t, structuredClone(k.layers));
    tell('Réglages gardés dans ce navigateur.');
    void claude()?.use('db').then((d) => {
      if (!d) return;
      db = d as Db;
      db.collection('reglages').onSnapshot((s) => {
        const seen = new Map(s.docs.map((x) => [x.id, x.data() as unknown as Kept | undefined]));
        for (const [t, k] of seen) if (k?.layers && typeof k.at === 'number' && k.at > (mine[t]?.at ?? 0)) {
          mine[t] = structuredClone(k);
          on.edits(t, structuredClone(k.layers));
        }
        local.set(mine);
        if (s.metadata.fromCache || ready) return;
        ready = true;
        tell('Réglages enregistrés.', true);
        for (const [t, k] of Object.entries(mine)) if (k.at > (seen.get(t)?.at ?? 0)) void send(t);
      }, (e) => {
        db = null;
        tell(`Réglages gardés dans ce navigateur seulement (${e.code}) : la vigie ne les voit pas.`);
      });
    }).catch(() => {});
    try {
      return localStorage.getItem(`${KEY}.vue`) ?? '';
    } catch {
      return '';
    }
  },
  save(type: string, e: One): void {
    if (JSON.stringify(mine[type]?.layers ?? {}) === JSON.stringify(e)) return;
    mine[type] = { layers: structuredClone(e), at: Date.now() };
    if (!local.set(mine) && !db) tell('Ce navigateur ne garde rien : exportez vos réglages avant de partir.');
    void send(type);
  },
  view(type: string): void {
    try {
      localStorage.setItem(`${KEY}.vue`, type);
    } catch {
      // the page opens on its first model next time
    }
  },
  /** Offers the file to the reader; false where the page may not. */
  async download(filename: string, data: string): Promise<boolean> {
    if (!claude()) {
      Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: filename }).click();
      return true;
    }
    try {
      const d = (await claude()!.use('downloads')) as { save(f: { filename: string; data: string }): Promise<unknown> } | null;
      if (!d) return false;
      await d.save({ filename, data });
      return true;
    } catch {
      return false;
    }
  },
};
