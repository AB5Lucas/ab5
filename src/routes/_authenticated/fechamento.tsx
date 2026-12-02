import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpDown, ChevronLeft, ChevronRight, Download, Gift, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { MultiFilter } from "@/components/multi-filter";
import { SearchSelect } from "@/components/search-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/hooks/use-auth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DriverBonusPage } from "@/components/premiacoes/premio-motorista";
import { BonusPage } from "@/components/premiacoes/premio-viagem";
import { VoucherPage } from "@/components/premiacoes/vale-transporte";
import { PrizeHoursPage } from "@/components/premiacoes/horas-premio";
import { useCanPrizeHours } from "@/hooks/use-can-prize-hours";
import { useServerFn } from "@tanstack/react-start";
import { loadFopagSources, saveApontamento } from "@/lib/fopag.functions";
import { cafeDiscounts, compensatoryHours, fopagPaths, pharmacyDiscounts } from "@/lib/fopag";
import { buildApontamentoFol, pdfLines, type FolRow } from "@/lib/apontamento-fol";
import { prizeAmount, prizePeriod } from "@/lib/prize-hours";
import { loadClosing, periodOf, type Adjustment, type ClosingRow } from "@/lib/closing";

/** xlsx (~480 KB) só é baixado ao exportar. */
const loadXlsx = () => import("xlsx");

