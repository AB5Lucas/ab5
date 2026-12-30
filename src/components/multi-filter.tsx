/**
 * Filtro de seleção múltipla padrão do sistema (modelo do filtro de Veículos da
 * Transporte): título em cima, botão com ícone de filtro e quadro com caixas de marcar.
 *
 * - mode "pick" (padrão): `values` = escolhidos; vazio = todos (linha "Todos" no topo).
 * - mode "show": `values` = itens exibidos; todos marcados = sem filtro
 *   (atalhos Marcar todos / Desmarcar todos).
 * Com mais de 8 opções aparece uma busca no topo do quadro.
 */
import { useId, useMemo, useState } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type MultiFilterOption = { value: string; label: string; disabled?: boolean };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function MultiFilter({
  title,
  options,
  values,
  onChange,
  mode = "pick",
  allLabel = "Todos",
  hint,
  className,
  labelClassName,
  searchable = false,
  disabled = false,
  compact = false,
  noun,
  applyOnClose = false,
  wrapperClassName,
  contentClassName,
  wrapLabels = false,
  modal = false,
  hideAll = false,
}: {
  title: string;
  options: MultiFilterOption[];
  values: string[];
  onChange: (values: string[]) => void;
  mode?: "pick" | "show";
  allLabel?: string;
  /** Frase curta no topo do quadro (ex.: "Marque os veículos exibidos"). */
  hint?: string;
  /** Largura do botão (padrão w-48). */
  className?: string;
  /** Classe do título (ex.: "text-xs" onde os outros títulos da barra são menores). */
  labelClassName?: string;
  /** Exibe a busca mesmo em listas curtas. */
  searchable?: boolean;
  disabled?: boolean;
  /** Versão mínima (dentro de quadros): sem título, ícone pequeno + "N de M <noun>" em texto clicável. */
  compact?: boolean;
  noun?: string;
  /** Marcações ficam num rascunho e só são aplicadas (onChange) quando o quadro fecha (clique fora, Esc). */
  applyOnClose?: boolean;
  /** Classe do bloco (título + botão), ex.: "flex-1" para ocupar o espaço da barra. */
  wrapperClassName?: string;
  /** Classe do quadro aberto (ex.: largura maior para nomes longos). */
  contentClassName?: string;
  /** Nomes longos quebram linha no quadro em vez de cortar com "…". */
  wrapLabels?: boolean;
  /** Dentro de um quadro (Dialog): a lista rola com a roda do mouse. */
  modal?: boolean;
  /** Sem a linha "Todos" (vazio = nada escolhido). */
  hideAll?: boolean;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string[] | null>(null);
  const cur = applyOnClose && draft ? draft : values;
  const emit = (next: string[]) => (applyOnClose ? setDraft(next) : onChange(next));
  const onOpenChange = (open: boolean) => {
    if (open) { setQ(""); if (applyOnClose) setDraft(values); return; }
    if (applyOnClose && draft) {
      const a = [...draft].sort().join("|"), b = [...values].sort().join("|");
      if (a !== b) onChange(draft);
      setDraft(null);
    }
  };
  const set = useMemo(() => new Set(cur), [cur]);
  const known = options.filter((o) => set.has(o.value));
  const total = options.length;
  const filtered = mode === "show" ? known.length < total : known.length > 0;
  const summary = !filtered
    ? allLabel
    : mode === "show"
      ? `${known.length} de ${total}`
      : known.length === 1
        ? known[0]?.label ?? allLabel
        : `${known.length} selecionados`;
  const count = mode === "show" ? total - known.length : known.length;
  const shown = q.trim() ? options.filter((o) => norm(o.label).includes(norm(q.trim()))) : options;
  const toggle = (v: string, on: boolean) => emit(on ? [...cur.filter((x) => x !== v), v] : cur.filter((x) => x !== v));

  const content = (
        <PopoverContent className={cn("max-h-80 w-72 overflow-y-auto", contentClassName)} align="start">
          {hint && <p className="mb-2 text-xs text-muted-foreground">{hint}</p>}
          {(searchable || total > 8) && (
            <Input className="mb-2 h-8" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          {mode === "show" ? (
            <div className="mb-2 flex gap-1">
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => emit(options.map((o) => o.value))}>Marcar todos</Button>
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => emit([])}>Desmarcar todos</Button>
            </div>
          ) : hideAll ? null : (
            <label className="mb-2 flex items-center gap-2 text-sm">
              <Checkbox checked={!known.length} onCheckedChange={() => emit([])} />
              <span>{allLabel}</span>
            </label>
          )}
          <div className="space-y-2">
            {shown.map((o) => (
              <label key={o.value} className={cn("flex gap-2 text-sm", wrapLabels ? "items-start" : "items-center")}>
                <Checkbox checked={set.has(o.value)} disabled={o.disabled} onCheckedChange={(c) => toggle(o.value, c === true)} />
                <span className={wrapLabels ? "break-words" : "truncate"}>{o.label}</span>
              </label>
            ))}
            {!shown.length && <p className="text-xs text-muted-foreground">Nada encontrado.</p>}
          </div>
        </PopoverContent>
  );
  if (compact) return (
    <Popover modal={modal} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" disabled={disabled} aria-label={title} title={`${title}: ${known.map((o) => o.label).join(", ")}`}
          className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1 py-0.5 text-[11px] text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", className)}>
          <Filter className="h-2.5 w-2.5 shrink-0" />
          <span className="tabular-nums">{mode === "show" ? `${known.length} de ${total}` : filtered ? `${known.length} de ${total}` : allLabel}{noun ? ` ${noun}` : ""}</span>
        </button>
      </PopoverTrigger>
      {content}
    </Popover>
  );
  return (
    <div className={cn("space-y-1", wrapperClassName)}>
      <Label htmlFor={id} className={cn("block", labelClassName)}>{title}</Label>
      <Popover modal={modal} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" disabled={disabled} className={cn("w-48 justify-start font-normal", className)} title={known.map((o) => o.label).join(", ")}>
            <Filter className="h-4 w-4 shrink-0" />
            <span className={cn("truncate", !filtered && "text-muted-foreground")}>{summary}</span>
            {filtered && count > 0 && (
              <Badge variant="secondary" className="ml-auto shrink-0">{mode === "show" ? `${count} ocultos` : count}</Badge>
            )}
          </Button>
        </PopoverTrigger>
        {content}
      </Popover>
    </div>
  );
}
