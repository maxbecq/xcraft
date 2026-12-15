# Poing commun des dieux : mode d'emploi

Outil commun à toutes les sessions 3D des dieux, pour toute main qui tient un accessoire (lance, arc, crosse, ankh, sceptre). Il applique la partie 1 de la fiche `xcraft-revues/dieux/regles-posture-dieux.md`.

## Ce que fait l'outil

`godfist.py` coupe la main du dieu au poignet et la remplace par un poing construit par script, fermé sur le manche. C'est la prise de Seth, reconstruite :

- La forme du poing d'Odin v7 (validée par l'utilisateur le 15/12) : massive, quatre doigts courts en bandes épaisses serrées l'une contre l'autre (sillons entre elles, pas de moufle), enroulés phalange par phalange autour du manche ; dos de la main plat.
- Pouce épais, enroulé dans l'autre sens, en pince sur l'index.
- Paume contre le manche, dos de la main vers l'extérieur.
- Rien du poing n'entre dans le manche.

Ça marche quelle que soit la main sortie de Meshy : ouverte, doigts soudés, poing plein, « bouillie ».

## Étapes

1. Mettre le bras dans sa pose de repos, dans le script du dieu, comme avant. Le poing se pose après.
2. Relever trois points sur le modèle posé, en coordonnées Blender (z vers le haut, le dieu regarde -y, sa droite en -x) :
   - le coude ;
   - le poignet, c'est-à-dire le bout de la manche ou du brassard ;
   - l'axe voulu pour le manche, orienté vers le bout où se trouve le pouce. C'est l'inclinaison de la planche 2D.
3. Mesurer le rayon du manche à l'endroit où la main le tient.
4. Lancer l'outil :

   ```
   blender -b --factory-startup -P tools/meshy/godfist.py -- posé.glb sortie.glb \
     --side=right --elbow=x,y,z --wrist=x,y,z --axis=x,y,z --radius=r [--object=corps] [--hand=L] [--colour=r,g,b]
   ```

   - `--hand` : longueur de la main ouverte. Par défaut, 0,108 de la hauteur du dieu.
   - `--colour` : couleur du poing, en linéaire. Par défaut, la couleur claire de l'ancienne main.

5. Lire `sortie.json`, écrit à côté du glb :
   - `grip` : le centre du poing. L'accessoire doit passer par ce point, le long de `axis`.
   - `wrist_bend` : l'angle dont le poignet a plié pour rejoindre l'axe. Au plus 30°.
   - `axis_error` : l'écart qui reste. S'il n'est pas à 0, réorienter l'avant-bras dans le script du dieu, puis relancer. Ne jamais déformer le poing ni le manche.
6. Placer l'accessoire sur `grip` et `axis`, dans le script du dieu. Le poing ne bouge jamais.
7. Contrôler sur images avec `godfist_vues.py`. Il produit la face, le 3/4 et le profil du dieu, en couleur et en gris, plus le dieu à la taille du jeu :

   ```
   blender -b --factory-startup -P tools/meshy/godfist_vues.py -- sortie.glb sortie.json dossier [--move=lance | --prop=arc.glb]
   ```

## Ce qui est conservé

- Les marques de procRig (`_arm`, `_fore`, …) et les poids des groupes de sommets : le poing les reprend de l'ancienne main. godrig.ts le fait donc bouger comme avant.
- Le poing a son propre matériau, nommé « poing » : mat, sans texture.

## Limites connues

- La couleur du poing est unie. Les mains peintes (motifs, gants, bijoux) perdent leur décor.
- Un seul poing par appel : pour deux mains, lancer l'outil deux fois.
- Le poing est fait pour un manche droit à l'endroit de la prise. Pour une poignée très plate, donner le rayon moyen.
