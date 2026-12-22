import { supabase } from "@/integrations/supabase/client";

/**
 * Leitura em lote no banco (migração 0365): finance_active_works, finance_shared_rows, finance_rows e closing_rows
 * devolvem numa ida as mesmas linhas que as telas liam em dezenas de blocos de 1.000. Se a função não responder
 * (erro, tempo esgotado, banco sem a migração), devolve null e quem chamou usa a leitura antiga, tabela por tabela.
 * Mudou coluna ou filtro da leitura antiga? Mude também na função do banco (e o contrário).
 */
export async function bulkRpc<T = any>(fn: "finance_active_works" | "finance_shared_rows" | "finance_rows" | "closing_rows", args: Record<string, unknown> = {}): Promise<T | null> {
  try {
    const { data, error } = await (supabase as any).rpc(fn, args);
    return error ? null : ((data ?? null) as T | null);
  } catch { return null; }
}
