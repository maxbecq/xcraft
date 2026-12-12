import { uiScale } from '../access';
import { CHAT_HELP, CHAT_MAX, CHAT_SEND, ChatRate, cleanChat, parseChat, type ChatTo } from '../chat';

/** One chat line to show: who (in its colour), to whom, what. */
export interface ChatLine {
  name: string;
  color: string;
  text: string;
  to: ChatTo;
}

/** A seat's colour (TEAM_COLORS) as CSS. */
export const cssColor = (c: number | undefined) => `#${(c ?? 0xffffff).toString(16).padStart(6, '0')}`;

/** A line as an element: every word of it (the name too) as plain text, never read as HTML. */
export function chatLine(doc: Pick<Document, 'createElement'>, line: ChatLine): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'chat-line';
  if (line.to === 'team') {
    const to = doc.createElement('span');
    to.className = 'chat-to';
    to.textContent = '[Alliés] ';
    el.append(to);
  }
  const who = doc.createElement('span');
  who.className = 'chat-who';
  who.style.color = line.color;
  who.textContent = `${line.name} : `;
  const text = doc.createElement('span');
  text.className = 'chat-text';
  text.textContent = line.text;
  el.append(who, text);
  return el;
}

/** Alt+M, whatever the keyboard. */
// By what it types, never by where the key sits: on a Mac, Option+M types « µ », and Option on another key types its own sign.
const historyKey = (e: KeyboardEvent) => e.altKey && !e.ctrlKey && !e.metaKey && (e.key.toLowerCase() === 'm' || e.key === 'µ');

/** How long a line stays over the minimap; lines kept for the history. */
const SHOWN_MS = 8000;
const KEPT = 100;

/**
 * The chat box of a network match (or of its waiting room, `inline`): Entrée opens the line (Maj+Entrée: to allies),
 * Entrée sends, Échap closes; the game's keys are off while it is open. Lines show a few seconds over the minimap;
 * Alt+M (or the box's « Historique ») shows the last ones again. On a touch screen, a small button opens it.
 */
export class ChatBox {
  readonly root = document.createElement('div');
  private readonly log = document.createElement('div');
  private readonly history = document.createElement('div');
  private readonly form = document.createElement('div');
  private readonly toButton = document.createElement('button');
  private readonly input = document.createElement('input');
  private to: ChatTo = 'all';
  /** Who a line goes to when nothing says (/a and /all alone change it). */
  private defaultTo: ChatTo = 'all';
  private readonly rate = new ChatRate(CHAT_SEND);
  private readonly lines: ChatLine[] = [];

