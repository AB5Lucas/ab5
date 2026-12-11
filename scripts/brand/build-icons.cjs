/*
 * Ícones HUB a partir de letters.json (letters.py):
 *   public/favicon.svg  — quadrado 512 com rx=104, HUB a 84% da largura
 *   public/icon-hub.svg — quadrado cheio (maskable), HUB a 62% (zona segura)
 *   public/icon-180.png, icon-192.png, icon-512.png — renderizados do icon-hub.svg
 * Uso: NODE_PATH=$(npm root -g) node scripts/brand/build-icons.cjs letters.json
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const W = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const pub = path.join(__dirname, "../../public");
const BG = "#f6f6f4", INK = "#141414", RED = "#f5121f";
const [x0, y0, x1, y1] = W.bbox;

function icon(widthFrac, rx) {
  const s = (512 * widthFrac) / (x1 - x0);
  const tx = 256 - ((x0 + x1) / 2) * s, ty = 256 - ((y0 + y1) / 2) * s;
  const t = (v) => +v.toFixed(4);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512"${rx ? ` rx="${rx}"` : ""} fill="${BG}"/><g transform="matrix(${t(s)} 0 0 ${t(s)} ${t(tx)} ${t(ty)})"><path fill="${INK}" d="${W.H}"/><path fill="${RED}" d="${W.U}"/><path fill="${INK}" fill-rule="evenodd" d="${W.B}${W.Bc}"/></g></svg>\n`;
}

const fav = icon(0.84, 104), full = icon(0.62, 0);
fs.writeFileSync(path.join(pub, "favicon.svg"), fav);
fs.writeFileSync(path.join(pub, "icon-hub.svg"), full);

(async () => {
  const b = await chromium.launch();
  for (const size of [180, 192, 512]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${full}`);
    await p.screenshot({ path: path.join(pub, `icon-${size}.png`) });
    await p.close();
  }
  await b.close();
  console.log("favicon.svg, icon-hub.svg, icon-180/192/512.png");
})();
