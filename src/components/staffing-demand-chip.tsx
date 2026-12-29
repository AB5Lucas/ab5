import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { summarizeStaffing, type StaffingDemand } from "@/lib/staffing-demand";

/**
 * Etiqueta "Demanda escalados/pedidos" (work_staffing_demands) para o título de um quadro; clicar abre o detalhe
 * por função. Usada na Programação (quadro do cliente, vários serviços) e na aba Serviços (um serviço).
 */
export function StaffingDemandChip({ items }: { items: { workId: string; workName: string; demands: StaffingDemand[]; positionNames: (string | null)[] }[] }) {
  const sums = items
    .filter((i) => i.demands.length > 0)
    .map((i) => ({ ...i, sum: summarizeStaffing(i.demands, i.positionNames) }));
  if (!sums.length) return null;
  const total = sums.reduce((a, i) => a + i.sum.reduce((b, r) => b + r.total, 0), 0);
  const missing = sums.reduce((a, i) => a + i.sum.reduce((b, r) => b + r.missing, 0), 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          title="Demanda prevista: escalados / pedidos (clique para ver por função)"
          className={cn("shrink-0 rounded border border-border px-1 text-[10px] leading-4 tabular-nums hover:bg-accent", missing > 0 ? "text-destructive" : "text-success")}
        >
          Demanda {total - missing}/{total}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2 text-[11px]" onClick={(e) => e.stopPropagation()}>
        {sums.map(({ workId, workName, sum }) => {
          const hasNight = sum.some((r) => r.night > 0);
          return (
            <div key={workId} className="mb-1.5 last:mb-0">
              <p className="mb-0.5 font-medium">Demanda prevista · {workName}</p>
              <ul className="space-y-px">
                {sum.map((r) => (
                  <li key={r.role} className="flex items-center justify-between gap-2 tabular-nums">
                    <span className="text-muted-foreground">
                      {r.role}
                      {hasNight && <span className="ml-1 text-[10px]">(dia {r.day} · noite {r.night})</span>}
                    </span>
                    <span className={r.missing > 0 ? "text-destructive" : "text-foreground"}>{r.allocated}/{r.total}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
