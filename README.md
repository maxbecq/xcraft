# Xcraft

RTS jouable dans le navigateur, en 3D isométrique façon StarCraft 1, d'après le projet Xcraft (voir `ROADMAP.md`).

**Jouer :** https://maxbecq.github.io/xcraft/
**Regarder deux IA s'affronter :** https://maxbecq.github.io/xcraft/?spectate&speed=2
**Isdaris contre Isdaris :** https://maxbecq.github.io/xcraft/?spectate&speed=2&camp=isdaris&adversaire=isdaris

## Camps jouables

- **Humains** (récup', Mad Max / Terran) : Serf, Auxiliaire, Légionnaire-scieur, Soigneur, Phalangiste (grenades alchimiques, portée 6, fort contre les bâtiments ; demande une Forge) ; Conseil des Échevins, Grenier, Caserne, Mine (sur puits énergétique, produit l'énergie, coûte 4 de logistique), Forge, Tour alchimistique (détecte les unités invisibles et tire sur les unités volantes : 40 dégâts, portée 8), Fortin (demande une Caserne : quatre soldats s'y abritent par clic droit, hors d'atteinte, et tirent avec une case de portée en plus ; « Débarquer » les fait sortir, et ils sont éjectés si le Fortin tombe). Bâtiments avancés (menu `V`), d'après la notice 1.2-1 : **Métallurgie** (demande une Forge) qui produit le **Bourdon** (dirigeable, détecte les invisibles, grenades fortes contre les bâtiments, air et sol) et le **Char Pégase** (canon lourd, fort contre les bâtiments, au sol) ; **Alchimisterie** (demande une Forge) qui forme l'**Alchimiste** (détecte les invisibles, cocktails à portée 6) ; **Créaturium** (demande une Caserne) qui dresse le **Plésiosaure** (saurien volant à baliste, contre le sol), l'**Ankylosaure** (lent, blindé, écrase les bâtiments) et l'**Allosaure** (énorme, dévore l'infanterie), et ouvre le **Belluaire** à la Caserne (cavalier à hallebarde, redoutable contre l'infanterie, faible contre les bâtiments). Leurs capacités et les améliorations de la notice viendront ensuite.
  - **Forge** : améliorations en 3 niveaux (attaque corps à corps, attaque à distance : +10 % des dégâts de base par niveau, au moins +1 ; armure infanterie : +1 par niveau), 250/350/450 minerai et autant d'énergie, recherchées dans sa file comme des unités ; le niveau 2 demande deux Casernes, le niveau 3 aussi une Tour alchimistique (bouton grisé, la raison dans son info-bulle). **Observation céleste** (`O`, 50 énergie) : révèle une zone et y détecte les invisibles pendant 10 s.
  - Capacités : Auxiliaire **Stimulant** (`T`, −10 PV, attaque et marche 50 % plus vite 8 s), Légionnaire **Charge** (`C`, vitesse doublée 3 s), Soigneur **Peau de roc** (`R`, l'allié le plus blessé à 4 cases subit 5 dégâts de moins par coup pendant 35 s).
- **Isdaris** (SF Art déco) : Robot moissonneur, Archer, Créature (régénère), Druide, Assassin (invisible en permanence, tue un ouvrier d'un coup, mais 70 de bouclier au lieu des 210 du mod : quatre Auxiliaires le battent une fois détecté) ; Obélisque (**Rappel**, `R`, 100 énergie, recharge 60 s : jusqu'à 8 unités de l'armée à 5 cases du point visé se figent 4 s puis apparaissent autour de l'Obélisque, étourdies 4 s), Émetteur, Réserve psy, Portail, Récepteur, Orbe plasma (défense contre les unités au sol et volantes, détecte les invisibles), Nano-assembleur (demande un Portail) qui produit le Chasseur Discobole (disque de plasma, portée 6, 40 dégâts, au sol) et la **Chimère** (volante, blaster ionique 21 dégâts par seconde, portée 5, air et sol). Transformations sur place, depuis la file du bâtiment : Récepteur → **Récepteur armé** (600 minerai, arc de plasma portée 7, garde son énergie), Émetteur → **Pylône sanglant** (500/350, demande un Nano-assembleur à la place de l'Orbe de commandement du mod : 200 dégâts toutes les 6,6 s à portée 10, au sol). Boucliers psy (absorbent les dégâts, se rechargent hors combat, vite près d'une Réserve psy). Bâtiments matérialisés depuis l'orbite par un grand rayon venu de l'Obélisque le plus proche : le robot est libre aussitôt, le bâtiment se construit seul, et doit être dans un champ d'énergie (Obélisque, Émetteur) sauf l'Obélisque et le Récepteur. Un Émetteur doit toucher de sa zone le réseau relié à l'Obélisque : coupé du réseau (relais détruit), il n'alimente plus rien. Les zones d'émission épousent le terrain (vives pendant le placement) et les rayons de lumière montrent le réseau.
- Ressources : minerai (récolté par les serfs) et énergie (produite par les mines).
- Brouillard de guerre : on ne voit pas en haut d'une falaise depuis le bas.
- Aérien : les unités volantes vont en ligne droite par-dessus falaises et bâtiments et voient par-dessus les falaises. Les armes de mêlée ne les touchent pas, ni les armes « au sol » du mod (Phalangiste, Druide, Chasseur Discobole, Pylône sanglant) ; les autres tirs à distance oui. Face à des volants, l'IA ne produit plus que des unités qui les touchent et ajoute des défenses anti-air.
- Invisibilité : une unité invisible n'est vue ni ciblée par l'adversaire que près d'un de ses détecteurs (Tour alchimistique, Orbe plasma, Observation céleste). Ses propres unités invisibles sont dessinées translucides.
- Victoire : détruire tous les bâtiments adverses.
- IA : trois difficultés (facile, normale, difficile) par handicap de récolte (70 %, 100 %, 130 %). Elle défend toute sa base (sa vague revient si elle est en infériorité chez elle, les ouvriers repoussent un petit raid sans armée), vise d'abord le QG ennemi et ses ouvriers, et replie un groupe qui se ferait massacrer (les Isdaris plus tôt : leurs boucliers se rechargent). Les Assassins vont seuls chasser les ouvriers. Les unités qui frappent un bâtiment se tournent vers un ouvrier puis un soldat qui arrive. En spectateur, aucun ordre n'est possible.
- Multijoueur à deux en ligne : « Nouvelle partie », joueur 2 « Ami en ligne », puis donner le code affiché (ou le lien) à l'adversaire, qui le saisit dans « Rejoindre une partie ». Les deux navigateurs se relient directement (WebRTC, mis en relation par le serveur public de PeerJS : ni compte ni serveur à nous) et font tourner la même simulation : chaque tick, chacun envoie ses ordres, exécutés 4 ticks plus tard (200 ms) des deux côtés ; un tick attend les ordres de l'autre (`src/net.ts`). Les états sont comparés toutes les 5 s ; un silence de 10 s affiche « Connexion perdue ». Le menu ne met pas la partie en pause. Certains réseaux (entreprise, 4G) bloquent la liaison directe sans relais TURN, non fourni.
- De 2 à 4 joueurs (« Nouvelle partie » : chaque joueur vous, une IA ou fermé, en équipes à partir de 3) sur une carte à quatre bases en coin, la même tournée d'un quart de tour ; à deux, la carte d'origine. Les alliés partagent leur vision et ne s'attaquent pas ; la dernière équipe debout gagne. L'IA ne bâtit plus à moins de deux cases d'une rampe (elle murait parfois sa propre base) et une unité qui ne peut pas atteindre sa cible (sous une falaise) passe à autre chose. Le multijoueur en ligne reste à deux pour l'instant.
- Planètes : Désert, Lune (régolithe gris, dunes, rien que des pierres), Monde étrange.

Stats issues du mod SC2 « XC Mod 1.53 ».

## Contrôles

| Action | Commande |
|---|---|
| Sélectionner | clic gauche, rectangle, `Maj` pour ajouter |
| Déplacer / récolter / attaquer / ralliement | clic droit |
| Attaquer, attaque-déplacement | `A` puis clic |
| Stop / Construire / Avancé (ouvrier) / Annuler | `S` / `B` / `V` / `Échap` |
| Groupes | `Ctrl`+`1`…`9`, rappel `1`…`9` (deux fois : centrer) |
| Caméra | flèches, bords de l'écran, minimap, glisser avec le clic molette, deux doigts sur le trackpad ; molette ou pincer pour zoomer |
| Toute l'armée | `F2` ou bouton ⚔ Armée |
| Menu et pause | `F1`, `F10` ou bouton ≡ Menu (reprendre, contrôles, recommencer, quitter) |

**Sur téléphone ou tablette** (en portrait ou en paysage) : tap pour sélectionner puis tap pour donner l'ordre, double tap pour toutes les unités du même type à l'écran, glisser un doigt pour déplacer la vue, pincer pour zoomer, appui long puis glisser pour un rectangle de sélection.

Paramètres d'URL : `?play` (sans écran titre), `?ai=easy|normal|hard` (difficulté), `?spectate` (IA contre IA, sans brouillard, avec l'interface du camp `camp` ; `?ai0=` et `?ai1=` donnent la difficulté de chaque IA), `?speed=4` (vitesse ×4), `?replay` (revoit la dernière partie ; le menu propose aussi « Revoir la dernière partie » et « Ouvrir un replay… », et le menu pause « Enregistrer le replay »), `?lowfx` (sans post-traitement, pour les petites machines), `?noink` (sans le trait encré façon BD), `?biome=desert|lune|alien` (planète), `?camp=humains|isdaris` et `?adversaire=humains|isdaris` (factions) — aussi au choix dans le menu : « Nouvelle partie » ouvre un écran où l'on règle chaque joueur (camp, vous ou IA facile, normale, difficile), la planète et, entre deux IA, la vitesse.

