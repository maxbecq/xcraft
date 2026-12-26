#!/usr/bin/env node
/*
 * Banc de tournage : une vidéo de contrôle muette d'une unité, d'un bâtiment ou d'un dieu, en une commande.
 *
 *   node tools/film/film.mjs --sujet thor --plans proche,jeu,attaque --sortie ~/thor.mp4
 *
 * Le jeu s'ouvre directement sur une petite carte plate (sans menu ni partie à lancer), le sujet au milieu, l'interface
 * cachée. Le temps du jeu est piloté : chaque image avance la scène d'un pas fixe (1/fps s) par `xcraft.frame(dt)`,
 * le dessin même de la partie, puis elle est capturée et passée à ffmpeg. La vidéo est donc fluide et à vitesse juste,
 * quelle que soit la vitesse de la machine, et le tournage va plus vite que le temps réel quand le rendu le permet.
 *
 * Options :
 *   --sujet thor[,odin]    types du jeu (ids de DEFS) ; plusieurs : côte à côte. Obligatoire.
 *   --plans a,b,c          plans enchaînés dans l'ordre (défaut : proche,jeu,attaque) :
 *        proche        orbite lente, de près
 *        jeu           caméra RTS à la distance normale
 *        marche        aller-retour
 *        virage        départ, virage serré, arrêt
 *        attaque       contre une cible factice (un Serf adverse increvable, qui ne riposte pas)
 *        racines       un Yggdrasill planté se déracine, puis reprend racine (pouvoirs déraciner, enraciner)
 *        mort          le sujet meurt
 *        degats        le sujet tombe à 15 % de sa vie (un bâtiment endommagé, qui brûle), puis à 6 % à mi-plan
 *        construction  un chantier qui monte jusqu'au bâtiment fini (bâtiments)
 *        nuit / lune   sur la Lune, vue rapprochée
 *        ralenti       l'attaque de près, à ×0,5
 *        basse         qualité basse, caméra de jeu, un aller-retour
 *   --duree 4              secondes par plan (3 à 5 conseillé)
 *   --sortie f.mp4         la vidéo (défaut : ./film-<sujet>.mp4)
 *   --planche              écrit aussi <sortie>.jpg : une image-clé par plan, en planche
 *   --nombre 1             exemplaires de chaque sujet
 *   --ecart 2.2            distance entre deux exemplaires (tuiles)
 *   --camp dieux           camp du joueur (défaut : celui du sujet, dont le jeu charge alors les modèles)
 *   --biome desert         planète des plans de jour (défaut : desert)
 *   --fps 30  --taille 1280x720  --qualite haute
 *   --vue 17               hauteur de vue du plan « jeu » (tuiles)
 *   --proche 4.5           hauteur de vue du plan « proche » (défaut : la hauteur du sujet ; ou FILM_PROCHE)
 *   --cible 1.6,-1.6       où se tient la cible des plans d'attaque, par rapport au sujet (tuiles ; défaut 2.2,0.6)
 *   --ralenti 2.5          hauteur de vue du plan « ralenti » (défaut : près du sujet)
 *   --haut 2.3             hauteur visée au-dessus du sol (défaut : 45 % de la hauteur du sujet ; ou FILM_HAUT)
 *   FILM_ANGLE=90          la caméra tournée de tant de degrés autour du sujet, fixe pendant chaque plan (plusieurs angles :
 *                          un tournage par angle, puis ffmpeg concat)
 *   FILM_JS=script.js      une fonction (k, F, first, w) jouée à la mise en place (k = -1) puis à chaque image du plan
 *   FILM_EXTS=miniportail  les sujets portent ces extensions Isdaris (séparées par des virgules)
 *   FILM_DOUBLE=1          le dernier sujet en Double énergétique (avec --nombre 2 : un vrai à côté de son double)
 *   FILM_PLANETE=violet    avec --carte : la carte jouée sur cette planète (`?biome=`) au lieu de la sienne
 *   FILM_VUE=7             hauteur de vue de tous les plans (tuiles), à la place de celle de chaque plan
 *   FILM_PLONGEE=15        la caméra à tant de degrés au-dessus de l'horizon (défaut : celle du jeu), pour voir un visage de face
 *   FILM_PAS=9             l'aller du plan « marche » à tant de tuiles en x et en y (défaut 4), pour une longue marche
 *   FILM_CIBLE=5           la cible factice des plans « attaque » et « ralenti » à tant de tuiles (défaut 2,2)
 *   FILM_CIBLE_TYPE=bourdon  le type de cette cible (défaut serf ; un volant pour une attaque contre l'air)
 *   --sans-titre           sans le cartouche « sujet — plan » en haut à gauche
 *   --survol               la souris sur le premier sujet pendant la seconde moitié des plans « proche » et « jeu »
 *   --selection            les sujets sélectionnés (leur cercle de sélection), la cible du plan « attaque » aussi,
 *                          et les marques d'ordre au sol des plans « marche », « virage » et « attaque »
 *   --alt m71              une autre génération du modèle (models.ts ALT_MODEL : `?alt=`)
 *   --kit ,dechiqueteur,arc  l'arme de chaque sujet posé, dans l'ordre (vide : sans arme ; socles Z)
 *   --recherche coupuissant  une recherche appliquée aux sujets posés (World.empower : le Minotaure Roi)
 *   --url http://localhost:5173/   un serveur de dev déjà lancé (sinon le banc lance vite lui-même, puis l'arrête)
 *   --carte sanctuaire     une vraie carte du jeu (id de src/maps) au lieu de la carte plate du banc : pour filmer un décor
 *   --lieu 40.5,46.5       l'emplacement (tuiles) où poser le sujet et viser, au lieu de ceux du banc
 *   --vise 24,40           la caméra fixée sur ce point (tuiles) au lieu de suivre le sujet : un décor où le sujet ne va pas
 *   --essai clé=valeur     posé dans localStorage avant le chargement (plusieurs : « a=1;b=2 »)
 *   --sol plat             un sol parfaitement plat et uni (ni relief, ni repère de base, ni décor), pour juger une marche ;
 *                          sable clair, ou la couleur donnée : --sol 8a8f98
 *   --decor "b:temple@20,14;nain@22,15;b:caserne@24,12@1"   bâtiments (préfixe b:) et unités, posés en plus du
 *                          sujet ; « @1 » au bout : à l'adversaire (humains, ou le camp d'un second sujet)
 *   --journal              la console de la page recopiée ici
 *   --mesure 200          avant de filmer : 200 images rendues (le GPU attendu à chaque image), le temps moyen affiché
 *
 * Il faut : les dépendances du dépôt (npm install, ou un lien vers le node_modules du dépôt principal dans un worktree),
 * ffmpeg dans le PATH, playwright ou playwright-core (FILM_PLAYWRIGHT=<node_modules>, sinon le dépôt, sinon un runtime Codex)
 * et un Chromium (FILM_CHROMIUM=<exécutable>, sinon le cache ms-playwright, sinon Google Chrome installé). Rien n'est téléchargé.
 * Toujours muet : Chromium sans son, vidéo sans piste audio.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserOptions, devServer, loadPlaywright } from './browser.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PLANS = ['proche', 'jeu', 'marche', 'virage', 'attaque', 'racines', 'mort', 'degats', 'construction', 'nuit', 'lune', 'ralenti', 'basse'];

// --- options ---
const opts = { plans: 'proche,jeu,attaque', duree: '4', nombre: '1', biome: 'desert', fps: '30', taille: '1280x720', qualite: 'haute', vue: '17' };
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
  if (!a[i].startsWith('--')) throw new Error(`Argument inattendu : ${a[i]}`);
  const k = a[i].slice(2);
  opts[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
}
if (!opts.sujet || opts.sujet === true) {
  console.error('Usage : node tools/film/film.mjs --sujet thor --plans proche,jeu,attaque [--duree 4] [--sortie f.mp4] [--planche]');
  process.exit(1);
}
const subjects = String(opts.sujet).split(',');
const plans = String(opts.plans).split(',');
for (const p of plans) if (!PLANS.includes(p)) throw new Error(`Plan inconnu : ${p} (plans : ${PLANS.join(', ')})`);
const fps = +opts.fps, seconds = +opts.duree;
const [W, H] = String(opts.taille).split('x').map(Number);
// Le camp et la sorte de chaque sujet, lus dans src/data.ts : le jeu ne charge que les modèles des camps en partie.
const DATA = readFileSync(join(ROOT, 'src/data.ts'), 'utf8');
const facts = subjects.map((t) => {
  // a type's own entry (`kind:` on its line, or the next) before an ability of the same name (the Balise de vacarme)
  const own = DATA.search(new RegExp(`\\n  ${t}: \\{\\s*kind: '`));
  const at = own >= 0 ? own : DATA.search(new RegExp(`\\n  ${t}: \\{`));
  if (at < 0) {
    // the Isdaris grid modules are written `modporte: gridModule('…', 'porte')`: always an Isdaris building
    if (new RegExp(`\\n  ${t}: gridModule\\(`).test(DATA)) return { kind: 'building', faction: 'isdaris' };
    throw new Error(`Type inconnu dans src/data.ts : ${t}`);
  }
  const tail = DATA.slice(at, at + 2000);
  return { kind: tail.match(/kind: '(\w+)'/)?.[1], faction: tail.match(/faction: '(\w+)'/)?.[1] };
});
const building = facts[0].kind === 'building';
const camp = opts.camp ?? facts[0].faction ?? 'humains';
const foe = facts.find((f) => f.faction && f.faction !== camp)?.faction ?? 'humains';
const out = resolve(opts.sortie && opts.sortie !== true ? opts.sortie.replace(/^~/, homedir()) : `film-${subjects.join('-')}.mp4`);
const t0 = Date.now();
const lap = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s';



// --- la carte de test : plate, deux départs aux coins, rien au milieu ---
// Les emplacements de tournage (tuiles), loin des bases et l'un de l'autre : un plan ne voit pas les restes du précédent.
const SPOTS = opts.lieu ? [String(opts.lieu).split(',').map(Number)] : [[32, 32], [22, 42], [42, 22], [24, 26], [40, 38]];
// Chaque emplacement de base libre (sans minerai) garde le sol nu sur 5 tuiles autour de son QG : le jeu n'y pose pas
// de décor. Un par emplacement, un autre là où marche et virage emmènent le sujet.
const clearings = SPOTS.flatMap(([x, y]) => [[x - 2, y - 2], [x + 2, y - 6]]).map((hq) => ({ hq, minerals: [], wells: [] }));
const benchMap = (biome) => ({
  format: 3, id: 'import-banc', name: 'Banc de tournage', size: 64, players: [2], symmetry: 'rot180', biome, terrain: [],
  // Sa vignette (le jeu l'exige) : un point, jamais montrée pendant un tournage.
  thumb: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  bases: [{ start: true, hq: [4, 4], workers: [10, 6], minerals: [[3, 12], [4, 12], [5, 12], [6, 12], [7, 12]], wells: [[12, 3]] }, ...clearings],
});

// Avant tout script de la page : l'horloge (figée puis avancée à la main) et la carte, rangée comme une carte importée.
function initScript({ biome, essai }) {
  for (const [k, v] of essai) localStorage.setItem(k, v);
  const real = performance.now.bind(performance);
  let now = null;
  performance.now = () => now ?? real();
  window.__film = { freeze: () => (now = real()), tick: (ms) => (now += ms) };
  localStorage.setItem('xcraft.carte:import-banc', JSON.stringify(biome));
}

// --- la scène, dans la page ---
function setupScene({ title, SPOTS, pick, hover, gap, aim, research, kits, PLONGEE }) {
  const X = window.xcraft, w = X.world;
  X.renderer.setAnimationLoop(null); // le jeu ne dessine plus de lui-même : le banc avance chaque image
  window.__film.freeze();
  document.dispatchEvent(new MouseEvent('mouseleave')); // pas de défilement au bord de l'écran
  // L'image filmée : le dessin du jeu et les calques plein écran posés dessus (barres de vie), sans l'interface.
  const main = X.renderer.domElement;
  const layers = [...document.querySelectorAll('canvas')].filter((c) => c !== main && c.offsetWidth >= innerWidth * 0.9 && c.offsetHeight >= innerHeight * 0.9);
  const keep = [main, ...layers];
  for (const el of document.querySelectorAll('body *')) if (!keep.some((c) => el === c || el.contains(c)) && keep.some((c) => el.parentElement.contains(c))) el.style.visibility = 'hidden';
  // À la taille de la fenêtre : en qualité basse le dessin du jeu est plus petit, puis agrandi à l'écran comme ici.
  const shot = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight });
  const g = shot.getContext('2d');
  let label = '';
  // L'orbite : la caméra du jeu tourne autour de son point visé (le jeu, lui, garde ses 45°).
  const update = X.rig.update.bind(X.rig);
  X.rig.update = (aspect) => {
    update(aspect);
    const c = X.rig.camera, t = X.rig.target, a = window.__film.orbit || 0;
    if (!a && !PLONGEE) return;
    if (PLONGEE) {
      // FILM_PLONGEE : la caméra à tant de degrés au-dessus de l'horizon, même distance (le jeu garde la sienne)
      const d = c.position.distanceTo(t), h = Math.hypot(c.position.x - t.x, c.position.z - t.z) || 1, e = (PLONGEE * Math.PI) / 180;
      c.position.set(t.x + ((c.position.x - t.x) / h) * d * Math.cos(e), t.y + d * Math.sin(e), t.z + ((c.position.z - t.z) / h) * d * Math.cos(e));
    }
    const dx = c.position.x - t.x, dz = c.position.z - t.z;
    c.position.x = t.x + dx * Math.cos(a) + dz * Math.sin(a);
    c.position.z = t.z - dx * Math.sin(a) + dz * Math.cos(a);
    c.lookAt(t);
    c.updateMatrixWorld();
  };
  w.players[0].reveal = true; // pas de brouillard (l'outil « Carte révélée » du bac à sable)
  const FP = 1024, ours = [];
  let spot = 0;
  Object.assign(window.__film, {
    say: (s) => (label = title ? s : ''),
    /** L'image juste dessinée, en JPEG base64 : lue dans la même tâche que le rendu (le tampon WebGL est encore là). */
    grab() {
      g.drawImage(main, 0, 0, shot.width, shot.height);
      for (const c of layers) if (getComputedStyle(c).visibility !== 'hidden') g.drawImage(c, 0, 0, shot.width, shot.height);
      if (label) {
        g.font = '700 20px system-ui';
        g.fillStyle = '#0008';
        g.fillRect(16, 16, g.measureText(label).width + 20, 32);
        g.fillStyle = '#fff';
        g.fillText(label, 26, 39);
      }
      return new Promise((ok) => shot.toBlob((b) => {
        const r = new FileReader();
        r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
        r.readAsDataURL(b);
      }, 'image/jpeg', 0.9));
    },
    /** Le sujet neuf pour un plan : les exemplaires du plan précédent retirés, ceux-ci côte à côte sur un emplacement libre. */
    place(types, count, building, site) {
      for (const e of ours.splice(0)) if (w.entities.has(e.id)) w.remove(e);
      const [cx, cy] = SPOTS[spot++ % SPOTS.length];
      const all = types.flatMap((t) => Array(count).fill(t));
      all.forEach((t, i) => {
        const s = (i - (all.length - 1) / 2) * gap;
        const x = cx + s / Math.SQRT2, y = cy - s / Math.SQRT2;
        const e = building ? w.site(t, 0, Math.round(x), Math.round(y)) : w.spawn(t, 0, Math.round(x * FP), Math.round(y * FP));
        if (e.ttl) e.ttl = 1e6; // une invocation (le Fantôme) dure tout le tournage
        if (research && !building) (w.players[0].upgrades[research] = 1), w.empower(e, research); // faite pour le joueur aussi (ce que le rendu lit : la scie-masse du Légionnaire)
        if (kits[i % kits.length]) e.kit = kits[i % kits.length]; // l'arme d'un socle Z (Tourelle, Assimilateur)
        if (building && site) e.__total = e.buildLeft;
        else if (building) (e.buildLeft = 0), (e.hp = e.maxHp); // fini d'emblée hors du plan « construction »
        ours.push(e);
      });
      if (pick) X.input.selected.clear(), ours.forEach((e) => X.input.selected.add(e.id));
      window.__film.center = [cx, cy];
      X.rig.lookAt(cx, cy);
      return { kinds: ours.map((e) => e.def.kind), ids: ours.map((e) => e.id) };
    },
    ready: () => [...ours.map((e) => e.id), ...(window.__film.decor ?? [])].every((id) => !w.entities.has(id) || X.units.views.get(id)?.model),
    /** Hauteur du sujet (unités du monde), pour cadrer de près. */
    height() {
      let h = 1;
      for (const e of ours) {
        const m = X.units.views.get(e.id)?.model;
        if (!m) continue;
        m.updateMatrixWorld(true);
        const b = new m.position.constructor(), lo = new m.position.constructor(1e9, 1e9, 1e9);
        m.traverse((o) => {
          if (!o.isMesh || !o.geometry) return;
          o.geometry.computeBoundingBox?.();
          const bb = o.geometry.boundingBox;
          if (!bb) return;
          for (const p of [bb.min, bb.max]) {
            const v = p.clone().applyMatrix4(o.matrixWorld);
            b.y = Math.max(b.y, v.y);
            lo.y = Math.min(lo.y, v.y);
          }
        });
        h = Math.max(h, b.y - Math.min(lo.y, 0));
      }
      return h;
    },
    move: (dx, dy) => {
      const [cx, cy] = window.__film.center;
      const ids = ours.filter((e) => w.entities.has(e.id)).map((e) => e.id);
      X.issue({ player: 0, kind: 'move', ids, x: Math.round((cx + dx) * FP), y: Math.round((cy + dy) * FP) });
      if (pick) X.input.hooks.ordered?.(cx + dx, cy + dy, undefined, false, false); // its mark on the ground, as a click gives
    },
    foe() {
      const [cx, cy] = window.__film.center;
      const [ox, oy] = window.__film.cible ?? [window.__film.foeDist ?? 2.2, 0.6];
      const f = w.spawn(window.__film.foeType || 'serf', 1, Math.round((cx + ox) * FP), Math.round((cy + oy) * FP));
      f.maxHp = f.hp = 1e7;
      ours.push(f);
      if (pick) X.input.selected.add(f.id);
      const ids = ours.filter((e) => e !== f && w.entities.has(e.id)).map((e) => e.id);
      X.issue({ player: 0, kind: 'smart', ids, x: f.x, y: f.y, target: f.id });
      if (pick) X.input.hooks.ordered?.(f.x / FP, f.y / FP, f, false, true);
    },
    kill: () => ours.forEach((e) => w.entities.has(e.id) && (e.hp = 0)),
    hurt: (k = 0.15) => ours.forEach((e) => w.entities.has(e.id) && (e.hp = Math.round(e.maxHp * k))),
    /** Le pouvoir `name` des sujets, à (dx, dy) tuiles du centre : déraciner, enraciner (les Yggdrasill). */
    ability(name, dx = 0, dy = 0) {
      const [cx, cy] = window.__film.center;
      w.players[0].minerals += 1e4;
      w.players[0].upgrades.deracinement = 1; // la recherche du Déracinement, faite d’emblée
      const ids = ours.filter((e) => w.entities.has(e.id)).map((e) => e.id);
      X.issue({ player: 0, kind: 'ability', ids, name, x: Math.round((cx + dx) * FP), y: Math.round((cy + dy) * FP) });
    },
    /** Le chantier à la part `k` (0 à 1) de sa construction ; fini à 1. */
    build(k) {
      for (const e of ours) {
        if (!e.__total || !w.entities.has(e.id)) continue;
        e.buildLeft = k >= 1 ? 0 : Math.max(1, Math.round(e.__total * (1 - k)));
        e.hp = Math.max(1, Math.round(e.maxHp * (0.1 + 0.9 * Math.min(1, k))));
      }
    },
    /** Le point visé suit le groupe (les modèles, qui peuvent marcher ou s'envoler). */
    follow(ease) {
      if (aim) return X.rig.lookAt(aim[0], aim[1]);
      let n = 0, x = 0, y = 0, z = 0;
      for (const e of ours) {
        const m = X.units.views.get(e.id)?.root ?? X.units.views.get(e.id)?.model;
        if (!m || !w.entities.has(e.id)) continue;
        const p = m.getWorldPosition(m.position.clone());
        x += p.x, y += p.y, z += p.z, n++;
      }
      if (!n) return;
      const t = X.rig.target, ty = t.y;
      X.rig.lookAt(t.x + (x / n - t.x) * ease, t.z + (z / n - t.z) * ease);
      // Au-dessus du sol sous le sujet, de `lift` (le jeu vise y = 0) : le haut du corps au centre de l'image.
      t.y = ty + (y / n + (window.__film.lift ?? 0) - ty) * ease;
    },
    step(dt, play) {
      window.__film.tick(dt * 1000);
      // --survol : la souris sur le premier sujet pendant la seconde moitié des plans « proche » et « jeu ».
      if (hover) X.input.hovered = window.__film.hover ? ours.find((e) => w.entities.has(e.id)) : undefined;
      X.frame(play);
    },
  });
  return true;
}

