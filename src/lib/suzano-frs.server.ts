/**
 * FRs da Suzano no servidor: entra no Portal EVA por HTTP (sem navegador), lê os apontamentos de serviço do fornecedor,
 * baixa o PDF de cada FR aprovada, guarda no bucket suzano-frs e põe o e-mail de faturamento na fila de envio
 * (pasta Faturamento/FR Suzano/enviar do servidordados; um fluxo do Power Automate envia pelo Outlook e move para enviados).
 * Segredos: SUZANO_PORTAL_USER / SUZANO_PORTAL_PASSWORD (ou SUZANO_USER / SUZANO_PASSWORD).
 */
import { todayBrasilia } from "./notifications";
import { buildFrsEmail, frsFileName, parseFrsPdfText, sendDateFor } from "./suzano-frs";

const PORTAL = "https://portaleva.suzano.com.br";
const SUBACCOUNT = "c0fa51ae-f0ef-4958-8e2c-82418fad2772";
const APP_FALLBACK = "/d4a26af7-0706-4941-b683-c57be84c5b96.eva-frontend-s4-app-router.evaserviceconfirmations4/~c3d2ed6c-a5f7-4849-86f3-a426c1ce0bac~/";
const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const SP_FOLDER = "Faturamento/FR Suzano";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const TIMEOUT = 30_000;

type Db = { from: (t: string) => any; rpc: (f: string, a: unknown) => PromiseLike<{ data: unknown; error: { message: string } | null }>; storage: any };
type Config = { active: boolean; to_emails: string[]; cc_emails: string[]; notify_user_ids: string[]; last_send_day: number; started_at: string };
type PortalRow = { id: string; title: string; poNumber: string; status: string; updatedAt: string; frsList: string; origin: string };
type FrsRef = { frsNumber: string; poItem: string; isReleased: string; isDeleted: string };

// ---------------------------------------------------------------- Sessão no portal (cookies por host, redirecionamentos manuais)

class Session {
  private jar = new Map<string, Map<string, string>>();
  app = APP_FALLBACK;
  private store(host: string, res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const p = c.split(";")[0]!; const i = p.indexOf("="); if (i < 1) continue;
      const dom = (c.match(/domain=([^;]+)/i) || [])[1]; const h = dom ? dom.replace(/^\./, "").toLowerCase() : host;
      if (!this.jar.has(h)) this.jar.set(h, new Map()); this.jar.get(h)!.set(p.slice(0, i).trim(), p.slice(i + 1));
    }
  }
  set(host: string, k: string, v: string) { if (!this.jar.has(host)) this.jar.set(host, new Map()); this.jar.get(host)!.set(k, v); }
  private cookies(host: string) {
    const out: string[] = [];
    for (const [h, m] of this.jar) if (host === h || host.endsWith("." + h)) for (const [k, v] of m) out.push(`${k}=${v}`);
    return out.join("; ");
  }
  /** GET/POST seguindo redirecionamentos (o fetch do Node perde os cookies entre domínios se seguir sozinho). */
  async go(url: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}): Promise<{ res: Response; url: string }> {
    let u = url; let opt = init;
    for (let i = 0; i < 20; i++) {
      const host = new URL(u).host;
      const res = await fetch(u, { method: opt.method ?? "GET", ...(opt.body === undefined ? {} : { body: opt.body }), redirect: "manual", signal: AbortSignal.timeout(TIMEOUT),
        headers: { ...(opt.headers ?? {}), cookie: this.cookies(host), "user-agent": UA } });
      this.store(host, res);
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) { await res.arrayBuffer().catch(() => undefined); u = new URL(loc, u).href; opt = {}; continue; }
      return { res, url: u };
    }
    throw new Error("O portal da Suzano entrou em redirecionamentos sem fim");
  }
}

