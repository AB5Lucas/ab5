const CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e", "di", "du", "del", "della", "la", "van", "von"]);

/** Keep connectors and extend the two-word display to the next meaningful name. */
export function shortPersonName(full: string | null | undefined): string {
  const words = (full ?? "").trim().split(/\s+/).filter(Boolean);
  let end = Math.min(2, words.length);
  while (end < words.length && CONNECTORS.has((words[end - 1] ?? "").toLocaleLowerCase("pt-BR"))) end++;
  return words.slice(0, end).join(" ");
}