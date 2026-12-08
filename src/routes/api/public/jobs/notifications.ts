import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Job de notificações (agendar a cada 10–15 min): prazos das SCs, envio por push/e-mail/WhatsApp, resumo diário e planilha SC TOTVS.
export const Route = createFileRoute("/api/public/jobs/notifications")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const origin = (process.env["APP_PUBLIC_URL"] ?? "").trim().replace(/\/+$/, "") || new URL(request.url).origin;
    const { runNotificationJob } = await import("@/lib/notifications.server");
    // SC do TOTVS: relê a planilha quando ela muda (script do PC) e marca COMPRADO pelo PDF do pedido; antes das
    // notificações para que os avisos gerados já saiam nesta rodada. Falha aqui não segura as notificações.
    let totvs: unknown = null;
    const lk = process.env["LOVABLE_API_KEY"], ek = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (lk && ek) {
      const { totvsJobTick } = await import("@/lib/totvs-sc.server");
      totvs = await totvsJobTick({ lovableKey: lk, excelKey: ek });
    }
    try {
      return Response.json({ ...(await runNotificationJob(origin)), totvs });
    } catch (e) {
      console.error("Notification job failed", e);
      return Response.json({ error: "Notification job failed" }, { status: 503 });
    }
  } } },
});
