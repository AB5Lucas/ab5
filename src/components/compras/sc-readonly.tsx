import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeft, Copy, FileText, Image as ImageIcon, Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScHeaderCard } from "@/components/compras/sc-header-card";
import { ScrollTable } from "@/components/compras/scroll-table";
import { Pill, useClientsList, type ScRow } from "@/components/compras/sc-shared";
import { useScCopy } from "@/components/compras/sc-copy";
import { useCcNames } from "@/components/compras/totvs";
import { brDate, brl, itemStatusClass, statusDot } from "@/lib/purchase-requests";
import type { Tables } from "@/integrations/supabase/types";

export type ScRead = { sc: ScRow; own: boolean; can_see: boolean; items: Tables<"purchase_request_items">[] };
/** SC aberta pela pesquisa (purchase_sc_read): diz se é do usuário (ou em cópia) e traz tudo para ver e copiar. */
export function useScRead(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["sc-request", id, "leitura"], enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("purchase_sc_read" as never, { _id: id } as never);
      if (error) throw error;
      return data as unknown as ScRead | null;
    },
  });
}

/** Volta para a tela da pesquisa, que continua com texto, filtros, ordenação e rolagem. */
export function BackToSearch({ to }: { to: "/compras/solicitacoes" | "/compras/comprador" | "/compras/aprovacao-compra" }) {
  const router = useRouter();
  return (
    <Button variant="ghost" size="sm" onClick={() => (router.history.canGoBack() ? router.history.back() : void router.navigate({ to }))}>
      <ArrowLeft className="h-4 w-4" /> Voltar para a pesquisa
    </Button>
  );
}

/** SC de outra pessoa achada por "Feitas por" ou "Todas": só ver e copiar. */
export function ScReadOnly({ data, back, onOpenNormal }: { data: ScRead; back: React.ReactNode; onOpenNormal: () => void }) {
  const { sc: r, items } = data;
  const copy = useScCopy();
  const clients = useClientsList();
  const clientName = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c.name])), [clients.data]);
  const works = useQuery({
    queryKey: ["sc-readonly-works", r.client_id], enabled: !!r.client_id,
    queryFn: async () => {
      const [w, c] = await Promise.all([
        supabase.from("works").select("id, name, cc_suffix").eq("client_id", r.client_id!),
        supabase.from("clients").select("cc_prefix").eq("id", r.client_id!).maybeSingle(),
      ]);
      return { prefix: c.data?.cc_prefix ?? "", rows: new Map((w.data ?? []).map((x) => [x.id, x])) };
    },
  });
  const ccNames = useCcNames(items.map((i) => i.cc_code));
  const work = (i: ScRead["items"][number]) => (i.work_id ? works.data?.rows.get(i.work_id)?.name : i.cc_code ? ccNames.data?.get(i.cc_code)?.label : "Rateio geral") ?? "—";
  const cc = (i: ScRead["items"][number]) => {
    const p = works.data?.prefix, suffix = i.work_id ? works.data?.rows.get(i.work_id)?.cc_suffix : "999";
    return i.cc_code || (p && suffix ? `${p}${suffix}` : "—");
  };
  const [file, setFile] = useState<{ url: string; pdf: boolean } | null>(null);
  const openFile = async (path: string) => {
    const pdf = /\.pdf($|\?)/i.test(path);
    if (/^https?:\/\//.test(path)) { setFile({ url: path, pdf }); return; }
    const { data: d, error } = await supabase.storage.from("purchase-photos").createSignedUrl(path, 300);
    if (error || !d) { toast.error(error?.message ?? "Arquivo indisponível"); return; }
    setFile({ url: d.signedUrl, pdf });
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {back}
        <span className={`inline-block h-3 w-3 rounded-full ${statusDot(r.status)}`} title={r.status} aria-label={`Status: ${r.status}`} />
        <h1 className="font-display text-xl font-semibold uppercase">{r.number}</h1>
        {r.totvs_number && <Pill className="bg-muted text-foreground" title="Número da SC no TOTVS">TOTVS · SC {r.totvs_number}</Pill>}
        <Pill className="bg-muted text-foreground">Somente leitura</Pill>
        <div className="ml-auto flex gap-2">
          {data.can_see && <Button variant="outline" size="sm" title="Você já tem acesso a esta SC pela sua função em Compras" onClick={onOpenNormal}>Abrir fora da pesquisa</Button>}
          <Button size="sm" disabled={copy.isPending} onClick={() => copy.mutate(r)}><Copy className="h-4 w-4" /> Copiar</Button>
        </div>
      </div>
      <ScHeaderCard r={r} clientName={clientName} />
      <ScrollTable className="panel">
        <Table className="text-sm">
          <TableHeader><TableRow>{["Item", "Qtd", "Un. medida", "Descrição", "Verba (R$)", "Observações", "Centro de custo", "CC", "Foto", "Status", "Pedido de compras AB5"].map((h) => <TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {!items.length && <TableRow><TableCell colSpan={11} className="text-center text-muted-foreground">Nenhum item.</TableCell></TableRow>}
            {items.map((i, n) => (
              <TableRow key={i.id}>
                <TableCell>{i.totvs_item ? Number(i.totvs_item) : n + 1}</TableCell>
                <TableCell>{Number(i.quantity).toLocaleString("pt-BR")}</TableCell>
                <TableCell>{i.unit}</TableCell>
                <TableCell className="min-w-48 whitespace-pre-wrap break-words">{i.description}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {brl(i.budget)}
                  {i.quote_path && <Button variant="ghost" size="icon" className="h-7 w-7" title="Ver cotação/orçamento" onClick={() => void openFile(i.quote_path!)}><FileText className="h-4 w-4 text-primary" /></Button>}
                  {(i.link_url ?? "").split(/\s+/).filter(Boolean).map((l) => <a key={l} href={/^https?:\/\//i.test(l) ? l : `https://${l}`} target="_blank" rel="noopener noreferrer" title={`Abrir link de referência: ${l}`} className="inline-flex h-7 w-7 items-center justify-center align-middle"><Link2 className="h-4 w-4 text-primary" /></a>)}
                </TableCell>
                <TableCell className="whitespace-pre-wrap break-words">{i.notes || "—"}</TableCell>
                <TableCell>{work(i)}</TableCell>
                <TableCell className="font-mono">{cc(i)}</TableCell>
                <TableCell>{i.photo_path ? <Button variant="ghost" size="icon" className="h-7 w-7" title="Ver foto" aria-label={`Ver foto do item ${n + 1}`} onClick={() => void openFile(i.photo_path!)}><ImageIcon className="h-4 w-4" /></Button> : "—"}</TableCell>
                <TableCell className="whitespace-nowrap"><Pill className={itemStatusClass(i.status)}>{i.status}</Pill>{i.status_at && <span className="block text-[11px] text-muted-foreground">{brDate(i.status_at)}</span>}</TableCell>
                <TableCell>{i.order_number || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollTable>
      <p className="text-sm"><span className="text-muted-foreground">Verba total: </span>{brl(r.total_budget)}</p>
      <Dialog open={!!file} onOpenChange={(o) => !o && setFile(null)}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>Arquivo do item</DialogTitle></DialogHeader>
          {file && (file.pdf ? <iframe src={file.url} title="Arquivo do item" className="h-[75vh] w-full" /> : <img src={file.url} alt="Arquivo do item" className="mx-auto max-h-[75vh] object-contain" />)}
        </DialogContent>
      </Dialog>
    </div>
  );
}
