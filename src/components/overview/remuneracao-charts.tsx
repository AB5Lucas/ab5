/**
 * Gráficos do dashboard de Remuneração (01/12, a pedido):
 * - BenefitMix (02/12, no lugar da faixa de dias, que repetia o "VT × prêmios por dia"): composição do valor por tipo
 *   e histograma de pessoas por faixa recebida.
 * - SegmentRing: anel dividido por obra (top 5 + outras), lista ao lado.
 * - RadialRank: arcos concêntricos com os maiores prêmios (cada arco = uma pessoa).
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/count-up";

type Day = { date: string; label: string; vt: number; prize: number };
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];

/**
 * Composição e distribuição (quadro preto do meio): à esquerda, de onde vem o valor do ciclo (VT, Prêmio Motorista,
 * prêmio viagem, pernoite, ajustes) em barras horizontais; à direita, quantas pessoas recebem em cada faixa de valor
 * (histograma). Passar o mouse numa faixa mostra quem está nela.
 */
export function BenefitMix({ mix, people, format }: {
  mix: { label: string; value: number }[]; people: { name: string; value: number }[]; format: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = mix.reduce((a, m) => a + m.value, 0);
  const maxMix = Math.max(1, ...mix.map((m) => m.value));
  const vals = people.map((p) => p.value).filter((v) => v > 0);
  const maxV = Math.max(0, ...vals);
  const step = niceStep(maxV / 7);
  const nBins = Math.max(1, Math.ceil((maxV + 0.01) / step));
  const bins = Array.from({ length: nBins }, (_, i) => ({ from: i * step, to: (i + 1) * step, names: [] as string[] }));
  for (const p of people) if (p.value > 0) bins[Math.min(nBins - 1, Math.floor(p.value / step))]!.names.push(p.name);
  const maxBin = Math.max(1, ...bins.map((b) => b.names.length));
  const avg = vals.length ? vals.reduce((a, v) => a + v, 0) / vals.length : 0;
  const sorted = [...vals].sort((a, b) => a - b);
  const median = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2]! : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2) : 0;
  const h = hover != null ? bins[hover] : null;
  const fmtK = (v: number) => v >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : String(Math.round(v));
  return (
    <div className="invert-scope grid h-full min-h-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      {/* Composição por tipo */}
      <div className="flex min-h-0 flex-col">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">De onde vem o valor</p>
        <div className="mt-2 min-h-0 flex-1 space-y-2.5 overflow-auto pr-1">
          {mix.map((m, i) => (
            <div key={m.label} className="ov-fade text-[11px]" style={{ animationDelay: `${i * 60}ms` }} title={`${m.label}: ${format(m.value)}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate">{m.label}</span>
                <span className="shrink-0 tabular-nums"><b>{format(m.value)}</b> <span className="text-muted-foreground">{total ? `${Math.round((m.value / total) * 100)}%` : "—"}</span></span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div className="ov-widen h-full rounded-full bg-foreground" style={{ width: `${(m.value / maxMix) * 100}%`, opacity: TONES[i % TONES.length]! * 0.8 + 0.2, animationDelay: `${i * 60}ms` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* Distribuição por pessoa */}
      <div className="flex min-h-0 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Pessoas por faixa recebida no ciclo</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {h ? <><b className="text-foreground">{h.names.length} {h.names.length === 1 ? "pessoa" : "pessoas"}</b> entre {format(h.from)} e {format(h.to)}</>
                : <>média <b className="text-foreground tabular-nums">{format(avg)}</b> · mediana <b className="text-foreground tabular-nums">{format(median)}</b> · {vals.length} pessoas</>}
            </p>
          </div>
        </div>
        <div className="mt-2 flex min-h-0 flex-1 items-end gap-1.5">
          {bins.map((b, i) => (
            <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-stretch justify-end gap-1" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              title={`${format(b.from)} a ${format(b.to)}: ${b.names.length} ${b.names.length === 1 ? "pessoa" : "pessoas"}${b.names.length ? `\n${b.names.slice(0, 12).join(", ")}${b.names.length > 12 ? "…" : ""}` : ""}`}>
              <span className="text-center text-[10px] font-semibold tabular-nums">{b.names.length || ""}</span>
              <div className={cn("ov-grow w-full rounded-t-md transition-colors", hover === i ? "bg-foreground" : "bg-foreground/55")}
                style={{ height: `${Math.max(b.names.length ? 4 : 1.5, (b.names.length / maxBin) * 100)}%`, animationDelay: `${i * 50}ms` }} />
              <span className="truncate text-center text-[9px] tabular-nums text-muted-foreground">{fmtK(b.from)}</span>
            </div>
          ))}
        </div>
      </div>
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
export function SegmentRing({ rows, format }: { rows: { label: string; value: number }[]; format: (v: number) => string }) {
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
              style={{ stroke: `color-mix(in oklab, var(--foreground) ${Math.round(TONES[s.i % TONES.length]! * 100)}%, var(--card))`, transition: "stroke-width 300ms cubic-bezier(0.32,0.72,0,1)" }}
              className="ov-fade" />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-sm font-semibold tabular-nums">{format(h ? h.value : total)}</span>
          <span className="max-w-[5.5rem] truncate text-[9px] text-muted-foreground">{h ? `${Math.round((h.value / total) * 100)}%` : "no ciclo"}</span>
        </div>
      </div>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {segs.map((s) => (
          <li key={s.label} onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
            className={cn("flex items-center gap-1.5 rounded px-1 transition-colors", hover === s.i && "bg-muted")}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `color-mix(in oklab, var(--foreground) ${Math.round(TONES[s.i % TONES.length]! * 100)}%, var(--card))` }} />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <b className="tabular-nums">{format(s.value)}</b>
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
                  className="ov-draw" style={{ stroke: `color-mix(in oklab, var(--foreground) ${Math.round(TONES[i]! * 100)}%, var(--card))`, transition: "stroke-width 300ms", animationDelay: `${i * 90}ms` }} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {top.map((r, i) => (
          <li key={r.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={cn("flex items-center gap-1.5 rounded px-1 transition-colors", hover === i && "bg-muted")}>
            <span className="w-3 shrink-0 text-[9px] font-semibold text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <b className="tabular-nums">{format(r.value)}</b>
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
export function DayMoneyTiles({ days, format, labels = ["VT", "Prêmios"], totalLabel = "Ciclo" }: { days: Day[]; format: (v: number) => string; labels?: [string, string]; /** título do resumo sem dia escolhido */ totalLabel?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(8);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => {
      const colW = el.clientWidth / Math.max(1, days.length);
      const tile = Math.min(24, Math.max(6, colW - 4)) + 3;
      setRows(Math.max(3, Math.floor((el.clientHeight - 18) / tile)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [days.length]);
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
              className={cn("flex h-full min-w-0 flex-1 flex-col items-stretch justify-end gap-[3px] rounded-md p-[2px] transition-colors", sel === ci && "bg-muted ring-1 ring-border")}>
              {Array.from({ length: rows }, (_, r) => {
                const fromBottom = rows - 1 - r;
                const cls = fromBottom < v ? "bg-foreground" : fromBottom < v + p ? "bg-foreground/45" : "border border-dashed border-border bg-muted/40";
                return <span key={r} className={cn("ov-grow aspect-square max-h-6 w-full shrink-0 rounded-[4px]", cls)} style={{ animationDelay: `${ci * 20 + fromBottom * 12}ms` }} />;
              })}
              <span className="mt-1 shrink-0 text-center text-[10px] tabular-nums text-muted-foreground">{ci % step === 0 || sel === ci ? d.date.slice(8, 10) : " "}</span>
            </button>
          );
        })}
      </div>
      <div className="flex w-full flex-col gap-2 border-t pt-3 text-xs md:w-44 md:border-l md:border-t-0 md:pl-4 md:pt-0">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{d0 ? d0.label : totalLabel}</p>
          <p className="font-display text-xl font-semibold tabular-nums"><CountUp value={format(vt + prize)} /></p>
        </div>
        <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-foreground" />{labels[0]}</span><b className="tabular-nums">{format(vt)}</b></p>
        <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-foreground/45" />{labels[1]}</span><b className="tabular-nums">{format(prize)}</b></p>
        <p className="mt-auto text-[10px] leading-relaxed text-muted-foreground">{d0 ? `Clique de novo para voltar ao ${totalLabel.toLowerCase()}` : "Clique num dia para ver só ele"}<br />1 quadradinho = {format(unit)}</p>
      </div>
    </div>
  );
}
