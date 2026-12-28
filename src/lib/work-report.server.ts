/**
 * Relatórios de obra no servidor: leitura dos RDOs + texto da IA (usado também pela aba RDO › Relatórios) e a fila automática
 * (work_reports): resumo semanal na segunda e entrega quando a obra chega a 100%, com PDF guardado e aviso ao gestor.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import ab5Logo from "@/assets/ab5-logo.png.asset.json";
import { askClaude } from "./claude-ai.server";
import { buildReportDoc, jpegSize, maxPhotos, parseReportText, pickPhotos, reportFileName, reportPrompt, type ReportData, type ReportKind, type ReportText } from "./work-report";
import type { ReportPhoto } from "./rdo-report-pdf";

export type ReportParams = { kind: ReportKind; clientId: string; workId: string | null; from: string | null; to: string | null };
/** Não há o que relatar: não é falha e não adianta tentar de novo. */
export class NoRdoError extends Error {}

/** Lê os RDOs com o cliente recebido: na tela é a sessão do usuário (vale a RLS), na fila é o servidor. */
export async function readReport(sb: SupabaseClient<Database>, p: ReportParams): Promise<ReportData> {
  const { data: client, error: ce } = await sb.from("clients").select("name, city, manager_id").eq("id", p.clientId).single();
  if (ce) throw new Error(ce.message);
  let q = sb.from("rdos").select("id, number, report_date, activities, notes, work_id, works!inner(name, client_id, order_number, quote_number, manager_id)")
    .eq("works.client_id", p.clientId).order("report_date").order("number").limit(400);
  if (p.workId) q = q.eq("work_id", p.workId);
  if (p.kind === "semanal") q = q.gte("report_date", p.from!).lte("report_date", p.to!);
  const { data: rdos, error } = await q;
  if (error) throw new Error(error.message);
  if (!rdos?.length) throw new NoRdoError("Nenhum RDO nesse período");

  // Em blocos: a API devolve no máximo 1000 linhas por consulta.
  const ids = rdos.map((r) => r.id), team: { rdo_id: string; collaborator_id: string; worked_hours: number | null }[] = [], media: { rdo_id: string; storage_path: string }[] = [];
  for (let i = 0; i < ids.length; i += 15) {
    const part = ids.slice(i, i + 15);
    const [t, m] = await Promise.all([
      sb.from("rdo_workforce").select("rdo_id, collaborator_id, worked_hours").in("rdo_id", part).eq("present", true),
      sb.from("rdo_media").select("rdo_id, storage_path").in("rdo_id", part).eq("kind", "photo").order("created_at"),
    ]);
    if (t.error || m.error) throw new Error((t.error ?? m.error)!.message);
    team.push(...(t.data ?? [])); media.push(...(m.data ?? []));
  }
  const services = [...new Set(rdos.map((r) => r.works.name))];
  const first = rdos[0]!, last = rdos[rdos.length - 1]!, single = new Set(rdos.map((r) => r.work_id)).size === 1;
  const to = p.kind === "semanal" ? p.to! : last.report_date;
  const managerId = (single ? first.works.manager_id : null) ?? client.manager_id;
  const [prog, manager] = await Promise.all([
    single ? sb.from("work_progress").select("percent, month").eq("work_id", first.work_id).lte("month", p.kind === "semanal" ? to : "9999-12-31").order("month", { ascending: false }).limit(1).maybeSingle() : null,
    managerId ? sb.from("collaborators").select("full_name").eq("id", managerId).maybeSingle() : null,
  ]);
  const report: ReportData = {
    kind: p.kind, from: p.kind === "semanal" ? p.from! : first.report_date, to, client: client.name, city: client.city, services,
    order: single ? first.works.order_number : null, quote: single ? first.works.quote_number : null, manager: manager?.data?.full_name ?? null,
    progress: prog?.data ? { percent: Number(prog.data.percent), date: prog.data.month } : null,
    rdos: rdos.map((r) => {
      const people = team.filter((t) => t.rdo_id === r.id);
      return {
        id: r.id, number: r.number, date: r.report_date, service: r.works.name, activities: (r.activities ?? "").trim(), notes: (r.notes ?? "").trim(),
        people: people.map((p) => p.collaborator_id), hours: people.reduce((a, p) => a + Number(p.worked_hours ?? 0), 0),
        photos: media.filter((m) => m.rdo_id === r.id).map((m) => m.storage_path),
      };
    }),
  };
  if (!report.rdos.some((r) => r.activities || r.notes)) throw new NoRdoError("Os RDOs desse período não têm atividades nem observações preenchidas");
  return report;
}

export const writeReport = async (d: ReportData): Promise<ReportText> => parseReportText(await askClaude(reportPrompt(d), { effort: "low", timeoutMs: 110000 }));

