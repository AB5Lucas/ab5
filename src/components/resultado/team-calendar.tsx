/**
 * Equipe por dia (Resultados): calendário de calor do período. Cada dia é uma pastilha, mais escura quanto mais gente
 * trabalhou no serviço; a barrinha vermelha embaixo mostra a parte das horas do dia que foi extra. Um ou dois meses
 * aparecem grandes, com o número de pessoas em cada dia (num mês só, também o dia do mês no canto); mais meses viram
 * calendários pequenos lado a lado (até 12, os mais recentes). Passar o mouse num dia troca o resumo do topo pelos
 * números daquele dia.
 * Só mostra o que o motor já calculou (laborHoursDay): nenhuma leitura nova e nenhuma conta de resultado aqui.
 */
import { useMemo, useState } from "react";
import { CountUp } from "@/components/count-up";
import { cn } from "@/lib/utils";

export type TeamDay = { normal: number; he60: number; he100: number; people: Set<string> };

/** Semana começando no domingo, como nos outros calendários do sistema. */
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MAX_MONTHS = 12;
/** Colunas da grade de meses conforme a quantidade (o índice é o número de meses). */
const COLS = [1, 1, 2, 3, 2, 3, 3, 4, 4, 5, 5, 6, 6];
const pad = (n: number) => String(n).padStart(2, "0");
const num1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const extraOf = (h: TeamDay | undefined) => (h ? h.he60 + h.he100 : 0);
const hasExtra = (h: TeamDay | undefined) => extraOf(h) > 0.05;

/** Tons do calor (um só matiz, do claro ao escuro): dia sem ninguém, depois quartos do dia mais cheio. */
const EMPTY_BIG = "border border-dashed border-border text-muted-foreground";
const EMPTY_SMALL = "bg-muted";
const HEAT = ["bg-foreground/15 text-foreground", "bg-foreground/40 text-foreground", "bg-foreground/70 text-background", "bg-foreground text-background"];
const heat = (n: number, max: number) => HEAT[Math.min(3, Math.max(0, Math.ceil((n / Math.max(1, max)) * 4) - 1))]!;

function monthsBetween(first: string, last: string) {
  const out: string[] = [];
  let y = Number(first.slice(0, 4)), m = Number(first.slice(5, 7));
  for (let i = 0; i < 600 && `${y}-${pad(m)}` <= last; i++) { out.push(`${y}-${pad(m)}`); if (++m > 12) { m = 1; y++; } }
  return out;
}

