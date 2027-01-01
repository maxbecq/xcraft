# Équilibrage

Tous les chiffres d'équilibrage du jeu sont dans [`src/balance.json`](src/balance.json). Le code n'en contient aucun : modifier ce fichier suffit.

## Proposer un changement

1. Sur GitHub, ouvrir `src/balance.json` et cliquer sur le crayon (« Edit this file »).
2. Changer les valeurs.
3. « Commit changes… », choisir « Create a new branch » et ouvrir la pull request.
4. Attendre le commentaire du bot (environ une demi-heure). Il joue 98 parties IA contre IA par paire de camps (Humains-Isdaris, Z-Humains, Z-Isdaris) avec les chiffres de `main` puis avec ceux de la PR, et compare les victoires, la durée des parties et les unités produites.
5. Si les tests échouent, le fichier est invalide : une virgule manquante, une valeur absente ou un nom d'unité mal écrit. Le message d'erreur nomme la ligne fautive.
6. Le programmeur relit et fusionne la PR.

Plusieurs changements d'un coup rendent le résultat difficile à lire : mieux vaut une idée par PR.

Les parties IA contre IA mesurent l'équilibre entre IA, pas entre joueurs. Elles se terminent vers 10 à 14 minutes : les unités de fin de partie (sauriens, Char Pégase, Chimère, Discobole) y apparaissent peu. Il faut aussi les essayer en jeu.

## Valeurs provisoires

Les mécaniques ajoutées après l'audit du 20 novembre 2026 (réparation du Serf et de l'Esprit, sorts de la Cuve, mines du Pégase, Festin, Danse du soldat, Bouclier de plasma, délai du Canon orbital, Gravité alourdie, Lumière ardente, Jet de sable, bonus de Seth, fantômes, souffle de l'Élémentaire de feu) ont leurs chiffres dans `balance.json` ; ceux qui n'ont pas de source sont listés comme provisoires dans `docs/audit-mecaniques-2026-11-20.md` (« Suivi de la phase 2 »).

Les unités ajoutées d'après la notice 1.2-1 reprennent les valeurs du mod SC2, adaptées au jeu par le programmeur ; elles attendent l'équilibrage : `metallurgie`, `bourdon` (le mod ne lui donnait pas d'arme), `pegase`, `alchimisterie`, `alchimiste`, `creaturium`, `plesiosaure`, `ankylosaure`, `allosaure`, `belluaire`. Le bonus du mod contre l'infanterie légère ou biologique n'existe pas encore dans le jeu : il est intégré aux dégâts de base, et `vsMechanical` ne joue que contre les bâtiments.

Le camp **Z** (les Machines) a pour référence la fiche de l'équilibreur de septembre 2010, `Old_Project/Version mod starcraft2/Fiches préparatoires 2010 (équilibreur)/Z.doc`, pour ses chiffres et son fonctionnement (comparaison : `fiche-z-2010-et-donnees-2008.md` (hors dépôt)). Le mod SC2 n'a pas ce camp. Depuis le 18 novembre, `drone`, `dronecombat`, `quadripode`, `hexapode` et `coleoptere` reprennent cette fiche, avec des dégâts ramenés à 12 (15 pour l'Hexapode) : Z – Humains 52 – 42, Z – Isdaris 50 – 46. Les bâtiments, add-ons, recherches et prérequis suivent aussi la fiche (Intelligence centrale et suprême, Pod et Pod supérieur, Plate-forme et Tourelle en add-ons du Pod, Centre de socles, Centre d'armement, Centre de recherche, Centre d'optimisation ; creep de l'Intelligence et du Pod supérieur seulement, à 1 PV/s, sans obligation d'y construire ; aucune détection). Mesure de cette étape, à dégâts inchangés : Z – Humains 19 – 78, Z – Isdaris 20 – 78, Z – Dieux 50 – 16 (32 nuls). Restent calqués sur les autres camps : les dégâts des armes (`weapons`), l'arme de la Tourelle, `ai.army.z` et `ai.kits`.

Ajoutées la nuit du 16 au 17 novembre, d'après la notice 1.2-1, toutes provisoires (valeurs du mod quand il en a, sinon de l'auteur du code) :
- **Humains** : `marche`, `grandconseil`, `grandealchimisterie`, `cuve`, `cadavre`, `scarabee`, et les recherches (`vehicles1` à `3`, `skin1` à `3`, `canonsscies`, `cuirasse`, `scieassaut`, `lamesempoisonnees`, `chargenapalm`, `observation`, `croissance`, `pillage`, `entrainementgroupe`, `armeschimiques`, `cocktail`, `regenerant`, `acide`, `oeilpercant`, `dressageallosaures`, `trebuchet`, `charlourd`, `decollage`, `chargement`, `scarabeassaut`).
- **Isdaris** : `baliste`, `espion`, `dragon`, `voyageur`, `behemoth`, `orbecommandement`, `trone`, `deflecteur`, les extensions (`miniportail`, `cuvegenetique`, `laboratoire`, `assembleur`, `balise`, `totem`, `autel`, `pyramide`, `observatoire`, `relais`, `porte`) et les recherches (`portailatk1` à `3`, `portaildist1` à `3`, `portailarmor1` à `3`, `assembleuratk1` à `3`, `assembleurarmor1` à `3`, `bouclier1` à `3`, `cercle1` et `2`, `robots`, `enfouissement`, `deflagration`, `silence`, `teleportation`, `manteau`, `feucirculaire`, `couloir`, `chocmental`, `boostgenetique`, `teleportrapide`, `canonlourd`, `dephasage`, `renvoi`, `omniscience`).
- Toutes les nouvelles capacités dans `abilities`, et les effets des recherches dans `rules.upgrades`.

Ajoutées le 17 novembre, provisoires aussi :
- **Humains** : `casernevolante` (Caserne transformée, requiert le Marché), `casernevol` (la même en vol : `speed` règle sa vitesse), capacités `envol` et `atterrissage`.
- **Isdaris** : `concentrateur` (extension du Trône) et sa capacité `murenergie` : `radius` est la demi-longueur du mur en cases, `duration` sa durée.

Retouches provisoires du 17 novembre, d'après [le rapport d'équilibrage](docs/rapport-equilibrage-2026-11-17.md), à valider par l'équilibreur :
- `creature` : `hp` 67 → 70 (Humains – Isdaris passe de 67 – 31 à 52 – 46).
- `dronecombat` : `cost.minerals` 75 → 100, `buildTime` 15 → 18 (Z – Isdaris passe de 84 – 14 à 48 – 50 ; Z – Humains de 90 – 8 à 38 – 60, encore hors cible), puis `hp` 70 → 73 (Z – Humains 49 – 49, Z – Isdaris 52 – 46).

