/**
 * Relatório de Obra pelo WhatsApp (28/12). Mensagem iniciada pela empresa só sai com texto de modelo aprovado pela Meta, então o
 * texto pedido pelo usuário vive em modelos próprios, cadastrados pelo servidor: com o PDF anexado (cabeçalho Documento) e com o link.
 * As cobranças de RDO (pendente e atrasado) seguem o mesmo estilo, com modelos próprios só de texto.
 * Ordem do envio do relatório: PDF anexado, se aprovado; senão o modelo com link, se aprovado; senão fica retido.
 * Nada disso sai pelo modelo geral ("solicitação de compra"), a pedido do usuário: sem modelo aprovado, o envio espera na fila.
 */
import { normalizeWhatsApp } from "./notifications";
import { metaText, sendWhatsApp, whatsappProvider, type SendResult } from "./notification-channels.server";

// Não são segredos (AGENTS.md, WhatsApp Meta, IDs).
const WABA = "1796883928273632", APP = "1145625925022658";
const env = (k: string) => (process.env[k] ?? "").trim();

export type ReportKind = "semanal" | "entrega";
/** what = "21/12 a 27/12" no semanal; nome do serviço na entrega. */
export type ReportMessage = { kind: ReportKind; name: string; client: string; what: string };
type Mode = "pdf" | "link";
export type TemplateStatus = Record<string, { status: string; reason?: string }>;

export const templateName = (kind: ReportKind, mode: Mode) => `ab5_relatorio_obra_${kind}_${mode}`;
/** Texto do modelo. O semanal sai às 8h ("Bom dia"); a entrega sai a qualquer hora ("Olá"). A Meta não aceita variável no fim. */
export function templateBody(kind: ReportKind, mode: Mode): string {
  const text = kind === "semanal"
    ? "Bom dia {{1}}!\n\nSegue o Relatório de Obra da {{2}} referente à semana de {{3}}."
    : "Olá {{1}}!\n\nSegue o Relatório de Obra da {{2}} referente à entrega do serviço {{3}}.";
  return `${text}\n\n${mode === "pdf" ? "O PDF está anexado a esta mensagem." : "Abrir o PDF: {{4}}\n\nO link vale por 7 dias."}`;
}
export const reportParams = (m: ReportMessage, url?: string) => [metaText(m.name, 60), metaText(m.client, 120), metaText(m.what, 200), ...(url ? [url] : [])];

export type RdoKind = "rdo_pendente" | "rdo_atrasado";
// Mudou o texto depois de enviado à Meta? Troque a versão: modelo já cadastrado não é alterado.
export const rdoTemplateName = (kind: RdoKind) => `ab5_${kind}_v2`;
export const rdoTemplateBody = (kind: RdoKind) => kind === "rdo_pendente"
  ? "Bom dia {{1}}!\n\nO RDO da {{2}} está pendente nos seguintes serviços com equipe escalada: {{3}}.\n\nPreencha no AB5 Hub, no menu Relatório Diário."
  : "Bom dia {{1}}!\n\nO RDO da {{2}} está atrasado nos seguintes serviços: {{3}}.\n\nAcompanhe no AB5 Hub, no menu Relatório Diário.";
/** Cliente do título ("RDO pendente: X") e serviços do corpo (uma linha cada, depois da linha de abertura); a Meta não aceita quebra de linha em variável. */
export function rdoParams(name: string, title: string, body: string): string[] {
  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
  return [metaText(name, 60), metaText(title.replace(/^[^:]*:\s*/, ""), 120), metaText((lines.length > 1 ? lines.slice(1) : lines).join("; "), 850)];
}

async function graph(path: string, init: RequestInit = {}, auth = "Bearer") {
  const res = await fetch(`https://graph.facebook.com/${env("WHATSAPP_GRAPH_VERSION") || "v23.0"}/${path}`, {
    ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `${auth} ${env("WHATSAPP_CLOUD_TOKEN")}` }, signal: AbortSignal.timeout(30000),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`meta ${res.status}: ${body.slice(0, 300)}`);
  return JSON.parse(body) as Record<string, any>;
}

/** Amostra exigida pela Meta no modelo com documento: um PDF fictício, sem dado de cliente. */
async function samplePdf(): Promise<string> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF(); doc.text("Relatorio de obra - exemplo", 20, 20);
  const pdf = doc.output("arraybuffer");
  const session = await graph(`${APP}/uploads?file_name=exemplo.pdf&file_type=application/pdf&file_length=${pdf.byteLength}`, { method: "POST" });
  return String((await graph(String(session["id"]), { method: "POST", headers: { file_offset: "0" }, body: pdf }, "OAuth"))["h"]);
}

