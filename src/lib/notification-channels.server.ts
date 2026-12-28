/**
 * Canais de envio. Sem configuração (variáveis de ambiente) o canal NÃO simula envio: devolve skipped_no_config.
 * Variáveis (Lovable › Cloud › Secrets):
 *  - Push: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ex.: mailto:ti@empresa.com.br)
 *  - E-mail (Resend): RESEND_API_KEY, NOTIFY_EMAIL_FROM (ex.: "AB5 Hub <avisos@dominio-verificado.com.br>")
 *  - WhatsApp, um dos três:
 *      Z-API Omni (painel novo app.omni.z-api.io): ZAPI_OMNI_SECRET_KEY (Segurança › Credenciais da API, a Chave de API secreta,
 *        não a Public Key pk_…) e ZAPI_OMNI_CHANNEL_ID (canal WhatsApp conectado); POST /v1/channels/{id}/messages, Bearer
 *      Z-API: ZAPI_INSTANCE_ID, ZAPI_TOKEN e, se a conta exigir, ZAPI_CLIENT_TOKEN
 *      Meta Cloud API: WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_NUMBER_ID e WHATSAPP_TEMPLATE (modelo aprovado com 1 variável no corpo),
 *        opcional WHATSAPP_TEMPLATE_LANG (padrão pt_BR)
 */
import { normalizeWhatsApp } from "./notifications";
import type { VapidKeys } from "./web-push.server";

export type SendResult = { status: "sent" | "failed" | "skipped_no_config" | "skipped_no_target"; error?: string };

const env = (k: string) => (process.env[k] ?? "").trim() || null;

