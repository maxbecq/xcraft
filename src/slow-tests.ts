/**
 * Whole AI games (a minute or more each): the push CI sets CI_FAST to skip them, and they run each night
 * (.github/workflows/nightly.yml) and locally.
 */
export const SLOW_OFF = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CI_FAST;