const dec = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const inputs = (html: string) => [...html.matchAll(/<input[^>]*>/g)].map((m) => {
  const g = (a: string) => { const r = m[0].match(new RegExp(a + "=(?:\"([^\"]*)\"|'([^']*)')")); return r ? (r[1] ?? r[2] ?? "") : undefined; };
  return { type: g("type"), name: g("name"), value: g("value") };
});
const hidden = (html: string) => Object.fromEntries(inputs(html).filter((i) => i.type === "hidden" && i.name).map((i) => [i.name!, dec(i.value ?? "")]));
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const FORM = { "content-type": "application/x-www-form-urlencoded" };

/** Login: /site → XSUAA → IAS (e-mail, depois senha) → de volta ao portal. */
export async function openPortal(user: string, password: string): Promise<Session> {
  const s = new Session();
  let { res, url } = await s.go(`${PORTAL}/site`);
  let html = await res.text();
  const start = html.match(/location="([^"]+)"/); const sig = (html.match(/signature=([^;"]+)/) || [])[1];
  if (!start) throw new Error("O portal da Suzano não mandou para a tela de login");
  s.set("portaleva.suzano.com.br", "fragmentAfterLogin", ""); s.set("portaleva.suzano.com.br", "locationAfterLogin", encodeURIComponent("/site"));
  if (sig) s.set("portaleva.suzano.com.br", "signature", sig);
  ({ res, url } = await s.go(dec(start[1]!))); html = await res.text();
  const meta = html.match(/<meta name="redirect" content="([^"]+)"/);
  if (meta) { ({ res, url } = await s.go(dec(meta[1]!))); html = await res.text(); }
  if (!/j_username/.test(html)) throw new Error("A tela de login da Suzano mudou (sem campo de e-mail)");
  const ias = new URL(url).origin;
  ({ res, url } = await s.go(`${ias}/oauth2/authorize`, { method: "POST", headers: { ...FORM, origin: ias, referer: url }, body: form({ ...hidden(html), j_username: user }) }));
  html = await res.text();
  if (!/type="password"|type='password'/.test(html)) throw new Error("A Suzano não aceitou o e-mail do usuário do portal");
  ({ res, url } = await s.go(`${ias}/oauth2/authorize`, { method: "POST", headers: { ...FORM, origin: ias, referer: url }, body: form({ ...hidden(html), j_username: user, j_password: password }) }));
  html = await res.text();
  if (!url.startsWith(PORTAL)) throw new Error(/password|senha/i.test(html) ? "A Suzano não aceitou a senha do portal" : `Login da Suzano parou em ${new URL(url).host}`);
  await s.go(`${PORTAL}/site`).then((r) => r.res.arrayBuffer()).catch(() => undefined);
  // Endereço do aplicativo (muda a cada publicação da Suzano): pelo cache do launchpad, com o conhecido de reserva.
  try {
    const cb = await (await s.go(`${PORTAL}/comsapfdc/fdcCache_${SUBACCOUNT.replace(/-/g, "_")}/cachebusterTokens.json?subaccountId=${SUBACCOUNT}`)).res.json() as { $contexts?: Record<string, Record<string, string>> };
    for (const [ctx, apps] of Object.entries(cb.$contexts ?? {})) {
      const token = apps["eva.serviceconfirmations4"]; if (!token) continue;
      const info = await (await s.go(`${PORTAL}/comsapfdc/fdcCache_${SUBACCOUNT.replace(/-/g, "_")}/${token}/apps/${ctx}/eva.serviceconfirmations4/ui5AppInfo.json?subaccountId=${SUBACCOUNT}`)).res.json() as { url?: string };
      if (info.url) { s.app = info.url; break; }
    }
  } catch (e) { console.warn("Suzano: endereço do app pelo cache falhou, usando o conhecido", e instanceof Error ? e.message : e); }
  return s;
}

