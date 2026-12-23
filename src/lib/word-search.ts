const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Todas as palavras digitadas aparecem no texto, em qualquer ordem, sem ligar para acento nem maiúscula. */
export function matchesWords(text: string, query: string) {
  const t = norm(text);
  return norm(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}
