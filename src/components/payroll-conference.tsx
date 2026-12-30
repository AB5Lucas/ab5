import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findPayrollExtrato, downloadPayrollExtrato, downloadDecimoExtrato, applyPayrollCafe } from "@/lib/payroll.functions";
import { PAYROLL_FROM, PAYROLL_VERSION, parseExtrato, payrollSummary, readExtratoPdf, decimoMonthly } from "@/lib/payroll-extrato";
import { buildFinanceGroupsAsync, financeBatches, financeList, financeUntil, loadFinanceActive, loadFinanceRaws, loadPayrollMonths, type FinanceLine, type PayrollMonthRow } from "@/lib/finance-data";
import { loadResultShared } from "@/lib/results-engine";
import { cn } from "@/lib/utils";
import { HourCostDialog } from "@/components/hour-cost-detail";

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

type Dl = (a: { data: { ym: string } }) => Promise<{ base64: string }>;
async function importMonth(ym: string, file: { name: string; modified: string | null }, download: Dl, download13: Dl) {
  const { base64 } = await download({ data: { ym } });
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const ex = parseExtrato(await readExtratoPdf(bin));
  if (ex.calc !== "Folha Mensal") throw new Error(`${label(ym)}: o arquivo é do cálculo "${ex.calc || "?"}", não da Folha Mensal`);
  if (ex.ym !== ym) throw new Error(`${label(ym)}: o extrato é da competência ${ex.ym || "?"}`);
  // 13º real do ano (adiantamento ou integral), quando o RH já gravou o extrato; sem ele, 1/11 do pagamento.
  const d13 = await download13({ data: { ym } }).catch(() => ({ base64: "" }));
  const decimo = d13.base64 ? decimoMonthly(parseExtrato(await readExtratoPdf(Uint8Array.from(atob(d13.base64), (c) => c.charCodeAt(0))))) : undefined;
  // Rescisões diluídas pelos até 12 meses já lidos na conta atual; feriados do calendário do sistema.
  const [hol, prev] = await Promise.all([
    supabase.from("holidays").select("date"),
    supabase.from("payroll_months" as never).select("ym, totals").lt("ym", ym).order("ym", { ascending: false }).limit(11),
  ]);
  if (hol.error) throw new Error(hol.error.message);
  if (prev.error) throw new Error(prev.error.message);
  const s = payrollSummary(ex, { ...(decimo ? { decimo } : {}), holidays: (hol.data ?? []).map((h) => h.date as string), previous: ((prev.data ?? []) as unknown as PayrollMonthRow[]).map((m) => m.totals).reverse() });
  if (Math.abs(s.checks.parsed - s.checks.proventos) > 1) throw new Error(`${label(ym)}: leitura incompleta (proventos lidos ${brl(s.checks.parsed)} × total do extrato ${brl(s.checks.proventos)})`);
  const payload = {
    ym, calc: ex.calc, file_name: file.name, file_modified: file.modified ?? "", totals: s.totals, checks: s.checks,
    people: s.people.map((p) => ({
      code: p.code, cpf: p.cpf, name: p.name, vinculo: p.vinculo, situacao: p.situacao, cc: p.cc, cargo: p.cargo, salary: p.salary,
      proventos: p.proventos, base_inss: p.baseInss, fgts: p.fgts, work_pay: p.workPay, work_cost: p.workCost, other_pay: p.otherPay,
      paid_eq_hours: p.paidEqHours, hourly_cost: p.hourly, rubrics: p.rubrics, deductions: ex.employees.find((e) => e.code === p.code)?.deductions ?? [], detail: p.detail,
    })),
  };
  const { data, error } = await supabase.rpc("import_payroll_month" as never, { p: payload } as never);
  if (error) throw new Error(error.message);
  return data as unknown as { people: number; matched: number; hourly: number };
}

/**
 * MO lançada nos serviços no mês, pela mesma conta do Financeiro (mesmas consultas e chaves de cache: abrir uma tela
 * aproveita o que a outra já leu). Todos os serviços com movimento no ano; a conferência é só de admin.
 */