export function vapidKeys(): VapidKeys | null {
  const publicKey = env("VAPID_PUBLIC_KEY"), privateKey = env("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: env("VAPID_SUBJECT") ?? "mailto:nao-responda@ab5.com.br" };
}

/** A Meta não aceita quebra de linha, tabulação nem 4+ espaços seguidos em variável de modelo, nem variável vazia. */
const metaText = (t: string, max = 1000) => (t.replace(/\s*\n+\s*/g, " | ").replace(/[\t ]{2,}/g, " ").trim() || "—").slice(0, max);
function metaParams(text: string, params?: [string, string]): string[] {
  if ((env("WHATSAPP_TEMPLATE_PARAMS") ?? "1") === "2") {
    const [a, b] = params ?? ["", text];
    return [metaText(a, 120), metaText(b)];
  }
  return [metaText(text)];
}

export type WhatsAppProvider = "omni" | "zapi" | "meta" | null;
/**
 * Meta Cloud API primeiro (02/12): é a API oficial do próprio WhatsApp, sem intermediário e sem mensalidade (a Meta cobra
 * por mensagem de modelo); a Z-API deixou de enviar ("instance subscription is not active"). WHATSAPP_PROVIDER força um.
 */
export function whatsappProvider(): WhatsAppProvider {
  const meta = !!(env("WHATSAPP_CLOUD_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID") && env("WHATSAPP_TEMPLATE"));
  const omni = !!(env("ZAPI_OMNI_SECRET_KEY") && env("ZAPI_OMNI_CHANNEL_ID"));
  const zapi = !!(env("ZAPI_INSTANCE_ID") && env("ZAPI_TOKEN"));
  const forced = env("WHATSAPP_PROVIDER");
  if (forced === "meta" && meta) return "meta";
  if (forced === "omni" && omni) return "omni";
  if (forced === "zapi" && zapi) return "zapi";
  if (meta) return "meta";
  if (omni) return "omni";
  if (zapi) return "zapi";
  return null;
}

export function channelsConfigured() {
  return { push: !!vapidKeys(), email: !!outlookKeys() || !!(env("RESEND_API_KEY") && env("NOTIFY_EMAIL_FROM")), whatsapp: !!whatsappProvider() };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Outlook (Microsoft 365 da AB5) pelo conector Microsoft Outlook da Lovable: envia pela conta conectada, sem DNS nem serviço extra. */
function outlookKeys() {
  const lovable = env("LOVABLE_API_KEY"), outlook = env("MICROSOFT_OUTLOOK_API_KEY");
  return lovable && outlook ? { lovable, outlook } : null;
}

export async function sendEmail(to: string | null, n: { title: string; body: string | null; ref: string | null }, url: string | null): Promise<SendResult> {
  const key = env("RESEND_API_KEY"), from = env("NOTIFY_EMAIL_FROM"), ms = outlookKeys();
  if (!ms && (!key || !from)) return { status: "skipped_no_config", error: "E-mail não configurado (conector Microsoft Outlook ou RESEND_API_KEY/NOTIFY_EMAIL_FROM)" };
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { status: "skipped_no_target", error: "Usuário sem e-mail" };
  const subject = n.ref ? `${n.title} · ${n.ref}` : n.title;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
<p style="font-size:16px;font-weight:bold;margin:0 0 8px">${esc(n.title)}</p>
${n.ref ? `<p style="margin:0 0 4px;color:#555">${esc(n.ref)}</p>` : ""}
${n.body ? `<p style="margin:0 0 12px">${esc(n.body)}</p>` : ""}
${url ? `<p><a href="${esc(url)}" style="background:#111;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">Abrir no AB5 Hub</a></p>` : ""}
<p style="color:#888;font-size:12px;margin-top:16px">Para mudar os canais, abra Notificações › Preferências no AB5 Hub.</p></div>`;
  const text = [n.title, n.ref, n.body, url].filter(Boolean).join("\n");
  // 1º Outlook da empresa (conector Microsoft Outlook); a Resend só é usada se o conector não estiver ligado.
  if (ms) {
    try {
      const res = await fetch("https://connector-gateway.lovable.dev/microsoft_outlook/me/sendMail", {
        method: "POST",
        headers: { Authorization: `Bearer ${ms.lovable}`, "X-Connection-Api-Key": ms.outlook, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: false }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) return { status: "sent" };
      return { status: "failed", error: `Outlook ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}` };
    } catch (e) {
      return { status: "failed", error: `Outlook: ${(e as Error).message}` };
    }
  }
  if (!key || !from) return { status: "skipped_no_config", error: "RESEND_API_KEY/NOTIFY_EMAIL_FROM não configurados" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    if (res.ok) return { status: "sent" };
    return { status: "failed", error: `Resend ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}` };
  } catch (e) {
    return { status: "failed", error: `Resend: ${(e as Error).message}` };
  }
}

/**
 * params: campos do modelo da Meta quando WHATSAPP_TEMPLATE_PARAMS = "2" — {{1}} = nº da SC, {{2}} = o que aconteceu
 * (02/12: modelo só com a variável a Meta classifica como Marketing; com o nº da SC no texto fica Utilidade).
 */
export async function sendWhatsApp(phone: string | null, text: string, params?: [string, string], kind?: string, pdf?: { url: string; name: string } | null): Promise<SendResult> {
  // Modelo próprio do RDO (2 variáveis: {{1}} título, {{2}} lista); sem WHATSAPP_TEMPLATE_RDO usa o modelo geral.
  // Relatório de obra: WHATSAPP_TEMPLATE_PDF (cabeçalho Documento + as mesmas 2 variáveis) manda o PDF anexado; sem ele vai o link.
  const pdfTemplate = kind === "relatorio_obra" && pdf ? env("WHATSAPP_TEMPLATE_PDF") : null;
  const rdoTemplate = pdfTemplate ?? (/^(rdo_|relatorio_obra)/.test(kind ?? "") ? env("WHATSAPP_TEMPLATE_RDO") : null);
  // Meta é o provedor oficial desde 03/12: se alguma chave dela existe mas falta outra, avisa qual (não cai na Z-API desligada).
  const metaKeys = ["WHATSAPP_CLOUD_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_TEMPLATE"];
  const metaMissing = metaKeys.filter((k) => !env(k));
  if (metaMissing.length > 0 && metaMissing.length < metaKeys.length)
    return { status: "failed", error: `Meta WhatsApp: faltam os segredos ${metaMissing.join(", ")}` };
  const provider = whatsappProvider();
  if (!provider) return { status: "skipped_no_config", error: "Provedor de WhatsApp não configurado (Z-API Omni, Z-API ou Meta Cloud API)" };
  const to = normalizeWhatsApp(phone);
  if (!to) return { status: "skipped_no_target", error: "Usuário sem WhatsApp válido" };
  try {
    let res: Response;
    if (provider === "omni") {
      // Z-API Omni: recipient.identifier = DDI + DDD + número, sem "+" (developer.omni.z-api.io/en/messages/send-text).
      res = await fetch(`https://api.omni.z-api.io/v1/channels/${encodeURIComponent(env("ZAPI_OMNI_CHANNEL_ID")!)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env("ZAPI_OMNI_SECRET_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipient: { identifier: to.replace(/\D/g, "") }, content: { type: "TEXT", body: { message: text } } }),
      });
    } else if (provider === "zapi") {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const ct = env("ZAPI_CLIENT_TOKEN");
      if (ct) headers["Client-Token"] = ct;
      res = await fetch(`https://api.z-api.io/instances/${encodeURIComponent(env("ZAPI_INSTANCE_ID")!)}/token/${encodeURIComponent(env("ZAPI_TOKEN")!)}/send-text`, {
        method: "POST", headers, body: JSON.stringify({ phone: to, message: text }),
      });
    } else {
      // Meta: mensagem iniciada pela empresa só com modelo aprovado; o texto vai como a variável {{1}} do corpo.
      res = await fetch(`https://graph.facebook.com/${env("WHATSAPP_GRAPH_VERSION") ?? "v23.0"}/${encodeURIComponent(env("WHATSAPP_PHONE_NUMBER_ID")!)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env("WHATSAPP_CLOUD_TOKEN")}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp", to, type: "template",
          template: {
            name: rdoTemplate ?? env("WHATSAPP_TEMPLATE"), language: { code: env("WHATSAPP_TEMPLATE_LANG") ?? "pt_BR" },
            // A Meta não aceita quebra de linha em variável de modelo.
            components: [...(pdfTemplate && pdf ? [{ type: "header", parameters: [{ type: "document", document: { link: pdf.url, filename: pdf.name } }] }] : []), { type: "body", parameters: (rdoTemplate && params ? [metaText(params[0], 120), metaText(params[1])] : metaParams(text, params)).map((t) => ({ type: "text", text: t })) }],
          },
        }),
      });
    }
    if (res.ok) return { status: "sent" };
    return { status: "failed", error: `${provider} ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}` };
  } catch (e) {
    return { status: "failed", error: `${provider}: ${(e as Error).message}` };
  }
}
