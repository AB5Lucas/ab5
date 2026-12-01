/**
 * Gráficos do dashboard de Remuneração (01/12, a pedido):
 * - BenefitStrip: faixa preta de ponta a ponta com os dias do ciclo em colunas de quadradinhos (como os RDOs):
 *   claro = VT, meio-tom = prêmios; passar o mouse mostra o dia no resumo da esquerda.
 * - SegmentRing: anel dividido por obra (top 5 + outras), lista ao lado.
 * - RadialRank: arcos concêntricos com os maiores prêmios (cada arco = uma pessoa).
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/count-up";

type Day = { date: string; label: string; vt: number; prize: number };
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];

export function BenefitStrip({ days, format, total, vt, prize, paid }: {
  days: Day[]; format: (v: number) => string; total: number; vt: number; prize: number; paid: number;
}) {
  const [hover, setHover] = useState<Day | null>(null);
  const max = Math.max(1, ...days.map((d) => d.vt + d.prize));
  const ROWS = 10;
  const avg = paid ? total / paid : 0;
  return (
    <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col justify-between gap-3">
        <div>
          <p className="text-[11px] text-background/55">{hover ? hover.label : "Total do ciclo"}</p>
          <p className="font-display text-3xl font-semibold tabular-nums"><CountUp value={format(hover ? hover.vt + hover.prize : total)} /></p>
        </div>
        <div className="space-y-1.5 text-[11px]">
          <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-background/60"><span className="h-2 w-2 rounded-sm bg-background" />VT</span><b className="tabular-nums">{format(hover ? hover.vt : vt)}</b></p>
          <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-background/60"><span className="h-2 w-2 rounded-sm bg-background/45" />Prêmios</span><b className="tabular-nums">{format(hover ? hover.prize : prize)}</b></p>
          {!hover && <>
            <p className="flex justify-between gap-2 border-t border-background/15 pt-1.5"><span className="text-background/60">Média por pessoa</span><b className="tabular-nums">{format(avg)}</b></p>
            <p className="flex justify-between gap-2"><span className="text-background/60">Recebem</span><b className="tabular-nums">{paid} pessoas</b></p>
          </>}
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-1.5">
        <div className="grid min-h-0 flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, days.length)}, minmax(0,1fr))` }}>
          {days.map((d, ci) => {
            const v = Math.round((d.vt / max) * ROWS), p = Math.min(ROWS - v, Math.round((d.prize / max) * ROWS));
            return (
              <div key={d.date} onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)}
                className={cn("grid min-h-0 cursor-default gap-[3px] rounded-md p-[2px] transition", hover?.date === d.date && "bg-background/10")}
                style={{ gridTemplateRows: `repeat(${ROWS}, minmax(0,1fr))` }}>
                {Array.from({ length: ROWS }, (_, ri) => {
                  const fromBottom = ROWS - 1 - ri;
                  const tone = fromBottom < v ? "bg-background" : fromBottom < v + p ? "bg-background/45" : "border border-dashed border-background/15";
                  return <span key={ri} className={cn("tile-snap min-h-0 rounded-[3px]", tone)} style={{ animationDelay: `${ci * 18 + fromBottom * 10}ms` }} />;
                })}
              </div>
            );
          })}
        </div>
        <div className="grid gap-1 text-center text-[9px] text-background/45" style={{ gridTemplateColumns: `repeat(${Math.max(1, days.length)}, minmax(0,1fr))` }}>
          {days.map((d) => <span key={d.date} className="truncate">{d.date.slice(8, 10)}<br />{WD[new Date(`${d.date}T12:00:00Z`).getUTCDay()]}</span>)}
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