const toBase64 = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
/** Foto original grande demais fica de fora: o servidor não reduz imagem e o PDF precisa caber no WhatsApp. */
const PHOTO_MAX = 4 * 1024 * 1024;

type WorkReportRow = { id: string; kind: string; client_id: string; work_id: string | null; period_from: string | null; period_to: string | null; attempts: number; data: ReportData | null; text: ReportText | null };

async function processOne(r: WorkReportRow, origin: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const save = async (patch: Record<string, unknown>) => {
    const { error } = await (supabaseAdmin as any).from("work_reports").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) throw new Error(error.message);
  };
  try {
    // O texto fica gravado: se as fotos ou o PDF falharem, a nova tentativa não paga a IA de novo.
    let { data, text } = r;
    if (!data || !text) {
      data = await readReport(supabaseAdmin, { kind: r.kind as ReportKind, clientId: r.client_id, workId: r.work_id, from: r.period_from, to: r.period_to });
      text = await writeReport(data);
      await save({ data: data as unknown as Json, text: text as unknown as Json });
    }
    const photos: ReportPhoto[] = [];
    for (const p of pickPhotos(data.rdos, text, maxPhotos(data.kind))) {
      const bucket = supabaseAdmin.storage.from("rdo-media");
      // Redução pelo próprio Storage quando o plano tem; senão, o arquivo original.
      let blob = (await bucket.download(p.path, { transform: { width: 1400, height: 1400, resize: "contain", quality: 75 } })).data;
      let bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null, size = bytes ? jpegSize(bytes) : null;
      if (!size) {
        blob = (await bucket.download(p.path)).data;
        bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null; size = bytes ? jpegSize(bytes) : null;
      }
      if (bytes && size && bytes.length <= PHOTO_MAX) photos.push({ caption: p.caption, data: `data:image/jpeg;base64,${toBase64(bytes)}`, ...size });
    }
    const logo = await fetch(new URL(ab5Logo.url, origin), { signal: AbortSignal.timeout(10000) })
      .then(async (x) => (x.ok && /png/.test(x.headers.get("content-type") ?? "") ? `data:image/png;base64,${toBase64(new Uint8Array(await x.arrayBuffer()))}` : null)).catch(() => null);
    const { buildReportPdf } = await import("./rdo-report-pdf");
    const pdf = buildReportPdf(buildReportDoc(data, text, photos, logo)).output("arraybuffer");
    const path = `${r.id}.pdf`;
    const up = await supabaseAdmin.storage.from("work-reports").upload(path, pdf, { contentType: "application/pdf", upsert: true });
    if (up.error) throw new Error(up.error.message);
    await save({ status: "pronto", file_path: path, file_name: reportFileName(data), error: null, locked_until: null });
    const { error } = await (supabaseAdmin as any).rpc("work_report_notify", { _report: r.id });
    if (error) console.error("work_report_notify", error);
    return "pronto";
  } catch (e) {
    const none = e instanceof NoRdoError, msg = (e as Error).message.slice(0, 500);
    if (!none) console.error("Work report failed", r.id, e);
    await save({ status: none ? "sem_rdo" : r.attempts >= 4 ? "erro" : "pendente", error: msg, locked_until: none ? null : new Date(Date.now() + r.attempts * 10 * 60_000).toISOString() });
    return none ? "sem_rdo" : "erro";
  }
}

/** Um relatório por chamada (cron a cada 3 min só quando há fila). */
export async function processWorkReports(origin: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("work_reports_claim");
  if (error) throw new Error(error.message);
  const row = (data as WorkReportRow[] | null)?.[0];
  return row ? { id: row.id, status: await processOne(row, origin) } : { status: "vazio" };
}

/** PDF guardado para o WhatsApp (arquivo e link de 7 dias), a partir do link do aviso (?relatorio=<id>). */
export async function workReportFile(link: string | null): Promise<{ bytes: Blob; name: string; url: string; about: { kind: "semanal" | "entrega"; client: string; what: string } } | null> {
  const id = /[?&]relatorio=([0-9a-f-]{36})/i.exec(link ?? "")?.[1];
  if (!id) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("work_reports").select("file_path, file_name, kind, period_from, period_to, clients(name), works(name)").eq("id", id).maybeSingle();
  if (!data?.file_path) return null;
  const name = data.file_name ?? "relatorio.pdf", bucket = supabaseAdmin.storage.from("work-reports");
  const [file, signed] = await Promise.all([bucket.download(data.file_path), bucket.createSignedUrl(data.file_path, 7 * 24 * 3600, { download: name })]);
  const day = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const about = { kind: data.kind, client: data.clients?.name ?? "obra", what: data.kind === "semanal" ? `${day(data.period_from)} a ${day(data.period_to)}` : data.works?.name ?? "concluído" };
  return file.data && signed.data ? { bytes: file.data, name, url: signed.data.signedUrl, about } : null;
}
