// Banco de currículos: lê a raiz da pasta de currículos do RH, a IA extrai os dados e o arquivo é renomeado para "DD.MM.AAAA Nome.ext".
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { GatewayError, streamChatCompletion } from "@lovable.dev/ai-gateway";
import JSZip from "jszip";
import { z } from "zod";
import { fetchAll } from "./fetch-all";
import { normName } from "./medical-leaves";
import { CV_EXT, CV_FOLDER, CV_IGNORE, candidateFileName, canonicalFamily, familiesFrom, findCandidate, phonesOf, receivedDate, titleCase, type CandidateLite } from "./candidates";

const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const GW = "https://connector-gateway.lovable.dev";
const enc = (s: string) => s.split("/").map(encodeURIComponent).join("/");
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
type Keys = { lovableKey: string; excelKey: string; onedriveKey?: string | undefined };
type SyncError = { file: string; error: string; suggested_name?: string };
export type CandidateSyncResult = { processed: number; created: number; linked: number; renamed: number; pending: number; errors: SyncError[] };
const famSchema = z.object({ family: z.string(), score: z.number(), reason: z.string().nullish() });
const aiSchema = z.object({
  nome: z.string().nullish(), cidade: z.string().nullish(), sexo: z.string().nullish(), idade: z.number().nullish(), data_nascimento: z.string().nullish(),
  telefone_principal: z.string().nullish(), telefone_secundario: z.string().nullish(), email: z.string().nullish(),
  escolaridade: z.string().nullish(), cursos: z.array(z.string()).nullish(), cnh: z.string().nullish(),
  experiencias: z.array(z.object({ empresa: z.string().nullish(), cargo: z.string().nullish(), periodo: z.string().nullish() })).nullish(),
  resumo: z.string().nullish(), funcao_primaria: z.string().nullish(), funcao_secundaria: z.string().nullish(), familias: z.array(famSchema).nullish(),
});
type Ai = z.infer<typeof aiSchema>;
const itemSchema = z.object({ id: z.string(), name: z.string(), file: z.unknown().optional(), webUrl: z.string().optional(), createdDateTime: z.string().optional(), fileSystemInfo: z.object({ createdDateTime: z.string().optional(), lastModifiedDateTime: z.string().optional() }).optional() });
type Item = z.infer<typeof itemSchema>;
class RefusalError extends Error {}
const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };

async function docxText(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes); const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw new Error("DOCX sem texto legível");
  return xml.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, " ").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").slice(0, 40000);
}
async function aiRead(bytes: Uint8Array, name: string, families: string[]): Promise<Ai> {
  const prompt = `Leia este currículo (arquivo ${JSON.stringify(name)}). Famílias de função da empresa: ${families.join(" | ")}. Devolva SOMENTE JSON: {"nome":"nome completo","cidade":"","sexo":"M|F ou null se não estiver claro","idade":null,"data_nascimento":"AAAA-MM-DD ou null","telefone_principal":"","telefone_secundario":"","email":"","escolaridade":"","cursos":["cursos, NRs, certificações"],"cnh":"categoria ou null","experiencias":[{"empresa":"","cargo":"","periodo":""}],"resumo":"2 a 3 linhas","funcao_primaria":"família da lista","funcao_secundaria":"família da lista ou null","familias":[{"family":"família da lista","score":0-100,"reason":"justificativa curta"}]}. Use nas funções SOMENTE nomes exatos da lista; liste até 5 famílias compatíveis. Campo ausente = null.`;
  const content: ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] = [{ type: "text", text: prompt }];
  if (/\.docx$/i.test(name)) content.push({ type: "text", text: `Texto do currículo:\n${await docxText(bytes)}` });
  else { const mime = /\.pdf$/i.test(name) ? "application/pdf" : /\.png$/i.test(name) ? "image/png" : "image/jpeg"; content.push({ type: "image_url", image_url: { url: `data:${mime};base64,${toB64(bytes)}` } }); }
  const stream = await streamChatCompletion({ model: "google/gemini-3.8-flash", response_format: { type: "json_object" }, messages: [{ role: "user", content }] });
  let text = "";
  for await (const event of stream) {
    if (!("choices" in event)) continue;
    for (const ch of event.choices) {
      if (ch.delta.refusal || ch.finish_reason === "content_filter") throw new RefusalError("A IA recusou a leitura deste currículo");
      if (ch.finish_reason === "error") throw new RefusalError("A leitura da IA foi interrompida; conferir antes de repetir");
      text += ch.delta.content ?? "";
    }
  }
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new RefusalError("IA sem resposta legível; conferir antes de repetir");
  return aiSchema.parse(JSON.parse(json));
}
async function listRoot(k: Keys): Promise<Item[]> {
  const out: Item[] = []; let next: string | null = `${GW}/microsoft_excel${DRIVE}/root:/${enc(CV_FOLDER)}:/children?$top=999`;
  while (next) {
    const res = await fetch(next, { headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.excelKey } });
    if (!res.ok) throw new Error(`Erro ao listar a pasta de currículos (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const page = z.object({ value: z.array(itemSchema), "@odata.nextLink": z.string().optional() }).parse(await res.json());
    out.push(...page.value); const nl = page["@odata.nextLink"];
    if (nl && !nl.startsWith("https://graph.microsoft.com/v1.0/")) throw new Error("Paginação inválida do servidor de arquivos");
    next = nl ? nl.replace(/^https:\/\/graph\.microsoft\.com\/v1\.0/, `${GW}/microsoft_excel`) : null;
  }
  return out;
}
async function rename(id: string, name: string, k: Keys): Promise<string | null> {
  const denied = `a conexão Microsoft OneDrive do HUB não tem permissão de gravação na biblioteca do RH — arquivo não renomeado (nome sugerido: ${name})`;
  if (!k.onedriveKey) return denied;
  const res = await fetch(`${GW}/microsoft_onedrive${DRIVE}/items/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name }), headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.onedriveKey, "Content-Type": "application/json" } });
  if (res.ok) return null;
  const body = await res.text(); console.error(`OneDrive PATCH [${res.status}]: ${body.slice(0, 300)}`);
  return res.status === 403 || /accessDenied/i.test(body) ? denied : `erro ${res.status} ao renomear: ${body.slice(0, 200)} (nome sugerido: ${name})`;
}
const fileDate = (f: Item) => [f.fileSystemInfo?.createdDateTime, f.fileSystemInfo?.lastModifiedDateTime, f.createdDateTime].filter((x): x is string => !!x).sort()[0] ?? null;
const uniqueIn = (want: string, taken: Set<string>) => { if (!taken.has(want.toLowerCase())) return want; const dot = want.lastIndexOf("."); for (let i = 2; ; i++) { const n = `${want.slice(0, dot)} (${i})${want.slice(dot)}`; if (!taken.has(n.toLowerCase())) return n; } };