async function odata<T>(s: Session, path: string): Promise<T[]> {
  const { res } = await s.go(`${PORTAL}${s.app}xsodata/service-confirmation.xsodata/${path}`, { headers: { accept: "application/json" } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Portal da Suzano respondeu ${res.status} em ${path.split("?")[0]}`);
  let j: { d?: { results?: T[] } };
  try { j = JSON.parse(text); } catch { throw new Error("O portal da Suzano devolveu uma tela no lugar dos dados (sessão caiu?)"); }
  return j.d?.results ?? [];
}
export const listConfirmations = (s: Session) => odata<PortalRow>(s, "CV_CONFIRMATION_LIST?$top=500&$orderby=id%20desc&$format=json");
export const listFrs = (s: Session, id: string) => odata<FrsRef>(s, `CV_CONFIRMATION_LIST('${id}')/toFrsList?$format=json`);
export async function downloadFrs(s: Session, frs: string): Promise<Uint8Array> {
  const { res } = await s.go(`${PORTAL}${s.app}gateway-api-pu/ZVSFRS_SRV;o=PS4CLNT100/FRSFormSet(Number='${frs}')/$value`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!res.ok || buf[0] !== 0x25 || buf[1] !== 0x50) throw new Error(`A FR ${frs} não veio em PDF (${res.status})`);
  return buf;
}

/** Texto do PDF, uma linha por item (pdfjs legado, sem worker). */
export async function pdfText(data: Uint8Array): Promise<string> {
  // O build do servidor não leva o pdf.worker.mjs como arquivo; o pdfjs aceita o worker
  // carregado no próprio processo quando ele está em globalThis.pdfjsWorker.
  const g = globalThis as unknown as { pdfjsWorker?: unknown };
  if (!g.pdfjsWorker) g.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true, isEvalSupported: false }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent(); let line = "";
    for (const it of tc.items as { str?: string; hasEOL?: boolean }[]) { line += it.str ?? ""; if (it.hasEOL) { lines.push(line); line = ""; } }
    if (line) lines.push(line);
  }
  await doc.destroy().catch(() => undefined);
  return lines.join("\n");
}

// ---------------------------------------------------------------- SharePoint (fila do fluxo de e-mail)

function spConnections(): { name: string; key: string }[] {
  const lk = process.env["LOVABLE_API_KEY"]; if (!lk) return [];
  const list = [["microsoft_sharepoint", "MICROSOFT_SHAREPOINT_API_KEY"], ["microsoft_onedrive", "MICROSOFT_ONEDRIVE_API_KEY"], ["microsoft_excel", "MICROSOFT_EXCEL_API_KEY"]] as const;
  return list.flatMap(([name, env]) => (process.env[env] ? [{ name, key: process.env[env]! }] : []));
}
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
async function spCall(path: string, init: RequestInit): Promise<Response> {
  const conns = spConnections(); if (!conns.length) throw new Error("Conexão da Microsoft não configurada no projeto");
  let last: Response | null = null;
  for (const c of conns) {
    const res = await fetch(`https://connector-gateway.lovable.dev/${c.name}${DRIVE}/root:/${enc(path)}${init.method === "GET" ? "" : ":/content"}`, {
      ...init, headers: { Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`, "X-Connection-Api-Key": c.key, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status !== 401 && res.status !== 403) return res;
    last = res;
  }
  return last!;
}
export async function spUpload(path: string, bytes: Uint8Array, contentType: string) {
  const res = await spCall(path, { method: "PUT", body: bytes as unknown as BodyInit, headers: { "Content-Type": contentType } });
  if (!res.ok) throw new Error(`Não gravou ${path} no servidordados (${res.status}): ${(await res.text()).slice(0, 160)}`);
}
/** true se o arquivo ainda existe na pasta. */
export async function spExists(path: string): Promise<boolean> {
  const res = await spCall(path, { method: "GET" });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Não consultou ${path} no servidordados (${res.status})`);
  await res.arrayBuffer().catch(() => undefined);
  return true;
}

// ---------------------------------------------------------------- Rotina

const nowIso = () => new Date().toISOString();
const hourBrasilia = () => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date())) % 24;
/** "2026-12-11 09:07:39" (hora de Brasília no portal) → ISO. */
const portalIso = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? new Date(s.replace(" ", "T") + "-03:00").toISOString() : null);

