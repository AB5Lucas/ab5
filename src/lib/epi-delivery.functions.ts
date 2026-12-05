import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  EPI_TERM_TEXT, EPI_TERM_VERSION, FACE_MATCH_MAX, FACE_SESSION_MAX, canonicalJson, caExpired, faceDistance, isDescriptor,
  maskCpf, meanDescriptor, nextReplacement, sessionSpread, shortName, worstDistance,
} from "./epi-delivery";

/** Captura feita no aparelho: quadros da prova de vida, descritores faciais, assinatura desenhada. */
export type EpiCapture = {
  frames: string[];            // data URL JPEG (um por desafio)
  descriptors: number[][];     // 128 números por quadro
  signature: string;           // data URL PNG
  liveness: { challenges: string[]; started_at: string; finished_at: string; device?: string };
  geo?: { lat: number; lon: number; accuracy?: number } | null;
};
type ItemIn = { item_id: string; quantity: number };
type DeliveryIn = { collaboratorId: string; clientId: string; workId?: string | null; warehouseId?: string | null; kind: "entrega" | "devolucao"; reason: string; notes?: string; items: ItemIn[] };

const LINK_HOURS = 72;
const MAX_IMG = 400_000; // bytes por imagem (o cliente comprime)

async function admin() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any; }

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const randomCode = (n = 10) => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; const r = crypto.getRandomValues(new Uint8Array(n)); return [...r].map((x) => a[x % a.length]).join(""); };
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function requestMeta() {
  const { getRequest } = await import("@tanstack/react-start/server");
  const h = getRequest()?.headers;
  const ip = h?.get("cf-connecting-ip") || h?.get("x-real-ip") || h?.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  return { ip, user_agent: h?.get("user-agent")?.slice(0, 400) ?? null };
}

function dataUrlBytes(u: string, mime: "image/jpeg" | "image/png"): Uint8Array {
  const m = /^data:([^;]+);base64,(.+)$/.exec(u ?? "");
  if (!m || m[1] !== mime) throw new Error("Imagem da assinatura inválida");
  const bytes = Uint8Array.from(atob(m[2]!), (c) => c.charCodeAt(0));
  if (bytes.length < 500 || bytes.length > MAX_IMG) throw new Error("Imagem da assinatura com tamanho inválido");
  return bytes;
}

/** Confere a captura (formato, prova de vida, mesma pessoa em todos os quadros). */
function checkCapture(c: EpiCapture, withFace: boolean) {
  if (!c || typeof c.signature !== "string") throw new Error("Assinatura ausente");
  if (!withFace) return;
  if (!Array.isArray(c.frames) || c.frames.length < 3 || c.frames.length > 6 || c.frames.length !== c.descriptors?.length) throw new Error("Prova de vida incompleta");
  if (!c.descriptors.every(isDescriptor)) throw new Error("Reconhecimento facial inválido");
  if (!Array.isArray(c.liveness?.challenges) || c.liveness.challenges.length < 2) throw new Error("Prova de vida incompleta");
  if (sessionSpread(c.descriptors) > FACE_SESSION_MAX) throw new Error("Os quadros da prova de vida não são da mesma pessoa");
}

async function storeEvidence(db: any, prefix: string, c: EpiCapture, withFace: boolean) {
  const files: { kind: string; path: string; sha256: string }[] = [];
  const put = async (kind: string, name: string, bytes: Uint8Array, type: string) => {
    const path = `${prefix}/${name}`;
    const { error } = await db.storage.from("epi-evidence").upload(path, bytes, { contentType: type, upsert: false });
    if (error) throw new Error(`Falha ao guardar a evidência: ${error.message}`);
    files.push({ kind, path, sha256: await sha256Hex(bytes) });
  };
  if (withFace) for (let i = 0; i < c.frames.length; i++) await put("selfie", `selfie-${i + 1}.jpg`, dataUrlBytes(c.frames[i]!, "image/jpeg"), "image/jpeg");
  await put("assinatura", "assinatura.png", dataUrlBytes(c.signature, "image/png"), "image/png");
  return files;
}

