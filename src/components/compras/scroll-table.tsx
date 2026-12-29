import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cabeçalho da página (h-14) + folga; a tabela cresce até encostar aqui. */
const TOP = 56 + 8;
const GAP = 8;
/** Respiro no pé da página (p-6): no fim da rolagem os títulos não entram embaixo do cabeçalho. */
const PAD = 24;
const MIN = 220;

/**
 * Moldura das tabelas de Compras: a tabela fica do tamanho do espaço livre da tela, com as barras de rolagem lateral e de baixo
 * sempre à vista e os títulos parados em cima. O lugar reservado tem a altura final; só a caixa de dentro cresce conforme a página
 * rola (senão a própria mudança de altura mexeria na rolagem). No celular (< 768 px) segue a rolagem da página.
 */
export function ScrollTable({ className, children }: { className?: string; children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const s = slot.current, b = box.current, content = b?.firstElementChild as HTMLElement | null;
    if (!s || !b || !content) return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      if (window.innerWidth < 768) { s.style.height = ""; b.style.maxHeight = ""; return; }
      const full = Math.max(MIN, window.innerHeight - TOP - PAD);
      const natural = content.offsetHeight + (b.offsetHeight - b.clientHeight);
      s.style.height = `${Math.min(full, natural)}px`;
      b.style.maxHeight = `${Math.min(full, Math.max(MIN, window.innerHeight - GAP - s.getBoundingClientRect().top))}px`;
    };
    const later = () => { frame ||= requestAnimationFrame(fit); };
    // Roda do mouse para baixo: primeiro a página sobe até a tabela ocupar a tela, depois rolam as linhas.
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || e.deltaY <= 0 || Math.abs(e.deltaX) > e.deltaY || window.innerWidth < 768) return;
      const root = document.documentElement;
      const room = Math.min(s.getBoundingClientRect().top - TOP, root.scrollHeight - root.clientHeight - window.scrollY);
      if (room <= 1 || b.scrollHeight <= b.clientHeight + 1) return;
      e.preventDefault();
      window.scrollBy(0, Math.min(room, e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1)));
    };
    fit();
    const obs = new ResizeObserver(later);
    obs.observe(content);
    obs.observe(document.body);
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    b.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      obs.disconnect();
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      b.removeEventListener("wheel", wheel);
    };
  }, []);
  return (
    <div ref={slot}>
      <div ref={box} data-scroll-table className={cn("scroll-table overflow-auto", className)}>{children}</div>
    </div>
  );
}
