/** Setores do modelo 3D do CD (src/components/almoxarifado/cd-model-3d.tsx). Medidas em metros: x = largura (0–16), y = altura, z = fundo → frente (0–12). */
export const CD_H = { piso2: 2.6, piso3: 5.0, tetoBloco: 7.4, telhado: 9.2 } as const;
const H1 = CD_H.piso2, H2 = CD_H.piso3, H3 = CD_H.tetoBloco;

export type CdLevel = 1 | 2 | 3;
export type CdZone = { id: string; g: "Galpão alto" | "Bloco de andaime"; name: string; lvl: CdLevel; b: [number, number, number, number, number, number]; txt: string };
export const CD_LEVEL_LABEL: Record<CdLevel, string> = { 1: "Térreo", 2: "2º andar", 3: "3º andar" };

export const CD_ZONES: CdZone[] = [
  { id: "p1", g: "Galpão alto", name: "P1 · Setor laranja", lvl: 1, b: [6.1, 0, 1.3, 7.5, 6.2, 9.7], txt: "Acessórios metálicos: parafusos, arruelas e porcas em caixas de divisória; bobinas de embalagem (polycinta, fitilho, fivelas) nos paletes de cima; caixas Fasten embaixo." },
  { id: "fundo", g: "Galpão alto", name: "Sacarias do fundo", lvl: 1, b: [7.5, 0, 0, 16, 5.2, 1.4], txt: "Porta-paletes encostado na parede do fundo, com sacos de material a granel em três níveis; janelas altas acima." },
  { id: "pintura", g: "Galpão alto", name: "Estantes de pintura e consumo", lvl: 1, b: [8.2, 0, 1.5, 9.3, 2.4, 6.7], txt: "Estantes de aço com rolos de pintura, fitas adesivas e crepe, espátulas e trinchas nos ganchos, tintas, solventes, sprays e caixas 3M." },
  { id: "armario", g: "Galpão alto", name: "Corredor do armário", lvl: 1, b: [7.5, 0, 0.9, 8.2, 2.2, 7.8], txt: "Corredor estreito entre o P1 e as estantes, terminando no armário de aço cinza com maletas de ferramentas em cima." },
  { id: "caixas", g: "Galpão alto", name: "Caixas e capas (lateral direita)", lvl: 1, b: [14.4, 0, 1.5, 16, 5.2, 8.6], txt: "Porta-paletes com caixas Schioppa (rodas), caixas frágeis e capas de big bag (FA, RP, LX) etiquetadas na viga." },
  { id: "estoque", g: "Galpão alto", name: "Área reservada de estoque", lvl: 1, b: [10.5, 0, 1.6, 13.3, 1.0, 6.6], txt: "Espaço livre, demarcado no piso, reservado para estoque. O almoxarife escolhe quais itens ficam aqui." },
  { id: "armario2", g: "Galpão alto", name: "Armário de aço", lvl: 1, b: [15.3, 0, 9.5, 16, 2.1, 11.5], txt: "Armário de aço no começo da parede da direita, perto da entrada." },
  { id: "quadro", g: "Galpão alto", name: "Quadro de ferramentas", lvl: 1, b: [10.2, 0.8, 11.6, 13.8, 2.5, 12.05], txt: "Na parede da frente (transparente na maquete): painel preto com serras, chaves de grifo, alicates, níveis, chaves combinadas e de fenda; baterias e carregadores; marretas e desempenadeiras embaixo." },
  { id: "mesa", g: "Galpão alto", name: "Mesa do almoxarife", lvl: 1, b: [9.1, 0, 9.9, 10.1, 1.2, 12], txt: "Perto da entrada do galpão alto: computador, impressora multifuncional, gaveteiro e fichas de retirada." },
  { id: "epi", g: "Bloco de andaime", name: "Corredor de EPIs", lvl: 1, b: [1.4, 0, 0, 6, H1, 10], txt: "Térreo do bloco: luvas, vestimentas, óculos, máscaras e protetores auriculares em prateleiras sinalizadas; papel e descartáveis; armário branco no fundo do corredor." },
  { id: "escada", g: "Bloco de andaime", name: "Escada, galões e cabos", lvl: 1, b: [0, 0, 0, 1.4, H1, 10], txt: "Escada de andaime na frente do bloco, junto à parede, subindo para o fundo até o 2º andar (mesmo sentido da escada do 2º para o 3º). Galões de água embaixo da escada; extensões e cabos pendurados na parede ao lado." },
  { id: "andar2", g: "Bloco de andaime", name: "2º andar", lvl: 2, b: [0, H1, 0, 6, H2, 10], txt: "Corredor sobre pranchas metálicas: cinturões e talabartes pendurados ao lado da escada, cintas de elevação, cestos aramados, enxadas e pás, sacarias e caixas plásticas. Escada sobe para o 3º." },
  { id: "andar3", g: "Bloco de andaime", name: "3º andar", lvl: 3, b: [0, H2, 0, 6, H3, 10], txt: "Debaixo do telhado: estantes de tubo com caixas (Econopot, Henry), maleta Hilti, maletas de ferramentas, caixas plásticas azuis e tubos guardados." },
];

