import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CD_H, CD_LEVEL_LABEL, CD_STOCK_SLOTS, cdBoxKey, cdSpotAt, type CdLevel, type CdSpot } from "@/lib/almoxarifado-cd-zones";
import { cn } from "@/lib/utils";

type V3 = [number, number, number];
type Along = (a: number, b: number, w: number, h: number, d: number, c: string, y: number) => THREE.Mesh;
type Fill = (a: number, w: number, y: number, h: number, along: Along, dep: number, li: number) => void;
type Api = { box: (key: string | null, fly: boolean) => void; marks: (m: CdMark[]) => void; level: (l: CdLevel, focus: boolean) => void; home: () => void; top: () => void; found: (keys: string[], fly: boolean) => void };
export type CdMark = { key: string; state: "ok" | "low"; label: string };
const LOW = new THREE.Color("#f59e0b");

const HOME = { p: new THREE.Vector3(4, 8.4, 13.5), t: new THREE.Vector3(0.5, 1.2, -0.5) };
const LEVELS: { label: string; l: CdLevel; focus: boolean }[] = [
  { label: "Todos", l: 3, focus: false }, { label: CD_LEVEL_LABEL[1], l: 1, focus: true }, { label: CD_LEVEL_LABEL[2], l: 2, focus: true }, { label: CD_LEVEL_LABEL[3], l: 3, focus: true },
];
const isDark = () => document.documentElement.classList.contains("dark");

/**
 * Maquete 3D do CD (16 × 12 m): galpão alto de 10 × 12 m e bloco de andaime de 6 × 10 m com três andares.
 * Montada a partir das fotos do almoxarifado; sem setores: o local de um item é sempre uma caixa (ou repartição).
 * - found: chaves das caixas dos itens procurados — ficam vermelhas e a câmera aproxima da primeira (sem pinos).
 * - Mouse em cima clareia a caixa; clique seleciona (clara + contorno).
 * - Cada caixa guardada é selecionável (chave = centro dela, cdSpotKey). marks: caixas com item cadastrado (estado low = abaixo do
 *   mínimo pinta a caixa de âmbar; na área reservada, "slot:k" mostra o palete ocupado). selectedBox/onSelectBox: caixa escolhida.
 * - onPickSpot: modo de marcar — o clique numa caixa (ou num palete livre da área reservada) devolve o local.
 * Desempenho: carregada sob demanda; peças fixas juntas por material (poucas chamadas de desenho), sombra calculada uma vez
 * e só redesenha quando algo muda (câmera, voo, pino); parada fora da tela ou com a aba escondida.
 */
