/**
 * Equipe por dia (Resultados): calendário de calor do período, um mês por vez. Cada dia é uma pastilha, mais escura
 * quanto mais gente trabalhou no serviço, com o dia do mês no canto, o número de pessoas no meio e uma barrinha vermelha
 * embaixo para a parte das horas do dia que foi extra. Quando o período tem mais de um mês, as setas ao lado do título
 * do quadro (TeamMonthPager) passam pelos meses: o resumo do topo continua sendo o do período inteiro e a escala de
 * tons é a mesma em todos os meses, para dar para comparar um mês com o outro. Passar o mouse num dia troca o resumo
 * pelos números daquele dia.
 * Só mostra o que o motor já calculou (laborHoursDay): nenhuma leitura nova e nenhuma conta de resultado aqui.
 */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { cn } from "@/lib/utils";

export type TeamDay = { normal: number; he60: number; he100: number; people: Set<string> };
type Month = { ym: string; y: number; m: number; lead: number; keys: string[]; team: boolean };

/** Semana começando no domingo, como nos outros calendários do sistema. */
const WD = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const pad = (n: number) => String(n).padStart(2, "0");
const num1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const extraOf = (h: TeamDay | undefined) => (h ? h.he60 + h.he100 : 0);
const hasExtra = (h: TeamDay | undefined) => extraOf(h) > 0.05;

/** Tons do calor (um só matiz, do claro ao escuro): dia sem ninguém, depois quartos do dia mais cheio do período. */
const EMPTY = "border border-dashed border-border text-muted-foreground";
const HEAT = ["bg-foreground/15 text-foreground", "bg-foreground/40 text-foreground", "bg-foreground/70 text-background", "bg-foreground text-background"];
const heat = (n: number, max: number) => HEAT[Math.min(3, Math.max(0, Math.ceil((n / Math.max(1, max)) * 4) - 1))]!;

function monthsBetween(first: string, last: string) {
  const out: string[] = [];
  let y = Number(first.slice(0, 4)), m = Number(first.slice(5, 7));
  for (let i = 0; i < 600 && `${y}-${pad(m)}` <= last; i++) { out.push(`${y}-${pad(m)}`); if (++m > 12) { m = 1; y++; } }
  return out;
}

/** Mês que abre: o de hoje, se teve equipe; senão o último com equipe até hoje; senão o primeiro com equipe. */
function startIndex(months: Month[], todayYm: string) {
  let at = -1;
  for (let i = 0; i < months.length; i++) if (months[i]!.team && months[i]!.ym <= todayYm) at = i;
  if (at >= 0) return at;
  const next = months.findIndex((mo) => mo.team);
  return next >= 0 ? next : months.length - 1;
}

/**
 * Contas do calendário e o mês em exibição. É chamado no quadro (e não na página) para a troca de mês redesenhar só
 * ele. resetKey identifica o serviço: mudou o serviço ou o período, o calendário volta para o mês que abre.
 */
export function useTeamCalendar(days: Map<string, TeamDay>, from: string | undefined, to: string | undefined, resetKey = "") {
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
    // max: dia mais cheio do período (a mesma escala de tons em todos os meses). weeks: semanas do mês mais comprido
    // do período, para as pastilhas ficarem do mesmo tamanho e no mesmo lugar ao passar de um mês para o outro.
    let max = 1, weeks = 4;
    const months = monthsBetween(a, b).map((ym): Month => {
      const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
      const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const keys = Array.from({ length: len }, (_, i) => `${ym}-${pad(i + 1)}`);
      let team = false;
      for (const k of keys) { const n = days.get(k)?.people.size ?? 0; if (n) team = true; if (n > max) max = n; }
      weeks = Math.max(weeks, Math.ceil((lead + len) / 7));
      return { ym, y, m, lead, keys, team };
    });
    return months.length ? { months, max, weeks, years: new Set(months.map((mo) => mo.y)).size > 1 } : null;
  }, [days, from, to, stats.first, stats.last]);

  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const todayYm = today.slice(0, 7);
  const scope = `${resetKey}|${from ?? ""}|${to ?? ""}`;
  const [sel, setSel] = useState<{ scope: string; ym: string } | null>(null);
  const mine = sel?.scope === scope ? sel.ym : null;
  const index = useMemo(() => {
    if (!view) return -1;
    const at = mine ? view.months.findIndex((mo) => mo.ym === mine) : -1;
    return at >= 0 ? at : startIndex(view.months, todayYm);
  }, [view, mine, todayYm]);
  const go = (step: number) => { const next = view?.months[index + step]; if (next) setSel({ scope, ym: next.ym }); };
  /** turned: a pessoa já passou de mês neste período (a troca de mês anima mais rápido que a entrada do quadro). */
  return { days, from, to, stats, view, index, go, today, turned: mine != null };
}
export type TeamCalendar = ReturnType<typeof useTeamCalendar>;