export const Route = createFileRoute("/_authenticated/fechamento")({
  head: () => ({
    meta: [
      { title: "Premiações | AB5 Hub" },
      { name: "description", content: "Fechamento mensal de refeições, vale-transporte e prêmio viagem por colaborador." },
      { property: "og:title", content: "Premiações | AB5 Hub" },
      { property: "og:description", content: "Consolidação mensal de refeições, VT e prêmio viagem." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } =>
    TABS.some((t) => t.v === s["tab"]) ? { tab: s["tab"] as Tab } : {},
  component: PrizesPage,
});

const TABS = [
  { v: "fechamento", l: "Premiações" },
  { v: "premio-motorista", l: "Prêmio Motorista" },
  { v: "premio-viagem", l: "Prêmio Viagem" },
  { v: "vale-transporte", l: "Vale Transporte" },
  { v: "horas-premio", l: "Horas Prêmio" },
] as const;
type Tab = (typeof TABS)[number]["v"];

function PrizesPage() {
  const { role } = useCurrentUser();
  const canHP = useCanPrizeHours();
  const { tab = "fechamento" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <Tabs pageTabs value={tab === "horas-premio" && !canHP ? "fechamento" : tab} onValueChange={(v) => navigate({ search: v === "fechamento" ? {} : { tab: v as Tab }, replace: true })}>
      <TabsList>
        {TABS.filter((t) => t.v !== "horas-premio" || canHP).map((t) => <TabsTrigger key={t.v} value={t.v}>{t.l}</TabsTrigger>)}
      </TabsList>
      <TabsContent value="fechamento" className="mt-4"><ClosingPage /></TabsContent>
      <TabsContent value="premio-motorista" className="mt-4"><DriverBonusPage /></TabsContent>
      <TabsContent value="premio-viagem" className="mt-4"><BonusPage /></TabsContent>
      <TabsContent value="vale-transporte" className="mt-4"><VoucherPage /></TabsContent>
      {canHP && <TabsContent value="horas-premio" className="mt-4"><PrizeHoursPage /></TabsContent>}
    </Tabs>
  );
}

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const brFull = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const currentMonth = () => {
  const d = new Date();
  if (d.getDate() >= 26) d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const shift = (m: string, n: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
type SortKey = "reg" | "name" | "meals" | "vt" | "prize" | "general";
type Detail = { kind: "meals" | "vt" | "premio" | "geral"; id: string } | null;
const KIND_LABEL = { vt: "Vale Transporte", premio: "Prêmio Viagem", geral: "Prêmio Geral" } as const;

function ClosingPage() {
  const { canWrite } = useCurrentUser();
  const [month, setMonth] = useState(currentMonth());
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "name", asc: true });
  const [detail, setDetail] = useState<Detail>(null);
  const [adding, setAdding] = useState(false);

  const data = useQuery({ queryKey: ["closing", month], queryFn: () => loadClosing(month) });
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const rows = useMemo(() => {
    const raw = data.data ?? [];
    const inR = (d: string) => (!from || d >= from) && (!to || d <= to);
    const ranged = !!(from || to);
    return raw.filter((r) => !types.length || types.includes(r.contract ?? "efetivo")).map((r) => {
      if (!ranged) return r;
      const days = r.days.filter((d) => inR(d.date));
      const vtRows = r.vtRows.filter((v) => inR(v.date));
      const prizeRows = r.prizeRows.filter((p) => inR(p.date));
      const adjustments = r.adjustments.filter((a) => inR(a.entry_date));
      const fixed = r.vtAuto - r.vtRows.reduce((s, v) => s + v.value, 0);
      const vtAuto = vtRows.reduce((s, v) => s + v.value, 0) + (vtRows.some((v) => v.pays) ? fixed : 0);
      return {
        ...r, days, vtRows, prizeRows, adjustments, vtAuto,
        meals: days.filter((d) => d.counted).length,
        prizeAuto: prizeRows.reduce((s, p) => s + p.value, 0),
        vtManual: adjustments.filter((a) => a.kind === "vt").reduce((s, a) => s + Number(a.amount), 0),
        prizeManual: adjustments.filter((a) => a.kind === "premio").reduce((s, a) => s + Number(a.amount), 0),
        generalManual: adjustments.filter((a) => a.kind === "geral").reduce((s, a) => s + Number(a.amount), 0),
      };
    }).filter((r) => !ranged || r.days.length || r.vtRows.length || r.adjustments.length);
  }, [data.data, from, to, types]);
  const vt = (r: ClosingRow) => r.vtAuto + r.vtManual;
  const prize = (r: ClosingRow) => r.prizeAuto + r.prizeManual;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = rows.filter((r) => !s || r.name.toLowerCase().includes(s) || r.reg.toLowerCase().includes(s));
    const val = (r: ClosingRow) => ({ reg: r.reg, name: r.name, meals: r.meals, vt: vt(r), prize: prize(r), general: r.generalManual })[sort.key];
    return f.sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y), "pt-BR", { numeric: true });
      return sort.asc ? c : -c;
    });
  }, [rows, q, sort]);

  const tot = list.reduce((t, r) => ({ meals: t.meals + r.meals, vt: t.vt + vt(r), prize: t.prize + prize(r), general: t.general + r.generalManual }), { meals: 0, vt: 0, prize: 0, general: 0 });
  const current = detail ? rows.find((r) => r.id === detail.id) ?? null : null;
  const { start, end } = periodOf(month);
  const endIncl = new Date(end + "T12:00:00"); endIncl.setDate(endIncl.getDate() - 1);
  const endLabel = endIncl.toISOString().slice(0, 10);

  const loadSources = useServerFn(loadFopagSources);
  const saveFile = useServerFn(saveApontamento);
  const [exporting, setExporting] = useState(false);
  /** Apontamentos_FOL no modelo do RH: baixa no navegador e grava na pasta APONTAMENTOS do mês. */
  async function exportXlsx() {
    setExporting(true);
    try {
      const XLSX = await loadXlsx();
      const p = fopagPaths(month);
      const pp = prizePeriod(month);
      const [src, hp] = await Promise.all([
        loadSources({ data: { ym: month } }),
        supabase.from("prize_hours").select("collaborator_id, hours, hourly_rate, multiplier").gte("entry_date", pp.start).lte("entry_date", pp.end),
      ]);
      const hpBy = new Map<string, number>();
      for (const e of hp.data ?? []) hpBy.set(e.collaborator_id, (hpBy.get(e.collaborator_id) ?? 0) + prizeAmount(Number(e.hours), Number(e.hourly_rate), Number(e.multiplier)));
      const bin = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const people = [...rows].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      const warn: string[] = [];
      let cafe = new Map<string, number>();
      if (src.cafe) {
        const wb = XLSX.read(bin(src.cafe), { cellDates: true });
        const ws = wb.Sheets["BASE"] ?? wb.Sheets[wb.SheetNames[0]!]!;
        const r = cafeDiscounts(XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true }), people.map((x) => x.name));
        cafe = r.byName;
        if (r.unmatched.length) warn.push(`Café Mars sem colaborador: ${r.unmatched.join(", ")}`);
      } else warn.push("Desconto café Mars não encontrado na pasta do mês");
      let farm = new Map<number, { name: string; total: number }>();
      if (src.farmacia) {
        farm = pharmacyDiscounts(await pdfLines(bin(src.farmacia)));
        const regs = new Set(people.map((x) => Number(x.reg)));
        const miss = [...farm].filter(([k]) => !regs.has(k)).map(([k, v]) => `${k} ${v.name}`);
        if (miss.length) warn.push(`Farmácia sem colaborador no mês: ${miss.join(", ")}`);
      } else warn.push("Desconto farmácia não encontrado na pasta do mês");
      let folga = new Map<number, number>();
      if (src.folga) {
        const wb = XLSX.read(bin(src.folga));
        folga = compensatoryHours(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, raw: true }));
      } else warn.push("Horas folga não encontrada na pasta do mês");
      const out: FolRow[] = people.map((r) => ({
        reg: r.reg, name: r.name, C: hpBy.get(r.id), D: vt(r), E: r.meals * 5.2, F: prize(r), G: r.generalManual, N: r.meals * 20 * 0.01,
        O: cafe.get(r.name), S: farm.get(Number(r.reg))?.total, V: folga.get(Number(r.reg)),
      }));
      const bytes = await buildApontamentoFol(out);
      const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = p.apontamentoName; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      let b64 = ""; for (let i = 0; i < bytes.length; i += 0x8000) b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const saved = await saveFile({ data: { ym: month, b64: btoa(b64) } });
      if (saved.ok) toast.success(`Salvo em ${saved.path}`); else toast.warning(`Baixado, mas não foi salvo na pasta do RH (${saved.error}).`);
      if (warn.length) toast.warning(warn.join(" · "), { duration: 15000 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao exportar");
    } finally { setExporting(false); }
  }

  const head = (key: SortKey, label: string, right = false) => (
    <TableHead className={right ? "text-right" : ""}>
      <button className="inline-flex items-center gap-1" onClick={() => setSort((s) => ({ key, asc: s.key === key ? !s.asc : true }))}>
        {label} <ArrowUpDown className="h-3 w-3" />
      </button>
    </TableHead>
  );

  return (
    <div className="space-y-4">
      <PageHeader title="Premiações" description={`Competência ${monthLabel(month)} — de ${brFull(start)} a ${brFull(endLabel)}.`} />
      <div className="panel flex flex-wrap items-end gap-3 p-3">
        <div className="flex items-end gap-1">
          <Button variant="outline" onClick={() => setMonth(shift(month, -1))}><ChevronLeft className="h-4 w-4" /> Anterior</Button>
          <div>
            <Label className="text-xs">Competência</Label>
            <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" />
          </div>
          <Button variant="outline" onClick={() => setMonth(shift(month, 1))}>Próximo <ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div>
          <Label className="text-xs">De</Label>
          <Input type="date" min={start} max={endLabel} value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </div>
        <div>
          <Label className="text-xs">Até</Label>
          <Input type="date" min={start} max={endLabel} value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </div>
        <MultiFilter
          title="Tipo"
          options={[{ value: "efetivo", label: "Efetivos" }, { value: "intermitente", label: "Intermitentes" }, { value: "pj", label: "PJs" }]}
          values={types}
          onChange={setTypes}
          className="w-40"
          labelClassName="text-xs"
        />
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar por matrícula ou nome" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {canWrite && <Button variant="outline" onClick={() => setAdding(true)}><Gift className="h-4 w-4" /> Adicionar prêmio</Button>}
        <Button onClick={exportXlsx} disabled={!rows.length || exporting}><Download className="h-4 w-4" /> {exporting ? "Exportando…" : "Exportar Planilha"}</Button>
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {head("reg", "Matrícula")}
              {head("name", "Nome completo")}
              {head("meals", "Quantidade de refeição", true)}
              {head("vt", "Vale Transporte + Prêmio Motorista", true)}
              {head("prize", "Valor pago de Prêmio Viagem", true)}
              {head("general", "Prêmios Gerais", true)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.isLoading && <TableRow><TableCell colSpan={6}>Carregando...</TableCell></TableRow>}
            {!data.isLoading && !list.length && <TableRow><TableCell colSpan={6} className="text-muted-foreground">Nenhum colaborador nesta competência.</TableCell></TableRow>}
            {list.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.reg}</TableCell>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right"><button className="underline-offset-2 hover:underline" onClick={() => setDetail({ kind: "meals", id: r.id })}>{r.meals}</button></TableCell>
                <TableCell className="text-right"><button className="underline-offset-2 hover:underline" onClick={() => setDetail({ kind: "vt", id: r.id })}>{money(vt(r))}</button></TableCell>
                <TableCell className="text-right"><button className="underline-offset-2 hover:underline" onClick={() => setDetail({ kind: "premio", id: r.id })}>{money(prize(r))}</button></TableCell>
                <TableCell className="text-right"><button className="underline-offset-2 hover:underline" onClick={() => setDetail({ kind: "geral", id: r.id })}>{money(r.generalManual)}</button></TableCell>
              </TableRow>
            ))}
          </TableBody>
          {list.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-semibold">TOTAL</TableCell>
                <TableCell className="text-right font-semibold">{tot.meals}</TableCell>
                <TableCell className="text-right font-semibold">{money(tot.vt)}</TableCell>
                <TableCell className="text-right font-semibold">{money(tot.prize)}</TableCell>
                <TableCell className="text-right font-semibold">{money(tot.general)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {current && detail && (
            <>
              <DialogHeader>
                <DialogTitle>{detail.kind === "meals" ? "Refeições" : detail.kind === "geral" ? "Prêmios Gerais" : KIND_LABEL[detail.kind]} — {current.name}</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">Competência: {monthLabel(month)}</p>
              {detail.kind === "meals" && <MealsDetail r={current} />}
              {detail.kind === "vt" && <VtDetail r={current} />}
              {detail.kind === "premio" && <PrizeDetail r={current} />}
              {detail.kind !== "meals" && (
                <ManualSection r={current} kind={detail.kind} month={month} canWrite={canWrite} auto={detail.kind === "vt" ? current.vtAuto : detail.kind === "premio" ? current.prizeAuto : 0} />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      <AddGeneralPrize open={adding} onClose={() => setAdding(false)} month={month} />
    </div>
  );
}

/** Data do lançamento: hoje se estiver na competência aberta, senão o 1º dia dela. */
function entryDateFor(month: string) {
  const { start, end } = periodOf(month);
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return today >= start && today < end ? today : start;
}

function AddGeneralPrize({ open, onClose, month }: { open: boolean; onClose: () => void; month: string }) {
  const qc = useQueryClient();
  const [person, setPerson] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [comp, setComp] = useState(month);
  useEffect(() => { if (open) setComp(month); }, [open, month]);
  const people = useQuery({
    queryKey: ["collaborators-active-names"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("collaborators").select("id, full_name, registration_number").eq("status", "active").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const value = Number(amount.replace(/\./g, "").replace(",", "."));
  const ok = !!person && !!comp && value > 0 && !!reason.trim();
  const reset = () => { setPerson(""); setAmount(""); setReason(""); onClose(); };
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("closing_adjustments").insert({
        collaborator_id: person, kind: "geral", entry_date: entryDateFor(comp), description: "Prêmio geral", amount: value, notes: reason.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Prêmio lançado"); qc.invalidateQueries({ queryKey: ["closing"] }); reset(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && reset()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Adicionar prêmio</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Entra na coluna Prêmios Gerais da competência escolhida.</p>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Nome</Label>
            <SearchSelect value={person} onChange={setPerson} placeholder="Escolha o colaborador" searchPlaceholder="Digite o nome ou a matrícula"
              options={(people.data ?? []).map((c) => ({ value: c.id, label: c.full_name, hint: c.registration_number ?? undefined }))} />
          </div>
          <div className="space-y-1">
            <Label>Competência (mês)</Label>
            <Input type="month" value={comp} onChange={(e) => setComp(e.target.value)} />
            {comp && <p className="text-xs text-muted-foreground">{monthLabel(comp)}</p>}
          </div>
          <div className="space-y-1">
            <Label>Valor (R$)</Label>
            <Input inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Motivo <span className="text-destructive">*</span></Label>
            <Textarea placeholder="Obrigatório" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={reset}>Cancelar</Button>
          <Button disabled={!ok || save.isPending} onClick={() => save.mutate()}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MealsDetail({ r }: { r: ClosingRow }) {
  return (
    <>
      <Table>
        <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Obra</TableHead><TableHead>Situação</TableHead><TableHead>Contabilizado</TableHead></TableRow></TableHeader>
        <TableBody>
          {r.days.map((d) => (
            <TableRow key={d.date}>
              <TableCell>{br(d.date)}</TableCell><TableCell>{d.work}</TableCell><TableCell>{d.status}</TableCell>
              <TableCell>{d.counted ? "✓" : "Não"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-sm font-semibold">Total de refeições: {r.meals}</p>
    </>
  );
}

function VtDetail({ r }: { r: ClosingRow }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Obra</TableHead><TableHead>VT</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
      <TableBody>
        {r.vtRows.length === 0 && <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sem dias com VT.</TableCell></TableRow>}
        {r.vtRows.map((v, i) => (
          <TableRow key={i}><TableCell>{br(v.date)}</TableCell><TableCell>{v.work}</TableCell><TableCell>{v.pays ? "Sim" : "Não"}</TableCell><TableCell className="text-right">{money(v.value)}</TableCell></TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function PrizeDetail({ r }: { r: ClosingRow }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Veículo</TableHead><TableHead>Obra</TableHead><TableHead className="text-right">Distância</TableHead><TableHead className="text-right">Prêmio</TableHead></TableRow></TableHeader>
      <TableBody>
        {r.prizeRows.length === 0 && <TableRow><TableCell colSpan={6} className="text-muted-foreground">Sem viagens com prêmio.</TableCell></TableRow>}
        {r.prizeRows.map((p, i) => (
          <TableRow key={i}><TableCell>{br(p.date)}</TableCell><TableCell>{p.vehicle}</TableCell><TableCell>{p.work}</TableCell><TableCell className="text-right">{p.distance.toLocaleString("pt-BR")} km</TableCell><TableCell className="text-right">{money(p.value)}</TableCell></TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ManualSection({ r, kind, month, canWrite, auto }: { r: ClosingRow; kind: "vt" | "premio" | "geral"; month: string; canWrite: boolean; auto: number }) {
  const qc = useQueryClient();
  const items = r.adjustments.filter((a) => a.kind === kind);
  const manual = items.reduce((s, a) => s + Number(a.amount), 0);
  const [edit, setEdit] = useState<Partial<Adjustment> | null>(null);
  const { start } = periodOf(month);
  const label = KIND_LABEL[kind];
  const isGeneral = kind === "geral";

  const save = useMutation({
    mutationFn: async () => {
      if (isGeneral && !edit!.notes?.trim()) throw new Error("Informe o motivo do prêmio.");
      const payload = {
        collaborator_id: r.id, kind, entry_date: edit!.entry_date!, description: edit!.description || null,
        amount: Number(String(edit!.amount ?? 0).replace(",", ".")) || 0, notes: edit!.notes || null,
      };
      const res = edit!.id
        ? await supabase.from("closing_adjustments").update(payload).eq("id", edit!.id)
        : await supabase.from("closing_adjustments").insert(payload);
      if (res.error) throw res.error;
    },
    onSuccess: () => { toast.success("Lançamento salvo"); setEdit(null); qc.invalidateQueries({ queryKey: ["closing"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("closing_adjustments").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Lançamento excluído"); qc.invalidateQueries({ queryKey: ["closing"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3 border-t border-border pt-3">
      <div className="flex items-center justify-between">
        <p className="font-display text-sm font-semibold uppercase tracking-wide">{isGeneral ? "Prêmios lançados" : "Lançamentos manuais"}</p>
        {canWrite && <Button size="sm" onClick={() => setEdit({ entry_date: isGeneral ? entryDateFor(month) : start, amount: 0, ...(isGeneral ? { description: "Prêmio geral" } : {}) })}><Plus className="h-4 w-4" /> Adicionar {label}</Button>}
      </div>
      {items.length > 0 && (
        <Table>
          <TableBody>
            {items.map((a) => (
              <TableRow key={a.id}>
                <TableCell>{br(a.entry_date)}</TableCell>
                <TableCell><Badge variant="secondary">{isGeneral ? "Prêmio" : "Manual"}</Badge></TableCell>
                <TableCell>{a.description}{a.notes && <span className="block text-xs text-muted-foreground">{a.notes}</span>}</TableCell>
                <TableCell className="text-right">{money(Number(a.amount))}</TableCell>
                <TableCell className="w-20 text-right">
                  {canWrite && (
                    <>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEdit(a)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => confirm("Excluir este lançamento?") && remove.mutate(a.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {isGeneral && !items.length && <p className="text-sm text-muted-foreground">Nenhum prêmio geral nesta competência.</p>}
      {isGeneral ? <p className="text-sm font-semibold">Total de prêmios gerais: {money(manual)}</p> : <div className="grid gap-1 text-sm sm:grid-cols-3">
        <p><span className="text-muted-foreground">{kind === "vt" ? "VT" : "Prêmio"} automático:</span> {money(auto)}</p>
        <p><span className="text-muted-foreground">Ajustes manuais:</span> {money(manual)}</p>
        <p className="font-semibold">Total pago: {money(auto + manual)}</p>
      </div>}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit?.id ? "Editar" : "Adicionar"} {label}{isGeneral ? "" : " (Manual)"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="space-y-3">
              <div><Label>Data</Label><Input type="date" value={edit.entry_date ?? ""} onChange={(e) => setEdit({ ...edit, entry_date: e.target.value })} /></div>
              <div><Label>{kind === "vt" ? "Obra ou descrição" : "Descrição"}</Label><Input value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></div>
              <div><Label>Valor (R$)</Label><Input value={String(edit.amount ?? "")} onChange={(e) => setEdit({ ...edit, amount: e.target.value as unknown as number })} /></div>
              <div><Label>{isGeneral ? <>Motivo <span className="text-destructive">*</span></> : "Observação"}</Label><Textarea value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button disabled={!edit?.entry_date || (isGeneral && (!edit?.notes?.trim() || !(Number(String(edit?.amount ?? 0).replace(",", ".")) > 0))) || save.isPending} onClick={() => save.mutate()}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