Réglages d'IA provisoires du 17 novembre (l'IA Isdaris passe enfin au Psycho-assembleur), à valider par l'équilibreur :
- `ai.tech.isdaris` : `{ barracks: 3, minerals: 900, energy: 400 }` → `{ minute: 12, barracks: 3 }`. L'énergie isdaris ne dépassait jamais 400 : le Psycho-assembleur et ses unités n'apparaissaient dans aucune partie.
- `ai.research.isdaris` : `feucirculaire` ajouté après `totem`.
- Mesure (`big.test.ts`, 98 parties par paire), à `minute` 12 : Humains – Isdaris 52 – 46 → 49 – 46 (3 nuls), Z – Isdaris 52 – 46 → 60 – 38 ; l'IA fait 9 Porte-disques et 3 Balistes (aucun avant). À `minute` 8, elle en fait bien plus (53 Porte-disques, 51 Balistes, 19 Chimères) mais les Isdaris perdent davantage (65 – 33, 71 – 27) : les unités du Psycho-assembleur coûtent cher pour leur force. À l'équilibreur de juger leur prix ; la minute pourra redescendre ensuite.

Le camp des **Dieux** (V1, rang 1, d'après la notice 1.2-1 et `docs/camp-dieux.md`) est entièrement provisoire, calqué par l'auteur du code sur les trois autres camps : `esprit`, `gaia`, `thor`, `apollon`, `seth`, `nain`, `minotaure`, `sphinx`, `asgaard`, `branche`, `protecteur`, `antre`, `puitsdivin`, `temple`, `dmelee1` à `dmelee3`, `dranged1` à `dranged3`, `darmor1` à `darmor3`, `celerite`, les capacités `teleportgaia`, `flechegaia`, `courroux`, `pluiedefeu`, `tempete`, `rules.upgrades.courroux`, `rules.upgrades.celerite`, `gaia.levels`, `thor.levels`, `apollon.levels`, `seth.levels`, `niveau`, `offrandes`, `abilities.*.levels` (sorts des dieux par niveau), `primordial.charge` (secondes pour charger un sort ultime), `ai.godLevelMargin`, `ai.army.dieux`, `ai.research.dieux` et `ai.gods`. Ajustés pour que l'IA puisse jouer : Thor ne coûte pas d'énergie (sinon rien ne démarre avant le Puits) et la Porte d'Asgaard loge 14 (Gaïa compte pour 4 au départ). À surveiller : chaque dieu n'invoque qu'une unité à la fois, l'IA accumule du minerai.
- Rangs 2 et 3, sorts ultimes, Artefacterie, Élémentaires et recherches du Temple de vénération (nuit du 18 au 19 novembre) : tout est **provisoire**, choisi par l'auteur du code faute de chiffres dans la notice. XC.doc 2008 sert de source quand il en donne, ramené à l'échelle des unités du jeu (PV et dégâts au prorata des unités déjà réglées, distances et vitesses divisées par 100 environ). À régler :
  - dieux : `odin`, `athena`, `isis`, `frigg`, `hades`, `osiris` (stats, `levels`, prix et temps d'invocation choisis entre ceux du rang 1 et les ressources de milieu de partie) ;
  - unités : `corbeau`, `drake`, `elementaire`, `elemeau`, `elemterre`, `elemair`, `golem`, `pretresse`, `walkyrie`, `titan`, `immortel`, `fantome`, `jormungandr` ;
  - bâtiments : `furieux`, `fontaine`, `primordial` (`charge` : 300 s, de XC.doc), `artefacterie` ;
  - recherches : `artforce`, `artresistance`, `artagilite`, `artvitesse`, `coupuissant`, `peauroc`, `prescience`, `drakegeant`, `armurezodiacale`, `deracinement`, `branchemob`, `protecteurmob`, `furieuxmob` (Yggdrasill déracinés : vitesse 1,2, ne combattent pas) ;
  - sorts : `foudre`, `cridegueurre`, `soinsdivins`, `resurrection`, `soumission`, `voile`, `rayonmort`, `voyage`, `armeeenfers`, `nuee`, `jormungand`, `tempetezeus`, `amonra`, `chouette`, `dissipation`, `mutation`, `fusion`, `transe`, `statue` ;
  - règles : `rules.upgrades.auraguerre`, `auraprotection`, `putride`, `fontaine`, `artefacts`, `statue`, `drakegeant`, `zodiacale`, `prescience`, `glace` (tir glacé de l’Élémentaire d’eau : −30 % de vitesse pendant 2 s) ;
  - choix de règle pris sans la notice : les sorts d'un même dieu partagent une seule recharge ; Coup puissant double un coup sur quatre par un tirage fixe (la simulation n'a pas de hasard) ; Tempête de Zeus retire 30 % de la vie maximale à tous, alliés compris ; Amon-Râ immobilise 15 s (machines 5 s) ; le Golem se forme en 15 s ; une Soumission sur une unité aussi prise par le Charme ou le Canon IEM de Z n'est pas gérée.
- Première mesure (`big.test.ts`, QUICK : 18 parties par paire, IA normale) : Dieux – Humains 3 – 14 (1 nul), Dieux – Isdaris 8 – 10, Dieux – Z 9 – 3 (6 nuls) ; parties de 25 minutes en moyenne. L'IA fait surtout des Nains, quelques Sphinx, presque pas d'Apollon ni de Minotaures (énergie).
- Après l'IA « dépensière » (Gaïa enchaîne ses constructions, extension dès la minute 4 quand elle a plus de 800 minerais, Porte d'Asgaard au lieu d'Antre au-delà de 1600, jusqu'à 3 Branches de plus et 4 Yggdrasill protecteurs), 18 parties par paire : Dieux – Humains 5 – 4 (9 nuls), Dieux – Isdaris 9 – 4 (5 nuls), Dieux – Z 11 – 2 (5 nuls) ; 26 minutes en moyenne. Provisoire. Elle garde encore 2 500 à 3 000 minerais vers la minute 12 : chaque dieu n'invoque qu'une unité à la fois, c'est la vraie limite (temps d'invocation ou invocations simultanées, à trancher par l'équilibreur). Avec plus de tours (jusqu'à 10), la réserve tombait à 1 200 – 2 000 mais l'IA se retranchait : 17 nuls sur 18 contre les Humains.