## Développement

```bash
npx -y npm@11.6.2 install   # npm 10 plante sur l'installation de vitest
npm run dev                 # http://localhost:5173/xcraft/
npm test                    # simulation, pathfinding, économie, combat, IA
npm run balance             # rapport minute par minute d'une partie IA contre IA
npm run balance:big         # équilibre des factions sur 98 parties
npm run models              # régénère les modèles .glb et les icônes avec Blender ($BLENDER, sinon /Applications/Blender.app)
```

Architecture :

- `src/sim/` : simulation déterministe en entiers (virgule fixe, 20 ticks/s), pilotée uniquement par des commandes. Prête pour les replays et le multijoueur lockstep.
- `src/ai/` : IA qui joue par commandes, comme un humain.
- `src/render/`, `src/game/` : rendu Three.js, HUD et contrôles. Le rendu lit la simulation et ne la modifie jamais.
- `tools/blender/models.py` : modèles low-poly générés par script (Blender 5.3, sans interface), membres animables séparés, décors (`doodads.glb`) et icônes du HUD. La matière nommée `team` prend la couleur du joueur.
- `tools/meshy/` : personnages générés par IA, avec les clés `OPENAI_API_KEY` et `MESHY_API_KEY` dans l'environnement. `sketch.mjs` dessine un concept (gpt-image-2), `img3d.mjs` en fait un modèle texturé (Meshy image-to-3D), `rig.mjs` ajoute squelette et animations, `pack.py` (Blender) regroupe les clips et réduit la texture dans `public/models/<type>-meshy.glb`. `repaint.mjs` repeint un rendu d'un ancien modèle Blender en concept (bâtiments humains, pour garder leurs formes simples), `gen.mjs` (texte vers 3D) et `prop.py` servent aux armes, accrochées à l'os de la main droite. Les bandes bleues de la texture prennent la couleur du joueur. `CHARACTERS` et `STATIC_MESHY` (`src/render/units.ts`) listent les unités qui utilisent ces modèles (toutes aujourd'hui), `?proc` revient aux modèles Blender. `icons.py` (Blender) rend les icônes du HUD depuis ces modèles, `upgrade-icons.mjs` et `.py` celles des améliorations de la Forge. `compress.sh` finit chaque modèle (textures 512 px en WebP, maillage compressé meshopt : environ trois fois plus léger). `thin.mjs <ratio>` allège ensuite le maillage des unités et des armes (0.25 : environ 4 000 sommets par personnage), pour les grandes batailles. Les robots, créatures et bâtiments passent par `normalize.py`, sans squelette (`FOOTPRINT=<largeur>` cale un bâtiment sur son emprise au sol). Les textures humaines, ternes, sont ravivées dans le shader (saturation et lumière). Un seul job GPU à la fois sur la machine : `local3d.py --gpu blender …` prend le verrou `~/Documents/INFORMATIQUE/Xcraft/3d-local/gpu.lock`, ou attend son tour, puis lance la commande. TRELLIS n'est plus utilisé depuis le 29/12/2026 : `trellis.py` et les autres modes de `local3d.py` (image vers 3D, `--queue`) ne servent plus.
- `tools/film/film.mjs` : banc de tournage des vidéos de contrôle (DA, effets). Une commande ouvre une petite carte plate avec le sujet au milieu, sans menu ni partie, et enchaîne des plans prédéfinis (`proche`, `jeu`, `marche`, `virage`, `attaque`, `mort`, `construction`, `nuit`, `ralenti`, `basse`) : `node tools/film/film.mjs --sujet thor --plans proche,jeu,attaque --duree 4 --sortie thor.mp4 --planche`. Le temps du jeu avance à pas fixe, image par image, avec le dessin même de la partie : la vidéo est fluide et muette, la planche (`--planche`) donne une image-clé par plan. Mode d'emploi en tête du script. Il lance lui-même un serveur de dev et prend `playwright-core` et Chromium là où ils sont déjà installés, sans rien télécharger.
- `src/render/` : terrain texturé procédural (falaises rocheuses inclinées, diagonales lissées), décors instanciés, particules, post-traitement (occlusion ambiante GTAO, trait encré et étalonnage façon BD peinte, bloom, tone mapping ACES, SMAA). Les modèles sont « peints » en couleurs de sommets dans Blender (rehauts sur les arêtes, dégradés).
- Sons : bruitages synthétisés en WebAudio. La musique sera ajoutée à part.
- `src/balance.json` : tous les chiffres d'équilibrage, édités par l'équilibreur (voir [BALANCE.md](BALANCE.md)).
- `src/data.ts` : ce que sont les unités et bâtiments (noms, rôles, capacités, arbre technologique).
