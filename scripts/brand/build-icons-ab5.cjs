/*
 * Ícones com o logo AB5 (não HUB), tirados do logo vetorizado da abertura:
 *   public/favicon.svg  — quadrado 512 com rx=104, logo a 84%
 *   public/icon-ab5.svg — quadrado cheio (maskable), logo a 66% (zona segura)
 *   public/icon-180.png, icon-192.png, icon-512.png — renderizados do icon-ab5.svg
 * Uso (na raiz do repo): NODE_PATH=$(npm root -g) node scripts/brand/build-icons-ab5.cjs
 */
const fs=require("fs"),path=require("path");const {chromium}=require("playwright");
const s=fs.readFileSync("src/assets/ab5-hub-splash.html","utf8");
const g=(re)=>s.match(re)[1];
const AH=g(/id="ab5s-ah"[^>]*d="([^"]+)"/),F5=g(/id="ab5s-5"[^>]*d="([^"]+)"/);
const A=g(/<svg viewBox="0 0 200 200"><path fill="var\(--splash-ink\)" d="([^"]+)"/);
const R=g(/class="ab5s-r"[^>]*><path[^>]*d="([^"]+)"/);
const X=g(/class="ab5s-x"[^>]*><path fill="var\(--splash-ink\)" d="([^"]+)"/);
const BG="#f6f6f4",INK="#141414",RED="#f5121f";
const inner=`<path fill="${INK}" d="${A}"/><path fill="${BG}" d="${AH}"/><path fill="${RED}" stroke="${RED}" stroke-width="0.8" stroke-linejoin="round" d="${R}"/><path fill="${INK}" d="${X}"/><path fill="${BG}" d="${F5}"/>`;
const pub="public";
(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.setContent(`<svg id=s viewBox="0 0 200 200"><g id=g>${inner}</g></svg>`);
const bb=await p.evaluate(()=>{const r=document.getElementById("g").getBBox();return [r.x,r.y,r.x+r.width,r.y+r.height]});
const [x0,y0,x1,y1]=bb;
const icon=(wf,rx)=>{const sc=Math.min(512*wf/(x1-x0),512*wf/(y1-y0));const tx=256-(x0+x1)/2*sc,ty=256-(y0+y1)/2*sc;const t=v=>+v.toFixed(4);
return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512"${rx?` rx="${rx}"`:""} fill="${BG}"/><g transform="matrix(${t(sc)} 0 0 ${t(sc)} ${t(tx)} ${t(ty)})">${inner}</g></svg>\n`};
const fav=icon(0.84,104),full=icon(0.66,0);
fs.writeFileSync(path.join(pub,"favicon.svg"),fav);fs.writeFileSync(path.join(pub,"icon-ab5.svg"),full);
for(const size of [180,192,512]){const q=await b.newPage({viewport:{width:size,height:size}});
await q.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${full}`);
await q.screenshot({path:path.join(pub,`icon-${size}.png`)});await q.close();}
/*
await q.setContent(`<body style="margin:0;display:flex;gap:20px;padding:20px;background:#ddd"><div style="width:256px;height:256px">${fav.replace('<svg','<svg width=256 height=256')}</div><img src="file://${process.cwd()}/public/icon-192.png"><img src="file://${process.cwd()}/public/icon-192.png" width=32></body>`);
await q.screenshot({path:"/tmp/claude-0/s/847530533677/scratchpad/icons.png"});
*/
await b.close();console.log(bb)})();
