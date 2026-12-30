import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiFilter } from "@/components/multi-filter";
import { useClientsList, useScUsers, type ScRow } from "@/components/compras/sc-shared";
import { useScCopy } from "@/components/compras/sc-copy";
import { appliedText, clearSearch, currentFilters, runSearch, saveSearchView, searchView, setSearchText, useScSearchState, type SearchScreen } from "@/components/compras/sc-search-store";
import { activeFilters, EMPTY_FILTERS, filtersError, searchScs, type Range, type ScFound, type ScSearchFilters, type ScSearchHit } from "@/lib/sc-search";
import { cn } from "@/lib/utils";

/** Nomes de cliente, usuário e centro de custo (serviços + rateio geral de cada cliente). */
function useSearchNames(enabled: boolean) {
  const clients = useClientsList();
  const users = useScUsers();
  const works = useQuery({
    queryKey: ["sc-search-works"], enabled, staleTime: 10 * 60_000,
    queryFn: async () => {
      const [w, c] = await Promise.all([
        supabase.from("works").select("id, name, client_id, cc_suffix, active").order("name"),
        supabase.from("clients").select("id, cc_prefix, cc_alt_prefixes"),
      ]);
      if (w.error ?? c.error) throw w.error ?? c.error;
      const prefix = new Map((c.data ?? []).map((x) => [x.id, x.cc_prefix]));
      const alt = new Map((c.data ?? []).map((x) => [x.id, x.cc_alt_prefixes ?? []]));
      return { prefix, alt, rows: (w.data ?? []).map((x) => ({ ...x, cc: x.client_id && x.cc_suffix && prefix.get(x.client_id) ? `${prefix.get(x.client_id)}${x.cc_suffix}` : "" })) };
    },
  });
  return useMemo(() => {
    const client = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
    const rows = works.data?.rows ?? [];
    // O mesmo CC em dois serviços: vale o ativo.
    const workOfCc = new Map([...rows].sort((a, b) => Number(!!a.active) - Number(!!b.active)).flatMap((w) => (w.client_id && w.cc_suffix
      ? [...(works.data?.alt.get(w.client_id) ?? []), works.data?.prefix.get(w.client_id)].filter(Boolean).map((p) => [`${p}${w.cc_suffix}`, w.id] as const) : [])));
    const workOptions = [
      ...(clients.data ?? []).map((c) => ({ value: `rateio:${c.id}`, client: c.id, label: `${c.name} · Rateio geral${works.data?.prefix.get(c.id) ? ` · ${works.data.prefix.get(c.id)}999` : ""}` })),
      ...rows.map((w) => ({ value: w.id, client: w.client_id ?? "", label: [client.get(w.client_id ?? ""), w.name, w.cc].filter(Boolean).join(" · ") })),
    ].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    const workName = new Map(workOptions.map((o) => [o.value, o.label]));
    const user = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
    return { clients: clients.data ?? [], users: users.data ?? [], workOfCc, workOptions, ready: !!works.data, error: works.error, client: (id: string) => client.get(id) ?? "…", work: (id: string) => workName.get(id) ?? "…", user: (id: string) => user.get(id) ?? "…" };
  }, [clients.data, users.data, works.data, works.error]);
}

/** Pesquisa ativa nesta tela: resultado, filtros da tela guardados (`pick`) e o que a tabela precisa. */
export function useScSearch(screen: SearchScreen) {
  const s = useScSearchState();
  const on = !!s.applied;
  const f = s.applied?.filters ?? EMPTY_FILTERS;
  const names = useSearchNames(on);
  const scope = { _mine: !f.all && f.mine, _copied: !f.all && f.copied, _users: !f.all && f.byUsers ? f.users : [], _all: f.all, _clients: f.clients, _from: f.from || null, _to: f.to || null };
  const query = useQuery({
    queryKey: ["sc-requests", "search", s.uid, scope], enabled: on, gcTime: 60 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("purchase_sc_search" as never, scope as never);
      if (error) throw error;
      return (data ?? []) as unknown as ScSearchHit<ScRow>[];
    },
  });
  const found = useMemo(() => (query.data && names.ready && s.applied ? searchScs(query.data, s.applied.text, s.applied.filters, names.workOfCc) : []), [query.data, names, s.applied]);
  const byId = useMemo(() => new Map(found.map((x) => [x.sc.id, x])), [found]);
  return {
    screen, on, found, rows: useMemo(() => found.map((x) => x.sc), [found]),
    ready: !!query.data && names.ready, error: (query.error ?? names.error) as Error | null, retry: () => void query.refetch(),
    /** O usuário criou ou é observador: mantém as ações da tela. Senão, só ver e copiar. */
    own: (r: ScRow) => byId.get(r.id)?.own ?? false,
    filters: on ? activeFilters(f, names) : [],
    /** Filtro da tela durante a pesquisa: começa em "todas" para não esconder o que foi achado; a escolha da lista normal não muda. */
    pick: (key: string, all: string) => (s.views[screen]?.picks?.[key] ?? all),
    setPick: (key: string, v: string) => saveSearchView(screen, { picks: { ...searchView(screen).picks, [key]: v } }),
    /** Chave (zera a tabela a cada pesquisa) e props da ScTable no resultado. */
    tableKey: on ? `busca-${s.applied!.run}` : "lista",
    table: on ? { found: byId, stateKey: screen } : {},
  };
}
export type ScSearch = ReturnType<typeof useScSearch>;

