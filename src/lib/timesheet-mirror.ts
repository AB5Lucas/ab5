/**
 * Espelho de ponto agrupado do RH (PDF "Espelho-Empresa-1.pdf", uma página por pessoa e período).
 * O texto vem do pdfjs (itens com hasEOL); rótulos de duas linhas ("Horas" + "Normais") viram um token só.
 * Do cabeçalho: Funcionário, Matrícula, "Espelho de ponto dd/mm/aaaa até dd/mm/aaaa".
 * Do resumo (fim da página): Horas Normais, HE 60%, HE 100%, Horas abonadas, DSR em Horas, Qtd. Dias Trabalhados.
 * Os rótulos "Horas Extras"/"Descontos" também aparecem no cabeçalho da tabela, por isso o resumo usa a última ocorrência.
 */
export type MirrorKind = "efetivo" | "intermitente";
export type MirrorPerson = {
  reg: string;
  name: string;
  start: string | null;
  end: string | null;
  normal: number;
  he60: number;
  he100: number;
  abonadas: number;
  dsr: number;
  days: number;
};
type TextItem = { str: string; hasEOL?: boolean };

/** "177:01" → minutos (aceita sinal). */
export function hmToMin(s: string | undefined): number {
  const m = /^(-?)(\d+):(\d{2})$/.exec((s ?? "").trim());
  return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

/** Itens do pdfjs → tokens; item com texto e hasEOL continua no próximo (rótulo quebrado em linhas). */
export function mirrorTokens(items: TextItem[]): string[] {
  const out: string[] = [];
  let buf = "";
  for (const it of items) {
    const s = (it.str ?? "").trim();
    if (!s) { if (buf) out.push(buf); buf = ""; continue; }
    buf += (buf ? " " : "") + s;
    if (it.hasEOL) continue;
    out.push(buf);
    buf = "";
  }
  if (buf) out.push(buf);
  return out;
}

const iso = (d: string, m: string, y: string) => `${y}-${m}-${d}`;

/** Páginas (tokens) → pessoas. Página sem cabeçalho continua a pessoa anterior. */
export function parseMirrorPages(pages: string[][]): MirrorPerson[] {
  const people = new Map<string, MirrorPerson>();
  let cur: MirrorPerson | null = null;
  for (const toks of pages) {
    const first = (l: string) => { const i = toks.indexOf(l); return i >= 0 ? toks[i + 1] : undefined; };
    const last = (l: string) => { const i = toks.lastIndexOf(l); return i >= 0 ? toks[i + 1] : undefined; };
    const reg = first("Matrícula")?.trim();
    if (reg && /^\d+$/.test(reg)) {
      const per = toks.find((t) => t.startsWith("Espelho de ponto"));
      const m = per ? /(\d\d)\/(\d\d)\/(\d{4}) até (\d\d)\/(\d\d)\/(\d{4})/.exec(per) : null;
      const start = m ? iso(m[1]!, m[2]!, m[3]!) : null;
      const key = `${reg}|${start ?? ""}`;
      cur = people.get(key) ?? { reg, name: (first("Funcionário") ?? "").trim(), start, end: m ? iso(m[4]!, m[5]!, m[6]!) : null, normal: 0, he60: 0, he100: 0, abonadas: 0, dsr: 0, days: 0 };
      people.set(key, cur);
    }
    if (!cur) continue;
    if (toks.includes("Qtd. Dias Trabalhados") || toks.includes("Horas Normais")) {
      cur.normal = hmToMin(last("Horas Normais"));
      cur.he60 = hmToMin(last("HE 60%"));
      cur.he100 = hmToMin(last("HE 100%"));
      cur.abonadas = hmToMin(last("Horas abonadas"));
      cur.dsr = hmToMin(last("DSR em Horas"));
      cur.days = Number(last("Qtd. Dias Trabalhados") ?? 0) || 0;
    }
  }
  return [...people.values()];
}

/** Lê o PDF no navegador (pdfjs) e devolve as pessoas do espelho. */
export async function readMirrorPdf(data: ArrayBuffer | Uint8Array, onPage?: (n: number, total: number) => void): Promise<MirrorPerson[]> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const pdf = await pdfjs.getDocument({ data: data instanceof Uint8Array ? data : new Uint8Array(data) }).promise;
  const pages: string[][] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    pages.push(mirrorTokens(tc.items as TextItem[]));
    onPage?.(n, pdf.numPages);
  }
  await pdf.destroy();
  return parseMirrorPages(pages);
}

/** Pasta do mês do ciclo (2026-11 → "RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/2026/112026"). "01  FOPAG" tem dois espaços. */
export function mirrorFolder(cycleMonth: string, kind: MirrorKind): string {
  const [y, m] = cycleMonth.split("-");
  const base = `RH/01 DEPARTAMENTO PESSOAL/01  FOPAG/${y}/${m}${y}`;
  return kind === "intermitente" ? `${base}/INTERMITENTES/Espelhos_agrupados` : `${base}/Espelhos_agrupados`;
}
