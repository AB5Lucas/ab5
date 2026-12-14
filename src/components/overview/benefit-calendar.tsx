/**
 * Calendário de benefícios (widget principal do dashboard de Remuneração): os dias do ciclo 26–25 em semanas;
 * cada dia é uma pastilha cujo preenchimento sobe com o valor pago (VT embaixo, prêmios em cima). Fundo escuro.
 */
import { useState } from "react";

type Day = { date: string; label: string; vt: number; prize: number };
const WD = ["S", "T", "Q", "Q", "S", "S", "D"];
export function BenefitCalendar({ days, format, total }: { days: Day[]; format: (v: number) => string; total: number }) {
  const [hover, setHover] = useState<Day | null>(null);
  const max = Math.max(1, ...days.map((d) => d.vt + d.prize));
  const lead = days.length ? (new Date(`${days[0]!.date}T12:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const cells: (Day | null)[] = [...Array(lead).fill(null), ...days];
  const shown = hover ?? null;
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] text-background/55">{shown ? shown.label : "Total do ciclo"}</p>
          <p className="font-display text-2xl font-semibold tabular-nums">{format(shown ? shown.vt + shown.prize : total)}</p>
        </div>
        <p className="text-right text-[11px] text-background/55">{shown ? <>VT {format(shown.vt)}<br />prêmios {format(shown.prize)}</> : <>claro = VT<br />meio-tom = prêmios</>}</p>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-background/40">{WD.map((w, i) => <span key={i}>{w}</span>)}</div>
      <div className="grid min-h-0 flex-1 grid-cols-7 gap-1.5" style={{ gridAutoRows: "minmax(0,1fr)" }}>
        {cells.map((d, i) => d ? (
          <div key={d.date} onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)}
            className="tile-snap relative flex min-h-0 flex-col justify-end overflow-hidden rounded-lg bg-background/8 ring-background/50 transition hover:ring-1"
            style={{ animationDelay: `${i * 20}ms` }}>
            <div className="bg-background/40" style={{ height: `${(d.prize / max) * 100}%` }} />
            <div className="bg-background" style={{ height: `${(d.vt / max) * 100}%` }} />
            <span className="absolute left-1 top-0.5 text-[11px] text-background/60 mix-blend-difference">{d.label.slice(0, 2)}</span>
          </div>
        ) : <div key={`e${i}`} />)}
      </div>
    </div>
  );
}