export async function startCandidateSync(k: Keys) {
  const token = crypto.randomUUID();
  const acq = await db.rpc("candidate_sync_acquire", { p_token: token }); check(acq);
  if (!acq.data) return { started: false, runId: null as string | null, task: Promise.resolve(null as CandidateSyncResult | null) };
  try {
    const run = await db.from("candidate_sync_runs").insert({}).select("id").single(); check(run);
    return { started: true, runId: run.data!.id, task: processRun(k, run.data!.id, token) };
  } catch (e) { await db.from("candidate_sync_state").update({ lease_until: null, lease_token: null }).eq("lease_token", token); throw e; }
}
export async function executeCandidateSync(k: Keys) { return (await startCandidateSync(k)).task; }
/** Arquivos ainda na fila (sem done/skipped e com menos de 3 tentativas). */
export async function candidatePendingCount() {
  const q = await db.from("candidate_sync_files").select("drive_item_id", { count: "exact", head: true }).not("status", "in", "(done,skipped)").lt("attempts", 3); check(q);
  return q.count ?? 0;
}
/** Lote seguinte da rotina da manhã: só roda com pendência e sem pausa da IA (o lease impede duas ao mesmo tempo). */
export async function continueCandidateSync(k: Keys) {
  const pending = await candidatePendingCount();
  if (!pending) return { started: false, pending, task: Promise.resolve(null) };
  const st = await db.from("candidate_sync_state").select("paused_reason").eq("id", true).single(); check(st);
  if (st.data?.paused_reason && !st.data.paused_reason.startsWith("RATE:")) return { started: false, pending, task: Promise.resolve(null) };
  const r = await startCandidateSync(k);
  return { started: r.started, pending, task: r.task };
}