async function stamp(db: any, table: "epi_consents" | "epi_deliveries", id: string, hash: string) {
  const { requestTimestamp } = await import("./tsa");
  const tsa = await requestTimestamp(hash);
  if (tsa) await db.from(table).update({ tsa }).eq("id", id).is("tsa", null);
  await db.from("epi_events").insert({ [table === "epi_consents" ? "consent_id" : "delivery_id"]: id, action: tsa ? "carimbo_tempo" : "carimbo_tempo_falhou", data: tsa ? { url: tsa.url, gen_time: tsa.gen_time } : null });
  return tsa;
}

async function collaborator(db: any, id: string) {
  const { data } = await db.from("collaborators").select("id, full_name, cpf, registration_number, phone").eq("id", id).maybeSingle();
  if (!data) throw new Error("Colaborador não encontrado");
  return data as { id: string; full_name: string; cpf: string | null; registration_number: string | null; phone: string | null };
}
const activeConsent = async (db: any, collabId: string) =>
  (await db.from("epi_consents").select("*").eq("collaborator_id", collabId).is("revoked_at", null).maybeSingle()).data as any;

/** Termo de adesão: cadastro facial de referência + assinatura. */
async function createConsent(db: any, p: { collabId: string; capture: EpiCapture; mode: "presencial" | "link"; operatorId: string | null; photoDescriptor?: number[] | null | undefined }) {
  checkCapture(p.capture, true);
  if (await activeConsent(db, p.collabId)) throw new Error("O colaborador já tem termo de adesão ativo");
  const col = await collaborator(db, p.collabId);
  const id = crypto.randomUUID();
  const meta = await requestMeta();
  const evidence = await storeEvidence(db, `consents/${id}`, p.capture, true);
  const descriptor = meanDescriptor(p.capture.descriptors);
  const refDist = isDescriptor(p.photoDescriptor) ? Math.round(faceDistance(descriptor, p.photoDescriptor) * 1000) / 1000 : null;
  const signedAt = new Date().toISOString();
  const verify = randomCode();
  const canonical = canonicalJson({
    documento: "Termo de adesão à assinatura eletrônica — Ficha de EPI", versao: EPI_TERM_VERSION, texto_sha256: await sha256Hex(EPI_TERM_TEXT),
    colaborador: { id: col.id, nome: col.full_name, cpf: col.cpf, matricula: col.registration_number },
    assinado_em: signedAt, modo: p.mode, operador_id: p.operatorId, codigo_verificacao: verify,
    evidencias: evidence, prova_de_vida: p.capture.liveness, distancia_foto_cadastro: refDist,
    ip: meta.ip, aparelho: meta.user_agent, localizacao: p.capture.geo ?? null,
  });
  const hash = await sha256Hex(canonical);
  const { error } = await db.from("epi_consents").insert({
    id, collaborator_id: col.id, version: EPI_TERM_VERSION, term_text: EPI_TERM_TEXT, mode: p.mode, operator_id: p.operatorId, signed_at: signedAt,
    face_descriptor: descriptor, face_ref_distance: refDist, evidence, liveness: p.capture.liveness, geo: p.capture.geo ?? null, ...meta,
    doc_canonical: canonical, doc_hash: hash, verify_code: verify,
  });
  if (error) throw new Error(error.message);
  await db.from("epi_events").insert({ consent_id: id, actor_id: p.operatorId, action: "termo_assinado", data: { mode: p.mode, ref_distance: refDist } });
  await stamp(db, "epi_consents", id, hash);
  return { id, descriptor };
}

