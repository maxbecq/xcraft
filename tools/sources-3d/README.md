# Sources des modèles 3D (point 296)

Inventaire du 15/12/2026, sur 0.9.277 (d8ed5c5b) : les 241 fichiers .glb de `public/models`.

## Fichiers

- `manifeste.tsv` : une ligne par modèle. Colonnes :
  - `modele`, `camp` et `role`. Le rôle vaut « en jeu », « repli (?proc) » (modèle Blender chargé avec `?proc`), « variante ?alt » ou « pièce » (arme, ornement -dress, module de socle).
  - `outil` : l'outil de fabrication. Il est tiré des messages de commit ; la mention « indice git » le signale.
  - `etat_source` : « script » quand un script du dépôt reconstruit le modèle seul ; « recréée » quand un .blend a été refait depuis le .glb.
  - `source_editable` : le script, le .blend recréé, et le script partiel quand il en existe un (« entrées hors dépôt » : il lit des fichiers rangés hors du dépôt).
  - `taches_meshy` : identifiants des tâches Meshy, tirés de `tools/meshy/out/*.json`.
  - `traces_generation` : sorties brutes retrouvées (Rodin, TRELLIS, Meshy, Fable…), au plus 4.
  - `etat_2d` et `sketch_2d_valide` : la planche 2D validée.
    - « trouvée » : une mémoire ou un commit la désigne.
    - « probable » : choisie d'après le nom, le dossier ou l'image d'entrée de la génération ; à confirmer.
    - « sans objet » : décor ou modèle fait sans planche.
    - « introuvable ».
  - `copie_2d_archive` : copie de la planche dans l'archive (voir plus bas).
  - `preuve_2d` et `etat`.
- `archive-sha256.txt` : empreinte de chaque fichier de l'archive. Elle permet de vérifier une copie de sauvegarde.

## Outils

- `tools/blender/glb2blend-decode.mjs` décode le meshopt d'un .glb du jeu ; le modèle en jeu n'est pas modifié.
- `tools/blender/glb2blend.py` importe le résultat dans Blender, embarque les textures et enregistre un `.blend` autonome. Pour contrôle, il affiche le nombre de triangles et d'animations.
- `tools/blender/glbstats.py` lit les mêmes chiffres dans le .glb.

Contrôle du 15/12 sur les 144 .blend :
- 125 ont le même nombre de triangles que leur .glb.
- Les 19 modèles riggés en ont 80 de plus. Ce sont l'icosphère que l'import glTF de Blender ajoute pour afficher les os, pas de la géométrie du modèle.
- Le nombre d'animations est le même partout.

```bash
node tools/blender/glb2blend-decode.mjs /tmp/dec public/models/<nom>.glb
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/glb2blend.py -- <dossier .blend> /tmp/dec/<nom>.glb
```

Les scripts Blender de Fable pour les bâtiments Isdaris vivaient seulement dans `recherches-visuelles/isdaris-batiments/3d/blender-fable/`, hors dépôt. Ils sont copiés dans `tools/blender/isdaris/fable/`. Leurs textures et le .glb du bâtiment restent dans ce dossier. Les versions de `portailc.py`, `psychoassembleur.py`, `nanoext.py` et `nanoext-texture.py` déjà présentes dans `tools/blender/isdaris` sont plus récentes : elles n'ont pas été remplacées.

## Archive hors dépôt

`/Users/keub/Documents/INFORMATIQUE/xcraft-sources-3d/` :

| Contenu | Fichiers | Taille |
|---|---|---|
| `blend/` : .blend recréés | 144 | 73 Mo |
| `2d/<modele>/` : copies des planches validées | 378 | 433 Mo |
| Total | 522 | 507 Mo |

Rien n'a été déplacé ni supprimé dans `xcraft-revues` ni dans `recherches-visuelles`. Ce sont des copies.

## Stockage des gros fichiers : tailles mesurées le 15/12

| Où | Taille | Dans git |
|---|---|---|
| `public/models` (les .glb du jeu) | 51 Mo | oui |
| `.git` du dépôt | 469 Mo | |
| archive `xcraft-sources-3d` | 507 Mo | non |
| `tools/meshy/out` (sorties brutes Meshy, du checkout principal) | 1,1 Go | non (ignoré) |
| `recherches-visuelles` (dont 1,8 Go pour `blender-fable`) | 5,5 Go | non |
| notes partagées des sessions (dont les planches finales Humains `refonte-humains/`) | 4,9 Go | non |
| `xcraft-revues` | 27 Go | non |

