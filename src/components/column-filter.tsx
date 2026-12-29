import { useMemo, useState } from "react";
import { ArrowDownAZ, ArrowUpAZ, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TableHead } from "@/components/ui/table";

/**
 * Filtro de coluna como no Excel: cada coluna tem a lista dos valores que aparecem nela, com busca,
 * marcar/desmarcar e ordenar. Sem filtro = todos marcados. Linha com vários valores (ex.: rateio em dois
 * clientes) passa se qualquer um deles estiver marcado.
 */
export type ColumnDef<T> = {
  key: string;
  label: string;
  align?: "right";
  /** Valores da linha nesta coluna (como aparecem na tela). Vazio vira "(vazias)". */
  values: (row: T) => string[];
  /** Valor para ordenar (número ou texto). */
  sort?: (row: T) => number | string | null;
};
export type ColumnFilters = Record<string, Set<string> | undefined>;
export type ColumnSort = { key: string; dir: "asc" | "desc" } | null;
export const EMPTY_VALUE = "(vazias)";
const NO_VALUES: string[] = [];

const cellValues = <T,>(c: ColumnDef<T>, row: T) => {
  const v = c.values(row).map((x) => (x ?? "").trim()).filter(Boolean);
  return v.length ? v : [EMPTY_VALUE];
};

/** Aplica os filtros e a ordenação das colunas. */
export function applyColumnFilters<T>(rows: T[], columns: ColumnDef<T>[], filters: ColumnFilters, sort: ColumnSort): T[] {
  const active = columns.filter((c) => filters[c.key]);
  let out = active.length ? rows.filter((r) => active.every((c) => cellValues(c, r).some((v) => filters[c.key]!.has(v)))) : rows;
  const col = sort ? columns.find((c) => c.key === sort.key) : undefined;
  if (col && sort) {
    const val = (r: T) => (col.sort ? col.sort(r) : cellValues(col, r)[0]!);
    out = [...out].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      const d = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true });
      return sort.dir === "asc" ? d : -d;
    });
  }
  return out;
}

