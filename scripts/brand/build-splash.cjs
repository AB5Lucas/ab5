/*
 * Monta src/assets/ab5-hub-splash.svg: o logo AB5 vira a palavra HUB (SMIL, viewBox 200).
 * Entradas: JSON de vectorize.py (A, Ah, R, X, X5) e de letters.py (H, U, B, Bc).
 * flubber fica fora do app: instale num diretório à parte e aponte NODE_PATH para ele.
 *   npm i --prefix /tmp/flub flubber@0.4.2
 *   NODE_PATH=/tmp/flub/node_modules node scripts/brand/build-splash.cjs logo.json letters.json src/assets/ab5-hub-splash.svg
 */
const fs = require("fs");
const { interpolate } = require("flubber");

const [logoFile, lettersFile, outFile] = process.argv.slice(2);
const L = JSON.parse(fs.readFileSync(logoFile, "utf8"));
const W = JSON.parse(fs.readFileSync(lettersFile, "utf8"));

const N = 13; // quadros-chave
const inOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const r1 = (v) => {
  const s = (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return s === "-0" ? "0" : s;
};
const ringToD = (ring) => "M" + ring.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L") + "Z";
const round1 = (d) => d.replace(/-?\d*\.?\d+(e-?\d+)?/g, (n) => r1(Number(n)));

const keyTimes = Array.from({ length: N }, (_, i) => +(i / (N - 1)).toFixed(4)).join(";");

function morph(from, to) {
  // string:false para todos os quadros terem a mesma estrutura (o flubber devolve o texto
  // original nas pontas quando string:true, e o SMIL só interpola caminhos iguais).
  const f = interpolate(from, to, { maxSegmentLength: 2.5, string: false });
  const frames = Array.from({ length: N }, (_, i) => ringToD(f(inOutCubic(i / (N - 1)))));
  return {
    d0: frames[0],
    anim: `<animate attributeName="d" begin="1.75s" dur="1.1s" fill="freeze" keyTimes="${keyTimes}" values="${frames.join(";")}"/>`,
  };
}

// Borda reta do semicírculo vermelho: o menor x da caixa do traço.
const RX = r1(L.bbox.R[0]);
const ease = 'calcMode="spline" keyTimes="0;1" keySplines="0.22 1 0.36 1"';

const a = morph(L.A, W.H);
const r = morph(L.R, W.U);
const x = morph(L.X, W.B);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="AB5 HUB">
<defs><clipPath id="ab5s-clip"><rect x="0" y="0" width="0" height="200"><animate attributeName="width" begin="0.15s" dur="0.8s" from="0" to="200" fill="freeze" ${ease}/></rect></clipPath></defs>
<path clip-path="url(#ab5s-clip)" fill="var(--splash-ink)" d="${a.d0}">${a.anim}</path>
<path clip-path="url(#ab5s-clip)" fill="var(--splash-bg)" d="${round1(L.Ah)}"><animate attributeName="opacity" begin="1.75s" dur="0.4s" from="1" to="0" fill="freeze"/></path>
<g transform="translate(${RX} 0)"><g transform="scale(0 1)"><animateTransform attributeName="transform" type="scale" begin="0.55s" dur="0.5s" from="0 1" to="1 1" fill="freeze" ${ease}/><g transform="translate(-${RX} 0)"><path fill="var(--splash-red)" stroke="var(--splash-red)" stroke-width="0.8" stroke-linejoin="round" d="${r.d0}">${r.anim}</path></g></g></g>
<g opacity="0" transform="translate(0 6)"><animate attributeName="opacity" begin="0.85s" dur="0.4s" from="0" to="1" fill="freeze" ${ease}/><animateTransform attributeName="transform" type="translate" begin="0.85s" dur="0.4s" from="0 6" to="0 0" fill="freeze" ${ease}/><path fill="var(--splash-ink)" d="${x.d0}">${x.anim}</path><path fill="var(--splash-bg)" d="${round1(L.X5)}"><animate attributeName="opacity" begin="1.75s" dur="0.4s" from="1" to="0" fill="freeze"/></path></g>
<path fill="var(--splash-bg)" opacity="0" d="${round1(W.Bc)}"><animate attributeName="opacity" begin="2.52s" dur="0.33s" from="0" to="1" fill="freeze"/></path>
</svg>
`;
fs.writeFileSync(outFile, svg);
const gz = require("zlib").gzipSync(svg).length;
console.log(`${outFile}: ${svg.length} bytes, gzip ${gz}`);