export default function CdModel3D({ selectedBox = null, onSelectBox, marks = [], found = [], onPickSpot, extendTop = 0, className }: {
  selectedBox?: string | null; onSelectBox?: (key: string | null) => void;
  marks?: CdMark[]; found?: string[]; onPickSpot?: (s: CdSpot) => void; className?: string;
  /** Pixels a mais no topo da área: o enquadramento continua ancorado embaixo e a faixa extra só mostra mais da parte de cima da maquete. */
  extendTop?: number;
}) {
  const extendRef = useRef(extendTop); extendRef.current = extendTop;
  const host = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const pickCb = useRef(onPickSpot); pickCb.current = onPickSpot;
  const fromClick = useRef(false);
  const boxCb = useRef(onSelectBox); boxCb.current = onSelectBox;
  const init = useRef({ selectedBox, found, marks }); init.current = { selectedBox, found, marks };
  const [lvIdx, setLvIdx] = useState(0);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    el.prepend(renderer.domElement);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49;
    // Só a frente: o giro para os lados fica limitado (sem ver o fundo nem as laterais por fora).
    ctl.minAzimuthAngle = -0.85; ctl.maxAzimuthAngle = 0.85; ctl.minDistance = 6; ctl.maxDistance = 60;
    cam.position.copy(HOME.p); ctl.target.copy(HOME.t);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8680, 0.75 * Math.PI));
    const sun = new THREE.DirectionalLight(0xffffff, 0.75 * Math.PI); sun.position.set(12, 22, 14); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 60 }); sun.shadow.bias = -0.0006;
    scene.add(sun);

    const disposers: (() => void)[] = [];
    const track = <T extends { dispose: () => void } | { dispose: () => void }[]>(x: T) => { for (const d of ([] as { dispose: () => void }[]).concat(x as never)) disposers.push(() => d.dispose()); return x; };
    const root = new THREE.Group(); root.position.set(-8, 0, -6); scene.add(root);
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    const mat = (c: string, o: THREE.MeshStandardMaterialParameters = {}) => { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.05, ...o }))); return mats.get(k)!; };
    const BOX = track(new THREE.BoxGeometry(1, 1, 1));
    const coilGeo = track(new THREE.CylinderGeometry(0.3, 0.3, 0.32, 18)), galGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 0.48, 14)), cableGeo = track(new THREE.TorusGeometry(0.2, 0.025, 8, 24));
    const layers: Record<CdLevel, THREE.Object3D[]> = { 1: [], 2: [], 3: [] };
    const walls: { mat: THREE.MeshStandardMaterial; c: THREE.Vector3; n: THREE.Vector3; o: number }[] = [];
    let L: CdLevel = 1; // andar em que as peças novas entram
    // Caixas (o que é guardado) ficam marcadas: viram peças selecionáveis; o resto é estrutura.
    let asItem: string | null = null; const I = (f: () => void, kind = "Caixa") => { asItem = kind; f(); asItem = null; };
    const add = <T extends THREE.Mesh>(m: T) => { m.castShadow = m.receiveShadow = true; if (asItem) m.userData["item"] = asItem; root.add(m); layers[L].push(m); return m; };
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, o?: THREE.MeshStandardMaterialParameters) => { const m = new THREE.Mesh(BOX, mat(c, o)); m.scale.set(w, h, d); m.position.set(x + w / 2, y + h / 2, z + d / 2); return add(m); };
    let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const C = { steel: "#8e9297", beam: "#5f6368", deck: "#a08a6c", card: "#c2a47a", card2: "#b08f63", bag: "#cfc8bb", bag2: "#a79f92", coil: "#7a6658", wood: "#9b7b55", blue: "#4b6c9a", red: "#b5483e", orange: "#e0743a", black: "#2b2b2d", white: "#ecebe8", tube: "#a8acb0" };
    const H1 = CD_H.piso2, H2 = CD_H.piso3, H3 = CD_H.tetoBloco, HR = CD_H.telhado;

    // Piso, paredes e janelas
    L = 1;
    box(0, -0.06, 0, 16, 0.06, 12, "#d3cfc8");
    // Paredes com material próprio: quando a câmera gira para o lado de fora de uma delas, ela fica quase transparente
    // e deixa de bloquear o clique (o raycast ignora material transparente), para alcançar as caixas que ela tampa.
    const wall = (x: number, y: number, z: number, w: number, h: number, d: number, n: [number, number, number], name: string) => {
      const m = box(x, y, z, w, h, d, "#c9c6c1", { name });
      walls.push({ mat: m.material as THREE.MeshStandardMaterial, c: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2), n: new THREE.Vector3(...n), o: 1 });
    };
    wall(-0.2, 0, -0.2, 16.4, 1.8, 0.2, [0, 0, -1], "parede-fundo");   // parede de blocos do fundo
    wall(-0.2, 0, -0.2, 0.2, H3, 12.2, [-1, 0, 0], "parede-esquerda"); // parede de blocos à esquerda
    wall(16, 0, -0.2, 0.2, 3.2, 12.2, [1, 0, 0], "parede-direita");    // lateral direita (baixa)
    for (let i = 0; i < 6; i++) box(6.6 + i * 1.6, 2.2, -0.18, 1.2, HR - 2.6, 0.04, "#e8eef0", { transparent: true, opacity: 0.55, roughness: 0.3 });
    for (let i = 0; i <= 6; i++) box(6.3 + i * 1.6, 1.8, -0.2, 0.18, HR - 1.8, 0.22, "#9aa0a6");
  
    // Porta-paletes genérico: ao longo de x (axis "x") ou de z
    function rack(x: number, z: number, len: number, dep: number, levels: number[], axis: "x" | "z", fill: Fill) {
      const along: Along = (a, b, w, h, d, c, y) => axis === "x" ? box(x + a, y, z + b, w, h, d, c) : box(x + b, y, z + a, d, h, w, c);
      const bays = Math.max(1, Math.round(len / 2.4)), bl = len / bays;
      for (let i = 0; i <= bays; i++) for (const s of [0, dep - 0.08]) along(i * bl - (i === bays ? 0.08 : 0), s, 0.08, levels[levels.length - 1]! + 0.1, 0.08, C.steel, 0);
      levels.forEach((y, li) => {
        if (y > 0) for (const s of [-0.012, dep - 0.048]) along(0.006, s, len - 0.012, 0.1, 0.06, C.beam, y - 0.1);
        if (li < levels.length - 1) for (let i = 0; i < bays; i++) fill(i * bl + 0.1, bl - 0.2, y, Math.min(1.4, levels[li + 1]! - y - 0.2), along, dep, li);
      });
    }
    const bags = (a: number, w: number, y: number, h: number, along: Along, dep: number) => I(() => { for (let k = 0; k < Math.floor(w / 0.55); k++) along(a + k * 0.55, 0.1, 0.5, 0.25 + rnd() * Math.min(0.5, h), dep - 0.2, rnd() < 0.5 ? C.bag : C.bag2, y); });
    const cartons = (a: number, w: number, y: number, h: number, along: Along, dep: number) => I(() => { let p = 0; while (p < w - 0.3) { const s = 0.35 + rnd() * 0.35; along(a + p, 0.12, Math.min(s, w - p), Math.min(h, 0.3 + rnd() * 0.5), dep - 0.24, rnd() < 0.6 ? C.card : C.card2, y); p += s + 0.05; } });
    const pallet = (a: number, w: number, y: number, along: Along, dep: number) => along(a, 0.05, w, 0.12, dep - 0.1, C.wood, y);
  
    // P1 · setor laranja (lado esquerdo do galpão)
    rack(6.15, 1.4, 8.2, 1.2, [0, 1.2, 2.3, 3.6, 4.8, 6.0], "z", (a, w, y, h, along, dep, li) => {
      if (li === 0) cartons(a, w, y, 0.5, along, dep);
      else if (li === 1 || li === 2) { I(() => along(a, 0.1, w, 0.22, dep - 0.2, C.wood, y)); I(() => { for (let k = 0; k < Math.floor(w / 0.3); k++) along(a + k * 0.3 + 0.02, 0.12, 0.26, 0.2, 0.35, "#b9bcbf", y + 0.22); }); }
      else { pallet(a, w, y, along, dep); I(() => { for (let k = 0; k < Math.floor(w / 0.7); k++) { const c = new THREE.Mesh(coilGeo, mat(k % 3 ? C.coil : "#e9e6df")); c.position.set(6.15 + 0.6, y + 0.3, 1.4 + a + k * 0.7 + 0.35); add(c); } }); }
    });
    box(6.05, 5.2, 1.2, 0.04, 0.7, 0.9, C.orange);                 // placa P1
  
    // Fundo: sacarias
    rack(7.6, 0.05, 8.3, 1.3, [0, 1.5, 2.9, 4.2, 5.2], "x", (a, w, y, h, along, dep) => { pallet(a, w, y, along, dep); bags(a, w, y + 0.12, h, along, dep); });
  
    // Lateral direita: caixas e capas
    rack(14.6, 1.6, 7.0, 1.3, [0, 1.5, 2.8, 4.0, 5.2], "z", (a, w, y, h, along, dep, li) => { pallet(a, w, y, along, dep); if (li === 1) bags(a, w, y + 0.12, 0.4, along, dep); else cartons(a, w, y + 0.12, h, along, dep); });
  
    // Estantes de aço (pintura e consumo) e corredor do armário
    function shelf(x: number, z: number, w: number, d: number, n: number, c: string[]) { for (const [dx, dz] of [[0, 0], [w - 0.04, 0], [0, d - 0.04], [w - 0.04, d - 0.04]] as const) box(x + dx, 0, z + dz, 0.04, 2.1, 0.04, C.steel); for (let i = 0; i < n; i++) { const y = 0.15 + i * 0.42; box(x + 0.004, y, z + 0.004, w - 0.008, 0.03, d - 0.008, "#b4b8bc"); let p = 0.05; I(() => { while (p < w - 0.15) { const s = 0.12 + rnd() * 0.25; box(x + p, y + 0.03, z + 0.06, Math.min(s, w - p - 0.05), 0.12 + rnd() * 0.22, d - 0.14, c[Math.floor(rnd() * c.length)]!); p += s + 0.03; } }); } }
    const PAINT = ["#e8e2d4", "#d9cfb8", "#c7d6cf", "#b9c4cc", C.card, "#d4b48c"];
    for (let i = 0; i < 5; i++) shelf(8.3, 1.6 + i * 1.0, 0.9, 0.95, 5, PAINT);
    box(7.55, 0, 0.35, 0.65, 1.9, 0.45, "#a9adb2"); I(() => box(7.6, 1.9, 0.4, 0.55, 0.25, 0.35, C.blue));
  
    // Área reservada de estoque: faixa amarela no piso e posições de palete livres
    { const Y = "#d9b23a", x0 = 10.5, z0 = 1.6, x1 = 13.3, z1 = 6.6, t = 0.08;
      box(x0, 0.001, z0, x1 - x0, 0.01, t, Y); box(x0, 0.001, z1 - t, x1 - x0, 0.01, t, Y); box(x0, 0.001, z0, t, 0.01, z1 - z0, Y); box(x1 - t, 0.001, z0, t, 0.01, z1 - z0, Y);
      for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) { const px = x0 + 0.2 + c * 1.3, pz = z0 + 0.2 + r * 1.2; for (const [a, b, w, d] of [[0, 0, 1.0, 0.03], [0, 1.0, 1.0, 0.03], [0, 0, 0.03, 1.0], [0.97, 0, 0.03, 1.0]] as const) box(px + a, 0.001, pz + b, w, 0.008, d, "#a9a59d"); }
      box(x1 - 0.1, 0, z0 + 0.1, 0.05, 1.3, 0.05, C.black); box(x1 - 0.45, 1.0, z0 + 0.1, 0.75, 0.35, 0.03, Y); }
  
    // Armário de aço (parede da direita, perto da entrada)
    box(15.4, 0, 9.6, 0.55, 2.0, 1.8, "#8f9399"); box(15.39, 0.05, 10.49, 0.01, 1.9, 0.02, "#5f6368");
    for (const z of [10.35, 10.63]) box(15.37, 0.95, z, 0.03, 0.18, 0.03, "#2b2b2d");
  
    // Frente aberta (sem parede), só o quadro de ferramentas
    // Quadro (transparente): grade de 10 × 4 repartições, cada uma é um local selecionável.
    { const QX = 10.2, QY = 0.95, QW = 3.6, QH = 1.5, COLS = 10, ROWS = 4, cw = QW / COLS, rh = QH / ROWS, frame = { transparent: true, opacity: 0.35, depthWrite: false };
      box(QX, QY, 11.93, QW, QH, 0.03, "#2b2b2d", { transparent: true, opacity: 0.14, depthWrite: false });
      for (let c = 0; c <= COLS; c++) box(QX + c * cw - 0.012, QY, 11.86, 0.024, QH, 0.06, "#3a3a3d", frame);
      for (let r = 0; r <= ROWS; r++) box(QX, QY + r * rh - 0.012, 11.86, QW, 0.024, 0.06, "#3a3a3d", frame);
      I(() => { for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) box(QX + c * cw + 0.03, QY + r * rh + 0.03, 11.87, cw - 0.06, rh - 0.06, 0.04, (r + c) % 2 ? C.card : C.card2, { transparent: true, opacity: 0.55, depthWrite: false }); }, "Repartição do quadro de ferramentas"); }
    // Bancada embaixo do quadro: tampo e prateleira com 8 lugares cada.
    box(10.2, 0.85, 11.35, 3.6, 0.06, 0.55, "#4a4a4d"); box(10.2, 0.35, 11.35, 3.6, 0.05, 0.55, "#4a4a4d");
    for (const [x, z] of [[10.2, 11.35], [13.74, 11.35], [10.2, 11.84], [13.74, 11.84]] as const) box(x, 0, z, 0.06, 0.85, 0.06, "#4a4a4d");
    I(() => { for (const [y, h] of [[0.91, 0.16], [0.4, 0.22]] as const) for (let i = 0; i < 8; i++) box(10.27 + i * 0.44, y, 11.42, 0.38, h, 0.4, i % 2 ? "#c9c6c1" : "#8f9399"); }, "Lugar na bancada"); // tons da parede e do armário
  
    // Mesa do almoxarife, perto da entrada
    box(9.2, 0.72, 9.95, 0.75, 0.05, 1.5, "#e3e0da"); box(9.2, 0, 9.95, 0.7, 0.72, 0.45, "#e3e0da"); box(9.22, 0.77, 10.5, 0.05, 0.35, 0.45, C.black);
    box(9.25, 0, 11.5, 0.6, 1.05, 0.42, "#d6d6d4"); box(9.25, 1.05, 11.5, 0.6, 0.2, 0.42, "#bdbdbb");
  
    // Bloco de andaime — térreo
    const steps = (x: number, z0: number, z1: number, y0: number, y1: number) => { const n = 13, dz = (z1 - z0) / n; for (let i = 0; i < n; i++) { const za = z0 + i * dz; box(x, y0 + (i + 1) * (y1 - y0) / n - 0.05, Math.min(za, za + dz * 0.9), 1.0, 0.05, Math.abs(dz) * 0.9, C.deck); } };
    steps(0.2, 9.6, 5.8, 0, H1); // na frente do bloco, sobe para o fundo como a de cima
    // galões de água embaixo da escada
  I(() => { for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const g = new THREE.Mesh(galGeo, mat("#6f9fcf", { transparent: true, opacity: 0.8, roughness: 0.3 })); g.position.set(0.4 + i * 0.32, 0.25, 6.1 + j * 0.32); add(g); } });
  I(() => { for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { const g = new THREE.Mesh(galGeo, mat("#6f9fcf", { transparent: true, opacity: 0.8, roughness: 0.3 })); g.position.set(0.55 + i * 0.32, 0.75, 6.25 + j * 0.32); add(g); } });
  // extensões e cabos pendurados na parede, ao lado da escada
  box(0.02, 1.9, 2.9, 0.04, 0.04, 2.7, C.steel);
  I(() => { for (let i = 0; i < 7; i++) { const r = new THREE.Mesh(cableGeo, mat(["#e0743a", "#2b2b2d", "#d9b23a", "#4b6c9a"][i % 4]!)); r.rotation.y = Math.PI / 2; r.scale.setScalar(0.8 + (i % 3) * 0.15); r.position.set(0.08, 1.55 - (i % 2) * 0.12, 3.1 + i * 0.36); add(r); } });
      const tubeShelf = (x: number, z: number, w: number, d: number, ys: number[], fill: (x: number, y: number, z: number, w: number, d: number) => void) => { for (const [dx, dz] of [[0, 0], [w - 0.05, 0], [0, d - 0.05], [w - 0.05, d - 0.05]] as const) box(x + dx, ys[0]! - (ys[0]! > 1 ? ys[0]! - Math.floor(ys[0]!) : 0), z + dz, 0.05, ys[ys.length - 1]! - ys[0]! + 0.3, 0.05, C.tube); ys.forEach((y) => { box(x + 0.004, y, z + 0.004, w - 0.008, 0.04, d - 0.008, C.deck); fill(x, y + 0.04, z, w, d); }); };
    const mixFill = (cols: string[]) => (x: number, y: number, z: number, w: number, d: number) => I(() => { let p = 0.05; while (p < d - 0.2) { const s = 0.3 + rnd() * 0.45; box(x + 0.06, y, z + p, w - 0.12, 0.2 + rnd() * 0.3, Math.min(s, d - p - 0.05), cols[Math.floor(rnd() * cols.length)]!); p += s + 0.06; } });
    tubeShelf(1.45, 0.3, 0.8, 9.4, [0.05, 0.75, 1.45, 2.1], mixFill([C.card, C.card2, C.white, "#d9d3c4"]));
    tubeShelf(3.65, 0.9, 0.75, 8.8, [0.05, 0.6, 1.15, 1.7, 2.2], mixFill([C.white, "#cfd2d6", "#8d9aa3", C.card, "#e6dccd"]));
    tubeShelf(5.05, 0.3, 0.8, 9.4, [0.05, 0.75, 1.45, 2.1], mixFill([C.card, C.card2, "#d9d3c4"]));
    box(2.5, 0, 0.1, 1.0, 1.9, 0.45, C.white);                  // armário branco no fundo
    for (let i = 0; i < 3; i++) box(3.6, 2.0, 3 + i * 2.2, 0.02, 0.4, 0.3, C.white);  // placas de EPI
  
    // 2º andar
    L = 2;
    box(0, H1 - 0.06, 0, 6, 0.06, 10, C.deck);
    steps(0.2, 6.0, 2.2, H1, H2);
    tubeShelf(1.45, 0.3, 0.9, 9.3, [H1 + 0.05, H1 + 0.7, H1 + 1.35, H1 + 1.95], (x: number, y: number, z: number, w: number, d: number) => { let p = 0.1; while (p < d - 0.6) { const k = rnd(); if (k < 0.35) I(() => box(x + 0.08, y, z + p, w - 0.16, 0.35, 0.55, C.card)); else if (k < 0.65) box(x + 0.08, y, z + p, w - 0.16, 0.3, 0.55, "#dcdcda", { wireframe: true }); else I(() => box(x + 0.08, y, z + p, w - 0.16, 0.22, 0.55, "#b8a17e")); p += 0.68; } });
    I(() => { for (let i = 0; i < 9; i++) box(1.24, H1 + 0.7, 2.3 + i * 0.42, 0.12, 1.3, 0.14, i % 3 ? "#2f2f31" : "#c9a227"); }); // cinturões pendurados
    box(1.27, H1 + 2.0, 2.1, 0.05, 0.05, 4.0, C.tube);
    tubeShelf(4.9, 0.3, 0.95, 9.3, [H1 + 0.05, H1 + 0.75, H1 + 1.5], mixFill([C.bag, "#e2e2df", "#2f2f31", C.card]));
    I(() => { for (let i = 0; i < 14; i++) box(4.55 + (i % 2) * 0.12, H1, 0.4 + i * 0.07, 0.04, 1.5, 0.04, C.wood); }); // enxadas e pás
  
    // 3º andar
    L = 3;
    box(0, H2 - 0.06, 0, 6, 0.06, 10, C.deck);
    tubeShelf(1.4, 0.3, 1.1, 9.3, [H2 + 0.05, H2 + 0.8, H2 + 1.5], mixFill([C.card, C.card2, "#e2ddd3", C.red, C.blue]));
    tubeShelf(4.7, 0.3, 1.1, 9.3, [H2 + 0.05, H2 + 0.8, H2 + 1.5], mixFill([C.card, C.card2, "#8aa3c2", C.black]));
    I(() => { for (let i = 0; i < 8; i++) box(2.9, H2 + 0.02 + (i % 2) * 0.09, 1.2 + i * 0.05, 0.08, 0.08, 7.5, C.tube); });
  
    // Andaime: pilares e fachada de tubos (cada trecho no andar dele)
    const tubeGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 1, 6)), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const tubes: Record<CdLevel, [V3, V3][]> = { 1: [], 2: [], 3: [] };
    const tube = (lv: CdLevel, a: V3, b: V3) => tubes[lv].push([a, b]);
    for (const [y0, y1, lv] of [[0, H1, 1], [H1, H2, 2], [H2, H3, 3]] as [number, number, CdLevel][]) {
      for (let z = 0; z <= 10.001; z += 0.25) tube(lv, [6, y0, z], [6, y1, z]);
      for (const y of [y0 + 0.15, (y0 + y1) / 2, y1 - 0.05]) { tube(lv, [6, y, 0], [6, y, 10]); }
      for (let x = 0; x <= 6.001; x += 1.5) for (let z = 0; z <= 10.001; z += 2.5) tube(lv, [x, y0, z], [x, y1, z]);
    }
    for (const lv of [1, 2, 3] as CdLevel[]) {
      const im = new THREE.InstancedMesh(tubeGeo, mat(C.tube, { metalness: 0.5, roughness: 0.45 }), tubes[lv].length);
      tubes[lv].forEach(([a, b], i) => { const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), dir = vb.clone().sub(va), len = dir.length(); q.setFromUnitVectors(up, dir.normalize()); m4.compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, len, 1)); im.setMatrixAt(i, m4); });
      im.castShadow = true; root.add(im); layers[lv].push(im); disposers.push(() => im.dispose());
    }
  

    // Desempenho: junta as peças fixas de cada andar por material (de ~1.500 objetos para algumas dezenas de desenhos).
    // As caixas guardadas viram InstancedMesh (uma por andar e forma), cada uma selecionável e com cor própria.
    type BoxInfo = { key: string; kind: string; lv: CdLevel; center: THREE.Vector3; size: THREE.Vector3; im: THREE.InstancedMesh; idx: number; color: THREE.Color };
    const solids: THREE.Object3D[] = []; const boxes: BoxInfo[] = []; const byKey = new Map<string, BoxInfo>(); const ims: THREE.InstancedMesh[] = [];
    for (const lv of [1, 2, 3] as CdLevel[]) {
      const groups = new Map<THREE.Material, THREE.BufferGeometry[]>(); const keep: THREE.Object3D[] = [];
      const items = new Map<string, THREE.Mesh[]>();
      for (const o of layers[lv]) {
        if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) { keep.push(o); solids.push(o); continue; }
        root.remove(o); o.updateMatrix();
        if (o.userData["item"]) { const k = `${o.geometry.uuid}|${(o.material as THREE.Material).transparent}|${(o.material as THREE.Material).opacity}`; const l = items.get(k) ?? []; l.push(o); items.set(k, l); continue; }
        const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrix);
        const m = o.material as THREE.Material; const list = groups.get(m) ?? []; list.push(g); groups.set(m, list);
      }
      for (const [m, gs] of groups) {
        const merged = mergeGeometries(gs); for (const g of gs) g.dispose(); if (!merged) continue; track(merged);
        const mesh = new THREE.Mesh(merged, m); mesh.castShadow = !m.transparent; mesh.receiveShadow = true;
        root.add(mesh); keep.push(mesh); solids.push(mesh);
      }
      for (const list of items.values()) {
        const first = list[0]!; const fm = first.material as THREE.Material, transparent = fm.transparent;
        const im = new THREE.InstancedMesh(first.geometry, track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05, transparent, opacity: transparent ? fm.opacity : 1, depthWrite: fm.depthWrite })), list.length);
        const geo = first.geometry as THREE.BufferGeometry; if (!geo.boundingBox) geo.computeBoundingBox(); const gsz = geo.boundingBox!.getSize(new THREE.Vector3());
        list.forEach((o, idx) => {
          im.setMatrixAt(idx, o.matrix); const color = (o.material as THREE.MeshStandardMaterial).color.clone(); im.setColorAt(idx, color);
          const key = cdBoxKey(o.position); if (byKey.has(key)) return;
          const b: BoxInfo = { key, kind: String(o.userData["item"]), lv, center: o.position.clone(), size: gsz.clone().multiply(o.scale), im, idx, color }; boxes.push(b); byKey.set(key, b);
        });
        im.castShadow = !transparent; im.receiveShadow = true; im.userData["boxes"] = true; disposers.push(() => im.dispose());
        root.add(im); keep.push(im); solids.push(im); ims.push(im);
      }
      layers[lv] = keep;
    }
    const boxAt = (im: THREE.InstancedMesh, idx: number) => boxes.find((b) => b.im === im && b.idx === idx);

    let dirty = true; const invalidate = () => { dirty = true; };
    const reshadow = () => { renderer.shadowMap.needsUpdate = true; dirty = true; };

    // Cor de cada caixa: procurada = vermelho; abaixo do mínimo = âmbar; mouse em cima = mais clara; selecionada = clara + contorno.
    // Na área reservada, palete ocupado (slot:k) aparece com caixas.
    const stockG = new THREE.Group(); root.add(stockG); layers[1].push(stockG);
    let labels = new Map<string, string>(); let lowSet = new Set<string>(); let foundSet = new Set<string>(); let slotState = new Map<string, "ok" | "low">();
    let hoverKey: string | null = null; let selKey: string | null = null;
    const FOUND = new THREE.Color("#dc2626"), WHITE = new THREE.Color(0xffffff), tmp = new THREE.Color();
    const colorOf = (key: string, base: THREE.Color | string) => {
      tmp.set(foundSet.has(key) ? FOUND : lowSet.has(key) ? LOW : base);
      if (key === selKey) tmp.lerp(WHITE, 0.35); else if (key === hoverKey) tmp.lerp(WHITE, 0.45);
      return tmp;
    };
    const buildSlots = () => {
      stockG.clear();
      CD_STOCK_SLOTS.forEach((s, k) => {
        const key = `slot:${k}`; const st = slotState.get(key);
        const part = (x: number, y: number, z: number, w: number, h: number, d: number, c: THREE.Color) => { const m = new THREE.Mesh(BOX, mat(`#${c.getHexString()}`)); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; stockG.add(m); };
        if (st) {
          part(s.x, 0, s.z, 0.95, 0.12, 0.95, new THREE.Color(C.wood));
          part(s.x, 0.12, s.z, 0.85, 0.45, 0.85, colorOf(key, C.card).clone()); part(s.x - 0.12, 0.57, s.z + 0.05, 0.55, 0.35, 0.6, colorOf(key, C.card2).clone());
        } else if (key === hoverKey || key === selKey || foundSet.has(key)) part(s.x, 0, s.z, 0.95, 0.04, 0.95, colorOf(key, "#d8d4cc").clone()); // palete livre
      });
      reshadow();
    };
    const paint = (key: string | null) => {
      if (!key) return;
      const b = byKey.get(key);
      if (b) { b.im.setColorAt(b.idx, colorOf(key, b.color)); if (b.im.instanceColor) b.im.instanceColor.needsUpdate = true; dirty = true; }
      else if (key.startsWith("slot:")) buildSlots();
    };
    const paintAll = () => { for (const b of boxes) b.im.setColorAt(b.idx, colorOf(b.key, b.color)); for (const im of ims) if (im.instanceColor) im.instanceColor.needsUpdate = true; buildSlots(); dirty = true; };
    const setMarks = (list: CdMark[]) => {
      labels = new Map(); lowSet = new Set(); slotState = new Map();
      for (const m of list) {
        if (m.state === "low") lowSet.add(m.key);
        if (m.key.startsWith("slot:") && slotState.get(m.key) !== "low") slotState.set(m.key, m.state);
        labels.set(m.key, labels.has(m.key) ? `${labels.get(m.key)}, ${m.label}` : m.label);
      }
      paintAll();
    };
    const setHover = (key: string | null) => { if (key === hoverKey) return; const old = hoverKey; hoverKey = key; paint(old); paint(key); };
    const slotCenter = (key: string) => { const k = /^slot:(\d)$/.exec(key); const s = k ? CD_STOCK_SLOTS[Number(k[1])] : undefined; return s ? { center: new THREE.Vector3(s.x, 0.5, s.z), size: new THREE.Vector3(0.95, 1.0, 0.95), lv: 1 as CdLevel } : null; };
    const findBox = (key: string | null | undefined) => (key ? byKey.get(key) ?? slotCenter(key) : null);
    const zoomTo = (b: { center: THREE.Vector3; lv: CdLevel }, dist: number) => {
      if (b.lv > level) { setLevel(b.lv, false); setLvIdx(b.lv === 3 ? 0 : b.lv); }
      const t = b.center.clone().add(root.position); const dir = cam.position.clone().sub(ctl.target).normalize(); flyTo(t, t.clone().add(dir.multiplyScalar(dist)));
    };
    /** Caixas dos itens procurados: ficam vermelhas e a câmera aproxima da primeira. */
    const setFound = (keys: string[], go: boolean) => {
      foundSet = new Set(keys); paintAll();
      const f = keys.map((k) => findBox(k)).find(Boolean);
      if (go && f) zoomTo(f, 4);
    };

    // Contorno da caixa selecionada
    const edgeMat = track(new THREE.LineBasicMaterial({ color: 0x18181a }));
    const hlEdge = new THREE.LineSegments(track(new THREE.EdgesGeometry(BOX)), edgeMat);
    hlEdge.visible = false; root.add(hlEdge);
    let level: CdLevel = 3;

    type Fly = { t0: number; fromP: THREE.Vector3; fromT: THREE.Vector3; toP: THREE.Vector3; toT: THREE.Vector3; dur?: number | undefined };
    let fly: Fly | null = null;
    function flyTo(toT: THREE.Vector3, toP: THREE.Vector3, dur?: number) { fly = { t0: performance.now(), fromP: cam.position.clone(), fromT: ctl.target.clone(), toT, toP, dur }; }
    function setLevel(l: CdLevel, focus: boolean) {
      level = l;
      for (const k of [1, 2, 3] as CdLevel[]) for (const m of layers[k]) m.visible = k <= l;
      if (focus) { const t = new THREE.Vector3(3.5, [0, 0, H1, H2][l]! + 0.6, 5).add(root.position); flyTo(t, t.clone().add(new THREE.Vector3(11, 10, 13))); }
      reshadow();
    }
    const selectBox = (key: string | null, go: boolean) => {
      const old = selKey; selKey = key; paint(old); paint(key);
      const b = findBox(key);
      if (!b) { hlEdge.visible = false; dirty = true; return; }
      hlEdge.position.copy(b.center); hlEdge.scale.copy(b.size).addScalar(0.04); hlEdge.visible = true;
      if (go) zoomTo(b, 4);
      dirty = true;
    };
    api.current = {
      box: selectBox, marks: setMarks, level: setLevel, found: setFound,
      home: () => flyTo(HOME.t.clone(), HOME.p.clone()),
      top: () => flyTo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.01, 30, 2)),
    };
    const onStart = () => { fly = null; };
    ctl.addEventListener("start", onStart); ctl.addEventListener("change", invalidate);

    // Mouse: nome do setor ao passar; clique escolhe o setor ou, no modo de marcar, o ponto do item
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let downAt: [number, number] | null = null;
    const aim = (e: PointerEvent) => { const r = renderer.domElement.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, cam); };
    /** Caixa sob o mouse (ou palete da área reservada, se o clique cair no piso dela). */
    const boxHit = (e: PointerEvent): { key: string; spot: CdSpot } | null => {
      aim(e);
      const all = ray.intersectObjects(solids.filter((o) => o.visible), false).filter((x) => x.object.userData["boxes"] || !((x.object as THREE.Mesh).material as THREE.Material).transparent);
      const first = all[0]; if (!first) return null;
      // Montantes, vigas e tubos finos na frente não bloqueiam: vale a caixa até 1,2 m atrás do primeiro toque.
      const h = all.find((x) => x.object.userData["boxes"] && x.distance - first.distance < 1.2) ?? first;
      if (h.object instanceof THREE.InstancedMesh && h.instanceId != null) {
        const b = boxAt(h.object, h.instanceId); if (!b) return null;
        const at = cdSpotAt(b.center);
        return { key: b.key, spot: { x: Math.round(b.center.x * 100) / 100, y: Math.round(b.center.y * 100) / 100, z: Math.round(b.center.z * 100) / 100, zone: at.zone, box: b.key, kind: b.kind } };
      }
      const at = cdSpotAt(h.point.clone().sub(root.position));
      return at.slot != null ? { key: `slot:${at.slot}`, spot: at } : null;
    };
    const onMove = (e: PointerEvent) => {
      const t = tip.current; if (!t) return;
      const bh = boxHit(e); setHover(bh?.key ?? null);
      const what = bh ? (bh.spot.slot != null ? `Palete ${bh.spot.slot + 1} da área reservada` : bh.spot.kind ?? "Caixa") : "";
      const name = pickCb.current ? (bh ? `Escolher: ${what}` : "Clique numa caixa")
        : bh && labels.has(bh.key) ? labels.get(bh.key)! : bh ? `${what} · sem item` : "";
      if (name) { const r = el.getBoundingClientRect(); t.textContent = name; t.style.left = `${e.clientX - r.left}px`; t.style.top = `${e.clientY - r.top}px`; t.style.opacity = "1"; }
      else t.style.opacity = "0";
    };
    const onLeave = () => { setHover(null); if (tip.current) tip.current.style.opacity = "0"; };
    const onDown = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
    const onUp = (e: PointerEvent) => {
      if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
      const bh = boxHit(e);
      if (pickCb.current) { if (bh) pickCb.current(bh.spot); return; }
      fromClick.current = true;
      boxCb.current?.(bh?.key ?? null);
    };
    const cv = renderer.domElement;
    cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerleave", onLeave); cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointerup", onUp);

    // Tema, tamanho e visibilidade
    const theme = () => { edgeMat.color.setHex(isDark() ? 0xf1f1ef : 0x18181a); dirty = true; };
    theme(); const mo = new MutationObserver(theme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const size = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false);
      // Faixa extra no topo: o quadro original (h0) fica embaixo e a câmera só "abre" para cima.
      const ext = Math.min(Math.max(0, extendRef.current), h * 0.5), h0 = h - ext;
      cam.aspect = w / h0;
      if (ext > 0) cam.setViewOffset(w, h0, 0, -ext, w, h); else cam.clearViewOffset();
      cam.updateProjectionMatrix(); dirty = true;
    };
    const ro = new ResizeObserver(size); ro.observe(el); size();
    let onScreen = true; const io = new IntersectionObserver(([en]) => { onScreen = !!en?.isIntersecting; dirty = true; }); io.observe(el);

    setMarks(init.current.marks);
    if (init.current.found.length) setFound(init.current.found, false);
    if (init.current.selectedBox) selectBox(init.current.selectedBox, false);

    // Entrada: a maquete gira devagar até a vista inicial.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) { cam.position.copy(HOME.t).add(new THREE.Vector3(-12, 12, 15)); fly = { t0: performance.now() + 150, fromP: cam.position.clone(), fromT: ctl.target.clone(), toT: HOME.t.clone(), toP: HOME.p.clone(), dur: 1800 }; }
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    let raf = 0; const tmpV = new THREE.Vector3();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!onScreen || document.hidden) return;
      const f = fly as Fly | null;
      if (f) { const k = Math.min(1, Math.max(0, (now - f.t0) / (reduce ? 1 : f.dur ?? 900))), e = ease(k); cam.position.lerpVectors(f.fromP, f.toP, e); ctl.target.lerpVectors(f.fromT, f.toT, e); if (k >= 1) fly = null; dirty = true; }
      if (ctl.update()) dirty = true;
      // Parede entre a câmera e o galpão: some aos poucos (opacidade 0,12); voltando para dentro, reaparece.
      for (const w of walls) {
        const out = tmpV.copy(cam.position).sub(root.position).sub(w.c).dot(w.n) > 0.3;
        const to = out ? 0.12 : 1;
        if (Math.abs(w.o - to) < 0.01) continue;
        w.o += (to - w.o) * 0.2; if (Math.abs(w.o - to) < 0.01) w.o = to;
        const tr = w.o < 1;
        if (w.mat.transparent !== tr) { w.mat.transparent = tr; w.mat.depthWrite = !tr; w.mat.needsUpdate = true; }
        w.mat.opacity = w.o; dirty = true;
      }
      if (dirty) { renderer.render(scene, cam); dirty = false; }
    };
    // Shaders compilados antes do 1º desenho, em paralelo quando o navegador permite (KHR_parallel_shader_compile):
    // antes o 1º render compilava tudo na thread principal e o giro de entrada engasgava. O giro começa depois disso.
    let alive = true;
    const start = () => {
      if (!alive) return;
      if (fly) { fly.t0 = performance.now() + 60; }
      raf = requestAnimationFrame(loop);
    };
    const compiled = (renderer as THREE.WebGLRenderer & { compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown> }).compileAsync?.(scene, cam);
    if (compiled) compiled.then(start, start); else start();

    return () => {
      alive = false;
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); mo.disconnect(); ctl.removeEventListener("start", onStart); ctl.removeEventListener("change", invalidate); ctl.dispose();
      cv.removeEventListener("pointermove", onMove); cv.removeEventListener("pointerleave", onLeave); cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointerup", onUp);
      for (const d of disposers) d(); renderer.dispose(); cv.remove(); api.current = null;
    };
  }, []);

  const foundKey = found.join("|");
  useEffect(() => { api.current?.found(found, true); }, [foundKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const markKey = marks.map((m) => `${m.key}:${m.state}:${m.label}`).join("|");
  useEffect(() => { api.current?.marks(marks); }, [markKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.current?.box(selectedBox, !fromClick.current && !pickCb.current); fromClick.current = false; }, [selectedBox]); // eslint-disable-line react-hooks/exhaustive-deps

  const pill = "rounded-full px-3 py-1 text-xs transition-colors";
  return <div ref={host} className={cn("relative h-full w-full overflow-hidden rounded-xl [&>canvas]:cursor-grab [&>canvas:active]:cursor-grabbing", onPickSpot && "[&>canvas]:cursor-pointer", className)}
    role="img" aria-label={onPickSpot ? "Maquete 3D do CD: clique na caixa onde o item fica" : "Maquete 3D do CD: arraste para girar, role para aproximar, clique numa caixa para ver o que fica guardado nela"}>
    <div ref={tip} className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[140%] whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-[11px] text-background opacity-0 transition-opacity" />
    <div className="absolute right-2 top-2 z-10 flex rounded-full border border-border bg-background/85 p-0.5 backdrop-blur" role="group" aria-label="Andares">
      {LEVELS.map((v, i) => <button key={v.label} type="button" aria-pressed={lvIdx === i}
        onClick={() => { setLvIdx(i); api.current?.level(v.l, v.focus); }}
        className={cn(pill, lvIdx === i ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>{v.label}</button>)}
    </div>
    <div className="absolute bottom-2 right-2 z-10 flex gap-1.5">
      {([["Planta", () => api.current?.top()], ["Vista inicial", () => api.current?.home()]] as const).map(([t, f]) =>
        <button key={t} type="button" onClick={f} className={cn(pill, "border border-border bg-background/85 text-foreground backdrop-blur hover:bg-muted")}>{t}</button>)}
    </div>
  </div>;
}