async function processRun(k: Keys, runId: string, token: string): Promise<CandidateSyncResult> {
  const deadline = Date.now() + 100_000; let stopped = false, rateLimits = 0;
  const r: CandidateSyncResult = { processed: 0, created: 0, linked: 0, renamed: 0, pending: 0, errors: [] };
  let progress = Promise.resolve();
  const save = () => { const snap = { ...r, errors: JSON.parse(JSON.stringify(r.errors)) }; progress = progress.then(async () => { check(await db.from("candidate_sync_runs").update(snap).eq("id", runId)); }); return progress; };
  try {
    const state = await db.from("candidate_sync_state").select("paused_reason").eq("id", true).single(); check(state);
    stopped = !!state.data?.paused_reason && !state.data.paused_reason.startsWith("RATE:");
    if (state.data?.paused_reason?.startsWith("RATE:")) check(await db.from("candidate_sync_state").update({ paused_reason: null }).eq("lease_token", token));
    const [positions, cands, collabs] = await Promise.all([
      fetchAll((a, b) => db.from("positions").select("id,name").eq("active", true).order("id").range(a, b)),
      fetchAll((a, b) => db.from("candidates").select("id,nome,nome_norm,phones,email,data_recebimento,drive_item_id").order("id").range(a, b)),
      fetchAll((a, b) => db.from("collaborators").select("id,full_name,status").eq("status", "active").order("id").range(a, b)),
    ]);
    const families = familiesFrom(positions.map(p => p.name));
    const list: (CandidateLite & { drive_item_id: string | null })[] = cands.map(c => ({ ...c, phones: c.phones ?? [] }));
    const collabByName = new Map(collabs.map(c => [normName(c.full_name), c.id]));
    const items = await listRoot(k);
    const files = items.filter(i => i.file && CV_EXT.test(i.name) && !CV_IGNORE.test(i.name) && !/\.doc$/i.test(i.name));
    for (const f of items.filter(i => i.file && /\.doc$/i.test(i.name))) r.errors.push({ file: f.name, error: "formato .doc antigo não é lido; salvar como .docx ou PDF" });
    const done = new Set(list.map(c => c.drive_item_id).filter(Boolean));
    const tracked = await fetchAll((a, b) => db.from("candidate_sync_files").select("*").order("drive_item_id").range(a, b));
    const prev = new Map(tracked.map(x => [x.drive_item_id, x]));
    for (let i = 0; i < files.length; i += 500) check(await db.from("candidate_sync_files").upsert(files.slice(i, i + 500).map(f => ({ drive_item_id: f.id, name: f.name })), { onConflict: "drive_item_id", ignoreDuplicates: true }));
    // 3 tentativas no total: depois fica como erro e sai da fila (não prende o ciclo).
    const queue = files.filter(f => !done.has(f.id) && !["done", "skipped"].includes(prev.get(f.id)?.status ?? "") && (prev.get(f.id)?.attempts ?? 0) < 3);
    r.pending = queue.length; await save();
    const taken = new Set(items.map(i => i.name.toLowerCase())); let cursor = 0;
    await Promise.all(Array.from({ length: 5 }, async () => {
      while (!stopped && Date.now() < deadline) {
        const f = queue[cursor++]; if (!f) return;
        const claim = await db.rpc("candidate_sync_claim", { p_id: f.id }); check(claim); if (!claim.data) continue;
        let ok = false, suggested: string | null = null, warning: string | null = null, candId: string | null = null;
        try {
          const cached = prev.get(f.id)?.ai_raw;
          let ai = cached ? aiSchema.parse(cached) : null;
          if (!ai) {
            const res = await fetch(`${GW}/microsoft_excel${DRIVE}/items/${encodeURIComponent(f.id)}/content`, { headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.excelKey } });
            if (!res.ok) throw new Error(`erro ${res.status} ao baixar: ${(await res.text()).slice(0, 200)}`);
            ai = await aiRead(new Uint8Array(await res.arrayBuffer()), f.name, families);
            check(await db.from("candidate_sync_files").update({ ai_raw: ai }).eq("drive_item_id", f.id));
          }
          const nome = titleCase(ai.nome ?? "");
          if (nome.split(" ").length < 2) throw new Error("nome do candidato não lido");
          const { date } = receivedDate(f.name, fileDate(f));
          const ext = f.name.match(/\.([^.]+)$/)?.[1] ?? "pdf";
          let name = f.name;
          if (date) {
            const want = candidateFileName(date, nome, ext);
            // já no padrão (DD.MM.AAAA Nome.ext): mantém a grafia do RH
            if (want !== f.name && !/^\d{2}\.\d{2}\.\d{4} \S.+\.[a-z0-9]+$/i.test(f.name)) {
              suggested = uniqueIn(want, new Set([...taken].filter(n => n !== f.name.toLowerCase()))); taken.add(suggested.toLowerCase());
              warning = await rename(f.id, suggested, k);
              if (!warning) { r.renamed++; taken.delete(f.name.toLowerCase()); name = suggested; }
              else r.errors.push({ file: f.name, error: warning, suggested_name: suggested });
            }
          }
          const phones = phonesOf(ai.telefone_principal, ai.telefone_secundario);
          const fams = (ai.familias ?? []).flatMap(x => { const fam = canonicalFamily(x.family, families); return fam ? [{ family: fam, score: Math.max(0, Math.min(100, Math.round(x.score))), reason: x.reason ?? undefined }] : []; });
          const fileData = {
            file_name: name, drive_item_id: f.id, file_url: f.webUrl ?? null, suggested_name: warning ? suggested : null, ai_raw: ai,
            ai: { escolaridade: ai.escolaridade ?? null, cursos: ai.cursos ?? [], cnh: ai.cnh ?? null, experiencias: ai.experiencias ?? [], resumo: ai.resumo ?? null },
            familias: fams, familia_primaria: canonicalFamily(ai.funcao_primaria, families), familia_secundaria: canonicalFamily(ai.funcao_secundaria, families), updated_at: new Date().toISOString(),
          };
          const fill = {
            nome, nome_norm: normName(nome), cidade: ai.cidade || null, sexo: ai.sexo === "M" || ai.sexo === "F" ? ai.sexo : null,
            idade: ai.idade ? Math.round(ai.idade) : null, data_nascimento: /^\d{4}-\d{2}-\d{2}$/.test(ai.data_nascimento ?? "") ? (ai.data_nascimento ?? null) : null,
            contato_principal: ai.telefone_principal || null, contato_secundario: ai.telefone_secundario || null, email: ai.email?.toLowerCase() || null,
            funcao_primaria: fileData.familia_primaria, funcao_secundaria: fileData.familia_secundaria, data_recebimento: date,
          };
          const existing = findCandidate(nome, phones, fill.email, list);
          if (existing) {
            const cur = await db.from("candidates").select("*").eq("id", existing.id).single(); check(cur);
            const c = cur.data!;
            // currículo mais recente atualiza; campos vazios são completados
            const newer = !c.data_recebimento || (date ?? "") >= c.data_recebimento;
            const patch: Record<string, unknown> = { ...fileData, phones: [...new Set([...(c.phones ?? []), ...phones])] };
            for (const [key, v] of Object.entries(fill)) if (v != null && (newer || (c as Record<string, unknown>)[key] == null) && key !== "nome" && key !== "nome_norm") patch[key] = v;
            if (c.drive_item_id && c.drive_item_id !== f.id && !newer) { /* arquivo antigo: só anota */ patch["drive_item_id"] = c.drive_item_id; patch["file_name"] = c.file_name; patch["file_url"] = c.file_url; }
            check(await db.from("candidates").update(patch as Database["public"]["Tables"]["candidates"]["Update"]).eq("id", c.id));
            candId = c.id; r.linked++;
          } else {
            const ins = await db.from("candidates").insert({ ...fill, ...fileData, phones, origem: "pasta", data_cadastro: date, collaborator_id: collabByName.get(normName(nome)) ?? null }).select("id").single(); check(ins);
            candId = ins.data!.id; r.created++;
            list.push({ id: candId, nome, nome_norm: normName(nome), phones, email: fill.email, data_recebimento: date, drive_item_id: f.id });
          }
          ok = true; r.pending--;
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e); warning = message; r.errors.push({ file: f.name, error: message });
          if (e instanceof RefusalError || (e instanceof GatewayError && ([402, 403].includes(e.httpStatus ?? 0) || (e.code === "rate_limited" && ++rateLimits >= 2)))) {
            stopped = true; check(await db.from("candidate_sync_state").update({ paused_reason: e instanceof GatewayError && e.code === "rate_limited" ? `RATE: ${message}` : message }).eq("lease_token", token));
          }
          if (e instanceof GatewayError) console.error("Candidate IA failure", { code: e.code, ids: e.ids, outcome: e.outcome });
        } finally {
          r.processed++;
          check(await db.from("candidate_sync_files").update({ status: ok ? "done" : "error", last_error: warning, suggested_name: suggested, candidate_id: candId, updated_at: new Date().toISOString() }).eq("drive_item_id", f.id));
          await save();
        }
      }
    }));
    if (stopped) r.errors.push({ file: "—", error: "Sincronização pausada por recusa ou limite da IA; confira antes de retomar" });
    if (r.pending) r.errors.push({ file: "—", error: `${r.pending} arquivos ficaram para a próxima execução` });
  } catch (e) { r.errors.push({ file: "—", error: e instanceof Error ? e.message : String(e) }); }
  finally {
    await progress.catch(e => console.error("Candidate progress failed", e));
    await db.from("candidate_sync_runs").update({ ...r, finished_at: new Date().toISOString() }).eq("id", runId);
    await db.from("candidate_sync_state").update({ lease_until: null, lease_token: null }).eq("lease_token", token);
  }
  return r;
}