/** --sol : le terrain, ses repères et son décor cachés sous un plan uni, et les unités posées dessus, sans dunes. */
async function flatGround({ color, at }) {
  const X = window.xcraft, { heightAt, setRelief } = await import(new URL('src/map.ts', location.href).href);
  setRelief(null);
  // Ce qui ne bouge jamais (render/chunks.ts still) et ce qui est posé au sol, sans matrice recalculée.
  // La lueur au sol des Dieux aussi : sur un sol clair elle noie les pieds.
  for (const o of X.scene.children) if (o.name === 'fx_groundglow' || Object.hasOwn(o, 'updateMatrixWorld') || (o.isMesh && !o.matrixAutoUpdate)) o.visible = false;
  const three = performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name; // celui du jeu
  const { Mesh, MeshStandardMaterial, PlaneGeometry } = await import(three);
  const floor = new Mesh(new PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color, roughness: 1 }));
  floor.position.y = heightAt(X.world.map, ...at);
  floor.receiveShadow = true;
  X.scene.add(floor);
}

// --- les plans : réglages de la page et ce qui se passe au fil du plan (k de 0 à 1) ---
const groupOf = (p) => ({ biome: p === 'nuit' || p === 'lune' ? 'lune' : opts.biome, quality: p === 'basse' ? 'basse' : opts.qualite });
const near = (h) => Math.min(14, Math.max(3.5, h * 2.8));
const PLAN = {
  // De près : la vue à peu près à la hauteur du sujet (un grand dieu en entier, pas ses pieds de loin).
  proche: { view: (h) => +(opts.proche ?? process.env.FILM_PROCHE ?? Math.min(14, Math.max(3, h * 1.1))), at: (k, F) => ((F.orbit = -0.9 + 1.8 * k), (F.hover = k > 0.5)) },
  jeu: { view: () => +opts.vue, at: (k, F) => (F.hover = k > 0.5) },
  marche: { view: (h) => near(h) * 1.6, unit: true, at: (k, F, first) => (first('a') && F.move(F.pas ?? 4, -(F.pas ?? 4)), k > 0.5 && first('b') && F.move(0, 0)) },
  virage: { view: (h) => near(h) * 1.6, unit: true, at: (k, F, first) => (first('a') && F.move(5, -5), k > 0.35 && first('b') && F.move(1, -6)) },
  attaque: { view: (h) => near(h) * 1.5, unit: true, at: (k, F, first) => first('a') && F.foe() },
  // Un Yggdrasill planté qui se déracine, puis reprend racine où il est.
  racines: { view: (h) => near(h) * 1.3, at: (k, F, first) => (k > 0.15 && first('a') && F.ability('deraciner'), k > 0.55 && first('b') && F.ability('enraciner')) },
  mort: { view: (h) => near(h) * 1.2, key: 0.3, at: (k, F, first) => k > 0.15 && first('a') && F.kill() },
  degats: { view: (h) => near(h) * 1.2, key: 0.6, at: (k, F, first) => (k > 0.1 && first('a') && F.hurt(), k > 0.5 && first('b') && F.hurt(0.06)) },
  construction: { view: (h) => near(h) * 1.3, building: true, at: (k, F) => F.build(Math.min(1, k / 0.8)) },
  nuit: { view: (h) => near(h) * 1.3, at: (k, F) => (F.orbit = -0.3 + 0.6 * k) },
  ralenti: { view: (h) => +(opts.ralenti ?? near(h)), unit: true, slow: 0.5, at: (k, F, first) => first('a') && F.foe() },
  basse: { view: () => +opts.vue, at: (k, F, first) => (first('a') && F.move(3, -3), k > 0.5 && first('b') && F.move(0, 0)) },
};
PLAN.lune = PLAN.nuit;

