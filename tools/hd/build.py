"""Builds the trial HD pack (public/hd/<type>.ktx2): the 2K base colour of the Humans' models, from the
generation sources kept outside the repository (tools/meshy/out, recherches-visuelles: gitignored, so in the main
checkout only), encoded to KTX2 with Basis Universal (`basisu`, brew install basis_universal, 2.50).

Each source was checked to be the shipped texture before compression (same image downscaled: mean difference
below 7.5 on 255), so the 2K image fits the shipped model's UVs.

ETC1S by default: 7.5 MB for the 10 buildings, about +4 dB over the shipped 512/1024 textures, and the
GPU reads it as BC1/ETC (4 bits a pixel, about what the shipped textures take today). UASTC reads near the
source (+15 dB) but weighs 49 MB and twice the GPU memory.

Usage: python3 tools/hd/build.py [--root /path/to/main/checkout] [--mode uastc|etc1s] [--only a,b]
"""
import argparse, io, json, os, struct, subprocess, tempfile

R = 'recherches-visuelles/humains/refonte/'
UASTC = {'scutum', 'legionnaire', 'plesiosaure', 'grenier', 'mine'}  # encoded UASTC whatever --mode says (see below)
SOURCES = {
    # buildings
    'alchimisterie': R + 'bat/alchimisterie/3d/rewired.glb',
    'caserne': 'tools/meshy/out/caserne-img.glb',
    # modelled anew in Blender (sources-3d/humains-conseil-763/jeu), their pictures at 2048 px, their stone in the Caserne's grey and cream (humains-conseil-766)
    'conseil': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-conseil-766/conseil-couleur.png',
    'grandconseil': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-conseil-766/grandconseil-couleur.png',
    'creaturium': R + 'bat/creaturium/3d/rewired.glb',
    'cuve': R + 'bat/cuve/3d/rewired.glb',
    # modelled anew in Blender (sources-3d/humains-forge-0303), its picture painted at 2048 px
    'forge': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-forge-0303/forge-couleur.png',
    'fortin': R + 'bat/fortin/3d/rewired.glb',
    'grandealchimisterie': R + 'bat/grandealchimisterie/3d/rewired.glb',
    # unfolded anew, its own blocks cleaned in the Caserne's hue, at 2048 px (sources-3d/humains-grenier-770)
    'grenier': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-grenier-770/grenier-hd.png',
    # modelled anew in Blender (sources-3d/humains-metallurgie-0303), its picture painted at 2048 px
    'metallurgie': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-metallurgie-0303/metallurgie-couleur.png',
    # unfolded anew the same way (sources-3d/humains-mine-770)
    'mine': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-mine-770/mine-hd.png',
    'tour': R + 'bat/tour/3d/rewired.glb',
    # units, and the staff and shield they carry
    'allosaure': R + 'bat/allosaure/3d/rewired.glb',
    'ankylosaure': R + 'bat/ankylosaure/3d/rewired.glb',
    # its 2048 px source repainted by tools/meshy/bourdonfix.py (hull wood, cyan bottle), before compression
    'bourdon': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/bourdon-hd-2312/bourdon-couleur.png',
    # its 2048 px map cleaned by sources-3d/legionnaire-texture-577/clean.py (navy folds out of the team colour), before compression
    'legionnaire': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/legionnaire-texture-577/legionnaire-couleur.png',
    'minealchimique': R + 'bat/minealchimique/3d/rewired.glb',
    'minechimique': R + 'bat/minechimique/3d/rodin.glb',
    'pegase': R + 'bat/pegase/3d/rewired.glb',
    'plesiosaure': 'tools/meshy/out/plesiosaure-img.glb',
    'scarabee': R + 'bat/scarabee/3d/rewired.glb',
    'cristal': R + 'p12/baton-cristal.glb',
    # its 2048 px map cleaned by sources-3d/scutum-texture-575/clean.py (smooth blue, even cyan rim), before compression
    'scutum': '~/Documents/INFORMATIQUE/Xcraft/sources-3d/scutum-texture-575/scutum-couleur.png',
    'fusil': R + 'p9/carabine.glb',
    'piqueur': R + '3d/prod/outil.glb',
    'scie': R + 'p9/glaive.glb',
    # Isdaris: the units (and the staff and rifle they carry), and the marble of every building and unit, made again
    # at 2048 px from its own recipe (tools/hd/marbre_a.py, run in Blender)
    'archer': 'tools/meshy/out/archer-a2.glb',
    'creature': 'tools/meshy/out/creature-b3.glb',
    'rayon': 'tools/meshy/out/arc-a2.glb',
    'marbre-isdaris': 'tools/hd/marbre_a.py',
    # Z: the Espion's first source, 1024 px; the one that ships is set further down, as are the other Z models'
    'zespion': '~/Library/Application Support/Claude/side-session-notes/local_e63aee6d-4ca1-4eb8-a8b4-d79235446a7b/concepts-z/3d/espion-v2.glb',
}
# Z buildings repainted from their painted picture (the picture cast back onto the model from the game's camera, at
# 2048 px; the shipped texture is that image at 1024): the image itself.
Z = 'recherches-visuelles/isdaris-batiments/3d/blender-fable/z/textures/'
SOURCES.update({'intelligence': Z + 'intelligence-v19.png', 'plateforme': Z + 'plateforme-v6.png'})
# the Assimilateur built in Blender (08/12, tools/blender/z_assimilateur.py game=): its 2048 px bake, before compression
SOURCES['assimilateur'] = '~/Documents/INFORMATIQUE/Xcraft/revues/z/batiments-0812/assimilateur-blender/jeu/assim-hd-source.glb'
# the Centre de recherche built in Blender (09/12, tools/blender/z_centrerecherche.py game=): the same
SOURCES['centrerecherche'] = '~/Documents/INFORMATIQUE/Xcraft/revues/z/batiments-0812/centrerecherche-blender/jeu/centre-hd-source.glb'
# the other Z buildings built in Blender the same way (20/12): their bakes, before compression
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/revues/z/blender-1912/hd-2012/jeu/{t}-meshy.glb' for t in ('centresocles', 'armement', 'optimisation', 'centrek', 'vacarme', 'tourelle')})

