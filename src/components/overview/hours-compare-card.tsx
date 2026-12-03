import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { OverviewCard } from "@/components/overview/charts";
import { compareTotals, FORA_LABELS, loadHoursCompare } from "@/lib/hours-compare";
import { cn } from "@/lib/utils";

const hFmt = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} h`;
const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");

/** Remuneração: horas apontadas (RDO; escalado sem RDO = 8 h) × horas pagas no espelho, no ciclo do filtro. Abre o Comparativo. */
export function HoursCompareCard({ month }: { month: string }) {
  // A aba Comparativo abre no mesmo ciclo do filtro de Remuneração.
  useEffect(() => { try { sessionStorage.setItem("comparativo-month", month); } catch { /* sem storage */ } }, [month]);
  const q = useQuery({ queryKey: ["hours-compare", month], staleTime: 60_000, placeholderData: keepPreviousData, queryFn: () => loadHoursCompare(month) });
  const t = q.data ? compareTotals(q.data.rows, q.data.hasMirror) : null;
  const groups = t ? ([
    { label: "Normais", a: t.apontado.normal, p: t.pago?.normal ?? null },
    { label: "HE 60%", a: t.apontado.he60, p: t.pago?.he60 ?? null },
    { label: "HE 100%", a: t.apontado.he100, p: t.pago?.he100 ?? null },
  ]) : [];
  const max = Math.max(1, ...groups.flatMap((g) => [g.a, g.p ?? 0]));
  const diff = t?.pago ? t.pago.total - t.apontado.total : null;
  return (
    <OverviewCard title="Apontado × espelho" to="/relatorios/comparativo" linkLabel="Abrir Comparativo"
      hint="Horas dos RDOs (escalado sem RDO conta a jornada) comparadas com as horas pagas no espelho de ponto do ciclo (normais, HE 60% e HE 100%). Ficam fora da diferença (em cinza): abonos, treinamento/quadros, feriado, fim de semana e motorista sem escala nem RDO. Dias soltos (dia útil com ponto sem escala nem RDO, em laranja) entram na diferença. Clique para ver por colaborador."
      className="min-h-0" bodyClassName={cn("flex min-h-0 flex-col", q.isPlaceholderData && "opacity-70")}>
      {!t ? <p className="text-xs text-muted-foreground">Calculando…</p> : (
        <>
          <div className="flex items-baseline gap-2">
            {diff !== null
              ? <><span className={cn("font-display text-3xl font-semibold tabular-nums", diff > 0 ? "text-amber-600 dark:text-amber-400" : "")}>{sign(diff)}{hFmt(Math.abs(diff))}</span><span className="text-xs text-muted-foreground">diferença RDO</span></>
              : <><span className="font-display text-3xl font-semibold tabular-nums">{hFmt(t.apontado.total)}</span><span className="text-xs text-muted-foreground">apontadas · sem espelho importado</span></>}
          </div>
          <div className="mt-auto flex h-12 items-end gap-3">
            {groups.map((g) => (
              <div key={g.label} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
                {g.p !== null && (() => { const dd = g.p - g.a; return (
                  <span title={`${g.label}: espelho − apontado`} className={cn("text-[10px] font-semibold leading-none tabular-nums", dd > 0.5 ? "text-amber-600 dark:text-amber-400" : dd < -0.5 ? "text-sky-600 dark:text-sky-400" : "text-muted-foreground")}>
                    {Math.abs(dd) < 0.5 ? "0 h" : `${sign(dd)}${hFmt(Math.abs(dd))}`}
                  </span>); })()}
                <div className="flex h-6 w-full items-end justify-center gap-1">
                  <div title={`${g.label} apontado: ${hFmt(g.a)}`} className="ov-grow w-1/3 rounded-t bg-foreground/35" style={{ height: `${(g.a / max) * 100}%` }} />
                  {g.p !== null && <div title={`${g.label} espelho: ${hFmt(g.p)}`} className="ov-grow w-1/3 rounded-t bg-foreground" style={{ height: `${(g.p / max) * 100}%`, animationDelay: "90ms" }} />}
                </div>
                <span className="truncate text-[10px] text-muted-foreground">{g.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-3 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-foreground/35" />Apontado {hFmt(t.apontado.total)}</span>
            {t.pago && <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-foreground" />Espelho {hFmt(t.pago.total)}</span>}
          </div>
          {t.pago && (q.data?.hasDays
            ? <div className="mt-1 grid grid-cols-3 gap-x-2 border-t pt-1 text-[10px] leading-tight">
                {FORA_LABELS.map((f) => (
                  <span key={f.key} title={`Fora da diferença. ${f.hint}`} className="flex min-w-0 justify-between gap-1 text-muted-foreground">
                    <span className="truncate">{f.label}</span><span className="tabular-nums">{hFmt(t.fora[f.key])}</span>
                  </span>))}
                <span title="Na diferença: ponto batido em dia útil sem escala nem RDO no HUB" className="flex min-w-0 justify-between gap-1 font-medium text-amber-600 dark:text-amber-400">
                  <span className="truncate">Dias soltos</span><span className="tabular-nums">{hFmt(t.soltos)}</span>
                </span>
              </div>
            :<p className="mt-0.5 truncate text-[10px] font-medium text-amber-600 dark:text-amber-400" title="O espelho deste ciclo foi importado sem a tabela dia a dia, então o ponto batido sem escala/RDO ainda está dentro da diferença. Abra o Comparativo para reimportar.">Espelho sem os dias: abra o Comparativo para reimportar</p>)}
        </>
      )}
    </OverviewCard>
  );
}
