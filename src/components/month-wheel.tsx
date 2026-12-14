import type React from "react";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const ABBR = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Ponto do círculo; ângulo 0 = topo, sentido horário. */
const pt = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
};
/** Cantos arredondados: a fatia encolhe RND e ganha um contorno da mesma cor com junção redonda (stroke 2 × RND). */
const RND = 3;
function slicePath(i: number, rIn: number, rOut: number, gap = 1.6) {
  rIn += RND; rOut -= RND;
  const g = (r: number) => gap + ((RND / r) * 180) / Math.PI; // mesmo respiro em linha reta nas duas pontas
  const a0o = i * 30 + g(rOut), a1o = (i + 1) * 30 - g(rOut), a0i = i * 30 + g(rIn), a1i = (i + 1) * 30 - g(rIn);
  const [x0, y0] = pt(rOut, a0o), [x1, y1] = pt(rOut, a1o), [x2, y2] = pt(rIn, a1i), [x3, y3] = pt(rIn, a0i);
  return `M${x0},${y0} A${rOut},${rOut} 0 0 1 ${x1},${y1} L${x2},${y2} A${rIn},${rIn} 0 0 0 ${x3},${y3} Z`;
}

/**
 * Seletor de meses em roda (12 fatias, como uma pizza): clicar deixa só aquele mês (a fatia sai do círculo);
 * segurar e arrastar seleciona os meses entre o primeiro e o atual. O ano fica no centro, com setas. Sem "ano todo": vazio = nenhum mês.
 */
export function MonthWheel({ year, onYear, months, onMonths, minYear, maxYear, className, below }: {
  year: number; onYear: (y: number) => void; months: number[]; onMonths: (m: number[]) => void;
  minYear?: number; maxYear?: number; className?: string;
  /** Embaixo do ano, no centro (ex.: filtro de clientes); sem ele, mostra o mês/quantidade escolhida. */
  below?: React.ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  // Durante o arraste a seleção fica só aqui (rascunho) e é entregue ao soltar: a tela não recalcula no meio do gesto.
  const [draft, setDraft] = useState<number[] | null>(null);
  const draftRef = useRef<number[] | null>(null);
  const onMonthsRef = useRef(onMonths);
  onMonthsRef.current = onMonths;
  const setD = (m: number[] | null) => { draftRef.current = m; setDraft(m); };
  const sel = new Set(draft ?? months);
  const R_IN = 37, R_OUT = 64, POP = 5;
  // Clique = só aquele mês; segurar e arrastar = todos os meses entre o primeiro e o atual.
  const dragFrom = useRef<number | null>(null);
  const range = (a: number, b: number) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => Math.min(a, b) + i);
  useEffect(() => {
    const up = () => {
      if (dragFrom.current == null) return;
      dragFrom.current = null;
      const d = draftRef.current;
      setD(null);
      if (d?.length) onMonthsRef.current(d);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, []);
  const cur = draft ?? months;
  const label = !cur.length ? "Nenhum mês" : cur.length === 1 ? NAMES[cur[0]! - 1] : "Múltiplos";
  return (
    <div className={cn("relative aspect-square select-none", className)}>
      <svg viewBox="-70 -70 140 140" className="h-full w-full overflow-visible" role="group" aria-label="Meses">
        {ABBR.map((ab, i) => {
          const m = i + 1;
          const on = sel.has(m);
          const [dx, dy] = pt(on ? POP : hover === m ? 2.5 : 0, i * 30 + 15);
          const [tx, ty] = pt((R_IN + R_OUT) / 2, i * 30 + 15);
          return (
            <g key={m} role="checkbox" aria-checked={on} aria-label={NAMES[i]} tabIndex={0}
              className="cursor-pointer outline-none [&:focus-visible>path]:opacity-80"
              style={{ transform: `translate(${dx}px, ${dy}px)`, transition: "transform 420ms cubic-bezier(0.32,0.72,0,1)" }}
              onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as Element).releasePointerCapture?.(e.pointerId); dragFrom.current = m; setD([m]); }}
              onPointerEnter={() => { setHover(m); if (dragFrom.current != null) setD(range(dragFrom.current, m)); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onMonths([m]); } }}
              onPointerLeave={() => setHover(null)}>
              <path d={slicePath(i, R_IN, R_OUT)} strokeWidth={RND * 2} strokeLinejoin="round"
                className={cn("transition-[fill,stroke] duration-300", on ? "fill-destructive stroke-destructive" : hover === m ? "fill-foreground/75 stroke-foreground/75" : "fill-foreground stroke-foreground")} />
              <text x={tx} y={ty} textAnchor="middle" dominantBaseline="central"
                className={cn("pointer-events-none text-[10px] font-semibold tracking-wide transition-[fill] duration-300", on ? "fill-white" : "fill-background")}>{ab}</text>
            </g>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <div className="pointer-events-auto flex items-center">
          <button type="button" aria-label="Ano anterior" disabled={minYear != null && year <= minYear} onClick={() => onYear(year - 1)}
            className="flex h-5 w-4 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground disabled:opacity-30"><ChevronLeft className="h-3.5 w-3.5" /></button>
          <span className="font-display text-sm font-semibold tabular-nums">{year}</span>
          <button type="button" aria-label="Próximo ano" disabled={maxYear != null && year >= maxYear} onClick={() => onYear(year + 1)}
            className="flex h-5 w-4 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground disabled:opacity-30"><ChevronRight className="h-3.5 w-3.5" /></button>
        </div>
        {below ? <div className="pointer-events-auto">{below}</div> : <span className="max-w-[4.75rem] truncate text-center text-[11px] font-medium leading-tight text-muted-foreground">{label}</span>}
      </div>
    </div>
  );
}
