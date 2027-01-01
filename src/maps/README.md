# Cartes

Chaque carte est un fichier JSON de ce dossier. Pour ajouter une carte, déposez un fichier ici : elle apparaît dans l'écran « Nouvelle partie » au prochain `npm run dev` ou `npm run build` (et donc au prochain déploiement). Aucune ligne de code n'est à modifier. Les tests (`npm test`, `src/maps.test.ts`) vérifient chaque fichier :

- chaque départ rejoint à pied les autres départs et chaque base ;
- chaque emplacement de base a la place pour un QG ;
- chaque ressource est sur un sol plat, à portée d'une base.

La carte par défaut est `origine-remastered` (`DEFAULT_MAP` dans `src/maps.ts`).

Les quatre premières cartes, `origine`, `carrefour`, `l-anneau` et `le-col`, ont été retirées du jeu : un lien, un choix gardé ou un replay qui nomme l'une d'elles joue sa version remastered (`RETIRED` dans `src/maps.ts`). Un tel replay peut ne plus suivre la partie enregistrée ; le jeu le dit avant de le lancer.

## Le fichier

```json
{
  "format": 3,
  "id": "ma-carte",
  "name": "Ma carte",
  "description": "Une phrase affichée sous les miniatures.",
  "size": 96,
  "players": [2],
  "symmetry": "rot180",
  "biome": "volcan",
  "terrain": [ … ],
  "bases": [ … ],
  "thumb": "data:image/png;base64,…"
}
```