/** Cabeçalho da coluna com o botão de filtro. `rows` = linhas sem o filtro desta coluna (como no Excel). */
export function FilterHead<T>({ column, rows, filters, setFilters, sort, setSort, className = "", pin }: {
  column: ColumnDef<T>; rows: T[]; filters: ColumnFilters; setFilters: (f: ColumnFilters) => void; sort: ColumnSort; setSort: (s: ColumnSort) => void;
  className?: string | undefined;
  /** Coluna fixa à esquerda (a tabela mede pelo data-pin e define a posição). */
  pin?: number | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Set<string>>(new Set());
  // Valores distintos da coluna, em ordem. Só com o filtro aberto: fechado ninguém usa a lista, e montá-la em todas as
  // colunas a cada redesenho da tabela (linhas × colunas, com ordenação) pesava em cada tecla e clique da página.
  const compute = () => {
    const s = new Set<string>();
    for (const r of rows) for (const v of cellValues(column, r)) s.add(v);
    // Datas dd/mm/aaaa em ordem de calendário (não pelo dia).
    const key = (v: string) => v.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
    return [...s].sort((a, b) => (a === EMPTY_VALUE ? 1 : b === EMPTY_VALUE ? -1 : key(a).localeCompare(key(b), "pt-BR", { numeric: true })));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => (open ? compute() : NO_VALUES), [open, rows, column]);
  const current = filters[column.key];
  const list = all.filter((v) => v.toLowerCase().includes(q.trim().toLowerCase()));
  const allChecked = list.length > 0 && list.every((v) => draft.has(v));
  const sorted = sort?.key === column.key ? sort.dir : null;
  const onOpen = (o: boolean) => { setOpen(o); if (o) { setQ(""); setDraft(new Set(current ?? compute())); } };
  const apply = () => {
    const next = { ...filters };
    if (draft.size === 0 || all.every((v) => draft.has(v))) delete next[column.key];
    else next[column.key] = new Set(draft);
    setFilters(next);
    setOpen(false);
  };
  return (
    <TableHead data-pin={pin} className={`px-1 py-1 ${column.align === "right" ? "text-right" : ""} ${className}`}>
      <div className={column.align === "right" ? "flex justify-end" : undefined}>
        <Popover open={open} onOpenChange={onOpen}>
          {/* Card com o nome da coluna; o símbolo do filtro fica pequeno no canto (destacado quando filtrada/ordenada). */}
          <PopoverTrigger asChild>
            <button type="button" aria-label={`Filtrar ${column.label}`} title="Filtrar / ordenar"
              className={`relative whitespace-nowrap rounded-md border px-2 py-1 pr-4 text-left text-xs font-medium transition-colors hover:bg-muted ${current || sorted ? "border-primary/50 bg-primary/5 text-foreground" : "border-border/60 bg-muted/30 text-muted-foreground"}`}>
              {column.label}
              <span className={`absolute right-0.5 top-0.5 ${current || sorted ? "text-primary" : "text-muted-foreground/50"}`}>
                {sorted === "asc" ? <ArrowDownAZ className="h-2.5 w-2.5" /> : sorted === "desc" ? <ArrowUpAZ className="h-2.5 w-2.5" /> : <Filter className={`h-2.5 w-2.5 ${current ? "fill-current" : ""}`} />}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2 text-sm font-normal" align="start">
            <div className="mb-2 flex gap-1">
              <Button variant={sorted === "asc" ? "secondary" : "ghost"} size="sm" className="h-7 flex-1 justify-start px-2 text-xs" onClick={() => { setSort(sorted === "asc" ? null : { key: column.key, dir: "asc" }); setOpen(false); }}><ArrowDownAZ className="h-3.5 w-3.5" /> Crescente</Button>
              <Button variant={sorted === "desc" ? "secondary" : "ghost"} size="sm" className="h-7 flex-1 justify-start px-2 text-xs" onClick={() => { setSort(sorted === "desc" ? null : { key: column.key, dir: "desc" }); setOpen(false); }}><ArrowUpAZ className="h-3.5 w-3.5" /> Decrescente</Button>
            </div>
            <Input className="mb-2 h-8 text-xs" placeholder="Pesquisar" value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="flex cursor-pointer items-center gap-2 border-b border-border px-1 pb-1.5 text-xs font-medium">
              <Checkbox checked={allChecked} onCheckedChange={(c) => setDraft((d) => { const n = new Set(d); list.forEach((v) => (c ? n.add(v) : n.delete(v))); return n; })} />
              (Selecionar tudo{q ? " o que aparece" : ""})
            </label>
            <div className="max-h-56 overflow-y-auto py-1">
              {list.map((v) => (
                <label key={v} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-accent">
                  <Checkbox checked={draft.has(v)} onCheckedChange={(c) => setDraft((d) => { const n = new Set(d); if (c) n.add(v); else n.delete(v); return n; })} />
                  <span className="truncate">{v}</span>
                </label>
              ))}
              {!list.length && <p className="px-1 py-2 text-xs text-muted-foreground">Nada encontrado.</p>}
            </div>
            <div className="mt-1 flex justify-end gap-1 border-t border-border pt-2">
              {current && <Button variant="ghost" size="sm" className="mr-auto h-7 text-xs" onClick={() => { const n = { ...filters }; delete n[column.key]; setFilters(n); setOpen(false); }}>Limpar filtro</Button>}
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button size="sm" className="h-7 text-xs" disabled={!draft.size} onClick={apply}>OK</Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </TableHead>
  );
}

/** Linhas para a lista de valores da coluna `key`: as que passam em todos os outros filtros (como no Excel). */
export function rowsForColumn<T>(rows: T[], columns: ColumnDef<T>[], filters: ColumnFilters, key: string): T[] {
  const others: ColumnFilters = { ...filters };
  delete others[key];
  return applyColumnFilters(rows, columns, others, null);
}
