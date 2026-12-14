/**
 * Número que "sobe" de 0 até o valor real em ~0,9 s (efeito de painel).
 * Aceita número ou texto já formatado em pt-BR ("R$ 12.345,67", "87%", "1.234 km"): anima só a parte numérica,
 * mantendo prefixo, sufixo e casas decimais. Texto sem número (ex.: "—") aparece direto.
 * Quem prefere menos movimento (prefers-reduced-motion) vê o valor final na hora.
 * Dentro de um dashboard, espera o dashboard terminar de carregar (useMotionReady) para subir junto com os gráficos.
 */
import { useEffect, useRef, useState } from "react";
import { useMotionReady } from "@/components/overview/motion-gate";

type Parsed = { prefix: string; suffix: string; value: number; decimals: number; group: boolean };

export function parseFormatted(text: string): Parsed | null {
  const m = /^(.*?)(-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?)(.*)$/s.exec(text);
  if (!m) return null;
  const num = m[2]!;
  const decimals = num.includes(",") ? num.split(",")[1]!.length : 0;
  const value = Number(num.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(value)) return null;
  return { prefix: m[1]!, suffix: m[3]!, value, decimals, group: num.includes(".") || Math.abs(value) >= 1000 };
}

// Formatador em cache por formato (o toLocaleString criava um Intl novo a cada quadro da animação).
const fmtCache = new Map<string, Intl.NumberFormat>();
export function formatLike(p: Parsed, v: number) {
  const k = `${p.decimals}|${p.group}`;
  let f = fmtCache.get(k);
  if (!f) { f = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: p.decimals, maximumFractionDigits: p.decimals, useGrouping: p.group }); fmtCache.set(k, f); }
  return `${p.prefix}${f.format(v)}${p.suffix}`;
}

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function CountUp({ value, duration = 900, className }: { value: number | string | null | undefined; duration?: number; className?: string }) {
  const text = value == null ? "—" : typeof value === "number" ? value.toLocaleString("pt-BR") : value;
  const parsed = parseFormatted(text);
  const [initial] = useState(() => (parsed && !reduced() ? formatLike(parsed, 0) : text));
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const ready = useMotionReady();
  useEffect(() => {
    const el = ref.current;
    if (!el || !ready) return;
    // Escreve direto no texto do elemento a cada quadro (sem redesenhar pelo React).
    if (!parsed || reduced() || document.visibilityState === "hidden") { el.textContent = text; from.current = parsed?.value ?? 0; return; }
    const start = performance.now();
    const a = from.current;
    const b = parsed.value;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = t < 1 ? formatLike(parsed, a + (b - a) * eased) : text;
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = b;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = b; el.textContent = text; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ready]);
  return <span ref={ref} className={className}>{initial}</span>;
}