Disque : 283 Go libres sur 3,6 To (93 % occupés). Time Machine sauvegarde sur le NAS (réseau). Le dépôt, `xcraft-revues` et `Application Support/Claude` n'en sont pas exclus.

Proposition, sans frais et sans compte nouveau :
1. Dans git, seulement le petit : scripts, `manifeste.tsv` et `archive-sha256.txt`. Le manifeste dit où est chaque gros fichier, les empreintes disent s'il est intact.
2. Les gros fichiers (.blend, planches 2D) dans `xcraft-sources-3d/`, hors dépôt. Ce dossier est hors de `Application Support`, qui peut être vidé avec les sessions. Ne rien garder de validé seulement dans les notes de session.
3. Sauvegarde : Time Machine couvre déjà ce dossier. Pour une seconde copie, ajouter un `rsync` hebdomadaire vers un disque externe ou un partage du NAS, puis `shasum -c archive-sha256.txt` sur la copie.
4. Pour chaque nouveau modèle : son .blend ou son script, et sa planche, dans `xcraft-sources-3d`, et une ligne au manifeste dans le même commit.

Écarté, sauf décision de l'utilisateur :
- Git LFS sur GitHub : quota gratuit de 1 Go de stockage et 1 Go de transfert par mois. L'archive y entre à peine et chaque clone ou CI le consomme ; au-delà, c'est payant.
- iCloud Drive : actif, 1,1 Go déjà utilisé. Le forfait n'est pas connu ; si la place manque, il faut payer.

## Réduction des polygones du 21/12

Douze modèles ont été allégés sous les seuils de l'inventaire 0.9.287 : pod, modrelais, modconcentrateur, centrerecherche, assimilateur, zw_dechiqueteur, zw_dechiqueteur_anneau, zw_laserlourd, bourdon, jormungandr, casernevolante et grandconseil.
- Leurs .glb d'avant sont rangés dans `/Users/keub/Documents/INFORMATIQUE/xcraft-sources-3d/glb-avant-reduction-0.9.287/`, avec leurs empreintes dans `sha256.txt`. Les .blend recréés de `blend/` gardent la version pleine.
- modrelais est refait depuis son .sculta par `tools/meshy/extgrid.sh`. modconcentrateur, refait d'abord de la même façon, avait ses piliers de marbre déchirés en gros plan : il est coupé à 9 800 triangles depuis son .glb d'avant par `tools/meshy/decimate.mjs` (fin de `extgrid.sh`).
- Les dix autres sont coupés par `tools/meshy/decimate.mjs`, avec un budget de 14 000 pour les bâtiments (14 800 pour grandconseil, dont la dorure et le bronze restent entiers, `protect.json`, sinon la balustrade du dôme disparaît), 3 800 pour les armes Z (3 950 pour zw_laserlourd, dont les parties lumineuses restent entières) et 5 800 pour bourdon et jormungandr.
- Le pod (13 997 triangles) est recoupé le 22/12 avec `"team": true` dans `protect.json` : les triangles qui portent le bleu du joueur restent entiers, sinon la coupe ouvrait des trous dans sa bande bleue.

Le Furieux et le Furieux déraciné, le 22/12 :
- L'utilisateur a demandé de garder le feuillage et de simplifier le tronc. Le feuillage et les yeux sont gardés tels quels.
- Le tronc (bois, fanion, socle) est coupé par `tools/meshy/furieuxtronc.py`, sans sortir de ses îlots d'UV : de 20 606 à 10 303 triangles pour le Furieux, de 15 404 à 7 702 pour le déraciné.
- Leur texture est ensuite repeinte par `tools/meshy/furieuxbleu.mjs` : le bleu ne reste que sur le fanion et, pour le Furieux planté (variante A, `anneau`), sur le pourtour du socle, peint d un bleu uni (21/12).
- Leurs .glb d'avant sont rangés avec les autres dans `glb-avant-reduction-0.9.287/`.
- Ils dépassent encore le seuil d'une unité, à cause du feuillage gardé : 49 697 et 47 096 triangles.

## Allègement des bâtiments humains du 23/12 (point 399)

