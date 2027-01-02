/*
 * Monta src/assets/ab5-hub-splash.html: o logo AB5 vira a palavra HUB.
 *
 * Só animação CSS de transform e opacity, que o navegador roda no compositor (fora da thread principal):
 * a abertura continua fluida enquanto o app carrega JavaScript, dados e gráficos por baixo.
 * (A versão anterior animava o "d" dos caminhos em SMIL, que roda na thread principal e travava
 * no primeiro acesso aos dashboards.)
 *
 * Camadas, de baixo para cima, num quadro 200×200:
 *   1. A (com os vãos na cor do fundo) e uma cortina na cor do fundo que desliza para a direita (entrada do A)
 *   2. semicírculo vermelho, scaleX 0→1 a partir da borda reta
 *   3. quadrado do 5, opacidade e translateY
 *   4. a transformação A→H, R→U, X→B em quadros pré-calculados (flubber), cada um opaco (com o fundo),
 *      entrando por opacidade sobre o anterior: a fusão entre quadros vizinhos deixa o movimento contínuo.
 *      Os furos (vãos do A, o 5, os furos do B) entram em cada quadro com a opacidade daquele instante.
 *
 * Sem piscar (02/01/2027). Três regras, que valem juntas:
 *   a. As animações ficam num <style> no FIM do HTML, depois do último quadro; o <style> do começo só tem o que
 *      é parado e deixa a caixa invisível. O HTML chega da rede em pedaços e o navegador desenha entre um pedaço
 *      e outro: com as animações no começo, cada pedaço começava no seu relógio, os quadros do pedaço seguinte
 *      entravam atrasados e o logo AB5 de baixo voltava a aparecer no meio da troca. No fim, todas nascem juntas.
 *   b. Cada quadro entra e FICA (fill both), nunca some: mesmo com atraso, nada expõe o que está embaixo.
 *      will-change mantém as camadas estáveis no compositor (sem refazer a pintura a cada quadro que termina).
 *   c. Como os quadros ficam empilhados, todo pixel meio transparente de um quadro precisa cair em cima do fundo
 *      opaco do próprio quadro; senão o arredondamento de cada camada escurece a borda aos poucos. Por isso o
 *      fundo de cada quadro cobre também o que os furos passam da caixa, e o retângulo é crispEdges.
 *
 * Entradas: JSON de vectorize.py (A, Ah, R, X, X5) e de letters.py (H, U, B, Bc).
 * flubber fica fora do app: instale num diretório à parte e aponte NODE_PATH para ele.
 *   npm i --prefix /tmp/flub flubber@0.4.2
 *   NODE_PATH=/tmp/flub/node_modules node scripts/brand/build-splash.cjs logo.json letters.json src/assets/ab5-hub-splash.html
 */
const fs = require("fs");
const { interpolate } = require("flubber");

const [logoFile, lettersFile, outFile] = process.argv.slice(2);
const L = JSON.parse(fs.readFileSync(logoFile, "utf8"));
const W = JSON.parse(fs.readFileSync(lettersFile, "utf8"));

const T0 = 1.75, DUR = 1.1;          // transformação: início e duração (s)
const N = 31;                        // quadros da transformação (~27 por segundo, fundidos dois a dois)
const D = DUR / (N - 1);             // intervalo entre quadros
const SEG = 2.5;                     // maxSegmentLength do flubber
const EASE = "cubic-bezier(0.22,1,0.36,1)";

const inOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const s3 = (v) => +v.toFixed(3);

// Número em décimos → texto curto ("12" → "1.2", "-3" → "-.3", "40" → "4").
function tenth(n) {
  if (n === 0) return "0";
  const neg = n < 0, a = Math.abs(n);
  let s = a % 10 === 0 ? String(a / 10) : (a / 10).toFixed(1);
  if (s.startsWith("0.")) s = s.slice(1);
  return (neg ? "-" : "") + s;
}
// Polígono → caminho relativo; arredonda o absoluto antes, então o erro não acumula.
function ringToD(ring) {
  let out = "", px = 0, py = 0, first = true;
  for (const [x, y] of ring) {
    const X = Math.round(x * 10), Y = Math.round(y * 10);
    if (first) { out = `M${tenth(X)} ${tenth(Y)}l`; first = false; }
    else if (X !== px || Y !== py) {
      for (const v of [X - px, Y - py]) {
        const t = tenth(v);
        out += out.endsWith("l") || t.startsWith("-") ? t : " " + t;
      }
    }
    px = X; py = Y;
  }
  return out + "z";
}
const round1 = (d) => d.replace(/-?\d*\.?\d+(e-?\d+)?/g, (n) => tenth(Math.round(Number(n) * 10)));

