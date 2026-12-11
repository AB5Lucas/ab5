"""
Gera as letras H, U, B (Barlow Condensed SemiBold) no mesmo viewBox 200×200 do logo.
  H, U, B = contornos externos; Bc = os 2 furos do B.
Espaçamento 40 unidades; palavra com 92% da largura do logo; altura de caixa (700 u)
centrada no centro vertical do logo; centrada na horizontal do quadro.
Uso: python3 scripts/brand/letters.py <BarlowCondensed-SemiBold.ttf> <logo.json> <saida.json>
Requer: fonttools.
"""
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen

TTF, LOGO, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
CAP, TRACK = 700, 40
font = TTFont(TTF)
gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
logo = json.load(open(LOGO))
bb = [logo["bbox"][k] for k in ("A", "R", "X")]
lx0, ly0 = min(b[0] for b in bb), min(b[1] for b in bb)
lx1, ly1 = max(b[2] for b in bb), max(b[3] for b in bb)

# Largura da palavra em unidades da fonte (do primeiro pixel do H ao último do B).
names = [cmap[ord(c)] for c in "HUB"]
x, pos = 0, []
for n in names:
    pos.append(x); x += hmtx[n][0] + TRACK
def ink(n):
    p = BoundsPen(gs); gs[n].draw(p); return p.bounds
left = pos[0] + ink(names[0])[0]
right = pos[2] + ink(names[2])[2]
s = 0.92 * (lx1 - lx0) / (right - left)
tx = 100 - (left + right) / 2 * s
ty = (ly0 + ly1) / 2 + CAP / 2 * s          # linha de base (Y invertido)

out = {}
for ch, n, px in zip("HUB", names, pos):
    rec = RecordingPen(); gs[n].draw(rec)
    contours, cur = [], []
    for op, args in rec.value:          # separa os contornos
        cur.append((op, args))
        if op in ("closePath", "endPath"):
            contours.append(cur); cur = []
    subs = []
    for c in contours:
        pts = [a for _, args in c for a in args]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        pen = SVGPathPen(None, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
        tp = TransformPen(pen, (s, 0, 0, -s, tx + px * s, ty))
        for op, args in c:
            getattr(tp, op)(*args)
        subs.append(((max(xs) - min(xs)) * (max(ys) - min(ys)), pen.getCommands()))
    subs = [d for _, d in sorted(subs, key=lambda t: -t[0])]
    out[ch] = subs[0]
    if ch == "B":
        out["Bc"] = "".join(subs[1:])
# Caixa da palavra (tinta), para montar os ícones.
out["bbox"] = [tx + left * s, ty - CAP * s, tx + right * s, ty]
json.dump(out, open(OUT, "w"))
print({k: (len(v) if isinstance(v, str) else v) for k, v in out.items()}, "scale", round(s, 4))