Mine, Caserne, Métallurgie, Forge et Grenier passent d'environ 11 850 à 8 000 triangles (standard SC2 : 9 600 au plus).
Plésiosaure (7 968), Ankylosaure (6 662) et Scarabée (5 562) passent à 5 000 triangles, nœuds, peau et animations gardés.
- Coupés par `tools/meshy/decimate.mjs`, puis le relief perdu recuit en carte de normales 1024 (`bakenormal.py`, `addnormal.mjs`), puis `SIZE=1024 tools/meshy/compress.sh`.
- Leurs .glb d'avant sont rangés dans `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/glb-avant-allegement-humains-2312/`, avec leurs empreintes dans `sha256.txt`.

Fantassins humains (Serf, Auxiliaire, Légionnaire, Phalangiste, Soigneur, Alchimiste) passent d'environ 3 100 à 2 000 triangles (Auxiliaire 2 300, le bas de sa tunique gardé entier), Belluaire de 8 044 à 4 000.
- Coupés par `tools/meshy/decimate.mjs` seul, puis `gltf-transform meshopt` : texture d'origine gardée telle quelle, pas de carte de normales (sur ces étoffes fines le recuit laissait des taches sombres).
- Têtes et mains des fantassins gardées entières par `protect.json` ; à 1 500 la coupe trouait capuches, mains et capes.
- Leurs .glb d'avant : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/glb-avant-allegement-fantassins-2312/`, empreintes dans `sha256.txt`.

Nettoyage du 24/12 (point 612) : Serf, Auxiliaire, Phalangiste, Soigneur et Alchimiste montraient en noir le vide entre les îlots de leur texture, que leurs triangles agrandis débordent.
- `remplir.py` y met la couleur du modèle d'avant au même point du corps ; maillage, os et pixels peints inchangés.
- Scripts, couleurs 2048, WebP 512 et .glb d'avant : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-gouttieres-612/`. La couleur 2048 du Serf vient de son .ktx2 en ligne (sa source beige n'existe plus).