const morphs = [
  { from: L.A, to: W.H, fill: "var(--splash-ink)" },
  { from: L.R, to: W.U, fill: "var(--splash-red)", stroke: true },
  { from: L.X, to: W.B, fill: "var(--splash-ink)" },
].map((m) => ({ ...m, f: interpolate(m.from, m.to, { maxSegmentLength: SEG, string: false }) }));

// Quadros: instante t_k = T0 + k·D, progresso com inOutCubic.
const frames = Array.from({ length: N }, (_, k) => {
  const p = inOutCubic(k / (N - 1));
  return { t: T0 + k * D, rings: morphs.map((m) => m.f(p)) };
});

// Caixa que contém todos os quadros (as camadas dos quadros ocupam só ela: menos memória de GPU).
let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
for (const fr of frames) for (const ring of fr.rings) for (const [x, y] of ring) {
  bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y);
}
bx0 = Math.floor(bx0 - 2); by0 = Math.floor(by0 - 2); bx1 = Math.ceil(bx1 + 2); by1 = Math.ceil(by1 + 2);
const bw = bx1 - bx0, bh = by1 - by0;

// Caixa de um caminho de furo (comandos absolutos; os pontos de controle entram na conta, então sobra folga).
function pathBox(d) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const X = (v) => { x0 = Math.min(x0, v); x1 = Math.max(x1, v); }, Y = (v) => { y0 = Math.min(y0, v); y1 = Math.max(y1, v); };
  for (const [, c, body] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = (body.match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map(Number);
    if (c === "Z" || c === "z") continue;
    if (c === "H") n.forEach(X);
    else if (c === "V") n.forEach(Y);
    else if ("MLCQST".includes(c)) n.forEach((v, i) => (i % 2 ? Y(v) : X(v)));
    else throw new Error(`pathBox: comando "${c}" não previsto (só os absolutos M L C Q S T H V Z)`);
  }
  return [x0, y0, x1, y1];
}
// Fundo de cada quadro (regra c do cabeçalho): a caixa dos quadros mais o que os furos, desenhados na cor do
// fundo, passam dela (hoje os vãos do A passam 6,9 à esquerda).
let fx0 = bx0, fy0 = by0, fx1 = bx1, fy1 = by1;
for (const d of [L.Ah, L.X5, W.Bc]) {
  const [x0, y0, x1, y1] = pathBox(d);
  fx0 = Math.min(fx0, Math.floor(x0 - 1)); fy0 = Math.min(fy0, Math.floor(y0 - 1));
  fx1 = Math.max(fx1, Math.ceil(x1 + 1)); fy1 = Math.max(fy1, Math.ceil(y1 + 1));
}
const pct = (v) => `${s3((v / 200) * 100)}%`;
const frameBox = `left:${pct(bx0)};top:${pct(by0)};width:${pct(bw)};height:${pct(bh)}`;

// Borda reta do semicírculo vermelho = menor x da caixa do traço.
const RX = L.bbox.R[0];
const BG = "var(--splash-bg)";
const redAttrs = `fill="var(--splash-red)" stroke="var(--splash-red)" stroke-width="0.8" stroke-linejoin="round"`;

const base0 = frames[0].rings.map(ringToD);
const hole = (id, op) => (op <= 0.001 ? "" : `<use href="#${id}"${op < 0.999 ? ` opacity="${s3(op)}"` : ""}/>`);

