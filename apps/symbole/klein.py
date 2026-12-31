"""klein.py <quelle.png> <kante in px> <ziel.png>: verkleinert ein App-Symbol."""
import sys
from PIL import Image
q, px, ziel = sys.argv[1:4]
Image.open(q).resize((round(float(px)),) * 2, Image.LANCZOS).save(ziel)
