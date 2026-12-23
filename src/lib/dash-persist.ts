/**
 * Dados dos dashboards guardados no navegador (IndexedDB), para o dashboard abrir na hora, já com os números da última
 * visita, mesmo depois de recarregar a página ou abrir o sistema de novo. Ao abrir, as consultas se atualizam por trás
 * (os dados restaurados chegam "velhos", então o React Query relê assim que a tela os usa).
 *
 * Quais consultas: as que estavam em uso enquanto um dashboard (FitScreen) estava montado — inclusive os montados
 * escondidos pelo aquecimento (dashboard-warmup). Ficam de fora consultas com staleTime infinito (nunca se releriam),
 * a não ser as marcadas com meta.persist (o retrato de um painel, que a tela troca pelo cálculo novo em seguida), e as
 * entradas do motor de resultados (HEAVY, abaixo).
 * Quem guarda: só quem vê os valores (admin/coordenador). Para quem vê os valores borrados nada é salvo e o que houver
 * é apagado. Sair do sistema também apaga. Cada registro tem o id do usuário e vale por 7 dias.
 *
 * Um registro por consulta (23/12/2026): só é gravada a consulta cujo dado mudou, poucas por vez e no ocioso. Antes tudo ia
 * num registro só, regravado inteiro a cada consulta que terminava (travava a tela) e relido inteiro ao abrir o sistema.
 * IndexedDB guarda Map/Set e objetos como estão (clone estruturado), sem passar por JSON.
 */
import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from "@tanstack/react-query";

const DB = "ab5-dash", STORE = "q", OLD_STORE = "kv";
const MAX_AGE = 7 * 24 * 60 * 60_000;
type Dq = DehydratedState["queries"][number];
type Rec = { userId: string; savedAt: number; q: Dq };

/**
 * Entradas do motor (as linhas de todos os clientes e as listas comuns): dezenas de MB, e copiar isso para o navegador
 * e de volta trava a tela. Não fazem falta guardadas: Financeiro e Resultados abrem pelo retrato do painel e releem
 * essas linhas por trás. Também por isso nunca se calcula com listas (férias, folgas, regras) de dias atrás.
 */
const HEAVY = new Set(["fin-client-raw", "fin-shared"]);
const heavy = (q: { queryKey: readonly unknown[] }) => HEAVY.has(String(q.queryKey[0]));

const dashHashes = new Set<string>();
/** Consultas com dado ainda não guardado. */
const dirty = new Set<string>();
/** Último dado guardado de cada consulta (a mesma referência do cache): se não mudou, não regrava. */
const saved = new Map<string, unknown>();
/**
 * Consultas vistas em uso com staleTime infinito (sem meta.persist): nunca são guardadas. Anotado enquanto a tela está
 * montada, porque depois que ela sai a consulta fica sem observador e não dá mais para saber.
 */
const infinite = new Set<string>();
/** Agenda a gravação; ligado por startDashPersist. */
let kick: (() => void) | null = null;

function open(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      if (typeof indexedDB === "undefined") return res(null);
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        // A versão 1 guardava tudo num registro só ("kv"): sai junto com a troca de formato.
        if (r.result.objectStoreNames.contains(OLD_STORE)) r.result.deleteObjectStore(OLD_STORE);
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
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

const neverStale = (q: Query) => ((q as unknown as { observers?: { options?: { staleTime?: unknown } }[] }).observers ?? [])
  .some((o) => o.options?.staleTime === Infinity);
/**
 * meta.persist: guardada mesmo com staleTime infinito. Só para o retrato de um painel que a própria tela substitui
 * pelo cálculo novo logo depois (ex.: Financeiro), então não faz falta reler.
 */
const keepAnyway = (q: Query) => (q.meta as { persist?: boolean } | undefined)?.persist === true;

/**
 * Anota as consultas em uso agora (chamado com um dashboard na tela) e as que têm dado ainda não guardado. Confere o dado
 * aqui também, e não só no aviso do cache: uma consulta pode terminar antes de a gravação ser ligada (startDashPersist).
 */
export function markDashQueries(qc: QueryClient) {
  let fresh = false;
  for (const q of qc.getQueryCache().getAll()) {
    if (heavy(q) || (q.getObserversCount() === 0 && !dashHashes.has(q.queryHash))) continue;
    dashHashes.add(q.queryHash);
    // Marcada como infinita: entra na fila uma vez, para apagar o que por acaso já esteja guardado dela.
    if (neverStale(q) && !keepAnyway(q) && !infinite.has(q.queryHash)) { infinite.add(q.queryHash); saved.delete(q.queryHash); }
    if (q.state.data !== undefined && saved.get(q.queryHash) !== q.state.data && !dirty.has(q.queryHash)) { dirty.add(q.queryHash); fresh = true; }
  }
  if (fresh) kick?.();
}

const valid = (r: Rec | undefined, userId: string, now: number): r is Rec =>
  !!r && r.userId === userId && now - r.savedAt <= MAX_AGE && !!r.q?.queryHash && Array.isArray(r.q.queryKey) && !heavy(r.q);

/** Põe no cache os dados guardados deste usuário (os de até 7 dias) e apaga os vencidos ou de outro usuário. */
export async function restoreDash(qc: QueryClient, userId: string) {
  const recs = await tx<Rec[]>("readonly", (s) => s.getAll() as IDBRequest<Rec[]>);
  if (!recs?.length) return;
  const now = Date.now();
  const ok = recs.filter((r) => valid(r, userId, now));
  if (ok.length < recs.length) {
    void tx("readwrite", (s) => {
      const c = s.openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return; if (!valid(cur.value as Rec, userId, now)) cur.delete(); cur.continue(); };
    });
  }
  if (!ok.length) return;
  for (const r of ok) dashHashes.add(r.q.queryHash);
  try { hydrate(qc, { mutations: [], queries: ok.map((r) => r.q) }); } catch { return; /* registro de outra versão: ignora */ }
  // O que entrou no cache como veio do navegador já está guardado: só volta a gravar quando o dado mudar.
  const cache = qc.getQueryCache();
  for (const r of ok) if (cache.get(r.q.queryHash)?.state.data === r.q.state.data) saved.set(r.q.queryHash, r.q.state.data);
}

