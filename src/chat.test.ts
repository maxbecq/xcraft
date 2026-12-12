import { describe, expect, it } from 'vitest';
import { CHAT_HEAR, CHAT_MAX, CHAT_SEND, ChatRate, chatReaches, cleanChat, parseChat, readChat } from './chat';
import { lobbyOk } from './net';
import { groupLobbyOk } from './netmulti';
import { chatLine } from './game/chatbox';

/** A stand-in for the page's elements: text set as text only; any HTML set fails the test. */
function fakeDoc() {
  const made: { tag: string; text: string; children: unknown[] }[] = [];
  const doc = {
    createElement(tag: string) {
      const el = {
        tag,
        className: '',
        style: {} as Record<string, string>,
        children: [] as unknown[],
        text: '',
        set textContent(v: string) {
          el.text = v;
        },
        set innerHTML(_v: string) {
          throw new Error('chat text set as HTML');
        },
        append(...c: unknown[]) {
          el.children.push(...c);
        },
      };
      made.push(el);
      return el as unknown as HTMLElement;
    },
  };
  return { doc, made };
}

describe('chat (chat 01/12)', () => {
  it('shows a line as plain text: markup and a name are never read as HTML', () => {
    const { doc, made } = fakeDoc();
    const el = chatLine(doc, { name: '<i>Joueur</i>', color: '#ff0000', text: '<img src=x onerror=alert(1)>', to: 'team' }) as unknown as { children: { text: string }[] };
    expect(el.children.map((c) => c.text)).toEqual(['[Alliés] ', '<i>Joueur</i> : ', '<img src=x onerror=alert(1)>']);
    expect(made.every((m) => m.tag === 'div' || m.tag === 'span')).toBe(true);
  });

  it('cleans a line: controls and reversing marks out, spaces run together, cut to the limit, never in a character', () => {
    expect(cleanChat('  a\n\tb\u0000c  ')).toBe('a b c');
    expect(cleanChat('abc‮def⁦')).toBe('abc def');
    expect(cleanChat('\u200b\u2060\ufeff')).toBeNull(); // invisible only: nothing to show (Fable 01/12)
    expect(cleanChat('\u3164\u115f\u1160\uffa0\u2800')).toBeNull(); // fillers that draw nothing (Fable 01/12)
    expect(cleanChat('\u0301\ufe0f\u034f\u17b4')).toBeNull(); // marks alone draw nothing either (Fable 01/12)
    expect(cleanChat('é❤\ufe0f')).toBe('é❤\ufe0f');
    expect(cleanChat('👨\u200d👩')).toBe('👨\u200d👩'); // the emoji joiner stays
    expect(cleanChat('<b>&amp;</b>')).toBe('<b>&amp;</b>'); // kept as typed: shown as text
    expect(cleanChat('x'.repeat(500))).toHaveLength(CHAT_MAX);
    const emoji = '😀'.repeat(200);
    expect(Array.from(cleanChat(emoji)!)).toHaveLength(CHAT_MAX);
    expect(cleanChat(emoji)!.endsWith('😀')).toBe(true);
    for (const v of ['', '   ', '\n', 'x'.repeat(CHAT_MAX * 8 + 1), 12, null, ['a'], { a: 1 }]) expect(cleanChat(v)).toBeNull();
  });

  it('reads a line off the wire only whole: its kind alone, a destination, a sender within the seats', () => {
    expect(readChat({ say: 'hi', to: 'all' })).toEqual({ text: 'hi', to: 'all', from: undefined });
    expect(readChat({ say: 'hi', to: 'team', from: 2 }, 3)).toEqual({ text: 'hi', to: 'team', from: 2 });
    for (const m of [{ say: 'hi' }, { say: 'hi', to: 'enemies' }, { say: 'hi', to: 'all', from: 3 }, { say: 'hi', to: 'all', from: 1.5 }, { say: 'hi', to: 'all', t: 5 }, { say: 'hi', to: 'all', from: 0 }])
      expect(readChat(m as Record<string, unknown>, (m as { from?: number }).from === 0 ? 0 : 3)).toBeNull();
  });

  it('holds lines to a few in a row, then one every so often', () => {
    const r = new ChatRate(CHAT_SEND);
    expect([0, 10, 20, 30].map((t) => r.take(t))).toEqual([true, true, true, false]);
    expect(r.take(30 + CHAT_SEND.every)).toBe(true);
    expect(r.take(40 + CHAT_SEND.every)).toBe(false);
    r.giveBack(); // a line that did not go counts for nothing (Fable 01/12)
    expect(r.take(50 + CHAT_SEND.every)).toBe(true);
    // The receiving end is looser than the sending one: an honest page is never cut short by it.
    expect(CHAT_HEAR.burst).toBeGreaterThan(CHAT_SEND.burst);
    expect(CHAT_HEAR.every).toBeLessThan(CHAT_SEND.every);
  });

  it('a line to allies reaches the sender’s own team only, never the sender', () => {
    const teams = [0, 0, 1, 1];
    expect([0, 1, 2, 3].filter((s) => chatReaches(s, 0, 'team', teams))).toEqual([1]);
    expect([0, 1, 2, 3].filter((s) => chatReaches(s, 2, 'all', teams))).toEqual([0, 1, 3]);
    expect(chatReaches(1, 0, 'team', [])).toBe(false); // teams unknown: allies reach nobody
  });

  it('waiting rooms take a chat line only alone, to everybody', () => {
    expect(lobbyOk({ say: 'salut', to: 'all' })).toBe(true);
    expect(lobbyOk({ say: 'salut', to: 'team' })).toBe(false);
    expect(lobbyOk({ say: 'salut', to: 'all', from: 0 })).toBe(false);
    expect(groupLobbyOk({ say: 'salut', to: 'all', from: 2 })).toBe(true);
    expect(groupLobbyOk({ say: 'salut', to: 'all', setup: {} })).toBe(false);
    expect(groupLobbyOk({ say: '<b>', to: 'team' })).toBe(false);
  });
});

describe('chat commands', () => {
  it('reads recipients, mode changes, help and plain lines', () => {
    expect(parseChat('bonjour')).toEqual({ kind: 'say', text: 'bonjour' });
    expect(parseChat('/a on attaque')).toEqual({ kind: 'say', text: 'on attaque', to: 'team' });
    expect(parseChat('/TOUS salut  à tous')).toEqual({ kind: 'say', text: 'salut à tous', to: 'all' });
    expect(parseChat('/allies')).toEqual({ kind: 'mode', to: 'team' });
    expect(parseChat('/all')).toEqual({ kind: 'mode', to: 'all' });
    expect(parseChat('/')).toEqual({ kind: 'help' });
    expect(parseChat('/help')).toEqual({ kind: 'help' });
    expect(parseChat('/zzz x')).toEqual({ kind: 'unknown', word: 'zzz' });
    expect(parseChat('//a')).toEqual({ kind: 'say', text: '/a' });
  });
});