/** Cria a entrega pendente com os itens (fotografia dos dados do catálogo no momento). */
async function createPending(db: any, d: DeliveryIn, operatorId: string, mode: "presencial" | "link", tokenHash: string | null) {
  if (!d.collaboratorId || !d.clientId || !d.reason?.trim()) throw new Error("Preencha colaborador, cliente e motivo");
  if (d.workId) {
    const { data: w } = await db.from("works").select("client_id").eq("id", d.workId).maybeSingle();
    if (!w) throw new Error("Serviço não encontrado");
    if (w.client_id && w.client_id !== d.clientId) throw new Error("O serviço escolhido não é deste cliente");
  }
  if (!["entrega", "devolucao"].includes(d.kind)) throw new Error("Tipo inválido");
  const items = (d.items ?? []).filter((i) => i.item_id && Number(i.quantity) > 0);
  if (!items.length) throw new Error("Inclua ao menos um item");
  const { data: cat } = await db.from("alm_items").select("*").in("id", items.map((i) => i.item_id));
  const byId = new Map((cat ?? []).map((c: any) => [c.id, c]));
  const today = new Date().toISOString().slice(0, 10);
  for (const i of items) {
    const c: any = byId.get(i.item_id);
    if (!c || !c.active) throw new Error("Item inexistente ou inativo no catálogo");
    if (d.kind === "entrega" && c.is_epi && !c.ca_number) throw new Error(`${c.name}: EPI sem número de CA`);
    if (d.kind === "entrega" && c.is_epi && caExpired(c.ca_valid_until, today)) throw new Error(`${c.name}: CA ${c.ca_number} vencido em ${c.ca_valid_until}`);
  }
  await collaborator(db, d.collaboratorId);
  if (d.kind === "entrega" && d.warehouseId) await checkStock(db, d.warehouseId, items, byId);
  const { data: del, error } = await db.from("epi_deliveries").insert({
    collaborator_id: d.collaboratorId, client_id: d.clientId, work_id: d.workId || null, warehouse_id: d.warehouseId || null, kind: d.kind, reason: d.reason.trim(), notes: d.notes?.trim() || null,
    operator_id: operatorId, mode, status: "pendente", sign_token_hash: tokenHash,
    token_expires_at: tokenHash ? new Date(Date.now() + LINK_HOURS * 3600_000).toISOString() : null,
  }).select("id, number").single();
  if (error) throw new Error(error.message);
  const rows = items.map((i) => { const c: any = byId.get(i.item_id); return { delivery_id: del.id, item_id: c.id, name: c.name, unit: c.unit, quantity: Number(i.quantity), ca_number: c.ca_number, ca_valid_until: c.ca_valid_until, replace_days: c.replace_days }; });
  const ins = await db.from("epi_delivery_items").insert(rows);
  if (ins.error) throw new Error(ins.error.message);
  await db.from("epi_events").insert({ delivery_id: del.id, actor_id: operatorId, action: "criada", data: { mode } });
  return del as { id: string; number: string };
}

/** Assina a entrega pendente: confere o rosto com o termo, guarda evidências, calcula o hash e carimba. */
/** Entrega com almoxarifado: o saldo precisa cobrir os itens (a baixa acontece na assinatura). */
async function checkStock(db: any, warehouseId: string, items: ItemIn[], byId: Map<unknown, unknown>) {
  const need = new Map<string, number>();
  for (const i of items) need.set(i.item_id, (need.get(i.item_id) ?? 0) + Number(i.quantity));
  const { data } = await db.from("alm_stock").select("item_id, qty").eq("warehouse_id", warehouseId).in("item_id", [...need.keys()]);
  const has = new Map<string, number>((data ?? []).map((r: any) => [r.item_id, Number(r.qty)]));
  for (const [id, q] of need) if ((has.get(id) ?? 0) < q) throw new Error(`Saldo insuficiente de ${(byId.get(id) as any)?.name ?? "item"} no almoxarifado: há ${has.get(id) ?? 0}. Lance a entrada no Estoque ou deixe o almoxarifado em branco.`);
}

