"""Dessine les icônes de l'appli (écran d'accueil du téléphone) dans icones/.

Un stickman noir avec son pistolet, sur le fond crème du jeu, et un drone rouge.
Lancement : python outils/icones.py   (il faut Pillow : le Python d'Inkscape l'a)
"""
import os
from PIL import Image, ImageDraw

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, "icones")
FOND = (244, 241, 234)
NOIR = (27, 27, 27)
ROUGE = (220, 38, 38)


def dessiner(taille, marge):
    """marge : part de l'image laissée libre sur les bords (icônes "maskable")."""
    f = 4  # on dessine en grand puis on réduit : traits plus lisses
    T = taille * f
    img = Image.new("RGB", (T, T), FOND)
    d = ImageDraw.Draw(img)
    zone = T * (1 - 2 * marge)
    o = T * marge
    u = zone / 100  # 1 unité = 1 % de la zone utile
    P = lambda x, y: (o + x * u, o + y * u)
    ep = int(6 * u)

    # sol
    d.line([P(4, 90), P(96, 90)], fill=NOIR, width=ep)
    # tête
    cx, cy, r = 38, 26, 11
    d.ellipse([P(cx - r, cy - r), P(cx + r, cy + r)], outline=NOIR, width=ep)
    # corps, jambes, bras
    d.line([P(38, 37), P(38, 64)], fill=NOIR, width=ep)
    d.line([P(38, 64), P(26, 89)], fill=NOIR, width=ep)
    d.line([P(38, 64), P(50, 89)], fill=NOIR, width=ep)
    d.line([P(38, 44), P(26, 60)], fill=NOIR, width=ep)
    d.line([P(38, 44), P(58, 47)], fill=NOIR, width=ep)
    # pistolet
    d.rectangle([P(56, 41.5), P(72, 46.5)], fill=NOIR)
    d.polygon([P(57, 46), P(61.5, 46), P(60, 53), P(55.5, 53)], fill=NOIR)
    # drone rouge
    dx, dy = 76, 22
    fin = int(ep * 0.55)
    d.line([P(dx - 14, dy), P(dx + 14, dy)], fill=ROUGE, width=int(ep * 0.7))
    for c in (-1, 1):
        d.line([P(dx + c * 14, dy), P(dx + c * 14, dy - 6)], fill=ROUGE, width=fin)
        d.line([P(dx + c * 14 - 6, dy - 6), P(dx + c * 14 + 6, dy - 6)], fill=ROUGE, width=fin)
    d.ellipse([P(dx - 4.5, dy - 4.5), P(dx + 4.5, dy + 4.5)], fill=ROUGE)
    d.line([P(dx - 3, dy + 2), P(dx - 6, dy + 8)], fill=ROUGE, width=fin)
    d.line([P(dx + 3, dy + 2), P(dx + 6, dy + 8)], fill=ROUGE, width=fin)
    return img.resize((taille, taille), Image.LANCZOS)


if __name__ == "__main__":
    os.makedirs(SORTIE, exist_ok=True)
    for nom, taille, marge in [
        ("icone-192.png", 192, 0.06),
        ("icone-512.png", 512, 0.06),
        ("icone-masquable-512.png", 512, 0.16),  # Android découpe parfois en cercle
        ("icone-apple-180.png", 180, 0.08),      # iPhone
    ]:
        dessiner(taille, marge).save(os.path.join(SORTIE, nom), optimize=True)
        print("Icône :", nom)