export function TeamCalendarBody({ days, from, to, emptyNote }: {
  days: Map<string, TeamDay>;
  /** Período mostrado (aaaa-mm-dd). Sem ele, vale do primeiro ao último dia com equipe. */
  from?: string | undefined; to?: string | undefined;
  /** Explicação a mais quando não há dia com equipe (ex.: a MO do período veio só de rateio). */
  emptyNote?: string | undefined;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const stats = useMemo(() => {
    let worked = 0, sum = 0, ot = 0, first = "", last = "";
    let peak: { key: string; n: number } | null = null;
    for (const [k, h] of days) {
      const n = h.people.size;
      if (!n) continue;
      worked++; sum += n;
      if (hasExtra(h)) ot++;
      if (!first || k < first) first = k;
      if (k > last) last = k;
      if (!peak || n > peak.n || (n === peak.n && k < peak.key)) peak = { key: k, n };
    }
    return { worked, avg: worked ? sum / worked : 0, ot, peak, first, last };
  }, [days]);
  const view = useMemo(() => {
    const a = (from ?? stats.first).slice(0, 7), b = (to ?? stats.last).slice(0, 7);
    if (!a || !b || a > b) return null;
    const all = monthsBetween(a, b);
    const months = all.slice(-MAX_MONTHS).map((ym) => {
      const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
      const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { ym, y, m, lead, keys: Array.from({ length: len }, (_, i) => `${ym}-${pad(i + 1)}`) };
    });
    let max = 1;
    for (const mo of months) for (const k of mo.keys) max = Math.max(max, days.get(k)?.people.size ?? 0);
    return { months, max, capped: all.length > months.length, years: new Set(months.map((mo) => mo.y)).size > 1 };
  }, [days, from, to, stats.first, stats.last]);

  if (!view || !stats.worked) return <p className="text-[11px] text-muted-foreground">Ninguém escalado neste período.{emptyNote ? ` ${emptyNote}` : ""}</p>;

  const n = view.months.length;
  const big = n <= 2;
  const cols = COLS[n] ?? 6;
  const rows = Math.ceil(n / cols);
  // Um mês usa só as semanas que tem; vários meses usam sempre 6, para os dias ficarem do mesmo tamanho em todos.
  const weeks = n === 1 ? Math.ceil((view.months[0]!.lead + view.months[0]!.keys.length) / 7) : 6;
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const hd = hover ? days.get(hover) : undefined;
  const hExtra = extraOf(hd), hAll = (hd?.normal ?? 0) + hExtra;
  const label = (k: string) => `${WEEKDAY[new Date(`${k}T12:00:00Z`).getUTCDay()]} ${k.slice(8, 10)}/${k.slice(5, 7)}`;
  const gap = big ? (n === 1 ? 4 : 3) : 2;

  return (
    <div className="flex h-full min-h-0 flex-col" onMouseLeave={() => setHover(null)}>
      {/* Resumo do período; com o mouse num dia, os números daquele dia (mesma altura, nada pula). */}
      <div className="flex min-h-[3.25rem] items-end justify-between gap-2">
        <div>
          {/* A média fica montada (só escondida) enquanto o mouse está num dia: ao sair, não conta de novo desde o zero. */}
          <p className="font-display text-3xl font-semibold leading-none tabular-nums">
            <span className={hover ? "hidden" : undefined}><CountUp value={num1(stats.avg)} /></span>
            {hover && (hd?.people.size ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">{hover ? `${(hd?.people.size ?? 0) === 1 ? "pessoa" : "pessoas"} · ${label(hover)}` : "pessoas por dia com equipe, em média"}</p>
        </div>
        <div className="text-right text-[11px] leading-tight">
          {hover ? (
            <>
              <p><b className="tabular-nums">{num1(hd?.normal ?? 0)} h</b> <span className="text-muted-foreground">normais</span></p>
              <p><b className="tabular-nums">{num1(hExtra)} h</b> <span className="text-muted-foreground">extras{hExtra > 0.05 && hAll > 0 ? ` (${Math.round((hExtra / hAll) * 100)}%)` : ""}</span></p>
            </>
          ) : (
            <>
              <p><b className="tabular-nums">{stats.worked}</b> <span className="text-muted-foreground">{stats.worked === 1 ? "dia com equipe" : "dias com equipe"}</span></p>
              <p><b className="tabular-nums">{stats.peak?.n ?? "—"}</b> <span className="text-muted-foreground">no pico{stats.peak ? ` · ${stats.peak.key.slice(8, 10)}/${stats.peak.key.slice(5, 7)}` : ""}</span></p>
              <p><b className="tabular-nums">{stats.ot}</b> <span className="text-muted-foreground">{stats.ot === 1 ? "dia com hora extra" : "dias com hora extra"}</span></p>
            </>
          )}
        </div>
      </div>

      <div className="mt-2 grid min-h-0 flex-1 gap-x-3 gap-y-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
        {view.months.map((mo, mi) => (
          <div key={mo.ym} className={cn("flex min-h-0 min-w-0 flex-col", !big && "ov-fade")} style={big ? undefined : { animationDelay: `${mi * 50}ms` }}>
            {n > 1 && <p className="mb-0.5 text-[10px] leading-none text-muted-foreground">{MONTHS[mo.m - 1]}{view.years ? `/${String(mo.y).slice(2)}` : ""}</p>}
            {n <= 3 && (
              <div className="mb-0.5 grid grid-cols-7 text-center text-[10px] leading-none text-muted-foreground" style={{ columnGap: gap }}>
                {WD.map((w, i) => <span key={i}>{w}</span>)}
              </div>
            )}
            <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gap, gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
              {Array.from({ length: mo.lead }, (_, i) => <span key={`l${i}`} />)}
              {mo.keys.map((k, i) => {
                const h = days.get(k);
                const people = h?.people.size ?? 0;
                const ot = extraOf(h), all = (h?.normal ?? 0) + ot;
                const out = (!!from && k < from) || (!!to && k > to);
                return (
                  <div key={k} onMouseEnter={() => setHover(k)}
                    className={cn("relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden font-semibold tabular-nums",
                      big ? "tile-snap rounded-md" : "rounded-[2px]", n === 1 ? "text-xs" : "text-[10px]",
                      people ? heat(people, view.max) : big ? EMPTY_BIG : EMPTY_SMALL, out && "opacity-40",
                      k === today && "outline outline-1 outline-offset-1 outline-foreground",
                      hover === k && (big ? "ring-2 ring-foreground/50 ring-offset-1 ring-offset-card" : "ring-1 ring-foreground ring-offset-1 ring-offset-card"))}
                    style={big ? { animationDelay: `${Math.min(mi * 31 + i, 62) * 10}ms` } : undefined}>
                    {/* Um mês: o dia do mês no canto de cada pastilha e o número de pessoas no meio. Dois meses: só as pessoas
                        (dia vazio fica em branco, para o número nunca ser confundido com a data). */}
                    {n === 1 && <span className="absolute left-1 top-[3px] text-[9px] font-normal leading-none opacity-60">{Number(k.slice(8, 10))}</span>}
                    {big && people > 0 && people}
                    {/* Largura = parte das horas do dia que foi extra, com um mínimo para aparecer mesmo quando é pouca. */}
                    {hasExtra(h) && all > 0 && <span className={cn("absolute rounded-full bg-destructive", big ? "bottom-[3px] left-[5px] h-[3px]" : "bottom-px left-px h-[2px]")}
                      style={{ width: big ? `max(8px, calc(${(ot / all) * 100}% - 10px))` : `max(3px, calc(${(ot / all) * 100}% - 2px))` }} />}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-[10.5px] leading-none text-muted-foreground">
        <span>Menos</span>
        {[big ? "border border-dashed border-border" : EMPTY_SMALL, "bg-foreground/15", "bg-foreground/40", "bg-foreground/70", "bg-foreground"].map((c) => <span key={c} className={cn("h-2 w-2 rounded-[2px]", c)} />)}
        <span>Mais gente</span>
        <span className="ml-2 inline-flex items-center gap-1"><span className="h-[3px] w-3 rounded-full bg-destructive" />parte de hora extra no dia</span>
        {view.capped && <span className="ml-auto">últimos {MAX_MONTHS} meses</span>}
      </div>
    </div>
  );
}
