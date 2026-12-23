import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Pill, useClientsList, todayISO } from "@/components/compras/sc-shared";
import { useCurrentUser } from "@/hooks/use-auth";
import { SC_CATEGORIES, SC_NATURES, SC_PRIORITIES, SC_UNITS, FIXED_OBSERVERS, priorityClass } from "@/lib/purchase-requests";
import { dueError } from "@/lib/almoxarifado";
import { SearchSelect } from "@/components/search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { almRpc, useWarehouses } from "./use-alm";
import { PhotoCell, RATEIO, ReqObserversField, useClientCc } from "./req-shared";

type Delivery = "ab5" | "cliente" | "retirar" | "outro";
type Line = { k: number; quantity: string; unit: string; description: string; notes: string; work_id: string; cc: string; budget: string; photo_path: string | null };
const blank = (k: number): Line => ({ k, quantity: "", unit: "UN", description: "", notes: "", work_id: RATEIO, cc: "", budget: "", photo_path: null });
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Dados para começar o formulário já preenchido (botão Copiar da lista). */
export type ReqPrefill = {
  warehouse: string; category: string; nature: string; priority: string; client: string; delivery: Delivery; place: string; justification: string; notes: string;
  observers: string[]; items: { quantity: number; unit: string; description: string; notes: string | null; work_id: string | null; cc_code: string | null; budget: number | null; photo_path: string | null }[];
};

