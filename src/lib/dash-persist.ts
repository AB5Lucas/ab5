/**
 * Dados dos dashboards guardados no navegador (IndexedDB), para o dashboard abrir na hora, já com os números da última
 * visita, mesmo depois de recarregar a página ou abrir o sistema de novo. Ao abrir, as consultas se atualizam por trás
 * (os dados restaurados chegam "velhos", então o React Query relê assim que a tela os usa).
 *
 * Quais consultas: as que estavam em uso enquanto um dashboard (FitScreen) estava montado — inclusive os montados
 * escondidos pelo aquecimento (dashboard-warmup). Ficam de fora consultas com staleTime infinito (nunca se releriam),
 * a não ser as marcadas com meta.persist (o retrato de um painel, que a tela troca pelo cálculo novo em seguida).
 * Quem guarda: só quem vê os valores (admin/coordenador). Para quem vê os valores borrados nada é salvo e o que houver
 * é apagado. Sair do sistema também apaga. Cada registro tem o id do usuário e vale por 7 dias.
 * IndexedDB guarda Map/Set e objetos como estão (clone estruturado), sem passar por JSON.
 */
import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from "@tanstack/react-query";

const DB = "ab5-dash", STORE = "kv", KEY = "cache-v1";
const MAX_AGE = 7 * 24 * 60 * 60_000;
type Rec = { userId: string; savedAt: number; hashes: string[]; state: DehydratedState };

const dashHashes = new Set<string>();

function open(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      if (typeof indexedDB === "undefined") return res(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((res) => {
    try {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => { res(req ? (req.result as T) : undefined); db.close(); };
      t.onerror = t.onabort = () => { res(undefined); db.close(); };
    } catch { res(undefined); db.close(); }
  });
}

/** Anota as consultas em uso agora (chamado com um dashboard na tela). */
export function markDashQueries(qc: QueryClient) {
  for (const q of qc.getQueryCache().getAll()) if (q.getObserversCount() > 0) dashHashes.add(q.queryHash);
}

const neverStale = (q: Query) => ((q as unknown as { observers?: { options?: { staleTime?: unknown } }[] }).observers ?? [])
  .some((o) => o.options?.staleTime === Infinity);
/**
 * meta.persist: guardada mesmo com staleTime infinito. Só para o retrato de um painel que a própria tela substitui
 * pelo cálculo novo logo depois (ex.: Financeiro), então não faz falta reler.
 */
const keepAnyway = (q: Query) => (q.meta as { persist?: boolean } | undefined)?.persist === true;

/** Põe no cache os dados guardados deste usuário (se houver e tiverem menos de 7 dias). */
export async function restoreDash(qc: QueryClient, userId: string) {
  const rec = await tx<Rec>("readonly", (s) => s.get(KEY));
  if (!rec || rec.userId !== userId || Date.now() - rec.savedAt > MAX_AGE) return;
  for (const h of rec.hashes) dashHashes.add(h);
  try { hydrate(qc, rec.state); } catch { /* registro de outra versão: ignora */ }
}

export async function clearDash() { dashHashes.clear(); await tx("readwrite", (s) => s.delete(KEY)); }

/** Guarda as consultas dos dashboards sempre que alguma termina de carregar (agrupado, no ocioso). Devolve o desligar. */
export function startDashPersist(qc: QueryClient, userId: string) {
  let timer = 0, stopped = false;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const save = () => {
    if (stopped || !dashHashes.size) return;
    const state = dehydrate(qc, { shouldDehydrateQuery: (q) => dashHashes.has(q.queryHash) && q.state.status === "success" && q.state.data !== undefined && (!neverStale(q) || keepAnyway(q)) });
    if (!state.queries.length) return;
    const put = (st: DehydratedState) => tx<IDBValidKey>("readwrite", (s) => s.put({ userId, savedAt: Date.now(), hashes: [...dashHashes], state: st } satisfies Rec, KEY));
    // Se algum dado não puder ser guardado (ex.: objeto com função), guarda os outros.
    void put(state).then((ok) => {
      if (ok !== undefined || stopped) return;
      const queries = state.queries.filter((q) => { try { structuredClone(q.state.data); return true; } catch { return false; } });
      if (queries.length) void put({ ...state, queries });
    });
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => { if (w.requestIdleCallback) w.requestIdleCallback(save, { timeout: 5000 }); else save(); }, 4000);
  };
  const unsub = qc.getQueryCache().subscribe((e) => {
    if (e.type === "updated" && e.action.type === "success" && dashHashes.has(e.query.queryHash)) schedule();
  });
  const onHide = () => { if (document.visibilityState === "hidden") { clearTimeout(timer); save(); } };
  document.addEventListener("visibilitychange", onHide);
  return () => { stopped = true; clearTimeout(timer); unsub(); document.removeEventListener("visibilitychange", onHide); };
}