/** Local de um item na maquete (alm_items.cd_spot): ponto em metros no sistema acima + setor; slot = palete da área reservada (0–7). */
export type CdSpot = { x: number; y: number; z: number; zone: string; slot?: number; box?: string };

/** Chave da caixa = centro dela em cm (estável enquanto a caixa não muda de lugar na maquete). */
export const cdBoxKey = (p: { x: number; y: number; z: number }) => `${Math.round(p.x * 100)}:${Math.round(p.y * 100)}:${Math.round(p.z * 100)}`;
/** Chave do local de um item: a caixa, ou o palete da área reservada. */
export const cdSpotKey = (s: CdSpot | null) => (s ? s.box ?? (s.slot != null ? `slot:${s.slot}` : null) : null);

/** Centros das 8 posições de palete da área reservada de estoque (faixa amarela): 2 colunas × 4 linhas. */
export const CD_STOCK_SLOTS = Array.from({ length: 8 }, (_, k) => ({ x: 10.5 + 0.2 + Math.floor(k / 4) * 1.3 + 0.5, z: 1.6 + 0.2 + (k % 4) * 1.2 + 0.5 }));

const inBox = (z: CdZone, p: { x: number; y: number; z: number }, tol = 0.15) =>
  p.x >= z.b[0] - tol && p.x <= z.b[3] + tol && p.y >= z.b[1] - tol && p.y <= z.b[4] + tol && p.z >= z.b[2] - tol && p.z <= z.b[5] + tol;
const vol = (z: CdZone) => (z.b[3] - z.b[0]) * (z.b[4] - z.b[1]) * (z.b[5] - z.b[2]);

/** Setor de um ponto (o menor que o contém); na área reservada, encaixa no palete mais próximo. Fora de setor: zone "". */
export function cdSpotAt(p: { x: number; y: number; z: number }): CdSpot {
  const zone = CD_ZONES.filter((z) => inBox(z, p)).sort((a, b) => vol(a) - vol(b))[0];
  const r = (n: number) => Math.round(n * 100) / 100;
  if (zone?.id === "estoque") {
    let slot = 0, best = Infinity;
    CD_STOCK_SLOTS.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < best) { best = d; slot = i; } });
    const s = CD_STOCK_SLOTS[slot]!; return { x: r(s.x), y: 0.2, z: r(s.z), zone: zone.id, slot };
  }
  return { x: r(p.x), y: r(p.y), z: r(p.z), zone: zone?.id ?? "" };
}

/** Lê o jsonb do banco; qualquer coisa fora do formato vira null. */
export function parseCdSpot(v: unknown): CdSpot | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (![o["x"], o["y"], o["z"]].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const s: CdSpot = { x: o["x"] as number, y: o["y"] as number, z: o["z"] as number, zone: typeof o["zone"] === "string" ? o["zone"] : "" };
  if (typeof o["slot"] === "number") s.slot = o["slot"];
  if (typeof o["box"] === "string") s.box = o["box"];
  return s;
}

export const cdSpotLabel = (s: CdSpot | null) => {
  if (!s) return "";
  const z = CD_ZONES.find((x) => x.id === s.zone);
  return `${z ? z.name : "CD"}${s.slot != null ? ` · palete ${s.slot + 1}` : s.box ? " · caixa" : ""}`;
};