async function signDelivery(db: any, deliveryId: string, capture: EpiCapture, opts: { faceFromConsentSession?: boolean; actorId: string | null }) {
  const { data: del } = await db.from("epi_deliveries").select("*").eq("id", deliveryId).maybeSingle();
  if (!del || del.status !== "pendente") throw new Error("Entrega não está pendente de assinatura");
  const consent = await activeConsent(db, del.collaborator_id);
  if (!consent) throw new Error("O colaborador precisa assinar o termo de adesão antes");
  const withFace = !opts.faceFromConsentSession;
  checkCapture(capture, withFace);
  let distance = 0;
  if (withFace) {
    distance = Math.round(worstDistance(capture.descriptors, consent.face_descriptor) * 1000) / 1000;
    if (distance > FACE_MATCH_MAX) {
      await db.from("epi_events").insert({ delivery_id: del.id, actor_id: opts.actorId, action: "rosto_nao_confere", data: { distance } });
      throw new Error("O rosto não confere com o cadastro facial do termo. Tente de novo com boa iluminação.");
    }
  }
  const col = await collaborator(db, del.collaborator_id);
  const { data: items } = await db.from("epi_delivery_items").select("*").eq("delivery_id", del.id).order("name");
  const meta = await requestMeta();
  const evidence = withFace ? await storeEvidence(db, `deliveries/${del.id}`, capture, true)
    : [...(consent.evidence as any[]).filter((e) => e.kind === "selfie").map((e) => ({ ...e, kind: "selfie_termo" })), ...(await storeEvidence(db, `deliveries/${del.id}`, capture, false))];
  const signedAt = new Date().toISOString();
  const verify = randomCode();
  const { data: wh } = del.warehouse_id ? await db.from("alm_warehouses").select("name").eq("id", del.warehouse_id).maybeSingle() : { data: null };
  const { data: cli } = await db.from("clients").select("id, name").eq("id", del.client_id).maybeSingle();
  const { data: work } = del.work_id ? await db.from("works").select("id, code, name").eq("id", del.work_id).maybeSingle() : { data: null };
  const itemsDoc = (items ?? []).map((i: any) => ({ nome: i.name, unidade: i.unit, quantidade: Number(i.quantity), ca: i.ca_number, ca_validade: i.ca_valid_until,
    proxima_troca: del.kind === "entrega" ? nextReplacement(signedAt, i.replace_days) : null }));
  const canonical = canonicalJson({
    documento: del.kind === "entrega" ? "Comprovante de entrega de EPI" : "Comprovante de devolução de EPI",
    numero: del.number, motivo: del.reason, observacoes: del.notes, almoxarifado: wh?.name ?? null,
    cliente: cli ? { id: cli.id, nome: cli.name } : null, servico: work ? { id: work.id, codigo: work.code, nome: work.name } : null,
    colaborador: { id: col.id, nome: col.full_name, cpf: col.cpf, matricula: col.registration_number },
    itens: itemsDoc, assinado_em: signedAt, modo: del.mode, operador_id: del.operator_id, codigo_verificacao: verify,
    termo: { id: consent.id, sha256: consent.doc_hash }, distancia_facial: distance, rosto_da_sessao_do_termo: !withFace,
    evidencias: evidence, prova_de_vida: withFace ? capture.liveness : consent.liveness, ip: meta.ip, aparelho: meta.user_agent, localizacao: capture.geo ?? null,
  });
  const hash = await sha256Hex(canonical);
  // itens primeiro (o gatilho só deixa mexer enquanto pendente)
  for (const [k, i] of (items ?? []).entries()) {
    if (itemsDoc[k]!.proxima_troca) await db.from("epi_delivery_items").update({ next_replacement: itemsDoc[k]!.proxima_troca }).eq("id", i.id);
  }
  const { error, count } = await db.from("epi_deliveries").update({
    status: "assinada", signed_at: signedAt, consent_id: consent.id, face_distance: distance, evidence,
    liveness: withFace ? capture.liveness : consent.liveness, geo: capture.geo ?? null, ...meta, doc_canonical: canonical, doc_hash: hash, verify_code: verify, sign_token_hash: null,
  }, { count: "exact" }).eq("id", del.id).eq("status", "pendente");
  if (error) throw new Error(error.message);
  if (!count) throw new Error("A entrega já foi assinada");
  await db.from("epi_events").insert({ delivery_id: del.id, actor_id: opts.actorId, action: "assinada", data: { distance, mode: del.mode } });
  // Baixa no estoque do almoxarifado escolhido (cliente/serviço da entrega). A assinatura vale mesmo se a baixa falhar: fica o aviso no histórico.
  const out = await db.rpc("epi_stock_out", { _delivery: del.id });
  if (out.error) await db.from("epi_events").insert({ delivery_id: del.id, actor_id: opts.actorId, action: "baixa_estoque_falhou", data: { error: out.error.message } });
  const tsa = await stamp(db, "epi_deliveries", del.id, hash);
  return { id: del.id as string, number: del.number as string, verify_code: verify, hash, tsa: !!tsa };
}

async function requireOperator(context: { supabase: any; userId: string }) {
  const { data: ok } = await context.supabase.rpc("epi_can_operate");
  if (!ok) throw new Error("Sem permissão para a Entrega de EPI");
  return context.userId;
}

