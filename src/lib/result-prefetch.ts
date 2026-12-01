import type { QueryClient } from "@tanstack/react-query";
import type { ResultSharedInput } from "@/lib/results-engine";

/**
 * Cache da página Resultados (01/12): os dados comuns a todos os serviços (colaboradores, folgas, férias, regras…) ficam
 * guardados entre um serviço e outro; com o Financeiro aberto há pouco, reaproveita o "fin-shared" dele. Os números são
 * os mesmos (finance-data.test.ts compara as três leituras).
 */
export const RESULT_SHARED_KEY = ["result-shared-lite"] as const;
const SHARED_FRESH = 5 * 60_000;

export const workResultKey = (workId: string, workIds: string[]) => ["work-result", workId, workIds.join(","), "vt"] as const;

export function resultSharedPromise(qc: QueryClient): Promise<ResultSharedInput> {
  const fin = qc.getQueryState<ResultSharedInput>(["fin-shared"]);
  if (fin?.data && Date.now() - fin.dataUpdatedAt < SHARED_FRESH) return Promise.resolve(fin.data);
  return qc.fetchQuery({
    queryKey: RESULT_SHARED_KEY,
    staleTime: SHARED_FRESH,
    queryFn: async () => (await import("@/lib/results-engine")).loadResultSharedLite(),
  });
}

/** Lê o serviço com o cache comum (mesma chave da página, para abrir na hora). */
export async function loadWorkResult(qc: QueryClient, work: any, workIds: string[], canWrite: boolean) {
  const { loadWorkData } = await import("@/lib/results-engine");
  return loadWorkData(work, workIds, canWrite, resultSharedPromise(qc));
}

/** Pré-carrega o resultado de um serviço (mouse sobre o nome em Clientes › Serviços): código da página + dados. */
export function prefetchWorkResult(qc: QueryClient, work: { id: string; client_id?: string | null }, canWrite: boolean) {
  void import("@/components/resultado-page");
  void qc.prefetchQuery({ queryKey: workResultKey(work.id, [work.id]), staleTime: 60_000, queryFn: () => loadWorkResult(qc, work, [work.id], canWrite) });
}
