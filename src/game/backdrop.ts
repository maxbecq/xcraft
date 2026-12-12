import { ATTRACT, params } from './config';

/**
 * The title screen's backdrop: a looped film of the game's scene (public/menu/fond.webm, .mp4), lighter than drawing
 * it live (the user's point 286, 12/12: the lightest wins; menu up in 1.3 s instead of 2.4, a tenth of the CPU).
 * `?fond=scene` brings back the live scene, to film the loop again (tools/film/menu.mjs).
 */
export const VIDEO = ATTRACT && params.get('fond') !== 'scene';

/**
 * The film behind the menu, over a still of the same scene (fond.jpg): the film is shown only once it plays, so a
 * browser that will not play it by itself (an iPhone saving power, autoplay refused, a failed file) keeps the still,
 * never a black screen or a stopped film's play button. Settled once the still is in (3 s at most).
 */
export function showVideo(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const still = `${base}menu/fond.jpg`;
  const box = document.createElement('div');
  box.id = 'fond';
  box.style.cssText = `position:fixed;inset:0;z-index:0;pointer-events:none;background:#2a2014 url("${still}") center/cover no-repeat`;
  const v = document.createElement('video');
  v.muted = v.loop = v.autoplay = v.playsInline = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.disablePictureInPicture = true;
  v.style.cssText = 'width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .4s';
  // VP9 where it plays (Chrome, Firefox, Safari 14.1+ on a computer), else H.264 (every iPhone)
  for (const [src, type] of [[`${base}menu/fond.webm`, 'video/webm; codecs="vp9"'], [`${base}menu/fond.mp4`, 'video/mp4']]) v.append(Object.assign(document.createElement('source'), { src, type }));
  const drop = () => v.remove(); // the still stays
  v.addEventListener('playing', () => (v.style.opacity = '1'));
  v.lastElementChild?.addEventListener('error', drop); // no source could be read
  const play = () => void v.play().catch(drop);
  document.addEventListener('visibilitychange', () => !document.hidden && v.isConnected && play());
  box.append(v);
  document.body.prepend(box);
  play();
  const img = new Image();
  img.src = still;
  return Promise.race([img.decode().catch(() => {}), new Promise<void>((r) => setTimeout(r, 3000))]);
}
