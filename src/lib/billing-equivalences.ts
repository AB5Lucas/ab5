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