| Champ | Rôle |
|---|---|
| `format` | Toujours `3` (depuis la 0.9.245, qui a mis la vignette dans le fichier). Les formats 1 et plus anciens ne sont plus lus : une carte du dossier d'un autre format est ignorée, avec un avertissement dans la console ; une carte importée est refusée, en le disant. Le format 2 est celui du fichier de travail de l'éditeur, que le jeu ne lit pas. |
| `thumb` | Obligatoire : la vignette de la carte dans le menu, une image PNG de 192 × 192 en data URL (`data:image/png;base64,…`), 120 Ko au plus. Le jeu ne la calcule jamais : l'éditeur la dessine à l'export, et `node tools/maps/vignettes.mjs` la redessine pour les cartes de ce dossier (Google Chrome sans fenêtre, avec le code du jeu, `src/mappicker.ts`). À relancer après chaque changement d'une carte : le test `src/mappicker.test.ts` échoue tant qu'une vignette manque ou ne correspond plus à sa carte (il compare le plan qu'elle dessine, `src/maps/vignettes/index.json`). |
| `id` | Identifiant unique ; il sert dans l'URL (`?map=les-ponts`) et dans les replays. |
| `size` | Côté de la carte en tuiles (la carte est carrée). Prenez une taille impaire si une base doit se trouver pile au centre d'une carte `rot90`. |
| `players` | Nombres de joueurs possibles, par exemple `[2]` ou `[2, 3, 4]`. Le menu n'ouvre pas plus de places que le plus grand. |
| `symmetry` | On ne décrit que la part du joueur 1, en haut à gauche ; le jeu la recopie par rotation pour les autres. `rot180` : deux parts (le joueur 2 en bas à droite). `rot90` : quatre parts, une par coin (à deux joueurs, ils sont dans les coins opposés et les deux autres coins restent des bases libres). `auto` : deux parts à deux joueurs, quatre au-delà. |
| `calm` | Facultatif : les points près desquels les bords irréguliers (`ragged`) restent droits. Par défaut, les deux bouts de chaque rampe. |
| `unbuilt` | Facultatif : les tuiles sous les parapets des salles de bain (planète `bains`), part du joueur 1 : on y marche, on n'y construit pas. Écrit par `node tools/maps/parapets.mjs`, à relancer après chaque changement de la carte ou de la pose des parapets (`src/render/parapets.test.ts` échoue sinon). Seulement sur la planète de la carte. |
| `border` | Facultatif : la bordure autour de la carte, 16 tuiles hors de la zone jouable, pour l'œil seulement. `{ "width": 16, "tiles": [ … ], "decor": [ … ] }`. `tiles` : une ligne par rangée de la carte et de sa bordure (`size` + 32), une tuile par caractère (`0`, `1`, `2` un niveau, `x` un gouffre, `v` un gouffre sans fond) ; celles de la carte ne sont pas lues. `decor` (facultatif) : tout le décor de la bordure, sans recopie par rotation, `[pièce, x, y, orientation en radians, taille]`, 2 000 pièces au plus ; `x` et `y` sont comptés dans la carte, donc négatifs à l'ouest et au nord. Les pièces permises sont celles de la planète (`BORDER_PIECES`, `src/borderpieces.ts`). Le jeu ne sème rien : il ne dessine que cette liste, et sans `decor` la bordure reste nue. L'éditeur pré-remplit la liste d'une bordure qui n'en a pas, et l'écrit à l'export. Seul s'y ajoute ce qui suit le terrain : la forêt au fond des gouffres des Jardins violets ; l'eau, les berges, les racines et l'herbe du Sanctuaire. L'ordre compte : la teinte de chaque pièce en dépend. Sur une autre planète que celle de la carte, la bordure reste nue. |
| `rocks`, `rocks4` | Facultatif : les tuiles sous les gros rochers du décor, part du joueur 1 (`rocks4` : à quatre parts, sur une carte `auto`). Un gros rocher ne se dresse que là ; ailleurs, une petite pierre le remplace. Écrit par `node tools/maps/rochers.mjs`, à relancer après chaque changement d'une carte ou de la pose du décor (`src/render/rochers.test.ts` échoue sinon). Seulement sur la planète de la carte. |
| `stones`, `stones4` | Facultatif : les gros rochers que la carte pose elle-même contre ses parois, part du joueur 1 (`stones4` : à quatre parts, sur une carte `auto`), `[sorte, x, y, tour en radians, taille]`, 200 au plus. Leurs tuiles doivent être dans `rocks` (`node tools/maps/rochers.mjs` les y met), sinon une petite pierre les remplace. Posés une fois par `node tools/maps/ajout-rochers.mjs <id>`, qui entame aussi les plateaux que personne n'atteint à pied (des `rect` à la fin de `terrain`) : les rochers couvrent tout le sol gagné, sinon le passage s'élargirait. |
| `biome` | La planète de la carte, comme un tileset : le menu ne propose pas d'en changer. Planètes communes : `desert` (Désert), `lune` (Lune), `alien` (Monde étrange), `glace` (Glace), `volcan` (Volcan), `ville` (Ville futuriste), `violet` (Jardins violets). Planètes spéciales, réservées à la carte dessinée pour elles : `asteroides`, `villenuit`, `sanctuaire`, `bains`. Un lien ou un replay d'avant les planètes par carte (`?biome=`) garde la planète qu'il nomme, sauf une planète spéciale. |

Coordonnées : `[x, y]` en tuiles, x vers l'est (la droite), y vers le sud (le bas), `[0, 0]` en haut à gauche.

### `terrain`

Une liste de formes, peintes dans l'ordre : chaque forme recouvre les précédentes. Tout commence au niveau 0, sans gouffre. Les niveaux vont de 0 (bas) à 2 (haut plateau). Un plateau sans rampe est infranchissable à pied (mesa).

| Forme | Champs |
|---|---|
| `octagon` | `at` (centre), `half` (demi-côté), `cut` (coins coupés). `ragged` (facultatif, une graine numérique) : bord irrégulier. |
| `rect` | `from`, `to` : les coins, inclus. |
| `circle` | `at`, `r`. |
| `band` | Bande diagonale : les tuiles où `|x + y × diag − offset| ≤ half`. Avec `diag: 1`, la bande va du bas à gauche vers le haut à droite ; avec `diag: -1`, du haut à gauche vers le bas à droite. |
| `polygon` | `points` : un contour quelconque, `[[x, y], …]` ; il prend les tuiles dont le centre est à l'intérieur. Pour des côtes irrégulières (îlots, arches). |
| `ramp` | `at` : la tuile de la rampe qui touche le haut. `up` (`N`, `E`, `S` ou `W`) : de quel côté est le haut. `width` : la largeur. `level` : le niveau du bas. Une rampe fait toujours 4 tuiles de long. |
| `tiers` | Un quart de gradins qui tourne entre deux rampes en biais, posées avant lui. `at` : le point où se croisent leurs lignes de pied. `up` (`N`, `E`, `S` ou `W`) : la direction entre les deux. `level` : le niveau du bas. |

Chaque forme, sauf `ramp` et `tiers`, prend aussi l'un de ces champs :

- `level` : elle élève le sol à ce niveau ;
- `chasm: true` : elle creuse un gouffre, infranchissable à pied mais survolé par les unités volantes ;
- `chasm: true, block: true` : un gouffre dessiné comme un pâté d'immeubles (Ville de nuit). Pour le jeu, c'est un gouffre comme un autre ;
- `fill: true` : elle rebouche un gouffre (ponts, îles). Avec `arch: true` en plus, la part qui passe au-dessus du gouffre est dessinée comme une arche naturelle. Sur Astéroïdes : mince au milieu, avec sa voûte au-dessus du vide. Sur les planètes au gouffre sans fond (les Jardins violets des Ponts) : un pont de pierre naturel géant, dessus en roche nue qui déborde sur les rives, flancs épais qui plongent dans le noir, sans décor dessus. Pour le jeu, c'est un sol comme un autre.

`streets` (facultatif, au niveau de `terrain`) : les rues peintes au sol, `[{ "points": [[x, y], …], "width": 10 }]`, la ligne du milieu en tuiles (positions, pas des tuiles : `[0, 39]` est le bord gauche de la carte, au milieu de la tuile 38-39). Seulement pour l'œil ; recopiées par rotation comme le terrain. La carte Ville de nuit est écrite par `tools/maps/ville-nuit.py`.

`biome` (facultatif, l'id d'une planète, par exemple `ville`) : la forme n'existe que sur cette planète.

`part` (facultatif, de 0 à 3, sauf sur une rampe) : la forme n'existe que dans cette part, comptée en quarts de tour depuis celle du joueur 1 (0 : la sienne ; 1 : celle d'un quart de tour, en haut à droite en `rot90` ; 2 : le demi-tour). C'est la brisure de symétrie d'une part : une dalle en moins, une fente. Le jeu vérifie que les parts restent à égalité de marche (voir plus bas).