/**
 * Setas para passar pelos meses (vai no título do quadro, ao lado da seta de abrir). Não aparece com um mês só.
 * O clique nas setas e no nome do mês não abre o detalhe do quadro.
 */
export function TeamMonthPager({ cal }: { cal: TeamCalendar }) {
  const months = cal.view?.months;
  const mo = months?.[cal.index];
  if (!months || !mo || months.length < 2 || !cal.stats.worked) return null;
  const btn = "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-foreground transition-colors duration-150 hover:bg-foreground/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-25";
  return (
    <div className="-my-1 flex cursor-default items-center py-1" onClick={(e) => e.stopPropagation()}>
      <button type="button" title="Mês anterior" aria-label="Mês anterior" disabled={cal.index <= 0} onClick={() => cal.go(-1)} className={btn}><ChevronLeft className="h-3.5 w-3.5" /></button>
      <span aria-live="polite" className="w-[6.75rem] select-none text-center text-[11px] font-medium leading-none text-foreground">{MONTH_NAMES[mo.m - 1]} {mo.y}</span>
      <button type="button" title="Próximo mês" aria-label="Próximo mês" disabled={cal.index >= months.length - 1} onClick={() => cal.go(1)} className={btn}><ChevronRight className="h-3.5 w-3.5" /></button>
    </div>
  );
}