async function notify(db: Db, users: string[], kind: string, title: string, body: string, dedupe: string, ref = "FRs Suzano") {
  for (const u of users) {
    await db.rpc("notify_user", { _user: u, _module: "financeiro", _kind: kind, _title: title, _body: body.slice(0, 300), _link: "/fechamentos/suzano", _ref: ref, _entity_type: "suzano_frs", _entity_id: null, _dedupe: `${dedupe}:${u}` });
  }
}

export type SuzanoFrsDetails = { novos: number; frs_novas: number; enfileirados: number; enviados: number; aguardando: number };
export type SuzanoFrsResult = { status: "ok" | "skipped" | "error"; message?: string; details?: SuzanoFrsDetails };

/** Conferência completa: lê o portal, baixa FRs novas, enfileira e-mails na janela e avisa os pendentes. */
/** O servidor corta cada chamada em ~30 s: login + lista levam ~10 s e cada FR (PDF) ~2,5 s. Passado o orçamento, a rodada
 *  guarda o que leu e chama a si mesma de novo (até CHAIN_MAX vezes) para as FRs que faltaram. */
const PDF_BUDGET_MS = 17_000;
const CHAIN_MAX = 8;
export async function executeSuzanoFrsSync(kind: "daily" | "manual", opts: { origin?: string | undefined; chain?: number | undefined } = {}): Promise<SuzanoFrsResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as Db;
  const details: SuzanoFrsDetails = { novos: 0, frs_novas: 0, enfileirados: 0, enviados: 0, aguardando: 0 };
  const t0 = Date.now();
  let runId: number | null = null;
  const finish = async (ok: boolean, message: string) => {
    if (runId) await db.from("suzano_frs_runs").update({ ok, message, details }).eq("id", runId);
    else await db.from("suzano_frs_runs").insert({ kind, ok, message, details });
  };
  try {
    const cfgRes = await db.from("suzano_frs_config").select("*").eq("id", 1).maybeSingle();
    if (cfgRes.error) throw new Error(cfgRes.error.message);
    const cfg = cfgRes.data as Config | null;
    if (!cfg) throw new Error("Configuração das FRs da Suzano não encontrada");
    if (!cfg.active && kind === "daily") return { status: "skipped", message: "rotina desligada" };
    const user = process.env["SUZANO_PORTAL_USER"] ?? process.env["SUZANO_USER"], password = process.env["SUZANO_PORTAL_PASSWORD"] ?? process.env["SUZANO_PASSWORD"];
    if (!user || !password) throw new Error("Falta cadastrar SUZANO_PORTAL_USER e SUZANO_PORTAL_PASSWORD nos segredos do servidor");
    const today = todayBrasilia();
    // Registrada já no início: cortada pelo tempo do servidor, fica visível como interrompida.
    const start = await db.from("suzano_frs_runs").insert({ kind, ok: false, message: "Interrompida antes do fim (tempo do servidor); continua na próxima conferência", details }).select("id").single();
    runId = (start.data as { id: number } | null)?.id ?? null;
    const s = await openPortal(user, password);
    const rows = await listConfirmations(s);
    const existing = await db.from("suzano_frs").select("confirmation_id, frs_number, pdf_path, email_status");
    if (existing.error) throw new Error(existing.error.message);
    const known = new Map<string, { frs_number: string | null; pdf_path: string | null; email_status: string }>((existing.data as any[]).map((r) => [r.confirmation_id, r]));
    const startedAt = Date.parse(cfg.started_at);
    let faltam = 0;
    for (const r of rows) {
      const old = known.get(r.id);
      const base = { confirmation_id: r.id, po_number: r.poNumber, title: r.title ?? "", portal_status: r.status, portal_updated_at: portalIso(r.updatedAt), checked_at: nowIso(), updated_at: nowIso() };
      if (!old) details.novos++;
      const patch: Record<string, unknown> = { ...base };
      if (r.status === "CONFIRMED" && !old?.pdf_path && Date.now() - t0 > PDF_BUDGET_MS) faltam++;
      else if (r.status === "CONFIRMED" && !old?.pdf_path) {
        const refs = (await listFrs(s, r.id)).filter((f) => f.isDeleted !== "X" && f.isReleased === "X");
        const ref = refs[0];
        if (ref) {
          const pdf = await downloadFrs(s, ref.frsNumber);
          const parsed = parseFrsPdfText(await pdfText(pdf));
          const path = `frs/${ref.frsNumber}.pdf`;
          const up = await db.storage.from("suzano-frs").upload(path, pdf, { contentType: "application/pdf", upsert: true });
          if (up.error) throw new Error(`Não guardou o PDF da FR ${ref.frsNumber}: ${up.error.message}`);
          const approvedAt = portalIso(r.updatedAt);
          const historic = approvedAt ? Date.parse(approvedAt) < startedAt : true;
          const when = sendDateFor(today, cfg.last_send_day);
          Object.assign(patch, { frs_number: ref.frsNumber, po_item: ref.poItem, description: parsed.description ?? r.title, amount: parsed.amount, payment_term: parsed.paymentTerm, pdf_path: path,
            approved_on: parsed.approvedOn, email_status: historic ? "historico" : when.now ? "enviar" : "aguardando_data", send_on: historic ? null : when.sendOn, error: null });
          if (!parsed.amount || !parsed.paymentTerm) Object.assign(patch, { email_status: "erro", error: `PDF da FR ${ref.frsNumber} sem ${!parsed.amount ? "valor" : "prazo"} legível` });
          details.frs_novas++;
        }
      }
      const up = await db.from("suzano_frs").upsert(patch, { onConflict: "confirmation_id" });
      if (up.error) throw new Error(up.error.message);
    }
    if (faltam > 0) {
      const chain = opts.chain ?? 0;
      const secret = process.env["LOVABLE_CRON_SECRET"];
      const again = chain < CHAIN_MAX && !!opts.origin && !!secret;
      await finish(true, `parcial: ${rows.length} apontamento(s), faltam ${faltam} FR(s)${again ? "; continua em seguida" : "; continua na próxima conferência"}`);
      if (again) {
        const r = await fetch(`${opts.origin}/api/public/jobs/billing-sync`, {
          method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "suzano-frs", chain: chain + 1 }), signal: AbortSignal.timeout(8000),
        }).catch((e: Error) => ({ ok: false, status: 0, statusText: e.message }));
        if (!r.ok) console.error("Suzano FRS: não conseguiu encadear a próxima rodada", r.status, r.statusText);
      }
      return { status: "ok", message: `faltam ${faltam} FR(s)`, details };
    }
    await dispatch(db, cfg, today, details);
    await finish(true, `${rows.length} apontamento(s) conferido(s)`);
    return { status: "ok", details };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("Suzano FRS sync failed", message);
    await finish(false, message);
    const cfg = (await db.from("suzano_frs_config").select("notify_user_ids").eq("id", 1).maybeSingle()).data as { notify_user_ids: string[] } | null;
    const prev = (await db.from("suzano_frs_runs").select("message").eq("ok", false).order("at", { ascending: false }).range(1, 1)).data as { message: string }[] | null;
    if (prev?.[0]?.message !== message) await notify(db, cfg?.notify_user_ids ?? [], "frs_erro", "Conferência das FRs da Suzano falhou", message, `suzano-frs:erro:${Date.now().toString(36)}`);
    return { status: "error", message };
  }
}