`decor` (facultatif, au niveau de `terrain`, 200 au plus) : des pièces de décor que la planète dessine là où la carte les met, recopiées par rotation comme le terrain ; seulement pour l'œil, jamais dans le chemin. Une pièce au milieu exact de la carte, qui tourne sur elle-même, n'est dessinée qu'une fois. Champs : `kind`, `at` (une position, en tuiles), `dir` (N, E, S ou W), `size` (1 par défaut), `part` (comme pour une forme : la pièce seulement dans cette part).
- `arch` : une arche au-dessus d'un passage ; `gate` : un portique (deux piliers, un linteau). `dir` est le sens dans lequel on passe dessous.
- `octahedron`, `cube`, `shard`, `ring` : un octaèdre, un cube, un éclat, un anneau incliné, qui flottent et tournent lentement.
- `fall` : une grande chute d'eau, `cascade` : des cascades en escalier ; `dir` est le sens où l'eau s'écoule, `size` la largeur en tuiles.
- `overflow` : une fine nappe d'eau sur le sol, où l'on marche ; `islet` : un îlot carrelé dans un bassin. Ces deux-là sont des zones : `at` et `to` sont leurs tuiles d'angle, comme `from` et `to` d'un `rect`.

Les Bains (`bains`) dessinent ces pièces ; sur cette planète, un gouffre est un bassin d'eau turquoise.

Le gouffre prend l'aspect de la planète : une crevasse dans le désert et sur la Lune, une faille sombre sur le Monde étrange, un glacier en creux sur la planète de glace, et le vide de la ville basse sur la Ville futuriste.

### `bases`

