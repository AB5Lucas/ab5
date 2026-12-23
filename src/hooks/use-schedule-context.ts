import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchScheduleBase, fetchScheduleDay, SCHEDULE_BASE_KEY, type ScheduleContext } from "@/lib/scheduling";

/**
 * Contexto da Programação em duas consultas:
 *  - cadastros (["schedule-ctx", "base"]): 10 leituras, as maiores, que não dependem do dia;
 *  - dados do dia (["schedule-ctx", data]): equipes base vigentes, ausências e feriado (5 leituras pequenas).
 * Trocar o dia baixa só as 5 do dia; antes baixava as 15. Os cadastros continuam na tela e são relidos em segundo plano
 * quando têm mais de 1 min (na troca de dia e ao voltar para a tela) ou quando alguém invalida ["schedule-ctx"].
 * As duas são consultas observadas de propósito: uma invalidação durante a leitura cancela e refaz (regra do React Query),
 * então o que aparece depois de uma gravação foi sempre lido depois dela.
 */
export function useScheduleContext(date: string) {
  const qc = useQueryClient();
  const base = useQuery({ queryKey: SCHEDULE_BASE_KEY, queryFn: fetchScheduleBase });
  const day = useQuery({ queryKey: ["schedule-ctx", date], queryFn: () => fetchScheduleDay(date) });
  useEffect(() => {
    void qc.prefetchQuery({ queryKey: SCHEDULE_BASE_KEY, queryFn: fetchScheduleBase, staleTime: 60_000 });
  }, [qc, date]);
  const data = useMemo<ScheduleContext | undefined>(
    () => (base.data && day.data ? { ...base.data, ...day.data } : undefined),
    [base.data, day.data],
  );
  return { data, isLoading: base.isLoading || day.isLoading, dataUpdatedAt: `${base.dataUpdatedAt}:${day.dataUpdatedAt}` };
}
