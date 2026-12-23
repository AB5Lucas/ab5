/**
 * Aquecimento dos dashboards: alguns segundos depois de entrar no sistema (e de novo a cada 25 min com a aba visível),
 * monta escondido, um de cada vez, cada dashboard que a pessoa pode abrir. As consultas são as mesmas da página
 * (mesmas chaves do React Query), então ao clicar no módulo o código e os dados já estão em memória e o dashboard
 * aparece na hora (as consultas velhas se atualizam por trás). Só monta o que passa no mesmo filtro de acesso da
 * página (senão a página redirecionaria) e nunca o dashboard que já está aberto.
 * 23/12: também espera o dashboard aberto terminar de abrir e animar e as leituras em andamento acabarem; trocar de
 * página ou qualquer interação desmonta na hora (antes só na conferência seguinte, até 0,5 s depois).
 * Leveza (02/12; 4 s desde 21/12): só monta com a pessoa parada (4 s sem mexer o mouse/teclado/rolar); qualquer interação desmonta na
 * hora e espera de novo; a montagem é em transição (o React interrompe para atender um clique). Antes os dashboards
 * eram calculados por trás enquanto a pessoa trocava de página, e a tela travava.
 */
import { Suspense, startTransition, useEffect, useRef, useState, type ComponentType } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useAccess } from "@/hooks/use-access";
import { useCurrentUser } from "@/hooks/use-auth";
import { MENU_GROUPS } from "@/lib/menu";
import { HiddenDashProvider, dashboardOpening } from "@/components/overview/motion-gate";

const IDLE_MS = 4000, START_MS = 2500, REPEAT_MS = 25 * 60_000, MIN_MS = 3000, MAX_MS = 45_000;

