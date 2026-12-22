import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { findPayrollExtrato, downloadPayrollExtrato } from "@/lib/payroll.functions";
import { PAYROLL_FROM, parseExtrato, payrollSummary, readExtratoPdf } from "@/lib/payroll-extrato";
import type { FinanceLine, PayrollMonthRow } from "@/lib/finance-data";
import { cn } from "@/lib/utils";

/**
 * Conferência mensal da folha real (22/12/2026): folha do mês (extrato do Domínio) × MO de CLT lançada nos serviços.
 * Importa do SharePoint sozinha quando o extrato do mês é novo ou foi atualizado. Só administradores.
 */
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (v: number | null) => (v == null || !Number.isFinite(v) ? "—" : `${num(v * 100, 1)}%`);
const label = (ym: string) => `${MONTHS[Number(ym.slice(5)) - 1]}/${ym.slice(0, 4)}`;
/** Diferença aceita entre o que o sistema lançou e o custo das horas pagas, por pessoa e no total. */
const TOL = 0.03;

type PersonRow = {
  emp_code: number; collaborator_id: string | null; cpf: string | null; name: string; vinculo: string; situacao: string; cc: number | null; cargo: string;
  salary: number; work_cost: number; other_pay: number; paid_eq_hours: number; hourly_cost: number | null;
};

async function importMonth(ym: string, file: { name: string; modified: string | null }, download: (a: { data: { ym: string } }) => Promise<{ base64: string }>) {
  const { base64 } = await download({ data: { ym } });
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const ex = parseExtrato(await readExtratoPdf(bin));
  if (ex.calc !== "Folha Mensal") throw new Error(`${label(ym)}: o arquivo é do cálculo "${ex.calc || "?"}", não da Folha Mensal`);
  if (ex.ym !== ym) throw new Error(`${label(ym)}: o extrato é da competência ${ex.ym || "?"}`);
  const s = payrollSummary(ex);
  if (Math.abs(s.checks.parsed - s.checks.proventos) > 1) throw new Error(`${label(ym)}: leitura incompleta (proventos lidos ${brl(s.checks.parsed)} × total do extrato ${brl(s.checks.proventos)})`);
  const payload = {
    ym, calc: ex.calc, file_name: file.name, file_modified: file.modified ?? "", totals: s.totals, checks: s.checks,
    people: s.people.map((p) => ({
      code: p.code, cpf: p.cpf, name: p.name, vinculo: p.vinculo, situacao: p.situacao, cc: p.cc, cargo: p.cargo, salary: p.salary,
      proventos: p.proventos, base_inss: p.baseInss, fgts: p.fgts, work_pay: p.workPay, work_cost: p.workCost, other_pay: p.otherPay,
      paid_eq_hours: p.paidEqHours, hourly_cost: p.hourly, rubrics: p.rubrics,
    })),
  };
  const { data, error } = await supabase.rpc("import_payroll_month" as never, { p: payload } as never);
  if (error) throw new Error(error.message);
  return data as unknown as { people: number; matched: number; hourly: number };
}