La liste des emplacements de base du joueur 1, dans l'ordre où l'IA s'étend. Les bases marquées `"start": true` sont les départs de la part du joueur 1, de 1 à 4, dans l'ordre du fichier. Les parts se remplissent d'abord : sur deux parts, les joueurs 1, 3, 5 et 7 prennent les départs de la première, dans cet ordre, les joueurs 2, 4, 6 et 8 ceux de l'autre (trois départs par part : un 3 contre 3 ; quatre : un 4 contre 4). Il faut au moins autant de départs, parts comprises, que de joueurs.

| Champ | Rôle |
|---|---|
| `hq` | La tuile en haut à gauche du QG (5 × 5 tuiles). |
| `workers` | Facultatif : la tuile des premiers ouvriers. Par défaut, juste à droite du QG. |
| `minerals` | Les tuiles de minerai : 10 par base (l'équilibreur, 26/11 : 10 gisements de 2 500). Le QG (4 × 4, placé dans les 5 × 5 de `hq`) doit pouvoir se poser à au moins 2 cases libres de tout minerai : le jeu refuse de le poser plus près, et un test vérifie que chaque base garde cette place. |
| `wells` | La tuile en haut à gauche de chaque puits d'énergie (3 × 3 tuiles) : 2 par base (l'équilibreur, 28/11), un test le vérifie. Le centre partagé de Carrefour en a 4 : son fichier en donne un, fait une fois par quart (l'équilibreur, 23/12). |

L'IA prend d'abord ses propres bases, dans l'ordre du fichier, puis les autres bases libres, les plus proches d'abord. Elle ne prend jamais une base plus proche du départ d'un adversaire que du sien. Une base posée au centre exact d'une carte `rot90` (de taille impaire) n'existe qu'une fois, partagée entre tous les joueurs.

### `seats` et `units` (facultatifs)

Pour un scénario ou une campagne. Les cartes du jeu n'en ont pas : sans ces champs, une partie se joue comme avant.

`seats` : une entrée par joueur, le joueur 1 d'abord (4 au plus). Chaque champ est facultatif.

| Champ | Rôle |
|---|---|
| `race` | `humains`, `z`, `isdaris` ou `dieux` : la race que ce joueur joue, quel que soit le choix du menu. |
| `minerals`, `energy` | Minerai et énergie de départ (0 à 100 000). Par défaut : ceux des règles. |
| `forbid` | Les unités, bâtiments et recherches interdits à ce joueur (ids du jeu, 300 au plus). Ils sont grisés dans l'interface avec « Interdit sur cette carte. », refusés par la simulation, et l'IA ne les demande pas. |
| `team` | L'équipe de ce joueur, de 0 à 7, quel que soit le choix du menu. Les joueurs d'une même équipe partagent leur vision et ne se combattent pas. |

`units` : les unités et bâtiments présents au départ, 200 au plus. Ils sont donnés **pour toute la carte**, sans rotation : `{ "type": "caserne", "owner": 0, "at": [20, 14] }`. `owner` est un joueur (0 pour le joueur 1) ou `-1` pour un neutre ; les unités d'un joueur absent de la partie ne sont pas posées. `at` est la tuile d'une unité, ou la tuile en haut à gauche d'un bâtiment, qui est posé déjà construit. Les neutres restent passifs.

`triggers` : les régions, variables et déclencheurs que la partie exécute (`src/sim/scenario.ts`), sur toute la carte, sans rotation. Le format et les règles sont décrits dans `docs/declencheurs.md` ; l'éditeur de cartes les écrit (menu Déclencheurs). Une table mal formée, hors bornes, d'un type inconnu ou dont un nom ne renvoie à rien est refusée.

L'éditeur de cartes (`/xcraft/editeur/`, menu Fichier › Exporter pour le jeu) écrit ces champs.

## Importer une carte

Le bouton « Importer une carte », sous les cartes de l'écran « Nouvelle partie » (et du Bac à sable), lit un fichier `.json` de ce format sans passer par le dossier : par exemple une carte faite avec l'éditeur. Le fichier est une donnée venue de l'extérieur : le jeu le vérifie champ par champ (`src/mapcheck.ts`) et refuse, avec la raison, tout ce qui sort de ces bornes :

| Quoi | Borne |
|---|---|
| Fichier | 160 Ko au plus, du JSON (la vignette en fait la plus grosse part) |
| `format`, `thumb` | `format` vaut 3 ; `thumb`, une image PNG en data URL, 120 Ko et 512 × 512 pixels au plus |
| Champs | seulement ceux décrits ici, nulle part un champ inconnu |
| `id` | 1 à 32 lettres minuscules, chiffres ou tirets |
| `name`, `description` | 40 et 200 caractères au plus, sans `<`, `>`, `"` ni `&` |
| `size` | entier de 32 à 160 |
| `players` | 1 à 7 nombres de joueurs, de 2 à 8, sans doublon |
| `biome` | une planète connue (voir plus haut) |
| `terrain` | 600 formes au plus ; un `polygon` ou une rue, 256 points au plus ; chaque forme fait exactement une chose (`level` de 0 à 2, `chasm` ou `fill`). Pour que la carte ne soit pas plus longue à construire qu'avec les 300 formes d'avant : 76 800 au plus en comptant 1 par forme et 1 par point de polygone ; 300 octogones `ragged` au plus, et au plus 45 000 pour leur nombre × les points calmes (`calm`, sinon 2 par rampe) |
| `decor` | 200 pièces au plus |
| `bases` | 1 à 16 bases, dont 1 à 4 de départ ; 32 minerais et 4 puits au plus par base |
| Coordonnées | toutes sur la carte : une tuile de 0 à `size - 1`, un QG de 0 à `size - 5`, un puits de 0 à `size - 3` ; les points (polygones, centres, rues) de 0 à `size` |

Le jeu vérifie ensuite qu'elle se joue, à chaque nombre de joueurs qu'elle propose : chaque départ a son QG, rejoint les autres départs et chaque base à pied ; chaque base libre a la place pour un QG ; chaque minerai et chaque puits est sur un sol plat, au-dessus d'aucun gouffre, sans chevaucher autre chose, à moins de 12 cases d'une base, et s'atteint à pied. Si une forme est limitée à une part (`part`), chaque départ doit être à la même distance de marche que celui du joueur 1 de chacune de ses bases et du départ de la part suivante. Sinon la carte est refusée avec la raison (par exemple « À 2 joueurs : la base en (24, 24) n'est pas reliée aux départs. »).