export function DashboardWarmup() {
  const router = useRouter();
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { canAccess, loading } = useAccess();
  const { role, loading: roleLoading } = useCurrentUser();
  const [current, setCurrent] = useState<{ path: string; C: ComponentType } | null>(null);
  const running = useRef(false);
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  // Interrompe o que estiver montado escondido (definido no efeito abaixo).
  const interrupt = useRef<() => void>(() => {});
  // Trocar de página desmonta na hora: as consultas do dashboard escondido não podem segurar as animações do que abriu
  // (motion-gate) nem disputar o navegador com a página nova.
  useEffect(() => { interrupt.current(); }, [pathname]);

  useEffect(() => {
    if (loading || roleLoading) return;
    if (typeof window === "undefined" || window.innerWidth < 1024) return;
    const conn = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const anyOf = (ov: string) => (MENU_GROUPS.find((g) => g.overview === ov)?.items ?? []).some((i) => canAccess(i.url));
    const list = [
      { path: "/planejamento", ok: anyOf("/planejamento") },
      { path: "/funcionarios", ok: anyOf("/funcionarios") },
      { path: "/documentos", ok: anyOf("/documentos") },
      { path: "/remuneracao", ok: anyOf("/remuneracao") },
      { path: "/atividades", ok: anyOf("/atividades") },
      { path: "/frota", ok: anyOf("/frota") },
      { path: "/andaimes", ok: anyOf("/andaimes") },
    ].filter((x) => x.ok).map((x) => x.path);
    // Maquete 3D do Almoxarifado (three.js, ~130 KB comprimido): só baixa o código no ocioso, sem montar nada (WebGL
    // não roda escondido). Ao clicar, a página não espera o download.
    let idle3d = 0;
    if (anyOf("/almoxarifado")) {
      const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
      const load = () => { void import("@/components/almoxarifado/cd-model-3d").catch(() => {}); };
      idle3d = window.setTimeout(() => { if (w.requestIdleCallback) w.requestIdleCallback(load, { timeout: 5000 }); else load(); }, START_MS + 4000);
    }
    // Só o código, sem montar escondido: o Financeiro faz conta pesada, a maquete do Almoxarifado usa WebGL (que não
    // roda escondido) e Compras fica como estava. Sem isto, o 1º clique neles esperava o download com a tela anterior parada.
    const codeOnly = ["/financeiro", "/compras", "/almoxarifado"].filter((p) => anyOf(p));
    // Código de todos os dashboards baixado logo no início (só o download, sem montar): o clique não espera o arquivo.
    const chunks = window.setTimeout(() => {
      for (const path of [...list, ...codeOnly]) { const route = (router.routesByPath as Record<string, any>)[path]; if (route) void router.loadRouteChunk(route)?.catch(() => {}); }
    }, START_MS);
    if (!list.length) return () => { clearTimeout(idle3d); clearTimeout(chunks); };
    let cancelled = false;
    let lastInput = Date.now();
    let mounted = false;
    // Qualquer interação desmonta na hora (antes só na conferência seguinte, até 0,5 s depois, já com o clique atendido).
    const onInput = () => { lastInput = Date.now(); if (mounted) { mounted = false; setCurrent(null); } };
    interrupt.current = onInput;
    const evs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;
    for (const ev of evs) window.addEventListener(ev, onInput, { passive: true, capture: true });
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // Parada = pessoa sem mexer há 4 s, aba visível, nenhum dashboard abrindo na tela e nenhuma leitura em andamento
    // (a página aberta ainda carregando, ou o resto de um aquecimento interrompido).
    const idle = () => Date.now() - lastInput >= IDLE_MS && document.visibilityState === "visible" && !dashboardOpening() && qc.isFetching() === 0;
    const waitIdle = async () => { while (!cancelled && !idle()) await wait(1000); };
    const run = async () => {
      if (running.current || document.visibilityState !== "visible") return;
      running.current = true;
      try {
        const queue = [...list];
        let retries = 0;
        for (const path of queue) {
          if (cancelled) break;
          await waitIdle();
          if (cancelled) break;
          if (pathRef.current === path || pathRef.current === `${path}/`) continue;
          const route = (router.routesByPath as Record<string, any>)[path];
          if (!route) continue;
          try { await router.loadRouteChunk(route); } catch { continue; }
          const C = route.options.component as ComponentType | undefined;
          if (!C || cancelled) continue;
          if (!idle()) { await waitIdle(); if (cancelled) break; }
          mounted = true;
          startTransition(() => setCurrent({ path, C }));
          // Espera as consultas assentarem (mínimo 3 s, máximo 45 s) e desmonta; os dados ficam no cache.
          const t0 = Date.now();
          let quiet = 0;
          let interrupted = false;
          while (!cancelled && Date.now() - t0 < MAX_MS) {
            await wait(500);
            if (Date.now() - lastInput < 1000) { interrupted = true; break; }
            quiet = qc.isFetching() === 0 ? quiet + 1 : 0;
            if (Date.now() - t0 >= MIN_MS && quiet >= 4) break;
          }
          mounted = false;
          setCurrent(null);
          await wait(300);
          // Interrompido pela pessoa: tenta o mesmo dashboard de novo quando ela parar (os dados já baixados ficam).
          if (interrupted && !cancelled) { if (++retries > 12) break; queue.push(path); }
        }
      } finally { running.current = false; }
    };
    const first = setTimeout(() => void run(), START_MS);
    const again = setInterval(() => void run(), REPEAT_MS);
    return () => { cancelled = true; mounted = false; interrupt.current = () => {}; clearTimeout(idle3d); clearTimeout(chunks); clearTimeout(first); clearInterval(again); setCurrent(null); for (const ev of evs) window.removeEventListener(ev, onInput, { capture: true }); };
  }, [loading, roleLoading, role]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!current) return null;
  const { C } = current;
  return (
    <div aria-hidden="true" inert
      style={{ position: "fixed", left: -20000, top: 0, width: 1600, height: 900, overflow: "hidden", visibility: "hidden", pointerEvents: "none", contain: "strict" }}>
      <HiddenDashProvider value><Suspense fallback={null}><C /></Suspense></HiddenDashProvider>
    </div>
  );
}
