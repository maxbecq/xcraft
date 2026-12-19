/**
 * Whether an AI kept to its written strategy (src/ai/strategy.ts): its gods' order, its army's mix, its first research,
 * its natural and its first wave, each seen in the game and set against the strategy. A reading aid like the rest of
 * the analysis: the AI bends its army to what its scouts see and defends first, so a check is met within a margin.
 */
import { type BuildingDef, DEFS, FACTIONS, type UnitDef, type UpgradeDef } from '../data';
import { EXPAND_MINUTE, FORMS, STRATEGIES, type Strategy } from '../ai/strategy';
import { FP, GAME_SPEED, TICK_RATE, ticks } from '../sim/fixed';
import type { World } from '../sim/world';

/** Margins: a god or the natural this many minutes late, the army's mix under this share, a wave this many units. */
export const PLAN = { late: 3, early: 1, armyShare: 0.6, waveUnits: 6, homeRadius: 15 };

export interface PlanCheck {
  label: string;
  expected: string;
  seen: string;
  ok: boolean;
}

export interface PlanReport {
  player: number;
  strategy: string;
  name: string;
  checks: PlanCheck[];
}

// The game's clock, as the AI reads its strategy's minutes (w.tick / ticks(60)): GAME_SPEED faster than the ticks' own.
const clock = (tick: number) => {
  const s = Math.floor((tick * GAME_SPEED) / TICK_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const minute = (m: number) => ticks(m * 60);

/** One player's game, as the strategy checks need it. */
class Seen {
  made = new Map<string, number>();
  gods = new Map<string, number>();
  research = new Map<string, number>();
  /** Researches done in order, extensions apart (built onto a building, not studied). */
  order: [string, number][] = [];
  expandAt: number | undefined;
  waveAt: number | undefined;
  hqs = -1;
}

export class PlanWatch {
  private seen: Seen[];
  private known = new Set<number>();
  private plans: (Strategy | undefined)[];

  /** `strategies`: each player's strategy id (from the AI, or the replay); none for a player not checked. */
  constructor(private world: World, strategies: (string | null | undefined)[]) {
    this.plans = world.players.map((p, i) => STRATEGIES[p.faction]?.find((s) => s.id === strategies[i]));
    this.seen = world.players.map(() => new Seen());
    // The units a side starts with are not made.
    for (const e of world.entities.values()) this.known.add(e.id);
  }

  /** Once a second. */
  observe(): void {
    const w = this.world;
    const homes = this.seen.map(() => [] as { x: number; y: number }[]);
    const far = this.seen.map(() => 0);
    for (const e of w.entities.values()) {
      if (e.owner < 0 || !this.plans[e.owner]) continue;
      if (e.def.kind === 'building') homes[e.owner].push(e);
    }
    const hqs = this.seen.map(() => 0);
    for (const e of w.entities.values()) {
      const p = e.owner;
      if (p < 0 || !this.plans[p]) continue;
      const s = this.seen[p];
      const f = FACTIONS[w.players[p].faction];
      if (e.def.kind === 'building' && (e.type === f.hq || e.type === f.outpost || (DEFS[f.hq] as BuildingDef).morphs?.includes(e.type))) hqs[p]++;
      if (e.def.kind !== 'unit') continue;
      const d = e.def as UnitDef;
      if (!this.known.has(e.id)) {
        this.known.add(e.id);
        if (f.gods?.includes(e.type)) {
          if (!s.gods.has(e.type)) s.gods.set(e.type, w.tick);
        } else if (!d.worker) s.made.set(e.type, (s.made.get(e.type) ?? 0) + 1);
      }
      if (!d.worker && !f.gods?.includes(e.type) && w.fightsWith(e) && !homes[p].some((b) => Math.hypot(b.x - e.x, b.y - e.y) < PLAN.homeRadius * FP)) far[p]++;
    }
    for (let p = 0; p < this.seen.length; p++) {
      const plan = this.plans[p];
      if (!plan) continue;
      const s = this.seen[p];
      if (s.hqs < 0) s.hqs = hqs[p];
      else if (hqs[p] > s.hqs && s.expandAt === undefined) s.expandAt = w.tick;
      if (far[p] >= PLAN.waveUnits && s.waveAt === undefined) s.waveAt = w.tick;
      const pl = w.players[p];
      for (const [id, def] of Object.entries(DEFS)) {
        if (def.kind !== 'upgrade' || def.faction !== pl.faction || s.research.has(id)) continue;
        const u = def as UpgradeDef;
        const done = u.host ? [...w.entities.values()].some((b) => b.owner === p && b.exts.includes(id)) : (pl.upgrades[u.line] ?? 0) >= u.level;
        if (!done) continue;
        s.research.set(id, w.tick);
        if (!u.host) s.order.push([id, w.tick]);
      }
    }
  }

  /** The checks, for each player with a strategy, over the time it played (`ends`: when each stopped, beaten or gone). */
  report(ends: (number | undefined)[] = []): PlanReport[] {
    const w = this.world;
    const out: PlanReport[] = [];
    for (let p = 0; p < this.plans.length; p++) {
      const plan = this.plans[p];
      if (!plan) continue;
      const s = this.seen[p];
      const end = ends[p] ?? w.tick;
      const f = FACTIONS[w.players[p].faction];
      const checks: PlanCheck[] = [];
      const name = (t: string) => DEFS[t]?.name ?? t;
      // Gods: each one due by the game's end, come at most `late` minutes after its minute.
      if (f.gods && plan.gods) {
        const due = plan.gods.filter(([, m]) => end >= minute(m + PLAN.late));
        const missed = due.filter(([g, m]) => (s.gods.get(g) ?? Infinity) > minute(m + PLAN.late));
        if (due.length) checks.push({ label: 'Dieux', expected: due.map(([g, m]) => `${name(g)} ${m}:00`).join(', '), seen: due.map(([g]) => `${name(g)} ${s.gods.has(g) ? clock(s.gods.get(g)!) : 'jamais'}`).join(', '), ok: missed.length * 4 <= due.length });
      }
      // Army: the strategy's units (their later ones and forms too) a share of the units made at least.
      if (plan.army) {
        const wanted = new Set(Object.keys({ ...plan.army, ...plan.later }).flatMap((t) => [t, ...(FORMS[t] ?? [])]));
        const total = [...s.made.values()].reduce((a, b) => a + b, 0);
        const ours = [...s.made].filter(([t]) => wanted.has(t)).reduce((a, [, n]) => a + n, 0);
        if (total >= 10) {
          const top = [...s.made].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${name(t)} ${n}`).join(', ');
          checks.push({ label: 'Armée', expected: Object.keys(plan.army).map(name).join(', '), seen: `${Math.round((100 * ours) / total)} % d’unités de la stratégie (${top})`, ok: ours >= PLAN.armyShare * total });
        }
      }
      // Research: two of the first three done from the strategy's list (the AI takes the list in order, as each
      // building is free: a cheap one further down may come first).
      // The researches that unlock the strategy's units are its own too (the Z Socle du Quadripode).
      if (plan.research?.length && s.order.length >= Math.min(3, plan.research.length)) {
        const units = Object.keys({ ...plan.army, ...plan.later }).map((t) => DEFS[t] as UnitDef | undefined);
        const ours = new Set([...plan.research, ...units.flatMap((d) => Object.keys(d?.requires ?? {}).filter((r) => DEFS[r]?.kind === 'upgrade'))]);
        const first = s.order.slice(0, 3);
        checks.push({ label: 'Recherches', expected: plan.research.map(name).join(', '), seen: first.map(([t, at]) => `${name(t)} ${clock(at)}`).join(', '), ok: first.filter(([t]) => ours.has(t)).length >= Math.min(2, first.length) });
      }
      // The natural: by its minute plus the margin.
      const expand = plan.expandMinute ?? EXPAND_MINUTE;
      if (end >= minute(expand + PLAN.late)) checks.push({ label: 'Expansion', expected: `vers ${expand}:00`, seen: s.expandAt !== undefined ? clock(s.expandAt) : 'jamais', ok: s.expandAt !== undefined && s.expandAt <= minute(expand + PLAN.late) });
      // The first wave: not before its minute (a minute's margin), and out by its minute plus the margin.
      if (plan.attackMinute && end >= minute(plan.attackMinute + PLAN.late)) {
        const at = s.waveAt;
        checks.push({ label: 'Première vague', expected: `vers ${plan.attackMinute}:00`, seen: at !== undefined ? clock(at) : 'jamais', ok: at !== undefined && at >= minute(plan.attackMinute - PLAN.early) && at <= minute(plan.attackMinute + PLAN.late) });
      }
      out.push({ player: p, strategy: plan.id, name: plan.name, checks });
    }
    return out;
  }
}