const frameSvgs = frames.map((fr, k) => {
  const [a, r, x] = fr.rings.map(ringToD);
  const out = 1 - clamp01((fr.t - T0) / 0.4);          // vãos do A e o 5 somem em 0,4 s
  const bc = clamp01((fr.t - 2.52) / 0.33);            // furos do B entram de 2,52 a 2,85 s
  const last = k === N - 1;
  const delay = last ? T0 + (N - 2) * D : T0 + (k - 1) * D;
  return `<svg class="ab5s-f${last ? " ab5s-last" : ""}" viewBox="${bx0} ${by0} ${bw} ${bh}" style="${frameBox};animation-delay:${s3(delay)}s">`
    + `<rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" fill="${BG}"/>`
    + `<path fill="var(--splash-ink)" d="${a}"/>${hole("ab5s-ah", out)}`
    + `<path fill="var(--splash-ink)" d="${x}"/>${hole("ab5s-5", out)}${hole("ab5s-bc", bc)}`
    + `<path ${redAttrs} d="${r}"/></svg>`;
});

// Estilo do começo: só o que é parado; a caixa fica invisível até o estilo do fim chegar (regra a).
const cssBase = `.ab5s{position:relative;width:min(56vw,420px);height:min(56vw,420px);overflow:hidden;visibility:hidden}`
  + `.ab5s>svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible}`
  + `.ab5s>.ab5s-defs{width:0;height:0}`
  + `.ab5s-cover{position:absolute;inset:0;background:${BG}}`
  + `.ab5s>.ab5s-r{transform-origin:${pct(RX)} 50%}`
  + `.ab5s>.ab5s-f{opacity:0}`
  + `.ab5s>.ab5s-f>rect{shape-rendering:crispEdges}`;
// Estilo do fim, depois do último quadro: mostra a caixa e liga todas as animações no mesmo instante.
// Os quadros entram em D segundos e ficam (regra b).
const cssAnim = `.ab5s{visibility:visible}`
  + `.ab5s-cover{animation:ab5s-rev .8s ${EASE} .15s both}`
  + `@keyframes ab5s-rev{from{transform:translateX(0)}to{transform:translateX(100%)}}`
  + `.ab5s>.ab5s-r{animation:ab5s-sx .5s ${EASE} .55s both}`
  + `@keyframes ab5s-sx{from{transform:scaleX(0)}to{transform:scaleX(1)}}`
  + `.ab5s>.ab5s-x{animation:ab5s-up .4s ${EASE} .85s both}`
  + `@keyframes ab5s-up{from{opacity:0;transform:translateY(3%)}to{opacity:1;transform:translateY(0)}}`
  + `.ab5s>.ab5s-f{will-change:opacity;animation:ab5s-in ${s3(D)}s linear both}`
  + `@keyframes ab5s-in{from{opacity:0}to{opacity:1}}`
  // Movimento reduzido: só o quadro final, parado.
  + `@media (prefers-reduced-motion:reduce){.ab5s>*{animation:none!important;opacity:0}.ab5s>.ab5s-f{will-change:auto}.ab5s>.ab5s-last{opacity:1}}`;

const html = `<style>${cssBase}</style><div class="ab5s" role="img" aria-label="AB5 HUB">`
  + `<svg class="ab5s-defs" aria-hidden="true"><defs>`
  + `<path id="ab5s-ah" fill="${BG}" d="${round1(L.Ah)}"/>`
  + `<path id="ab5s-5" fill="${BG}" d="${round1(L.X5)}"/>`
  + `<path id="ab5s-bc" fill="${BG}" d="${round1(W.Bc)}"/></defs></svg>`
  + `<svg viewBox="0 0 200 200"><path fill="var(--splash-ink)" d="${base0[0]}"/><use href="#ab5s-ah"/></svg>`
  + `<div class="ab5s-cover"></div>`
  + `<svg class="ab5s-r" viewBox="0 0 200 200"><path ${redAttrs} d="${base0[1]}"/></svg>`
  + `<svg class="ab5s-x" viewBox="0 0 200 200"><path fill="var(--splash-ink)" d="${base0[2]}"/><use href="#ab5s-5"/></svg>`
  + frameSvgs.join("")
  + `</div><style>${cssAnim}</style>\n`;

fs.writeFileSync(outFile, html);
const gz = require("zlib").gzipSync(html).length;
console.log(`${outFile}: ${html.length} bytes, gzip ${gz}, ${N} quadros, caixa ${bx0} ${by0} ${bw}×${bh}`);
