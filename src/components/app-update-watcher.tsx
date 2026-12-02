/**
 * Recarrega o app sozinho quando sai uma versão nova (02/12, a pedido): a cada 2 min (e ao voltar para a aba)
 * lê a página de login sem cache e compara os arquivos /assets/*.js com os da primeira leitura. Mudou = publicaram
 * de novo: recarrega assim que a pessoa fica 15 s sem digitar/clicar (ou na hora, se a aba estiver escondida),
 * para não perder o que está sendo digitado. Só vale para quem já está com esta versão aberta.
 */
import { useEffect } from "react";

const CHECK_MS = 2 * 60_000;
const IDLE_MS = 15_000;

async function assetsKey(): Promise<string | null> {
  try {
    const res = await fetch(`/login?_v=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) return null;
    const html = await res.text();
    const list = [...new Set(html.match(/\/assets\/[A-Za-z0-9_.-]+\.js/g) ?? [])].sort();
    return list.length ? list.join("|") : null;
  } catch {
    return null;
  }
}

export function AppUpdateWatcher() {
  useEffect(() => {
    if (import.meta.env.DEV) return;
    let base: string | null = null;
    let pending = false;
    let lastInput = Date.now();
    let stopped = false;
    const onInput = () => { lastInput = Date.now(); };
    const tryReload = () => {
      if (!pending) return;
      if (document.visibilityState === "hidden" || Date.now() - lastInput >= IDLE_MS) window.location.reload();
    };
    const check = async () => {
      if (stopped || pending) return;
      const k = await assetsKey();
      if (!k) return;
      if (base == null) { base = k; return; }
      if (k !== base) { pending = true; tryReload(); }
    };
    void check();
    const t1 = window.setInterval(check, CHECK_MS);
    const t2 = window.setInterval(tryReload, 5_000);
    const onVis = () => { if (document.visibilityState === "visible") void check(); else tryReload(); };
    document.addEventListener("visibilitychange", onVis);
    for (const ev of ["keydown", "pointerdown", "input"]) window.addEventListener(ev, onInput, { passive: true });
    return () => {
      stopped = true;
      window.clearInterval(t1); window.clearInterval(t2);
      document.removeEventListener("visibilitychange", onVis);
      for (const ev of ["keydown", "pointerdown", "input"]) window.removeEventListener(ev, onInput);
    };
  }, []);
  return null;
}
