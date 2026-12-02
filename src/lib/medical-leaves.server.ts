// Sincronização da pasta de atestados do RH → medical_leaves (IA lê o atestado; arquivo é renomeado no padrão do RH).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { addDays, atestadoFileName, atestadoFolder, cidDescription, fileRegistration, matchCollaborator, normCid, syncMonths, uniqueName, type CollabLite } from "./medical-leaves";

const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const GW = "https://connector-gateway.lovable.dev";
const AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const AI_MODEL = "google/gemini-3.8-flash";
const READABLE = /\.(jpe?g|png|pdf)$/i;
const enc = (s: string) => s.split("/").map(encodeURIComponent).join("/");
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

type Keys = { lovableKey: string; excelKey: string; onedriveKey?: string | undefined };
type SyncError = { file: string; error: string };
export type MedicalSyncResult = { folder: string; processed: number; created: number; renamed: number; errors: SyncError[] };

const PROMPT = `Este arquivo é um atestado médico, atestado de horas ou declaração de comparecimento de um funcionário.
Devolva SOMENTE um JSON: {"nome": "nome completo do paciente", "data_inicio": "AAAA-MM-DD (data inicial do afastamento ou do atendimento)", "dias": número inteiro de dias de afastamento, "is_hours": true se for atestado de horas ou declaração de comparecimento (sem dias de afastamento), "cid": "código CID como escrito, ou SEM CID", "descricao": "descrição do CID/diagnóstico em português, ou vazio"}
Regras: atestado de horas/declaração de comparecimento = dias 1 e is_hours true. Use null em campo ilegível; nunca invente.`;

async function aiRead(bytes: Uint8Array, name: string, k: Keys) {
  const mime = /\.pdf$/i.test(name) ? "application/pdf" : /\.png$/i.test(name) ? "image/png" : "image/jpeg";
  const res = await fetch(AI_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${k.lovableKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: AI_MODEL, response_format: { type: "json_object" }, messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: `data:${mime};base64,${toB64(bytes)}` } }] }] }),
  });
  if (!res.ok) {
    if (res.status === 402) throw new Error("sem crédito de IA na Lovable");
    if (res.status === 429) throw new Error("limite de uso da IA, tente mais tarde");
    throw new Error(`IA (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  const data: any = await res.json();
  const text = String(data?.choices?.[0]?.message?.content ?? "");
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new Error("IA sem resposta legível");
  return JSON.parse(json) as { nome?: string | null; data_inicio?: string | null; dias?: number | null; is_hours?: boolean | null; cid?: string | null; descricao?: string | null };
}

async function listFolder(folder: string, k: Keys): Promise<any[] | null> {
  const out: any[] = [];
  let next: string | null = `${GW}/microsoft_excel${DRIVE}/root:/${enc(folder)}:/children?$top=999`;
  while (next) {
    const res = await fetch(next, { headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.excelKey } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Erro ao listar ${folder} (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const page: any = await res.json();
    out.push(...(page.value ?? []));
    const nl: string | undefined = page["@odata.nextLink"];
    next = nl ? nl.replace(/^https:\/\/graph\.microsoft\.com\/v1\.0/, `${GW}/microsoft_excel`) : null;
  }
  return out;
}

async function rename(itemId: string, name: string, k: Keys): Promise<string | null> {
  if (!k.onedriveKey) return "sem conexão de gravação (OneDrive)";
  const res = await fetch(`${GW}/microsoft_onedrive${DRIVE}/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH", body: JSON.stringify({ name }),
    headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.onedriveKey, "Content-Type": "application/json" },
  });
  if (res.ok) return null;
  const body = await res.text();
  console.error(`OneDrive PATCH [${res.status}]: ${body.slice(0, 300)}`);
  return res.status === 403 || /accessDenied/i.test(body) ? "sem permissão de gravação na pasta do RH" : `erro ${res.status} ao renomear`;
}

