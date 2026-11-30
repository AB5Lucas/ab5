/**
 * Relógio do ciclo (widget principal do dashboard de Remuneração): os dias do ciclo 26–25 em volta de um círculo;
 * cada dia é um raio cujo comprimento é o valor pago (VT por dentro, prêmios por fora). Total no centro. Fundo escuro.
 */
import { useState } from "react";

type Day = { date: string; label: string; vt: number; prize: number };
export function CycleClock({ days, format, total }: { days: Day[]; format: (v: number) => string; total: number }) {
  const [hover, setHover] = useState<Day | null>(null);
  const C = 200, R0 = 70, R1 = 182;
  const max = Math.max(1, ...days.map((d) => d.vt + d.prize));
  const n = Math.max(1, days.length);
  const step = (2 * Math.PI) / n;
  const w = Math.max(3, Math.min(12, (2 * Math.PI * R0) / n - 3));
  return (
    <div className="flex h-full min-h-0 items-center justify-center">
      <svg viewBox="0 0 400 400" className="h-full max-h-full w-auto max-w-full overflow-visible">
        <circle cx={C} cy={C} r={R0 - 8} className="fill-background/5 stroke-background/15" />
        <circle cx={C} cy={C} r={R1} fill="none" className="stroke-background/10" strokeDasharray="2 5" />
        {days.map((d, i) => {
          const a = -Math.PI / 2 + i * step;
          const lv = ((d.vt / max) * (R1 - R0)), lp = ((d.prize / max) * (R1 - R0));
          const pt = (r: number) => `${C + r * Math.cos(a)} ${C + r * Math.sin(a)}`;
          const wd = new Date(`${d.date}T12:00:00Z`).getUTCDay();
          return (
            <g key={d.date} onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)} className="ov-fade cursor-default" style={{ animationDelay: `${i * 25}ms` }}>
              <path d={`M ${pt(R0)} L ${pt(R1)}`} stroke="transparent" strokeWidth={w + 4} />
              {lv > 0 && <path d={`M ${pt(R0)} L ${pt(R0 + lv)}`} strokeWidth={w} strokeLinecap="round" className="stroke-background" opacity={hover && hover !== d ? 0.35 : 1} />}
              {lp > 0 && <path d={`M ${pt(R0 + lv + (lv > 0 ? w * 0.7 : 0))} L ${pt(R0 + lv + lp + (lv > 0 ? w * 0.7 : 0))}`} strokeWidth={w} strokeLinecap="round" className="stroke-background/40" opacity={hover && hover !== d ? 0.35 : 1} />}
              {lv + lp === 0 && <circle cx={C + (R0 + 2) * Math.cos(a)} cy={C + (R0 + 2) * Math.sin(a)} r={1.5} className="fill-background/25" />}
              {(i % 5 === 0 || wd === 0) && <text x={C + (R0 - 18) * Math.cos(a)} y={C + (R0 - 18) * Math.sin(a)} textAnchor="middle" dominantBaseline="middle" className={wd === 0 ? "fill-background/30 text-[8px]" : "fill-background/50 text-[8px]"}>{d.label.slice(0, 2)}</text>}
            </g>
          );
        })}
        <text x={C} y={C - 10} textAnchor="middle" className="fill-background/55 text-[10px]">{hover ? hover.label : "no ciclo"}</text>
        <text x={C} y={C + 10} textAnchor="middle" className="fill-background font-display text-[22px] font-semibold">{format(hover ? hover.vt + hover.prize : total)}</text>
        <text x={C} y={C + 26} textAnchor="middle" className="fill-background/55 text-[9px]">{hover ? `VT ${format(hover.vt)} · prêmios ${format(hover.prize)}` : "VT por dentro · prêmios por fora"}</text>
      </svg>
    </div>
  );
}
