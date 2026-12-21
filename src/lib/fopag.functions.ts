import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fopagPaths } from "./fopag";

const DRIVE = "/drives/b!5V4Lk-rJCUCH4KwrKzBCgQtORfWyeVZNr7N5qacwdyb7xsyD9fxASIPz40EKW7xL";
const enc = (s: string) => s.split("/").map(encodeURIComponent).join("/");
const ymOk = (d: { ym: string }) => { if (!/^\d{4}-\d{2}$/.test(d?.ym ?? "")) throw new Error("Mês inválido"); return d; };
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** Baixa do servidor do RH a planilha do café Mars e o PDF da farmácia da competência (null quando não está na pasta). */
export const loadFopagSources = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(ymOk)
  .handler(async ({ context, data }) => {
    const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/fechamento" });
    if (!ok) throw new Error("Sem acesso às Premiações");
    const lk = process.env["LOVABLE_API_KEY"], ek = process.env["MICROSOFT_EXCEL_API_KEY"];
    if (!lk || !ek) throw new Error("Conexão com o servidor de arquivos indisponível");
    const p = fopagPaths(data.ym);
    const get = async (path: string) => {
      const res = await fetch(`https://connector-gateway.lovable.dev/microsoft_excel${DRIVE}/root:/${enc(path)}:/content`, { headers: { Authorization: `Bearer ${lk}`, "X-Connection-Api-Key": ek }, signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Erro ao ler ${path} (${res.status}): ${(await res.text()).slice(0, 200)}`);
      return toB64(new Uint8Array(await res.arrayBuffer()));
    };
    const [cafe, farmacia, folga] = await Promise.all([get(p.cafe), get(p.farmacia), get(p.folga)]);
    return { cafe, farmacia, folga, folder: p.folder };
  });

/** Grava a planilha de apontamento na pasta APONTAMENTOS do mês (as pastas do ano/mês são criadas se faltarem). */
export const saveApontamento = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: { ym: string; b64: string }) => { ymOk(d); if (typeof d.b64 !== "string" || d.b64.length > 15_000_000) throw new Error("Arquivo inválido"); return d; })
  .handler(async ({ context, data }) => {
    const { data: ok } = await context.supabase.rpc("can_access_page_strict", { _path: "/fechamento" });
    if (!ok) throw new Error("Sem acesso às Premiações");
    const lk = process.env["LOVABLE_API_KEY"], ok2 = process.env["MICROSOFT_ONEDRIVE_API_KEY"];
    const p = fopagPaths(data.ym);
    const path = `${p.apontamentoFolder}/${p.apontamentoName}`;
    if (!lk || !ok2) return { ok: false as const, path, error: "Conexão com o servidor de arquivos indisponível" };
    const bin = Uint8Array.from(atob(data.b64), (c) => c.charCodeAt(0));
    if (bin.length < 4 || bin[0] !== 0x50 || bin[1] !== 0x4b || bin[2] !== 0x03 || bin[3] !== 0x04) return { ok: false as const, path, error: "O arquivo não é uma planilha Excel (.xlsx)" };
    const res = await fetch(`https://connector-gateway.lovable.dev/microsoft_onedrive${DRIVE}/root:/${enc(path)}:/content`, {
      method: "PUT", body: bin, signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${lk}`, "X-Connection-Api-Key": ok2, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    });
    if (!res.ok) {
      const body = await res.text(); console.error(`OneDrive PUT [${res.status}]: ${body.slice(0, 300)}`);
      return { ok: false as const, path, error: res.status === 403 || /accessDenied/i.test(body) ? "sem permissão de gravação na pasta do RH" : `erro ${res.status}` };
    }
    return { ok: true as const, path, error: null };
  });
