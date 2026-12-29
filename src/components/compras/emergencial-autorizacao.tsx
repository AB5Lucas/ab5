import { ScrollTable } from "@/components/compras/scroll-table";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useScUsers } from "@/components/compras/sc-shared";
import { NfLinks } from "@/components/compras/emergencial-shared";
import { brDate, brl } from "@/lib/purchase-requests";
import { nfFiles, totalOf, type EmergencyPurchase } from "@/lib/emergency-purchases";

/** Compras que citam a pessoa como quem autorizou (nunca as dos outros, nem para compradores e administradores). */
export function useMyAuthorizations(uid: string | undefined) {
  return useQuery({
    queryKey: ["emergency-purchases", "authorized", uid], enabled: !!uid,
    queryFn: async () => (await fetchAll<EmergencyPurchase>((a, b) => (supabase.from("emergency_purchases" as never).select("*") as any)
      .eq("authorized_user_id", uid).order("purchase_date", { ascending: false }).order("id").range(a, b))).map((r) => ({ ...r, amount: Number(r.amount) })),
  });
}

/** Emergencial › Autorização: quem autorizou dá ciência da compra. */
export function EmergencialAutorizacao({ rows }: { rows: EmergencyPurchase[] }) {
  const qc = useQueryClient();
  const users = useScUsers();
  const names = useMemo(() => new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"])), [users.data]);
  const [show, setShow] = useState("pending");
  const pending = rows.filter((r) => !r.ack_at);
  const shown = show === "pending" ? pending : show === "done" ? rows.filter((r) => r.ack_at) : rows;
  const ack = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.rpc("emergency_purchase_ack" as never, { _ids: ids } as never);
      if (error) throw error;
      return Number(data);
    },
    onSuccess: (n) => { toast.success(n > 1 ? `Ciência registrada em ${n} compras` : "Ciência registrada"); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ["emergency-purchases"] }),
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Label htmlFor="em-ack">Mostrar</Label>
          <Select value={show} onValueChange={setShow}>
            <SelectTrigger id="em-ack" className="w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Aguardando sua ciência ({pending.length})</SelectItem>
              <SelectItem value="done">Com ciência ({rows.length - pending.length})</SelectItem>
              <SelectItem value="all">Todas ({rows.length})</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {show !== "done" && pending.length > 1 && (
          <Button variant="outline" disabled={ack.isPending} onClick={() => { if (confirm(`Dar ciência nas ${pending.length} compras pendentes (${brl(totalOf(pending))})? Não dá para desfazer.`)) ack.mutate(pending.map((r) => r.id)); }}>
            <Check className="h-4 w-4" /> Dar ciência em todas ({pending.length})
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">Compras em que você foi informado como quem autorizou. As dos outros não aparecem aqui.</p>
      <ScrollTable className="rounded-md border [--head:var(--background)]">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Data</TableHead><TableHead>Quem comprou</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Fornecedor e motivo</TableHead><TableHead>Categoria</TableHead>
            <TableHead>Destino</TableHead><TableHead>Como autorizou</TableHead><TableHead>Nota fiscal</TableHead><TableHead>Ciência</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {shown.length === 0 && <TableRow><TableCell colSpan={9} className="py-6 text-center text-muted-foreground">{show === "pending" ? "Nenhuma compra aguardando a sua ciência." : "Nenhuma compra."}</TableCell></TableRow>}
            {shown.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">{brDate(r.purchase_date)}</TableCell>
                <TableCell className="min-w-40">{r.user_id ? names.get(r.user_id) ?? "Usuário" : r.person_name}</TableCell>
                <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">{brl(r.amount)}</TableCell>
                <TableCell className="min-w-56"><p>{r.supplier}</p><p className="whitespace-pre-line text-xs text-muted-foreground">{r.reason}</p></TableCell>
                <TableCell className="min-w-40 text-xs">{r.category}</TableCell>
                <TableCell className="min-w-32 text-xs">{[r.destination, r.department].filter(Boolean).join(" · ")}</TableCell>
                <TableCell className="text-xs">{r.authorized_how}</TableCell>
                <TableCell className="text-xs">{nfFiles(r).length ? <NfLinks paths={nfFiles(r)} /> : r.nf_missing_reason}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {r.ack_at ? <span className="text-sm text-muted-foreground">Ciente em {new Date(r.ack_at).toLocaleDateString("pt-BR")}</span>
                    : <Button size="sm" disabled={ack.isPending} aria-label={`Dar ciência na compra de ${brl(r.amount)} em ${r.supplier}`} onClick={() => ack.mutate([r.id])}><Check className="h-4 w-4" /> Dar ciência</Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollTable>
    </div>
  );
}
