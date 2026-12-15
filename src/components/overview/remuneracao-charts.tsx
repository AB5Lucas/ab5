/**
 * Gráficos do dashboard de Remuneração (01/12, a pedido):
 * - BenefitStrip: faixa preta com os dias do ciclo em colunas de quadradinhos (claro = VT, meio-tom = prêmios)
 *   e, à direita, uma rosca pequena com a composição do total (VT diário, motorista, viagem, pernoite, ajustes).
 * - AllocTreemap (02/12, no lugar do "VT × prêmios por dia", que repetia a faixa): diárias por cliente em mapa de blocos.
 * - SegmentRing: anel dividido por obra (top 5 + outras), lista ao lado.
 * - RadialRank: arcos concêntricos com os maiores prêmios (cada arco = uma pessoa).
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/count-up";

type Day = { date: string; label: string; vt: number; prize: number };
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Linha de legenda da faixa da Remuneração (resumo do dia e Composição do total usam a mesma). */
function LegendRow({ color, style, label, value, dim, title, onEnter, onLeave }: { color?: string; style?: React.CSSProperties; label: string; value: string; dim?: boolean; title?: string; onEnter?: () => void; onLeave?: () => void }) {
  return (
    <p onMouseEnter={onEnter} onMouseLeave={onLeave} title={title}
      className={cn("flex items-center gap-2 text-xs leading-5 transition-opacity", dim && "opacity-50")}>
      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", color)} style={style} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <b className="tabular-nums">{value}</b>
    </p>
  );
}

export type BenefitPart = { label: string; value: number; prize?: boolean };
export function BenefitStrip({ days, people, format, total, paid, parts }: {
  days: Day[]; people: Day[]; format: (v: number) => string; total: number; vt: number; prize: number; paid: number; parts: BenefitPart[];
}) {
  const avg = paid ? total / paid : 0;
  return (
    <div className="invert-scope flex h-full min-h-0 flex-col gap-4 lg:flex-row">
      {/* Quadradinhos = pessoas que receberam no dia (claro = VT, meio-tom = só prêmio); as colunas esticam na largura. */}
      <div className="h-full min-h-0 min-w-0 flex-1">
        <DayMoneyTiles days={people} format={(n) => `${Math.round(n)} ${Math.round(n) === 1 ? "pessoa" : "pessoas"}`} labels={["Com VT", "Só prêmio"]} large strip />
      </div>
      <BenefitDonut parts={parts} total={total} format={format} avg={avg} paid={paid} />
    </div>
  );
}

/** Pizza (rosca) com a composição do total do ciclo: VT diário, prêmio motorista, prêmio viagem, pernoite e ajustes. */
function BenefitDonut({ parts, format, avg, paid }: { parts: BenefitPart[]; total: number; format: (v: number) => string; avg: number; paid: number }) {
  const shown = parts.filter((p) => p.value > 0);
  const sum = shown.reduce((a, p) => a + p.value, 0);
  const tones = [0.95, 0.6, 0.35];
  let vi = 0, pi = 0;
  const items = shown.map((p) => ({ label: p.label, value: p.value, color: p.prize
    ? `color-mix(in oklab, var(--destructive) ${[100, 65, 40][Math.min(pi++, 2)]}%, var(--card))`
    : `color-mix(in oklab, var(--foreground) ${Math.round(tones[Math.min(vi++, 2)]! * 100)}%, var(--card))` }));
  return (
    <div className="flex h-full min-h-0 shrink-0 flex-col border-t pt-3 lg:w-60 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
      <StripRing items={items} format={format} empty="Nenhum benefício no ciclo."
        center={(h) => `${sum ? Math.round(((h?.value ?? sum) / sum) * 100) : 0}%`} sub={(h) => h ? h.label : "do total"}
        footer={<><span>Média <b className="tabular-nums text-foreground">{format(avg)}</b></span><span><b className="tabular-nums text-foreground">{paid}</b> pessoas</span></>}
        footerTitle="Média por pessoa · pessoas que recebem" />
    </div>
  );
}

type RingItem = { label: string; value: number; color: string };
/**
 * Coluna da faixa da Remuneração: rosca em cima (mesmo tamanho e espessura das da Situação da documentação, encolhe se faltar
 * altura), legenda embaixo e rodapé com linha. Usada no resumo do ciclo (pessoas) e na Composição do total (R$).
 */