  constructor(
    private readonly opts: {
      /** Sends a line (already cleaned): false when nobody is linked to hear it. */
      send: (text: string, to: ChatTo) => boolean | void;
      /** This page's player, for its own lines. */
      me: { name: string; color: string };
      /** Whether this match has allies to write to. */
      allies: boolean;
      /** In a waiting room: always open, in the page's flow. */
      inline?: boolean;
      /** A touch screen: a button opens the line. */
      touch?: boolean;
      /** The line cannot open now (the pause menu is up). */
      blocked?: () => boolean;
      /** The line or the history comes up or goes (the game gives the real cursor back meanwhile). */
      opened?: (on: boolean) => void;
    },
  ) {
    const inline = !!opts.inline;
    this.root.className = inline ? 'chat chat-inline' : 'chat';
    this.log.className = 'chat-log';
    this.history.className = 'chat-history';
    this.form.className = 'chat-form';
    this.form.hidden = !inline;
    this.toButton.type = 'button';
    this.toButton.className = 'chat-dest';
    this.toButton.hidden = !opts.allies;
    this.toButton.title = 'Destinataires (Maj+Entrée : alliés)';
    this.input.type = 'text';
    this.input.maxLength = CHAT_MAX;
    this.input.className = 'chat-input';
    this.input.placeholder = inline ? 'Message au salon (/help : commandes)' : 'Tapez /help (ou /) pour la liste des commandes';
    this.input.autocomplete = 'off';
    this.input.enterKeyHint = 'send';
    const historyButton = document.createElement('button');
    historyButton.type = 'button';
    historyButton.className = 'chat-past';
    historyButton.textContent = 'Historique';
    historyButton.title = 'Historique (Alt+M)';
    historyButton.hidden = inline;
    this.form.append(this.toButton, this.input, historyButton);
    if (inline) this.root.append(this.history, this.form);
    else this.root.append(this.log, this.history, this.form);
    this.history.hidden = !inline;
    const keepFocus = (b: HTMLElement) => b.addEventListener('pointerdown', (e) => e.preventDefault());
    // A press in the box, whatever the browser does with the focus then (Safari on a phone, where it moves once the
    // finger is lifted), never closes it.
    let pressed = -Infinity;
    for (const type of ['pointerdown', 'pointerup']) this.root.addEventListener(type, () => (pressed = performance.now()), true);
    // A press on the box's buttons, or in its history (to scroll it), leaves the focus in the line.
    for (const b of [this.toButton, historyButton]) keepFocus(b);
    if (!inline) keepFocus(this.history);
    this.setTo('all');
    this.toButton.addEventListener('click', () => {
      this.setTo(this.to === 'all' ? 'team' : 'all');
      this.input.focus();
    });
    historyButton.addEventListener('click', () => {
      this.showHistory(!!this.history.hidden);
      this.input.focus();
    });
    // While the focus is in the box (the line, or one of its buttons reached by Tab), the game hears no key press: they
    // stop here. Not their release: the game's only let go of what was held (an arrow, Maj, Espace), which would stay
    // held otherwise.
    for (const type of ['keydown', 'keypress'] as const)
      this.root.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === 'keydown' && (e as KeyboardEvent).key === 'Escape' && e.target !== this.input) {
          e.preventDefault();
          this.close();
        }
      });
    this.input.addEventListener('keydown', (k) => {
      // Entrée ending a word typed through an input method (Safari says so only by keyCode 229) is not a send.
      if (k.key === 'Enter' && !k.isComposing && k.keyCode !== 229) {
        k.preventDefault();
        if (!k.repeat) this.submit(); // Entrée held: one line, not an empty one closing the box
      } else if (historyKey(k)) {
        k.preventDefault();
        this.showHistory(!!this.history.hidden);
      } else if (k.key === 'Escape' && !k.isComposing && k.keyCode !== 229) {
        // (Échap calling off a word of an input method is the method's.)
        k.preventDefault();
        if (inline) this.input.value = '';
        else this.close();
      }
    });
    // Its changes are no one else's (a waiting room reads its form's).
    this.input.addEventListener('change', (e) => e.stopPropagation());
    if (inline) return;
    // The focus gone out of the box to the page (a click on the map): the line closes, what was typed is dropped. Not
    // to another window.
    this.root.addEventListener('focusout', () => setTimeout(() => document.hasFocus() && !this.root.contains(document.activeElement) && performance.now() - pressed > 500 && this.close()));
    // Back to the page with the focus elsewhere (it left by Tab to the browser's bar, then a click on the map): closed.
    // Back by a press on the box itself (which keeps the focus where it was): the focus goes to the line instead.
    window.addEventListener('focus', () => setTimeout(() => this.isOpen && !this.root.contains(document.activeElement) && (performance.now() - pressed > 500 ? this.close() : this.input.focus())));
    if (opts.touch) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'chat-open';
      open.textContent = 'Chat';
      open.title = 'Écrire aux joueurs';
      keepFocus(open);
      open.addEventListener('click', () => (this.form.hidden ? !opts.blocked?.() && this.open(this.defaultTo) : this.close()));
      this.root.append(open);
    }
    // Whether the keyboard went to the element in focus (Tab), not a click: only then does Entrée press it. (`:focus-visible`
    // turns on for a clicked button too once a key is pressed.)
    let keyboardNav = false;
    // A press outside the box also puts away a history shown alone (Alt+M): the game has the cursor back.
    window.addEventListener(
      'pointerdown',
      (e) => {
        keyboardNav = false;
        if (!this.isOpen && !this.root.contains(e.target as Node)) this.showHistory(false);
      },
      true,
    );
    // Only a Tab that moved the focus: the game takes Tab for itself at times (a mixed selection's type), and prevents it.
    window.addEventListener('keydown', (e) => e.key === 'Tab' && setTimeout(() => (keyboardNav = !e.defaultPrevented)), true);
    // Captured first, before the game's own keys.
    window.addEventListener(
      'keydown',
      (e) => {
        const t = e.target as HTMLElement;
        // A field keeps its keys, and a button the keyboard went to (Tab: Entrée presses it), not one a click left the
        // focus on; so does the pause menu.
        if (this.root.contains(t) || t.closest?.('input, textarea, select') || (keyboardNav && !!t.closest?.('button, a, [tabindex]')) || opts.blocked?.()) return;
        if (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) this.open(e.shiftKey && opts.allies ? (this.defaultTo === 'team' ? 'all' : 'team') : this.defaultTo);
        } else if (historyKey(e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.showHistory(!!this.history.hidden);
        }
      },
      true,
    );
  }

  private setTo(to: ChatTo): void {
    this.to = to === 'team' && this.opts.allies ? 'team' : 'all';
    this.toButton.textContent = this.to === 'team' ? 'Alliés' : 'Tous';
    this.root.classList.toggle('team', this.to === 'team');
  }

  /** The line is open (typing). */
  get isOpen(): boolean {
    return !this.opts.inline && !this.form.hidden;
  }

  /** The line or the history is up: the box wants the real cursor (a held one's replayed wheel scrolls nothing). */
  get busy(): boolean {
    return this.isOpen || (!this.opts.inline && !this.history.hidden);
  }
  private lift = -1;
  /**
   * Keeps the box above `frame` (the minimap's slot) when the frame sits under its column: its bottom edge then goes
   * over the frame's top, the drawing a camp raises above the slot (its `::before`) included, whatever the camp, the
   * layout or the console's slide. Called each frame; it measures only while something is shown.
   */
  stayAbove(frame: HTMLElement): void {
    if (this.opts.inline || (!this.log.childElementCount && this.form.hidden && this.history.hidden)) return;
    const r = frame.getBoundingClientRect();
    let lift = 0;
    if (r.height && r.left < this.root.getBoundingClientRect().right) {
      const deco = getComputedStyle(frame, '::before');
      const rise = deco.position === 'absolute' && deco.content !== 'none' ? Math.max(0, -parseFloat(deco.top) || 0) : 0;
      lift = Math.ceil((document.documentElement.clientHeight - r.top) / uiScale() + rise + 8);
    }
    if (lift === this.lift) return;
    this.lift = lift;
    this.root.style.setProperty('--over-map', `${lift}px`);
  }
  private wasBusy = false;
  private changed(): void {
    if (this.busy === this.wasBusy) return;
    this.wasBusy = this.busy;
    this.opts.opened?.(this.busy);
  }

  open(to: ChatTo): void {
    this.setTo(to);
    this.form.hidden = false;
    this.root.classList.add('open');
    this.changed();
    this.input.focus();
  }

  close(): void {
    if (this.opts.inline) return;
    this.input.value = '';
    this.form.hidden = true;
    this.root.classList.remove('open');
    this.showHistory(false);
    this.changed();
    if (document.activeElement === this.input) this.input.blur();
  }

  private showHistory(on: boolean): void {
    if (this.opts.inline) return;
    this.history.hidden = !on;
    this.root.classList.toggle('past', on); // the history in place of the lines going by
    if (on) {
      this.history.replaceChildren(...this.lines.map((l) => chatLine(document, l)));
      this.history.scrollTop = this.history.scrollHeight;
    }
    this.changed();
  }

  private submit(): void {
    const cmd = parseChat(this.input.value);
    let to = this.to;
    let said = this.input.value;
    if (cmd.kind !== 'say' || cmd.to) {
      if (cmd.kind === 'help') return this.reply(CHAT_HELP);
      if (cmd.kind === 'unknown') return this.reply([`Commande inconnue : /${cmd.word}. Tapez /help.`]);
      if (cmd.kind === 'mode') {
        if (cmd.to === 'team' && !this.opts.allies) return this.reply(['Pas d’alliés dans cette partie.']);
        this.defaultTo = cmd.to;
        this.setTo(cmd.to);
        return this.reply([cmd.to === 'team' ? 'Par défaut : alliés seulement.' : 'Par défaut : à tous.']);
      }
      if (cmd.to === 'team' && !this.opts.allies) return this.reply(['Pas d’alliés dans cette partie.']);
      to = cmd.to!;
      said = cmd.text;
    } else said = cmd.text;
    const text = cleanChat(said);
    if (!text) return this.close();
    if (!this.rate.take(performance.now())) return this.note('Trop de messages : patientez un instant.');
    if (this.opts.send(text, to) === false) {
      this.rate.giveBack(); // nothing went: no count against the next try
      return this.note('Message non envoyé : personne n’est relié pour le lire.');
    }
    this.add({ ...this.opts.me, text, to });
    this.input.value = '';
    this.close();
  }

  /** Answers of a command: shown to this page alone, the line then put away. */
  private reply(lines: string[]): void {
    for (const l of lines) this.note(l);
    this.input.value = '';
    this.close();
  }

  /** A word of the box itself, shown to this page alone. */
  private note(text: string): void {
    const el = document.createElement('div');
    el.className = 'chat-line chat-note';
    el.textContent = text;
    this.show(el);
    // Said in the history too while it is shown (it hides the lines going by).
    if (!this.opts.inline && !this.history.hidden) {
      this.history.append(el.cloneNode(true));
      this.history.scrollTop = this.history.scrollHeight;
    }
  }

  /** A line come in (or sent from here). */
  add(line: ChatLine): void {
    this.lines.push(line);
    if (this.lines.length > KEPT) this.lines.shift();
    const el = chatLine(document, line);
    if (this.opts.inline) {
      this.history.append(el);
      while (this.history.childElementCount > KEPT) this.history.firstElementChild!.remove();
      this.history.scrollTop = this.history.scrollHeight;
      return;
    }
    if (!this.history.hidden) {
      this.history.append(chatLine(document, line));
      this.history.scrollTop = this.history.scrollHeight;
    }
    this.show(el);
  }

  private show(el: HTMLElement): void {
    if (this.opts.inline) {
      this.history.append(el);
      this.history.scrollTop = this.history.scrollHeight;
      return;
    }
    this.log.append(el);
    while (this.log.childElementCount > 8) this.log.firstElementChild!.remove();
    setTimeout(() => el.classList.add('fading'), SHOWN_MS - 1000);
    setTimeout(() => el.remove(), SHOWN_MS);
  }
}
