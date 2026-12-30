/**
 * Corpo dos 4 quadros de cima do dashboard do Financeiro (Resultado do período, Margem de contribuição,
 * Status gerais e Horas normais × extras). Também usados nos Resultados (01/12, a pedido: "exatamente igual
 * ao Financeiro"), cada tela com o seu cartão (link ou diálogo) por fora.
 */
import type React from "react";
import { CountUp } from "@/components/count-up";
import { StackBar } from "@/components/overview/charts";
import { MARGIN_GOAL } from "@/lib/director-overview";
import { cn } from "@/lib/utils";
import { FIN_TIP } from "@/lib/finance-glossary";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const brlK = (v: number) => Math.abs(v) >= 1e6 ? `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(v) >= 1e4 ? `R$ ${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil` : brl(v);
export const hrs = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} h`;

/** Resultado do período: Faturado, Despesas e Margem + barra empilhada das despesas sobre o faturado. */
export function ResultBody({ billed, spent, margin, tax, mo, transport, materials }: {
  billed: number; spent: number; margin: number; tax: number; mo: number; transport: number; materials: number;
}) {
  return (
    <div className="invert-scope">
      <div className="grid grid-cols-3 gap-2">
        <div><p className="text-[11px] text-foreground" title={FIN_TIP.realizado}>Realizado</p><p className="text-lg font-medium tabular-nums text-foreground"><CountUp value={brlK(billed)} /></p></div>
        <div title={FIN_TIP.despesas}><p className="text-[11px] text-foreground">Despesas</p><p className="text-lg font-medium tabular-nums text-foreground"><CountUp value={brlK(spent)} /></p></div>
        <div title={FIN_TIP.margem}><p className="text-[11px] text-foreground">Margem</p><p className={cn("text-lg font-medium tabular-nums", margin < 0 && "text-destructive")}><CountUp value={brlK(margin)} /></p></div>
      </div>
      <div className="mt-3"><StackBar strong format={brlK} base={billed} parts={[
        { label: "Impostos", value: tax, className: "bg-destructive", tip: FIN_TIP.impostos },
        { label: "Mão de obra", value: mo, className: "bg-foreground", tip: FIN_TIP.mo },
        { label: "Transporte", value: transport, className: "bg-foreground/60", tip: FIN_TIP.transporte },
        { label: "Materiais", value: materials, className: "bg-foreground/40", tip: FIN_TIP.materiais },
      ]} /></div>
    </div>
  );
}

/** Margem de contribuição: medidor de faixas + % + valor + linha de baixo (ex.: "2 de 9 abaixo da meta"). */
export function MarginBody({ pct, margin, note, dark = true }: { pct: number | null; margin: number; note: string; dark?: boolean }) {
  return (
    <div className={cn(dark && "invert-scope", "grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4")}>
      <BandGauge pct={pct} />
      <div className="min-w-0 space-y-2">
        <div><p className={cn("text-3xl font-medium leading-none tabular-nums", (pct ?? 0) < 0 && "text-destructive")}>{pct == null ? "—" : <CountUp value={`${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`} />}</p><p className="mt-1 text-sm font-medium tabular-nums">{brlK(margin)}</p><p className="text-[11px] text-muted-foreground">{note}</p></div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          {GAUGE_BANDS.map((x) => <div key={x.label} className="flex items-center gap-1.5"><span className={cn("h-1.5 w-4 rounded-full", x.cls)} />{x.label}</div>)}
        </div>
      </div>
    </div>
  );
}

/**
 * Fluxo de caixa (09/12, no lugar da Margem de contribuição): receita realizada (pedido × avanço do andamento no
 * período; mensal, contrato e serviço sem andamento = o faturado) × (1 − imposto) − despesas. Mesmo medidor da meta;
 * embaixo, realizado × faturado e o realizado a faturar.
 */
export function CashFlowBody({ pct, cash, realized, billed, shift = 0, note, dark = true, tones = [10, MARGIN_GOAL] }: {
  tones?: GaugeTones;
  pct: number | null; cash: number; realized: number; billed: number; note: string; dark?: boolean;
  /** Custo trazido (+) ou levado (−) pelo ajuste de serviços já em 100% (lib/cash-shift.ts). */
  shift?: number;
}) {
  const toBill = realized - billed;
  return (
    <div className={cn(dark && "invert-scope", "grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4")}>
      <BandGauge pct={pct} alert tones={tones} />
      <div className="min-w-0 space-y-1">
        <div>
          {/* Mesma cor do arco do indicador: vermelho até 10%, laranja até a meta, verde acima. */}
          <p className={cn("text-3xl font-medium leading-none tabular-nums", pct == null ? "" : { destructive: "text-destructive", "orange-500": "text-orange-500", success: "text-success" }[toneOf(pct, tones)])}>{pct == null ? "—" : <CountUp value={`${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`} />}</p>
          <p className={cn("mt-1 text-sm font-medium tabular-nums", cash < 0 && "text-destructive")} title={FIN_TIP.fluxoCaixa}>{brlK(cash)}</p>
          <p className="text-[11px] text-muted-foreground">{note}</p>
        </div>
        {/* Uma linha por valor (rótulo à esquerda, valor à direita): cabe sem quebrar com a Barlow normal. */}
        <div className="max-w-64 text-sm leading-5 text-muted-foreground [&>p]:gap-3">
          <p className="flex justify-between" title={FIN_TIP.realizado}><span>Realizado</span><span className="whitespace-nowrap font-medium tabular-nums text-foreground">{brlK(realized)}</span></p>
          <p className="flex justify-between" title={FIN_TIP.faturado}><span>Faturado</span><span className="whitespace-nowrap font-medium tabular-nums text-foreground">{brlK(billed)}</span></p>
          <p className="flex justify-between" title={FIN_TIP.aFaturar}><span className="whitespace-nowrap">A faturar</span><span className={cn("whitespace-nowrap font-medium tabular-nums", toBill < 0 ? "text-muted-foreground" : "text-foreground")}>{brlK(toBill)}</span></p>
        </div>
      </div>
    </div>
  );
}

/** Status gerais: pedidos até o fim do período × faturado deles, com a roda de meses à direita. */
export function StatusBody({ ordered, billedToDate, wheel, orderedNote = "em pedidos até o fim do período", filter, progress, progressNote, onProgress }: {
  ordered: number; billedToDate: number; wheel: React.ReactNode; orderedNote?: string;
  /** Embaixo dos valores (ex.: filtro de clientes do Financeiro). */
  filter?: React.ReactNode;
  /** Andamento do serviço em % (Resultados); sem ele, a linha não aparece. */
  progress?: number;
  /** Texto ao lado do % (ex.: "automático (HH)"). */
  progressNote?: string | undefined;
  /** Clique na linha do andamento (abre o lançamento do andamento). */
  onProgress?: () => void;
}) {
  const pr = progress == null ? null : Math.max(0, Math.min(100, progress));
  const progressLine = pr == null ? null : (
    <div className="space-y-1">
      <p className="flex items-baseline justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Andamento{progressNote ? ` · ${progressNote}` : ""}</span>
        <b className="text-sm font-medium tabular-nums text-foreground"><CountUp value={`${Math.round(pr)}%`} /></b>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="ov-widen h-full rounded-full bg-foreground" style={{ width: `${pr}%` }} /></div>
    </div>
  );
  return (
    <div className="grid h-full w-full grid-cols-2 items-center gap-3">
      <div className={cn("min-w-0 space-y-1.5", (filter || pr != null) && "-mt-3")}>
        <div title={FIN_TIP.pedidos}><p className="text-2xl font-medium tabular-nums"><CountUp value={brlK(ordered)} /></p><p className="text-[11px] text-muted-foreground">{orderedNote} · {ordered ? `${Math.round((billedToDate / ordered) * 100)}% faturado` : "—"}</p></div>
        <div className="flex gap-4">
          <div title={FIN_TIP.faturado}><p className="text-base font-medium tabular-nums"><CountUp value={brlK(billedToDate)} /></p><p className="text-[11px] text-muted-foreground">faturado deles</p></div>
          <div title={FIN_TIP.emAberto}><p className="text-base font-medium tabular-nums"><CountUp value={brlK(ordered - billedToDate)} /></p><p className="text-[11px] text-muted-foreground">em aberto</p></div>
        </div>
        {progressLine && (onProgress
          ? <button type="button" onClick={onProgress} title="Clique para alterar o andamento do serviço" className="block w-full rounded-md pt-1 text-left outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring">{progressLine}</button>
          : <div className="pt-1">{progressLine}</div>)}
        {filter && <div className="pt-1.5" onClick={(e) => e.stopPropagation()}>{filter}</div>}
      </div>
      {/* A roda tem cliques próprios: não deixa o clique chegar ao quadro (que pode abrir um diálogo). */}
      <div className="pointer-events-none -mb-1 -mt-9 flex h-[calc(100%+2.5rem)] min-h-0 items-center justify-center pr-9">
        <div className="pointer-events-auto flex h-full max-w-full cursor-default items-center" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{wheel}</div>
      </div>
    </div>
  );
}

/** Horas normais × extras: % de extras, totais, barra e os 3 maiores (clientes, funções…). */
/** fill: ocupa a altura do quadro (blocos maiores e até 6 semanas/meses em duas linhas). */
export function HoursBody({ n, e, top, topLabel, fill }: { n: number; e: number; top: { name: string; n: number; e: number }[]; topLabel: string; fill?: boolean }) {
  const shown = fill ? top : top.slice(0, 3);
  return (
    <div className={fill ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-2.5"}>
      <div>
        <div className="flex items-end justify-between">
          <div><p className="text-2xl font-medium tabular-nums"><CountUp value={n + e ? `${Math.round((e / (n + e)) * 100)}%` : "—"} /></p><p className="text-[11px] text-muted-foreground">das horas são extras</p></div>
          <div className="flex gap-4 text-right text-[11px]">
            <div title={FIN_TIP.horasNormais}><p className="font-medium tabular-nums text-foreground">{hrs(n)}</p><p className="flex items-center justify-end gap-1 text-muted-foreground"><span className="h-2 w-2 rounded-full bg-foreground" />normais</p></div>
            <div title={FIN_TIP.horasExtras}><p className="font-medium tabular-nums text-foreground">{hrs(e)}</p><p className="flex items-center justify-end gap-1 text-muted-foreground"><span className="h-2 w-2 rounded-full bg-destructive" />extras</p></div>
          </div>
        </div>
        <HourBar n={n} e={e} className={cn("mt-2", fill ? "h-3.5" : "h-2.5")} />
      </div>
      <div className={cn(fill && "flex min-h-0 flex-1 flex-col")}>
        <p className="mb-1.5 text-[11px] text-muted-foreground">{topLabel}</p>
        {/* fill: sem altura para duas linhas, some a segunda (nunca espreme o título do bloco). */}
        <div className={cn(fill && "min-h-[7rem] flex-1 [container-type:size] lg:min-h-0")}>
        <div className={cn("grid grid-cols-3 gap-2", fill && "h-full gap-1.5 auto-rows-[minmax(min-content,1fr)]")}>
          {shown.map((c, i) => (
            <div key={c.name} className={cn("min-w-0 rounded-lg bg-muted/50 px-2 py-1.5", fill && "flex flex-col justify-center px-2.5 py-1", fill && i >= 3 && "[@container(max-height:76px)]:hidden")} title={`${c.name}: ${hrs(c.e)} extras de ${hrs(c.n + c.e)}`}>
              <p className="shrink-0 truncate text-[11px] font-medium leading-4">{c.name}</p>
              <p className={cn("shrink-0 truncate font-medium tabular-nums", fill ? "text-base leading-[1.125rem]" : "text-sm")}>{hrs(c.e)} <span className="text-[11px] font-normal text-muted-foreground">{Math.round((c.e / Math.max(1, c.n + c.e)) * 100)}%</span></p>
              <HourBar n={c.n} e={c.e} className={cn("mt-1 shrink-0", fill ? "h-1.5" : "h-1")} delay={i * 90} />
            </div>
          ))}
          {!top.length && <p className="col-span-3 text-[11px] text-muted-foreground">Sem horas extras no período.</p>}
        </div>
        </div>
      </div>
    </div>
  );
}

/** Barra normais (preto) × extras (vermelho), proporcional ao total de horas. */
export function HourBar({ n, e, className, delay = 0 }: { n: number; e: number; className?: string; delay?: number }) {
  const t = n + e || 1;
  return (
    <div className={cn("flex overflow-hidden rounded-full bg-muted", className)} title={`Normais ${hrs(n)} · Extras ${hrs(e)}`}>
      <div className="ov-widen h-full bg-foreground" style={{ width: `${(n / t) * 100}%`, animationDelay: `${delay}ms` }} />
      <div className="ov-widen h-full bg-destructive" style={{ width: `${(e / t) * 100}%`, animationDelay: `${delay + 120}ms` }} />
    </div>
  );
}

/** Faixas do medidor da margem (tons de cinza, da pior para a melhor). */
const GAUGE_MAX = 50;
const GAUGE_BANDS = [
  { from: 0, to: 10, label: "Crítica · < 10%", cls: "bg-foreground/20", stroke: "stroke-foreground/20" },
  { from: 10, to: MARGIN_GOAL, label: `Abaixo · 10–${MARGIN_GOAL}%`, cls: "bg-foreground/45", stroke: "stroke-foreground/45" },
  { from: MARGIN_GOAL, to: 35, label: `Na meta · ${MARGIN_GOAL}–35%`, cls: "bg-foreground/75", stroke: "stroke-foreground/75" },
  { from: 35, to: GAUGE_MAX, label: "Ótima · > 35%", cls: "bg-foreground", stroke: "stroke-foreground" },
];
/** Medidor de ponteiro moderno (gauge do Excel repaginado): faixas arredondadas com respiro, agulha fina e valor no centro.
 * alert: abaixo da meta, o arco que acompanha o ponteiro fica vermelho; o ponteiro continua na cor do texto (Fluxo de caixa). */
/** Faixas de cor do Resultado Real: [vermelho abaixo de, laranja abaixo de]; acima disso, verde.
 *  Resultados: 10% e a meta. Financeiro (pedido do usuário, 30/12): 0% e 10%. */
export type GaugeTones = readonly [number, number];
const toneOf = (pct: number, [red, orange]: GaugeTones) => (pct < red ? "destructive" : pct < orange ? "orange-500" : "success");
export function BandGauge({ pct, alert, tones = [10, MARGIN_GOAL] }: { pct: number | null; alert?: boolean; tones?: GaugeTones }) {
  const cx = 80, cy = 78, r = 60;
  const pt = (v: number, rr: number) => { const a = Math.PI * (1 - Math.max(0, Math.min(GAUGE_MAX, v)) / GAUGE_MAX); return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)] as const; };
  const arc = (a: number, b: number) => { const [x1, y1] = pt(a, r), [x2, y2] = pt(b, r); return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`; };
  const v = pct ?? 0;
  // Com alerta (Fluxo de caixa), o arco do valor muda de cor: vermelho até 10%, laranja até a meta (23%), verde acima.
  const arcCls = !alert || pct == null ? "stroke-foreground/70" : { destructive: "stroke-destructive", "orange-500": "stroke-orange-500", success: "stroke-success" }[toneOf(pct, tones)];
  const ang = -90 + (Math.max(0, Math.min(GAUGE_MAX, v)) / GAUGE_MAX) * 180;
  return (
    <div className="relative">
      <svg viewBox="0 0 160 92" className="h-[8.75rem] w-auto overflow-visible">
        {GAUGE_BANDS.map((b, i) => <path key={b.label} d={arc(b.from + 1.6, b.to - 1.6)} pathLength={1} fill="none" strokeWidth="11" strokeLinecap="round" className={cn("ov-draw", b.stroke)} style={{ animationDelay: `${i * 140}ms` }} />)}
        {Array.from({ length: 26 }, (_, i) => i * 2).map((t) => { const [x1, y1] = pt(t, r - 11), [x2, y2] = pt(t, r - (t % 10 ? 14 : 17)); return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-foreground/30" strokeWidth={t % 10 ? 0.6 : 1} />; })}
        {[0, 10, MARGIN_GOAL, 35, GAUGE_MAX].map((t) => { const [x, y] = pt(t, r + 12); return <text key={t} x={x} y={y + 2} textAnchor="middle" className="fill-muted-foreground text-[7.5px]">{t}%</text>; })}
        {/* Arco do valor (de 0 até o %), por dentro das marcas. */}
        {v > 0 && (() => { const ri = r - 24, e = Math.max(0.5, Math.min(GAUGE_MAX, v)); const [x1, y1] = pt(0, ri), [x2, y2] = pt(e, ri);
          return <path d={`M ${x1} ${y1} A ${ri} ${ri} 0 0 1 ${x2} ${y2}`} pathLength={1} fill="none" strokeWidth="3" strokeLinecap="round" className={cn("ov-draw", arcCls)} />; })()}
        <g className="gauge-needle" style={{ transform: `rotate(${ang}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
          {/* Ponteiro afilado: base larga no cubo, ponta fina chegando às marcas. */}
          <path d={`M ${cx - 3.6} ${cy} Q ${cx - 1.2} ${cy - r * 0.55} ${cx} ${cy - r + 14} Q ${cx + 1.2} ${cy - r * 0.55} ${cx + 3.6} ${cy} Z`}
            className="fill-foreground" />
        </g>
        {/* Cubo: anel na cor do ponteiro e miolo vazado. */}
        <circle cx={cx} cy={cy} r="7" className="fill-foreground" />
        <circle cx={cx} cy={cy} r="2.6" className="fill-card" />
      </svg>
    </div>
  );
}