function StripRing({ items, format, center, sub, footer, footerTitle, empty }: {
  items: RingItem[]; format: (v: number) => string; center: (h: RingItem | null) => string; sub: (h: RingItem | null) => string;
  footer: React.ReactNode; footerTitle?: string; empty?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = items.filter((p) => p.value > 0);
  const sum = shown.reduce((a, p) => a + p.value, 0);
  const C = 2 * Math.PI * 38;
  let acc = 0;
  const h = hover != null ? shown[hover] ?? null : null;
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div className="relative aspect-square h-full max-h-32 max-w-full">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" onMouseLeave={() => setHover(null)}>
            <circle cx="50" cy="50" r="38" fill="none" strokeWidth="8" className="stroke-muted" />
            {shown.map((p, i) => {
              const len = (p.value / sum) * C;
              const off = acc; acc += len;
              return <circle key={p.label} cx="50" cy="50" r="38" fill="none" strokeWidth={hover === i ? 10 : 8} stroke={p.color}
                strokeDasharray={`${Math.max(0.6, len - (shown.length > 1 ? 2.2 : 0))} ${C}`} strokeDashoffset={-off}
                className={cn("ov-fade cursor-default transition-[stroke-width,opacity] duration-300", hover != null && hover !== i && "opacity-40")}
                style={{ animationDelay: `${i * 80}ms` }} onMouseEnter={() => setHover(i)}><title>{`${p.label}: ${format(p.value)}`}</title></circle>;
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display text-[1.35rem] font-semibold leading-none tabular-nums">{center(h)}</span>
            <span className="mt-1 max-w-[70%] truncate text-[11px] text-muted-foreground">{sub(h)}</span>
          </div>
        </div>
      </div>
      <div className="mt-1 flex shrink-0 flex-col">
        {shown.map((p, i) => (
          <LegendRow key={p.label} style={{ background: p.color }} label={p.label} value={format(p.value)} dim={hover != null && hover !== i}
            title={`${p.label}: ${sum ? Math.round((p.value / sum) * 100) : 0}%`} onEnter={() => setHover(i)} onLeave={() => setHover(null)} />
        ))}
        {!shown.length && empty && <p className="text-xs text-muted-foreground">{empty}</p>}
      </div>
      <p className="flex shrink-0 justify-between gap-2 border-t pt-1.5 text-[11px] text-muted-foreground" title={footerTitle}>{footer}</p>
    </div>
  );
}

type TreeRow = { label: string; value: number; people: number };
/** Treemap "squarified": blocos o mais quadrados possível, área = valor (coordenadas em px do quadro). Também usado em Compras. */
export function squarify<T extends { value: number }>(items: T[], x: number, y: number, w: number, h: number): (T & { x: number; y: number; w: number; h: number; i: number })[] {
  const out: (T & { x: number; y: number; w: number; h: number; i: number })[] = [];
  const total = items.reduce((a, r) => a + r.value, 0);
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  let rest = items.map((r, i) => ({ ...r, i, area: r.value * scale }));
  const worst = (row: { area: number }[], side: number) => {
    const s = row.reduce((a, r) => a + r.area, 0);
    const mx = Math.max(...row.map((r) => r.area)), mn = Math.min(...row.map((r) => r.area));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]!];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]!], side) <= worst(row, side)) { row.push(rest[i]!); i++; }
    rest = rest.slice(i);
    const s = row.reduce((a, r) => a + r.area, 0);
    if (w >= h) {
      const cw = s / h; let cy = y;
      for (const r of row) { const ch = r.area / cw; out.push({ ...r, x, y: cy, w: cw, h: ch }); cy += ch; }
      x += cw; w -= cw;
    } else {
      const ch = s / w; let cx = x;
      for (const r of row) { const cw = r.area / ch; out.push({ ...r, x: cx, y, w: cw, h: ch }); cx += cw; }
      y += ch; h -= ch;
    }
  }
  return out;
}

/**
 * Diárias por cliente (aba Alocações), em mapa de blocos: a área de cada bloco é o número de diárias do ciclo;
 * os 9 maiores clientes e "Outros". Passar o mouse destaca o bloco e mostra diárias, pessoas e % no rodapé.
 */
/** Nome cabe no bloco em até 2 linhas, sem cortar palavra no meio (largura média de letra ~7 px a 11–12 px). */
export const labelFits = (label: string, width: number) => {
  const longest = Math.max(...label.split(/[\s/]+/).map((w) => w.length));
  return longest * 7 <= width && label.length * 6.6 <= width * 2;
};

