# Poing commun des dieux : mode d'emploi

Outil commun à toutes les sessions 3D des dieux, pour toute main qui tient un accessoire (lance, arc, crosse, ankh, sceptre). Il applique la partie 1 de la fiche `xcraft-revues/dieux/regles-posture-dieux.md`.

## Ce que fait l'outil

`godfist.py` coupe la main du dieu au poignet et la remplace par **le poing d'Odin v7 lui-même** : son maillage et sa texture, tirés du modèle validé. On ne construit plus de poing par script.

Le poing est rangé dans `tools/meshy/godfist-odin.glb`, appelé le gabarit. C'est le poing **v3d, validé par l'utilisateur le 15/12** (commit ca7e7502) : le poing de référence de tous les dieux. Ne pas le régénérer ni le retoucher pour un dieu en particulier. L'outil :

1. l'oriente sur le manche du dieu ;
2. le met à l'échelle de la main du dieu ;
3. l'élargit si le manche est plus gros que Gungnir ;
4. le reteinte à la couleur de la peau ou du gant du dieu.

Le manche entre dans le poing plein. Rien ne doit ressortir entre les doigts ni par le dos de la main.

## Étapes

1. Mettre le bras dans sa pose de repos, dans le script du dieu, comme avant. Le poing se pose après.
2. Relever trois points sur le modèle posé, en coordonnées Blender (z vers le haut, le dieu regarde -y, sa droite en -x) :
   - le coude ;
   - le poignet, c'est-à-dire le bout de la manche ou du brassard ;
   - l'axe voulu pour le manche, orienté vers le haut du poing (côté pouce). C'est l'inclinaison de la planche 2D.
3. Mesurer le rayon du manche à l'endroit de la prise.
4. Lancer l'outil :

   ```
   blender -b --factory-startup -P tools/meshy/godfist.py -- posé.glb sortie.glb \
     --side=right --elbow=x,y,z --wrist=x,y,z --axis=x,y,z --radius=r \
     [--object=corps] [--hand=L] [--colour=r,g,b] [--mould=tools/meshy/godfist-odin.glb]
   ```

   - `--side=left` : le gabarit est une main droite ; pour la gauche, l'outil la retourne en miroir.
   - `--hand` : longueur de la main. Par défaut, 0,108 de la hauteur du dieu.
   - `--colour` : couleur visée, en sRGB de 0 à 1. Par défaut, la couleur claire de l'ancienne main.

5. Lire `sortie.json`, écrit à côté du glb :
   - `grip` : le centre de la prise. L'accessoire doit passer par ce point, le long de `axis`.
   - `wrist_bend` : l'angle entre l'avant-bras et le poing. Au plus 30° (`wrist_bend_ok`). Au-delà, réorienter l'avant-bras dans le script du dieu, puis relancer. Ne jamais déformer le poing ni le manche.
   - `shaft_out` : les points du manche qui sortent du poing, sur 144 testés. Le vrai poing d'Odin v7 en a déjà autour de 14 sur 112, car il est plein et étroit par endroits. Juger sur les vues, pas sur ce chiffre.
   - `widened` : facteur d'élargissement autour du manche (1 si le manche n'est pas plus gros que Gungnir).
6. Placer l'accessoire sur `grip` et `axis`, dans le script du dieu. Le poing ne bouge jamais.
7. Contrôler sur images avec `godfist_vues.py`. Il produit :
   - la face, le 3/4 et le profil du dieu, en couleur et en gris ;
   - les vues de contrôle « paume » et « dessus », en gris, pour voir si le manche ressort ;
   - le dieu à la taille du jeu.

   ```
   blender -b --factory-startup -P tools/meshy/godfist_vues.py -- sortie.glb sortie.json dossier [--move=lance | --prop=arc.glb]
   ```

## Refaire le gabarit

Seulement si le poing d'Odin change :

```
blender -b --factory-startup -P tools/meshy/godfist_gabarit.py -- odin-v7.glb tools/meshy/godfist-odin.glb
```

Le script coupe le poing au poignet, recale la ligne du manche au milieu du poing, cuit la texture sur ses UV, puis range le tout en unités de main. Il desserre aussi un peu le petit doigt, comme l'a demandé l'utilisateur le 15/12 : ce qui entrait dans le manche est ramené à sa surface, les points voisins suivent, et l'articulation ne bouge pas. Le doigt passe ainsi autour du manche sans le traverser.

## Ce qui est conservé

- Les marques de procRig (`_arm`, `_fore`, …) et les poids des groupes de sommets : le poing les reprend de l'ancienne main. godrig.ts le fait donc bouger comme avant.
- Le poing a son propre matériau, nommé « poing », avec la texture d'Odin reteintée d'une seule teinte (son ombre et sa lumière gardées), et les normales lisses d'Odin v7 tournées avec le poing.

## Limites connues

- La couleur est une teinte de la texture peinte d'Odin (gant blanc). Un motif propre au dieu (bijoux, bandes) n'apparaît pas.
- La main gauche est un miroir de la droite d'Odin.
- Un seul poing par appel : pour deux mains, lancer l'outil deux fois.
- Le poing est fait pour un manche droit à l'endroit de la prise. Pour une poignée très plate, donner le rayon moyen.
