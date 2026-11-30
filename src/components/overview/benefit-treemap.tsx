/**
 * Mapa de blocos dos benefícios (widget principal do dashboard de Remuneração): cada pessoa é um bloco do tamanho do
 * que recebe no ciclo (VT + prêmios); o tom mostra quanto do valor é prêmio. Layout "squarified" calculado à mão.
 */
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export type TreeItem = { id: string; label: string; value: number; share: number; sub: string };
type Box = TreeItem & { x: number; y: number; w: number; h: number };

function squarify(items: TreeItem[], x: number, y: number, w: number, h: number): Box[] {
  const out: Box[] = [];
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!total) return out;
  const scale = (w * h) / total;
  let rest = items.map((i) => ({ ...i, a: i.value * scale }));
  while (rest.length) {
    const short = Math.min(w, h);
    let row: typeof rest = [], best = Infinity;
    for (const it of rest) {
      const t = [...row, it], s = t.reduce((a, b) => a + b.a, 0);
      const worst = Math.max(...t.map((r) => Math.max((short * short * r.a) / (s * s), (s * s) / (short * short * r.a))));
      if (worst > best) break;
      best = worst; row = t;
    }
    const s = row.reduce((a, b) => a + b.a, 0), thick = s / short;
    let off = 0;
    for (const r of row) {
      const len = r.a / thick;
      out.push(w >= h ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(row.length);
  }
  return out;
}

export function BenefitTreemap({ items, format }: { items: TreeItem[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<string | null>(null);
  const boxes = useMemo(() => squarify(items.filter((i) => i.value > 0), 0, 0, 100, 100), [items]);
  const h = boxes.find((b) => b.id === hover);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl">
        {boxes.map((b, i) => {
          const tone = 18 + Math.round(b.share * 72);
          const light = tone > 55;
          return (
            <div key={b.id} onMouseEnter={() => setHover(b.id)} onMouseLeave={() => setHover(null)}
              className={cn("tile-snap absolute overflow-hidden border border-foreground p-1.5 transition-[filter] duration-200", hover === b.id && "brightness-125", light ? "text-foreground" : "text-background")}
              style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, background: `color-mix(in oklab, var(--background) ${tone}%, transparent)`, animationDelay: `${Math.min(i, 40) * 25}ms` }}>
              {b.w > 7 && b.h > 7 && (<>
                <p className="truncate text-[10px] font-medium leading-tight">{b.label}</p>
                <p className="truncate text-[10px] tabular-nums opacity-70">{format(b.value)}</p>
              </>)}
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-3 text-[11px] text-background/70">
        <span className="min-w-0 truncate">{h ? <><b className="text-background">{h.label}</b> · {format(h.value)} · {h.sub}</> : "Tamanho = VT + prêmios do ciclo · passe o mouse num bloco"}</span>
        <span className="flex shrink-0 items-center gap-1.5">só VT<span className="h-2 w-16 rounded-full" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--background) 18%, transparent), var(--background))" }} />mais prêmio</span>
      </div>
    </div>
  );
}
