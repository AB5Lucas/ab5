import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Mail, RefreshCw, Settings2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EMAIL_STATUS } from "@/lib/suzano-frs";
import { showFileInApp } from "@/lib/file-viewer";
import { saveSuzanoFrsConfig, setSuzanoFrsEmail, suzanoFrsEmailFile, syncSuzanoFrsNow } from "@/lib/suzano-frs.functions";

type Row = { confirmation_id: string; po_number: string; title: string; portal_status: string; portal_updated_at: string | null; frs_number: string | null; po_item: string | null; description: string | null;
  amount: number | null; payment_term: string | null; pdf_path: string | null; email_status: string; send_on: string | null; queued_at: string | null; sent_at: string | null; error: string | null };
type Config = { active: boolean; to_emails: string[]; cc_emails: string[]; notify_user_ids: string[]; last_send_day: number };
type Run = { at: string; kind: string; ok: boolean; message: string | null };

const brl = (n: number | null) => (n == null ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const when = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const br = (d: string | null) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const PORTAL: Record<string, string> = { FRSAPPROVAL: "Em aprovação", CONFIRMED: "Confirmado", REJECTED: "Rejeitado", DRAFT: "Rascunho" };
const tone = (s: string) => (s === "enviado" || s === "historico" ? "text-success" : s === "erro" ? "text-destructive" : s === "aguardando_fr" ? "text-muted-foreground" : "text-warning");

/** Pedidos › FRs Suzano: apontamentos do Portal EVA, FR aprovada, PDF e situação do e-mail de faturamento. */
export function SuzanoFrs() {
  const qc = useQueryClient();
  const rows = useQuery({ queryKey: ["suzano-frs"], queryFn: async () => ((await supabase.from("suzano_frs" as never).select("*").order("confirmation_id", { ascending: false })).data ?? []) as unknown as Row[] });
  const cfg = useQuery({ queryKey: ["suzano-frs-config"], queryFn: async () => (await supabase.from("suzano_frs_config" as never).select("*").eq("id", 1).maybeSingle()).data as unknown as Config | null });
  const runs = useQuery({ queryKey: ["suzano-frs-runs"], queryFn: async () => ((await supabase.from("suzano_frs_runs" as never).select("at, kind, ok, message").order("at", { ascending: false }).limit(5)).data ?? []) as unknown as Run[] });
  const syncFn = useServerFn(syncSuzanoFrsNow); const setFn = useServerFn(setSuzanoFrsEmail); const emlFn = useServerFn(suzanoFrsEmailFile);
  const refresh = () => { for (const k of ["suzano-frs", "suzano-frs-config", "suzano-frs-runs"]) qc.invalidateQueries({ queryKey: [k] }); };
  const sync = useMutation({ mutationFn: () => syncFn(), onSuccess: (d: any) => toast.success(`Suzano: ${d?.frs_novas ?? 0} FR(s) nova(s), ${d?.enfileirados ?? 0} e-mail(s) pronto(s), ${d?.aguardando ?? 0} aguardando o dia 1`),
    onError: (e: Error) => toast.error(e.message, { duration: 12000 }), onSettled: refresh });
  const act = useMutation({ mutationFn: (v: { id: string; action: "enviar" | "enviado" | "refazer" }) => setFn({ data: v }), onSuccess: () => toast.success("Atualizado"), onError: (e: Error) => toast.error(e.message, { duration: 10000 }), onSettled: refresh });
  // Baixa o .eml pronto; aberto no Outlook ele já vem em modo de escrita, com o PDF anexado, só para clicar em Enviar.
  const openEml = async (id: string) => {
    try {
      const f = await emlFn({ data: { id } });
      const url = URL.createObjectURL(new Blob([f.eml], { type: "message/rfc822" }));
      const a = document.createElement("a"); a.href = url; a.download = f.fileName; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success("E-mail baixado. Abra o arquivo: ele abre no Outlook pronto para enviar.", { duration: 8000 });
      refresh();
    } catch (e) { toast.error((e as Error).message, { duration: 10000 }); }
  };
  // Mostra na própria tela: o Edge bloqueia *.lovable.cloud em nova aba (ERR_BLOCKED_BY_CLIENT).
  const openPdf = async (r: Row) => {
    try {
      const { data, error } = await supabase.storage.from("suzano-frs").download(r.pdf_path!);
      if (error) throw error;
      await showFileInApp(data, `${r.frs_number}.pdf`);
    } catch (e) { toast.error(`Não abriu o PDF: ${(e as Error).message}`); }
  };
  const [cfgOpen, setCfgOpen] = useState(false);
  const list = rows.data ?? [];
  const last = runs.data?.[0]; const good = runs.data?.find((r) => r.ok);
  const pending = list.filter((r) => r.email_status === "aguardando_data").length;
  const ready = list.filter((r) => r.email_status === "enviar").length;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span>Portal da Suzano: {good ? `conferido em ${when(good.at)}` : "ainda não conferido"}</span>
      {last && !last.ok && <span className="text-destructive">Última tentativa falhou ({when(last.at)}): {last.message}</span>}
      {pending > 0 && <span className="text-warning">{pending} e-mail(s) aguardando o dia 1</span>}
      {ready > 0 && <span className="text-success">{ready} e-mail(s) pronto(s) para enviar</span>}
      {cfg.data && !cfg.data.active && <span className="text-destructive">Rotina desligada</span>}
      <Button size="sm" variant="ghost" disabled={sync.isPending} onClick={() => sync.mutate()}><RefreshCw className={sync.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"} />{sync.isPending ? "Conferindo…" : "Conferir agora"}</Button>
      <Button size="sm" variant="ghost" onClick={() => setCfgOpen(true)}><Settings2 className="h-4 w-4" />Destinatários e avisos</Button>
    </div>
    <p className="text-xs text-muted-foreground">Conferência automática todo dia às 8h. FR aprovada fica com o e-mail "Faturamento SUZANO FR" pronto: clique em Abrir e-mail, o arquivo abre no Outlook com destinatários, texto e o PDF anexado, e você só clica em Enviar. Depois do dia {cfg.data?.last_send_day ?? 20} a Suzano não fatura: o e-mail fica aguardando e é liberado no dia 1 (ou em "Liberar agora"). O valor e o prazo vêm do PDF da FR.</p>
    <Table>
      <TableHeader><TableRow><TableHead>Apontamento</TableHead><TableHead>Pedido / item</TableHead><TableHead>Serviço</TableHead><TableHead>Portal</TableHead><TableHead>FR</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Prazo</TableHead><TableHead>E-mail</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>
        {rows.isLoading && <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">Carregando…</TableCell></TableRow>}
        {!rows.isLoading && !list.length && <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">Nenhum apontamento lido ainda. Clique em "Conferir agora".</TableCell></TableRow>}
        {list.map((r) => <TableRow key={r.confirmation_id}>
          <TableCell className="font-mono text-xs">{r.confirmation_id.replace(/^0+/, "")}<div className="text-muted-foreground">{when(r.portal_updated_at)}</div></TableCell>
          <TableCell className="font-mono text-xs">{r.po_number}{r.po_item ? ` / ${Number(r.po_item)}` : ""}</TableCell>
          <TableCell className="max-w-[26ch] truncate" title={r.description ?? r.title}>{r.description ?? r.title}</TableCell>
          <TableCell><Badge variant="outline" className={r.portal_status === "CONFIRMED" ? "text-success" : "text-muted-foreground"}>{PORTAL[r.portal_status] ?? r.portal_status}</Badge></TableCell>
          <TableCell className="font-mono text-xs">{r.frs_number ?? "—"}</TableCell>
          <TableCell className="text-right">{brl(r.amount)}</TableCell>
          <TableCell>{r.payment_term ?? "—"}</TableCell>
          <TableCell>
            <Badge variant="outline" className={tone(r.email_status)}>{EMAIL_STATUS[r.email_status] ?? r.email_status}</Badge>
            <div className="text-xs text-muted-foreground">{r.email_status === "aguardando_data" ? `libera em ${br(r.send_on)}` : r.email_status === "enviado" ? when(r.sent_at) : r.email_status === "erro" ? r.error : ""}</div>
          </TableCell>
          <TableCell className="whitespace-nowrap text-right">
            {r.pdf_path && <Button size="sm" variant="ghost" title="Abrir PDF da FR" onClick={() => openPdf(r)}><FileText className="h-4 w-4" /></Button>}
            {r.email_status === "enviar" && r.pdf_path && <Button size="sm" variant="outline" className="h-7" onClick={() => openEml(r.confirmation_id)}><Mail className="h-4 w-4" />Abrir e-mail</Button>}
            {["aguardando_data", "erro"].includes(r.email_status) && r.pdf_path && <Button size="sm" variant="link" className="h-auto p-0" disabled={act.isPending} onClick={() => act.mutate({ id: r.confirmation_id, action: "enviar" })}>Liberar agora</Button>}
            {["aguardando_data", "enviar", "erro"].includes(r.email_status) && <Button size="sm" variant="link" className="ml-2 h-auto p-0 text-muted-foreground" disabled={act.isPending} onClick={() => act.mutate({ id: r.confirmation_id, action: "enviado" })}>Já enviei</Button>}
          </TableCell>
        </TableRow>)}
      </TableBody>
    </Table>
    {cfg.data && <ConfigDialog open={cfgOpen} onClose={() => setCfgOpen(false)} cfg={cfg.data} onSaved={refresh} />}
  </div>;
}

function ConfigDialog({ open, onClose, cfg, onSaved }: { open: boolean; onClose: () => void; cfg: Config; onSaved: () => void }) {
  const users = useQuery({ queryKey: ["suzano-frs-users"], enabled: open, queryFn: async () => (await supabase.from("users_profiles").select("id, full_name").eq("active", true).order("full_name")).data ?? [] });
  const [to, setTo] = useState(cfg.to_emails.join("\n")); const [cc, setCc] = useState(cfg.cc_emails.join("\n")); const [notify, setNotify] = useState<string[]>(cfg.notify_user_ids); const [active, setActive] = useState(cfg.active);
  const fn = useServerFn(saveSuzanoFrsConfig);
  const lines = (s: string) => s.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
  const save = useMutation({ mutationFn: () => fn({ data: { to: lines(to), cc: lines(cc), notify, active } }), onSuccess: () => { toast.success("Configuração salva"); onSaved(); onClose(); }, onError: (e: Error) => toast.error(e.message) });
  const names = useMemo(() => users.data ?? [], [users.data]);
  return <Dialog open={open} onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
    <DialogHeader><DialogTitle>E-mail de faturamento da Suzano</DialogTitle><DialogDescription>Quem recebe o "Faturamento SUZANO FR" e quem é avisado no HUB.</DialogDescription></DialogHeader>
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} />Rotina ligada (conferir o portal e deixar os e-mails prontos)</label>
      <div><Label>Para (um por linha)</Label><Textarea rows={3} value={to} onChange={(e) => setTo(e.target.value)} /></div>
      <div><Label>Cc (um por linha)</Label><Textarea rows={4} value={cc} onChange={(e) => setCc(e.target.value)} /></div>
      <div><Label>Avisar no HUB (FRs aguardando o dia 1, e-mails enviados, falhas)</Label>
        <div className="mt-1 grid max-h-48 grid-cols-2 gap-1 overflow-y-auto rounded border p-2 text-sm">
          {names.map((u: any) => <label key={u.id} className="flex items-center gap-2"><Checkbox checked={notify.includes(u.id)} onCheckedChange={(v) => setNotify((l) => (v === true ? [...l, u.id] : l.filter((x) => x !== u.id)))} />{u.full_name}</label>)}
        </div></div>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancelar</Button><Button disabled={save.isPending} onClick={() => save.mutate()}>Salvar</Button></div>
    </div>
  </DialogContent></Dialog>;
}
