/** Setores do modelo 3D do CD (src/components/almoxarifado/cd-model-3d.tsx). Medidas em metros: x = largura (0–16), y = altura, z = fundo → frente (0–12). */
export const CD_H = { piso2: 2.6, piso3: 5.0, tetoBloco: 7.4, telhado: 9.2 } as const;
const H1 = CD_H.piso2, H2 = CD_H.piso3;

export type CdLevel = 1 | 2 | 3;
export const CD_LEVEL_LABEL: Record<CdLevel, string> = { 1: "Térreo", 2: "2º andar", 3: "3º andar" };

/** Área reservada de estoque (faixa amarela no piso): x0, z0, x1, z1. Não há mais setores: o local é sempre uma caixa. */
const STOCK_AREA = [10.5, 1.6, 13.3, 6.6] as const;

/** Local de um item na maquete (alm_items.cd_spot): centro da caixa em metros; slot = palete da área reservada (0–7);
 * kind = tipo do lugar (Caixa, Repartição do quadro de ferramentas, Lugar na bancada). zone ficou só por compatibilidade ("estoque" ou ""). */
export type CdSpot = { x: number; y: number; z: number; zone: string; slot?: number; box?: string; kind?: string };

/** Chave da caixa = centro dela em cm (estável enquanto a caixa não muda de lugar na maquete). */
export const cdBoxKey = (p: { x: number; y: number; z: number }) => `${Math.round(p.x * 100)}:${Math.round(p.y * 100)}:${Math.round(p.z * 100)}`;
/** Chave do local de um item: a caixa, ou o palete da área reservada. */
export const cdSpotKey = (s: CdSpot | null) => (s ? s.box ?? (s.slot != null ? `slot:${s.slot}` : null) : null);

/** Centros das 8 posições de palete da área reservada de estoque (faixa amarela): 2 colunas × 4 linhas. */
export const CD_STOCK_SLOTS = Array.from({ length: 8 }, (_, k) => ({ x: 10.5 + 0.2 + Math.floor(k / 4) * 1.3 + 0.5, z: 1.6 + 0.2 + (k % 4) * 1.2 + 0.5 }));

/** Ponto na maquete; na área reservada, encaixa no palete mais próximo. */
export function cdSpotAt(p: { x: number; y: number; z: number }): CdSpot {
  const r = (n: number) => Math.round(n * 100) / 100;
  const [x0, z0, x1, z1] = STOCK_AREA, t = 0.15;
  if (p.y <= 1.15 && p.x >= x0 - t && p.x <= x1 + t && p.z >= z0 - t && p.z <= z1 + t) {
    let slot = 0, best = Infinity;
    CD_STOCK_SLOTS.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < best) { best = d; slot = i; } });
    const s = CD_STOCK_SLOTS[slot]!; return { x: r(s.x), y: 0.2, z: r(s.z), zone: "estoque", slot };
  }
  return { x: r(p.x), y: r(p.y), z: r(p.z), zone: "" };
}

/** Lê o jsonb do banco; qualquer coisa fora do formato vira null. */
export function parseCdSpot(v: unknown): CdSpot | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (![o["x"], o["y"], o["z"]].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const s: CdSpot = { x: o["x"] as number, y: o["y"] as number, z: o["z"] as number, zone: typeof o["zone"] === "string" ? o["zone"] : "" };
  if (typeof o["slot"] === "number") s.slot = o["slot"];
  if (typeof o["box"] === "string") s.box = o["box"];
  if (typeof o["kind"] === "string") s.kind = o["kind"];
  return s;
}

/** Texto do local: palete da área reservada, ou tipo do lugar + onde fica (galpão alto ou andar do bloco de andaime). */
export const cdSpotLabel = (s: CdSpot | null) => {
  if (!s) return "";
  if (s.slot != null) return `Área reservada · palete ${s.slot + 1}`;
  const where = s.x >= 6 ? "Galpão alto" : `Bloco · ${CD_LEVEL_LABEL[s.y < H1 ? 1 : s.y < H2 ? 2 : 3]}`;
  return `${s.kind ?? "Caixa"} · ${where}`;
};
