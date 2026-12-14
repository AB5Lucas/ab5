import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { labelFits } from "@/components/overview/remuneracao-charts";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { squarify } from "@/components/overview/remuneracao-charts";
import { cn } from "@/lib/utils";

/** Tamanho real (px) de um elemento, para desenhar SVG sem distorcer. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize((s) => (Math.abs(s.w - el.clientWidth) > 2 || Math.abs(s.h - el.clientHeight) > 2 ? { w: el.clientWidth, h: el.clientHeight } : s)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type BeltStage = { label: string; value: number | string; sub: string; chips: { text: string; hot?: boolean }[]; to: string; linkLabel: string };

/**
 * Esteira de compras (quadro principal preto do dashboard de Compras): uma esteira por etapa, da esquerda para a direita,
 * desenhada em sequência; caixas (SCs) correm, pulam o sensor de cada etapa e caem no carrinho.
 * Cada etapa (e o carrinho) é um link para a aba correspondente. Desenhado em currentColor (branco no quadro preto).
 */
export function PurchaseBelt({ stages, cart }: { stages: BeltStage[]; cart: BeltStage }) {
  const [run, setRun] = useState(0);
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const motions = useRef<(SVGAnimateMotionElement | null)[]>([]);
  const groups = useRef<(SVGGElement | null)[]>([]);
  const n = stages.length, cols = n + 1.1, step = 0.45, done = 0.2 + n * step;
  const BOXES = 7, DUR = 9;
  useEffect(() => {
    if (!W || reduced()) return;
    const ts = Array.from({ length: BOXES }, (_, b) => window.setTimeout(() => {
      groups.current[b]?.setAttribute("opacity", "1");
      try { motions.current[b]?.beginElement(); } catch { /* navegador sem SMIL */ }
    }, (done + 0.3 + b * (DUR / BOXES)) * 1000));
    return () => ts.forEach(clearTimeout);
  }, [W, run, done]);

  const cw = W / cols, y = H - 40, top = y - 6, cx = cw * n + cw * 0.42;
  const ln = (k: string, x1: number, y1: number, x2: number, y2: number, w: number, at: number, d: number, op = 1) => (
    <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeOpacity={op} strokeWidth={w} strokeLinecap="round" className="andam-draw"
      style={{ ["--len" as string]: Math.hypot(x2 - x1, y2 - y1), ["--at" as string]: `${at}s`, ["--d" as string]: `${d}s` }} />
  );
  const by = y - 9;
  let path = `M12 ${by}`;
  for (let i = 1; i < n; i++) { const x = i * cw + 12; path += ` L${x - 10} ${by} Q${x} ${by - 22} ${x + 12} ${by}`; }
  path += ` L${cw * n + 12} ${by} Q${cx - 12} ${by - 30} ${cx - 2} ${top + 14}`;

  const all = [...stages, cart];
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <button type="button" onClick={() => setRun((r) => r + 1)}
        className="absolute bottom-0 right-0 z-10 rounded-full border border-background/25 px-2.5 py-0.5 text-[11px] text-background/70 transition-colors hover:text-background">
        Rodar de novo
      </button>
      {/* Números das etapas em cima (compactos) e a esteira embaixo, no resto da altura; cada coluna inteira é o link da etapa. */}
      <div ref={ref} className="relative grid min-h-[10rem] flex-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr)) minmax(0, 1.1fr)` }}>
        <Fragment key={run}>
        {W > 0 && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            <line x1={4} y1={y + 36} x2={W - 4} y2={y + 36} stroke="currentColor" strokeOpacity={0.3} strokeWidth={1.5} className="andam-fade" />
            {stages.map((_, i) => {
              const t = 0.2 + i * step, xa = i * cw + 12, xb = (i + 1) * cw - 2;
              const nr = Math.max(4, Math.round((xb - xa) / 22));
              return (
                <g key={i}>
                  {ln("b", xa, y, xb, y, 3.5, t, 0.4)}
                  {ln("r", xa, y + 9, xb, y + 9, 1.2, t + 0.1, 0.35, 0.45)}
                  {Array.from({ length: nr + 1 }, (_, k) => {
                    const x = xa + k * ((xb - xa) / nr);
                    return (
                      <g key={k} className="andam-fade" style={{ ["--at" as string]: `${t + 0.15 + k * 0.015}s` }}>
                        <g className="esteira-spin">
                          <circle cx={x} cy={y + 4.5} r={3.4} fill="none" stroke="currentColor" strokeWidth={1.2} />
                          <line x1={x - 2.4} y1={y + 4.5} x2={x + 2.4} y2={y + 4.5} stroke="currentColor" />
                        </g>
                      </g>
                    );
                  })}
                  {ln("l1", xa + 10, y + 10, xa + 4, y + 34, 2, t + 0.25, 0.2, 0.55)}
                  {ln("l2", xb - 10, y + 10, xb - 4, y + 34, 2, t + 0.25, 0.2, 0.55)}
                  {ln("p", xa + 2, y - 2, xa + 2, y - 30, 2, t + 0.3, 0.2, 0.7)}
                  <circle cx={xa + 2} cy={y - 32} r={3} fill="currentColor" className="andam-fade" style={{ ["--at" as string]: `${t + 0.45}s` }} />
                </g>
              );
            })}
            <g className="andam-fade" style={{ ["--at" as string]: `${done}s` }} fill="none" stroke="currentColor">
              <path d={`M${cx - 46} ${top - 6} L${cx - 34} ${top - 6} L${cx - 26} ${top + 26} L${cx + 30} ${top + 26} L${cx + 40} ${top} L${cx - 30} ${top}`} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
              {[1, 2, 3].map((k) => <line key={k} x1={cx - 30 + k * 16} y1={top + 2} x2={cx - 28 + k * 16} y2={top + 24} strokeOpacity={0.5} />)}
              {[cx - 18, cx + 22].map((x) => <circle key={x} cx={x} cy={top + 35} r={4.5} fill="currentColor" stroke="none" />)}
            </g>
            {Array.from({ length: BOXES }, (_, b) => (
              <g key={b} ref={(e) => { groups.current[b] = e; }} opacity={0}>
                <rect x={-11} y={-10} width={22} height={16} rx={2.5} fill="currentColor" />
                <line x1={-6} y1={-5} x2={6} y2={-5} className="stroke-foreground" strokeWidth={1.2} />
                <line x1={-6} y1={-1.5} x2={2} y2={-1.5} className="stroke-foreground" strokeWidth={1.2} />
                <animateMotion ref={(e) => { motions.current[b] = e as SVGAnimateMotionElement | null; }} path={path} dur={`${DUR}s`} repeatCount="indefinite" begin="indefinite" />
              </g>
            ))}
          </svg>
        )}
        {all.map((s, i) => {
          const isCart = i === n;
          return (
            <Link key={s.label} to={s.to as never} title={s.linkLabel} aria-label={`${s.label}: ${s.value} ${s.sub}. ${s.linkLabel}`}
              className="esteira-stage group relative z-[1] flex min-w-0 flex-col gap-0.5 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-background/10 focus-visible:bg-background/10 focus-visible:outline-none"
              style={{ animationDelay: `${0.45 + i * step}s` }}>
              <span className="flex items-center justify-between gap-2 text-[11px] text-background/60">
                <span className="truncate">{isCart ? s.label : `${i + 1} · ${s.label}`}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 -translate-x-1 translate-y-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
              </span>
              <span className="flex min-w-0 items-baseline gap-1.5">
                <span className={cn("shrink-0 font-display font-semibold leading-none tabular-nums", isCart ? "text-[clamp(1.35rem,3vh,2rem)]" : "text-[clamp(1.6rem,3.6vh,2.4rem)]")}>
                  <CountUp value={s.value} duration={1100} />
                </span>
                <span className="truncate text-[11px] text-background/75">{s.sub}</span>
              </span>
              {s.chips.length > 0 && (
                <span className="flex max-h-[2.6rem] flex-wrap gap-1 overflow-hidden">
                  {s.chips.map((c) => <span key={c.text} className={cn("whitespace-nowrap rounded-full px-1.5 py-px text-[11px]", c.hot ? "bg-destructive text-white" : "bg-background/15")}>{c.text}</span>)}
                </span>
              )}
            </Link>
          );
        })}
        </Fragment>
      </div>
    </div>
  );
}