export async function executeMedicalLeaveSync(k: Keys, months = syncMonths(new Date())): Promise<MedicalSyncResult[]> {
  const db = supabaseAdmin as any;
  const [{ data: cids }, { data: people }] = await Promise.all([
    db.from("cid_codes").select("code, description").limit(5000),
    db.from("collaborators").select("id, full_name, social_name, registration_number, status").limit(5000),
  ]);
  const cidMap = new Map<string, string>((cids ?? []).map((c: any) => [normCid(c.code), c.description]));
  const collabs = (people ?? []) as CollabLite[];
  const results: MedicalSyncResult[] = [];
  for (const ym of months) {
    const folder = atestadoFolder(ym);
    const r: MedicalSyncResult = { folder, processed: 0, created: 0, renamed: 0, errors: [] };
    const { data: run } = await db.from("medical_leave_sync_runs").insert({ folder }).select("id").single();
    try {
      const items = await listFolder(folder, k);
      if (!items) r.errors.push({ file: "—", error: "pasta do mês não encontrada" });
      const files = (items ?? []).filter((i) => i.file && READABLE.test(i.name));
      const ids = files.map((f) => f.id);
      const { data: known } = ids.length ? await db.from("medical_leaves").select("drive_item_id").in("drive_item_id", ids) : { data: [] };
      const done = new Set((known ?? []).map((x: any) => x.drive_item_id));
      const taken = new Set((items ?? []).map((i) => String(i.name).toLowerCase()));
      for (const f of files) {
        if (done.has(f.id)) continue;
        r.processed++;
        try {
          const res = await fetch(`${GW}/microsoft_excel${DRIVE}/items/${encodeURIComponent(f.id)}/content`, { headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.excelKey } });
          if (!res.ok) throw new Error(`erro ${res.status} ao baixar`);
          const ai = await aiRead(new Uint8Array(await res.arrayBuffer()), f.name, k);
          const start = ai.data_inicio && /^\d{4}-\d{2}-\d{2}$/.test(ai.data_inicio) ? ai.data_inicio : null;
          if (!start) throw new Error("data do atestado não lida");
          const { match, reason } = matchCollaborator(ai.nome ?? "", collabs, fileRegistration(f.name));
          if (!match) throw new Error(`${reason} (lido: ${ai.nome ?? "—"})`);
          const isHours = !!ai.is_hours;
          const days = Math.max(1, Math.round(Number(ai.dias) || 1));
          const end = addDays(start, isHours ? 0 : days - 1);
          const cid = !ai.cid || /SEM\s*CID/i.test(ai.cid) ? "SEM CID" : ai.cid.toUpperCase().trim();
          const cidDesc = cid === "SEM CID" ? null : cidDescription(cid, cidMap) ?? (ai.descricao?.trim() || null);
          const ext = (f.name.match(/\.([^.]+)$/)?.[1] ?? "pdf").toLowerCase();
          let name = f.name as string;
          const want = atestadoFileName(match.registration_number ?? "", match.full_name, start, isHours, ext);
          if (f.name !== want) {
            const free = uniqueName(want, new Set([...taken].filter((n) => n !== String(f.name).toLowerCase())));
            const err = await rename(f.id, free, k);
            if (err) r.errors.push({ file: f.name, error: err });
            else { r.renamed++; taken.delete(String(f.name).toLowerCase()); taken.add(free.toLowerCase()); name = free; }
          }
          const filePath = `${folder}/${name}`;
          const { data: same } = await db.from("medical_leaves").select("id, cid, cid_description").eq("collaborator_id", match.id).eq("start_date", start).limit(1);
          if (same?.[0]) {
            const s = same[0];
            const { error } = await db.from("medical_leaves").update({ drive_item_id: f.id, file_path: filePath, document_url: f.webUrl ?? null, cid: s.cid || cid, cid_description: s.cid_description || cidDesc, ai_raw: ai }).eq("id", s.id);
            if (error) throw new Error(error.message);
          } else {
            const { error } = await db.from("medical_leaves").insert({ collaborator_id: match.id, start_date: start, end_date: end, cid, cid_description: cidDesc, source: "pasta", drive_item_id: f.id, file_path: filePath, document_url: f.webUrl ?? null, ai_raw: ai, notes: isHours ? "Declaração/atestado de horas" : null });
            if (error) throw new Error(error.message);
            r.created++;
          }
        } catch (e) {
          r.errors.push({ file: f.name, error: e instanceof Error ? e.message : String(e) });
        }
      }
    } catch (e) {
      r.errors.push({ file: "—", error: e instanceof Error ? e.message : String(e) });
    }
    if (run?.id) await db.from("medical_leave_sync_runs").update({ finished_at: new Date().toISOString(), processed: r.processed, created: r.created, renamed: r.renamed, errors: r.errors }).eq("id", run.id);
    results.push(r);
  }
  return results;
}
