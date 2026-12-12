/**
 * Text chat between players online (docs/reseau-multi.md): its own message on the channel, `{ say, to, from? }`, read
 * before the lockstep's and never handed to it, so it is in no order, no fingerprint and no replay. `to`: everybody, or
 * the sender's allies only (a group game's host passes it on to them alone). `from`: the sender's seat, set by a group
 * game's host when it passes a guest's message on (a guest's own word on it is never taken).
 *
 * Plain text only, shown with textContent: what comes is cleaned and cut here, then checked again on every page.
 */
export const CHAT_MAX = 120;
export type ChatTo = 'all' | 'team';
export type ChatWire = { say: string; to: ChatTo; from?: number };

/**
 * The text as it may be shown, or null (not text, or nothing left): control characters (line breaks, escapes) and
 * the marks that turn text around (a name made to read backwards) become spaces, runs of spaces one, and it is cut to
 * CHAT_MAX characters (never inside one outside the basic plane).
 */
export function cleanChat(v: unknown): string | null {
  // Far longer than anything typed in the box: refused before any work.
  if (typeof v !== 'string' || v.length > CHAT_MAX * 8) return null;
  // Format characters (the marks turning text around, invisible spaces) out, but for the joiner emoji are made with;
  // so are the fillers that draw nothing (Hangul's, the blank Braille cell).
  const text = v.replace(/(?!\u200d)[\p{Cc}\p{Cf}\u2028\u2029\u115f\u1160\u2800\u3164\uffa0]/gu, ' ').replace(/\s+/g, ' ').trim();
  const cut = Array.from(text).slice(0, CHAT_MAX).join('').trim();
  // Nothing that draws on its own (marks alone, variation selectors, blank Khmer vowels): no line.
  return /[^\p{M}\p{Cf}\s\u034f\u17b4\u17b5]/u.test(cut) ? cut : null;
}

/** A chat message off the wire, checked for shape: its text cleaned, or null. `seats`: a sender's seat is checked when given. */
export function readChat(m: Record<string, unknown>, seats = 0): { text: string; to: ChatTo; from?: number } | null {
  if (m.to !== 'all' && m.to !== 'team') return null;
  if (m.from !== undefined && !(Number.isSafeInteger(m.from) && (m.from as number) >= 0 && (m.from as number) < seats)) return null;
  // One kind per message: a chat line carrying anything else is no chat line.
  if (Object.keys(m).some((k) => k !== 'say' && k !== 'to' && k !== 'from')) return null;
  const text = cleanChat(m.say);
  return text ? { text, to: m.to, from: m.from as number | undefined } : null;
}

/**
 * The flood guard: a few lines in a row, then one every `every` ms. The sender's page holds itself to SEND; each
 * receiving end to the looser HEAR (a little lag bunches honest lines together), what is over it is dropped unseen.
 */
export const CHAT_SEND = { burst: 3, every: 2000 };
export const CHAT_HEAR = { burst: 5, every: 1500 };
export class ChatRate {
  private tokens: number;
  private at = -Infinity;
  constructor(private readonly rule: { burst: number; every: number } = CHAT_SEND) {
    this.tokens = rule.burst;
  }
  /** One line now: true if it may go (and it is counted). */
  take(now: number): boolean {
    if (this.at !== -Infinity) this.tokens = Math.min(this.rule.burst, this.tokens + (now - this.at) / this.rule.every);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
  /** The last line taken did not go after all. */
  giveBack(): void {
    this.tokens = Math.min(this.rule.burst, this.tokens + 1);
  }
}

/** Whether `seat` reads a line `from` sent `to` (its allies: the seats of its own team, `teams` by seat). */
export function chatReaches(seat: number, from: number, to: ChatTo, teams: readonly number[]): boolean {
  return seat !== from && (to === 'all' || (teams[seat] !== undefined && teams[seat] === teams[from]));
}

/** A line typed in the box, read as a command or as a message. */
export type ChatCommand =
  | { kind: 'say'; text: string; to?: ChatTo } // `to` set: for this line only
  | { kind: 'mode'; to: ChatTo } // the default recipients from now on
  | { kind: 'help' }
  | { kind: 'unknown'; word: string };

/** The commands, as the help lists them. */
export const CHAT_HELP = [
  '/a (ou /allies) texte : alliés seulement',
  '/all (ou /tous) texte : à tous',
  '/a ou /all seul : change le mode par défaut',
  '/help (ou /) : cette liste',
];

/** A line starting with `/` is a command; anything else, or `//…` (the first slash dropped), is a message. */
export function parseChat(raw: string): ChatCommand {
  const line = raw.trim();
  if (line[0] !== '/') return { kind: 'say', text: line };
  if (line[1] === '/') return { kind: 'say', text: line.slice(1) };
  const [word, ...rest] = line.slice(1).split(/\s+/);
  const text = rest.join(' ');
  const w = word.toLowerCase();
  if (w === '' || w === 'help' || w === 'aide' || w === '?') return { kind: 'help' };
  const to: ChatTo | undefined = ['a', 'allies', 'alliés', 'team'].includes(w) ? 'team' : ['all', 'tous', 'everyone'].includes(w) ? 'all' : undefined;
  if (!to) return { kind: 'unknown', word: w };
  return text ? { kind: 'say', text, to } : { kind: 'mode', to };
}