const TONE = (pct: number) => `color-mix(in oklab, var(--foreground) ${pct}%, var(--card))`;

/** Medidor do Controle de prazo: arco dividido (dentro, no limite, fora, sem prazo) e ponteiro na fração dentro do prazo. */
export function DeadlineGauge({ parts, total }: { parts: { label: string; value: number; fill: string }[]; total: number }) {
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const dentro = parts[0]?.value ?? 0;
  const pct = total ? (dentro / total) * 100 : 0;
  const r = Math.max(10, Math.min(W / 2 - 8, H - 34)), cx = W / 2, cy = H - 26, sw = Math.max(10, r * 0.2);
  const nw = Math.max(3.6, r * 0.045); // meia largura da base do ponteiro
  const pt = (a: number, rr: number) => `${cx + rr * Math.cos(a)} ${cy - rr * Math.sin(a)}`;
  let a0 = Math.PI;
  return (
    <div ref={ref} className="relative min-h-[5rem] flex-1">
      {W > 0 && (
        <svg className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={`${Math.round(pct)}% das SCs abertas dentro do prazo`}>
          <defs><pattern id="dl-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--card)" /><rect width="2" height="5" fill="var(--foreground)" /></pattern></defs>
          {total === 0 && <path d={`M${pt(Math.PI, r)} A${r} ${r} 0 0 1 ${pt(0, r)}`} fill="none" stroke="var(--muted)" strokeWidth={sw} />}
          {parts.map((p, i) => {
            if (!p.value) return null;
            const a1 = a0 - (p.value / total) * Math.PI;
            const d = `M${pt(a0 - 0.012, r)} A${r} ${r} 0 0 1 ${pt(a1 + 0.012, r)}`;
            a0 = a1;
            return <path key={p.label} d={d} fill="none" stroke={p.fill} strokeWidth={sw} className="andam-fade" style={{ ["--at" as string]: `${i * 0.12}s` }}><title>{`${p.label}: ${p.value}`}</title></path>;
          })}
          <g className="esteira-needle" style={{ transform: `rotate(${(pct / 100) * 180}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
            {/* Ponteiro afilado (mesmo desenho do Financeiro): base larga no cubo, ponta fina. */}
            <path d={`M ${cx} ${cy - nw} Q ${cx - r * 0.45} ${cy - nw / 3} ${cx - r * 0.8} ${cy} Q ${cx - r * 0.45} ${cy + nw / 3} ${cx} ${cy + nw} Z`} fill="var(--foreground)" />
          </g>
          <circle cx={cx} cy={cy} r={nw * 2} fill="var(--foreground)" />
          <circle cx={cx} cy={cy} r={nw * 0.75} fill="var(--card)" />
          <text x={cx} y={cy + 22} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">
            <tspan className="font-display" fontWeight={600} fontSize={20} fill="var(--foreground)">{Math.round(pct)}%</tspan> dentro do prazo · {total} {total === 1 ? "aberta" : "abertas"}
          </text>
        </svg>
      )}
    </div>
  );
}

/** Rosca em partes (ex.: dentro, no limite e acima da verba) com o texto no meio. */
export function PartsDonut({ parts, center, sub, className }: { parts: { label: string; value: number; fill: string }[]; center: string; sub: string; className?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  let off = 0;
  return (
    <svg viewBox="0 0 120 120" className={cn("h-[clamp(84px,12vh,118px)] w-[clamp(84px,12vh,118px)] shrink-0", className)} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
      <defs><pattern id="pd-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="var(--card)" /><rect width="1.6" height="4" fill="var(--foreground)" /></pattern></defs>
      <circle cx="60" cy="60" r="46" fill="none" stroke="var(--muted)" strokeWidth="14" />
      {total > 0 && parts.map((p, i) => {
        if (!p.value) return null;
        const len = Math.max(0.5, (p.value / total) * 100 - 0.8), o = off; off += (p.value / total) * 100;
        return <circle key={p.label} cx="60" cy="60" r="46" fill="none" stroke={p.fill} strokeWidth="14" pathLength={100} strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={-o}
          transform="rotate(-90 60 60)" className="andam-fade" style={{ ["--at" as string]: `${0.2 + i * 0.25}s` }}><title>{`${p.label}: ${p.value}`}</title></circle>;
      })}
      <text x="60" y="60" textAnchor="middle" className="fill-foreground font-display" fontSize="24" fontWeight="600">{center}</text>
      <text x="60" y="75" textAnchor="middle" className="fill-muted-foreground" fontSize="10">{sub}</text>
    </svg>
  );
}
export const DONUT_FILLS = { solid: "var(--foreground)", mid: TONE(40), hatch: "url(#pd-hatch)", light: "var(--muted)" };
export const GAUGE_FILLS = { solid: "var(--foreground)", mid: TONE(40), hatch: "url(#dl-hatch)", light: "var(--muted)" };

/** Mapa de blocos genérico (área = valor); cada bloco é um link. Rodapé mostra o bloco sob o mouse. */
export function LinkTreemap({ rows, to, unit, footer }: { rows: { label: string; value: number }[]; to: string; unit: [string, string]; footer: ReactNode }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const top = rows.slice(0, 9), rest = rows.slice(9);
  const items = rest.length ? [...top, { label: `Outras (${rest.length})`, value: rest.reduce((a, r) => a + r.value, 0) }] : top;
  const total = items.reduce((a, r) => a + r.value, 0);
  const rects = w > 0 ? squarify(items, 0, 0, w, h) : [];
  const TONES = [100, 72, 58, 46, 36, 28, 21, 15, 11, 8];
  const hv = hover != null ? items[hover] : null;
  const u = (v: number) => (v === 1 ? unit[0] : unit[1]);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={ref} className="relative min-h-[9rem] flex-1" onMouseLeave={() => setHover(null)}>
        {rects.map((r) => {
          const tone = TONES[Math.min(r.i, TONES.length - 1)]!;
          const darkTile = tone >= 46;
          const big = r.w > 70 && r.h > 40, mid = r.w > 26 && r.h > 22;
          return (
            <Link key={r.label} to={to as never} onMouseEnter={() => setHover(r.i)} title={`${r.label}: ${r.value} ${u(r.value)} · ${total ? Math.round((r.value / total) * 100) : 0}%`}
              className={cn("ov-fade absolute flex flex-col justify-between overflow-hidden rounded-lg p-2 transition-opacity duration-300", darkTile ? "text-background" : "text-foreground", hover != null && hover !== r.i && "opacity-45")}
              style={{ left: r.x + 1.5, top: r.y + 1.5, width: Math.max(0, r.w - 3), height: Math.max(0, r.h - 3), animationDelay: `${r.i * 70}ms`, background: TONE(tone) }}>
              {mid && <span className={cn("font-display font-semibold leading-none tabular-nums", big ? "text-xl" : "text-sm", r.i === 0 && "text-destructive")}>{r.value}</span>}
              {/* V6 (14/12): nome em até 2 linhas, sem reticências; se não cabe nem assim, só o número (nome no mouse). */}
              {big && labelFits(r.label, r.w - 12) && <span className="line-clamp-2 text-[11px] leading-tight">{r.label.replace(/\//g, "/\u200b")}</span>}
            </Link>
          );
        })}
      </div>
      <p className="truncate text-[11px] text-muted-foreground">
        {hv ? <><b className="text-foreground">{hv.label}</b> · {hv.value} {u(hv.value)} · {total ? Math.round((hv.value / total) * 100) : 0}%</> : footer}
      </p>
    </div>
  );
}

/**
 * Pareto (Compras lançadas por cliente): colunas da maior para a menor ocupando o quadro inteiro, com a linha do
 * acumulado em %. Passar o mouse numa coluna mostra valor, % e acumulado no rodapé.
 */
export function ParetoColumns({ rows, format, max: maxCols = 9, footer }: { rows: { label: string; value: number }[]; format: (v: number) => string; max?: number; footer: ReactNode }) {
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const top = rows.slice(0, maxCols - 1), rest = rows.slice(maxCols - 1);
  const items = rest.length > 1 ? [...top, { label: `Outros (${rest.length})`, value: rest.reduce((a, r) => a + r.value, 0) }] : rows.slice(0, maxCols);
  const total = items.reduce((a, r) => a + r.value, 0) || 1;
  const vmax = Math.max(1, ...items.map((r) => r.value));
  let acc = 0;
  const cum = items.map((r) => (acc += r.value) / total);
  const n = items.length, cw = W / Math.max(1, n), padTop = 18;
  const yOf = (f: number) => padTop + (1 - f) * (H - padTop);
  const pts = cum.map((c, i) => [i * cw + cw / 2, yOf(c)] as const);
  const hv = hover != null ? items[hover] : null;
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="relative min-h-[8rem] flex-1" onMouseLeave={() => setHover(null)}>
        <div ref={ref} className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {items.map((r, i) => {
            const pct = (r.value / vmax) * 100;
            return (
              <div key={r.label} onMouseEnter={() => setHover(i)} className={cn("relative flex flex-col justify-end px-[12%] transition-opacity duration-300", hover != null && hover !== i && "opacity-40")}
                title={`${r.label}: ${format(r.value)} · ${Math.round((r.value / total) * 100)}% · acumulado ${Math.round(cum[i]! * 100)}%`}>
                <span className="mb-0.5 truncate text-center text-[11px] font-medium tabular-nums">{format(r.value)}</span>
                <span className="ov-grow block w-full rounded-t-md" style={{ height: `calc(${pct}% - ${(pct / 100) * (padTop + 2)}px)`, minHeight: 3, animationDelay: `${i * 70}ms`,
                  background: i === n - 1 && rest.length > 1 ? "repeating-linear-gradient(135deg, var(--foreground) 0 2px, transparent 2px 5px)" : `color-mix(in oklab, var(--foreground) ${Math.max(14, 100 - i * 10)}%, var(--card))` }} />
              </div>
            );
          })}
        </div>
        {W > 0 && n > 1 && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            {[0.5, 0.8].map((f) => <line key={f} x1={0} x2={W} y1={yOf(f)} y2={yOf(f)} stroke="var(--border)" strokeDasharray="3 3" />)}
            {[0.5, 0.8].map((f) => <text key={`t${f}`} x={W - 2} y={yOf(f) - 3} textAnchor="end" fontSize={9.5} fill="var(--muted-foreground)">{f * 100}%</text>)}
            <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--destructive)" strokeWidth={1.6} strokeDasharray="4 3" className="andam-fade" style={{ ["--at" as string]: "0.6s" }} />
            {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={hover === i ? 4 : 2.8} fill="var(--card)" stroke="var(--destructive)" strokeWidth={1.5} className="andam-fade" style={{ ["--at" as string]: `${0.6 + i * 0.05}s` }} />)}
          </svg>
        )}
      </div>
      <div className="grid shrink-0" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {items.map((r, i) => <span key={r.label} className={cn("truncate px-0.5 text-center text-[11px]", hover === i ? "font-medium text-foreground" : "text-muted-foreground")}>{r.label}</span>)}
      </div>
      <p className="truncate text-[11px] text-muted-foreground">
        {hv ? <><b className="text-foreground">{hv.label}</b> · {format(hv.value)} · {Math.round((hv.value / total) * 100)}% · acumulado {Math.round(cum[hover!]! * 100)}%</> : footer}
      </p>
    </div>
  );
}
