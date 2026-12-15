# Marca: abertura AB5 → HUB e ícones

Ferramentas só para gerar os arquivos; nada daqui entra no app.

- Python: `pip install opencv-python-headless numpy potracer fonttools`
- Node: `npm i --prefix /tmp/flub flubber@0.4.2` (fora do package.json) e Playwright (`npm root -g`)

```bash
D=/tmp/brand && mkdir -p $D
# 1. logo (URL em src/assets/ab5-logo.png.asset.json, servida pelo app) e fonte
curl -o $D/ab5-logo.png "<url do asset>"
curl -o $D/BarlowCondensed-SemiBold.ttf https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/BarlowCondensed-SemiBold.ttf
# 2. vetoriza o logo (A, Ah, R, X, X5) e gera as letras (H, U, B, Bc)
python3 scripts/brand/vectorize.py $D/ab5-logo.png $D/logo.json
python3 scripts/brand/letters.py $D/BarlowCondensed-SemiBold.ttf $D/logo.json $D/letters.json
# 3. abertura (HTML com SVGs e animação CSS) e ícones
NODE_PATH=/tmp/flub/node_modules node scripts/brand/build-splash.cjs $D/logo.json $D/letters.json src/assets/ab5-hub-splash.html
NODE_PATH=$(npm root -g) node scripts/brand/build-icons.cjs $D/letters.json
```

Desde 15/12 os ícones usam o logo AB5: `NODE_PATH=$(npm root -g) node scripts/brand/build-icons-ab5.cjs` (lê src/assets/ab5-hub-splash.html; build-icons.cjs gera a versão HUB antiga).

Ao trocar os ícones, mude o `?v=ab5a` em `src/routes/__root.tsx` e `public/manifest.webmanifest`.
