import type { FinanceLine } from "@/lib/finance-data";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Popup das linhas de "Pessoal fora de serviço": cada parcela do valor e como ela foi calculada. */
export function LineDetailDialog({ line, period, onClose }: { line: FinanceLine | null; period: string; onClose: () => void }) {
  const rows = line?.detail ?? [];
  return (
    <Dialog open={!!line} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{line?.work.name}</DialogTitle>
          <DialogDescription>Pessoal fora de serviço · {period} · total {money(line?.mo ?? 0)}</DialogDescription>
        </DialogHeader>
        {!rows.length ? <p className="text-sm text-muted-foreground">Sem detalhe guardado para esta linha. Atualize a tela para recalcular.</p> : (
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border/50 align-top first:border-t-0">
                  <td className="py-2 pr-3"><p>{r.label}</p>{r.note && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{r.note}</p>}</td>
                  <td className={"whitespace-nowrap py-2 text-right tabular-nums" + (r.value < 0 ? " text-muted-foreground" : "")}>{money(r.value)}</td>
                </tr>
              ))}
              <tr className="border-t font-medium"><td className="py-2 pr-3">Total da linha</td><td className="py-2 text-right tabular-nums">{money(rows.reduce((a, r) => a + r.value, 0))}</td></tr>
            </tbody>
          </table>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Observações do relatório financeiro (lib/finance-notes.ts), por cliente e serviço, logo abaixo da tabela. */
export function FinanceNotesList({ groups, className }: { groups: { name: string; lines: FinanceLine[] }[]; className?: string }) {
  const items = groups.flatMap((g) => g.lines.filter((l) => l.notes?.length).map((l) => ({ client: g.name, line: l })));
  if (!items.length) return null;
  const n = items.reduce((a, i) => a + (i.line.notes?.length ?? 0), 0);
  return (
    <section className={className}>
      <p className="text-sm font-medium">Observações <span className="font-normal text-muted-foreground">· {n} em {items.length} serviço(s)</span></p>
      <p className="mt-0.5 text-xs text-muted-foreground">O que explica os números fora do comum de cada linha e o que ainda é estimativa. Geradas pelo sistema a partir dos lançamentos do período.</p>
      <ul className="mt-3 space-y-3">
        {items.map(({ client, line }) => (
          <li key={line.work.id} className="text-[13px] leading-relaxed">
            <p className="font-medium">{client} · {line.work.name}</p>
            <ul className="mt-0.5 list-disc space-y-0.5 pl-5 text-muted-foreground">
              {line.notes!.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Marca ao lado do nome do serviço: quantas observações a linha tem (o texto aparece ao passar o mouse). */
export function NotesMark({ notes }: { notes?: string[] | undefined }) {
  if (!notes?.length) return null;
  return <span className="ml-1.5 rounded bg-muted px-1 text-[11px] tabular-nums text-muted-foreground" title={notes.join("\n\n")}>{notes.length} obs.</span>;
}