# the four Z buildings cut on 23/12 (points 399, 451) have new UVs: their 2048 px colour baked again from those same sources
SOURCES.update({t: os.path.expanduser(f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/z-allegement-2312/{t}-couleur.png') for t in ('assimilateur', 'centrerecherche', 'centrek')})

# the infantry lightened on 23/12: their 2048 px colour, the empty UV gutter their coarser triangles showed in black filled
# (sources-3d/humains-gouttieres-612/remplir.py, backlog 612)
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-gouttieres-612/{t}-couleur.png' for t in ('alchimiste', 'auxiliaire', 'serf', 'soigneur')})
# the evolutions of backlog 612, then the user's remarks of 25/12 (dark cracks out of the cloth, lighter leather and steel) painted over those same images
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-infanterie-612/{t}-couleur.png' for t in ('soigneur',)})
# the Auxiliaire and the Légionnaire (point 688): their paint cleaned and its islands put in another place, the team colour's apart from the rest
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-textures-688/{t}-couleur.png' for t in ('auxiliaire', 'legionnaire')})
# the same for these units, their paint moved and not touched (sources-3d/textures-rangees-688)
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/textures-rangees-688/{t}-couleur.png' for t in ('archer', 'soigneur', 'alchimiste', 'serf', )})
# the Soigneur's staff and the Serf's drill made again in Blender (25/12): their 2048 px colour
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-armes-2512/{t}-couleur.png' for t in ('cristal', 'piqueur')})
# the Phalange (look B, no flask): its 2048 px colour in the shipped UVs
SOURCES['phalangiste'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-phalange-0304/phalangiste-couleur.png'
# the two Pods, baked again with the contrast set right (backlog 481): the 2048 px colour in the shipped UVs. The Pod
# supérieur's (tools/blender/z_podsup.py, cut by z_cut.sh with REBAKE=1) has its own folder, with its full export.
SOURCES['pod'] = os.path.expanduser('~/Documents/INFORMATIQUE/Xcraft/sources-3d/contraste-481/pod-couleur.png')
SOURCES['podsup'] = os.path.expanduser('~/Documents/INFORMATIQUE/Xcraft/sources-3d/podsup-texture-481/podsup-couleur.png')
# the Ankylosaure's seat, plume and picture made again (backlog 612, sources-3d/humains-dinosaures-0303/anky.py): its own new UVs
SOURCES['ankylosaure'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-dinosaures-0303/ankylosaure-couleur.png'
# the Plésiosaure's, its crossbow under its belly painted with it (atlas.py)
SOURCES['plesiosaure'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-plesiosaure-rotule-0304/atlas.png'

# the last Z units at 2048 px (backlog 170, 25/12), their colour on the shipped UVs: the Coléoptère's own bake, the
# Drone's done again from its Blender model (sources-3d/drone-hd-0303/refaire.sh)
SOURCES['coleoptere'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/coleoptere-s2-2312/coleoptere-couleur.png'
SOURCES['drone'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/drone-hd-0303/drone-couleur.png'
SOURCES['zespion'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/zespion-hd-0303/zespion-couleur.png'  # tools/blender/z_espion.sh
# the player's colour painted into their 2048 px source (backlog 687, sources-3d/couleur-joueur-687/peindre.py): the Mine
# alchimique's ring and lid, the flat border round the Plate-forme's grid, the Mine chimique's crown of stones, the
# Réservoir's hoops and cart sides, the Bourdon's night blue made plain blue, one more hull plate on the Pod supérieur,
# the outside of the Drone's bin, one metal band on the Centre d'armement's roof
for name in ('minealchimique', 'plateforme', 'minechimique', 'cuve', 'bourdon', 'podsup', 'drone', 'armement'):
    SOURCES[name] = f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/couleur-joueur-687/{name}-couleur.png'
# the Tanière with its ramp and the two evolutions (745): the same 2048 px images, the band of their new pieces below (sources-3d/z-evolutions-3112/hd.py)
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/z-evolutions-3112/{t}-couleur.png' for t in ('centresocles', 'grandetaniere', 'armementplus')})
# the Centre K made from the Centre O (745): the Centre O's image, the band of its new pieces below
SOURCES['centrek'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/z-evolutions-3112/centrek-couleur.png'
# the Drone's again, its legs' paint in its tracks' places (745, sources-3d/drone-pattes-745/refaire.sh)
SOURCES['drone'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/drone-pattes-745/drone-couleur-2048.png'
# their painted line of light taken off, now a real tube over it (754, sources-3d/humains-tuyaux-754/efface.py)
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-tuyaux-754/{t}-couleur.png' for t in ('tour', 'fortin', 'creaturium', 'alchimisterie', 'grandealchimisterie')})

# the Intelligence centrale built in Blender from its painted board (753, sources-3d/z-centrale-753/paquet.sh)
SOURCES['intelligence'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/z-centrale-753/intelligence-couleur.png'
# the Intelligence suprême, built on the same base (z-supreme-753/paquet.sh)
SOURCES['supreme'] = '~/Documents/INFORMATIQUE/Xcraft/sources-3d/z-supreme-753/supreme-couleur.png'
# both Conseils' walls repainted in uneven ashlar (776, sources-3d/humains-conseil-pierres-770); UASTC: ETC1S blurred the thin painted joints
SOURCES.update({t: f'~/Documents/INFORMATIQUE/Xcraft/sources-3d/humains-conseil-pierres-770/{t}-couleur.png' for t in ('conseil', 'grandconseil')})
UASTC |= {'conseil', 'grandconseil'}


def base_colour(path):
    """The base colour image embedded in a .glb: the first textured material's (the shipped models also carry a
    normal and a roughness map, often before it), else the first image."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    start = 20 + n + 8
    k = 0
    for m in j.get('materials', []):
        t = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
        if t:
            tex = j['textures'][t['index']]
            k = tex.get('source', tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source', 0))
            break
    im = j['images'][k]
    v = j['bufferViews'][im['bufferView']]
    o = start + v.get('byteOffset', 0)
    return b[o:o + v['byteLength']], im.get('mimeType', 'image/png')


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    repo = os.path.dirname(os.path.dirname(here))
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=repo, help='checkout holding the sources')
    ap.add_argument('--mode', default='etc1s', choices=['etc1s', 'uastc'])
    ap.add_argument('--only', help='comma-separated names: rebuild these alone')
    a = ap.parse_args()
    out = os.path.join(repo, 'public', 'hd')
    os.makedirs(out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, rel in SOURCES.items():
            if a.only and name not in a.only.split(','):
                continue
            if rel.endswith('.py'):  # a recipe: Blender draws it at 2048 px
                src = os.path.join(tmp, name + '.png')
                subprocess.run([os.environ.get('BLENDER', '/Applications/Blender.app/Contents/MacOS/Blender'), '-b', '--factory-startup', '-P', os.path.join(repo, rel), '--', '2048', src], check=True, stdout=subprocess.DEVNULL)
            elif rel.endswith('.png'):  # the 2048 px image itself
                src = os.path.join(a.root, os.path.expanduser(rel))
            else:
                data, mime = base_colour(os.path.join(a.root, os.path.expanduser(rel)))
                src = os.path.join(tmp, name + ('.jpg' if 'jpeg' in mime else '.png'))
                open(src, 'wb').write(data)
            dst = os.path.join(out, name + '.ktx2')
            # UASTC for the scutum always: the team shader multiplies its dark blue's light by 2.4, which blew ETC1S's
            # blocks up into patches and stair-steps (the user 23/12: « nettoyer la texture du bouclier »); the Légionnaire's
            # cloth the same, its team colour edged against its dark folds (point 577); the Plésiosaure's skin and
            # wood, whose colours the shader deepens by 1.8, came out blotched yellow and green (point 612);
            # the Grenier's and the Mine's dark slate and wood turned blue by specks, which took the player's colour (point 770)
            mode = ['-uastc', '-uastc_rdo_l', '1.0'] if a.mode == 'uastc' or name in UASTC else ['-etc1s', '-q', '255']
            subprocess.run(['basisu', '-ktx2', '-mipmap', *mode, '-file', src, '-output_file', dst], check=True, cwd=tmp, stdout=subprocess.DEVNULL)
            print(f'{name}: {os.path.getsize(dst) / 1e6:.2f} Mo')


if __name__ == '__main__':
    main()