Une carte acceptée prend l'id `import-<id>` (jamais celui d'une carte du jeu) et reste dans ce navigateur (20 au plus). Elle apparaît dans la liste, marquée « importée », et le bouton « Supprimer cette carte » l'efface quand elle est choisie.

- **Partie entre amis** : quand l'hôte choisit une carte importée, son fichier part vers l'invité avant la partie, qui le vérifie de la même façon et le garde. Si l'invité a déjà une autre carte du même id, la sienne reste telle quelle et celle de l'hôte est gardée à côté, sous l'id suivi de six lettres de son empreinte. Les cartes reçues d'amis sont gardées à part, les 5 dernières seulement (la plus ancienne est remplacée), et ne comptent pas dans les 20 imports du joueur ; un salon ne vérifie pas plus de 10 cartes différentes. Les deux comparent ensuite l'empreinte de la carte (son contenu, ni son id ni sa vignette) ; si elles diffèrent, la partie ne démarre pas.
- **Replays** : le replay d'une partie sur une carte importée emporte la carte entière (`carte`) sauf sa vignette (`thumb` vide : un replay ne la montre pas), vérifiée de nouveau à la lecture. Il se rejoue donc dans un navigateur qui ne l'a jamais eue. Un replay d'avant le format 3 sur une carte importée est refusé (sa carte est au format 1) ; sur une carte du jeu, il se relit comme avant (il ne la porte pas, il la nomme).
- **Cartes importées avant le format 3** : gardées par le navigateur à l'ancien format, elles ne se relisent plus. Au chargement du jeu, elles sont effacées du navigateur (un avertissement dans la console), sans gêner le menu. Une carte refusée pour une autre raison est seulement ignorée, et reste rangée. Qui a gardé le fichier d'éditeur d'une ancienne carte peut la réexporter depuis l'éditeur.