/** Assinatura presencial (aparelho do almoxarifado). Se ainda não há termo, o colaborador assina o termo na mesma sessão. */
export const epiSignPresencial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { delivery: DeliveryIn; consent?: EpiCapture | null; photoDescriptor?: number[] | null; capture: EpiCapture }) => d)
  .handler(async ({ data, context }) => {
    const uid = await requireOperator(context);
    const db = await admin();
    let fromConsent = false;
    if (data.consent) {
      await createConsent(db, { collabId: data.delivery.collaboratorId, capture: data.consent, mode: "presencial", operatorId: uid, photoDescriptor: data.photoDescriptor });
      fromConsent = true;
    }
    const del = await createPending(db, data.delivery, uid, "presencial", null);
    try {
      return await signDelivery(db, del.id, data.capture, { faceFromConsentSession: fromConsent, actorId: uid });
    } catch (e) {
      await db.from("epi_deliveries").update({ status: "cancelada", cancel_reason: `Assinatura não concluída: ${(e as Error).message}`, cancelled_at: new Date().toISOString(), cancelled_by: uid }).eq("id", del.id).eq("status", "pendente");
      throw e;
    }
  });

/** Só o termo de adesão (cadastro facial), sem entrega. */
export const epiSignConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { collaboratorId: string; capture: EpiCapture; photoDescriptor?: number[] | null }) => d)
  .handler(async ({ data, context }) => {
    const uid = await requireOperator(context);
    const r = await createConsent(await admin(), { collabId: data.collaboratorId, capture: data.capture, mode: "presencial", operatorId: uid, photoDescriptor: data.photoDescriptor });
    return { id: r.id };
  });

/** Entrega para o colaborador assinar no próprio celular (link de uso único, 72 h). */
export const epiCreateLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { delivery: DeliveryIn }) => d)
  .handler(async ({ data, context }) => {
    const uid = await requireOperator(context);
    const token = randomToken();
    const del = await createPending(await admin(), data.delivery, uid, "link", await sha256Hex(token));
    return { ...del, token, hours: LINK_HOURS };
  });

export const epiCancelPending = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; reason: string }) => { if (!d?.reason?.trim()) throw new Error("Informe o motivo"); return d; })
  .handler(async ({ data, context }) => {
    const uid = await requireOperator(context);
    const db = await admin();
    const { count, error } = await db.from("epi_deliveries").update({ status: "cancelada", cancel_reason: data.reason.trim(), cancelled_at: new Date().toISOString(), cancelled_by: uid, sign_token_hash: null }, { count: "exact" })
      .eq("id", data.id).eq("status", "pendente");
    if (error) throw new Error(error.message);
    if (!count) throw new Error("Só entregas pendentes podem ser canceladas; para assinada, registre uma devolução");
    await db.from("epi_events").insert({ delivery_id: data.id, actor_id: uid, action: "cancelada", data: { reason: data.reason.trim() } });
    return { ok: true };
  });

export const epiRevokeConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; reason: string }) => { if (!d?.reason?.trim()) throw new Error("Informe o motivo"); return d; })
  .handler(async ({ data, context }) => {
    const uid = await requireOperator(context);
    const db = await admin();
    const { count } = await db.from("epi_consents").update({ revoked_at: new Date().toISOString(), revoked_by: uid, revoked_reason: data.reason.trim() }, { count: "exact" }).eq("id", data.id).is("revoked_at", null);
    if (!count) throw new Error("Termo já revogado");
    await db.from("epi_events").insert({ consent_id: data.id, actor_id: uid, action: "termo_revogado", data: { reason: data.reason.trim() } });
    return { ok: true };
  });

/** Tenta de novo o carimbo de tempo de um registro que ficou sem. */
export const epiRetryStamp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; table: "epi_consents" | "epi_deliveries" }) => { if (!["epi_consents", "epi_deliveries"].includes(d?.table)) throw new Error("Tabela inválida"); return d; })
  .handler(async ({ data, context }) => {
    await requireOperator(context);
    const db = await admin();
    const { data: row } = await db.from(data.table).select("id, doc_hash, tsa").eq("id", data.id).maybeSingle();
    if (!row?.doc_hash) throw new Error("Registro sem assinatura");
    if (row.tsa) return { ok: true };
    return { ok: !!(await stamp(db, data.table, row.id, row.doc_hash)) };
  });

// ---------- Páginas públicas (sem login) ----------

