import { startTransition, useCallback, useEffect, useRef, useState } from "react";

/**
 * Listas longas sem travar a abertura.
 * - useGrow: desenha só as primeiras linhas e cresce ao rolar (coloque `ref` num elemento vazio no fim da lista).
 *   Para quadros de dashboard: 3 mil lançamentos viravam 15 mil elementos animando ao mesmo tempo.
 * - useProgressive: desenha as primeiras linhas já e completa o resto sozinho, em pedaços, com o navegador livre.
 *   Para tabelas de página inteira (Ctrl+F e impressão continuam vendo tudo).
 */
export function useGrow(total: number, first = 40, step = 80) {
  const [n, setN] = useState(first);
  const obs = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    obs.current?.disconnect();
    obs.current = null;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setN(Infinity); return; }
    obs.current = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setN((x) => x + step); }, { root: el.parentElement, rootMargin: "600px 0px" });
    obs.current.observe(el);
    // n nas dependências: a cada lote o sentinela é observado de novo (continua à vista = pede mais).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, step]);
  const count = Math.min(n, total);
  return { count, more: count < total, ref };
}

type IdleWin = Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
export function useProgressive(total: number, first = 40, step = 60) {
  const [n, setN] = useState(first);
  // A lista encolheu (busca ou filtro): a contagem volta junto. Sem isto, ao limpar o filtro a lista inteira voltava
  // de uma vez só, num único quadro, em vez de aos poucos.
  if (n > first && total < n) setN(Math.max(first, total));
  useEffect(() => {
    if (n >= total) return;
    const w = window as IdleWin;
    const go = () => startTransition(() => setN((x) => x + step));
    const id = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 200 }) : window.setTimeout(go, 16);
    return () => { if (w.cancelIdleCallback) w.cancelIdleCallback(id); else clearTimeout(id); };
  }, [n, total, step]);
  return Math.min(n, total);
}
