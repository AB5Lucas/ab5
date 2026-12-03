import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { OverviewCard } from "@/components/overview/charts";
import { compareTotals, loadHoursCompare } from "@/lib/hours-compare";
import { cn } from "@/lib/utils";

const num = (v: number) => Math.round(v).toLocaleString("pt-BR");
const hFmt = (v: number) => `${num(v)} h`;
const sign = (v: number) => (v > 0.5 ? "+" : v < -0.5 ? "−" : "");
const POS = "text-amber-600 dark:text-amber-400";
const NEG = "text-sky-600 dark:text-sky-400";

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
      hint="Horas dos RDOs (escalado sem RDO conta a jornada) comparadas com as horas pagas no espelho de ponto do ciclo. No topo: soma dos dias com espelho a mais (laranja), com apontado a mais (azul) e a diferença real. O gráfico mostra a diferença (espelho − apontado) em normais, HE 60% e HE 100%. Ficam fora da diferença: abonos, treinamento, feriado, fim de semana, motorista, integração e a tolerância de 10 min na entrada, saída e almoço. Clique para ver por colaborador."
      className="min-h-0" bodyClassName={cn("flex min-h-0 flex-col", q.isPlaceholderData && "opacity-70")}>
      {!t ? <p className="text-xs text-muted-foreground">Calculando…</p> : diff === null ? (
        <>
          <p className="font-display text-3xl font-semibold tracking-tight tabular-nums">{num(t.apontado.total)}<span className="ml-1 text-sm font-medium text-muted-foreground">h</span></p>
          <p className="text-xs text-muted-foreground">apontadas · sem espelho importado</p>
        </>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {[{ v: t.pos, l: "espelho a mais", cls: POS, tip: "Soma dos dias em que o espelho pagou mais horas que o apontado" },
              { v: t.neg, l: "apontado a mais", cls: NEG, tip: "Soma dos dias em que o apontado passou das horas pagas no espelho" },
              { v: diff, l: "diferença real", cls: "", tip: `Espelho − apontado no ciclo. Apontado ${hFmt(t.apontado.total)} · espelho ${hFmt(t.pago!.total)}` }].map((x) => (
              <div key={x.l} title={x.tip} className="min-w-0">
                <p className={cn("truncate font-display text-3xl font-semibold tracking-tight tabular-nums", x.cls)}>{sign(x.v)}{num(Math.abs(x.v))}<span className="ml-0.5 text-sm font-medium">h</span></p>
                <p className="truncate text-xs text-muted-foreground">{x.l}</p>
              </div>))}
          </div>
          {/* Diferença por tipo de hora: barra para cima = espelho a mais, para baixo = apontado a mais. */}
          <div className="mt-auto">
            <div className="relative flex h-16 gap-3">
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
              {groups.map((g) => {
                const hgt = `${(Math.abs(g.d) / maxAbs) * 50}%`;
                const up = g.d >= 0;
                return (
                  <div key={g.label} className="relative flex-1" title={`${g.label}: apontado ${hFmt(g.a)} · espelho ${hFmt(g.p)} · diferença ${sign(g.d)}${hFmt(Math.abs(g.d))}`}>
                    <div className={cn("absolute inset-x-[22%] rounded-sm", up ? "bottom-1/2 bg-amber-500/80" : "top-1/2 bg-sky-500/80")} style={{ height: hgt }} />
                    <span className={cn("absolute inset-x-0 text-center text-[11px] font-semibold leading-none tabular-nums", up ? POS : NEG, Math.abs(g.d) < 0.5 && "text-muted-foreground")}
                      style={up ? { bottom: `calc(50% + ${hgt} + 2px)` } : { top: `calc(50% + ${hgt} + 2px)` }}>
                      {sign(g.d)}{hFmt(Math.abs(g.d))}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="mt-1 flex gap-3">{groups.map((g) => <span key={g.label} className="flex-1 truncate text-center text-[10px] text-muted-foreground">{g.label}</span>)}</div>
          </div>
          {!q.data?.hasDays && <p className="mt-0.5 truncate text-[10px] font-medium text-amber-600 dark:text-amber-400" title="O espelho deste ciclo foi importado sem a tabela dia a dia. Abra o Comparativo para reimportar.">Espelho sem os dias: abra o Comparativo para reimportar</p>}
        </>
      )}
    </OverviewCard>
  );
}
