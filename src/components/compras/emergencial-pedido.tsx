import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, FileText, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fetchEmergencyOrderPdf, linkEmergencyOrderFile } from "@/lib/purchase-orders.functions";
import { orderFilePaths, splitOrders } from "@/lib/purchase-orders";
import type { EmergencyPurchase } from "@/lib/emergency-purchases";

/** Pedido de Compras da compra emergencial, como o "Pedido de compras AB5" das Solicitações: digita o nº e o PDF é procurado sozinho. */
export function PedidoCell({ row, label, title }: { row: EmergencyPurchase; label: string; title: string }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["emergency-purchases"] });
  const link = useServerFn(linkEmergencyOrderFile);
  const getPdf = useServerFn(fetchEmergencyOrderPdf);
  const [pdf, setPdf] = useState<{ name: string; url: string } | null>(null);
  const report = (r: { found: string[]; missing: string[] }) => {
    if (r.missing.length) toast.warning(`Pedido não encontrado na pasta de pedidos de compras: ${r.missing.join(", ")}`);
    if (r.found.length) toast.success(`Pedido encontrado: ${r.found.join(", ")}`);
  };
  const find = useMutation({ mutationFn: () => link({ data: { id: row.id } }), onSuccess: report, onError: (e: Error) => toast.error(e.message), onSettled: refresh });
  // Salva e procura na mesma ação: com o filtro "Pendente", a linha sai da tela assim que a lista recarrega.
  const save = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase.rpc("emergency_purchase_set_po" as never, { _id: row.id, _po: value } as never);
      if (error) throw error;
      toast.success(value ? "Pedido de Compras salvo" : "Pedido de Compras pendente de novo");
      if (value) report(await link({ data: { id: row.id } }));
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: refresh,
  });
  const open = useMutation({
    mutationFn: (index: number) => getPdf({ data: { id: row.id, index } }),
    onSuccess: (f) => {
      const bin = Uint8Array.from(atob(f.base64), (ch) => ch.charCodeAt(0));
      setPdf({ name: f.name, url: URL.createObjectURL(new Blob([bin], { type: "application/pdf" })) });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const close = () => { if (pdf) URL.revokeObjectURL(pdf.url); setPdf(null); };
  const files = orderFilePaths(row.po_file_path);
  const busy = find.isPending || save.isPending;
  return (
    <>
      <Input key={row.po_number ?? ""} defaultValue={row.po_number ?? ""} placeholder="Pendente" maxLength={80} className="h-8 w-36" aria-label={label} title={title} disabled={busy}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        onBlur={(e) => { const value = e.target.value.trim(); if (value !== (row.po_number ?? "")) save.mutate(value); }} />
      {(row.po_number || busy) && (
        <div className="mt-1 flex items-center gap-1">
          {files.map((url, k) => url && (
            <Button key={k} variant="ghost" size="sm" className="h-7 px-2" disabled={open.isPending} title={`Abrir o pedido de compras ${splitOrders(row.po_number)[k] ?? ""}`} onClick={() => open.mutate(k)}>
              <FileText className="h-4 w-4 text-primary" /> {files.length > 1 ? `Pedido ${k + 1}` : "Pedido"}
            </Button>
          ))}
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={busy} aria-label="Procurar o pedido de novo" title="Procurar de novo na pasta de pedidos de compras" onClick={() => find.mutate()}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> {busy ? "Procurando" : files.some(Boolean) ? "" : "Procurar"}
          </Button>
        </div>
      )}
      <Dialog open={!!pdf} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent className="flex h-[90vh] max-w-5xl flex-col">
          <DialogHeader><DialogTitle>Pedido de compras</DialogTitle><DialogDescription>{pdf?.name}</DialogDescription></DialogHeader>
          {pdf && <iframe src={pdf.url} title={pdf.name} className="min-h-0 w-full flex-1 rounded-md border" />}
          <div className="flex justify-end gap-2">
            {pdf && <Button asChild variant="outline"><a href={pdf.url} download={pdf.name}><Download className="h-4 w-4" /> Baixar</a></Button>}
            <Button onClick={close}>Fechar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