Examen complet du 24/12 (point 612, seconde partie). Les .glb d'avant : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-examen-612/avant/`.
- Belluaire : recoupé par `node tools/meshy/belluaire-recut.mjs <glb d'avant l'allègement> a.glb`, puis `node tools/meshy/belluaire-fist.mjs a.glb public/models/belluaire-meshy.glb`. La coupe du 23/12, d'une seule erreur pour tout le modèle, avait rongé le cavalier et les rênes ; ses triangles viennent maintenant du tapis de selle.
- Légionnaire : recoupé à 2 300 triangles par `node tools/meshy/recut-paint.mjs <glb d'avant l'allègement> legionnaire-texture-577/legionnaire-couleur.png <sortie> 2300 14 humains-examen-612/avant/legionnaire-meshy.glb` (le dernier donne la texture du point 577). L'outil compare la peinture à celle du modèle d'avant et garde entiers les endroits où elle se déforme : 8 % de surface fausse à 2 000 triangles, 3 % à 2 300.
- Scarabée : recoupé par `node tools/meshy/recut-paint.mjs <glb d'avant l'allègement> <sa texture> public/models/scarabee-meshy.glb 3376 14 humains-examen-612/avant/scarabee-meshy.glb`, sans la carte de relief du 23/12 : ses bandes claires et sombres venaient d'elle.
- Ankylosaure : corps recoupé de même à 2 825 triangles (texture `ankylosaure`), puis la catapulte (`MESH=catapulte`, 1 707) et son bras (`MESH=catapulte_bras`, 426) avec leur propre texture, sans carte de relief (elle rayait la housse bleue) ; les trous du col du cavalier fermés par `node tools/meshy/closeholes.mjs <entrée> <sortie> 0.076,0.921,0.035,0.03,0.429,0.9917 -0.060,0.916,0.029,0.03,0.429,0.9917 0.071,0.803,0.035` ; un coin de peinture de la queue, tombé sur un point blanc de la texture, déplacé par `node humains-examen-612/uvpt.mjs <entrée> <sortie> 996.2 1497.9 1016 1498`.
- Allosaure : son ventre rendu à la colonne par `node tools/meshy/allosaure-belly.mjs humains-examen-612/avant/allosaure-meshy.glb public/models/allosaure-meshy.glb` (les pattes l'ouvraient à la marche) ; à refaire après tout nouveau passage par `saurian.py`.
- Char Pégase : ses ventilateurs rendus entiers à la caisse (découpés et tournés, ils faisaient des demi-coques de travers) ; seul le capuchon de leur moyeu tourne. Refait depuis `humains-examen-612/pegase-non-decoupe.glb` (commit `5d12a281`) par `pegaseparts.py`, `pivots.py`, puis `npx -y @gltf-transform/cli@4.1.1 meshopt`.
- Bourdon : recoupé par `SEAMS=1 node tools/meshy/recut-paint.mjs <glb d'avant l'allègement> <sa texture> <sortie> 5653` (la coupe avait percé le ballon et déchiré sa bannière), repassé par `bourdonfix.py` pour ses retouches des 21 et 22/12, sa texture reprise de `humains-examen-612/avant/bourdon-meshy.glb`, puis le trou du nez fermé par `node tools/meshy/closeholes.mjs <entrée> <sortie> -0.458,0.853,0.053,0.03,0.8916,0.2715` (le gris du collier voisin).
- Plésiosaure : le miroir du 24/11 recopiait tout le côté, plateforme, baliste et patte comprises, et les déchirait ; `plesiosym.py` ne recopie plus que l'aile et raccorde l'épaule. Refait depuis `humains-examen-612/plesiosaure-non-symetrique.glb` (commit `0744b613`), passé en `gltf-transform meshopt`, puis `SEAMS=1 node tools/meshy/recut-paint.mjs <entrée> <sa texture> public/models/plesiosaure-meshy.glb 4995`, sans la carte de relief du 23/12.

## Allègement des unités Isdaris du 23/12 (point 399)

Dix unités sont ramenées vers les tailles de StarCraft II : assassin 6 000 triangles, behemoth et chimere 3 800, voyageur 3 500, transporteur et dragon 3 000, baliste 2 800, archer 2 200, espion 1 800, creature 1 700.
- Elles sont coupées depuis leurs .glb d'avant par `node tools/meshy/decimate.mjs <avant> <après> <triangles>`. Les mains et les visages de l'assassin et de l'archer, et le visage de la creature, restent entiers (`protect.json`).
- `"islands": true` (assassin, archer) garde aussi les bords des îlots de texture, sinon la coupe laissait paraître le fond noir de la texture sur les mollets de l'archer. La creature n'en a pas besoin.
- Le transporteur passe ensuite par `node tools/meshy/webp.mjs`, qui met sa texture en WebP.
- Leurs .glb d'avant sont dans `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/glb-avant-allegement-isdaris-2312/`, avec leurs empreintes dans `sha256.txt`. Les sources (.sculta, scripts, .blend) gardent la version pleine : refaire la coupe après tout nouvel export.
- Le druide garde son modèle (2 634 triangles, déjà dans la norme) : coupé à 2 100, sa manche s'ouvrait au poignet.
- `tools/meshy/isdaris-tris.test.ts` tient ces plafonds.

## Allègement des modèles Z du 23/12 (points 399 et 451)

Seuils : bâtiments sous 8 000 triangles, unités sous 5 000. Les .glb d'avant sont dans `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/glb-avant-allegement-z-2312/`, avec `sha256.txt`. Noms de nœuds et boîtes inchangés (à 0,005 près en hauteur pour le Pod).

| Modèle | Avant | Après | Chemin |
|---|---|---|---|
| supreme | 11 526 | 7 939 | UV gardées |
| tourelle | 8 999 | 7 947 | UV gardées |
| optimisation | 8 998 | 7 940 | UV gardées |
| hexapode | 6 850 | 4 944 | UV gardées |
| pod | 13 997 | 7 616 | UV refaites |
| assimilateur | 13 984 | 7 819 | UV refaites |
| centrerecherche | 13 915 | 7 874 | UV refaites |
| centrek | 8 999 | 7 801 | UV refaites |
| mastodonte | 7 792 | 4 937 | UV refaites |
| coleoptere | 5 482 | 4 944 | UV refaites |
| quadripode | 6 278 | 4 874 | UV refaites, pieds et tibias entiers |
| modrelais (Isdaris) | 46 079 | 3 212 | refait depuis Sculta |

- UV gardées : `decimate.mjs`, puis le relief de l'ancien modèle recuit (`bakenormal.py`, `addnormal.mjs`) et `z_cut.mjs`.
- UV refaites, quand la coupe abîmait la texture : `decimate.mjs … weld`, puis `rebake.py` (couleur, relief et lueurs depuis la source pleine), `swapbody.mjs` et `z_cut.mjs`. `KEEP_BOX=0` pour le Pod et les unités. Les quatre bâtiments ont leur image HD refaite : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/z-allegement-2312/<type>-couleur.png`, lue par `tools/hd/build.py`.
- Le Relais : `SANS_HALO=1` pour `peint.py` sur `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/z-allegement-2312/relais-sculta.glb`, puis `extgrid.sh`. L'ancien modèle en jeu avait ses piliers et sa vasque troués par la coupe d'un maillage densifié pour le halo ; le modèle Sculta validé n'a pas ces trous.
- octopode garde son modèle (7 634) : toute coupe ouvre des trous dans ses pattes et tord ses pieds.

Évolutions (point 612, après l'examen ; acceptées le 25/12, reprises plus bas). Modèles, .glb et .ktx2 d'avant, couleurs 2048 et `bleu.py` : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-evolutions-612/`.
- Auxiliaire : épaules par `node tools/meshy/evolue.mjs auxiliaire-avant.glb a.glb 1.4 faces.json LeftArm,-0.6,1 RightArm,-0.6,1 LeftLeg,0.2,0.5 RightLeg,0.2,0.5`, puis `gltf-transform meshopt` ; manches et revers de bottes en couleur d'équipe par `python3 bleu.py humains-gouttieres-612/auxiliaire-couleur.png faces.json auxiliaire-couleur.png auxiliaire-512.webp`, posée par `glbset.py` et `tools/hd/build.py --only auxiliaire` ; fusil grossi par `big` dans `CHARACTERS` (models.ts).
- Légionnaire : épaules par `node tools/meshy/evolue.mjs legionnaire-avant.glb l.glb 1.35 faces.json LeftArm,-0.8,0.7 RightArm,-0.8,0.7`, puis `gltf-transform meshopt` ; stries de l'étoffe comblées et épaulières en couleur d'équipe par `python3 bleu-legionnaire.py legionnaire-texture-577/legionnaire-couleur.png faces.json legionnaire-couleur.png legionnaire-512.webp`, posée par `glbset.py` et `tools/hd/build.py --only legionnaire` (UASTC) ; épée-scie et scie-masse grossies par `big: 1.25` dans `CHARACTERS`.

Infanterie, remarques du 25/12 (point 612). Modèles d'avant (`avant/`), couleurs 2048, WebP 512, `faces.mjs` et `peindre.py` : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-infanterie-612/`.
- Mains fermées et poses : `node tools/meshy/poigne.mjs <auxiliaire|legionnaire|soigneur|serf> avant/<type>-meshy.glb <sortie>`, puis `gltf-transform meshopt`. Il plie les doigts autour du manche, reprend les bras à chaque image des animations et pose le nœud `fistgrip`, où models.ts `arm` place l'arme.
- Peinture : `node faces.mjs avant/<type>-meshy.glb faces.json`, puis `peindre.py` dans Blender sur la couleur de départ en rgb brut 2048 (`humains-evolutions-612` pour l'Auxiliaire et le Légionnaire, `humains-gouttieres-612` pour le Soigneur). Le résultat est lu par `tools/hd/build.py --only <type>` ; en 512 px (WebP, qualité 90), il est posé dans le .glb par `glbset.py`.
- Soigneur (3 749 triangles, la robe recoupée devant) : le tablier et les cordons suivent la robe (`drape`) ; jupe et tablier ont leur propre place dans la texture (`skirtChart` de poigne.mjs et la fin de peindre.py suivent le même tracé) ; ses UV et sa couleur ne vont donc qu'ensemble.
- Serf : couleur inchangée ; piqueur grossi par `big` dans `CHARACTERS`, hotte par `backBasket` (models.ts).

Auxiliaire et Légionnaire, textures (point 688). Modèles d'avant, scripts, places neuves (`<type>-uv.json`) et couleurs 2048 et 512 : `/Users/keub/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-textures-688/`, avec `LISEZMOI.md`.
- Vus petits, ils prenaient des points bleus sur le cuir et des éclats sombres dans l'étoffe : les copies réduites de la texture mêlaient des îlots voisins, bleus et bruns. `ranger.py` range les îlots bleus d'un côté, le reste de l'autre, peinture copiée au pixel près ; `ranger.mjs` pose les UV neuves et la couleur 512 dans le .glb.
- Peinture nettoyée avant rangement : `marine.py` (Auxiliaire : bleu nuit que le jeu ne lit pas comme couleur du joueur), `legionnaire.py` (miettes, fissures, ourlets déchirés).
- Les UV et la couleur ne vont qu'ensemble : les couleurs de `humains-infanterie-612` ne vont plus sur ces deux modèles.
