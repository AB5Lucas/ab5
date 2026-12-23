import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: { rpc: (f: string, a: unknown) => PromiseLike<{ data: unknown }> }; userId: string };
async function assertOrders(context: Ctx) {
  const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/fechamentos/suzano" });
  if (!ok) throw new Error("Você não tem acesso a Pedidos");
}
const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as { from: (t: string) => any; storage: any };
const ID = (v: unknown) => { const s = String(v ?? "").trim(); if (!/^\d{10,20}$/.test(s)) throw new Error("Apontamento inválido"); return s; };

/** Pedidos › FRs Suzano › "Conferir agora": mesma leitura das 8h, na hora. */
export const syncSuzanoFrsNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertOrders(context as unknown as Ctx);
  const { executeSuzanoFrsSync } = await import("./suzano-frs.server");
  const origin = (process.env["APP_PUBLIC_URL"] ?? "").trim().replace(/\/+$/, "") || new URL(getRequest().url).origin;
  const res = await executeSuzanoFrsSync("manual", { origin });
  if (res.status === "error") throw new Error(res.message);
  return res.details ?? null;
});

/** Endereço temporário (2 min) do PDF da FR guardado no bucket. */
export const suzanoFrsPdfUrl = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => ({ id: ID(d?.id) }))
  .handler(async ({ context, data }) => {
    await assertOrders(context as unknown as Ctx);
    const db = await admin();
    const row = await db.from("suzano_frs").select("pdf_path").eq("confirmation_id", data.id).maybeSingle();
    if (!row.data?.pdf_path) throw new Error("Esta FR ainda não tem PDF");
    const url = await db.storage.from("suzano-frs").createSignedUrl(row.data.pdf_path, 120);
    if (url.error) throw new Error(url.error.message);
    return url.data.signedUrl as string;
  });

/** "Enviar agora" (fora da janela, por decisão de quem opera) ou "Já enviei" (marca como enviado sem passar pelo fluxo). */
export const setSuzanoFrsEmail = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; action: "enviar" | "enviado" | "refazer" }) => ({ id: ID(d?.id), action: (["enviar", "enviado", "refazer"] as const).find((a) => a === d?.action) ?? "enviado" }))
  .handler(async ({ context, data }) => {
    await assertOrders(context as unknown as Ctx);
    const db = await admin();
    const row = await db.from("suzano_frs").select("email_status, pdf_path").eq("confirmation_id", data.id).maybeSingle();
    if (!row.data) throw new Error("Apontamento não encontrado");
    const now = new Date().toISOString();
    const patch = data.action === "enviado" ? { email_status: "enviado", sent_at: now, error: null, updated_at: now }
      : data.action === "refazer" ? { email_status: "aguardando_fr", pdf_path: null, frs_number: null, amount: null, payment_term: null, send_on: null, queued_at: null, error: null, updated_at: now }
      : { email_status: "enviar", send_on: now.slice(0, 10), error: null, updated_at: now };
    if (data.action === "enviar" && !row.data.pdf_path) throw new Error("Esta FR ainda não tem PDF; faça a conferência primeiro");
    if (data.action === "enviar" && !["aguardando_data", "erro", "enviar"].includes(row.data.email_status)) throw new Error("Este e-mail não está aguardando envio");
    const up = await db.from("suzano_frs").update(patch).eq("confirmation_id", data.id);
    if (up.error) throw new Error(up.error.message);
    if (data.action === "enviar") {
      const { executeSuzanoFrsSync } = await import("./suzano-frs.server");
      const origin = (process.env["APP_PUBLIC_URL"] ?? "").trim().replace(/\/+$/, "") || new URL(getRequest().url).origin;
  const res = await executeSuzanoFrsSync("manual", { origin });
      if (res.status === "error") throw new Error(res.message);
    }
    return null;
  });

/** Destinatários e avisos. */
export const saveSuzanoFrsConfig = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { to: string[]; cc: string[]; notify: string[]; active: boolean }) => {
    const mails = (l: unknown) => [...new Set((Array.isArray(l) ? l : []).map((x) => String(x).trim().toLowerCase()).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))].slice(0, 20);
    const ids = (l: unknown) => [...new Set((Array.isArray(l) ? l : []).map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 30);
    return { to: mails(d?.to), cc: mails(d?.cc), notify: ids(d?.notify), active: d?.active !== false };
  })
  .handler(async ({ context, data }) => {
    await assertOrders(context as unknown as Ctx);
    if (!data.to.length) throw new Error("Informe ao menos um destinatário");
    const db = await admin();
    const up = await db.from("suzano_frs_config").update({ to_emails: data.to, cc_emails: data.cc, notify_user_ids: data.notify, active: data.active, updated_at: new Date().toISOString(), updated_by: (context as unknown as Ctx).userId }).eq("id", 1);
    if (up.error) throw new Error(up.error.message);
    return null;
  });