export function PayrollConference({ yms, lines, payroll, computing }: { yms: string[]; lines: FinanceLine[]; payroll: PayrollMonthRow[]; computing: boolean }) {
  const qc = useQueryClient();
  const find = useServerFn(findPayrollExtrato);
  const download = useServerFn(downloadPayrollExtrato);
  const eligible = useMemo(() => yms.filter((m) => m >= PAYROLL_FROM), [yms]);
  const [ym, setYm] = useState(() => [...eligible].reverse().find((m) => payroll.some((p) => p.ym === m)) ?? eligible[eligible.length - 1] ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const files = useQuery({
    queryKey: ["payroll-files", eligible.join(",")], enabled: eligible.length > 0, staleTime: 5 * 60_000, retry: false,
    queryFn: () => find({ data: { months: eligible } }),
  });
  const month = payroll.find((p) => p.ym === ym) ?? null;
  const file = files.data?.found.find((f) => f.ym === ym) ?? null;
  const outdated = (m: string) => {
    const f = files.data?.found.find((x) => x.ym === m);
    const p = payroll.find((x) => x.ym === m);
    return !!f && (!p || (!!f.modified && (!p.file_modified || new Date(f.modified).getTime() > new Date(p.file_modified).getTime() + 1000)));
  };
  const run = async (ms: string[]) => {
    for (const m of ms) {
      const f = files.data?.found.find((x) => x.ym === m);
      if (!f) continue;
      setBusy(`Lendo o extrato de ${label(m)}…`);
      try {
        const r = await importMonth(m, f, download);
        toast.success(`Folha de ${label(m)} importada: ${r.people} pessoas, ${r.matched} no cadastro, ${r.hourly} com custo/h.`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    }
    setBusy(null);
    // Custo real/h entra no cálculo: relê as pessoas (embutido em collaborators) e refaz o financeiro.
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["fin-payroll"] }),
      qc.invalidateQueries({ queryKey: ["payroll-people"] }),
      qc.invalidateQueries({ queryKey: ["fin-shared"] }),
      qc.invalidateQueries({ queryKey: ["fin-client-raw"] }),
    ]);
  };
  // Importa sozinha o que é novo ou foi atualizado no SharePoint (uma vez por abertura).
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !files.data) return;
    auto.current = true;
    const todo = eligible.filter(outdated);
    if (todo.length) void run(todo);
  }, [files.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const people = useQuery({
    queryKey: ["payroll-people", ym, month?.imported_at], enabled: !!month, staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("payroll_people" as never)
        .select("emp_code, collaborator_id, cpf, name, vinculo, situacao, cc, cargo, salary, work_cost, other_pay, paid_eq_hours, hourly_cost").eq("ym", ym);
      if (error) throw error;
      return ((data ?? []) as any[]).map((r) => ({ ...r, salary: Number(r.salary), work_cost: Number(r.work_cost), other_pay: Number(r.other_pay), paid_eq_hours: Number(r.paid_eq_hours), hourly_cost: r.hourly_cost == null ? null : Number(r.hourly_cost) })) as PersonRow[];
    },
  });
  // MO de CLT lançada no mês, por pessoa (todas as linhas do Financeiro).
  const sys = useMemo(() => {
    const by = new Map<string, number>();
    let total = 0;
    for (const l of lines) for (const [k, v] of Object.entries(l.moPerson ?? {})) {
      if (!k.endsWith(`|${ym}`)) continue;
      const id = k.slice(0, -8);
      by.set(id, (by.get(id) ?? 0) + v);
      total += v;
    }
    return { by, total };
  }, [lines, ym]);
  const inFolha = useMemo(() => new Set((people.data ?? []).map((p) => p.collaborator_id).filter(Boolean) as string[]), [people.data]);
  const outside = useMemo(() => [...sys.by.entries()].filter(([id, v]) => v > 1 && !inFolha.has(id)), [sys.by, inFolha]);
  const outsideNames = useQuery({
    queryKey: ["payroll-outside", outside.map(([id]) => id).join(",")], enabled: !!people.data && outside.length > 0, staleTime: 10 * 60_000,
    queryFn: async () => new Map(((await supabase.from("collaborators").select("id, full_name, contract_type").in("id", outside.map(([id]) => id))).data ?? []).map((c: any) => [c.id, c])),
  });

  const rows = useMemo(() => (people.data ?? []).map((p) => {
    const lanc = p.collaborator_id ? sys.by.get(p.collaborator_id) ?? 0 : 0;
    const sysH = p.hourly_cost ? lanc / p.hourly_cost : 0;
    const use = p.paid_eq_hours > 0 ? sysH / p.paid_eq_hours : null;
    return { ...p, lanc, sysH, use, idle: p.work_cost - lanc, factor: p.hourly_cost && p.salary ? p.hourly_cost / p.salary : null };
  }).sort((a, b) => b.idle - a.idle), [people.data, sys.by]);
  const t = month?.totals ?? {};
  const workCost = rows.reduce((a, r) => a + r.work_cost, 0);
  const matchedCost = rows.filter((r) => r.collaborator_id && r.hourly_cost).reduce((a, r) => a + r.work_cost, 0);
  const total = Number(t.total ?? 0);
  const folhaLine = total - sys.total;

  const alerts: { level: "erro" | "aviso"; text: string }[] = [];
  if (month) {
    const ck = month.checks ?? {};
    if (Math.abs(Number(ck.parsed ?? 0) - Number(ck.proventos ?? 0)) > 1) alerts.push({ level: "erro", text: `Leitura do extrato incompleta: proventos lidos ${brl(Number(ck.parsed))} × total do extrato ${brl(Number(ck.proventos))}.` });
    const unmatched = rows.filter((r) => !r.collaborator_id);
    if (unmatched.length) alerts.push({ level: "erro", text: `${unmatched.length} pessoa(s) da folha sem cadastro pelo CPF (a MO delas segue valor hora × 2,6): ${unmatched.slice(0, 8).map((r) => r.name).join(", ")}${unmatched.length > 8 ? "…" : ""}.` });
    if (outside.length) alerts.push({ level: "aviso", text: `${outside.length} pessoa(s) com MO de CLT no sistema e fora desta folha (${brl(outside.reduce((a, [, v]) => a + v, 0))}): ${outside.slice(0, 8).map(([id]) => outsideNames.data?.get(id)?.full_name ?? "…").join(", ")}${outside.length > 8 ? "…" : ""}. Confira se são PJ ou se faltam na folha.` });
    if (sys.total > matchedCost * (1 + TOL)) alerts.push({ level: "erro", text: `O sistema lançou ${pct(sys.total / matchedCost - 1)} a mais que o custo das horas pagas: há horas nos serviços que a folha não pagou (RDO ou escala a conferir).` });
    const over = rows.filter((r) => r.use != null && r.use > 1 + TOL && r.lanc > 100);
    if (over.length) alerts.push({ level: "aviso", text: `${over.length} pessoa(s) com mais horas nos serviços que as pagas (acima de ${num(TOL * 100)}%): ${over.slice(0, 6).map((r) => `${r.name} (${pct(r.use)})`).join(", ")}${over.length > 6 ? "…" : ""}.` });
    const none = rows.filter((r) => r.paid_eq_hours >= 40 && r.lanc < 1 && r.collaborator_id);
    if (none.length) alerts.push({ level: "aviso", text: `${none.length} pessoa(s) com 40 h ou mais pagas e nenhuma hora nos serviços (${brl(none.reduce((a, r) => a + r.work_cost, 0))}): ${none.slice(0, 8).map((r) => r.name).join(", ")}${none.length > 8 ? "…" : ""}.` });
    const odd = rows.filter((r) => r.factor != null && r.paid_eq_hours >= 40 && (r.factor < 1.5 || r.factor > 3.2));
    if (odd.length) alerts.push({ level: "aviso", text: `${odd.length} pessoa(s) com custo real/h fora de 1,5 a 3,2 × o valor hora do extrato: ${odd.slice(0, 6).map((r) => `${r.name} (${num(r.factor!, 2)})`).join(", ")}${odd.length > 6 ? "…" : ""}.` });
  }
  const shown = rows.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));

  if (!eligible.length) return <p className="text-sm text-muted-foreground">A folha real vale a partir de {label(PAYROLL_FROM)}. Escolha um mês a partir daí.</p>;
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={ym} onValueChange={setYm}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>{eligible.map((m) => <SelectItem key={m} value={m}>{label(m)}</SelectItem>)}</SelectContent>
        </Select>
        <span className="text-muted-foreground">
          {files.isLoading ? "Procurando o extrato no SharePoint…" : files.error ? `SharePoint: ${(files.error as Error).message}` : file ? `${file.name} · alterado em ${file.modified ? new Date(file.modified).toLocaleString("pt-BR") : "—"}` : "Extrato do mês ainda não está na pasta do FOPAG"}
          {month && ` · importado em ${new Date(month.imported_at).toLocaleString("pt-BR")}`}
        </span>
        {file && <Button size="sm" variant={outdated(ym) ? "default" : "outline"} disabled={!!busy} onClick={() => void run([ym])}>{month ? "Importar de novo" : "Importar"}</Button>}
        {busy && <span className="text-muted-foreground" aria-live="polite">{busy}</span>}
      </div>

      {!month ? <p className="text-muted-foreground">Sem folha importada para {label(ym)}: a MO deste mês segue valor hora × 2,6.</p> : (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <Stat label="Custo total da folha" value={brl(total)} note="salários e adicionais, férias, afastados, rescisões, comissões, INSS, FGTS e 13º (provisão)" />
            <Stat label="Custo das horas pagas" value={brl(workCost)} note={`${num(Number(t.paidEqHours ?? 0))} h equivalentes · já com 13º, férias, INSS ${pct(Number(t.inssRate ?? 0))} e FGTS`} />
            <Stat label="MO de CLT nos serviços" value={computing ? "calculando…" : brl(sys.total)} note={`${pct(matchedCost ? sys.total / matchedCost : null)} do custo das horas pagas (com cadastro)`} />
            <Stat label="Linha Folha (sem serviço)" value={computing ? "calculando…" : brl(folhaLine)} note={`${pct(total ? folhaLine / total : null)} da folha; entra no Financeiro como despesa sem faturamento`} strong />
          </div>
          <div className="rounded-lg border p-3">
            <p className="mb-2 font-medium">Composição da linha Folha</p>
            <div className="grid gap-x-6 gap-y-1 md:grid-cols-3">
              <Part l="Horas pagas sem serviço (com encargos)" v={workCost - sys.total} />
              <Part l="Férias pagas no mês" v={Number(t.ferias ?? 0)} />
              <Part l="Afastados e aposentados" v={Number(t.afastamentos ?? 0)} />
              <Part l="Rescisões e aviso" v={Number(t.rescisoes ?? 0)} />
              <Part l="Comissões" v={Number(t.comissoes ?? 0)} />
              <Part l="Outros proventos" v={Number(t.outros ?? 0)} />
              <Part l="Encargos das demais verbas (menos a provisão de férias, já no custo/h)" v={total - workCost - Number(t.ferias ?? 0) - Number(t.afastamentos ?? 0) - Number(t.rescisoes ?? 0) - Number(t.comissoes ?? 0) - Number(t.outros ?? 0)} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Fora da folha (o sistema já lança à parte): VT, prêmios, café da manhã e reembolsos. Pró-labore fora.</p>
          </div>

          {alerts.length > 0 && (
            <ul className="space-y-1.5">
              {alerts.map((a, i) => <li key={i} className={cn("rounded-md border px-3 py-2", a.level === "erro" ? "border-destructive/50 text-destructive" : "border-border")}>{a.text}</li>)}
            </ul>
          )}
          {!alerts.length && !computing && <p className="text-muted-foreground">Nenhum alerta: folha e sistema conferem dentro de {num(TOL * 100)}%.</p>}

          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">Por pessoa · {rows.length} na folha</p>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nome" className="h-8 w-56" />
          </div>
          <div className="max-h-[50vh] overflow-auto rounded-lg border">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-card text-muted-foreground">
                <tr className="h-9 border-b">
                  <th className="px-2 text-left font-medium">Nome</th>
                  <th className="px-2 text-left font-medium">Cargo</th>
                  <th className="px-2 text-right font-medium" title="Valor hora do extrato">Valor hora</th>
                  <th className="px-2 text-right font-medium" title="Custo das horas pagas ÷ horas equivalentes pagas">Custo real/h</th>
                  <th className="px-2 text-right font-medium" title="Custo real/h ÷ valor hora (no lugar do 2,6)">Fator</th>
                  <th className="px-2 text-right font-medium" title="Horas equivalentes pagas (HE 60% × 1,6, HE 100% × 2, noturno × 0,5)">Horas pagas</th>
                  <th className="px-2 text-right font-medium" title="Horas equivalentes lançadas nos serviços">Nos serviços</th>
                  <th className="px-2 text-right font-medium">Aproveit.</th>
                  <th className="px-2 text-right font-medium">Custo pago</th>
                  <th className="px-2 text-right font-medium">Lançado</th>
                  <th className="px-2 text-right font-medium">Sem serviço</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.emp_code} className="h-8 border-t border-border/40">
                    <td className="truncate px-2" title={`${r.vinculo} · ${r.situacao}${r.collaborator_id ? "" : " · sem cadastro pelo CPF"}`}>{r.name}{!r.collaborator_id && <span className="ml-1 text-destructive">*</span>}{/intermitente/i.test(r.vinculo) && <span className="ml-1 text-muted-foreground">(int.)</span>}</td>
                    <td className="max-w-48 truncate px-2 text-muted-foreground">{r.cargo}</td>
                    <td className="px-2 text-right tabular-nums">{num(r.salary, 2)}</td>
                    <td className="px-2 text-right tabular-nums">{r.hourly_cost ? num(r.hourly_cost, 2) : "—"}</td>
                    <td className={cn("px-2 text-right tabular-nums", r.factor != null && (r.factor < 1.5 || r.factor > 3.2) && "text-destructive")}>{r.factor ? num(r.factor, 2) : "—"}</td>
                    <td className="px-2 text-right tabular-nums">{num(r.paid_eq_hours)}</td>
                    <td className="px-2 text-right tabular-nums">{num(r.sysH)}</td>
                    <td className={cn("px-2 text-right tabular-nums", r.use != null && r.use > 1 + TOL && "text-destructive")}>{pct(r.use)}</td>
                    <td className="px-2 text-right tabular-nums">{brl(r.work_cost)}</td>
                    <td className="px-2 text-right tabular-nums">{brl(r.lanc)}</td>
                    <td className={cn("px-2 text-right tabular-nums", r.idle < 0 && "text-destructive")}>{brl(r.idle)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label: l, value, note, strong }: { label: string; value: string; note: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-lg border p-3", strong && "border-foreground/40")}>
      <p className="text-muted-foreground">{l}</p>
      <p className="font-display text-lg font-medium tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
function Part({ l, v }: { l: string; v: number }) {
  return <div className="flex justify-between gap-3"><span className="text-muted-foreground">{l}</span><span className="tabular-nums">{brl(v)}</span></div>;
}
