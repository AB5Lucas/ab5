/**
 * Quadro de RDOs em quadradinhos (Atividades): cada coluna = dia (ou mês); a altura é o nº de clientes com equipe
 * escalada no mês e cada quadradinho preenchido é um cliente com RDO (escuro = finalizado, médio = rascunho).
 * Clicar numa coluna mostra o resumo ao lado.
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { SummaryPanel, SummaryHead, SummaryRow } from "./patio-calendar";

export type TileCol = { key: string; label: string; title: string; max: number; fin: number; draft: number; expected: number; totalFin?: number; totalDraft?: number; totalExpected?: number };


/** fill: os quadradinhos esticam para ocupar a altura do quadro (dashboard do tamanho da tela). */
/** per = itens por quadradinho (padrão 2 clientes); noun = [singular, plural] do item (padrão cliente/clientes). */
export function RdoTiles({ cols, unit, fill, per: perProp, noun = ["cliente", "clientes"] }: { cols: TileCol[]; unit: "day" | "month"; fill?: boolean; per?: number; noun?: [string, string] }) {
  const [sel, setSel] = useState<number | null>(null);
  const top = Math.max(1, ...cols.map((c) => c.max));
  const per: number = perProp ?? 2;
  const rows = Math.ceil(top / per);
  const i = sel ?? -1;
  const c0 = cols[i];
  // Sem coluna escolhida: resumo do período inteiro.
  const sum = (f: (x: TileCol) => number) => cols.reduce((a, x) => a + f(x), 0);
  const c = c0 ?? (cols.length ? { title: unit === "day" ? "Resumo do mês" : "Resumo do período", max: Math.max(0, ...cols.map((x) => x.max)) } as TileCol : undefined);
  const fin = c0 ? (unit === "month" ? c0.totalFin ?? 0 : c0.fin) : sum((x) => (unit === "month" ? x.totalFin ?? 0 : x.fin));
  const draft = c0 ? (unit === "month" ? c0.totalDraft ?? 0 : c0.draft) : sum((x) => (unit === "month" ? x.totalDraft ?? 0 : x.draft));
  const exp = c0 ? (unit === "month" ? c0.totalExpected ?? 0 : c0.expected) : sum((x) => (unit === "month" ? x.totalExpected ?? 0 : x.expected));
  const pct = (v: number) => (exp ? `${((v / exp) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—");
  const step = cols.length > 16 ? 2 : 1;

  return (
    <div className={cn("flex flex-col gap-4 md:flex-row", fill && "h-full min-h-0")}>
      <div className={cn("min-w-0 flex-1", fill && "h-full min-h-0")}>
        <div className={cn("flex items-end gap-[3px]", fill && "h-full overflow-hidden")}>
          {cols.map((col, ci) => {
            const cap = Math.ceil(col.max / per);
            const f = Math.round(col.fin / per), dr = Math.min(cap - f, Math.round(col.draft / per));
            return (
              <button key={col.key} type="button" onClick={() => setSel(sel === ci ? null : ci)} title={`${col.title}: ${col.fin + col.draft} de ${col.max} ${noun[1]}`}
                className={cn("flex flex-1 flex-col items-stretch gap-[3px] rounded-md p-[2px] transition-colors", fill && "justify-end", ci === i && "bg-muted ring-1 ring-border")}>
                {Array.from({ length: rows }, (_, r) => {
                  const fromBottom = rows - 1 - r;
                  const cls = fromBottom >= cap ? "bg-transparent"
                    : fromBottom < f ? "bg-foreground"
                    : fromBottom < f + dr ? "bg-foreground/45"
                    : "border border-dashed border-border bg-muted/40";
                  return <span key={r} className={cn("ov-grow w-full rounded-[4px]", fill ? "aspect-square max-h-6" : "h-5", cls)} style={{ animationDelay: `${ci * 25 + fromBottom * 15}ms` }} />;
                })}
                <span className="mt-1 shrink-0 text-center text-[10px] tabular-nums text-muted-foreground">{ci % step === 0 || ci === i ? col.label : "\u00a0"}</span>
              </button>
            );
          })}
        </div>
      </div>
      {c && (
        <SummaryPanel>
          <SummaryHead label={c.title} value={fin + draft} sub={`RDOs de ${exp} esperados`} />
          <div className="flex h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-foreground transition-[width] duration-700" style={{ width: exp ? `${(fin / exp) * 100}%` : 0 }} />
            <div className="h-full bg-foreground/45 transition-[width] duration-700" style={{ width: exp ? `${(draft / exp) * 100}%` : 0 }} />
          </div>
          <div className="space-y-0.5">
            <SummaryRow dot="bg-foreground" label="Finalizados" value={fin} sub={pct(fin)} />
            <SummaryRow dot="bg-foreground/45" label="Rascunho" value={draft} sub={pct(draft)} />
            <SummaryRow dot="border border-dashed border-border bg-muted/40" label="Sem RDO" value={Math.max(0, exp - fin - draft)} sub={pct(Math.max(0, exp - fin - draft))} />
          </div>
          <p className="mt-auto text-[10px] leading-relaxed text-muted-foreground">{c0 ? `${c.max} ${c.max === 1 ? noun[0] : noun[1]} com equipe no mês` : `Clique num ${unit === "day" ? "dia" : "mês"} para ver só ele`}<br />1 quadradinho = {per} {per === 1 ? noun[0] : noun[1]}{unit === "month" ? " (média por dia)" : ""}</p>
        </SummaryPanel>
      )}
    </div>
  );
}

export type PeopleCol = { key: string; label: string; title: string; n: number; byFn: number[]; normal: number; extra: number; future?: boolean };

/**
 * Equipe em quadradinhos (Resultados): cada coluna = dia do mês (ou mês, média por dia) e cada linha = uma função;
 * a cor do quadradinho é quantas pessoas daquela função trabalharam no dia (mais escuro = mais gente).
 * Dia sem escalação (ou ainda por vir) fica pontilhado. Clicar numa coluna mostra o dia ao lado.
 */
export function PeopleTiles({ fns, cols, unit, fill, total, avg, max, days }: {
  fns: string[]; cols: PeopleCol[]; unit: "day" | "month"; fill?: boolean; total: number; avg: number; max: number; days: number;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [hoverFn, setHoverFn] = useState<number | null>(null);
  const top = Math.max(1, ...cols.flatMap((c) => c.byFn));
  const c0 = sel != null ? cols[sel] : undefined;
  const step = cols.length > 16 ? 2 : 1;
  const nf = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const shade = (v: number) => `color-mix(in oklab, var(--foreground) ${Math.round(18 + (v / top) * 82)}%, var(--card))`;
  const rows = Math.max(1, fns.length);
  const pplFnTotal = fns.map((_, i) => cols.reduce((a, c) => a + (c.byFn[i] ?? 0), 0));
  return (
    <div className={cn("flex flex-col gap-4 md:flex-row", fill && "h-full min-h-0")}>
      <div className={cn("flex min-w-0 flex-1 gap-2", fill && "h-full min-h-0")}>
        {/* Nomes das funções (uma por linha) */}
        <div className={cn("flex w-24 shrink-0 flex-col justify-end gap-[3px] pb-[21px] pt-[2px]", fill && "h-full")}>
          {Array.from({ length: rows }, (_, r) => (
            <span key={r} title={fns[r]} onMouseEnter={() => setHoverFn(r)} onMouseLeave={() => setHoverFn(null)}
              className={cn("flex min-h-0 flex-1 items-center truncate text-[10px] leading-none text-muted-foreground transition-colors", fill ? "max-h-6" : "h-5", hoverFn === r && "font-medium text-foreground")}>
              <span className="truncate">{fns[r] ?? "—"}</span>
            </span>
          ))}
        </div>
        <div className={cn("flex min-w-0 flex-1 gap-[3px]", fill ? "h-full items-stretch overflow-hidden" : "items-end")}>
          {cols.map((col, ci) => {
            const empty = !col.n;
            return (
              <button key={col.key} type="button" onClick={(e) => { e.stopPropagation(); setSel(sel === ci ? null : ci); }}
                title={empty ? `${col.title}: ${col.future ? "ainda sem escalação" : "sem escalação"}` : `${col.title}: ${col.n} ${col.n === 1 ? "pessoa" : "pessoas"}${unit === "month" ? " (média por dia)" : ""}\n${fns.map((fn, i) => (col.byFn[i] ? `${fn}: ${nf(col.byFn[i]!)}` : "")).filter(Boolean).join("\n")}`}
                className={cn("flex flex-1 flex-col items-stretch gap-[3px] rounded-md p-[2px] transition-colors", fill && "justify-end", ci === sel && "bg-muted ring-1 ring-border")}>
                {Array.from({ length: rows }, (_, r) => {
                  const v = col.byFn[r] ?? 0;
                  return <span key={r} onMouseEnter={() => setHoverFn(r)} onMouseLeave={() => setHoverFn(null)}
                    className={cn("ov-grow w-full rounded-[4px] transition-opacity", fill ? "min-h-0 max-h-6 flex-1" : "h-5",
                      v ? "" : empty ? "border border-dashed border-border bg-transparent" : "bg-muted/50",
                      hoverFn != null && hoverFn !== r && "opacity-40")}
                    style={{ animationDelay: `${ci * 20 + r * 15}ms`, ...(v ? { background: shade(v) } : {}) }} />;
                })}
                <span className="mt-1 shrink-0 text-center text-[10px] leading-[15px] tabular-nums text-muted-foreground">{ci % step === 0 || ci === sel ? col.label : "00a0"}</span>
              </button>
            );
          })}
        </div>
      </div>
      <SummaryPanel>
        {c0 ? (
          <>
            <SummaryHead label={c0.title} value={c0.n} sub={!c0.n ? (c0.future ? "ainda sem escalação" : "sem escalação") : unit === "month" ? "pessoas por dia (média)" : c0.n === 1 ? "pessoa escalada" : "pessoas escaladas"} />
            <div className="min-h-0 space-y-0.5 overflow-y-auto">
              {fns.map((fn, i) => (c0.byFn[i] ? <SummaryRow key={fn} label={fn} value={nf(c0.byFn[i]!)} /> : null))}
              {!!c0.n && <SummaryRow label="Horas extras" value={`${nf(c0.extra)} h`} />}
            </div>
          </>
        ) : (
          <>
            <SummaryHead label={unit === "day" ? "Resumo do período" : "Resumo da obra"} value={total} sub="pessoas diferentes" />
            <div className="space-y-0.5">
              <SummaryRow label="Por dia (média)" value={nf(avg)} />
              <SummaryRow label="No dia mais cheio" value={max} />
              <SummaryRow label="Dias com equipe" value={days} />
              {hoverFn != null && fns[hoverFn] && <SummaryRow label={`${fns[hoverFn]} (pessoas·dia)`} value={nf(pplFnTotal[hoverFn] ?? 0)} />}
            </div>
          </>
        )}
        <div className="mt-auto space-y-1 text-[10px] leading-relaxed text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span>1</span>
            <span className="h-2 flex-1 rounded-full" style={{ background: `linear-gradient(to right, ${shade(Math.min(1, top))}, ${shade(top)})` }} />
            <span>{nf(top)} {top === 1 ? "pessoa" : "pessoas"}</span>
          </div>
          <p>Linha = função · cor = pessoas no dia · pontilhado = sem escalação</p>
        </div>
      </SummaryPanel>
    </div>
  );
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-[3px]", cls)} />{label}</span>;
}
function Row({ cls, label, v, pct }: { cls: string; label: string; v: number; pct: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className={cn("mt-1 h-2.5 w-2.5 rounded-[3px]", cls)} />
      <div><p className="font-medium">{label}: {v}</p><p className="text-[11px] text-muted-foreground">{pct}</p></div>
    </div>
  );
}