export async function clearDash() {
  dashHashes.clear(); dirty.clear(); saved.clear(); infinite.clear();
  await tx("readwrite", (s) => s.clear());
}

/** Guarda as consultas dos dashboards quando o dado de alguma muda (agrupado, no ocioso, poucas por vez). Devolve o desligar. */
export function startDashPersist(qc: QueryClient, userId: string) {
  let timer = 0, stopped = false;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const cache = qc.getQueryCache();
  const keep = (q: Query) => q.state.status === "success" && q.state.data !== undefined && !heavy(q) && !infinite.has(q.queryHash) && (!neverStale(q) || keepAnyway(q));
  const flush = (max: number) => {
    if (stopped) return;
    const batch = new Set<string>(), drop: string[] = [];
    for (const h of dirty) {
      if (batch.size >= max) break;
      dirty.delete(h);
      const q = cache.get(h);
      if (!q || saved.get(h) === q.state.data) continue;
      // O que não é para guardar (ainda carregando, staleTime infinito) fica marcado como visto até o dado mudar; de
      // uma consulta infinita, apaga também o que estiver guardado (restaurada, ela nunca mais se releria).
      if (keep(q)) batch.add(h); else { saved.set(h, q.state.data); if (infinite.has(h)) drop.push(h); }
    }
    if (batch.size || drop.length) {
      const { queries } = batch.size ? dehydrate(qc, { shouldDehydrateQuery: (q) => batch.has(q.queryHash) }) : { queries: [] };
      const savedAt = Date.now();
      void tx("readwrite", (s) => {
        for (const h of drop) s.delete(h);
        for (const q of queries) {
          // Um dado que não pode ser copiado (ex.: objeto com função) fica de fora sem derrubar os outros; marcado
          // como visto para não tentar de novo a cada carga.
          try { s.put({ userId, savedAt, q } satisfies Rec, q.queryHash); } catch { /* fica sem guardar */ }
          saved.set(q.queryHash, q.state.data);
        }
      });
    }
    if (dirty.size) schedule(300);
  };
  // Uma gravação marcada não é adiada por novos avisos (o dashboard anota as consultas a cada 2 s no 1º minuto):
  // o que mudar até lá entra na mesma gravação.
  const schedule = (ms = 4000) => {
    if (timer) return;
    timer = window.setTimeout(() => { timer = 0; if (w.requestIdleCallback) w.requestIdleCallback(() => flush(6), { timeout: 5000 }); else flush(6); }, ms);
  };
  kick = () => schedule();
  const unsub = cache.subscribe((e) => {
    if (e.type === "removed") { saved.delete(e.query.queryHash); dirty.delete(e.query.queryHash); return; }
    if (e.type !== "updated" || e.action.type !== "success" || !dashHashes.has(e.query.queryHash)) return;
    // Uma releitura que trouxe os mesmos dados mantém a referência (compartilhamento estrutural): nada a gravar.
    if (saved.get(e.query.queryHash) === e.query.state.data) return;
    dirty.add(e.query.queryHash);
    schedule();
  });
  if (dirty.size) schedule();
  const onHide = () => { if (document.visibilityState === "hidden") { clearTimeout(timer); timer = 0; flush(Infinity); } };
  document.addEventListener("visibilitychange", onHide);
  return () => { stopped = true; kick = null; clearTimeout(timer); unsub(); document.removeEventListener("visibilitychange", onHide); };
}