/** Situação dos modelos de relatório e de RDO na Meta; cadastra os que ainda não existem. */
export async function hubTemplates(): Promise<TemplateStatus> {
  const found = await graph(`${WABA}/message_templates?fields=name,status,rejected_reason&limit=100`);
  const out: TemplateStatus = {};
  for (const t of found["data"] as { name: string; status: string; rejected_reason?: string }[]) out[t.name] = { status: t.status, ...(t.rejected_reason ? { reason: t.rejected_reason } : {}) };
  const create = async (name: string, text: string, sample: string[], pdf = false) => {
    if (out[name]) return;
    try {
      const made = await graph(`${WABA}/message_templates`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, language: "pt_BR", category: "UTILITY", components: [
          ...(pdf ? [{ type: "HEADER", format: "DOCUMENT", example: { header_handle: [await samplePdf()] } }] : []),
          { type: "BODY", text, example: { body_text: [sample] } },
        ] }),
      });
      out[name] = { status: String(made["status"] ?? "PENDING") };
    } catch (e) { out[name] = { status: "ERRO", reason: (e as Error).message }; }
  };
  await create(rdoTemplateName("rdo_pendente"), rdoTemplateBody("rdo_pendente"), ["Maria", "Cliente Exemplo", "Pintura do galpão (01/12, 02/12); Montagem de andaime (02/12)"]);
  await create(rdoTemplateName("rdo_atrasado"), rdoTemplateBody("rdo_atrasado"), ["Maria", "Cliente Exemplo", "Pintura do galpão: 3 dias úteis, desde 01/12"]);
  for (const kind of ["semanal", "entrega"] as const) for (const mode of ["link", "pdf"] as const)
    await create(templateName(kind, mode), templateBody(kind, mode), ["Maria", "Cliente Exemplo", kind === "semanal" ? "01/12 a 07/12" : "Pintura do galpão", ...(mode === "link" ? ["https://ab5.lovable.app/exemplo.pdf"] : [])], mode === "pdf");
  return out;
}

let ready = false;
/** Job de notificações: cadastra os modelos antes do primeiro envio, para a análise da Meta já começar. */
export async function ensureHubTemplates(): Promise<TemplateStatus | null> {
  if (ready || whatsappProvider() !== "meta") return null;
  const t = await hubTemplates();
  // Enquanto algum não foi aprovado, a situação sai na resposta do job (net._http_response), para acompanhar.
  const own = Object.fromEntries(Object.entries(t).filter(([k]) => k.startsWith("ab5_r")));
  ready = Object.values(own).every((x) => x.status === "APPROVED");
  return own;
}

/** Envio que espera a aprovação do modelo na Meta: volta para a fila sem gastar tentativa. */
export type HeldResult = SendResult | { status: "held"; error: string };
const held = (what: string, t?: { status: string; reason?: string }): HeldResult => ({ status: "held", error: `Aguardando a Meta aprovar o modelo ${what}: ${t?.status ?? "—"} ${t?.reason ?? ""}`.trim().slice(0, 400) });

/** Cobrança de RDO com o texto próprio; sem o modelo aprovado, espera. `plain` = provedor que não usa modelo. */
export async function sendRdoNotice(phone: string | null, kind: RdoKind, name: string, title: string, body: string, templates: () => Promise<TemplateStatus>, plain: () => Promise<SendResult>): Promise<HeldResult> {
  const to = normalizeWhatsApp(phone);
  if (!to || whatsappProvider() !== "meta") return plain();
  const t = await templates().then((all) => all[rdoTemplateName(kind)], (e: Error) => ({ status: "ERRO", reason: e.message }));
  if (t?.status !== "APPROVED") return held(rdoTemplateName(kind), t);
  try {
    await graph(`${encodeURIComponent(env("WHATSAPP_PHONE_NUMBER_ID"))}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: rdoTemplateName(kind), language: { code: "pt_BR" },
        components: [{ type: "body", parameters: rdoParams(name, title, body).map((text) => ({ type: "text", text })) }] } }),
    });
    return { status: "sent" };
  } catch (e) {
    return { status: "failed", error: (e as Error).message.slice(0, 400) };
  }
}

type ReportFile = { bytes: Blob; name: string; url: string };
export async function sendReportPdf(phone: string | null, title: string, body: string, msg: ReportMessage, file: ReportFile | null, templates: () => Promise<TemplateStatus>): Promise<HeldResult> {
  const to = normalizeWhatsApp(phone);
  if (!to) return { status: "skipped_no_target", error: "Usuário sem WhatsApp válido" };
  if (!file) return { status: "failed", error: "PDF do relatório não encontrado" };
  // Provedor sem modelo: texto livre com o link.
  if (whatsappProvider() !== "meta") return sendWhatsApp(phone, `*AB5 Hub* · ${title}\n${body}\nAbrir o PDF: ${file.url}`);
  const all: TemplateStatus = await templates().catch((e: Error) => ({ [templateName(msg.kind, "pdf")]: { status: "ERRO", reason: e.message } }));
  const pdf = all[templateName(msg.kind, "pdf")], link = all[templateName(msg.kind, "link")];
  const mode: Mode | null = pdf?.status === "APPROVED" ? "pdf" : link?.status === "APPROVED" ? "link" : null;
  // Fica no registro por que não foi com o PDF anexado (em análise, recusado e o motivo).
  const note = `Enviado com link; modelo com PDF na Meta: ${pdf?.status ?? "—"} ${pdf?.reason ?? ""}`.trim();
  if (!mode) return held(templateName(msg.kind, "link"), link ?? pdf);
  try {
    const phoneId = encodeURIComponent(env("WHATSAPP_PHONE_NUMBER_ID"));
    const components: unknown[] = [{ type: "body", parameters: reportParams(msg, mode === "link" ? file.url : undefined).map((text) => ({ type: "text", text })) }];
    if (mode === "pdf") {
      const form = new FormData();
      form.set("messaging_product", "whatsapp"); form.set("type", "application/pdf");
      form.set("file", new Blob([file.bytes], { type: "application/pdf" }), file.name);
      const media = await graph(`${phoneId}/media`, { method: "POST", body: form });
      components.unshift({ type: "header", parameters: [{ type: "document", document: { id: media["id"], filename: file.name } }] });
    }
    await graph(`${phoneId}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: templateName(msg.kind, mode), language: { code: "pt_BR" }, components } }),
    });
    return mode === "pdf" ? { status: "sent" } : { status: "sent", error: note.slice(0, 400) };
  } catch (e) {
    return { status: "failed", error: (e as Error).message.slice(0, 400) };
  }
}