/** Fila de e-mails: libera os que chegaram no dia 1, grava os prontos na pasta do fluxo e confirma os que o fluxo já enviou. */
async function dispatch(db: Db, cfg: Config, today: string, details: SuzanoFrsDetails) {
  const due = await db.from("suzano_frs").update({ email_status: "enviar", updated_at: nowIso() }).eq("email_status", "aguardando_data").lte("send_on", today);
  if (due.error) throw new Error(due.error.message);
  const ready = await db.from("suzano_frs").select("*").eq("email_status", "enviar").not("pdf_path", "is", null);
  if (ready.error) throw new Error(ready.error.message);
  for (const r of ready.data as any[]) {
    try {
      const file = await db.storage.from("suzano-frs").download(r.pdf_path);
      if (file.error) throw new Error(file.error.message);
      const pdf = new Uint8Array(await file.data.arrayBuffer());
      const mail = buildFrsEmail({ frsNumber: r.frs_number, poNumber: r.po_number, amount: Number(r.amount), paymentTerm: r.payment_term, description: r.description ?? r.title, hour: hourBrasilia() });
      const name = frsFileName(r.frs_number);
      await spUpload(`${SP_FOLDER}/enviar/${name}`, pdf, "application/pdf");
      const job = { frs: r.frs_number, to: cfg.to_emails, cc: cfg.cc_emails, subject: mail.subject, bodyHtml: mail.html, bodyText: mail.text, attachment: name, createdAt: nowIso() };
      await spUpload(`${SP_FOLDER}/enviar/${r.frs_number}.json`, new TextEncoder().encode(JSON.stringify(job, null, 2)), "application/json");
      await db.from("suzano_frs").update({ email_status: "na_fila", queued_at: nowIso(), email_subject: mail.subject, email_text: mail.text, error: null, updated_at: nowIso() }).eq("confirmation_id", r.confirmation_id);
      details.enfileirados++;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await db.from("suzano_frs").update({ email_status: "erro", error: message, updated_at: nowIso() }).eq("confirmation_id", r.confirmation_id);
    }
  }
  const queued = await db.from("suzano_frs").select("confirmation_id, frs_number, queued_at").eq("email_status", "na_fila");
  if (queued.error) throw new Error(queued.error.message);
  for (const r of queued.data as any[]) {
    if (Date.now() - Date.parse(r.queued_at) < 90_000) continue;
    const still = await spExists(`${SP_FOLDER}/enviar/${r.frs_number}.json`).catch(() => true);
    if (!still) {
      await db.from("suzano_frs").update({ email_status: "enviado", sent_at: nowIso(), updated_at: nowIso() }).eq("confirmation_id", r.confirmation_id);
      details.enviados++;
      await notify(db, cfg.notify_user_ids, "frs_enviada", `E-mail da FR ${r.frs_number} enviado`, "Faturamento SUZANO FR " + r.frs_number, `suzano-frs:enviada:${r.frs_number}`, `FR ${r.frs_number}`);
    } else if (Date.now() - Date.parse(r.queued_at) > 24 * 3600_000) {
      await notify(db, cfg.notify_user_ids, "frs_fila", `FR ${r.frs_number} parada na fila de envio`, "O fluxo do Power Automate não enviou o e-mail em 24 h. Confira a pasta Faturamento/FR Suzano/enviar.", `suzano-frs:fila:${r.frs_number}:${today}`, `FR ${r.frs_number}`);
    }
  }
  const waiting = await db.from("suzano_frs").select("frs_number, send_on").eq("email_status", "aguardando_data");
  const n = (waiting.data as any[] | null)?.length ?? 0;
  details.aguardando = n;
  if (n) {
    const sendOn = (waiting.data as any[]).map((w) => w.send_on).sort()[0];
    await notify(db, cfg.notify_user_ids, "frs_pendente", `${n} FR${n > 1 ? "s" : ""} da Suzano aguardando o dia 1 para envio`,
      `A Suzano não fatura depois do dia ${cfg.last_send_day}. O${n > 1 ? "s" : ""} e-mail${n > 1 ? "s" : ""} já está${n > 1 ? "ão" : ""} pronto${n > 1 ? "s" : ""} e sa${n > 1 ? "em" : "i"} em ${sendOn.split("-").reverse().join("/")}: FR ${(waiting.data as any[]).map((w) => w.frs_number).join(", ")}.`,
      `suzano-frs:aguardando:${sendOn}:${n}`);
  }
}
