# Interface mobile : décisions (validées le 03/12/2026)

Spécification pour le chantier d'implémentation, tirée des maquettes v3 de ce dossier (`maquette.html`, `planche.html` ;
rendus PNG dans `xcraft-revues/mobile-maquettes/`). Elle vaut pour les écrans tactiles seulement (`body.touch` /
`body.tactile`) ; l'interface de bureau ne change pas.

Les tailles sont données en px CSS pour un iPhone de 390 × 844 (portrait) et 844 × 390 (paysage).

## Ce qui disparaît en tactile

- **La console du bas.**
- **Le menu circulaire** (`radial.ts`, appui long), en portrait comme en paysage. La bulle de commandes le remplace.
- **La séparation « Construction / Avancé »** des Serfs Humains et de tous les ouvriers : une seule liste.

## Menu de construction : l'arbre (décidé le 03/12)

L'utilisateur a choisi l'**arbre technologique (5b)** pour le menu de construction plein écran (« Pour le gameplay
mobile, je choisis arbre technologique »). La liste (5) n'est pas retenue.

- Les cartes sont rangées par prérequis et les liens sont tracés.
  - Prérequis en haut en portrait, à gauche en paysage.
  - Cartes de 84 × 124 px en portrait, 170 × 60 en paysage.
  - L'arbre défile s'il déborde (fondu au bord) et se pince à deux doigts pour zoomer (de 60 à 140 %).
- L'arbre est tiré des prérequis de `data.ts` (`src/game/techtree.ts`), sans liste écrite à la main par camp.
  - **Humains** : le Grand Conseil apparaît comme évolution du Conseil, car le Marché le requiert.
  - **Z** : le Pod porte ses ajouts (Plate-forme, Tourelle) ; les trois centres requièrent un Pod ; l'Intelligence
    suprême est l'évolution de l'Intelligence et requiert les trois centres.
  - **Isdaris** : la lignée Portail, Nano-assembleur, Orbe de commandement, Trône.
  - **Dieux** : les dieux requis par un bâtiment (Osiris pour la Fontaine, Frigg pour l'Artefacterie, un parmi Thor,
    Seth, Apollon pour le Temple) apparaissent comme cartes, reliées à l'Asgaard qui les invoque.
  - Un prérequis « un parmi » (Tour alchimistique, Temple) a des liens pointillés.
  - Ce qui n'est pas constructible (évolution, ajout, dieu) est une carte en tirets, non cliquable.

## Ce qui reste tel quel

- **La fine barre du haut** : temps, minerai, énergie, population.
- **Les actions rapides** en colonne sur le bord, côté pouce : ☰, armée, base, ouvriers oisifs, production, groupes.
  Elles sont à droite pour un droitier et à gauche avec l'option Gaucher.
  - Portrait : boutons de 46 px, groupes 1 et 2.
  - Paysage : boutons de 46 px, un seul groupe (« 1 »), pour tenir en hauteur.
- **La minicarte**, avec son agrandissement par appui long.
  - Portrait : 112 px, coin bas, côté opposé au pouce.
  - Paysage : 108 px, en bas de la colonne du panneau d'infos.

## Règles communes

- **Textes** : 12 px au moins partout, chiffres des tuiles compris.
- **Gaucher** : tout est en miroir (panneau d'infos, minicarte, actions rapides, liste de production). L'îlot de la
  caméra garde sa marge.
- **Tuiles de commande** : icône d'unité ou d'amélioration plein cadre, coût en bandeau en bas (minerai, puis énergie).
  - Prérequis manquant : tuile grisée avec un cadenas, jamais masquée.
  - Nombre en file : chiffre en haut à droite.
  - Progression : trait bleu en bas de la tuile.

## Écrans

### 1. Sélection : panneau d'infos allégé

- **Contenu** : portrait du bâtiment ou de l'unité, nom, production en cours (icône, barre, secondes restantes) et file
  d'attente.
- **Ce qui ne s'affiche pas** : ce qui se voit déjà en jeu, comme les points de vie en chiffres (la barre de vie est
  au-dessus du bâtiment).
- **Portrait** : en bas, à côté de la minicarte, de la même hauteur qu'elle (112 px).
- **Paysage** : colonne de 200 px au-dessus de la minicarte, à gauche pour un droitier et à droite pour un gaucher.
  Masqué quand rien n'est choisi.

### 2. Bulle de commandes près du bâtiment (remplace le menu circulaire)

- **Ouverture** : un toucher sur un bâtiment ou une unité qui produit ouvre ses commandes dans une bulle collée à lui :
  produire, évoluer, ralliement.
- **Position** : **toujours au-dessus**, 16 px au-dessus du haut du modèle, pointe vers lui. Jamais en dessous, où le
  pouce la cacherait.
