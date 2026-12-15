import { encoder } from './wire';

/**
 * Proof of a seat's key for a challenge, without the key: each side proves it holds it on the other's challenge (`side`
 * keeps the two proofs apart), so neither a page squatting the code nor a stranger ever learns it.
 */
export async function proof(key: string, challenge: string, side: 'h' | 'g', guest: string): Promise<string> {
  // With the guest's own address at the introduction server: a proof passed on by a page in between is for another address.
  const d = await crypto.subtle.digest('SHA-256', encoder.encode(`xcraft-groupe:${side}:${key}:${challenge}:${guest}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A seat's key, given by the waiting room to that seat's page alone: only it may take the seat in the match. */
export function newKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => (b % 36).toString(36)).join('');
}
export const keyOk = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{12}$/.test(v);
const KEYS_KEY = (room: string) => `xcraft.groupe.${room}`;
/** The seats' keys kept for this tab's match page (by seat, '' for a seat without one): false when the browser refuses. */
export function keepKeys(room: string, keys: string[]): boolean {
  try {
    sessionStorage.setItem(KEYS_KEY(room), keys.join(','));
    return true;
  } catch {
    return false;
  }
}
/** The keys this tab's match was given (kept for it, or after `#k=`); the address is cleaned of them. */
export function takeKeys(room: string): string[] {
  let kept: string | null = null;
  try {
    kept = sessionStorage.getItem(KEYS_KEY(room));
  } catch {
    // in the address then
  }
  const hash = /^#k=([a-z0-9,]*)$/.exec(location.hash)?.[1];
  if (hash !== undefined) history.replaceState(null, '', location.pathname + location.search);
  // The address's own, when there is one: the latest launch's (an older one may still be kept, the new one not written).
  return (hash ?? kept ?? '').split(',');
}
