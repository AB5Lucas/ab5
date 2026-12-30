import { useSyncExternalStore } from "react";
import { useCurrentUser } from "@/hooks/use-auth";
import { EMPTY_FILTERS, type ScSearchFilters } from "@/lib/sc-search";
import type { ColumnFilters, ColumnSort } from "@/components/column-filter";

export type SearchScreen = "solicitacoes" | "comprador" | "aprovador";
/** O que cada tela guarda da pesquisa: filtros da tela (Mostrar, Status...), filtros e ordenação das colunas e a rolagem. */
export type SearchView = { picks?: Record<string, string>; filters?: Record<string, string[]>; sort?: ColumnSort; scroll?: { page: number; top: number; left: number } };
type State = {
  uid: string;
  /** Texto da barra (o mesmo de Palavras-chave), ainda não pesquisado. */
  text: string;
  /** Pesquisa feita; null = lista normal. `run` muda a cada pesquisa. */
  applied: { text: string; filters: ScSearchFilters; run: number } | null;
  views: Partial<Record<SearchScreen, SearchView>>;
};
const KEY = "sc-search";
const blank = (uid: string): State => ({ uid, text: "", applied: null, views: {} });
let state = blank("");
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sem armazenamento: vale até recarregar */ }
  listeners.forEach((f) => f());
};
/** Outro usuário na mesma aba do navegador não herda a pesquisa. */
const load = (uid: string) => {
  if (!uid || state.uid === uid) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as State | null;
    state = saved?.uid === uid ? saved : blank(uid);
  } catch { state = blank(uid); }
};
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const server = blank("");

export const packFilters = (f: ColumnFilters) => Object.fromEntries(Object.entries(f).flatMap(([k, v]) => (v ? [[k, [...v]]] : [])));
export const unpackFilters = (f: Record<string, string[]> | undefined): ColumnFilters => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, new Set(v)]));
export const searchView = (screen: SearchScreen): SearchView => state.views[screen] ?? {};
export const saveSearchView = (screen: SearchScreen, patch: Partial<SearchView>) => {
  if (state.applied) set({ ...state, views: { ...state.views, [screen]: { ...state.views[screen], ...patch } } });
};
export const setSearchText = (text: string) => set({ ...state, text });
/** Pesquisa nova: os filtros de tela e de coluna da anterior não valem mais. */
export const runSearch = (filters: ScSearchFilters) => set({ ...state, applied: { text: state.text.trim(), filters, run: (state.applied?.run ?? 0) + 1 }, views: {} });
export const clearSearch = () => set(blank(state.uid));

/** A pesquisa vale para as três telas e continua ao trocar de aba ou recarregar, até Limpar pesquisa. */
export function useScSearchState() {
  const uid = useCurrentUser().user?.id ?? "";
  load(uid);
  return useSyncExternalStore(subscribe, () => state, () => server);
}
export const currentFilters = () => state.applied?.filters ?? EMPTY_FILTERS;
export const appliedText = () => state.applied?.text ?? "";
