"""Two proposals of blocks of houses for the newer city's plan, and their picture seen from above.

  python3 plan.py lay                 # plan B, the one chosen, written into viaduc.json (again: no change)
  python3 plan.py maps <dir>          # <dir>/actuel.json, A.json, B.json, walks.json: then node plan.mjs <dir>
  python3 plan.py board <dir> <out.jpg>
Each block is given once, on the south side; the map's half turn gives the other. Only `lay` writes viaduc.json.
"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
N = 128
# outlines as drawn (x, z), 45 degree sides through the tiles' middles
WEST = [(41, 99), (42.5, 97.5), (45, 100), (41, 104)]
SOUTH = [(47, 111), (51.5, 106.5), (53, 108), (53, 111)]
EAST = [(61, 106), (64, 103), (66.5, 105.5), (63.5, 108.5)]
BANK = [(62, 78), (64.5, 75.5), (67, 78), (64.5, 80.5)]
EDGE = [(44, 126), (44, 122), (52, 122), (56, 126)]
PLANS = {'A': [WEST, SOUTH], 'B': [WEST, SOUTH, EAST, BANK, EDGE]}
ACROSS, UPWARD = {'points': [[40.25, 111.25], [53.25, 98.25]], 'width': 6}, {'points': [[42.8, 93.8], [61, 112]], 'width': 6}
STREETS = {'A': [ACROSS], 'B': [ACROSS, UPWARD]}
# what the biggest units must walk through, both ways
WALKS = {'A': [['rue horizontale', [43.5, 106.5], [52, 98]], ['rue montante', [44, 95.5], [56, 108]], ["route du pont", [33, 116.5], [56, 116.5]]]}
WALKS['B'] = WALKS['A'] + [['entre sud et est', [54, 105], [61, 112]], ['est et belvédère', [58, 104], [69, 101]], ['rive', [59.5, 84], [70, 77]], ['derrière les gisements', [49, 93.5], [62, 82]], ['bord', [45, 118], [59, 124]]]


def grown(outline, d=.2):
    """The outline with its slanted sides moved out by d, so that the tiles they cross are blocked, never walked on."""
    mx, mz = (sum(p[i] for p in outline) / len(outline) for i in (0, 1)); lines = []
    for (ax, az), (bx, bz) in zip(outline, outline[1:] + outline[:1]):
        nx, nz = bz - az, ax - bx; l = math.hypot(nx, nz); nx, nz = nx / l, nz / l; c = nx * ax + nz * az
        if nx * mx + nz * mz > c: nx, nz, c = -nx, -nz, -c
        lines.append((nx, nz, c + (d if abs(nx * nz) > .1 else 0)))
    out = []
    for (a, b, c), (e, f, g) in zip(lines[-1:] + lines[:-1], lines): k = a * f - b * e; out.append([round((c * f - b * g) / k, 3), round((a * g - c * e) / k, 3)])
    return out


def shapes(name): return [{'shape': 'polygon', 'points': grown(b), 'chasm': True, 'block': True} for b in PLANS[name]]


def bare():
    """The plan without the blocks and streets of either proposal."""
    m = json.load(open(f'{HERE}/viaduc.json')); m['terrain'] = [t for t in m['terrain'] if t not in shapes('B')]; m['streets'] = [t for t in m['streets'] if t not in STREETS['B']]
    return m


def with_plan(name): m = bare(); m['terrain'] += shapes(name); m['streets'] += STREETS[name]; return m


def pavements(m, g):
    """The kit's rule: a street has the same pavement on its two sides. For each street, the median gap between the two
    where walls, banks or the void hold it on both sides (open squares do not count), in tiles."""
    high = lambda x, z: max(g['corners'][(int(z) * N + int(x)) * 4:][:4]); out = {}

    def side(x, z, dx, dz, h):
        d = 0
        while d < 9:
            a, b = x + dx * d, z + dz * d
            if not (0 <= a < N and 0 <= b < N) or g['kind'][int(b) * N + int(a)] or abs(high(a, b) - h) > .6: break
            d += .1
        return d
    for s in m['streets']:
        (ax, az), (bx, bz) = s['points']; l = math.hypot(bx - ax, bz - az); tx, tz = (bx - ax) / l, (bz - az) / l; gap = []
        for i in range(1, round(l * 2)):
            x, z = ax + tx * i / 2, az + tz * i / 2; q = [side(x, z, -tz * k, tx * k, high(x, z)) for k in (1, -1)]
            if min(q) > s['width'] * .375 and max(q) < s['width'] * .375 + 5: gap.append(q[0] - q[1])
        if len(gap) > 5: out[str(s['points'])] = round(sorted(gap)[len(gap) // 2], 1)
    return out


def lay():
    m = with_plan('B'); uneven = {k: v for k, v in pavements(m, json.load(open(f'{HERE}/viaduc-grid.json'))).items() if abs(v) > .7}  # the tiles' stairs hide less
    assert not uneven, f'pavements of two widths: {uneven}'
    json.dump(m, open(f'{HERE}/viaduc.json', 'w'), ensure_ascii=False)


def maps(d):
    os.makedirs(d, exist_ok=True); json.dump(bare(), open(f'{d}/actuel.json', 'w'))
    for name in PLANS: json.dump(with_plan(name), open(f'{d}/{name}.json', 'w'))
    json.dump(WALKS, open(f'{d}/walks.json', 'w'))


def gaps(open_, name):
    """The narrowest way beside each new block: tiles between it and the nearest other obstacle it does not touch."""
    shut = {(i % N, i // N) for i, v in enumerate(open_) if not v}; out = {}
    for k, b in enumerate(PLANS[name]):
        xs, zs = [p[0] for p in b], [p[1] for p in b]; c = (round(sum(xs) / len(xs)), round(sum(zs) / len(zs))); assert c in shut
        own, todo = {c}, [c]
        while todo:
            x, z = todo.pop()
            for t in ((x + i, z + j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
                if t in shut and t not in own: own.add(t); todo.append(t)
        mine = {t for t in own if min(xs) - 1 <= t[0] <= max(xs) and min(zs) - 1 <= t[1] <= max(zs)}
        out[k] = min(math.hypot(max(0, abs(x - a) - 1), max(0, abs(z - e) - 1)) for x, z in mine for a, e in shut - own if abs(x - a) < 16 and abs(z - e) < 16)
    return out


# ---- the picture -------------------------------------------------------------------------------------------------
K, S = 2, 5.5  # drawn twice as large; pixels per tile
INK, SOFT, GOLD = (238, 234, 248), (176, 170, 200), (255, 206, 40)
SIDES = {'x': (255, 120, 70), 'z': (90, 170, 255), 'F': (255, 80, 190), 'V': (120, 235, 130)}  # a street's direction, by the wall that lines it
LETTERS = {'départ': None, 'naturelle': ('N', (120, 235, 130)), 'troisième nord': ('T', (255, 255, 255)), 'quatrième': ('Q', (170, 205, 255)), 'belvédère': ('C', GOLD)}
font = lambda size, bold=False: ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial' + (' Bold' if bold else '') + '.ttf', round(size * K))


def turned(points, turn): return [(N - x, N - z) if turn else (x, z) for x, z in points]


def draw_map(im, ox, oy, name, d):
    dr = ImageDraw.Draw(im); m = json.load(open(f'{d}/{name}.json')); g = json.load(open(f'{HERE}/viaduc-grid.json')); q = S * K
    at = lambda x, z: (ox + x * q, oy + z * q)
    for i in range(N * N):
        x, z = i % N, i // N; c = g['corners'][i * 4:i * 4 + 4]; h = max(c)
        col = (70, 44, 46) if g['kind'][i] == 1 else (12, 10, 30) if g['kind'][i] == 2 else (214, 190, 120) if h - min(c) > .01 else (54, 110, 118) if g['arch'][i] else (54, 62, 84) if h < .1 else (92, 92, 128) if h < 2.1 else (138, 132, 172)
        dr.rectangle((*at(x, z), *at(x + 1, z + 1)), fill=col)
    for s in m['streets']:
        for t in (0, 1):
            p = [at(*a) for a in turned(s['points'], t)]; new = s in STREETS[name]
            dr.line(p, fill=(74, 84, 110) if not new else (88, 100, 134), width=round(s['width'] * .75 * q), joint='curve'); dr.line(p, fill=(216, 176, 60), width=2)
    for t in (0, 1):
        x, z = turned([MARKET[name]], t)[0]; r = MARKET_R[name]
        for a in range(0, 360, 20): dr.arc((*at(x - r, z - r), *at(x + r, z + r)), a, a + 11, fill=(255, 160, 60), width=5)
        for a in range(0, 360, 45): u, v = at(x + r * .55 * math.cos(math.radians(a)), z + r * .55 * math.sin(math.radians(a))); dr.ellipse((u - 4, v - 4, u + 4, v + 4), fill=(255, 160, 60))
        a, b = (at(*p) for p in turned([(34.5, 86.5), (42.5, 94.5)], t)); dr.line((a, b), fill=(60, 230, 230), width=9)
        for b in PLANS[name]:
            o = turned(b, t); dr.polygon([at(*p) for p in o], fill=(168, 92, 60)); cx, cz = (sum(p[i] for p in o) / len(o) for i in (0, 1))
            for (ax, az), (bx, bz) in zip(o, o[1:] + o[:1]):
                k = 'x' if az == bz else 'z' if ax == bx else 'F' if (bx - ax) * (bz - az) < 0 else 'V'; dr.line((at(ax, az), at(bx, bz)), fill=SIDES[k], width=6)
    for b in m['bases']:
        for t in (0, 1):
            for x, z in b['minerals']: u, v = at(*turned([(x + .5, z + .5)], t)[0]); dr.ellipse((u - 5, v - 5, u + 5, v + 5), fill=(255, 160, 50))
            for x, z in b['wells']: u, v = at(*turned([(x + 1.5, z + 1.5)], t)[0]); dr.ellipse((u - 9, v - 9, u + 9, v + 9), fill=(240, 90, 240), outline=(255, 255, 255), width=2)
            size = 4 if b.get('start') else 5; u, v = at(*turned([(b['hq'][0] + size / 2, b['hq'][1] + size / 2)], t)[0])
            tag, col = LETTERS[b['name']] or (('1', (50, 140, 255)), ('2', (240, 60, 50)))[t]; r = 24 if b.get('start') else 18
            dr.ellipse((u - r, v - r, u + r, v + r), fill=col, outline=(20, 16, 40), width=3); dr.text((u, v), tag, font=font(r * .62, True), fill=(255, 255, 255) if b.get('start') else (20, 16, 40), anchor='mm')
    dr.rectangle((*at(0, 0), *at(N, N)), outline=(110, 90, 160), width=2)


MARKET, MARKET_R = {'A': (61, 105), 'B': (57, 101)}, {'A': 5, 'B': 3}  # painted ground only: nothing stands there
TEXT = {'A': ('A. Discrète', '2 îlots par joueur', 'Un abri au débouché du pont du bord ; le reste de la place reste ouvert.'),
        'B': ('B. Urbaine', '5 îlots par joueur', 'La place devient des rues : attaques par petits groupes, embuscades, contournements.')}


def board(d, out):
    me = json.load(open(f'{d}/measures.json')); w, side = 900, round(N * S); h = 86 + 2 * (side + 52) + 128
    im = Image.new('RGB', (w * K, h * K), (15, 12, 28)); dr = ImageDraw.Draw(im); text = lambda x, y, s, size, col=INK, bold=False: dr.text((x * K, y * K), s, font=font(size, bold), fill=col)

    def wrapped(x, y, s, size, wide, col=INK, bold=False):
        line = ''
        for word in s.split() + ['']:
            if not word or dr.textlength(line + word, font=font(size, bold)) > wide * K: text(x, y, line, size, col, bold); y += size * 1.3; line = ''
            line += word + ' '
        return y
    text(14, 10, 'Cité nocturne : deux propositions d\'îlots', 25, bold=True)
    text(14, 45, 'Vue de dessus. En jeu, le coin en haut à gauche est en haut de l\'écran. Bases, minerais, puits et rampes ne bougent pas.', 14, SOFT)
    y = 82
    for name in PLANS:
        t, n, change = TEXT[name]; draw_map(im, 14 * K, (y + 34) * K, name, d); text(14, y, t, 23, GOLD, True)
        x, v = 14 + side + 14, y + 34; wide = w - x - 8; lost = me['actuel']['walkable'] - me[name]['walkable']; gap = min(gaps(me[name]['open'], name).values()); far = lambda n, k: f"{me[n]['dist'][k]:.0f}"
        assert not me[name]['failed']
        for label, value in (('Îlots', n), ('Cases marchables', f"{me[name]['walkable']} au lieu de {me['actuel']['walkable']} (-{lost}, soit {100 * lost / me['actuel']['walkable']:.1f} %)".replace('.', ',')),
                             ('De QG à QG', f"{far(name, 'QG à QG')} cases (avant {far('actuel', 'QG à QG')})"), ('Par le pont du bord', f"{far(name, 'QG à QG par le pont du bord')} cases (avant {far('actuel', 'QG à QG par le pont du bord')})"),
                             ('Passage principal le plus étroit', '6 cases (avant 6) : les rampes'), ('Plus étroit autour des îlots', f'{gap:.1f} cases'.replace('.', ',')), ('Pour le jeu', change)):
            v = wrapped(x, v, label, 13, wide, SOFT); v = wrapped(x, v + 1, value, 15, wide, bold=True) + 11
        y += side + 52
    x0, y0 = 14, y + 2
    for i, (c, s) in enumerate(((SIDES['F'], 'bord de rue horizontale à l\'écran'), (SIDES['V'], 'bord de rue verticale à l\'écran'), (SIDES['x'], 'bord de rue descendant à droite'), (SIDES['z'], 'bord de rue descendant à gauche'), ((168, 92, 60), 'îlot proposé'), ((70, 44, 46), 'immeubles actuels'), ((12, 10, 30), 'canyon'), ((214, 190, 120), 'rampe'), ((54, 110, 118), 'pont'),
                                ((60, 230, 230), 'passerelle de décor, sous la rue'), ((255, 160, 60), 'marché peint au sol, marchable'), ((240, 90, 240), 'puits d\'énergie'))):
        x, v = x0 + i % 3 * 292, y0 + i // 3 * 23; dr.rectangle((x * K, (v + 2) * K, (x + 15) * K, (v + 15) * K), fill=c, outline=SOFT); text(x + 22, v, s, 14)
    text(14, y0 + 97, '1, 2 : départs    N : naturelle    T : troisième    Q : quatrième    C : belvédère    points orange : minerai', 14, SOFT)
    im = im.resize((w, h), Image.LANCZOS)
    for q in range(90, 30, -3):
        im.save(out, quality=q, optimize=True)
        if os.path.getsize(out) <= 120000: break
    print(out, im.size, q, os.path.getsize(out))


if __name__ == '__main__':
    {'lay': lay, 'maps': maps, 'board': board}[sys.argv[1]](*sys.argv[2:])