IA facile plus facile, réglages provisoires du 17 novembre (le joueur se faisait battre) :
- `difficulty.easy` : 70 → 60 (minerai encaissé).
- `levels.easy` : `{ waveBonus: -3 }` → `plan` (10 ouvriers par base, casernes `[[8, 1], [10, 2]]`, vagues de 5 puis +1), `attackMinute` 11, `maxWave` 6, `expandMinute` 14.
- Mesure (`EASY=1 npx vitest run scripts/easy.test.ts`, IA facile contre IA normale, 4 camps × 4 camps × 2 côtés = 32 parties) : avant, 1 victoire sur 32, première attaque à 4,9 min, vagues de 7,0 unités ; après, 1 victoire sur 32, première attaque à 11,6 min (dans les 9 parties qui durent jusque-là), vagues de 5,9 unités.

Reprises du mod SC2 (XC Mod 1.53, la dernière version pour les Humains et les Isdaris), 18 novembre, à la demande de l'utilisateur. Ces unités avaient gardé les chiffres du premier prototype. Toutes les valeurs restent à valider par l'équilibreur (voir `fiches-2010-comparaison.md` (hors dépôt)) :
- Humains : `serf` (100 PV, 20 s), `auxiliaire` (15 dégâts, 22 s), `legionnaire` (armure 0), `soigneur` et `phalangiste` (vue 8 ; 30 s et 35 s), `cadavre` (140 PV, vitesse 2, vue 5, 24 dégâts toutes les 2,2 s, −12 contre les machines).
- Isdaris : `moissonneur` (bouclier 50, 20 s, frappe toutes les 2 s), `archer` (21 dégâts par seconde, armure 0, vitesse 2,2, vue 8, logistique 1, 75 d'énergie, 29 s), `creature` (67 PV, vitesse 2,8, vue 5, 18 dégâts par seconde, −6 contre les machines), `druide` (vue 9, logistique 1, 225 d'énergie, 34 s), `assassin` (bouclier 210, 49 s), `obelisque` (vue 15), `orbe` et `recepteurarme` (21 dégâts), `discobole` (44 s), `espion` (39 s), `voyageur` (49 s).
- Les bonus du mod selon la cible (léger, blindé, massif, biologique) n'existent pas dans le jeu : les dégâts sont ceux contre l'infanterie, et `vsMechanical` corrige contre les machines et les bâtiments, comme pour les autres unités.
- La Créature revient à 67 PV : les 70 PV du 17 novembre (ci-dessus) sont remplacés.