- **Placement horizontal** : centrée sur le bâtiment, puis ramenée entre le panneau d'infos (ou le bord) et les
  actions rapides.
- **Portrait** : tuiles de 62 px, 4 par rangée.
- **Paysage** : tuiles de 50 px, une seule rangée, soit environ 92 px de haut.
- **Manque de place au-dessus** : la caméra glisse vers le bas, juste assez pour la bulle, en environ 0,2 s, puis la
  bulle s'ouvre. Elle glisse seule et seulement dans ce cas.
- **Fermeture** : un toucher ailleurs ferme la bulle sans donner d'ordre sur la carte.

### 3. Ouvrier : tiroir du bas

- **Ouverture** : un ouvrier choisi fait sortir un tiroir du bas.
- **Contenu** : un grand bouton « Construire » (pleine largeur, 56 px en portrait, 50 px en paysage) et les autres
  commandes en tuiles de 52 px en portrait et 46 px en paysage : Bouger, Stop, Tenir, Patrouille, Attaquer, Ramener.
- **Position** : pleine largeur en portrait. En paysage, entre le panneau d'infos et les actions rapides.
- **Autres unités** : celles qui ne produisent pas ont aussi leurs commandes dans ce tiroir.

### 4. Production simplifiée

- **Liste** : tout ce que le joueur peut produire maintenant, toujours visible, côté pouce, collée aux actions
  rapides.
- **Groupes** : par type de bâtiment producteur, en tête l'icône du bâtiment et leur nombre (« ×2 »).
- **Portrait** : une colonne de tuiles de 56 px.
- **Paysage** : deux colonnes de tuiles de 50 px ; l'en-tête de groupe occupe la première case.
- **Un toucher** met l'unité en file dans le bâtiment de ce type le moins occupé. Un message court dit lequel
  (« … mis en file à la Caserne 2, la moins occupée »).
- **Logique existante** : `hud-altprod.ts` fait déjà ce tri (ordre `train` envoyé à tous les producteurs du type).

### 5. Construction plein écran, translucide (arbre)

- **Ouverture** : au toucher de « Construire ».
- **Fond** : voile sombre d'environ 50 % avec un léger flou ; le jeu reste visible au travers. La barre des ressources
  reste au-dessus.
- **Arbre (5b)** : voir « Menu de construction : l'arbre » plus haut. Une seule liste, sans « Construction / Avancé ».
- **Carte** : image du bâtiment (64 px en portrait, 54 px en paysage), nom, coût, durée et nombre déjà construit
  (« ×2 »). Ce qui est verrouillé reste visible, grisé, avec « Requiert : … » en clair.
- **En-tête** : « Construire », une ligne d'aide et un bouton « Fermer » (retour au tiroir de l'ouvrier).
- **Après le choix** : on pose le bâtiment sur la carte.

### 6. Autres camps

Mêmes règles dans la charte de chaque camp : maquettes Z de la bulle (Plate-forme) et de la production simplifiée.

## Comportements décidés en plus (03/12)

- **Appui long** : il fait comme un toucher. Il n'a plus de rôle propre depuis la fin du menu circulaire.
- **Grands téléphones et tablettes** : les tuiles, cartes et boutons gardent les tailles ci-dessus. Ils ne sont pas
  agrandis en proportion de l'écran.

## Implémentation dans le jeu (03/12)

- **Fichiers** : `src/game/hud-mobile.css` (mise en page, `body.mobile`, posée sur tout écran tactile),
  `src/game/techtree.ts` (arbre), `src/game/mobile.ts` (bulle, producteur le moins occupé). L'interface tactile
  reprend la bulle, la production par type et l'arbre de l'interface expérimentale de bureau (`hud-alt.ts`,
  `hud-altprod.ts`, `hud-card.ts`), sans en changer le comportement sur ordinateur.
- **Écarts assumés** :
  - Les dieux qui invoquent (unités qui produisent) gardent leurs commandes dans le tiroir du bas, pas dans une bulle :
    un toucher ailleurs les ferait bouger.
  - L'appui long sur la carte, sans rien sous le doigt et avec des unités choisies, trace toujours un cadre de
    sélection. L'appui long ne place plus le point de ralliement : il est dans la bulle.
  - Double toucher sur un sol vide, puis glisser sans relever : le même cadre (point 613). L'ordre de déplacement d'un
    toucher sur le sol part tout de suite (point 706, il attendait 0,25 s) ; si un cadre suit, les unités reprennent ce
    qu'elles faisaient (`src/game/takeback.ts`).
  - Les options tactiles « menu en étoile » et « replier les panneaux » sont retirées.
