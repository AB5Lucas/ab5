/**
 * Relatório de obra pelo WhatsApp com o PDF anexado (28/12). Mensagem iniciada pela empresa só sai por modelo aprovado pela Meta,
 * e só um modelo com cabeçalho Documento leva arquivo: o servidor cadastra o modelo uma vez e espera a aprovação.
 * Nunca manda link no lugar do PDF (pedido do usuário).
 */
import { normalizeWhatsApp } from "./notifications";
import { metaText, whatsappProvider, type SendResult } from "./notification-channels.server";

// Não são segredos (AGENTS.md, WhatsApp Meta, IDs).
const WABA = "1796883928273632", APP = "1145625925022658", TEMPLATE = "ab5_relatorio_obra_pdf";
const env = (k: string) => (process.env[k] ?? "").trim();

async function graph(path: string, init: RequestInit = {}, auth = "Bearer") {
  const res = await fetch(`https://graph.facebook.com/${env("WHATSAPP_GRAPH_VERSION") || "v23.0"}/${path}`, {
    ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `${auth} ${env("WHATSAPP_CLOUD_TOKEN")}` }, signal: AbortSignal.timeout(30000),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`meta ${res.status}: ${body.slice(0, 300)}`);
  return JSON.parse(body) as Record<string, any>;
}

/** Situação do modelo na Meta; cadastra se ainda não existe. A amostra exigida pela Meta é um PDF fictício, sem dado de cliente. */
export async function pdfTemplateStatus(): Promise<{ status: string; reason?: string }> {
  const found = await graph(`${WABA}/message_templates?name=${TEMPLATE}&fields=name,status,rejected_reason`);
  const t = (found["data"] as { name: string; status: string; rejected_reason?: string }[]).find((x) => x.name === TEMPLATE);
  if (t) return { status: t.status, ...(t.rejected_reason ? { reason: t.rejected_reason } : {}) };
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF(); doc.text("Relatorio de obra - exemplo", 20, 20);
  const pdf = doc.output("arraybuffer");
  const session = await graph(`${APP}/uploads?file_name=exemplo.pdf&file_type=application/pdf&file_length=${pdf.byteLength}`, { method: "POST" });
  const sample = await graph(String(session["id"]), { method: "POST", headers: { file_offset: "0" }, body: pdf }, "OAuth");
  const made = await graph(`${WABA}/message_templates`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: TEMPLATE, language: "pt_BR", category: "UTILITY",
      components: [
        { type: "HEADER", format: "DOCUMENT", example: { header_handle: [sample["h"]] } },
        { type: "BODY", text: "O relatório de obra do AB5 Hub está pronto.\n\n*{{1}}*\n{{2}}\n\nO PDF está anexado a esta mensagem.",
          example: { body_text: [["Relatório semanal: Cliente Exemplo", "Semana de 01/12 a 07/12. Confira antes de enviar ao cliente."]] } },
      ],
    }),
  });
  return { status: String(made["status"] ?? "PENDING") };
}

export async function sendReportPdf(phone: string | null, title: string, body: string, file: { bytes: Blob; name: string } | null, template: () => Promise<{ status: string; reason?: string }>): Promise<SendResult> {
  if (whatsappProvider() !== "meta") return { status: "skipped_no_config", error: "PDF anexado só sai pela Meta Cloud API" };
  const to = normalizeWhatsApp(phone);
  if (!to) return { status: "skipped_no_target", error: "Usuário sem WhatsApp válido" };
  if (!file) return { status: "failed", error: "PDF do relatório não encontrado" };
  try {
    const t = await template();
    if (t.status === "PENDING" || t.status === "IN_APPEAL") return { status: "waiting", error: "Esperando a Meta aprovar o modelo com PDF" };
    if (t.status !== "APPROVED") return { status: "failed", error: `Modelo ${TEMPLATE} na Meta: ${t.status} ${t.reason ?? ""}`.trim() };
    const form = new FormData();
    form.set("messaging_product", "whatsapp"); form.set("type", "application/pdf");
    form.set("file", new Blob([file.bytes], { type: "application/pdf" }), file.name);
    const phoneId = encodeURIComponent(env("WHATSAPP_PHONE_NUMBER_ID"));
    const media = await graph(`${phoneId}/media`, { method: "POST", body: form });
    await graph(`${phoneId}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: TEMPLATE, language: { code: "pt_BR" }, components: [
        { type: "header", parameters: [{ type: "document", document: { id: media["id"], filename: file.name } }] },
        { type: "body", parameters: [metaText(title, 120), metaText(body, 500)].map((text) => ({ type: "text", text })) },
      ] } }),
    });
    return { status: "sent" };
  } catch (e) {
    return { status: "failed", error: (e as Error).message.slice(0, 400) };
  }
}
