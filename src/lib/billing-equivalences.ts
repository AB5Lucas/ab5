export function billingSourceKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
export function uniqueBillingClients(names: string[]) {
  const clients = new Map<string, string>();
  for (const name of names) {
    const key = billingSourceKey(name);
    if (key && !clients.has(key)) clients.set(key, name.trim());
  }
  return [...clients].map(([key, name]) => ({key, name})).sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
}

/**
 * Cliente da planilha com a unidade entre parênteses ("MANSERV (ITAU)"): quando o nome inteiro não é de nenhum cliente
 * nem de uma equivalência, o nome sem o trecho entre parênteses vale se for de um único cliente cadastrado.
 * Devolve { sourceKey, clientId } para gravar a equivalência, ou null.
 */
export function parentheticalAlias(name: string, clients: { id: string; key: string }[], known: Set<string>): { sourceKey: string; clientId: string } | null {
  const sourceKey = billingSourceKey(name);
  if (!sourceKey || known.has(sourceKey) || clients.some((c) => c.key === sourceKey)) return null;
  const base = billingSourceKey(name.replace(/\([^)]*\)/g, " "));
  if (!base || base === sourceKey) return null;
  const hits = clients.filter((c) => c.key === base);
  return hits.length === 1 ? { sourceKey, clientId: hits[0]!.id } : null;
}

/** Mesma chave de pedido do banco (billing_doc_key): sem espaços, maiúsculas, sem zeros à esquerda de cada parte. */
export function billingDocKey(v: unknown): string {
  let s = String(v ?? "").trim().replace(/\s+/g, "").toUpperCase();
  for (let i = 0; i < 2; i++) s = s.replace(/(^|[/.-])0+([0-9])/g, "$1$2");
  return s;
}
/** Mesma chave de orçamento do banco (billing_quote_key): "26/268" e "26/0268" → "260268". */
export function billingQuoteKey(v: unknown): string {
  const s = String(v ?? "").trim();
  if (/^\d+\s*\/\s*\d+$/.test(s)) { const [a = "", b = ""] = s.split("/"); return a.replace(/\D/g, "") + b.replace(/\D/g, "").padStart(4, "0"); }
  return s.replace(/\D/g, "");
}
/** Nomes parecidos: um começa com o outro (MAHLE × MAHLE METAL LEVE) ou a 1ª palavra (4+ letras) é igual. */
export function similarClientNames(a: string, b: string): boolean {
  const ka = billingSourceKey(a), kb = billingSourceKey(b);
  if (ka.length < 4 || kb.length < 4) return false;
  if (ka.startsWith(kb) || kb.startsWith(ka)) return true;
  const first = (s: string) => billingSourceKey(s.split(/[\s\-–(/]+/).find((p) => p.trim()) ?? "");
  const fa = first(a), fb = first(b);
  return fa.length >= 4 && fa === fb;
}

type AliasWork = { client_id: string | null; order_number?: string | null; quote_number?: string | null; orders?: unknown; order_value?: number | string | null };
/**
 * Nota cujo cliente não bate com cadastro nem equivalência, mas cujo pedido (ou, sem pedido, orçamento) aponta para
 * serviços de um único cliente: devolve a equivalência a gravar ({ sourceKey, clientId }), ou null.
 * Vale quando o nome é parecido (MAHLE METAL LEVE → MAHLE) ou, com nome diferente (TAKEDA → CRISTÁLIA JAG, 05/12),
 * quando o pedido é o mesmo e o valor da nota bate com o valor desse pedido no serviço dentro da tolerância
 * (amountCents/toleranceCents), desde que o nome da nota não pareça com outro cliente cadastrado.
 */
export function documentAlias(
  note: { client: string; order?: string | null; quote?: string | null; amountCents?: number | null },
  clients: { id: string; name: string }[], works: AliasWork[], known: Set<string>, toleranceCents = 5,
): { sourceKey: string; clientId: string } | null {
  const sourceKey = billingSourceKey(note.client);
  if (!sourceKey || known.has(sourceKey) || clients.some((c) => billingSourceKey(c.name) === sourceKey)) return null;
  const numbers = (w: AliasWork) => [w.order_number, ...(Array.isArray(w.orders) ? (w.orders as { number?: string | null }[]).map((o) => o?.number) : [])];
  const order = billingDocKey(note.order);
  const quote = billingQuoteKey(note.quote);
  const byOrder = order ? works.filter((w) => numbers(w).some((n) => billingDocKey(n) === order)) : [];
  let hits = byOrder;
  if (!hits.length && quote) hits = works.filter((w) => billingQuoteKey(w.quote_number) === quote || numbers(w).some((n) => billingQuoteKey(n) === quote));
  const ids = [...new Set(hits.map((w) => w.client_id).filter((x): x is string => !!x))];
  if (ids.length !== 1) return null;
  const client = clients.find((c) => c.id === ids[0]);
  if (!client) return null;
  if (similarClientNames(note.client, client.name)) return { sourceKey, clientId: client.id };
  // Nome diferente: só pelo mesmo pedido e mesmo valor (tolerância), e sem parecer com outro cliente.
  if (!byOrder.length || note.amountCents == null || clients.some((c) => c.id !== client.id && similarClientNames(note.client, c.name))) return null;
  const values = byOrder.flatMap((w) => {
    const lines = (Array.isArray(w.orders) ? (w.orders as { number?: string | null; value?: unknown }[]) : []).filter((o) => billingDocKey(o?.number) === order);
    return lines.length ? lines.map((o) => Math.round(Number(o.value ?? 0) * 100)) : [Math.round(Number(w.order_value ?? 0) * 100)];
  });
  return values.some((v) => v > 0 && Math.abs(v - note.amountCents!) <= toleranceCents) ? { sourceKey, clientId: client.id } : null;
}
