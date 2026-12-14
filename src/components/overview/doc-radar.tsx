/**
 * Radar de vencimentos (widget principal do dashboard de Documentos): cada documento de um colaborador ativo é um
 * ponto; o setor diz o tipo (ASO, Integração, Treinamento) e a distância do centro, quantos dias faltam (0 a 90).
 * Vencidos ficam no núcleo. Um feixe gira como num radar. Cores semânticas para o quadro claro.
 * 14/12 (pedido do usuário: "muito simples"): faixas de 30/60/90 dias, moldura com marcas de grau, feixe com rastro em
 * degradê, núcleo em anel, rótulos com a quantidade de cada setor e anel nos documentos que vencem em até 30 dias.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type RadarDoc = { id: string; kind: "aso" | "integracao" | "treinamento"; person: string; doc: string; days: number; expires: string };
const KINDS: { key: RadarDoc["kind"]; label: string; a0: number }[] = [
  { key: "aso", label: "ASO", a0: -90 }, { key: "integracao", label: "Integração", a0: 30 }, { key: "treinamento", label: "Treinamento", a0: 150 },
];
const C = 200, R0 = 46, R1 = 186, MAXD = 90;
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const countOf = (docs: RadarDoc[], k: RadarDoc["kind"]) => {
  const l = docs.filter((d) => d.kind === k);
  return { late: l.filter((d) => d.days < 0).length, soon: l.filter((d) => d.days >= 0 && d.days <= 30).length, mid: l.filter((d) => d.days > 30).length };
};

/** Resumo por tipo (vencidos / até 30d / 31–90d), usado ao lado do radar. */
export function RadarSummary({ docs }: { docs: RadarDoc[] }) {
  return (
    <div className="shrink-0">
      <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_repeat(3,2.6rem)] gap-1 text-right text-[11px] text-muted-foreground">
        <span className="text-left">Documento</span><span>Vencidos</span><span>Até 30d</span><span>31–90d</span>
      </div>
      <div className="space-y-1.5">
        {KINDS.map((k, i) => {
          const c = countOf(docs, k.key);
          return (
            <div key={k.key} className="ov-fade grid grid-cols-[minmax(0,1fr)_repeat(3,2.6rem)] items-center gap-1 text-right text-sm tabular-nums" style={{ animationDelay: `${i * 120}ms` }}>
              <p className="truncate text-left text-xs font-medium text-foreground">{k.label}</p>
              <b className="font-display text-destructive" title="Vencidos">{c.late}</b>
              <b className="font-display text-foreground" title="Vencem em até 30 dias">{c.soon}</b>
              <b className="font-display text-foreground/70" title="Vencem entre 31 e 90 dias">{c.mid}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const HIT = 9; // raio (unidades do SVG) para juntar pontos aglomerados

export function DocRadar({ docs, summary = true }: { docs: RadarDoc[]; summary?: boolean }) {
  const [hover, setHover] = useState<RadarDoc[] | null>(null);
  const [pinned, setPinned] = useState<RadarDoc[] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Roda do mouse sobre o radar rola a lista aberta (o balão não recebe o mouse enquanto é só "hover").
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      const l = listRef.current;
      if (!l || l.scrollHeight <= l.clientHeight) return;
      e.preventDefault();
      l.scrollTop += e.deltaY;
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);
  const pts = useMemo(() => docs.map((d) => {
    const k = KINDS.find((x) => x.key === d.kind);
    if (!k) return null;
    const h = hash(d.id);
    const ang = ((k.a0 + 6 + (h % 1080) / 10) * Math.PI) / 180;
    // Vencidos: num anel dentro do núcleo, em volta do número (antes caíam em cima dele).
    const r = d.days < 0 ? R0 - 17 + ((h >> 3) % 5) : R0 + (Math.min(d.days, MAXD) / MAXD) * (R1 - R0);
    return { d, x: C + r * Math.cos(ang), y: C + r * Math.sin(ang), ang };
  }).filter((point) => point !== null), [docs]);
  const near = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current; const m = svg?.getScreenCTM();
    if (!svg || !m) return [];
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return pts.map((p) => ({ p, dist: Math.hypot(p.x - pt.x, p.y - pt.y) })).filter((x) => x.dist <= HIT)
      .sort((a, b) => a.dist - b.dist).map((x) => x.p.d);
  };
  const shown = pinned ?? hover;
  const ids = new Set((shown ?? []).map((x) => x.id));
  const late = docs.filter((d) => d.days < 0).length;
  return (
    <div className="relative flex h-full min-h-0 flex-col gap-2">
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <svg ref={svgRef} viewBox="-34 -34 468 468" className="h-full max-h-full w-auto max-w-full cursor-crosshair overflow-visible"
          onMouseMove={(e) => { const l = near(e); setHover(l.length ? l : null); }} onMouseLeave={() => setHover(null)}
          onClick={(e) => { const l = near(e); setPinned(l.length ? l : null); }}>
          {/* Faixas de 0–30, 30–60 e 60–90 dias (mais forte perto do centro = mais urgente). */}
          {[90, 60, 30].map((dd, i) => <circle key={dd} cx={C} cy={C} r={R0 + (dd / MAXD) * (R1 - R0)} className={cn(["fill-foreground/[0.025]", "fill-foreground/[0.035]", "fill-foreground/[0.05]"][i], "stroke-foreground/15")} />)}
          {/* Moldura de instrumento: marcas a cada 5° (longas a cada 30°). */}
          <circle cx={C} cy={C} r={R1 + 7} fill="none" className="stroke-foreground/20" />
          {Array.from({ length: 72 }, (_, i) => {
            const a = (i * 5 * Math.PI) / 180, long = i % 6 === 0;
            return <line key={i} x1={C + (R1 + 7) * Math.cos(a)} y1={C + (R1 + 7) * Math.sin(a)} x2={C + (R1 + (long ? 15 : 11)) * Math.cos(a)} y2={C + (R1 + (long ? 15 : 11)) * Math.sin(a)} className={long ? "stroke-foreground/35" : "stroke-foreground/15"} />;
          })}
          {KINDS.map((k) => {
            const a = (k.a0 * Math.PI) / 180;
            const am = ((k.a0 + 60) * Math.PI) / 180;
            const n = docs.filter((d) => d.kind === k.key).length;
            const lx = C + (R1 + 30) * Math.cos(am), ly = C + (R1 + 30) * Math.sin(am);
            return (
              <g key={k.key}>
                <line x1={C + R0 * Math.cos(a)} y1={C + R0 * Math.sin(a)} x2={C + (R1 + 7) * Math.cos(a)} y2={C + (R1 + 7) * Math.sin(a)} className="stroke-foreground/20" />
                <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-[12px] font-medium">
                  {k.label}<tspan className="fill-foreground/50 font-normal" dx="4">{n}</tspan>
                </text>
              </g>
            );
          })}
          {[30, 60, 90].map((dd) => {
            const y = C - (R0 + (dd / MAXD) * (R1 - R0));
            return <text key={dd} x={C + 4} y={y + 12} className="fill-foreground/45 text-[11px] tabular-nums">{dd} d</text>;
          })}
          {/* Feixe: rastro em degradê (fatias cada vez mais claras) e a borda de ataque marcada. */}
          <g className="radar-sweep text-foreground" style={{ transformOrigin: `${C}px ${C}px` }}>
            {Array.from({ length: 14 }, (_, i) => {
              const a0 = -(i + 1) * 0.045, a1 = -i * 0.045;
              return <path key={i} d={`M ${C} ${C} L ${C + R1 * Math.cos(a1)} ${C + R1 * Math.sin(a1)} A ${R1} ${R1} 0 0 0 ${C + R1 * Math.cos(a0)} ${C + R1 * Math.sin(a0)} Z`} className="fill-foreground" fillOpacity={0.13 * (1 - i / 14)} />;
            })}
            <line x1={C} y1={C} x2={C + R1} y2={C} className="stroke-foreground/70" strokeWidth={1.25} />
            <circle cx={C + R1} cy={C} r={2.5} className="fill-foreground" />
          </g>
          {/* Núcleo: vencidos. */}
          <circle cx={C} cy={C} r={R0 - 6} className={cn("fill-card", late ? "stroke-destructive/70" : "stroke-foreground/25")} strokeWidth={1.5} />
          <circle cx={C} cy={C} r={R0 - 12} fill="none" className={late ? "stroke-destructive/25" : "stroke-foreground/10"} strokeDasharray="2 3" />
          {pts.map(({ d, x, y, ang }) => {
            const delay = `${Math.round(((((ang * 180) / Math.PI) % 360) + 360) % 360 * (6000 / 360))}ms`;
            const soon = d.days >= 0 && d.days <= 30;
            return (
              <g key={d.id} className="pointer-events-none">
                {/* Até 30 dias: anel em volta do ponto. */}
                {soon && <circle cx={x} cy={y} r={6} fill="none" className="radar-dot stroke-foreground/30" style={{ animationDelay: delay }} />}
                <circle cx={x} cy={y} r={ids.has(d.id) ? 5.5 : d.days < 0 ? 4 : soon ? 3.4 : 2.8}
                  className={cn("radar-dot transition-all", ids.has(d.id) && "stroke-background stroke-[1.5]", d.days < 0 ? "fill-destructive" : soon ? "fill-foreground" : "fill-foreground/40")}
                  style={{ animationDelay: delay }} />
              </g>
            );
          })}
          <text x={C} y={C + 3} textAnchor="middle" className={cn("font-display text-[26px] font-medium tabular-nums", late ? "fill-destructive" : "fill-foreground")}>{late}</text>
          <text x={C} y={C + 18} textAnchor="middle" className="fill-foreground/60 text-[11px]">vencidos</text>
        </svg>
      </div>
      {summary && <div className="border-t border-foreground/15 pt-2"><RadarSummary docs={docs} /></div>}
      {shown && (
        <div ref={listRef} className={cn("absolute inset-x-0 bottom-2 max-h-48 overflow-y-auto rounded-lg border border-foreground/20 bg-background p-2.5 text-[11px] shadow-lg", !pinned && "pointer-events-none")} role="tooltip">
          {shown.length > 1 && <p className="mb-1 flex justify-between text-[11px] text-muted-foreground"><span>{shown.length} documentos neste ponto</span>{pinned && <button type="button" className="hover:text-foreground" onClick={() => setPinned(null)}>Fechar</button>}</p>}
          {shown.map((x) => (
            <div key={x.id} className="border-b border-border py-1 last:border-0">
              <p className="truncate font-medium">{x.person}</p>
              <p className="truncate text-foreground/70">{x.doc}</p>
              <p className={cn("tabular-nums", x.days < 0 ? "text-destructive" : "text-foreground/70")}>{x.days < 0 ? `Venceu em ${br(x.expires)}` : `Vence em ${br(x.expires)} · ${x.days} d`}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
