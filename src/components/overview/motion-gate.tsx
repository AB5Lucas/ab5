/**
 * Espera dos dashboards: as animações dos gráficos (barras, linhas, medidores, números, guindaste, mapa) só
 * começam depois que o dashboard terminou de carregar. Enquanto os dados chegam, o navegador está ocupado montando
 * os quadros; animando ao mesmo tempo, perdia quadros (travava no primeiro acesso). Agora os quadros entram, os
 * gráficos esperam no ponto de partida e, com tudo carregado e o navegador livre, animam juntos e fluidos.
 *
 * "Carregado" = nenhuma consulta do React Query buscando pela primeira vez (sem dado ainda) e nenhum esqueleto de
 * carregamento no dashboard, por 120 ms seguidos (30 ms se já montou com tudo no cache), e depois um momento ocioso do navegador. Teto de 6 s.
 * Releitura por trás de consulta que já tem dado (2ª visita, cache) não segura a animação, nem consulta marcada com
 * meta.background (recálculo por trás de um valor guardado já na tela, ex.: Financeiro com finance_dash_cache):
 * antes a espera ia até o teto de 6 s e os números ficavam em zero esse tempo todo.
 * Consulta de outro dashboard (o aquecimento monta um escondido de cada vez) também não segura: o aquecimento desmonta
 * ao trocar de página ou ao primeiro clique/tecla, e consulta sem ninguém usando não conta.
 * Fora de um dashboard (sem FitScreen), useMotionReady() é sempre true.
 */
import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { useIsFetching, type Query } from "@tanstack/react-query";

const MotionReady = createContext(true);
export const MotionReadyProvider = MotionReady.Provider;
/** true quando as animações do dashboard podem começar. */
export const useMotionReady = () => useContext(MotionReady);

/** Dashboard montado escondido pelo aquecimento (dashboard-warmup): a espera dele não conta como "abrindo". */
const HiddenDash = createContext(false);
export const HiddenDashProvider = HiddenDash.Provider;
let opening = 0, lastOpened = -1e9;
/**
 * Há um dashboard na tela ainda abrindo (carregando ou esperando para animar) ou que acabou de começar a animar?
 * O aquecimento só monta outro dashboard escondido quando isto é falso: montar no meio da abertura segurava as
 * animações (as consultas do escondido contavam na espera) e disputava o navegador com elas (23/12).
 */
export const dashboardOpening = () => opening > 0 || performance.now() - lastOpened < 2500;

/** Sinais de que ainda está carregando (esqueletos do HUB). */
const LOADING = '[role="status"], .result-skeleton, .animate-pulse';
const QUIET_MS = 120;
/** Nada para carregar desde que montou (dados no cache): começa quase na hora. */
const READY_MS = 30;
const MAX_MS = 6000;

type IdleWin = Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/**
 * Só conta consulta que ainda não tem nada para mostrar (a primeira busca), fora as marcadas como de fundo e as que
 * nenhum componente montado está usando. Estas últimas são as que o aquecimento (dashboard-warmup) começou para outro
 * dashboard e continuam baixando depois de ele desmontar: seguravam as animações do dashboard aberto por até 6 s (23/12).
 */
const firstLoad = (q: Query) => q.state.data === undefined && q.getObserversCount() > 0 && !(q.meta as { background?: boolean } | undefined)?.background;

export function useMotionGate(ref: RefObject<HTMLElement | null>) {
  const fetching = useIsFetching({ predicate: firstLoad });
  const fetchingRef = useRef(fetching);
  const checkRef = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const hidden = useContext(HiddenDash);

  useEffect(() => {
    const el = ref.current;
    if (!el) { setReady(true); return; }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setReady(true); return; }
    const w = window as IdleWin;
    let timer = 0, idle = 0, raf = 0, done = false, waited = false;
    let counted = !hidden;
    if (counted) opening++;
    const release = (opened: boolean) => { if (!counted) return; counted = false; opening--; if (opened) lastOpened = performance.now(); };
    const stopWaiting = () => {
      clearTimeout(timer); cancelAnimationFrame(raf);
      if (idle) { if (w.cancelIdleCallback) w.cancelIdleCallback(idle); else clearTimeout(idle); idle = 0; }
    };
    const finish = () => { if (done) return; done = true; stopWaiting(); mo.disconnect(); release(true); setReady(true); };
    const check = () => {
      if (done) return;
      stopWaiting();
      if (fetchingRef.current > 0 || el.querySelector(LOADING)) { waited = true; return; }
      timer = window.setTimeout(() => {
        const go = () => { raf = requestAnimationFrame(finish); };
        idle = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 250 }) : window.setTimeout(go, 60);
      }, waited ? QUIET_MS : READY_MS);
    };
    checkRef.current = check;
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "role"] });
    check();
    const cap = window.setTimeout(finish, MAX_MS);
    return () => { done = true; stopWaiting(); clearTimeout(cap); mo.disconnect(); release(false); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchingRef.current = fetching; checkRef.current(); }, [fetching]);

  return ready;
}
