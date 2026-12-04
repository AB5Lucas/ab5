import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Tela de referência dos dashboards (área de conteúdo do monitor do Lucas). */
const REF_H = 997;
const MIN_W = 1280;
const CHROME_H = 104; // cabeçalho + margens (6,5rem), como antes

/**
 * Mostra o dashboard sempre com o mesmo desenho da tela de referência,
 * aumentando ou diminuindo tudo para caber na tela sem rolar.
 * Em telas pequenas (< 1024 px) volta ao layout normal empilhado.
 */
export function FitScreen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; w: number; h: number; ml: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      if (window.innerWidth < 1024) return setFit(null);
      const availW = el.clientWidth;
      const h = REF_H - CHROME_H;
      const availH = window.innerHeight - CHROME_H;
      // Altura manda (sem rolar); a largura sempre preenche a tela toda.
      // Largura mínima virtual de 1280 px: em telas estreitas tudo encolhe em vez de espremer as colunas.
      const raw = Math.max(0.5, Math.min(1.6, availH / h, availW / MIN_W));
      // Telas menores (ex.: 1366 × 768) encolhem menos que a proporção pura, para a letra não ficar miúda:
      // a escala sobe (raiz 0,55) e o desenho ganha uma altura virtual menor, que os quadros dividem entre si.
      // Na tela de referência (escala ~1) quase nada muda.
      const scale = raw < 1 ? Math.min(1, raw ** 0.55) : raw;
      const vh = raw < 1 ? Math.min(h, availH / scale) : h;
      const w = availW / scale;
      setFit({ scale, w, h: vh, ml: 0 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => { ro.disconnect(); window.removeEventListener("resize", update); };
  }, []);

  return (
    <div ref={ref} className="w-full" style={fit ? { height: fit.h * fit.scale } : undefined}>
      {fit ? (
        <div style={{ width: fit.w, height: fit.h, transform: fit.scale === 1 ? undefined : `scale(${fit.scale})`, transformOrigin: "top left", marginLeft: fit.ml }}>
          {children}
        </div>
      ) : children}
    </div>
  );
}
