import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

function credentials() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do OneDrive indisponível");
  return { lovableKey, excelKey };
}

async function requireActive(supabase: any) {
  const { data, error } = await supabase.rpc("is_active_user");
  if (error || !data) throw new Error("Usuário sem acesso");
}

/** Situação da planilha SC TOTVS: última leitura, script do PC e quando o arquivo foi gravado no OneDrive. */
export const totvsSyncStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireActive(context.supabase);
    const { data: state } = await (context.supabase as any).from("totvs_sync_state").select("*").eq("id", 1).maybeSingle();
    const { totvsFileInfo } = await import("./totvs-sc.server");
    const info = await totvsFileInfo(credentials());
    return { state: state ?? null, fileModifiedAt: info?.modified ?? null };
  });

/** Lê a planilha agora (botão Sincronizar e busca do nº da SC na criação). */
export const totvsSyncNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { onlyIfChanged?: boolean } | undefined) => ({ onlyIfChanged: !!d?.onlyIfChanged }))
  .handler(async ({ data, context }) => {
    await requireActive(context.supabase);
    // Só quem usa Compras (Solicitações ou Comprador) lê a planilha e aplica nas SCs.
    const [a, b] = await Promise.all([
      context.supabase.rpc("can_access_page_strict", { _path: "/compras/solicitacoes" }),
      context.supabase.rpc("can_access_page_strict", { _path: "/compras/comprador" }),
    ]);
    if (!a.data && !b.data) throw new Error("Você não tem acesso a Compras");
    const { executeTotvsSync } = await import("./totvs-sc.server");
    return executeTotvsSync(credentials(), { onlyIfChanged: data.onlyIfChanged });
  });
