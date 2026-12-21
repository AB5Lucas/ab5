import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { mirrorFolder, type MirrorKind } from "./timesheet-mirror";

/**
 * Comparativo (horas apontadas × espelho): PDFs agrupados do RH no OneDrive/SharePoint, lidos pelo conector do Excel.
 * listMirrorFiles devolve os PDFs das duas pastas do mês (efetivos e intermitentes) com o link de download do Graph;
 * o navegador baixa e lê o PDF (pdfjs). downloadMirrorFile é o plano B quando o link direto falha (base64 pelo servidor).
 */
const GW = "https://connector-gateway.lovable.dev/microsoft_excel";
const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const PAGE = "/relatorios/comparativo";
const KINDS: MirrorKind[] = ["efetivo", "intermitente"];

function keys() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const excelKey = process.env["MICROSOFT_EXCEL_API_KEY"];
  if (!lovableKey || !excelKey) throw new Error("Conexão do OneDrive indisponível");
  return { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": excelKey };
}
const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export type MirrorFile = { kind: MirrorKind; id: string; name: string; size: number; modified: string | null; downloadUrl: string | null };

export const listMirrorFiles = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { month: string }) => {
    if (!/^\d{4}-\d{2}$/.test(d?.month ?? "")) throw new Error("Mês inválido");
    return { month: d.month };
  })
  .handler(async ({ context, data }) => {
    const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: PAGE });
    if (!ok) throw new Error("Você não tem acesso ao Comparativo");
    const headers = keys();
    const files: MirrorFile[] = [];
    const missing: MirrorKind[] = [];
    for (const kind of KINDS) {
      const url = `${GW}${DRIVE}/root:/${encPath(mirrorFolder(data.month, kind))}:/children?$top=999`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      if (res.status === 404) { missing.push(kind); continue; }
      if (!res.ok) throw new Error(`OneDrive indisponível (${res.status}): ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json()) as { value?: any[] };
      for (const it of body.value ?? []) {
        if (!it?.file || !/\.pdf$/i.test(it.name ?? "")) continue;
        files.push({ kind, id: it.id, name: it.name, size: Number(it.size ?? 0), modified: it.lastModifiedDateTime ?? null, downloadUrl: it["@microsoft.graph.downloadUrl"] ?? null });
      }
    }
    return { files, missing };
  });

export const downloadMirrorFile = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => {
    if (!/^[A-Za-z0-9!_-]{8,80}$/.test(d?.id ?? "")) throw new Error("Arquivo inválido");
    return { id: d.id };
  })
  .handler(async ({ context, data }) => {
    const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: PAGE });
    if (!ok) throw new Error("Você não tem acesso ao Comparativo");
    const meta = await fetch(`${GW}${DRIVE}/items/${data.id}?$select=name,parentReference,file`, { headers: keys(), signal: AbortSignal.timeout(15000) });
    const m: any = meta.ok ? await meta.json() : null;
    if (!m?.file || !/\.pdf$/i.test(m.name ?? "") || !/Espelhos_agrupados/i.test(m.parentReference?.path ?? "")) throw new Error("Arquivo inválido");
    const res = await fetch(`${GW}${DRIVE}/items/${data.id}/content`, { headers: keys(), signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`Não foi possível baixar o espelho (${res.status})`);
    const u = new Uint8Array(await res.arrayBuffer());
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return { base64: btoa(s) };
  });
