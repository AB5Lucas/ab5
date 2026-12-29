import { useState } from "react";
import { ArrowDown, ArrowUp, Columns3, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { moveColumn, pinnedKeys, SC_COLUMNS, sanitizeColumns, type ScColumnPrefs, type ScScreen } from "@/lib/sc-columns";

const KEY: Record<ScScreen, string> = { comprador: "sc-buyer-columns", solicitacoes: "sc-req-columns", validacao: "sc-val-columns", aprovador: "sc-fa-columns", requisicoes: "alm-req-columns", almoxarife: "alm-serve-columns" };

/** Ordem e colunas visíveis da tabela de cada tela (SCs e requisições do almoxarifado), guardadas no navegador da pessoa. */
export function useScColumns(screen: ScScreen) {
  const columns = SC_COLUMNS[screen];
  const [prefs, setPrefs] = useState<ScColumnPrefs>(() => {
    try { return sanitizeColumns(JSON.parse(localStorage.getItem(KEY[screen]) ?? "null"), columns); } catch { return sanitizeColumns(null, columns); }
  });
  const save = (p: ScColumnPrefs) => { setPrefs(p); try { localStorage.setItem(KEY[screen], JSON.stringify(p)); } catch { /* ignora */ } };
  return { prefs, save, columns };
}

/** Botão Colunas: marcar o que aparece e mudar a ordem. As fixas (até Ações) ficam no lugar. */
export function ScColumnsButton({ prefs, save, columns }: ReturnType<typeof useScColumns>) {
  const label = (k: string) => columns.find((c) => c.key === k)?.label ?? k;
  const toggle = (k: string) => save({ ...prefs, hidden: prefs.hidden.includes(k) ? prefs.hidden.filter((x) => x !== k) : [...prefs.hidden, k] });
  const move = (k: string, by: -1 | 1) => save({ ...prefs, order: moveColumn(prefs.order, k, by) });
  const check = (k: string, locked = false) => (
    <label className={`flex min-w-0 flex-1 items-center gap-2 py-1 ${locked ? "text-muted-foreground" : "cursor-pointer"}`}>
      <Checkbox checked={!prefs.hidden.includes(k)} disabled={locked} onCheckedChange={() => toggle(k)} /> <span className="truncate">{label(k)}</span>
    </label>
  );
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="outline"><Columns3 className="h-4 w-4" /> Colunas</Button></PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(32rem,70vh)] w-72 overflow-y-auto p-3 text-sm">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3 w-3" /> Fixas à esquerda</p>
        {pinnedKeys(columns).map((k) => <div key={k} className="flex items-center">{check(k, columns.find((c) => c.key === k)?.always)}</div>)}
        <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">Demais colunas, na ordem da tabela</p>
        {prefs.order.map((k, i) => (
          <div key={k} className="flex items-center gap-1">
            {check(k)}
            <Button variant="ghost" size="icon" className="h-6 w-6" disabled={i === 0} aria-label={`Subir ${label(k)}`} title="Mais à esquerda" onClick={() => move(k, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
            <Button variant="ghost" size="icon" className="h-6 w-6" disabled={i === prefs.order.length - 1} aria-label={`Descer ${label(k)}`} title="Mais à direita" onClick={() => move(k, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
        <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => save(sanitizeColumns(null, columns))}>Voltar ao padrão</Button>
      </PopoverContent>
    </Popover>
  );
}