/** Nova requisição com o mesmo visual da Nova solicitação de compra: cabeçalho em campos e itens em tabela. */
export function AlmRequestForm({ onClose, onCreated, prefill }: { onClose: () => void; onCreated?: (id: string) => void; prefill?: ReqPrefill | undefined }) {
  const clients = useClientsList(); const whs = useWarehouses(); const qc = useQueryClient();
  const { profile, user } = useCurrentUser();
  const active = (whs.data ?? []).filter((w) => w.active);
  const [f, setF] = useState({ warehouse: prefill?.warehouse ?? "", category: prefill?.category ?? "", nature: prefill?.nature ?? "", priority: prefill?.priority ?? "", client: prefill?.client ?? "",
    warehouseDue: "", itemsDue: "", delivery: (prefill?.delivery ?? "ab5") as Delivery, place: prefill?.place ?? "", justification: prefill?.justification ?? "", notes: prefill?.notes ?? "" });
  const [step, setStep] = useState<1 | 2>(1);
  const [observers, setObservers] = useState<string[]>(prefill?.observers ?? []);
  const [lines, setLines] = useState<Line[]>(prefill?.items.length
    ? prefill.items.map((i, k) => ({ k: k + 1, quantity: String(i.quantity), unit: i.unit, description: i.description, notes: i.notes ?? "", work_id: i.work_id ?? RATEIO, cc: i.cc_code ?? "", budget: i.budget != null ? String(i.budget).replace(".", ",") : "", photo_path: i.photo_path }))
    : [blank(1)]);
  const set = <K extends keyof typeof f>(key: K, value: (typeof f)[K]) => setF((s) => ({ ...s, [key]: value }));
  const wh = active.find((w) => w.id === f.warehouse) ?? (active.length === 1 ? active[0] : undefined);
  const pickWh = (id: string) => { const w = active.find((x) => x.id === id); setF((s) => ({ ...s, warehouse: id, client: s.client || w?.client_id || "" })); };
  const cc = useClientCc(f.client || null);
  const fixed = [...FIXED_OBSERVERS, ...(wh ? [wh.titular_id] : [])].filter((id, i, a) => !!id && id !== user?.id && a.indexOf(id) === i) as string[];
  const clientName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const today = todayISO();
  const due = dueError(f.warehouseDue, f.itemsDue, today);
  const started = lines.filter((l) => l.description.trim() || l.quantity.trim() || l.budget.trim() || l.notes.trim() || l.photo_path);
  const full = started.filter((l) => l.description.trim() && (num(l.quantity) ?? 0) > 0 && l.unit.trim());
  const miss = [!wh && "almoxarifado", !f.category && "categoria", !f.nature && "natureza", !f.priority && "prioridade", !f.client && "cliente",
    f.delivery === "outro" && !f.place.trim() && "local de entrega", !f.justification.trim() && "justificativa"].filter(Boolean);
  const headMissing = miss.length ? `Preencha: ${miss.join(", ")}.` : due;
  // Rascunho pode ficar sem itens; o que foi começado precisa estar completo para não se perder.
  const draftMissing = headMissing ?? (full.length < started.length ? "Há item incompleto (quantidade, unidade e descrição)"
    : full.some((l) => l.budget.trim() && !((num(l.budget) ?? 0) > 0)) ? "A verba do item deve ser maior que zero" : null);
  const missing = draftMissing ?? (!full.length ? "Inclua ao menos um item completo" : null);
  const total = full.reduce((s, l) => s + (num(l.budget) ?? 0), 0);
  const create = useMutation({
    mutationFn: (send: boolean) => almRpc<string>("alm_request_create", {
      _p: { send, warehouse_id: wh!.id, category: f.category, nature: f.nature, priority: f.priority, client_id: f.client, delivery_kind: f.delivery,
        delivery_place: f.delivery === "outro" ? f.place.trim() : "", warehouse_due: f.warehouseDue, items_due: f.itemsDue, justification: f.justification.trim(), notes: f.notes, observer_ids: observers },
      _items: full.map((l) => ({ quantity: num(l.quantity), unit: l.unit, description: l.description, notes: l.notes, work_id: l.work_id === RATEIO ? "" : l.work_id,
        cc_code: l.cc.trim(), photo_path: l.photo_path ?? "", budget: l.budget.trim() ? num(l.budget) : null })),
    }),
    onSuccess: (id, send) => { qc.invalidateQueries({ queryKey: ["alm-requests"] }); toast.success(send ? "Requisição enviada ao almoxarifado." : "Rascunho salvo. Quando terminar, clique em Enviar ao Almoxarifado."); onClose(); onCreated?.(id); },
    onError: (e: Error) => toast.error(e.message),
  });
  const upd = (k: number, patch: Partial<Line>) => setLines((s) => s.map((l) => (l.k === k ? { ...l, ...patch } : l)));
  const sel = (label: string, value: string, onChange: (v: string) => void, options: readonly string[], render?: (v: string) => ReactNode) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
        <SelectContent className="max-h-72">{options.map((o) => <SelectItem key={o} value={o}>{render ? render(o) : o}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  // Duas telas, como a Nova SC: 1) cabeçalho (até os observadores); 2) itens. No fim, salva o rascunho ou já envia.
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className={step === 1 ? "max-h-[96vh] max-w-2xl overflow-y-auto" : "max-h-[96vh] w-[96vw] max-w-6xl overflow-y-auto"}>
    <DialogHeader><DialogTitle>Nova requisição{step === 2 ? " · itens" : ""}</DialogTitle>
      <DialogDescription>{step === 1 ? `Data, requisitante (${profile?.full_name ?? "—"}) e número (REQ-NOME-001) são preenchidos sozinhos. Depois do cabeçalho, você inclui os itens.` : "Inclua os itens. Salve o rascunho para continuar depois ou envie ao almoxarifado; depois de enviada, a requisição não pode mais ser editada."}</DialogDescription></DialogHeader>
    {step === 1 && <>
    <div className="grid gap-3 sm:grid-cols-2">
      {active.length !== 1
        ? <div className="space-y-1"><Label>Almoxarifado</Label><SearchSelect value={f.warehouse} onChange={pickWh} options={active.map((w) => ({ value: w.id, label: w.name }))} placeholder="Selecione o almoxarifado" /></div>
        : <div className="space-y-1"><Label>Almoxarifado</Label><p className="flex h-9 items-center text-sm font-medium">{active[0]!.name}</p></div>}
      <div className="space-y-1"><Label>Categoria</Label><SearchSelect value={f.category} onChange={(v) => set("category", v)} placeholder="Selecione" searchPlaceholder="Digite a categoria" options={SC_CATEGORIES.map((c) => ({ value: c, label: c }))} /></div>
      {sel("Natureza da compra", f.nature, (v) => set("nature", v), SC_NATURES)}
      {sel("Prioridade", f.priority, (v) => set("priority", v), SC_PRIORITIES.map((p) => p.value), (v) => <Pill className={priorityClass(v)}>{v}</Pill>)}
      <div className="space-y-1">
        <Label>Cliente</Label>
        <SearchSelect value={f.client} onChange={(v) => { set("client", v); setLines((s) => s.map((l) => ({ ...l, work_id: RATEIO, cc: "" }))); }} placeholder="Selecione o cliente" searchPlaceholder="Digite o cliente"
          options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
      </div>
      <div className="space-y-1">
        <Label>Local de entrega</Label>
        <Select value={f.delivery} onValueChange={(v) => set("delivery", v as Delivery)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ab5">AB5</SelectItem>
            <SelectItem value="cliente">{f.client ? clientName.get(f.client) ?? "Cliente" : "Cliente (o escolhido acima)"}</SelectItem>
            <SelectItem value="retirar">Retirar</SelectItem>
            <SelectItem value="outro">Outro (escrever)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1"><Label htmlFor="alm-due">Data prazo Almoxarifado</Label><Input id="alm-due" type="date" min={today} value={f.warehouseDue} onChange={(e) => set("warehouseDue", e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="alm-items-due">Data prazo dos itens</Label><Input id="alm-items-due" type="date" min={f.warehouseDue || today} value={f.itemsDue} onChange={(e) => set("itemsDue", e.target.value)} /></div>
      {f.delivery === "outro" && <div className="space-y-1"><Label htmlFor="alm-place">Endereço / local</Label><Input id="alm-place" value={f.place} onChange={(e) => set("place", e.target.value)} /></div>}
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="alm-just">Justificativa <span className="text-destructive">*</span></Label>
        <Textarea id="alm-just" rows={2} value={f.justification} onChange={(e) => set("justification", e.target.value)} placeholder="Por que estes materiais são necessários" />
      </div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="alm-notes">Observações</Label><Textarea id="alm-notes" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>
    </div>
    <ReqObserversField value={observers} onChange={setObservers} fixed={fixed} />
    <DialogFooter className="items-center gap-2">{headMissing && <span className="mr-auto text-xs text-muted-foreground">{headMissing}</span>}
      <Button variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={!!headMissing} onClick={() => setStep(2)}>Continuar para os itens</Button></DialogFooter>
    </>}

    {step === 2 && <>
    <div className="space-y-2">
      <div className="panel overflow-x-auto">
        <Table className="text-sm">
          <TableHeader><TableRow>{["Item", "Qtd", "Un. medida", "Descrição", "Verba (R$)", "Observações", "Centro de custo", "CC", "Foto", ""].map((c, i) => <TableHead key={i} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{lines.map((l, i) => <TableRow key={l.k}>
            <TableCell className="whitespace-nowrap">{i + 1}</TableCell>
            <TableCell><Input className="h-8 min-w-14 text-sm" inputMode="decimal" aria-label={`Quantidade do item ${i + 1}`} value={l.quantity} onChange={(e) => upd(l.k, { quantity: e.target.value })} /></TableCell>
            <TableCell><Input className="h-8 min-w-20 text-sm" list="alm-units" aria-label={`Unidade do item ${i + 1}`} value={l.unit} onChange={(e) => upd(l.k, { unit: e.target.value.toUpperCase() })} /></TableCell>
            <TableCell className="min-w-48"><Textarea rows={1} aria-label={`Descrição do item ${i + 1}`} className="min-h-8 resize-none py-[5px] text-sm leading-5 [field-sizing:content]" value={l.description} onChange={(e) => upd(l.k, { description: e.target.value })} /></TableCell>
            <TableCell><Input className="h-8 min-w-24 text-sm" inputMode="decimal" placeholder="0,00" aria-label={`Verba do item ${i + 1}`} value={l.budget} onChange={(e) => upd(l.k, { budget: e.target.value })} /></TableCell>
            <TableCell className="min-w-36"><Textarea rows={1} aria-label={`Observações do item ${i + 1}`} className="min-h-8 resize-none py-[5px] text-sm leading-5 [field-sizing:content]" value={l.notes} onChange={(e) => upd(l.k, { notes: e.target.value })} /></TableCell>
            <TableCell className="min-w-44">{f.client
              ? <SearchSelect className="h-8" value={l.work_id} onChange={(v) => upd(l.k, { work_id: v, cc: "" })} searchPlaceholder="Digite o pedido, serviço ou CC" options={cc.options} />
              : <span className="text-xs text-muted-foreground">Escolha o cliente</span>}</TableCell>
            <TableCell className="whitespace-nowrap font-mono"><Input className="h-8 w-28 font-mono" aria-label={`CC do item ${i + 1}`} value={l.cc} placeholder={f.client ? cc.ccOf(l.work_id) : ""} title="CC automático; digite para trocar" onChange={(e) => upd(l.k, { cc: e.target.value.replace(/[^\w]/g, "") })} /></TableCell>
            <TableCell><PhotoCell path={l.photo_path} editable onChange={(p) => upd(l.k, { photo_path: p })} /></TableCell>
            <TableCell><Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Tirar item" disabled={lines.length === 1} onClick={() => setLines((s) => s.filter((x) => x.k !== l.k))}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
          </TableRow>)}</TableBody>
          <TableFooter><TableRow><TableCell colSpan={4} className="text-right">Verba dos itens</TableCell><TableCell className="tabular-nums">{brl(total)}</TableCell><TableCell colSpan={5} /></TableRow></TableFooter>
        </Table>
        <datalist id="alm-units">{SC_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
      </div>
      <Button variant="outline" size="sm" onClick={() => setLines((s) => [...s, blank(Math.max(0, ...s.map((l) => l.k)) + 1)])}><Plus className="h-4 w-4" /> Adicionar item</Button>
    </div>
    <DialogFooter className="items-center gap-2">{missing && <span className="mr-auto text-xs text-muted-foreground">{missing}</span>}
      <Button variant="outline" onClick={() => setStep(1)}>Voltar ao cabeçalho</Button>
      <Button variant="outline" disabled={!!draftMissing || create.isPending} onClick={() => create.mutate(false)}>Salvar rascunho</Button>
      <Button disabled={!!missing || create.isPending} onClick={() => create.mutate(true)}>{create.isPending ? "Salvando…" : "Enviar ao Almoxarifado"}</Button></DialogFooter>
    </>}
  </DialogContent></Dialog>;
}
