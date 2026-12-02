/**
 * Gráficos do dashboard de Remuneração (01/12, a pedido):
 * - BenefitFlow (02/12, no lugar da faixa de dias, que repetia o "VT × prêmios por dia"): fluxo tipo de benefício → obra
 *   (Sankey), faixas com espessura do valor.
 * - SegmentRing: anel dividido por obra (top 5 + outras), lista ao lado.
 * - RadialRank: arcos concêntricos com os maiores prêmios (cada arco = uma pessoa).
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/count-up";

type Day = { date: string; label: string; vt: number; prize: number };
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];

/**
 * Para onde vão os benefícios (quadro preto do meio, 02/12): diagrama de fluxo (Sankey). À esquerda o tipo de benefício,
 * à direita a obra; cada faixa liga um tipo a uma obra com espessura proporcional ao valor. Passar o mouse numa faixa,
 * num tipo ou numa obra destaca o caminho e mostra o valor na linha de cima.
 */
export function BenefitFlow({ links, format }: { links: { from: string; to: string; value: number }[]; format: (v: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 220 });
  const [hover, setHover] = useState<{ kind: "link" | "from" | "to"; key: string } | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(320, el.clientWidth), h: Math.max(120, el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = links.reduce((a, l) => a + l.value, 0);
  const sum = (pick: (l: { from: string; to: string }) => string) => {
    const m = new Map<string, number>();
    for (const l of links) m.set(pick(l), (m.get(pick(l)) ?? 0) + l.value);
    return m;
  };
  const fromTot = sum((l) => l.from), toTot = sum((l) => l.to);
  const LAST = ["Outras obras", "Sem obra"];
  const froms = [...fromTot.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const tos = [...toTot.entries()].sort((a, b) => (LAST.indexOf(a[0]) - LAST.indexOf(b[0])) || b[1] - a[1]).map(([k]) => k);
  const { w: W, h: H } = size;
  const narrow = W < 640;
  const LW = narrow ? 104 : 190, RW = narrow ? 120 : 240, NW = 10, GAP = 8, PAD = 2;
  const x0 = LW, x1 = W - RW - NW;
  const k = total ? Math.min((H - PAD * 2 - GAP * Math.max(0, froms.length - 1)) / total, (H - PAD * 2 - GAP * Math.max(0, tos.length - 1)) / total) : 0;
  const place = (keys: string[], tot: Map<string, number>) => {
    const used = keys.reduce((a, key) => a + (tot.get(key) ?? 0) * k, 0) + GAP * Math.max(0, keys.length - 1);
    let y = (H - used) / 2;
    return new Map(keys.map((key) => { const h = (tot.get(key) ?? 0) * k; const r = { y, h }; y += h + GAP; return [key, r] as const; }));
  };
  const fromPos = place(froms, fromTot), toPos = place(tos, toTot);
  const tone = (from: string) => TONES[Math.min(froms.indexOf(from), TONES.length - 1)]!;
  // Faixas: saem de cada tipo na ordem das obras e chegam em cada obra na ordem dos tipos (sem cruzar à toa).
  const outOff = new Map(froms.map((f) => [f, 0])), inOff = new Map(tos.map((t) => [t, 0]));
  const bands = [...links].sort((a, b) => froms.indexOf(a.from) - froms.indexOf(b.from) || tos.indexOf(a.to) - tos.indexOf(b.to)).map((l) => {
    const h = l.value * k;
    const sy = fromPos.get(l.from)!.y + outOff.get(l.from)!; outOff.set(l.from, outOff.get(l.from)! + h);
    return { ...l, key: `${l.from}→${l.to}`, h, sy, ty: 0 };
  });
  for (const b of [...bands].sort((a, c) => tos.indexOf(a.to) - tos.indexOf(c.to) || froms.indexOf(a.from) - froms.indexOf(c.from))) {
    b.ty = toPos.get(b.to)!.y + inOff.get(b.to)!; inOff.set(b.to, inOff.get(b.to)! + b.h);
  }
  const on = (b: { key: string; from: string; to: string }) => !hover || (hover.kind === "link" ? hover.key === b.key : hover.kind === "from" ? hover.key === b.from : hover.key === b.to);
  const mx = (x0 + NW + x1) / 2;
  const path = (b: (typeof bands)[number]) => {
    const a = x0 + NW, c = x1, h = Math.max(0.6, b.h);
    return `M${a},${b.sy} C${mx},${b.sy} ${mx},${b.ty} ${c},${b.ty} L${c},${b.ty + h} C${mx},${b.ty + h} ${mx},${b.sy + h} ${a},${b.sy + h} Z`;
  };
  const hb = hover?.kind === "link" ? bands.find((b) => b.key === hover.key) : null;
  const info = hb ? `${hb.from} → ${hb.to}: ${format(hb.value)} · ${total ? Math.round((hb.value / total) * 100) : 0}%`
    : hover?.kind === "from" ? `${hover.key}: ${format(fromTot.get(hover.key) ?? 0)} · ${total ? Math.round(((fromTot.get(hover.key) ?? 0) / total) * 100) : 0}% do ciclo`
    : hover?.kind === "to" ? `${hover.key}: ${format(toTot.get(hover.key) ?? 0)} · ${total ? Math.round(((toTot.get(hover.key) ?? 0) / total) * 100) : 0}% do ciclo`
    : null;
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const fill = (p: number) => `color-mix(in oklab, var(--foreground) ${Math.round(p * 100)}%, transparent)`;
  return (
    <div className="invert-scope flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 text-[11px]">
        <p className="text-muted-foreground">Tipo de benefício</p>
        <p className="min-w-0 truncate text-center">
          {info ?? <>Total do ciclo <b className="font-display text-base font-semibold tabular-nums"><CountUp value={format(total)} /></b></>}
        </p>
        <p className="text-muted-foreground">Obra</p>
      </div>
      <div ref={box} className="relative min-h-0 flex-1" onMouseLeave={() => setHover(null)}>
        {!total ? <p className="text-xs text-muted-foreground">Nenhum benefício no ciclo.</p> : (
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full overflow-visible">
            {bands.map((b, i) => (
              <path key={b.key} d={path(b)} className="ov-fade cursor-pointer" onMouseEnter={() => setHover({ kind: "link", key: b.key })}
                style={{ fill: fill(on(b) ? 0.18 + tone(b.from) * 0.5 : 0.06), transition: "fill 300ms", animationDelay: `${i * 30}ms` }}>
                <title>{`${b.from} → ${b.to}: ${format(b.value)}`}</title>
              </path>
            ))}
            {froms.map((f) => {
              const p = fromPos.get(f)!, lit = !hover || (hover.kind === "from" ? hover.key === f : hover.kind === "link" ? hb?.from === f : bands.some((b) => b.from === f && b.to === hover.key));
              return (
                <g key={f} className="cursor-pointer" onMouseEnter={() => setHover({ kind: "from", key: f })} style={{ opacity: lit ? 1 : 0.35, transition: "opacity 300ms" }}>
                  <rect x={x0} y={p.y} width={NW} height={Math.max(1, p.h)} rx={3} style={{ fill: fill(0.35 + tone(f) * 0.65) }} />
                  <text x={x0 - 8} y={p.y + p.h / 2} textAnchor="end" dominantBaseline="central" className="fill-foreground text-[11px] font-medium">
                    {cut(f, narrow ? 14 : 20)}{!narrow && <tspan className="fill-muted-foreground font-normal" dx={6}>{format(fromTot.get(f) ?? 0)}</tspan>}
                  </text>
                </g>
              );
            })}
            {tos.map((t) => {
              const p = toPos.get(t)!, lit = !hover || (hover.kind === "to" ? hover.key === t : hover.kind === "link" ? hb?.to === t : bands.some((b) => b.to === t && b.from === hover.key));
              return (
                <g key={t} className="cursor-pointer" onMouseEnter={() => setHover({ kind: "to", key: t })} style={{ opacity: lit ? 1 : 0.35, transition: "opacity 300ms" }}>
                  <rect x={x1} y={p.y} width={NW} height={Math.max(1, p.h)} rx={3} className="fill-foreground" />
                  <text x={x1 + NW + 8} y={p.y + p.h / 2} dominantBaseline="central" className="fill-foreground text-[11px] font-medium">
                    {cut(t, narrow ? 16 : 26)}{!narrow && <tspan className="fill-muted-foreground font-normal" dx={6}>{format(toTot.get(t) ?? 0)}</tspan>}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
}

const TONES = [1, 0.7, 0.5, 0.34, 0.22, 0.12];
const arcPath = (r: number, a0: number, a1: number) => {
  const p = (a: number) => `${(50 + r * Math.sin(2 * Math.PI * a)).toFixed(2)} ${(50 - r * Math.cos(2 * Math.PI * a)).toFixed(2)}`;
  const large = a1 - a0 > 0.5 ? 1 : 0;
  return `M${p(a0)} A${r} ${r} 0 ${large} 1 ${p(Math.min(a1, a0 + 0.9999))}`;
};

/** Anel dividido (top 5 + outras) com lista ao lado; passar o mouse destaca a fatia. */
export function SegmentRing({ rows, format }: { rows: { label: string; value: number }[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = rows.slice(0, 5);
  const rest = rows.slice(5).reduce((a, r) => a + r.value, 0);
  const parts = rest > 0 ? [...top, { label: "Outras", value: rest }] : top;
  const total = parts.reduce((a, r) => a + r.value, 0) || 1;
  let acc = 0;
  const segs = parts.map((r, i) => { const a0 = acc; acc += r.value / total; return { ...r, a0, a1: acc, i }; });
  const h = hover != null ? parts[hover] : null;
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3">
      <div className="relative aspect-square w-full max-h-full">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {segs.map((s) => (
            <path key={s.label} d={arcPath(38, s.a0 + 0.004, s.a1 - 0.004)} fill="none" strokeLinecap="butt"
              strokeWidth={hover === s.i ? 15 : 12} onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
              style={{ stroke: `color-mix(in oklab, var(--foreground) ${Math.round(TONES[s.i % TONES.length]! * 100)}%, var(--card))`, transition: "stroke-width 300ms cubic-bezier(0.32,0.72,0,1)" }}
              className="ov-fade" />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-sm font-semibold tabular-nums">{format(h ? h.value : total)}</span>
          <span className="max-w-[5.5rem] truncate text-[9px] text-muted-foreground">{h ? `${Math.round((h.value / total) * 100)}%` : "no ciclo"}</span>
        </div>
      </div>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {segs.map((s) => (
          <li key={s.label} onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}
            className={cn("flex items-center gap-1.5 rounded px-1 transition-colors", hover === s.i && "bg-muted")}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `color-mix(in oklab, var(--foreground) ${Math.round(TONES[s.i % TONES.length]! * 100)}%, var(--card))` }} />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <b className="tabular-nums">{format(s.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Arcos concêntricos: cada pessoa um anel, o comprimento do arco = valor ÷ maior valor (até 3/4 de volta). */
export function RadialRank({ rows, format }: { rows: { label: string; value: number }[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = rows.slice(0, 5);
  const max = Math.max(1, ...top.map((r) => r.value));
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3">
      <div className="aspect-square w-full max-h-full">
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {top.map((r, i) => {
            const rad = 44 - i * 8;
            return (
              <g key={r.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <path d={arcPath(rad, 0, 0.75)} fill="none" strokeWidth={5.5} strokeLinecap="round" className="stroke-foreground/[0.07]" />
                <path d={arcPath(rad, 0, Math.max(0.02, (r.value / max) * 0.75))} fill="none" strokeWidth={hover === i ? 7 : 5.5} strokeLinecap="round" pathLength={1}
                  className="ov-draw" style={{ stroke: `color-mix(in oklab, var(--foreground) ${Math.round(TONES[i]! * 100)}%, var(--card))`, transition: "stroke-width 300ms", animationDelay: `${i * 90}ms` }} />
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="min-w-0 space-y-1 text-[11px]">
        {top.map((r, i) => (
          <li key={r.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={cn("flex items-center gap-1.5 rounded px-1 transition-colors", hover === i && "bg-muted")}>
            <span className="w-3 shrink-0 text-[9px] font-semibold text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <b className="tabular-nums">{format(r.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

const niceStep = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
};

/**
 * VT × prêmios por dia no modelo do quadro de RDOs (Atividades): uma coluna de quadradinhos quadrados por dia do
 * ciclo, todos os dias aparecem; preenche de baixo para cima (claro = VT, meio-tom = prêmios) só o que tem valor,
 * o resto fica tracejado. 1 quadradinho = um valor "redondo" (R$ 50, 100, 250…) que faz o maior dia caber na altura.
 * Clicar num dia mostra o resumo dele; sem dia escolhido, o do ciclo.
 */
export function DayMoneyTiles({ days, format, labels = ["VT", "Prêmios"], totalLabel = "Ciclo" }: { days: Day[]; format: (v: number) => string; labels?: [string, string]; /** título do resumo sem dia escolhido */ totalLabel?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(8);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => {
      const colW = el.clientWidth / Math.max(1, days.length);
      const tile = Math.min(24, Math.max(6, colW - 4)) + 3;
      setRows(Math.max(3, Math.floor((el.clientHeight - 18) / tile)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [days.length]);
  const max = Math.max(0, ...days.map((d) => d.vt + d.prize));
  const unit = Math.max(1, niceStep(max / rows));
  const d0 = sel != null ? days[sel] : null;
  const vt = d0 ? d0.vt : days.reduce((a, d) => a + d.vt, 0);
  const prize = d0 ? d0.prize : days.reduce((a, d) => a + d.prize, 0);
  const step = days.length > 16 ? 2 : 1;
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 md:flex-row">
      <div ref={box} className="flex h-full min-h-0 min-w-0 flex-1 items-end gap-[3px] overflow-hidden">
        {days.map((d, ci) => {
          const v = Math.round(d.vt / unit), p = Math.min(rows - v, Math.round(d.prize / unit));
          return (
            <button key={d.date} type="button" onClick={() => setSel(sel === ci ? null : ci)} title={`${d.label}: ${labels[0]} ${format(d.vt)} · ${labels[1]} ${format(d.prize)}`}
              className={cn("flex h-full min-w-0 flex-1 flex-col items-stretch justify-end gap-[3px] rounded-md p-[2px] transition-colors", sel === ci && "bg-muted ring-1 ring-border")}>
              {Array.from({ length: rows }, (_, r) => {
                const fromBottom = rows - 1 - r;
                const cls = fromBottom < v ? "bg-foreground" : fromBottom < v + p ? "bg-foreground/45" : "border border-dashed border-border bg-muted/40";
                return <span key={r} className={cn("ov-grow aspect-square max-h-6 w-full shrink-0 rounded-[4px]", cls)} style={{ animationDelay: `${ci * 20 + fromBottom * 12}ms` }} />;
              })}
              <span className="mt-1 shrink-0 text-center text-[10px] tabular-nums text-muted-foreground">{ci % step === 0 || sel === ci ? d.date.slice(8, 10) : " "}</span>
            </button>
          );
        })}
      </div>
      <div className="flex w-full flex-col gap-2 border-t pt-3 text-xs md:w-44 md:border-l md:border-t-0 md:pl-4 md:pt-0">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{d0 ? d0.label : totalLabel}</p>
          <p className="font-display text-xl font-semibold tabular-nums"><CountUp value={format(vt + prize)} /></p>
        </div>
        <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-foreground" />{labels[0]}</span><b className="tabular-nums">{format(vt)}</b></p>
        <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-foreground/45" />{labels[1]}</span><b className="tabular-nums">{format(prize)}</b></p>
        <p className="mt-auto text-[10px] leading-relaxed text-muted-foreground">{d0 ? `Clique de novo para voltar ao ${totalLabel.toLowerCase()}` : "Clique num dia para ver só ele"}<br />1 quadradinho = {format(unit)}</p>
      </div>
    </div>
  );
}