export function TeamCalendarBody({ cal, emptyNote }: {
  cal: TeamCalendar;
  /** Explicação a mais quando não há dia com equipe (ex.: a MO do período veio só de rateio). */
  emptyNote?: string | undefined;
}) {
  const { days, from, to, stats, view, today } = cal;
  const [hover, setHover] = useState<string | null>(null);
  const mo = view?.months[cal.index];

  if (!view || !mo || !stats.worked) return <p className="text-[11px] text-muted-foreground">Ninguém escalado neste período.{emptyNote ? ` ${emptyNote}` : ""}</p>;

  const many = view.months.length > 1;
  // O dia sob o mouse só vale enquanto o mês dele está na tela.
  const hov = hover && hover.slice(0, 7) === mo.ym ? hover : null;
  const hd = hov ? days.get(hov) : undefined;
  const hExtra = extraOf(hd), hAll = (hd?.normal ?? 0) + hExtra;
  const label = (k: string) => `${WEEKDAY[new Date(`${k}T12:00:00Z`).getUTCDay()]} ${k.slice(8, 10)}/${k.slice(5, 7)}`;
  const peakDate = stats.peak ? `${stats.peak.key.slice(8, 10)}/${stats.peak.key.slice(5, 7)}${view.years ? `/${stats.peak.key.slice(2, 4)}` : ""}` : "";

  return (
    <div className="flex h-full min-h-0 flex-col" onMouseLeave={() => setHover(null)}>
      {/* Resumo do período; com o mouse num dia, os números daquele dia (mesma altura, nada pula). */}
      <div className="flex min-h-[3.25rem] items-end justify-between gap-2">
        <div>
          {/* A média fica montada (só escondida) enquanto o mouse está num dia: ao sair, não conta de novo desde o zero. */}
          <p className="font-display text-3xl font-semibold leading-none tabular-nums">
            <span className={hov ? "hidden" : undefined}><CountUp value={num1(stats.avg)} /></span>
            {hov && (hd?.people.size ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">{hov ? `${(hd?.people.size ?? 0) === 1 ? "pessoa" : "pessoas"} · ${label(hov)}` : `pessoas por dia com equipe, em média${many ? " no período" : ""}`}</p>
        </div>
        <div className="text-right text-[11px] leading-tight">
          {hov ? (
            <>
              <p><b className="tabular-nums">{num1(hd?.normal ?? 0)} h</b> <span className="text-muted-foreground">normais</span></p>
              <p><b className="tabular-nums">{num1(hExtra)} h</b> <span className="text-muted-foreground">extras{hExtra > 0.05 && hAll > 0 ? ` (${Math.round((hExtra / hAll) * 100)}%)` : ""}</span></p>
            </>
          ) : (
            <>
              <p><b className="tabular-nums">{stats.worked}</b> <span className="text-muted-foreground">{stats.worked === 1 ? "dia com equipe" : "dias com equipe"}</span></p>
              <p><b className="tabular-nums">{stats.peak?.n ?? "—"}</b> <span className="text-muted-foreground">no pico{peakDate ? ` · ${peakDate}` : ""}</span></p>
              <p><b className="tabular-nums">{stats.ot}</b> <span className="text-muted-foreground">{stats.ot === 1 ? "dia com hora extra" : "dias com hora extra"}</span></p>
            </>
          )}
        </div>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-x-1 text-center text-[10px] leading-none text-muted-foreground">
        {WD.map((w, i) => <span key={i}>{w}</span>)}
      </div>
      {/* key = mês: ao passar de mês as pastilhas entram de novo (mais rápido que na abertura do quadro).
          overflow-y-clip (com 4 px de folga em cima e embaixo para o contorno do dia): as pastilhas entram vindo de
          baixo, e sem o corte a última fileira passaria do quadro por um instante, o que fazia o ajuste automático
          do corpo (FitBody) encolher tudo uns 4% e ficar assim. */}
      <div key={mo.ym} className="-mb-1 -mt-0.5 grid min-h-0 flex-1 grid-cols-7 gap-1 overflow-y-clip py-1" style={{ gridTemplateRows: `repeat(${view.weeks}, minmax(0, 1fr))` }}>
        {Array.from({ length: mo.lead }, (_, i) => <span key={`l${i}`} />)}
        {mo.keys.map((k, i) => {
          const h = days.get(k);
          const people = h?.people.size ?? 0;
          const ot = extraOf(h), all = (h?.normal ?? 0) + ot;
          const out = (!!from && k < from) || (!!to && k > to);
          return (
            <div key={k} onMouseEnter={() => setHover(k)}
              className={cn("tile-snap relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-md text-xs font-semibold tabular-nums",
                people ? heat(people, view.max) : EMPTY, out && "opacity-40",
                k === today && "outline outline-1 outline-offset-1 outline-foreground",
                hov === k && "ring-2 ring-foreground/50 ring-offset-1 ring-offset-card")}
              style={cal.turned ? { animationDelay: `${i * 4}ms`, animationDuration: "380ms" } : { animationDelay: `${i * 10}ms` }}>
              {/* O dia do mês no canto de cada pastilha e o número de pessoas no meio (dia sem ninguém fica só com a data). */}
              <span className="absolute left-1 top-[3px] text-[9px] font-normal leading-none opacity-60">{i + 1}</span>
              {people > 0 && people}
              {/* Largura = parte das horas do dia que foi extra, com um mínimo para aparecer mesmo quando é pouca. */}
              {hasExtra(h) && all > 0 && <span className="absolute bottom-[3px] left-[5px] h-[3px] rounded-full bg-destructive" style={{ width: `max(8px, calc(${(ot / all) * 100}% - 10px))` }} />}
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-[10.5px] leading-none text-muted-foreground">
        <span>Menos</span>
        {["border border-dashed border-border", "bg-foreground/15", "bg-foreground/40", "bg-foreground/70", "bg-foreground"].map((c) => <span key={c} className={cn("h-2 w-2 rounded-[2px]", c)} />)}
        <span>Mais gente</span>
        <span className="ml-2 inline-flex items-center gap-1"><span className="h-[3px] w-3 rounded-full bg-destructive" />parte de hora extra no dia</span>
      </div>
    </div>
  );
}
