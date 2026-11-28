"""Builds the trial HD pack (public/hd/<type>.ktx2): the 2K base colour of the Humans' buildings, from the
generation sources kept outside the repository (tools/meshy/out, recherches-visuelles: gitignored, so in the main
checkout only), encoded to KTX2 with Basis Universal (`basisu`, brew install basis_universal, 2.50).

Each source was checked to be the shipped texture before compression (same image downscaled: mean difference
below 6 on 255), so the 2K image fits the shipped model's UVs.

ETC1S by default: 7.5 MB for the 10 buildings, about +4 dB over the shipped 512/1024 textures, and the
GPU reads it as BC1/ETC (4 bits a pixel, about what the shipped textures take today). UASTC reads near the
source (+15 dB) but weighs 49 MB and twice the GPU memory.

Usage: python3 tools/hd/build.py [--root /path/to/main/checkout] [--mode uastc|etc1s]
"""
import argparse, io, json, os, struct, subprocess, tempfile

SOURCES = {
    'alchimisterie': 'recherches-visuelles/humains/refonte/bat/alchimisterie/3d/rewired.glb',
    'caserne': 'tools/meshy/out/caserne-img.glb',
    'creaturium': 'recherches-visuelles/humains/refonte/bat/creaturium/3d/rewired.glb',
    'forge': 'tools/meshy/out/forge-img.glb',
    'fortin': 'recherches-visuelles/humains/refonte/bat/fortin/3d/rewired.glb',
    'grandealchimisterie': 'recherches-visuelles/humains/refonte/bat/grandealchimisterie/3d/rewired.glb',
    'grenier': 'tools/meshy/out/grenier-img.glb',
    'metallurgie': 'tools/meshy/out/metallurgie-img.glb',
    'mine': 'tools/meshy/out/mine-img.glb',
    'tour': 'recherches-visuelles/humains/refonte/bat/tour/3d/rewired.glb',
}


def base_colour(path):
    """The first embedded image of a .glb (Meshy and Rodin models carry the base colour only)."""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    start = 20 + n + 8
    im = j['images'][0]
    v = j['bufferViews'][im['bufferView']]
    o = start + v.get('byteOffset', 0)
    return b[o:o + v['byteLength']], im.get('mimeType', 'image/png')


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    repo = os.path.dirname(os.path.dirname(here))
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=repo, help='checkout holding the sources')
    ap.add_argument('--mode', default='etc1s', choices=['etc1s', 'uastc'])
    a = ap.parse_args()
    out = os.path.join(repo, 'public', 'hd')
    os.makedirs(out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, rel in SOURCES.items():
            data, mime = base_colour(os.path.join(a.root, rel))
            src = os.path.join(tmp, name + ('.jpg' if 'jpeg' in mime else '.png'))
            open(src, 'wb').write(data)
            dst = os.path.join(out, name + '.ktx2')
            mode = ['-uastc', '-uastc_rdo_l', '1.0'] if a.mode == 'uastc' else ['-etc1s', '-q', '255']
            subprocess.run(['basisu', '-ktx2', '-mipmap', *mode, '-file', src, '-output_file', dst], check=True, cwd=tmp, stdout=subprocess.DEVNULL)
            print(f'{name}: {os.path.getsize(dst) / 1e6:.2f} Mo')


if __name__ == '__main__':
    main()
