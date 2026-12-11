"""
Vetoriza o logo AB5 (PNG) em 5 caminhos SVG num viewBox 200×200:
  A  = traço de pincel do A (contorno externo)
  R  = semicírculo vermelho (externo)
  X  = quadrado preto do 5 (externo)
  X5 = furos do quadrado (o "5")
  Ah = furos do A (vãos do traço)
Uso: python3 scripts/brand/vectorize.py <ab5-logo.png> <saida.json>
Requer: opencv-python(-headless), numpy, potracer.
"""
import json, sys
import cv2
import numpy as np
import potrace

SRC, OUT = sys.argv[1], sys.argv[2]
UP = 8          # ampliação antes de traçar
VB = 200        # viewBox final

img = cv2.imread(SRC)[:, :, ::-1].astype(int)
R, G, B = img[..., 0], img[..., 1], img[..., 2]
red = (R > 150) & (G < 90) & (B < 90)
blk = (R < 90) & (G < 90) & (B < 90)

# O PNG tem o logo no miolo: recorta um quadrado centrado no logo e leva para 200×200.
ys, xs = np.where(red | blk)
cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
side = (xs.max() - xs.min()) / 0.87          # logo ocupa ~87% da largura do quadro
x0, y0 = int(round(cx - side / 2)), int(round(cy - side / 2))
S = int(round(side))
pad = lambda m: np.pad(m, S, constant_values=False)[S + y0:S + y0 + S, S + x0:S + x0 + S]
red, blk = pad(red), pad(blk)
scale = VB / S

# Preto em duas partes: o quadrado do 5 é a maior componente da direita; o resto é o A.
n, lab, st, _ = cv2.connectedComponentsWithStats(blk.astype(np.uint8), 8)
comps = sorted(range(1, n), key=lambda i: -st[i][4])
big = comps[:2]
sq = max(big, key=lambda i: st[i][0])
square = lab == sq
a_mask = blk & ~square

def trace(mask):
    m = cv2.resize(mask.astype(np.uint8) * 255, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
    m = cv2.GaussianBlur(m, (0, 0), 0.6 * UP)
    bm = m > 127
    path = potrace.Bitmap(bm).trace(turdsize=300, alphamax=1.1, opticurve=True, opttolerance=0.3)
    k = scale / UP
    subs = []
    for curve in path:
        pts = [curve.start_point]
        d = f"M{curve.start_point.x * k:.2f} {curve.start_point.y * k:.2f}"
        for seg in curve.segments:
            if seg.is_corner:
                d += f"L{seg.c.x * k:.2f} {seg.c.y * k:.2f}L{seg.end_point.x * k:.2f} {seg.end_point.y * k:.2f}"
                pts += [seg.c, seg.end_point]
            else:
                d += f"C{seg.c1.x * k:.2f} {seg.c1.y * k:.2f} {seg.c2.x * k:.2f} {seg.c2.y * k:.2f} {seg.end_point.x * k:.2f} {seg.end_point.y * k:.2f}"
                pts += [seg.c1, seg.c2, seg.end_point]
        d += "Z"
        px = [p.x * k for p in pts]; py = [p.y * k for p in pts]
        w, h = max(px) - min(px), max(py) - min(py)
        if w > 0.95 * VB:  # moldura da imagem inteira que o potrace devolve
            continue
        subs.append({"d": d, "area": w * h, "bbox": [min(px), min(py), max(px), max(py)]})
    subs.sort(key=lambda s: -s["area"])
    return subs

out = {}
a, r, x = trace(a_mask), trace(red), trace(square)
out["A"] = a[0]["d"]
# Furos do A (vãos entre as pinceladas e o miolo do D): pintados na cor do fundo.
out["Ah"] = "".join(s["d"] for s in a[1:])
out["R"] = r[0]["d"]
out["X"] = x[0]["d"]
ox = x[0]["bbox"]
# Furos do quadrado = subcaminhos dentro da caixa do contorno externo.
out["X5"] = "".join(s["d"] for s in x[1:] if s["bbox"][0] > ox[0] and s["bbox"][2] < ox[2])
out["bbox"] = {"A": a[0]["bbox"], "R": r[0]["bbox"], "X": ox}
json.dump(out, open(OUT, "w"))
print({k: (len(v) if isinstance(v, str) else v) for k, v in out.items()})