export function AllocTreemap({ rows }: { rows: TreeRow[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 200 });
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const top = rows.slice(0, 9);
  const rest = rows.slice(9);
  const items: TreeRow[] = rest.length ? [...top, { label: `Outros (${rest.length})`, value: rest.reduce((a, r) => a + r.value, 0), people: rest.reduce((a, r) => a + r.people, 0) }] : top;
  const total = items.reduce((a, r) => a + r.value, 0);
  const rects = squarify(items, 0, 0, size.w, size.h);
  const h = hover != null ? items[hover] : null;
  const GAP = 3;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={box} className="relative min-h-[9rem] flex-1" onMouseLeave={() => setHover(null)}>
        {rects.map((r) => {
          const tone = TONES[Math.min(r.i, TONES.length - 1)]!;
          const darkTile = tone >= 0.5;
          const big = r.w > 90 && r.h > 46, mid = r.w > 54 && r.h > 26;
          return (
            <div key={r.label} onMouseEnter={() => setHover(r.i)} title={`${r.label}: ${r.value} diárias · ${r.people} pessoas · ${total ? Math.round((r.value / total) * 100) : 0}%`}
              className={cn("ov-fade absolute overflow-hidden rounded-lg p-2 transition-[opacity,transform] duration-300", darkTile ? "text-background" : "text-foreground", hover != null && hover !== r.i && "opacity-40")}
              style={{ left: r.x + GAP / 2, top: r.y + GAP / 2, width: Math.max(0, r.w - GAP), height: Math.max(0, r.h - GAP), animationDelay: `${r.i * 60}ms`,
                background: `color-mix(in oklab, var(--foreground) ${Math.round(tone * 100)}%, var(--card))` }}>
              {/* V6 (14/12): nome em até 2 linhas, sem reticências; bloco estreito demais mostra só o número (nome no mouse). */}
              {mid && labelFits(r.label, r.w - 16) && <p className={cn("line-clamp-2 font-medium leading-tight", big ? "text-xs" : "text-[11px]", r.i === 0 && "text-destructive")}>{r.label.replace(/\//g, "/\u200b")}</p>}
              {mid && !big && !labelFits(r.label, r.w - 16) && <p className={cn("font-display text-sm font-semibold leading-tight tabular-nums", r.i === 0 && "text-destructive")}>{r.value.toLocaleString("pt-BR")}</p>}
              {big && <p className={cn("font-display text-lg font-semibold leading-tight tabular-nums", r.i === 0 && "text-destructive")}>{r.value.toLocaleString("pt-BR")}</p>}
              {big && r.h > 70 && <p className={cn("text-[11px]", darkTile ? (r.i === 0 ? "text-background" : "text-background/70") : "text-muted-foreground")}>{r.people} pessoas · {total ? Math.round((r.value / total) * 100) : 0}%</p>}
            </div>
          );
        })}
      </div>
      <p className="truncate text-[11px] text-muted-foreground">
        {h ? <><b className="text-foreground">{h.label}</b> · {h.value.toLocaleString("pt-BR")} diárias · {h.people} pessoas · {total ? Math.round((h.value / total) * 100) : 0}% do ciclo</>
          : <><b className="text-foreground tabular-nums">{total.toLocaleString("pt-BR")}</b> diárias em {rows.length} clientes · passe o mouse num bloco</>}
      </p>
    </div>
  );
}

const TONES = [1, 0.7, 0.5, 0.34, 0.22, 0.12];
const arcPath = (r: number, a0: number, a1: number) => {
  const p = (a: number) => `${(50 + r * Math.sin(2 * Math.PI * a)).toFixed(2)} ${(50 - r * Math.cos(2 * Math.PI * a)).toFixed(2)}`;
  const large = a1 - a0 > 0.5 ? 1 : 0;
  return `M${p(a0)} A${r} ${r} 0 ${large} 1 ${p(Math.min(a1, a0 + 0.9999))}`;
};

/** Anel dividido (top 5 + outras) com lista ao lado; passar o mouse destaca a fatia. */
/** Maior fatia em vermelho; as seguintes na escala do preto ao claro. */
const segColor = (i: number) => i === 0 ? "var(--destructive)" : `color-mix(in oklab, var(--foreground) ${Math.round(TONES[(i - 1) % TONES.length]! * 100)}%, var(--card))`;
export function SegmentRing({ rows, format, totalLabel = "no ciclo" }: { rows: { label: string; value: number }[]; format: (v: number) => string; totalLabel?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = rows.slice(0, 5);
  const rest = rows.slice(5).reduce((a, r) => a + r.value, 0);
  const parts = rest > 0 ? [...top, { label: "Outras", value: rest }] : top;
  const total = parts.reduce((a, r) => a + r.value, 0) || 1;
  let acc = 0;
  const segs = parts.map((r, i) => { const a0 = acc; acc += r.value / total; return { ...r, a0, a1: acc, i }; });
  const h = hover != null ? parts[hover] : null;
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3">
      <div className="relative aspect-square w-full max-h-full">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {segs.map((s) => (
            <path key={s.label} d={arcPath(38, s.a0 + 0.004, s.a1 - 0.004)} fill="none" strokeLinecap="butt"
              strokeWidth={hover === s.i ? 15 : 12} onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
              style={{ stroke: segColor(s.i), transition: "stroke-width 300ms cubic-bezier(0.32,0.72,0,1)" }}
              className="ov-fade" />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-sm font-semibold tabular-nums">{format(h ? h.value : total)}</span>
          <span className="max-w-[5.5rem] truncate text-[11px] text-muted-foreground">{h ? `${Math.round((h.value / total) * 100)}%` : totalLabel}</span>
        </div>
      </div>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {segs.map((s) => (
          <li key={s.label} onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
            className={cn("flex items-center gap-1.5 rounded px-1 transition-colors", hover === s.i && "bg-muted")}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: segColor(s.i) }} />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <b className={cn("tabular-nums", s.i === 0 && "text-destructive")}>{format(s.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Arcos concêntricos: cada pessoa um anel, o comprimento do arco = valor ÷ maior valor (até 3/4 de volta). */
export function RadialRank({ rows, format }: { rows: { label: string; value: number }[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = rows.slice(0, 5);
  const max = Math.max(1, ...top.map((r) => r.value));
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3">
      <div className="aspect-square w-full max-h-full">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {top.map((r, i) => {
            const rad = 44 - i * 8;
            return (
              <g key={r.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <path d={arcPath(rad, 0, 0.75)} fill="none" strokeWidth={5.5} strokeLinecap="round" className="stroke-foreground/[0.07]" />
                <path d={arcPath(rad, 0, Math.max(0.02, (r.value / max) * 0.75))} fill="none" strokeWidth={hover === i ? 7 : 5.5} strokeLinecap="round" pathLength={1}
                  className="ov-draw" style={{ stroke: i === 0 ? "var(--destructive)" : `color-mix(in oklab, var(--foreground) ${Math.round(TONES[i - 1]! * 100)}%, var(--card))`, transition: "stroke-width 300ms", animationDelay: `${i * 90}ms` }} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {top.map((r, i) => (
          <li key={r.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={cn("flex items-center gap-1.5 rounded px-1 transition-colors", hover === i && "bg-muted")}>
            <span className="w-3 shrink-0 text-[11px] font-semibold text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <b className={cn("tabular-nums", i === 0 && "text-destructive")}>{format(r.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

const niceStep = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
};

/**
 * VT × prêmios por dia no modelo do quadro de RDOs (Atividades): uma coluna de quadradinhos quadrados por dia do
 * ciclo, todos os dias aparecem; preenche de baixo para cima (claro = VT, meio-tom = prêmios) só o que tem valor,
 * o resto fica tracejado. 1 quadradinho = um valor "redondo" (R$ 50, 100, 250…) que faz o maior dia caber na altura.
 * Clicar num dia mostra o resumo dele; sem dia escolhido, o do ciclo.
 */
export function DayMoneyTiles({ days, format, labels = ["VT", "Prêmios"], totalLabel = "Ciclo", large, strip }: { days: Day[]; format: (v: number) => string; labels?: [string, string]; /** título do resumo sem dia escolhido */ totalLabel?: string;
  /** Resumo da direita maior e quadradinhos menores (faixa preta da Remuneração). */
  large?: boolean;
  /** Faixa da Remuneração: resumo da direita com a mesma largura, letras e legendas da Composição do total. */
  strip?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(8);
  const [sel, setSel] = useState<number | null>(null);
  const maxTile = large ? 18 : 24;
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => {
      const colW = el.clientWidth / Math.max(1, days.length);
      const tile = Math.min(maxTile, Math.max(6, colW - 4)) + 3;
      setRows(Math.max(3, Math.floor((el.clientHeight - 18) / tile)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [days.length, maxTile]);
  const max = Math.max(0, ...days.map((d) => d.vt + d.prize));
  const unit = Math.max(1, niceStep(max / rows));
  const d0 = sel != null ? days[sel] : null;
  const vt = d0 ? d0.vt : days.reduce((a, d) => a + d.vt, 0);
  const prize = d0 ? d0.prize : days.reduce((a, d) => a + d.prize, 0);
  const step = days.length > 16 ? 2 : 1;
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 md:flex-row">
      <div ref={box} className="flex h-full min-h-0 min-w-0 flex-1 items-end gap-[3px] overflow-hidden">
        {days.map((d, ci) => {
          const v = Math.round(d.vt / unit), p = Math.min(rows - v, Math.round(d.prize / unit));
          return (
            <button key={d.date} type="button" onClick={() => setSel(sel === ci ? null : ci)} title={`${d.label}: ${labels[0]} ${format(d.vt)} · ${labels[1]} ${format(d.prize)}`}
              className={cn("flex h-full min-w-0 flex-col items-stretch justify-end gap-[3px] rounded-md p-[2px] transition-colors", "flex-1", sel === ci && "bg-muted ring-1 ring-border")}>
              {Array.from({ length: rows }, (_, r) => {
                const fromBottom = rows - 1 - r;
                const cls = fromBottom < v ? "bg-foreground" : fromBottom < v + p ? "bg-destructive" : "border border-dashed border-border bg-muted/40";
                return <span key={r} className={cn("ov-grow aspect-square w-full shrink-0 rounded-[4px]", large ? "max-h-[18px]" : "max-h-6", cls)} style={{ animationDelay: `${ci * 20 + fromBottom * 12}ms` }} />;
              })}
              <span className="mt-1 shrink-0 text-center text-[11px] tabular-nums text-muted-foreground">{ci % step === 0 || sel === ci ? d.date.slice(8, 10) : " "}</span>
            </button>
          );
        })}
      </div>
      {strip ? (
        <div className="flex h-full min-h-0 w-full flex-col border-t pt-3 md:w-60 md:shrink-0 md:border-l md:border-t-0 md:pl-5 md:pt-0">
          {/* Rosca de pessoas (com VT × só prêmio), igual à da Composição do total ao lado; total de pessoas no centro. */}
          <StripRing format={format}
            items={[{ label: labels[0], value: vt, color: "var(--foreground)" }, { label: labels[1], value: prize, color: "var(--destructive)" }]}
            center={(h) => String(Math.round(h ? h.value : vt + prize))} sub={(h) => h ? h.label : d0 ? d0.label : `pessoas · ${totalLabel.toLowerCase()}`}
            footer={<span title={d0 ? "Clique de novo no dia para voltar ao ciclo" : "Clique num dia para ver só ele"}>1 quadradinho = {format(unit)}{d0 ? ` · ${d0.label}` : ""}</span>} />
        </div>
      ) : (
      <div className={cn("flex w-full flex-col border-t pt-3 md:border-l md:border-t-0 md:pt-0", large ? "gap-3 text-sm md:w-64 md:pl-6" : "gap-2 text-xs md:w-44 md:pl-4")}>
        <div>
          <p className={cn("font-medium text-muted-foreground", large ? "text-xs" : "text-[11px]")}>{d0 ? d0.label : totalLabel}</p>
          <p className={cn("font-display font-semibold tabular-nums", large ? "text-4xl" : "text-xl")}><CountUp value={format(vt + prize)} /></p>
        </div>
        <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className={cn("rounded-[3px] bg-foreground", large ? "h-3.5 w-3.5" : "h-2.5 w-2.5")} />{labels[0]}</span><b className={cn("tabular-nums", large && "font-display text-lg")}>{format(vt)}</b></p>
        <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className={cn("rounded-[3px] bg-destructive", large ? "h-3.5 w-3.5" : "h-2.5 w-2.5")} />{labels[1]}</span><b className={cn("tabular-nums", large && "font-display text-lg")}>{format(prize)}</b></p>
        <p className={cn("mt-auto leading-relaxed text-muted-foreground", large ? "text-xs" : "text-[11px]")}>{d0 ? `Clique de novo para voltar ao ${totalLabel.toLowerCase()}` : "Clique num dia para ver só ele"}<br />1 quadradinho = {format(unit)}</p>
      </div>
      )}
    </div>
  );
}
