/**
 * Radar de vencimentos (widget principal do dashboard de Documentos): cada documento de um colaborador ativo é um
 * ponto; o setor diz o tipo (ASO, Integração, Treinamento) e a distância do centro, quantos dias faltam (0 a 90).
 * Vencidos ficam no núcleo. Um feixe gira como num radar. Cores semânticas para o quadro claro.
 */
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export type RadarDoc = { id: string; kind: "aso" | "integracao" | "treinamento"; person: string; doc: string; days: number; expires: string };
const KINDS: { key: RadarDoc["kind"]; label: string; a0: number }[] = [
  { key: "aso", label: "ASO", a0: -90 }, { key: "integracao", label: "Integração", a0: 30 }, { key: "treinamento", label: "Treinamento", a0: 150 },
];
const C = 200, R0 = 46, R1 = 186, MAXD = 90;
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function DocRadar({ docs }: { docs: RadarDoc[] }) {
  const [hover, setHover] = useState<RadarDoc | null>(null);
  const pts = useMemo(() => docs.map((d) => {
    const k = KINDS.find((x) => x.key === d.kind);
    if (!k) return null;
    const h = hash(d.id);
    const ang = ((k.a0 + 6 + (h % 1080) / 10) * Math.PI) / 180;
    const r = d.days < 0 ? 8 + ((h >> 3) % 30) : R0 + (Math.min(d.days, MAXD) / MAXD) * (R1 - R0);
    return { d, x: C + r * Math.cos(ang), y: C + r * Math.sin(ang), ang };
  }).filter((point) => point !== null), [docs]);
  const count = (k: RadarDoc["kind"]) => {
    const l = docs.filter((d) => d.kind === k);
    return { late: l.filter((d) => d.days < 0).length, soon: l.filter((d) => d.days >= 0 && d.days <= 30).length, mid: l.filter((d) => d.days > 30).length };
  };
  const late = docs.filter((d) => d.days < 0).length;
  return (
    <div className="relative flex h-full min-h-0 flex-col gap-2">
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <svg viewBox="0 0 400 400" className="h-full max-h-full w-auto max-w-full overflow-visible">
          {[30, 60, 90].map((dd) => <circle key={dd} cx={C} cy={C} r={R0 + (dd / MAXD) * (R1 - R0)} fill="none" className="stroke-foreground/20" strokeDasharray={dd === 90 ? undefined : "2 4"} />)}
          <circle cx={C} cy={C} r={R0 - 4} className="fill-destructive/15 stroke-destructive/50" />
          {KINDS.map((k) => {
            const a = (k.a0 * Math.PI) / 180;
            const am = ((k.a0 + 60) * Math.PI) / 180;
            return (
              <g key={k.key}>
                <line x1={C + R0 * Math.cos(a)} y1={C + R0 * Math.sin(a)} x2={C + (R1 + 6) * Math.cos(a)} y2={C + (R1 + 6) * Math.sin(a)} className="stroke-foreground/25" />
                <text x={C + (R1 + 16) * Math.cos(am)} y={C + (R1 + 16) * Math.sin(am)} textAnchor="middle" dominantBaseline="middle" className="fill-foreground/60 text-[11px] font-medium">{k.label}</text>
              </g>
            );
          })}
          {[30, 60, 90].map((dd) => <text key={dd} x={C + 3} y={C - (R0 + (dd / MAXD) * (R1 - R0)) - 3} className="fill-foreground/40 text-[8px]">{dd}d</text>)}
          <g className="radar-sweep text-foreground" style={{ transformOrigin: `${C}px ${C}px` }}>
            <path d={`M ${C} ${C} L ${C + R1} ${C} A ${R1} ${R1} 0 0 0 ${C + R1 * Math.cos(-0.6)} ${C + R1 * Math.sin(-0.6)} Z`} className="fill-foreground/10" />
            <line x1={C} y1={C} x2={C + R1} y2={C} className="stroke-foreground/60" />
          </g>
          {pts.map(({ d, x, y, ang }) => (
            <circle key={d.id} cx={x} cy={y} r={hover?.id === d.id ? 6 : d.days < 0 ? 4 : 3.2}
              className={cn("ov-fade cursor-pointer transition-all", d.days < 0 ? "fill-destructive" : d.days <= 30 ? "fill-foreground" : "fill-foreground/45")}
              style={{ animationDelay: `${Math.round((((ang * 180) / Math.PI + 450) % 360) * 4)}ms` }}
              onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)} />
          ))}
          <text x={C} y={C - 2} textAnchor="middle" className="fill-foreground font-display text-[22px] font-semibold">{late}</text>
          <text x={C} y={C + 13} textAnchor="middle" className="fill-foreground/60 text-[9px]">vencidos</text>
        </svg>
      </div>
      <div className="shrink-0 border-t border-foreground/15 pt-2">
        <div className="mb-1 grid grid-cols-[minmax(0,1fr)_repeat(3,2.5rem)] gap-1 text-right text-[9px] text-muted-foreground">
          <span className="text-left">Documento</span><span>Vencidos</span><span>Até 30d</span><span>31–90d</span>
        </div>
        <div className="space-y-1">
          {KINDS.map((k, i) => {
            const c = count(k.key);
            return (
              <div key={k.key} className="ov-fade" style={{ animationDelay: `${i * 120}ms` }}>
                <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,2.5rem)] items-center gap-1 text-right text-xs tabular-nums">
                  <p className="truncate text-left font-medium text-foreground">{k.label}</p>
                  <b className="font-display text-destructive" title="Vencidos">{c.late}</b>
                  <b className="font-display text-foreground" title="Vencem em até 30 dias">{c.soon}</b>
                  <b className="font-display text-foreground/70" title="Vencem entre 31 e 90 dias">{c.mid}</b>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {hover && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 rounded-lg border border-foreground/20 bg-background p-2.5 text-[11px] shadow-lg" role="tooltip">
            <p className="truncate font-medium">{hover.person}</p>
            <p className="truncate text-foreground/70">{hover.doc}</p>
            <p className={cn("tabular-nums", hover.days < 0 ? "text-destructive" : "text-foreground/70")}>{hover.days < 0 ? `Venceu em ${br(hover.expires)}` : `Vence em ${br(hover.expires)} · ${hover.days} d`}</p>
        </div>
      )}
    </div>
  );
}
