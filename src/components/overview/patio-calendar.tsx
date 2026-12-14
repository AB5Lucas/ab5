/**
 * Pessoas no Pátio em calendário (Atividades): cada dia (ou mês) mostra quantas pessoas estavam no Pátio,
 * com o tom mais forte quanto mais gente; resumo ao lado com o total do período e a parte do efetivo.
 */
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type PatioDay = { key: string; label: string; title: string; value: number; names?: string[] };

/** Semana começando no domingo. */
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];

function tone(v: number, max: number, dark?: boolean) {
  if (dark) {
    if (!v) return "border border-dashed border-background/30 text-background/50";
    const r = v / Math.max(1, max);
    return r > 0.75 ? "bg-background text-foreground" : r > 0.5 ? "bg-background/70 text-foreground" : r > 0.25 ? "bg-background/40 text-background" : "bg-background/15 text-background";
  }
  if (!v) return "border border-dashed border-border text-muted-foreground";
  const r = v / Math.max(1, max);
  return r > 0.75 ? "bg-foreground text-background" : r > 0.5 ? "bg-foreground/70 text-background" : r > 0.25 ? "bg-foreground/40 text-foreground" : "bg-foreground/15 text-foreground";
}

/** accent: barra "Do efetivo" e o dia de hoje em vermelho (Planejamento). */
export function PatioCalendar({ days, unit, total, workforce, dark, compact, big, accent }: { days: PatioDay[]; unit: "day" | "month"; total: number; workforce: number; dark?: boolean; compact?: boolean; big?: boolean; accent?: boolean }) {
  const now = new Date();
  const todayKey = accent && unit === "day" ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}` : null;
  const mut = dark ? "text-background/60" : "text-muted-foreground";
  const max = Math.max(1, ...days.map((d) => d.value));
  const lead = unit === "day" && days[0] ? new Date(`${days[0].key}T12:00:00`).getDay() : 0;
  const share = workforce ? total / workforce : 0;
  const withPeople = days.filter((d) => d.value > 0);
  const avg = withPeople.length ? Math.round(withPeople.reduce((a, d) => a + d.value, 0) / withPeople.length) : 0;
  const peak = withPeople.reduce<PatioDay | null>((a, d) => (!a || d.value > a.value ? d : a), null);
  // Clicar num dia (com nomes) abre a lista das pessoas no lugar do resumo; clicar de novo no mesmo dia fecha.
  const [pickKey, setPickKey] = useState<string | null>(null);
  const pick = days.find((d) => d.key === pickKey && d.names) ?? null;
  const lastPick = useRef<PatioDay | null>(null);
  if (pick) lastPick.current = pick;
  const view = pick ?? lastPick.current; // conteúdo fica durante a animação de saída
  // Troca de um dia para outro com a lista aberta: os nomes entram de lado (dia posterior pela direita, anterior pela esquerda).
  const prevKey = useRef<string | null>(null);
  const dir = useRef(1);
  if (pick && prevKey.current !== pick.key) {
    dir.current = prevKey.current && pick.key < prevKey.current ? -1 : 1;
    prevKey.current = pick.key;
  }
  return (
    <div className={cn("flex flex-col md:flex-row", compact ? "gap-4" : "gap-5")}>
      <div className="min-w-0 flex-1">
        <div className={cn("grid", compact ? "gap-0.5" : big ? "gap-1.5" : "gap-1", unit === "day" ? (big ? "w-full grid-cols-7 gap-y-2" : "grid-cols-7") : "grid-cols-6")}>
          {unit === "day" && WD.map((w, i) => <span key={i} className={cn("pb-0.5 text-center text-[11px] font-medium", mut)}>{w}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
          {days.map((d, i) => (
            <div key={d.key} title={`${d.title}: ${d.value} ${d.value === 1 ? "pessoa" : "pessoas"}${d.names?.length ? " · clique para ver" : ""}`}
              role={d.names?.length ? "button" : undefined} tabIndex={d.names?.length ? 0 : undefined}
              onClick={d.names?.length ? (e) => { e.preventDefault(); e.stopPropagation(); setPickKey((k) => (k === d.key ? null : d.key)); } : undefined}
              className={cn("ov-grow mx-auto flex aspect-square w-full flex-col items-center justify-center rounded-full", compact ? "max-w-[1.2rem] text-[11px]" : big ? "max-w-[2.9rem] text-sm" : "max-w-7 text-[11px]", " font-semibold tabular-nums transition-[transform,box-shadow] duration-150", d.key === todayKey ? (d.value ? "bg-destructive text-white" : "border border-dashed border-destructive text-destructive") : tone(d.value, max, dark),
                d.names?.length && "cursor-pointer", pickKey === d.key && (dark ? "scale-110 ring-2 ring-background ring-offset-2 ring-offset-foreground" : "scale-110 ring-2 ring-foreground ring-offset-2"))}
              style={{ animationDelay: `${i * 18}ms` }}>
              {d.value || d.label}
            </div>
          ))}
        </div>
        <div className={cn("mt-3 flex items-center gap-1.5 text-[11px]", mut, compact && "hidden")}>
          <span>Menos</span>
          {(dark ? ["border border-dashed border-background/30", "bg-background/15", "bg-background/40", "bg-background/70", "bg-background"] : ["border border-dashed border-border", "bg-foreground/15", "bg-foreground/40", "bg-foreground/70", "bg-foreground"]).map((c) => <span key={c} className={cn("h-2.5 w-2.5 rounded-full", c)} />)}
          <span>Mais</span>
          <span className="ml-auto">{unit === "day" ? "número = pessoas no dia" : "média por dia no mês"}</span>
        </div>
      </div>
      {dark ? (
        <div className={cn("relative w-full border-t border-background/20 pt-3 md:border-l md:border-t-0 md:pl-5 md:pt-0", compact ? "md:w-48" : big ? "md:w-64" : "md:w-48")}>
        <div className={cn("flex h-full w-full flex-col transition-all duration-500 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)]", compact ? "gap-2" : big ? "justify-center gap-4" : "gap-3", pick ? "pointer-events-none -translate-x-4 opacity-0" : "translate-x-0 opacity-100")}>
          <div>
            <p className="text-[11px] font-medium text-background/60">{unit === "day" ? "No mês" : "No período"}</p>
            <p className={cn("font-display font-semibold leading-tight tabular-nums", compact ? "text-2xl" : big ? "text-5xl" : "text-3xl")}>{total}</p>
            <p className={cn("text-background/60", big ? "text-sm" : "text-[11px]")}>pessoas diferentes no Pátio</p>
          </div>
          <div>
            <div className={cn("flex items-baseline justify-between", big ? "text-sm" : "text-xs")}><span className="text-background/60">Do efetivo</span><span className="font-semibold tabular-nums">{(share * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-background/15"><div className={cn("h-full rounded-full transition-[width] duration-700", accent ? "bg-destructive" : "bg-background")} style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
            <p className="mt-1 text-[11px] text-background/60">{total} de {workforce} colaboradores ativos</p>
          </div>
          <div className={cn("flex justify-between", big ? "text-sm" : "text-xs")}><span className="text-background/60">Média por dia</span><b className="tabular-nums">{avg}</b></div>
          <div className={cn("flex justify-between", big ? "text-sm" : "text-xs")}><span className="text-background/60">Pico</span><b className="tabular-nums">{peak ? `${peak.value} · ${peak.title}` : "—"}</b></div>
        </div>
          {/* Pessoas do dia escolhido: entram no lugar do resumo. */}
          <div className={cn("absolute inset-0 flex flex-col pt-3 transition-all duration-500 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] md:left-5 md:pt-0", pick ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-6 opacity-0")}>
            <div key={view?.key ?? "none"} className="patio-swap flex min-h-0 flex-1 flex-col" style={{ ["--swap-from" as string]: `${dir.current * 32}px` }}>
            <p className="text-[11px] font-medium text-background/60">{view?.title}</p>
            <p className="font-display text-2xl font-semibold leading-tight tabular-nums">{view?.value ?? 0} <span className="text-sm font-normal text-background/60">{view?.value === 1 ? "pessoa no Pátio" : "pessoas no Pátio"}</span></p>
            <ul className="scroll-on-dark mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 text-xs">
              {(view?.names ?? []).map((n, i) => (
                <li key={`${view?.key}-${n}-${i}`} className="flex items-center gap-2 rounded-md bg-background/10 px-2 py-1"
                  style={{ transition: "opacity 400ms, transform 400ms", transitionDelay: `${150 + Math.min(i, 20) * 25}ms`, opacity: pick ? 1 : 0, transform: pick ? "none" : "translateX(8px)" }}>
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-background/20 text-[11px] font-semibold">{n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("")}</span>
                  <span className="truncate">{n}</span>
                </li>
              ))}
            </ul>
            </div>
            <p className="mt-1 text-[11px] text-background/50">Clique no dia de novo para voltar ao resumo.</p>
          </div>
        </div>
      ) : (
      <SummaryPanel>
        <SummaryHead label={unit === "day" ? "No mês" : "No período"} value={total} sub="pessoas diferentes no Pátio" />
        <div>
          <div className="flex items-baseline justify-between text-xs"><span className="text-muted-foreground">Do efetivo</span><span className="font-semibold tabular-nums">{(share * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full transition-[width] duration-700", accent ? "bg-destructive" : "bg-foreground")} style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
          <p className="mt-1 text-[11px] text-muted-foreground">{total} de {workforce} colaboradores ativos</p>
        </div>
        <SummaryRow label="Média por dia" value={avg} />
        <SummaryRow label="Pico" value={peak ? `${peak.value} · ${peak.title}` : "—"} />
      </SummaryPanel>
      )}
    </div>
  );
}

export function SummaryPanel({ children }: { children: React.ReactNode }) {
  return <div className="flex w-full flex-col gap-3 border-t pt-3 md:w-52 md:border-l md:border-t-0 md:pl-5 md:pt-0">{children}</div>;
}
export function SummaryHead({ label, value, sub }: { label: string; value: React.ReactNode; sub: string }) {
  return (
    <div>
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="font-display text-3xl font-semibold leading-tight tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </div>
  );
}
export function SummaryRow({ label, value, dot, sub }: { label: string; value: React.ReactNode; dot?: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg px-1 py-0.5 text-xs transition-colors hover:bg-muted">
      {dot && <span className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", dot)} />}
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
      {sub && <span className="w-11 text-right text-[11px] tabular-nums text-muted-foreground">{sub}</span>}
    </div>
  );
}
