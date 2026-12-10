import type { Faction } from '../data';

/** One element from its HTML. */
export const h = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
export const RACE_NAMES: Record<Faction, string> = { humains: 'Humains', z: 'Z', isdaris: 'Isdaris', dieux: 'Dieux' };
export const ICONS = `${import.meta.env.BASE_URL}icons/`;