/** Ícone de filtros: três linhas, cada uma com a bolinha em uma posição. */
function SlidersIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M2 6h4M10.5 6H22M2 12h11.5M18 12h4M2 18h7M13.5 18H22" /><circle cx="8.2" cy="6" r="2.2" /><circle cx="15.8" cy="12" r="2.2" /><circle cx="11.2" cy="18" r="2.2" />
    </svg>
  );
}

/** Barra "Pesquisar item nas SCs": pesquisa com Enter ou na lupa; o ícone da esquerda abre os filtros. */
export function ScSearchBar({ search }: { search: ScSearch }) {
  const { text } = useScSearchState();
  const [open, setOpen] = useState(false);
  const n = search.filters.length;
  const go = () => { if (text.trim() || n) runSearch(currentFilters()); else clearSearch(); };
  return (
    <form role="search" className="relative ml-auto w-full sm:w-80" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <button type="button" onClick={() => setOpen(true)} title="Filtrar pesquisa" aria-label={n ? `Filtrar pesquisa, ${n} filtro${n > 1 ? "s" : ""} ativo${n > 1 ? "s" : ""}` : "Filtrar pesquisa"}
        className="absolute inset-y-0 left-0 flex w-10 items-center justify-center rounded-l-md text-muted-foreground hover:text-foreground">
        <SlidersIcon />
        {n > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-primary-foreground">{n}</span>}
      </button>
      <Input className="px-10" placeholder="Pesquisar item nas SCs" aria-label="Pesquisar item nas SCs" value={text} onChange={(e) => setSearchText(e.target.value)} />
      <button type="submit" title="Pesquisar" aria-label="Pesquisar" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground"><Search className="h-4 w-4" /></button>
      {open && <FiltersDialog onClose={() => setOpen(false)} />}
    </form>
  );
}

function FiltersDialog({ onClose }: { onClose: () => void }) {
  const { text } = useScSearchState();
  const names = useSearchNames(true);
  const [f, setF] = useState<ScSearchFilters>(currentFilters);
  const [before] = useState(text);
  const [tried, setTried] = useState(false);
  const patch = (p: Partial<ScSearchFilters>) => setF((s) => ({ ...s, ...p }));
  const who = { mine: true, copied: true, byUsers: false, all: false };
  const cancel = () => { setSearchText(before); onClose(); };
  const error = filtersError(f);
  const apply = () => { setTried(true); if (!error) { runSearch(f); onClose(); } };
  const setClients = (clients: string[]) => setF((s) => ({
    ...s, clients, ...(s.all && !clients.length ? who : {}),
    // Centro de custo de cliente que saiu da escolha não fica escondido no filtro.
    works: clients.length ? s.works.filter((w) => names.workOptions.some((o) => o.value === w && clients.includes(o.client))) : s.works,
  }));
  const box = (id: string, checked: boolean, onChange: (v: boolean) => void, label: ReactNode, disabled = false) => (
    <div className="flex min-h-9 items-center gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(c) => onChange(c === true)} />
      <Label htmlFor={id} className={cn("font-normal", disabled && "text-muted-foreground")}>{label}</Label>
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && cancel()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Filtrar pesquisa</DialogTitle>
          <DialogDescription>Os campos preenchidos se somam. Só Mostrar é obrigatório.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4" onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type === "text" && e.currentTarget.contains(e.target)) { e.preventDefault(); apply(); } }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="ss-from">Data de criação de</Label><Input id="ss-from" type="date" max={f.to || undefined} value={f.from} onChange={(e) => patch({ from: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="ss-to">Data de criação até</Label><Input id="ss-to" type="date" min={f.from || undefined} value={f.to} onChange={(e) => patch({ to: e.target.value })} /></div>
            <MultiFilter modal searchable title="Cliente" className="w-full" options={names.clients.map((c) => ({ value: c.id, label: c.name }))} values={f.clients} onChange={setClients} />
            <MultiFilter modal searchable wrapLabels title="Centro de custo" className="w-full" contentClassName="w-96 max-w-[90vw]" options={names.workOptions.filter((o) => !f.clients.length || f.clients.includes(o.client))} values={f.works} onChange={(works) => patch({ works })} />
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Mostrar</legend>
            {box("ss-mine", f.mine, (mine) => patch({ mine }), "Feitas por mim", f.all)}
            {box("ss-copied", f.copied, (copied) => patch({ copied }), "Em cópia como observador", f.all)}
            <div className="flex flex-wrap items-center gap-2">
              {box("ss-users", f.byUsers, (byUsers) => patch({ byUsers }), "Feitas por", f.all)}
              <MultiFilter modal searchable title="Usuários" labelClassName="sr-only" className="w-64" allLabel="Escolha os usuários" hideAll disabled={f.all}
                options={names.users.filter((u) => u.active !== false || f.users.includes(u.id)).map((u) => ({ value: u.id, label: u.full_name || u.email || "—" }))}
                values={f.users} onChange={(users) => patch({ users, byUsers: users.length > 0 })} />
            </div>
            {box("ss-all", f.all, (all) => patch(all ? { mine: false, copied: false, byUsers: false, all } : who), f.clients.length ? "Todas dos clientes escolhidos" : "Todas (escolha um cliente)", !f.clients.length)}
          </fieldset>
          <div className="space-y-1"><Label htmlFor="ss-text">Palavras-chave</Label><Input id="ss-text" type="text" value={text} onChange={(e) => setSearchText(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="ss-orders">Pedido de compras AB5</Label><Input id="ss-orders" type="text" placeholder="35903;35904" value={f.orders} onChange={(e) => patch({ orders: e.target.value })} /></div>
          {tried && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" className="sm:mr-auto" onClick={() => { setF(EMPTY_FILTERS); setSearchText(""); }}>Limpar filtros</Button>
          <Button type="button" variant="outline" onClick={cancel}>Cancelar</Button>
          <Button type="button" onClick={apply}>Pesquisar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Acima da tabela: quantas SCs, Limpar pesquisa e o resumo dos filtros. `shown` = quantas os filtros da tela deixam ver. */
export function ScSearchNote({ search, shown }: { search: ScSearch; shown: number }) {
  if (!search.on) return null;
  const n = search.found.length;
  const removeFilters = () => { if (appliedText()) { setSearchText(appliedText()); runSearch(EMPTY_FILTERS); } else clearSearch(); };
  return (
    <div className="space-y-1 text-sm">
      <div className="flex flex-wrap items-center gap-2" role="status">
        {search.error ? <><span className="text-destructive">Não foi possível pesquisar: {search.error.message}</span><Button size="sm" variant="outline" onClick={search.retry}>Tentar de novo</Button></>
          : !search.ready ? <span>Pesquisando...</span>
            : <span><b className="font-medium">Resultado da pesquisa: {n} {n === 1 ? "SC" : "SCs"}</b>{shown < n && <span className="text-muted-foreground"> · {shown} com os filtros da tela</span>}</span>}
        <Button size="sm" variant="outline" onClick={clearSearch}>Limpar pesquisa</Button>
      </div>
      {search.filters.length > 0 && (
        <p className="text-xs text-muted-foreground">{search.filters.join(" · ")} <button type="button" className="ml-1 text-primary underline-offset-2 hover:underline" onClick={removeFilters}>Remover filtros</button></p>
      )}
      {search.ready && !n && !search.error && <p className="text-xs text-muted-foreground">Nenhuma SC encontrada. Para procurar também nas SCs de outras pessoas, use os filtros no ícone à esquerda da barra.</p>}
    </div>
  );
}

/** Itens que corresponderam, abaixo do número da SC, com o trecho pesquisado destacado. */
export function FoundItems({ found }: { found: ScFound<ScRow> | undefined }) {
  const [all, setAll] = useState(false);
  if (!found?.items.length) return null;
  const list = all ? found.items : found.items.slice(0, 3);
  const pos = (id: string, no: number | null, totvs: string | null) => (totvs ? Number(totvs) : no ?? found.items.findIndex((x) => x.item.id === id) + 1);
  return (
    <div className="mt-1 w-56 space-y-0.5 whitespace-normal text-[11px] font-normal text-muted-foreground">
      {list.map(({ item, ranges }) => (
        <p key={item.id} className="break-words">Item {pos(item.id, item.item_no, item.totvs_item)} · <Highlight text={item.description} ranges={ranges} />{!ranges.length && item.order_number ? ` · Pedido ${item.order_number}` : ""}</p>
      ))}
      {found.items.length > 3 && <button type="button" className="text-primary hover:underline" onClick={() => setAll(!all)}>{all ? "Ver menos" : `Mais ${found.items.length - 3} ${found.items.length === 4 ? "item" : "itens"}`}</button>}
    </div>
  );
}
function Highlight({ text, ranges }: { text: string; ranges: Range[] }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const [a, b] of ranges) { out.push(text.slice(at, a), <mark key={a} className="rounded-sm bg-yellow-200 px-0.5 text-yellow-950 dark:bg-yellow-400/30 dark:text-yellow-100">{text.slice(a, b)}</mark>); at = b; }
  return <>{out}{text.slice(at)}</>;
}

/** Botão de copiar da linha. */
export function ScCopyButton({ r, copy }: { r: ScRow; copy: ReturnType<typeof useScCopy> }) {
  return <Button size="icon" variant="ghost" className="h-7 w-7" title="Copiar para uma SC nova" aria-label={`Copiar ${r.number}`} disabled={copy.isPending} onClick={() => copy.mutate(r)}><Copy className="h-4 w-4" /></Button>;
}
