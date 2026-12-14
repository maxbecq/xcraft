# Chimère (unité volante Isdaris), version retenue sans crête : xcraft-revues/isdaris/nuit-1312/v3/chimere-retenue.png. Avant vers -y.
# Refaite le 14/12 (annotation « A refaire ») : croissant debout (plan vertical xz), ouvert en bas à gauche comme sur la planche.
# Lame de marbre à fil mince et corps épais, bande bleue sur ses deux faces, liseré cyan sur le fil ; gorge bleue puis anneau intérieur ;
# deux moyeux bleus tiennent la capsule centrale horizontale par deux rayons cyan (fx_rayon) ; lueur dessous.
# Source éditable : chimere.tpl + chimere-gen.py (ne pas modifier chimere.sculta à la main).
units("m")
def plan(p) = p | rot(0,0,-30) | rot(90,0,0)
fil = plan(extrude2d({LAME},-0.07,0.07)) | rot(-40,0,0) | mat("marbre",color=(0.86,0.86,0.85))
corps = plan(extrude2d({CORPS},-0.16,0.16) | bevel(all,0.03)) | rot(-40,0,0) | mat("marbre",color=(0.86,0.86,0.85))
bande_av = plan(extrude2d({BANDE},0.16,0.168)) | rot(-40,0,0) | mat("bleu",color=(0.05,0.15,0.45))
bande_ar = plan(extrude2d({BANDE},-0.168,-0.16)) | rot(-40,0,0) | mat("bleu",color=(0.05,0.15,0.45))
gorge = plan(extrude2d({GORGE},-0.12,0.12)) | rot(-40,0,0) | mat("bleu",color=(0.05,0.15,0.45))
interieur = plan(extrude2d({INTERIEUR},-0.18,0.18) | bevel(all,0.025)) | rot(-40,0,0) | mat("marbre",color=(0.86,0.86,0.85))
lueur_bord = plan(extrude2d({BORD},0.07,0.074)) | rot(-40,0,0) | mat("lueur_bord",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
lueur_bord2 = plan(extrude2d({BORD},-0.074,-0.07)) | rot(-40,0,0) | mat("lueur_bord",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
moyeu_g = cyl(0.2,0.2,segs=32,axis="x",at=(-0.73,0,-0.12)) | bevel(all,0.02) | rot(-40,0,0) | mat("bleu",color=(0.05,0.15,0.45))
moyeu_d = cyl(0.2,0.2,segs=32,axis="x",at=(0.59,0,-0.12)) | bevel(all,0.02) | rot(-40,0,0) | mat("bleu",color=(0.05,0.15,0.45))
face_g = cyl(0.16,0.03,segs=32,axis="x",at=(-0.625,0,-0.12)) | rot(-40,0,0) | mat("marbre",color=(0.86,0.86,0.85))
face_d = cyl(0.16,0.03,segs=32,axis="x",at=(0.485,0,-0.12)) | rot(-40,0,0) | mat("marbre",color=(0.86,0.86,0.85))
fx_moyeu_g = cyl(0.09,0.02,segs=24,axis="x",at=(-0.607,0,-0.12)) | rot(-40,0,0) | mat("fx_moyeu",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
fx_moyeu_d = cyl(0.09,0.02,segs=24,axis="x",at=(0.467,0,-0.12)) | rot(-40,0,0) | mat("fx_moyeu",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
capsule = box(0.62,0.3,0.26,at=(-0.07,0,-0.25),z0=-0.25) | bevel(vertical,0.09) | bevel(top_rim,0.03) | rot(-40,0,0) | mat("marbre",color=(0.86,0.86,0.85))
plaque = box(0.16,0.1,0.03,at=(-0.05,0.0,0.01),z0=0.01) | rot(-40,0,0) | mat("bleu",color=(0.05,0.15,0.45))
fente = box(0.22,0.004,0.05,at=(-0.07,-0.151,-0.14),z0=-0.14) | rot(-40,0,0) | mat("trait",color=(0.4,0.85,1))
fx_oeil = cyl(0.09,0.03,segs=24,axis="x",at=(-0.395,0,-0.12)) | rot(-40,0,0) | mat("fx_oeil",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
fx_oeil2 = cyl(0.09,0.03,segs=24,axis="x",at=(0.255,0,-0.12)) | rot(-40,0,0) | mat("fx_oeil",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
fx_rayon_g = cyl(0.012,0.2,segs=8,axis="x",at=(-0.51,0,-0.12)) | rot(-40,0,0) | mat("fx_rayon",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
fx_rayon_d = cyl(0.012,0.2,segs=8,axis="x",at=(0.37,0,-0.12)) | rot(-40,0,0) | mat("fx_rayon",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
fx_dessous = cyl(0.25,0.02,segs=24,at=(0,0,-1.45)) | mat("fx_dessous",color=(0.4,0.88,1),emissive=(0.3,0.85,1))
