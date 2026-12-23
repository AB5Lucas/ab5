const PAGE = 1000;
/** Páginas pedidas juntas depois da primeira cheia: poucas, porque a maior parte das leituras longas tem de 1 a 3 mil
 * linhas (um mês de escalações, por exemplo) e cada página pedida além do fim é uma consulta inteira no banco à toa. */
const FIRST_WAVE = 3;
/** Daí em diante (leitura de mais de 4 mil linhas), grupos maiores. */
const PARALLEL_PAGES = 8;
/** Lê todas as páginas. Depois da primeira página cheia, busca as seguintes em grupos paralelos (3 e depois de 8 em 8)
 * e junta na ordem das páginas — mesmo resultado da leitura sequencial, com menos esperas.
 * A consulta precisa de ORDER BY numa coluna única (ex.: `.order("id")`): a paginação é por
 * OFFSET e, sem ordem estável, páginas diferentes podem repetir ou perder linhas. */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const page = async (n: number) => {
    const { data, error } = await build(n * PAGE, n * PAGE + PAGE - 1);
    if (error) throw error;
    return data ?? [];
  };
  const out: T[] = [...(await page(0))];
  if (out.length < PAGE) return out;
  for (let next = 1, width = FIRST_WAVE; ; next += width, width = PARALLEL_PAGES) {
    const first = next;
    const pages = await Promise.all(Array.from({ length: width }, (_, i) => page(first + i)));
    for (const rows of pages) {
      out.push(...rows);
      if (rows.length < PAGE) return out;
    }
  }
}
