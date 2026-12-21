// Arquivos da biblioteca do RH (SharePoint "servidordados") pelo gateway de conectores da Lovable.
// Usado pelas sincronizações de atestados e de currículos.
const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const GW = "https://connector-gateway.lovable.dev";
export type DriveKeys = { lovableKey: string; excelKey: string; onedriveKey?: string | undefined };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Baixa o arquivo; a conexão às vezes cai no meio ("error reading a body from connection"): tenta até 3 vezes. */
export async function downloadDriveItem(id: string, k: DriveKeys): Promise<Uint8Array> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(1500 * attempt);
    try {
      const res = await fetch(`${GW}/microsoft_excel${DRIVE}/items/${encodeURIComponent(id)}/content`, { headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": k.excelKey }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) {
        const body = (await res.text().catch(() => "")).slice(0, 200);
        last = new Error(`erro ${res.status} ao baixar: ${body}`);
        if (res.status < 500 && res.status !== 429) break;
        continue;
      }
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) { last = e; }
  }
  const msg = last instanceof Error ? last.message : String(last);
  throw new Error(/^erro \d+/.test(msg) ? msg : `falha ao baixar o arquivo do servidor (${msg}); tenta de novo na próxima`);
}

/**
 * Renomeia o arquivo. As conexões do Excel e do OneDrive recebem 403 na biblioteca do RH; tenta primeiro pela conexão
 * Microsoft SharePoint (MICROSOFT_SHAREPOINT_API_KEY, a mesma da gravação da MARS) e depois pelas outras duas.
 * Devolve null se renomeou, ou o aviso com o nome sugerido.
 */
const CONN_LABEL: Record<string, string> = { microsoft_sharepoint: "SharePoint", microsoft_excel: "Excel", microsoft_onedrive: "OneDrive" };
export async function renameDriveItem(id: string, name: string, k: DriveKeys): Promise<string | null> {
  const spKey = process.env["MICROSOFT_SHAREPOINT_API_KEY"];
  const tries: [string, string][] = [...(spKey ? [["microsoft_sharepoint", spKey] as [string, string]] : []), ["microsoft_excel", k.excelKey]];
  if (k.onedriveKey) tries.push(["microsoft_onedrive", k.onedriveKey]);
  const fails: string[] = [];
  let denied = true;
  for (const [conn, key] of tries) {
    const res = await fetch(`${GW}/${conn}${DRIVE}/items/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name }), headers: { Authorization: `Bearer ${k.lovableKey}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000) }).catch((e: unknown) => e);
    if (res instanceof Response && res.ok) return null;
    const status = res instanceof Response ? res.status : 0;
    const body = res instanceof Response ? (await res.text().catch(() => "")).slice(0, 300) : String(res);
    console.error(`Rename via ${conn} [${status}]: ${body}`);
    if (!(status === 401 || status === 403 || /accessDenied|unauthorized/i.test(body))) denied = false;
    fails.push(`${CONN_LABEL[conn] ?? conn} ${status || "sem resposta"}`);
  }
  return denied
    ? `as conexões do HUB (${spKey ? "SharePoint, " : "conexão do SharePoint não configurada; "}Excel e OneDrive) não têm permissão de gravação na biblioteca do RH — arquivo não renomeado (nome sugerido: ${name}) [${fails.join(", ")}]`
    : `erro ao renomear [${fails.join(", ")}] (nome sugerido: ${name})`;
}
