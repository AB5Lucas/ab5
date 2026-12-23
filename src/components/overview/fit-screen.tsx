import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { saveDashLayout } from "@/components/dashboard-skeleton";
import { markDashQueries } from "@/lib/dash-persist";
import { MotionReadyProvider, useMotionGate } from "@/components/overview/motion-gate";

/** Tela de referência dos dashboards (área de conteúdo do monitor do Lucas). */
const REF_H = 997;
const MIN_W = 1280;
const CHROME_H = 104; // cabeçalho + margens (6,5rem), como antes
const BOTTOM = 24; // margem de baixo da página (p-6)

/**
 * Mostra o dashboard sempre com o mesmo desenho da tela de referência, só que maior ou menor:
 * tudo (quadros, letras, gráficos) muda na mesma proporção da tela, sem rolar e sem cortar conteúdo.
 * Em telas pequenas (< 1024 px) volta ao layout normal empilhado.
 * Também segura as animações dos gráficos até o dashboard terminar de carregar (motion-gate.tsx; classe ov-hold)
 * e, com tudo carregado, anota o formato dos quadros para o esqueleto da próxima visita (dashboard-skeleton.tsx).
 */
export function FitScreen({ children, fill, minWindow = 1024, noSave }: {
  children: ReactNode;
  /** Mede o espaço pela altura do elemento pai (ex.: popup), não pela janela. */
  fill?: boolean;
  /** Abaixo desta largura de janela volta ao layout normal (padrão 1024 px). */
  minWindow?: number;
  /** Não anota o formato para o esqueleto (dashboard embutido em outra página). */
  noSave?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; w: number; h: number; ml: number } | null>(null);
  const ready = useMotionGate(ref);
  const qc = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => {
    if (!ready || noSave) return;
    const el = ref.current;
    // Montado escondido pelo aquecimento (dashboard-warmup, div inert fora da tela): não anota, pois o caminho é o da
    // página aberta, não o deste dashboard (gravava o formato de um dashboard na chave de outro).
    if (!el || el.closest("[inert]")) return;
    // Anota quando não houver mais esqueleto nem consulta: dashboards lentos (Financeiro, Resultados) passam do teto
    // de 6 s do motion-gate ainda carregando e antes nunca eram anotados. Tenta a cada 1 s por até 90 s.
    let tries = 0;
    const t = window.setInterval(() => {
      if (++tries > 90) return clearInterval(t);
      if (tries < 2 || qc.isFetching() > 0) return;
      if (saveDashLayout(el, pathRef.current)) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [ready, qc, noSave]);

  // Anota as consultas deste dashboard para serem guardadas no navegador (lib/dash-persist.ts): na hora e a cada 2 s
  // por 1 min, para pegar as que começam depois (quadros carregados por partes).
  useEffect(() => {
    markDashQueries(qc);
    let n = 0;
    const t = window.setInterval(() => { markDashQueries(qc); if (++n >= 30) clearInterval(t); }, 2000);
    return () => clearInterval(t);
  }, [qc]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      if (window.innerWidth < minWindow) return setFit(null);
      // Escondido (display: none enquanto a rota carrega, com o esqueleto na frente) a largura é 0: medir assim montava
      // o dashboard numa coluna estreita e minúscula que aparecia por um instante ao abrir (ex.: Remuneração).
      // Nesse caso usa a largura útil da área da página (main sem o padding).
      let availW = el.clientWidth;
      if (availW < 1) {
        const host = el.closest("main");
        if (!host) return;
        const cs = getComputedStyle(host);
        availW = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (availW < 1) return;
      }
      const h = REF_H - CHROME_H;
      // Espaço real abaixo do cabeçalho (que também encolhe com a tela) menos a margem de baixo da página.
      const top = el.getBoundingClientRect().top + window.scrollY;
      const availH = fill ? el.parentElement?.clientHeight ?? 0 : window.innerHeight - (top > 0 ? top + BOTTOM : CHROME_H);
      if (availH < 1) return;
      // Proporcional: a altura manda (sem rolar); largura mínima virtual de 1280 px para as colunas não espremerem.
      const scale = Math.max(0.4, Math.min(1.6, availH / h, availW / MIN_W));
      const next = { scale, w: availW / scale, h: Math.max(h, availH / scale), ml: 0 };
      // Só troca o estado quando a medida muda: cada setFit com objeto novo redesenhava o dashboard inteiro.
      setFit((cur) => (cur && cur.scale === next.scale && cur.w === next.w && cur.h === next.h ? cur : next));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => { ro.disconnect(); window.removeEventListener("resize", update); };
  }, []);

  return (
    // contain: inline-size — a largura desta caixa não depende do que tem dentro. A caixa de dentro tem a largura da tela
    // de referência (fit.w, maior que a daqui quando o painel é reduzido) e, sem isto, num pai que cresce com o conteúdo
    // (o popup de Resultados é um grid) ela alargava o pai, a medida seguinte saía maior e o painel esticava sem parar (24/12).
    <div ref={ref} className={ready ? "w-full" : "ov-hold w-full"} style={fit ? { height: fit.h * fit.scale, contain: "inline-size" } : undefined}>
      <MotionReadyProvider value={ready}>
        {/* A caixa existe sempre (antes, trocar de "sem caixa" para "com caixa" desmontava e montava o dashboard de novo). */}
        <div className={fit ? undefined : "contents"} style={fit ? { width: fit.w, height: fit.h, transform: fit.scale === 1 ? undefined : `scale(${fit.scale})`, transformOrigin: "top left", marginLeft: fit.ml } : undefined}>
          {children}
        </div>
      </MotionReadyProvider>
    </div>
  );
}