// --- tournage ---
const pw = loadPlaywright(ROOT);
const server = await devServer(ROOT, opts.url);
const browser = await pw.chromium.launch({ ...browserOptions(), args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const ffDone = new Promise((ok, ko) => ffmpeg.on('exit', (c) => (c ? ko(new Error(`ffmpeg : code ${c}`)) : ok())));
const keyframes = [];
let page = null, scenes = new Map(), frames = 0, captureMs = 0;
const timing = { chargement: 0, plans: 0 };

// Une page par planète et qualité, toutes chargées en même temps au départ et gardées ouvertes jusqu'à la fin.
async function openScene(g) {
  const l0 = Date.now();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  if (opts.journal) page.on('console', (m) => console.log('page:', m.text()));
  await page.addInitScript(initScript, { biome: benchMap(g.biome), essai: opts.essai && opts.essai !== true ? String(opts.essai).split(';').map((kv) => kv.split('=')) : [] });
  const q = new URLSearchParams({ play: '', camp, adversaire: foe, map: opts.carte && opts.carte !== true ? String(opts.carte) : 'import-banc', ai: 'you', nostats: '', quality: g.quality, pr: '1' });
  if (process.env.FILM_PLANETE) q.set('biome', process.env.FILM_PLANETE);
  if (opts.alt) q.set('alt', String(opts.alt));
  await page.goto(`${server.url}?${q}`.replace(/=(&|$)/g, '$1'));
  await page.waitForFunction(() => window.xcraft?.frame && (!document.getElementById('loading') || document.getElementById('loading').classList.contains('done')), null, { timeout: 180000 });
  await page.waitForFunction(() => window.xcraft.sites); // the building sites' models, loaded once the match has begun
  await page.evaluate(() => window.xcraft.sites);
  await page.evaluate(setupScene, { title: !opts['sans-titre'], SPOTS, pick: !!opts.selection, hover: !!opts.survol, gap: +(opts.ecart ?? 2.2), aim: opts.vise && opts.vise !== true ? String(opts.vise).split(',').map(Number) : null, research: opts.recherche && opts.recherche !== true ? String(opts.recherche) : undefined, kits: opts.kit && opts.kit !== true ? String(opts.kit).split(',') : [], PLONGEE: +(process.env.FILM_PLONGEE ?? 0) });
  if (opts.sol) await page.evaluate(flatGround, { color: /^[0-9a-f]{6}$/i.test(opts.sol) ? parseInt(opts.sol, 16) : 0xb9a582, at: SPOTS[0] });
  if (opts.cible && opts.cible !== true) await page.evaluate((c) => (window.__film.cible = c), String(opts.cible).split(',').map(Number));
  if (process.env.FILM_PAS) await page.evaluate((p) => (window.__film.pas = p), +process.env.FILM_PAS); // the « marche » plan's way out (tiles)
  console.log(`[${lap()}] scène prête (${g.biome}, qualité ${g.quality}) en ${((Date.now() - l0) / 1000).toFixed(1)} s`);
  return page;
}

try {
  const l0 = Date.now();
  for (const name of plans) {
    const key = JSON.stringify(groupOf(name));
    if (!scenes.has(key)) scenes.set(key, openScene(groupOf(name)));
  }
  await Promise.all(scenes.values());
  timing.chargement = Date.now() - l0;
  for (const name of plans) {
    page = await scenes.get(JSON.stringify(groupOf(name)));
    const p0 = Date.now();
    const plan = PLAN[name];
    if ((plan.unit && building) || (plan.building && !building)) console.warn(`  ${name} : fait pour ${plan.unit ? 'une unité' : 'un bâtiment'}, filmé quand même`);
    const placed = await page.evaluate(([types, n, b, site, label]) => (window.__film.say(label), window.__film.place(types, n, b, site)), [subjects, +opts.nombre, building, !!plan.building, `${subjects.join(', ')} — ${name}`]);
    // FILM_DOUBLE=1 : le dernier sujet en Double énergétique (une illusion, render/views.ts « signal »)
    // FILM_EXTS=miniportail : les sujets portent ces extensions Isdaris (le Miniportail modélisé du Portail)
    if (process.env.FILM_EXTS) await page.evaluate(([ids, exts]) => { for (const id of ids) window.xcraft.world.entities.get(id).exts = exts; }, [placed.ids, process.env.FILM_EXTS.split(',')]);
    if (process.env.FILM_DOUBLE) await page.evaluate((id) => { const e = window.xcraft.world.entities.get(id); e.illusion = true; e.ttl = 1e6; }, placed.ids[placed.ids.length - 1]);
    // Le décor demandé (--decor "type@x,y;…") : des bâtiments finis et des unités du camp, posés tels quels.
    if (opts.decor && opts.decor !== true)
      await page.evaluate((list) => {
        const w = window.xcraft.world;
        for (const [t, x, y, owner] of list) {
          const e = /^b:/.test(t) ? w.site(t.replace(/^b:/, ''), owner, x, y) : w.spawn(t, owner, Math.round(x * 1024), Math.round(y * 1024));
          if (e?.buildLeft !== undefined) (e.buildLeft = 0), (e.hp = e.maxHp);
          (window.__film.decor ??= []).push(e.id);
        }
      }, String(opts.decor).split(';').map((d) => { const [t, xy, o] = d.split('@'); const [x, y] = xy.split(',').map(Number); return [t, x, y, +(o ?? 0)]; }));
    // FILM_JS=script.js : une fonction (k, F, first, w) appelée une fois à la mise en place (k = -1, F.ids : les sujets
    // posés), puis à chaque image (k de 0 à 1 dans le plan) : une file de production, deux Portails liés, un passage…
    if (process.env.FILM_JS)
      await page.evaluate(([src, ids]) => {
        const F = window.__film;
        F.ids = ids;
        F.script = new Function('k', 'F', 'first', 'w', `(${src})(k, F, first, w)`);
        F.script(-1, F, () => true, window.xcraft.world);
      }, [readFileSync(resolve(process.env.FILM_JS), 'utf8'), placed.ids]);
    // Mise en place hors champ de la vidéo : le modèle chargé, la caméra sur le sujet (jusqu'à 10 s réelles).
    for (let i = 0; i < 300 && !(await page.evaluate(() => window.__film.ready())); i++) await page.evaluate(() => window.__film.step(1 / 30, 1 / 30));
    if (opts.journal) console.log('décor :', await page.evaluate(() => JSON.stringify((window.__film.decor ?? []).map((id) => { const e = window.xcraft.world.entities.get(id); return e ? [e.type ?? e.def?.name, +(e.x / 1024).toFixed(1), +(e.y / 1024).toFixed(1), !!window.xcraft.units.views.get(id)?.model] : null; }))));
    // --mesure N : N images rendues (le GPU attendu à chaque image), le temps moyen par image affiché.
    if (opts.mesure && opts.mesure !== true)
      console.log(`mesure : ${await page.evaluate((n) => {
        const gl = window.xcraft.renderer.getContext(), px = new Uint8Array(4);
        const one = () => (window.__film.step(1 / 30, 1 / 30), gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px));
        for (let i = 0; i < 20; i++) one();
        const t0 = Date.now(); // performance.now est figé par le banc
        for (let i = 0; i < n; i++) one();
        return ((Date.now() - t0) / n).toFixed(2);
      }, +opts.mesure)} ms par image`);
    const h = await page.evaluate(() => window.__film.height());
    await page.evaluate(([v, lift, angle, foeDist, foeType]) => {
      const F = window.__film;
      F.orbit = angle;
      if (foeType) F.foeType = foeType; // FILM_CIBLE_TYPE : le type de la cible factice (défaut serf ; un volant : bourdon)
      if (foeDist) F.foeDist = foeDist; // FILM_CIBLE : la cible factice à tant de tuiles (défaut 2,2) // FILM_ANGLE : la caméra tournée d'autant de degrés autour du sujet, fixe pendant le plan
      F.lift = lift;
      window.xcraft.rig.viewHeight = v;
      F.follow(1);
    }, [+(process.env.FILM_VUE ?? plan.view(h)), +(opts.haut ?? process.env.FILM_HAUT ?? h * 0.45), (+(process.env.FILM_ANGLE ?? 0) * Math.PI) / 180, +(process.env.FILM_CIBLE ?? 0), process.env.FILM_CIBLE_TYPE ?? '']);
    const n = Math.round(seconds * fps), dt = 1 / fps;
    // Par lots de 10 images : l'encodage JPEG d'une image se fait pendant le rendu des suivantes.
    for (let f = 0; f < n; f += 10) {
      const c0 = Date.now();
      const batch = await page.evaluate(
        ([f0, count, n, dt, play, at]) => {
          const F = window.__film;
          if (f0 === 0) (F.done = new Set()), (F.at = at && new Function('k', 'F', 'first', `(${at})(k, F, first)`));
          const first = (s) => !F.done.has(s) && F.done.add(s);
          const shots = [];
          for (let f = f0; f < f0 + count; f++) {
            F.at?.(f / n, F, first);
            F.script?.(f / n, F, first, window.xcraft.world);
            F.follow(0.12);
            F.step(dt, play);
            shots.push(F.grab());
          }
          return Promise.all(shots);
        },
        [f, Math.min(10, n - f), n, dt, dt * (plan.slow ?? 1), plan.at?.toString()],
      );
      captureMs += Date.now() - c0;
      for (const [i, data] of batch.entries()) {
        const jpg = Buffer.from(data, 'base64');
        if (!ffmpeg.stdin.write(jpg)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
        if (f + i === Math.floor(n * (plan.key ?? 0.6))) keyframes.push(jpg);
        frames++;
      }
    }
    timing.plans += Date.now() - p0;
    console.log(`[${lap()}] ${name} : ${n} images`);
  }
} finally {
  ffmpeg.stdin.end();
  await ffDone.catch((e) => console.error(e.message));
  console.log(`[${lap()}] vidéo encodée`);
  // Fermer Chromium proprement prend jusqu'à 20 s (le GPU) : il est arrêté net, rien n'est à garder.
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1000))]);
  browser.process?.()?.kill('SIGKILL');
  server.stop();
  console.log(`[${lap()}] navigateur fermé`);
}

