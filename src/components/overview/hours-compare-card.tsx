import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { OverviewCard } from "@/components/overview/charts";
import { compareTotals, loadHoursCompare } from "@/lib/hours-compare";
import { cn } from "@/lib/utils";

const num = (v: number) => Math.round(v).toLocaleString("pt-BR");
const hFmt = (v: number) => `${num(v)} h`;
const sign = (v: number) => (v > 0.5 ? "+" : v < -0.5 ? "−" : "");

/** Remuneração: horas apontadas (RDO; escalado sem RDO = jornada) × horas pagas no espelho, no ciclo do filtro. Abre o Comparativo. */
export function HoursCompareCard({ month }: { month: string }) {
  // A aba Comparativo abre no mesmo ciclo do filtro de Remuneração.
  useEffect(() => { try { sessionStorage.setItem("comparativo-month", month); } catch { /* sem storage */ } }, [month]);
  const q = useQuery({ queryKey: ["hours-compare", month], staleTime: 60_000, placeholderData: keepPreviousData, queryFn: () => loadHoursCompare(month) });
  const t = q.data ? compareTotals(q.data.rows, q.data.hasMirror) : null;
  const groups = t?.pago ? [
    { label: "Normais", a: t.apontado.normal, p: t.pago.normal },
    { label: "HE 60%", a: t.apontado.he60, p: t.pago.he60 },
    { label: "HE 100%", a: t.apontado.he100, p: t.pago.he100 },
  ].map((g) => ({ ...g, d: g.p - g.a })) : [];
  const maxAbs = Math.max(1, ...groups.map((g) => Math.abs(g.d)));
  const diff = t?.pago ? t.pago.total - t.apontado.total : null;
  return (
    <OverviewCard title="Apontado × espelho" to="/relatorios/comparativo" linkLabel="Abrir Comparativo"
      hint="Horas dos RDOs (escalado sem RDO conta a jornada) comparadas com as horas pagas no espelho de ponto do ciclo. No topo: a diferença real (espelho − apontado). As barras mostram a diferença em normais, HE 60% e HE 100%: vermelha para a direita = espelho pagou a mais; preta para a esquerda = apontado passou do espelho. Embaixo: soma dos dias com espelho a mais e com apontado a mais. Ficam fora da diferença: abonos, treinamento, feriado, fim de semana, motorista, integração e a tolerância de 10 min na entrada, saída e almoço. Clique para ver por colaborador."
      className="min-h-0" bodyClassName={cn("flex min-h-0 flex-col", q.isPlaceholderData && "opacity-70")}>
      {!t ? <p className="text-xs text-muted-foreground">Calculando…</p> : diff === null ? (
        <>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-semibold tracking-tight tabular-nums">{num(t.apontado.total)}<span className="ml-0.5 text-sm font-medium text-muted-foreground">h</span></span>
            <span className="truncate text-xs text-muted-foreground">apontadas · sem espelho importado</span>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-baseline gap-2" title={`Espelho − apontado no ciclo. Apontado ${hFmt(t.apontado.total)} · espelho ${hFmt(t.pago!.total)}`}>
            <span className="font-display text-3xl font-semibold tracking-tight tabular-nums">{sign(diff)}{num(Math.abs(diff))}<span className="ml-0.5 text-sm font-medium text-muted-foreground">h</span></span>
            <span className="truncate text-xs text-muted-foreground">diferença real</span>
          </div>
          {/* Diferença por tipo de hora: vermelha para a direita = espelho a mais; preta para a esquerda = apontado a mais. */}
          <div className="mt-auto space-y-1.5">
            {groups.map((g, i) => {
              const w = `${(Math.abs(g.d) / maxAbs) * 50}%`;
              const up = g.d >= 0;
              return (
                <div key={g.label} className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[11px]"
                  title={`${g.label}: apontado ${hFmt(g.a)} · espelho ${hFmt(g.p)} · diferença ${sign(g.d)}${hFmt(Math.abs(g.d))}`}>
                  <span className="truncate text-muted-foreground">{g.label}</span>
                  <div className="relative h-2.5 rounded-full bg-muted">
                    <div className="absolute -inset-y-[3px] left-1/2 w-px bg-foreground/25" />
                    <div className={cn("ov-widen absolute inset-y-0 rounded-full", up ? "left-1/2 bg-destructive" : "right-1/2 bg-foreground")}
                      style={{ width: w, transformOrigin: up ? "left" : "right", animationDelay: `${i * 90}ms` }} />
                  </div>
                  <span className={cn("text-right font-semibold tabular-nums", Math.abs(g.d) < 0.5 && "font-normal text-muted-foreground")}>{sign(g.d)}{hFmt(Math.abs(g.d))}</span>
                </div>
              );
            })}
            <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
              <span className="flex min-w-0 items-center gap-1.5" title="Soma dos dias em que o espelho pagou mais horas que o apontado">
                <span className="h-2 w-2 shrink-0 rounded-full bg-destructive" /><span className="truncate">Espelho a mais</span>
                <b className="ml-auto font-semibold text-destructive tabular-nums">{sign(t.pos)}{hFmt(Math.abs(t.pos))}</b>
              </span>
              <span className="flex min-w-0 items-center gap-1.5" title="Soma dos dias em que o apontado passou das horas pagas no espelho">
                <span className="h-2 w-2 shrink-0 rounded-full bg-foreground" /><span className="truncate">Apontado a mais</span>
                <b className="ml-auto font-semibold text-foreground tabular-nums">{sign(t.neg)}{hFmt(Math.abs(t.neg))}</b>
              </span>
            </div>
          </div>
          {!q.data?.hasDays && <p className="mt-1 truncate text-[11px] font-medium text-muted-foreground" title="O espelho deste ciclo foi importado sem a tabela dia a dia. Abra o Comparativo para reimportar.">Espelho sem os dias: abra o Comparativo para reimportar</p>}
        </>
      )}
    </OverviewCard>
  );
}