async function pendingByToken(db: any, token: string) {
  if (!/^[0-9a-f]{48}$/.test(token ?? "")) throw new Error("Link inválido");
  const { data: del } = await db.from("epi_deliveries").select("*").eq("sign_token_hash", await sha256Hex(token)).maybeSingle();
  if (!del || del.status !== "pendente") throw new Error("Link inválido ou já utilizado");
  if (new Date(del.token_expires_at) < new Date()) throw new Error("Link vencido. Peça um novo ao almoxarifado.");
  return del;
}

export const epiLinkInfo = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string }) => d)
  .handler(async ({ data }) => {
    const db = await admin();
    const del = await pendingByToken(db, data.token);
    const col = await collaborator(db, del.collaborator_id);
    const { data: items } = await db.from("epi_delivery_items").select("name, unit, quantity, ca_number, ca_valid_until").eq("delivery_id", del.id).order("name");
    const consent = await activeConsent(db, del.collaborator_id);
    return { number: del.number as string, kind: del.kind as string, reason: del.reason as string, name: col.full_name, cpf: maskCpf(col.cpf),
      items: items ?? [], needsConsent: !consent, termText: consent ? null : EPI_TERM_TEXT, termVersion: EPI_TERM_VERSION };
  });

export const epiSignLink = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string; consent?: EpiCapture | null; capture: EpiCapture }) => d)
  .handler(async ({ data }) => {
    const db = await admin();
    const del = await pendingByToken(db, data.token);
    let fromConsent = false;
    if (data.consent) {
      if (await activeConsent(db, del.collaborator_id)) throw new Error("Termo já assinado");
      await createConsent(db, { collabId: del.collaborator_id, capture: data.consent, mode: "link", operatorId: null });
      fromConsent = true;
    }
    const r = await signDelivery(db, del.id, data.capture, { faceFromConsentSession: fromConsent, actorId: null });
    return { number: r.number, verify_code: r.verify_code };
  });

/** Conferência pública pelo código do comprovante: recalcula o SHA-256 e confere o carimbo. */
export const epiVerify = createServerFn({ method: "POST" })
  .inputValidator((d: { code: string }) => { if (!/^[A-Z0-9]{6,16}$/.test((d?.code ?? "").toUpperCase())) throw new Error("Código inválido"); return { code: d.code.toUpperCase() }; })
  .handler(async ({ data }) => {
    const db = await admin();
    const del = (await db.from("epi_deliveries").select("*").eq("verify_code", data.code).maybeSingle()).data as any;
    const con = del ? null : (await db.from("epi_consents").select("*").eq("verify_code", data.code).maybeSingle()).data as any;
    const row = del ?? con;
    if (!row) return { found: false as const };
    const doc = JSON.parse(row.doc_canonical);
    const recomputed = await sha256Hex(row.doc_canonical);
    const col = await collaborator(db, row.collaborator_id);
    const consistent = doc.colaborador?.id === row.collaborator_id && doc.assinado_em === new Date(row.signed_at).toISOString() && (!del || doc.numero === del.number);
    let tsaOk = false;
    if (row.tsa?.token_b64) { const { parseTsResp, b64ToBytes } = await import("./tsa"); const p = parseTsResp(b64ToBytes(row.tsa.token_b64), row.doc_hash); tsaOk = p.status <= 1 && p.hashMatches; }
    return {
      found: true as const, type: del ? "entrega" as const : "termo" as const,
      title: doc.documento as string, client: (doc.cliente?.nome ?? null) as string | null, work: (doc.servico ? [doc.servico.codigo, doc.servico.nome].filter(Boolean).join(" · ") : null) as string | null, number: (del?.number ?? null) as string | null, status: (del?.status ?? (con?.revoked_at ? "revogado" : "valido")) as string,
      name: shortName(col.full_name), cpf: maskCpf(col.cpf), signed_at: row.signed_at as string, reason: (del?.reason ?? null) as string | null,
      items: (doc.itens ?? []) as { nome: string; unidade: string; quantidade: number; ca: string | null; ca_validade: string | null; proxima_troca: string | null }[],
      hash: row.doc_hash as string, hashOk: recomputed === row.doc_hash && consistent,
      tsa: row.tsa ? { ok: tsaOk, url: row.tsa.url as string, gen_time: row.tsa.gen_time as string | null } : null,
      mode: row.mode as string, faceDistance: (del?.face_distance ?? null) as number | null, liveness: (row.liveness?.challenges ?? []) as string[],
    };
  });