if (opts.planche) {
  const dir = mkdtempSync(join(tmpdir(), 'film-'));
  keyframes.forEach((j, i) => writeFileSync(join(dir, `${i}.jpg`), j));
  const cols = Math.min(keyframes.length, 3), rows = Math.ceil(keyframes.length / cols);
  await new Promise((ok, ko) =>
    spawn('ffmpeg', ['-y', '-loglevel', 'error', '-start_number', '0', '-i', join(dir, '%d.jpg'), '-vf', `scale=${Math.round(W / 2)}:-2,tile=${cols}x${rows}:padding=4`, '-frames:v', '1', '-q:v', '3', out.replace(/\.\w+$/, '') + '.jpg'], { stdio: 'inherit' }).on('exit', (c) => (c ? ko(new Error('planche : ffmpeg ' + c)) : ok())),
  );
  rmSync(dir, { recursive: true, force: true });
}
const filmed = frames / fps;
console.log(`[${lap()}] ${out} : ${filmed.toFixed(1)} s de vidéo, ${frames} images ; chargement ${(timing.chargement / 1000).toFixed(1)} s, plans ${(timing.plans / 1000).toFixed(1)} s (image par image ${(captureMs / 1000).toFixed(1)} s)${opts.planche ? ' ; planche ' + out.replace(/\.\w+$/, '') + '.jpg' : ''}`);
