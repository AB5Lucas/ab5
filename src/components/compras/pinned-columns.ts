import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Cada célula fixa (data-pin) usa a distância medida pelo gancho. */
export const PIN_VARS = "[&_[data-pin='0']]:[--pin:var(--pin-0)] [&_[data-pin='1']]:[--pin:var(--pin-1)] [&_[data-pin='2']]:[--pin:var(--pin-2)] [&_[data-pin='3']]:[--pin:var(--pin-3)] [&_[data-pin='4']]:[--pin:var(--pin-4)] [&_[data-pin='5']]:[--pin:var(--pin-5)]";

/** Colunas paradas à esquerda (até Ações) enquanto o resto rola. `keys` = as fixas visíveis, na ordem (no máximo 6). */
export function usePinnedColumns(keys: string[]) {
  const pins = keys.length;
  // Fixas só em tela larga (lg): no celular elas tomariam a tela toda. A posição de cada uma vem da largura medida das anteriores.
  const pinCls = (i: number) => (i < pins ? cn("bg-card px-1.5 lg:sticky lg:z-10 lg:left-[var(--pin)] lg:group-hover:bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))]", i === pins - 1 && "lg:shadow-[inset_-1px_0_0_0_var(--border)]") : "");
  const box = useRef<HTMLDivElement>(null);
  const pinKey = keys.join();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !pins) return;
    const heads = [...el.querySelectorAll<HTMLElement>("th[data-pin]")];
    const place = () => { let x = 0; heads.forEach((h, i) => { el.style.setProperty(`--pin-${i}`, `${i ? Math.floor(x) - i : 0}px`); /* cada uma até 1 px por cima da anterior: sem fresta */ x += h.getBoundingClientRect().width; }); };
    place();
    const obs = new ResizeObserver(place);
    heads.forEach((h) => obs.observe(h));
    return () => obs.disconnect();
  }, [pinKey, pins]);
  return { pins, pinCls, box };
}
