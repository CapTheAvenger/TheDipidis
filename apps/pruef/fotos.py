"""Macht aus Kartenscans Handyfotos (schraeg, Rauschen, Unschaerfe, Lichtfleck) fuer die Messung der Texterkennung (FE-154)."""
import io, json, os, random, sys, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
aus = sys.argv[1]; os.makedirs(aus, exist_ok=True); random.seed(7); np.random.seed(7)
def schraeg(b, n, W, H, breite):
    h = int(breite * b.height / b.width); x, y = (W - breite) // 2, (H - h) // 2; j = lambda: random.uniform(-n, n) * breite
    ziel = [(x + j(), y + j()), (x + breite + j(), y + j()), (x + breite + j(), y + h + j()), (x + j(), y + h + j())]
    quelle = [(0, 0), (b.width, 0), (b.width, b.height), (0, b.height)]
    A = []; B = []
    for (u, v), (s, t) in zip(ziel, quelle): A += [[u, v, 1, 0, 0, 0, -s * u, -s * v], [0, 0, 0, u, v, 1, -t * u, -t * v]]; B += [s, t]
    k = np.linalg.solve(np.array(A), np.array(B)); m = Image.new('L', b.size, 255)
    return b.transform((W, H), Image.PERSPECTIVE, k, Image.BICUBIC), m.transform((W, H), Image.PERSPECTIVE, k)
for i, (s, n, name, url) in enumerate(json.load(open(os.path.join(os.path.dirname(__file__), 'karten.json')))):
    try: b = Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read())).convert('RGB')
    except Exception as e: print('fehlt', s, n, e); continue
    for grad, neig, unsch, rausch, breite in (('leicht', .02, .6, 5, 980), ('schwer', .07, 1.3, 14, 760)):
        W, H = 1170, 1560; g = Image.new('RGB', (W, H), tuple(random.randint(60, 190) for _ in range(3)))
        f, m = schraeg(b, neig, W, H, breite); g.paste(f, (0, 0), m)
        if grad == 'schwer':
            l = Image.new('L', (W, H), 0); x, y = random.randint(100, W - 400), random.randint(100, H - 400); ImageDraw.Draw(l).ellipse([x, y, x + 320, y + 200], fill=150)
            g.paste((255, 255, 255), (0, 0), l.filter(ImageFilter.GaussianBlur(60)))
        a = np.asarray(g.filter(ImageFilter.GaussianBlur(unsch))).astype(float) * random.uniform(.7, 1.1) + np.random.normal(0, rausch, (H, W, 3))
        Image.fromarray(a.clip(0, 255).astype('uint8')).save(f'{aus}/{i:03d}_{s}_{n}_{grad}.jpg', quality=85)
