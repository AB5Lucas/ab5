import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { GatewayError, streamChatCompletion } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { fetchAll } from "./fetch-all";
import { addDays, atestadoFileName, atestadoFolder, cidDescription, fileRegistration, matchCollaborator, normCid, formatCid, syncMonths, uniqueName, validateMedicalDate } from "./medical-leaves";

const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const GW = "https://connector-gateway.lovable.dev";
const READABLE = /\.(jpe?g|png|pdf)$/i;
const enc = (s: string) => s.split("/").map(encodeURIComponent).join("/");
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
type Keys = { lovableKey: string; excelKey: string; onedriveKey?: string | undefined };
type SyncError = { file: string; error: string; suggested_name?: string };
export type MedicalSyncResult = { folder: string; processed: number; created: number; renamed: number; pending: number; errors: SyncError[] };
const aiSchema = z.object({ nome: z.string().nullish(), data_inicio: z.string().nullish(), dias: z.number().nullish(), is_hours: z.boolean().nullish(), cid: z.string().nullish(), descricao: z.string().nullish() });
const itemSchema = z.object({ id: z.string(), name: z.string(), file: z.unknown().optional(), webUrl: z.string().optional() });
type Item = z.infer<typeof itemSchema>;
class RefusalError extends Error {}
async function aiRead(bytes: Uint8Array, name: string, ym: string) {
  const mime = /\.pdf$/i.test(name) ? "application/pdf" : /\.png$/i.test(name) ? "image/png" : "image/jpeg";
  const prompt = `Leia este atestado médico/declaração. Pasta de ${ym.slice(5)}/${ym.slice(0,4)}; arquivo: ${JSON.stringify(name)}. A data inicial normalmente está neste mês ou no anterior. Não invente anos: considere a competência da pasta e o DD.MM do arquivo conferido pelo RH. Devolva SOMENTE JSON: {"nome":"paciente", "data_inicio":"AAAA-MM-DD", "dias":1, "is_hours":false, "cid":"códigos CID como escritos, ou SEM CID", "descricao":"diagnóstico/descrição exata em português, ou vazio"}. Para vários CIDs separe descrições por " / " na mesma ordem. Declaração de horas/comparecimento = dias 1, is_hours true. Campo ilegível = null.`;
  const stream = await streamChatCompletion({ model: "google/gemini-3.8-flash", response_format: { type: "json_object" }, messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${mime};base64,${toB64(bytes)}` } }] }] });
  let text = "";
  for await (const event of stream) {
    if (!("choices" in event)) continue;
    for (const choice of event.choices) {
      if (choice.delta.refusal || choice.finish_reason === "content_filter") throw new RefusalError("A IA recusou a leitura deste documento");
      if (choice.finish_reason === "error") throw new RefusalError("A leitura da IA foi interrompida; conferir antes de repetir");
      text += choice.delta.content ?? "";
    }
  }
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new RefusalError("IA sem resposta legível; conferir antes de repetir");
  return aiSchema.parse(JSON.parse(json));
}
async function listFolder(folder: string, k: Keys): Promise<Item[] | null> {
  const out: Item[] = []; let next: string | null = `${GW}/microsoft_excel${DRIVE}/root:/${enc(folder)}:/children?$top=999`;
  while (next) {
    const res = await fetch(next, { headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.excelKey } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Erro ao listar pasta (${res.status}): ${(await res.text()).slice(0,200)}`);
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
  const body = await res.text(); console.error(`OneDrive PATCH [${res.status}]: ${body.slice(0,300)}`);
  return res.status === 403 || /accessDenied/i.test(body) ? denied : `erro ${res.status} ao renomear: ${body.slice(0,200)} (nome sugerido: ${name})`;
}
const check = (result: { error: { message: string } | null }) => { if (result.error) throw new Error(result.error.message); };

/** Persiste os runs antes de devolver ao botão; o lease também cobre o job diário. */
export async function startMedicalLeaveSync(k: Keys, months = syncMonths(new Date())) {
  const token = crypto.randomUUID();
  const acquired = await db.rpc("medical_sync_acquire", { p_token: token }); check(acquired);
  if (!acquired.data) return { started: false, runIds: [] as string[], task: Promise.resolve([] as MedicalSyncResult[]) };
  try {
    const runs = await db.from("medical_leave_sync_runs").insert(months.map(ym => ({ folder: atestadoFolder(ym) }))).select("id, folder"); check(runs);
    const runIds = (runs.data ?? []).map(r => r.id);
    const task = processRuns(k, months, (runs.data ?? []).flatMap(r => r.folder ? [{ id:r.id, folder:r.folder }] : []), token);
    return { started: true, runIds, task };
  } catch (e) { await db.from("medical_leave_sync_state").update({ lease_until: null, lease_token: null }).eq("lease_token", token); throw e; }
}
export async function executeMedicalLeaveSync(k: Keys, months = syncMonths(new Date())) { return (await startMedicalLeaveSync(k, months)).task; }
async function processRuns(k: Keys, months: string[], runs: { id: string; folder: string }[], token: string): Promise<MedicalSyncResult[]> {
  const deadline = Date.now() + 100_000; let total = 0, stopped = false, rateLimits = 0;
  const results: MedicalSyncResult[] = [];
  try {
    const state = await db.from("medical_leave_sync_state").select("paused_reason").eq("id",true).single(); check(state);
    stopped = !!state.data?.paused_reason && !state.data.paused_reason.startsWith("RATE:");
    if (state.data?.paused_reason?.startsWith("RATE:")) check(await db.from("medical_leave_sync_state").update({paused_reason:null}).eq("lease_token",token));
    const [cids, collabs] = await Promise.all([
      fetchAll((a,b) => db.from("cid_codes").select("code,description").order("code").range(a,b)),
      fetchAll((a,b) => db.from("collaborators").select("id,full_name,social_name,registration_number,status").order("id").range(a,b)),
    ]);
    const cidMap = new Map(cids.map(c => [normCid(c.code),c.description]));
    for (const ym of months) {
      const run = runs.find(r => r.folder === atestadoFolder(ym)); if (!run) continue;
      const r: MedicalSyncResult = { folder: run.folder, processed: 0, created: 0, renamed: 0, pending: 0, errors: [] }; results.push(r);
      // Serialize snapshots to prevent slower writes from overwriting newer counters.
      let progress = Promise.resolve();
      const save = () => { const snapshot = { ...r, errors: JSON.parse(JSON.stringify(r.errors)) }; progress = progress.then(async () => { check(await db.from("medical_leave_sync_runs").update(snapshot).eq("id",run.id)); }); return progress; };
      try {
        const items = await listFolder(run.folder,k); if (!items) throw new Error("pasta do mês não encontrada");
        const files = items.filter(i => i.file && READABLE.test(i.name));
        const known = await fetchAll((a,b) => db.from("medical_leaves").select("drive_item_id").like("file_path",`${run.folder}/%`).order("id").range(a,b));
        const done = new Set(known.map(x => x.drive_item_id));
        const tracked = await fetchAll((a,b) => db.from("medical_leave_sync_files").select("*").eq("folder",run.folder).order("drive_item_id").range(a,b));
        const previous = new Map(tracked.map(x => [x.drive_item_id,x]));
        if (files.length) check(await db.from("medical_leave_sync_files").upsert(files.map(f => ({ drive_item_id:f.id,name:f.name,folder:run.folder })), { onConflict:"drive_item_id",ignoreDuplicates:true }));
        const alreadyDone = files.filter(f => done.has(f.id)).map(f => f.id);
        if (alreadyDone.length) check(await db.from("medical_leave_sync_files").update({status:"done"}).in("drive_item_id",alreadyDone));
        // Renomeação que falhou antes (sem permissão de gravação): tenta de novo; se já foi renomeado à mão, limpa o aviso.
        let renameDenied = false;
        for (const t of tracked.filter(t => t.status === "done" && t.suggested_name)) {
          const f = files.find(x => x.id === t.drive_item_id), target = t.suggested_name!;
          if (!f || renameDenied || Date.now() > deadline) continue;
          if (f.name !== target && items.some(i => i.id !== f.id && i.name.toLowerCase() === target.toLowerCase())) continue;
          const warn = f.name === target ? null : await rename(f.id, target, k);
          if (warn) { renameDenied = warn.includes("permissão de gravação"); continue; }
          if (f.name !== target) { r.renamed++; f.name = target; }
          check(await db.from("medical_leave_sync_files").update({ name: target, last_error: null, suggested_name: null, updated_at: new Date().toISOString() }).eq("drive_item_id", f.id));
          check(await db.from("medical_leaves").update({ file_path: `${run.folder}/${target}` }).eq("drive_item_id", f.id));
        }
        const queue = files.filter(f => !done.has(f.id) && previous.get(f.id)?.status !== "done");
        r.pending = queue.length; await save();
        const taken = new Set(items.map(i => i.name.toLowerCase())); let cursor = 0;
        await Promise.all(Array.from({ length:4 }, async () => {
          while (!stopped && Date.now()<deadline && total<20) {
            const f = queue[cursor++]; if (!f) return; total++;
            const claim = await db.rpc("medical_sync_claim", {p_id:f.id}); check(claim); if (!claim.data) continue;
            let succeeded = false, suggested: string | null = null, warning: string | null = null;
            try {
              let ai = previous.get(f.id)?.ai_raw ? aiSchema.parse(previous.get(f.id)?.ai_raw) : null;
              if (!ai) {
                const res = await fetch(`${GW}/microsoft_excel${DRIVE}/items/${encodeURIComponent(f.id)}/content`,{headers:{Authorization:`Bearer ${k.lovableKey}`,"X-Connection-Api-Key":k.excelKey}});
                if (!res.ok) throw new Error(`erro ${res.status} ao baixar: ${(await res.text()).slice(0,200)}`);
                check(await db.from("medical_leave_sync_files").update({needs_review:true,last_error:"Leitura de IA iniciada; se interrompida, conferir antes de repetir"}).eq("drive_item_id",f.id));
                ai = await aiRead(new Uint8Array(await res.arrayBuffer()),f.name,ym);
                check(await db.from("medical_leave_sync_files").update({ai_raw:ai,needs_review:false}).eq("drive_item_id",f.id));
              }
              const start = validateMedicalDate(ai.data_inicio,f.name,ym);
              const {match,reason} = matchCollaborator(ai.nome ?? "",collabs,fileRegistration(f.name),f.name);
              if (!match) throw new Error(`${reason} (lido: ${ai.nome ?? "—"})`);
              const isHours = !!ai.is_hours, days = Math.max(1,Math.round(Number(ai.dias)||1));
              const cid = formatCid(ai.cid), cidDesc = cidDescription(cid,cidMap,ai.descricao);
              const ext = f.name.match(/\.([^.]+)$/)?.[1] ?? "pdf";
              let name = f.name;
              const want = atestadoFileName(match.registration_number ?? "",match.full_name,start,isHours,ext);
              if (f.name !== want) {
                suggested = uniqueName(want,new Set([...taken].filter(n => n!==f.name.toLowerCase()))); taken.add(suggested.toLowerCase());
                warning = await rename(f.id,suggested,k);
                if (!warning) { r.renamed++; taken.delete(f.name.toLowerCase()); name = suggested; }
                else r.errors.push({file:f.name,error:warning,suggested_name:suggested});
              }
              const stored = await db.rpc("medical_sync_store", {p:{drive_item_id:f.id,file_path:`${run.folder}/${name}`,document_url:f.webUrl ?? null,ai_raw:ai,collaborator_id:match.id,start_date:start,end_date:addDays(start,isHours?0:days-1),cid,cid_description:cidDesc,notes:isHours?"Declaração/atestado de horas":null,warning,suggested_name:suggested}}); check(stored);
              if (stored.data) r.created++;
              succeeded = true; r.pending--;
            } catch (e) {
              const message = e instanceof Error ? e.message : String(e); warning = message; r.errors.push({file:f.name,error:message});
              if (e instanceof GatewayError || e instanceof RefusalError) {
                const unsafe = e instanceof RefusalError || (e instanceof GatewayError && (e.outcome === "unknown" || ["network_error","timeout","operation_failed","invalid_response","unknown"].includes(e.code)));
                if (unsafe) check(await db.from("medical_leave_sync_files").update({needs_review:true}).eq("drive_item_id",f.id));
                else check(await db.from("medical_leave_sync_files").update({needs_review:false}).eq("drive_item_id",f.id));
                if (e instanceof RefusalError || (e instanceof GatewayError && ([402,403].includes(e.httpStatus ?? 0) || e.code === "rate_limited" && ++rateLimits>=2))) {
                  stopped = true; check(await db.from("medical_leave_sync_state").update({paused_reason:e instanceof GatewayError && e.code === "rate_limited" ? `RATE: ${message}` : message}).eq("lease_token",token));
                }
                if (e instanceof GatewayError) console.error("Medical IA failure", {code:e.code,ids:e.ids,outcome:e.outcome});
              }
            } finally {
              r.processed++;
              check(await db.from("medical_leave_sync_files").update({status:succeeded?"done":"error",last_error:warning,suggested_name:suggested,updated_at:new Date().toISOString()}).eq("drive_item_id",f.id));
              await save();
            }
          }
        }));
        if (stopped) r.errors.push({file:"—",error:state.data?.paused_reason || "Sincronização pausada por recusa ou limite da IA; confira antes de retomar"});
        if (r.pending) r.errors.push({file:"—",error:`${r.pending} arquivos ficaram para a próxima execução`});
      } catch (e) { r.errors.push({file:"—",error:e instanceof Error?e.message:String(e)}); }
      finally { await progress.catch(e => console.error("Medical progress failed",e)); check(await db.from("medical_leave_sync_runs").update({...r,finished_at:new Date().toISOString()}).eq("id",run.id)); }
    }
  } finally {
    // Also close runs not reached because an initial read failed.
    for (const run of runs.filter(run => !results.some(r => r.folder === run.folder))) await db.from("medical_leave_sync_runs").update({finished_at:new Date().toISOString(),errors:[{file:"—",error:"Execução interrompida antes da leitura; tente novamente"}]}).eq("id",run.id);
    await db.from("medical_leave_sync_state").update({lease_until:null,lease_token:null}).eq("lease_token",token);
  }
  return results;
}