function useMonthLines(ym: string, payroll: PayrollMonthRow[] | undefined) {
  const qc = useQueryClient();
  const year = ym.slice(0, 4);
  const yStart = `${year}-01-01`, yEnd = `${year}-12-31`;
  const works = useQuery({ queryKey: ["fin-works"], staleTime: 10 * 60_000, queryFn: async () => (await supabase.from("works").select("*, clients(name)").order("name")).data ?? [] });
  const holidays = useQuery({ queryKey: ["holidays-dates"], queryFn: async () => ((await supabase.from("holidays").select("date")).data ?? []).map((h) => h.date as string) });
  const active = useQuery({ queryKey: ["fin-active", yStart, yEnd], staleTime: 10 * 60_000, queryFn: () => loadFinanceActive(yStart, yEnd) });
  const list = useMemo(() => financeList(works.data ?? [], active.data, yStart, yEnd), [works.data, active.data, yStart, yEnd]);
  const batches = useMemo(() => financeBatches(list), [list]);
  const batchKey = useMemo(() => batches.map((b) => `${b.key}:${b.ids.join(",")}`).sort().join("|"), [batches]);
  const raws = useQuery({
    queryKey: ["fin-client-raw", batchKey, financeUntil(year)], staleTime: 10 * 60_000, enabled: !!active.data && !!works.data,
    queryFn: () => loadFinanceRaws(batches, qc.fetchQuery({ queryKey: ["fin-shared"], staleTime: 10 * 60_000, queryFn: loadResultShared }), { until: financeUntil(year) }),
  });
  const [out, setOut] = useState<{ key: string; lines: FinanceLine[] } | null>(null);
  useEffect(() => {
    if (!raws.data || !payroll || !ym) return;
    let cancelled = false;
    void buildFinanceGroupsAsync(list, raws.data, [ym], year, holidays.data ?? [], works.data ?? [], () => cancelled, [], payroll).then((g) => {
      if (!cancelled && g) setOut({ key: ym, lines: g.flatMap((x) => x.lines) });
    });
    return () => { cancelled = true; };
  }, [list, raws.data, ym, year, holidays.data, works.data, payroll]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = out?.key === ym && !raws.isFetching;
  return { lines: ready ? out!.lines : [], computing: !ready, error: raws.error ?? active.error };
}

/** Meses já conferidos nesta aba do navegador (a leitura automática roda uma vez por mês). */
const triedMonths = new Set<string>();
/** Meses de PAYROLL_FROM até ym (no máximo os últimos 24). */
function monthsUpTo(ym: string): string[] {
  const out: string[] = [];
  let [y = 0, m = 1] = PAYROLL_FROM.split("-").map(Number);
  for (let s = `${PAYROLL_FROM}`; s <= ym; ) { out.push(s); m += 1; if (m > 12) { m = 1; y += 1; } s = `${y}-${String(m).padStart(2, "0")}`; }
  return out.slice(-24);
}
/**
 * Leitura automática do extrato do mês (junto com os espelhos de ponto, no Comparativo): se o "114-Extrato Mensal.pdf"
 * da pasta do mês é novo ou foi atualizado no SharePoint, lê e grava; a MO das obras passa a usar o custo real/h.
 * Só para admin (a gravação exige admin); para os outros não faz nada.
 */
export function usePayrollImport(ym: string, enabled: boolean) {
  const qc = useQueryClient();
  const find = useServerFn(findPayrollExtrato);
  const download = useServerFn(downloadPayrollExtrato);
  const download13 = useServerFn(downloadDecimoExtrato);
  const cafe = useServerFn(applyPayrollCafe);
  const on = enabled && ym >= PAYROLL_FROM;
  const payrollQ = useQuery({ queryKey: ["fin-payroll", ym.slice(0, 4)], enabled: on, staleTime: 30 * 60_000, queryFn: () => loadPayrollMonths(ym.slice(0, 4)) });
  const payroll = (payrollQ.data ?? []).filter((p) => !p.est);
  const [busy, setBusy] = useState<string | null>(null);
  // Todos os meses da folha real até o ciclo aberto (no máximo 24): qualquer extrato novo ou atualizado (inclusive pelo
  // extrato do 13º) é lido sozinho junto com os espelhos, sem precisar abrir mês por mês.
  const months = monthsUpTo(ym);
  const files = useQuery({
    queryKey: ["payroll-files", ym], enabled: on, staleTime: 5 * 60_000, retry: false,
    queryFn: () => find({ data: { months } }),
  });
  const otherYears = [...new Set(months.map((m) => m.slice(0, 4)))].filter((y) => y !== ym.slice(0, 4));
  const prevQ = useQuery({ queryKey: ["fin-payroll", otherYears[0] ?? "-"], enabled: on && otherYears.length > 0, staleTime: 30 * 60_000, queryFn: () => loadPayrollMonths(otherYears[0]!) });
  const month = payroll.find((p) => p.ym === ym) ?? null;
  const file = files.data?.found.find((f) => f.ym === ym) ?? null;
  const outdated = !!file && (!month || Number(month.totals?.v ?? 1) < PAYROLL_VERSION || (!!file.modified && (!month.file_modified || new Date(file.modified).getTime() > new Date(month.file_modified).getTime() + 1000)));
  const isOutdated = (f: { ym: string; modified: string | null }) => {
    const m = [...payroll, ...(prevQ.data ?? []).filter((p) => !p.est)].find((p) => p.ym === f.ym);
    return !m || Number(m.totals?.v ?? 1) < PAYROLL_VERSION || (!!f.modified && (!m.file_modified || new Date(f.modified).getTime() > new Date(m.file_modified).getTime() + 1000));
  };
  const runOne = async (f: { ym: string; name: string; modified: string | null }) => {
    setBusy(`Lendo o extrato da folha de ${label(f.ym)}…`);
    try {
      const r = await importMonth(f.ym, f, download, download13);
      // Café da manhã da folha: rateado nos serviços pelas horas do mês (lançamentos com descrição própria).
      const c = await cafe({ data: { ym: f.ym } });
      toast.success(`Folha de ${label(f.ym)} lida: ${r.people} pessoas, ${r.matched} no cadastro, ${r.hourly} com custo real/h nas obras. Café da manhã: ${brl(c.total)} em ${c.works} serviços.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const run = async (all = false) => {
    // Em ordem de mês: a diluição das rescisões usa os meses anteriores já lidos.
    const list = all ? (files.data?.found ?? []).filter(isOutdated).sort((a, b) => a.ym.localeCompare(b.ym)) : file ? [file] : [];
    if (!list.length) return;
    for (const f of list) await runOne(f);
    setBusy(null);
    // Custo real/h entra no cálculo: relê as pessoas (embutido em collaborators) e refaz Financeiro, Fechamento e Resultados.
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["fin-payroll"] }),
      qc.invalidateQueries({ queryKey: ["payroll-people"] }),
      qc.invalidateQueries({ queryKey: ["fin-shared"] }),
      qc.invalidateQueries({ queryKey: ["fin-client-raw"] }),
    ]);
  };
  useEffect(() => {
    if (!on || !files.data || !payrollQ.data || (otherYears.length > 0 && !prevQ.data) || triedMonths.has(ym)) return;
    triedMonths.add(ym);
    if ((files.data.found ?? []).some(isOutdated)) void run(true);
  }, [on, files.data, payrollQ.data, prevQ.data, ym]); // eslint-disable-line react-hooks/exhaustive-deps
  return { on, payrollQ, payroll, month, file, files, outdated, busy, run };
}

/** Conferência de um mês (competência da folha); fica na aba Comparativo de Remuneração. */
export function PayrollConference({ ym }: { ym: string }) {
  const { payrollQ, month, file, files, outdated, busy, run } = usePayrollImport(ym, true);
  const eligible = ym >= PAYROLL_FROM ? [ym] : [];
  const { lines, computing } = useMonthLines(ym, payrollQ.data);
  const [q, setQ] = useState("");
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
  const idle = workCost - sys.total;
  const [hour, setHour] = useState<{ id: string; name: string } | null>(null);

  const alerts: { level: "erro" | "aviso"; text: string }[] = [];
  if (month) {
    const ck = month.checks ?? {};
    if (Math.abs(Number(ck.parsed ?? 0) - Number(ck.proventos ?? 0)) > 1) alerts.push({ level: "erro", text: `Leitura do extrato incompleta: proventos lidos ${brl(Number(ck.parsed))} × total do extrato ${brl(Number(ck.proventos))}.` });
    const unmatched = rows.filter((r) => !r.collaborator_id);
    if (unmatched.length) alerts.push({ level: "erro", text: `${unmatched.length} pessoa(s) da folha sem cadastro pelo CPF (a MO delas segue a provisória: valor hora × fator real da empresa): ${unmatched.slice(0, 8).map((r) => r.name).join(", ")}${unmatched.length > 8 ? "…" : ""}.` });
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
        <span className="font-medium">Folha de {label(ym)}</span>
        <span className="text-muted-foreground">
          {files.isLoading ? "Procurando o extrato no SharePoint…" : files.error ? `SharePoint: ${(files.error as Error).message}` : file ? `${file.name} · alterado em ${file.modified ? new Date(file.modified).toLocaleString("pt-BR") : "—"}` : "Extrato do mês ainda não está na pasta do FOPAG"}
          {month && ` · importado em ${new Date(month.imported_at).toLocaleString("pt-BR")}`}
        </span>
        {file && <Button size="sm" variant={outdated ? "default" : "outline"} disabled={!!busy} onClick={() => void run()}>{month ? "Importar de novo" : "Importar"}</Button>}
        {busy && <span className="text-muted-foreground" aria-live="polite">{busy}</span>}
      </div>

      {!month ? <p className="text-muted-foreground">Sem folha importada para {label(ym)}: a MO deste mês é a provisória (só folha e encargos: custo real/h do último extrato de cada pessoa ou valor hora × fator real da empresa; refeição, EPI, transporte e VT entram pelo valor exato).</p> : (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <Stat label="Custo total da folha" value={brl(total)} note="horas pagas com todos os encargos diluídos + afastamentos pagos pela empresa" />
            <Stat label="Custo das horas pagas" value={brl(workCost)} note={`${num(Number(t.paidEqHours ?? 0))} h equivalentes · já com comissões, 13º, férias, rescisões, INSS ${pct(Number(t.inssRate ?? 0))} e FGTS`} />
            <Stat label="MO de CLT nos serviços" value={computing ? "calculando…" : brl(sys.total)} note={`${pct(matchedCost ? sys.total / matchedCost : null)} do custo das horas pagas (com cadastro)`} />
            <Stat label="Horas pagas sem serviço" value={computing ? "calculando…" : brl(idle)} note={`${pct(workCost ? idle / workCost : null)} do custo das horas, pelo ciclo de 26 a 25. No Fechamento a conta usa o mês do calendário, para fechar com a folha`} strong />
          </div>
          <div className="rounded-lg border p-3">
            <p className="mb-2 font-medium">Encargos diluídos na hora × pagos no extrato do mês</p>
            <div className="grid gap-x-6 gap-y-1 md:grid-cols-3">
              <Part l="13º diluído nas horas" v={Number(t.prov13 ?? 0)} />
              <Part l="Férias diluídas nas horas" v={Number(t.provFerias ?? 0)} />
              <Part l="Rescisões diluídas nas horas" v={Number(t.provResc ?? 0)} />
              <Part l="13º pago em rescisões (não soma)" v={Number(t.pagoDecimo ?? 0)} />
              <Part l="Férias pagas no mês (não soma)" v={Number(t.pagoFerias ?? 0)} />
              <Part l="Custo extra de rescisões no mês (não soma)" v={Number(t.rescExtra ?? 0)} />
              <Part l="Comissões, na hora dos vendedores" v={Number(t.comissoes ?? 0)} />
              <Part l="Faltas descontadas" v={-Number(t.faltas ?? 0)} />
              <Part l="Atestados e afastamentos (linhas à parte)" v={Number(t.afastamentos ?? 0)} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Fora da folha (o sistema já lança à parte): VT, prêmios, café da manhã e reembolsos. Pró-labore fora. Afastados pagos pelo INSS ({brl(Number(t.afastInss ?? 0))}) entram e saem do extrato: custo zero.</p>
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
                    <td className="px-2 text-right tabular-nums">{r.hourly_cost ? (r.collaborator_id ? <button type="button" className="underline decoration-dotted underline-offset-2" title="Ver o que entra no valor da hora" onClick={() => setHour({ id: r.collaborator_id!, name: r.name })}>{num(r.hourly_cost, 2)}</button> : num(r.hourly_cost, 2)) : "—"}</td>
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
      {hour && <HourCostDialog id={hour.id} name={hour.name} yms={[ym]} onClose={() => setHour(null)} />}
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