Corrections d'équilibrage appliquées le 18 novembre, à la demande de l'utilisateur, en attendant l'avis de l'équilibreur. Le détail et les mesures sont dans `docs/propositions-equilibrage-2026-11-18.md`. Pour revenir aux valeurs du mod, remettre la colonne « Mod 1.53 » :

| Unité | Champ | Mod 1.53 | Appliqué | Pourquoi |
|---|---|---|---|---|
| Auxiliaire | `attack.damage` | 15 | 10 | Humains – Isdaris 88 – 10 avec 15 |
| Archer | `cost.energy` | 75 | 50 | valeur de la fiche de 2010 ; avec l'Auxiliaire à 10 : Humains – Isdaris 50 – 48 |
| Archer | `buildTime` | 29 | 24 | idem (fiche de 2010 : 30 s) |
| Drone de combat, Quadripode, Hexapode (Z) | `attack.damage` | 6 (calqué sur l'ancien Auxiliaire) | 7 | Z – Humains 56 – 41, Z – Isdaris 58 – 40 |

Champs ajoutés :
- `attack.splash` : rayon (cases) des dégâts de zone, moitié des dégâts autour de la cible.
- `lifetime` : durée de vie en secondes (Cadavre réanimé).
- `bunker` sur une unité : places à bord (Scarabée).
- `cloakAura` : rayon d'invisibilité autour d'un bâtiment (Déflecteur).
- Capacités : `range` (portée de lancement), `radius` (zone), `damage`, `max` (unités déplacées au plus), `energy` (coût).
- `rules.trade` : le Marché échange `give` d'une ressource contre `get` de l'autre.

## Unités et bâtiments (`units`)

| Champ | Sens |
|---|---|
| `hp` | points de vie |
| `shield` | bouclier psychique (Isdaris), absorbé avant les PV, se recharge hors combat |
| `armor` | retiré à chaque coup reçu |
| `speed` | cases par seconde |
| `accel` | inertie : accélération au départ et freinage à l'arrivée, en cases par seconde² (absent : pleine vitesse d'un coup) |
| `sight` | vision, en cases |
| `supply` | nourriture utilisée (unité) ou fournie (bâtiment ; négatif : en utilise) |
| `cost` | `minerals` et `energy` |
| `buildTime` | secondes de production (vitesse « Normal » de SC2 ; le jeu tourne en « Faster ») |
| `attack.damage` | dégâts par coup |
| `attack.range` | portée en cases au-delà du contact (corps à corps : 0.1) |
| `attack.cooldown` | secondes entre deux coups |
| `attack.vsMechanical` | bonus ou malus contre les cibles mécaniques et les bâtiments |
| `attack.air` / `attack.ground` | `false` : ne touche pas les volants / pas le sol |
| `heal` | PV rendus par seconde à un allié proche |
| `regen` | PV régénérés par seconde |
| `detector` | rayon de détection des invisibles, en cases |
| `levels` | Dieux : les 5 niveaux d'un dieu, achetés au dieu lui-même (règle de XC.doc 2008). `hp`, `armor`, `speed`, `damage` : valeur à chaque niveau, du 1 au 5. `cost`, `time` : prix et secondes des niveaux 2 à 5. Au niveau N, le dieu invoque ses unités, et Gaïa ses bâtiments, en `buildTime` / N. Un dieu tué revient au niveau 1 |
| `energyRate` | énergie produite par seconde |
| `power` | rayon du champ d'énergie Isdaris, en cases |
| `shieldCharge` | lance seul la Recharge des boucliers (`abilities.rechargebouclier` : bouclier rendu en `damage`, à `range` cases, `mana` d'énergie propre, toutes les `cooldown` s) |
| `bunker` | places dans le bunker |
| `amount` | minerai par champ |

`melee1` à `armor3` sont les améliorations de la Forge (coût et durée de chaque niveau).

## Armes du camp Z (`weapons`)

Chaque arme donne ses dégâts de niveau 1 par classe (`vs` : BL, BA, M, MM, S) et son nombre de niveaux (`maxLevel`) ; chaque niveau de socle au-dessus du premier ajoute 10 % de la valeur de niveau 1, tronqués, au moins 1 (équilibreur 01/12 : `socleLevel` dans `src/data.ts`).

Les socles Z (Quadripode, Hexapode, Coléoptère) se commandent à la Plate-forme avec leur arme, choisie une fois pour toutes (`Z.doc`) : la Mitrailleuse de leur fiche `units` (`attack`), gratuite, ou une arme de `weapons` qui la remplace : `attack` (mêmes champs que pour les unités) et `cost`, payé en plus du socle et rendu avec lui si on annule. Le Laser, le Lance-flammes et le Lance-roquettes se recherchent d'abord au Centre A ; tous les socles les prennent (le Lance-flammes aussi sur les socles volants, à `rules.z.flameAloft` case de plus, Adrien 30/12), et le Drone de combat garde sa mitrailleuse.

Les socles évoluent sur le terrain (`tiers` dans `units`, `Z.doc`) : T2 puis T3, chacun avec `cost`, `buildTime` (secondes d'évolution, le socle reste immobile), `hp`, `armor` et `speed` ; l'arme monte d'un niveau à chaque évolution. Chaque niveau se débloque par le niveau suivant de la recherche du socle à la Tanière (`rquadripode2`, `rquadripode3`, `rhexapode2`), à la Grande Tanière (`rhexapode3`) ou au Nid (`rcoleoptere2`, `rcoleoptere3`) ; Optimisation perfectionnée, passif du Centre O et du Centre K, accélère les évolutions de `rules.z.optimisationSpeedup` %. Pendant l'évolution, le socle gagne `rules.z.evolvingArmor` d'armure et personne ne le pousse (Adrien 30/12).

La Tourelle et l'Assimilateur ont aussi une « arme adaptable » (`Z.doc`) : une arme de `weapons` s'achète une fois pour eux, au prix de l'arme, au niveau `weaponLevel` (2, proposition faute de valeur dans la fiche ; 4 pour la Tourelle une fois Pods fortifiés recherché, provisoire). La Tourelle a d'office la mitrailleuse de ce niveau (son `attack`), l'Assimilateur aucune arme tant qu'on ne lui en achète pas.

Le Centre K (`centrek`, unique, évolution du Centre O depuis le 30/12) vend des kits de soutien qu'il pose sur un socle allié n'importe où sur la carte (capacités `kitdetection`, `kitinvisibilite`, `kitreparateur`, `kitbalise` dans `abilities` : `minerals` et `energy` du kit, `cooldown` 10 s commun, `radius` du point visé). Détection : le socle détecte dans son champ de vision. Invisibilité : invisible en permanence. Auto-réparateur : `rules.z.kitRepair` PV/s. Balise offensive : +`rules.z.beaconPercent` % à toutes les attaques du joueur tant qu'un porteur vit (non cumulable), attaque du porteur en zone de `rules.z.beaconSplash`. Le Canon IEM (`canoniem`, recherche au Centre K, 300/300 en 60 s, proposition faute de valeur dans la fiche) prend le contrôle d'une machine ennemie visible pendant `duration` secondes, jusqu'à sa mort ou la chute du Centre K ; recharge propre de `cooldown` secondes.

Les drones réparent bâtiments et machines Z (`Z.doc`) : `rules.z.repairHp` PV/s, une remise à neuf complète coûtant `repairPercent` % du prix de la cible (25 %, proposition : la fiche dit seulement « contre ressources »). L'Espion Z (`zespion`, formé à l'Intelligence) vole et détecte ; ses capacités (`balisez`, `impulsion`, `invistemp`) puisent dans son énergie (fiche : 100 points, regagnés à 2 par seconde ; coûts 20, 60 et 40) ; Mega-Espion lui donne `rules.z.megaEspion` (PV, vision, vitesse).

Armes de `Z.doc` en plus (recherches au Centre A ; `laserlourd`, `arc` et `canonx04` au Centre A+) : `dechiqueteur` (corps à corps, socles terrestres seulement depuis le 01/12), `jetsonique` (`line` : touche aussi toute unité au sol sur la ligne de tir, alliés compris), `arc` (`targets` : jusqu'à 3 ennemis devant le socle), `canonx04` (`splash` 2, socles terrestres seulement ; `selfHit` : au contact, le tireur subit son tir), `reparateur` (pas d'attaque : `heal` PV/s aux machines alliées à `healRange`, 5 points d'énergie par seconde de réparation), `accumulateur` (pas d'attaque : capacités `gel`, `vacarme`, `cone`, `gravite`, à 55, 130, 170 et 205 points d'énergie). Ces deux armes donnent au socle l'énergie de `mana.max` selon son niveau (100 à 250, fiche), regagnée à `mana.regen` par seconde. 

Socles lourds de `Z.doc` (recherches à la Grande Tanière pour l'Octopode, au Grand Nid pour le Mastodonte et la Barge T2, au Nid pour la Barge) : Octopode (terrestre, niveau d'arme 3 puis 4 en T2) et Mastodonte (volant, idem, sans Canon X-04), après l'Intelligence suprême ; Barge (volante, sans arme), après l'Intelligence suprême, qui transporte `transport` de logistique (8 en T1, 12 en T2) d'unités au sol, machines comprises.

Chaque arme a quatre niveaux (`levels`, `Z.doc`) : pour chacun, les dégâts contre les six classes de cible, dans l'ordre BL, BA, M, MM, S. Le niveau est celui du socle (`weaponLevel` dans `units` : Quadripode et Coléoptère 1, Hexapode 2). `range` (ou `ranges` par niveau pour le Lance-roquettes), `cooldown`, `air`, `splash` comme pour une attaque. `mitrailleuse` est l'arme gratuite des socles. Les dégâts sont ceux de la fiche, à 100 %. Les améliorations d'attaque suivent l'arme, Attaques physiques (`zdist`) ou Attaques rayonnantes (`zrayon` : Laser, Jet sonique, Laser lourd, Accumulateur, Arc électrique) : la Tourelle et l'Assimilateur armés et la Sonde en profitent aussi. Le Lance-flammes touche aussi les ennemis au sol juste derrière sa cible, dans la ligne du jet (`behind`, en cases : 1,5, chiffre provisoire), pour la « double attaque » de la fiche.

## Capacités (`abilities`)

`cooldown` (secondes avant réutilisation), `duration` (secondes d'effet ; pour Rappel, la canalisation), `energy` (énergie du joueur dépensée), `mana` (énergie propre du lanceur dépensée, fiches 2010 ; `cooldown` est alors la recharge propre au sort selon la fiche, 1 s le plus souvent).

Énergie propre des lanceurs (`mana` dans `units`, fiches 2010) : `[maximum, au départ, regagnée par seconde]`. Maximum et régénération viennent des fiches, l'énergie de départ du mod (la moitié). Soigneur 25, Alchimiste et Réservoir 200 (1,5/s), Druide, Espion isdaris 150, Voyageur 200, Réserve psy 100 (2/s), Espion Z 100 (2/s).

## Règles (`rules`)

| Champ | Sens |
|---|---|
| `start` | ressources et ouvriers de départ |
| `harvest` | minerai par voyage, secondes de minage par voyage |
| `observation.radius` | rayon révélé par l'Observation céleste |
| `rappel` | rayon de ramassage, unités rappelées au plus, secondes d'étourdissement à l'arrivée |
| `peauDeRoc` | armure ajoutée par Peau de roc (+5 pendant le sort) |
| `cancelRefund` | part du prix (en %, arrondie vers le bas) rendue à l’annulation d’un bâtiment en construction, tous camps |
| `stimulantHp` | PV coûtés par le Stimulant |
| `creepRepair` | PV rendus chaque seconde aux unités et bâtiments Z au sol sur leur creep (`Z.doc` : 1) |
| `repairMinerals` | minerai payé chaque seconde par un ouvrier qui répare, tous camps (équilibreur 05/12 : 1) ; `repair.*.percent` ne sert plus qu'à l'IA |
| `helperMinerals` | Humains : minerai payé chaque seconde par Serf qui aide le constructeur (équilibreur 05/12 : 1) |
| `escort` | attaque invisible du Scarabée sans canon (0 à portée 6, équilibreur 05/12) ; la Prêtresse a la même dans sa fiche |
| `upgrades.lunettes` | Lunettes alchimistiques : rayon de détection du Dirigeable |
| `upgrades.trebuchetCooldown` | Trébuchet intégré : secondes entre deux tirs de l'Ankylosaure sur un bâtiment (Adrien 23/12 : 3,2 ; ses autres coups gardent leur cadence) |
| `upgrades.helicoidesSpeed` | Hélicoïdes perfectionnés : multiplicateur de la vitesse de la Caserne volante (Adrien 23/12 : 2) |
| `upgrades.charlourd.hp` | Char lourd : PV gagnés par le Char Pégase |
| `z` | camp Z (`Z.doc`) : `repairHp`, `repairPercent` (réparation par les drones), `megaEspion`, `kitRepair`, `beaconPercent`, `beaconSplash` (kits du Centre K), `optimisationSpeedup` (% de vitesse d'évolution des socles par Optimisation perfectionnée), `titaneArmor` et `titaneHp` (armure et PV des Pods, Plates-formes et Tourelles par Pods fortifiés), `evolvingArmor` (armure d'un socle en évolution), `flameAloft` (portée en plus du Lance-flammes d'un socle volant), `sondeRobusteHp` (PV des drones par Sonde robuste), `supremeSpeedup` (% de temps de production des drones gagné à l'Intelligence suprême) |
| `upgrades.courroux` | Courroux du marteau (Thor) : multiplicateur de son prochain coup au corps à corps |
| `upgrades.celerite` | Célérité naine : un Nain bondit vers l'ennemi à moins de `range` cases, vitesse ×`speed` pendant `seconds`, une fois toutes les `cooldown` secondes |

## IA (`ai`)

| Champ | Sens |
|---|---|
| `plan.serfs` | ouvriers visés par base |
| `plan.casernes` | `[ouvriers, casernes]` : casernes voulues une fois ce nombre d'ouvriers atteint |
| `plan.mineAfter` | casernes avant la première mine ou le premier récepteur |
| `plan.wave`, `plan.waveGrowth` | taille de la première vague d'attaque, puis ajout par vague |
| `maxWave` | taille maximale d'une vague |
| `plan.healerEvery` | une unité sur N est un Soigneur |
| `plan.legionShare` | part de Légionnaires parmi les unités de base des Humains (0 à 1) |
| `difficulty` | minerai encaissé par l'IA, en % (facile, normal, difficile) |
| `levels.easy.plan` | IA facile : son propre plan, qui remplace les champs de `plan` donnés (moins d'ouvriers et de casernes, petites vagues) ; elle forme une unité à la fois par bâtiment, ne fait ni recherches, ni capacités, ni repli, et ses Assassins ne vont pas chasser les ouvriers |
| `levels.easy.attackMinute` | IA facile : aucune vague d'attaque avant cette minute |
| `levels.easy.maxWave` | IA facile : unités au plus par vague, le reste garde la base |
| `levels.easy.expandMinute` | IA facile : minute à partir de laquelle elle s'étend |
| `levels.hard.expandMinute` | IA difficile : minute à partir de laquelle elle s'étend ; ses soldats concentrent aussi leurs tirs sur l'ennemi le plus entamé |
| `maxCloaked` | Assassins au plus en même temps |
| `antiAir` | une défense anti-air en plus par `per` volants ennemis vus, `max` au plus |
| `tech.humains` | Créaturium à partir de `minute` avec `barracks` casernes |
| `tech.isdaris` | Psycho-assembleur à partir de `minute` avec `barracks` portails |
| `army` | poids de chaque unité dans l'armée de l'IA |
| `kits` | poids de chaque arme que l'IA Z choisit pour ses socles, parmi celles recherchées et payables |
| `gods` | Dieux : `[dieu, minute]`, la Porte d'Asgaard invoque chaque dieu à partir de sa minute, dans l'ordre |
| `godLevelMargin` | Dieux : minerai gardé en plus du prix avant qu'un dieu inoccupé n'achète son niveau suivant |
| `research` | recherches de chaque camp, par ordre de priorité ; l'IA lance la première possible sur un bâtiment libre |
| `extra` | bâtiments tardifs de chaque camp : `[bâtiment, minute]`, un de chaque à partir de cette minute |

## Classes de dégâts (fiches 2010)

Chaque unité et chaque bâtiment a une classe de cible (`cls`) : `BL` biologique léger, `BA` biologique en armure, `M` mécanique, `MM` mécanique massif, `S` structure (la classe `H` héroïque est supprimée, équilibreur 01/12). Chaque attaque a cinq valeurs (`vs`, dans cet ordre) ; `damage` est sa valeur contre `BL`, celle que montrent les cartes et sur laquelle se calculent les améliorations. Une attaque sans `vs` (les Dieux, qui n'ont pas de fiche) garde `damage` et `vsMechanical`.

Valeurs provisoires, à valider par l'équilibreur : la classe de toutes les unités et de tous les bâtiments des Dieux (par analogie avec les types d'armure de `XC.doc` 2008 : dieux `H`, bâtiments `S`, Golem et Titan `MM`, Sphinx `M`) ; la classe des clés propres au jeu (Caserne volante, Grande Alchimisterie, Orbe en mouvement, Vacarme) ; le `MM` de l'Alchimiste (16, la fiche écrit `M` deux fois) ; la Tourelle (la Mitrailleuse N2, la fiche ne lui donne pas d'arme de base).

## Matérialisation isdaris (`rules.materialisation`)

L'Obélisque matérialise les bâtiments isdaris (fiche 2010, mod) : sur un emplacement que son camp voit, dans la zone de transfert (le champ d'énergie). Il se repose ensuite `cooldown[bâtiment]` secondes : les valeurs du mod, la moitié du temps de construction du mod (Obélisque 60, Récepteur 15, Réserve psy 20, Émetteur 12,5, Portail 30, Orbe 17,5, Psycho-assembleur 37,5, Orbe de commandement 42,5, Trône 47,5). Le robot moissonneur ne matérialise que l'Obélisque et le Récepteur, à portée de sa vue, pour `beaconSurcharge` % de plus (33, fiche ; le mod fait payer 333 pour 250).

## Mana des Dieux (`rules.godMana`, XC.doc 2008)

Chaque dieu (et Gaïa) a son mana, sauf Thor (`none`, équilibreur 22/11/2026) : `max` selon son niveau (150, 175, 200 ; trois niveaux seulement depuis le 22/11/2026), regagné à `regen` par seconde (1,5, équilibreur 22/11/2026), la moitié à son invocation (provisoire, comme les lanceurs du mod). Ses sorts coûtent `mana` (par niveau dans `levels.mana`) et gardent leur recharge propre (`cooldown`) ; les sorts ultimes sont gratuits. La Prêtresse a 150 de mana (XC.doc), Dissipation 45. Coûts de XC.doc 2008, rapprochés par l'effet quand le sort a un autre nom : Marteau de Thor → Foudre d'Odin, Divination → Chouette, Cape obscure → Voile, Putréfaction → Nuée, Vol de Zeus → Voyage, Foudre terrible → Rayon de mort (140). Provisoires, sans source : Jet de sable 75, Soumission 100 (la Flèche de Gaïa et l'Armée des enfers sont supprimées, le Courroux de Thor n'a plus que sa recharge de 25 s) ; Soins divins 5 (le coût de XC.doc pour un soin à une seule cible) avec la recharge du jeu (12 s).

## Réponse de l'équilibreur du 22/11/2026 (Dieux) : choix d'interprétation

- Divinités : les lignes de XC.doc 2008, sur trois niveaux. La ligne « Odin » de XC est celle de Thor (avec la vitesse, la vie, l'armure et l'attaque données par l'équilibreur), la ligne « Thor » celle d'Odin. XC.doc n'a ni Frigg ni Hadès : Frigg prend la ligne de Loki, Hadès celle de Zeus (même rang, même mythologie), à confirmer. Coûts, temps d'invocation et prix des niveaux viennent des mêmes lignes. Portée et vue au niveau 1 seulement (le jeu n'a pas de portée par niveau). Classe d'armure : structure (S), mais biologiques (soignées, touchées par l'aura putride).
- Aura défensive d'Athéna : « doubler la portée à chaque niveau » lu comme 4, 8, 16 cases (`rules.upgrades.auraprotection.radius`), à confirmer.
- Soin automatique (`healMana`, capacité `autosoin`) : 25 PV pour 5 mana pour la Prêtresse (le sort du Soigneur) ; Isis rend 25 / 30 / 35 PV chaque seconde pour 5 mana (`levels.heal`). Aucun soin ne répare une machine (mécanique, ou de classe M ou MM).
- Artefacterie : comme le Centre K, l'amélioration est donnée tout de suite au dieu visé, l'Artefacterie se reposant 10 s entre deux (XC.doc : « disponible 10 secondes après sa commande »).
- Pluie de feu : dégâts aux bâtiments 25 / 34 / 50 % (`abilities.pluiedefeu.levels.building`, « -75 / -66 / -50 % »).


## Réponse de l'équilibreur du 28/11/2026

- Gaz : 2 puits d'énergie par base, départs et expansions, sur toutes les cartes (`wells` dans `src/maps/*.json`, et dans `tools/maps/asteroides.py` et `ville-nuit.py`). Le second puits est posé au bout du champ de minerai opposé au premier, sur le niveau du QG, hors du chemin QG–minerai. Carrefour : le puits unique de la principale, sur la diagonale, devient une paire symétrique (`[18, 11]`, `[11, 18]`), la carte devant rester symétrique par sa diagonale ; son centre partagé reste sans puits. Le centre d'Astéroïdes, qui n'en avait pas, en reçoit 2.
- IA : les quatre camps prennent le second puits de leur principale tôt, sans attendre l'expansion (un extracteur par base d'abord, les autres dès le deuxième bâtiment de production, jamais sous une attaque de la base). Les puits de la naturelle sans QG ne sont pas encore pris : essayé, les Humains rasaient les Isdaris à 6 min 30 sur Origine et les Dieux sortaient moins de troupes à 9 min ; en attente des commentaires de l'équilibreur sur l'IA.
- Créature : attaque 12, type « normal » : `vs` [12, 9, 9, 6, 3, 6] (BL, BA, M, MM, S, H). La classe H n'est pas donnée : 6, comme les autres attaques normales (Auxiliaire, Légionnaire, Drone de combat : H = MM).
- Trône d'Altar Sargon : chaque capacité a sa propre recharge.
- Mur d'énergie : gratuit (`energy` 0), recharge 150 s.
- Couloir temporel : portée illimitée ; l'Espion visé est l'Espion à soi le plus proche du point, n'importe où sur la carte.
- Espion isdaris : 200 minerais, 100 d'énergie.
- Disque tournoyant : recherche supprimée ; le Chasseur discobole a la compétence d'office.

## Demande de l'équilibreur du 28/12/2026 (Isdaris)

- « Attaque portail » devient « Attaque de mêlée » (`portailatk1` à `3`, coûts et durées inchangés) : Créatures et Assassins seulement.
- Nouvelle recherche « Attaque à distance » (`portaildist1` à `3`, mêmes coûts et durées) : Archers et Druides.
- Blindage portail : 300 / 300, 400 / 400 et 500 / 500, durées inchangées.
- Créature : 80 minerais au lieu de 70.
