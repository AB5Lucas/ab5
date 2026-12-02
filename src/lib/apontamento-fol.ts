import tplUrl from "@/assets/templates/apontamentos-fol.xlsx?url";

/**
 * Planilha Apontamentos_FOL no modelo do RH (aba Apontamentos_Mensais, sem a aba BASE e sem fórmulas).
 * Colunas pela linha 2: C Prêmio sem Inc. (Horas Prêmio), D Vale Transporte (+ Prêmio Motorista),
 * E refeições × 5,20, F Prêmio Viagem, G Prêmio (Prêmios Gerais), N Vale Refeição (refeições × 20 × 1%), O Café Descontar, S Desconto Farmácia, V Horas Folga (horas, não valor).
 */
type N = number | undefined;
export type FolRow = { reg: string; name: string; C?: N; D?: N; E?: N; F?: N; G?: N; N?: N; O?: N; S?: N; V?: N };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function buildApontamentoFol(rows: FolRow[]): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await (await fetch(tplUrl)).arrayBuffer());
  const path = "xl/worksheets/sheet1.xml";
  let xml = await zip.file(path)!.async("string");
  // Linha 3 = 1ª linha (borda grossa em cima); 4 e 5 = faixas alternadas do modelo do RH.
  const protos = [3, 4, 5].map((r) => xml.match(new RegExp(`<row r="${r}"[^>]*>.*?</row>`, "s"))![0]);
  const parse = (p: string) => ({
    open: p.match(/^<row [^>]*>/)![0],
    styles: new Map([...p.matchAll(/<c r="([A-Z]+)\d+" s="(\d+)"/g)].map((m) => [m[1]!, m[2]!])),
  });
  const [first, odd, even] = protos.map(parse) as [ReturnType<typeof parse>, ReturnType<typeof parse>, ReturnType<typeof parse>];
  const cols = "ABCDEFGHIJKLMNOPQRSTUV".split("");
  const lines = rows.map((r, i) => {
    const n = 3 + i;
    const p = i === 0 ? first : i % 2 ? odd : even;
    const cells = cols.map((c) => {
      const s = p.styles.has(c) ? ` s="${p.styles.get(c)}"` : "";
      const ref = `${c}${n}`;
      if (c === "A") return `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(r.reg)}</t></is></c>`;
      if (c === "B") return `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(r.name)}</t></is></c>`;
      const raw = (r as Record<string, unknown>)[c];
      // V em horas: gravada como fração de dia para o formato [h]:mm do modelo (36 h = 36:00).
      const v = typeof raw === "number" && c === "V" ? raw / 24 : raw;
      return typeof v === "number" && v ? `<c r="${ref}"${s}><v>${c === "V" ? v : Math.round(v * 100) / 100}</v></c>` : `<c r="${ref}"${s}/>`;
    });
    return `${p.open.replace(/ r="\d+"/, ` r="${n}"`)}${cells.join("")}</row>`;
  });
  xml = xml.replace(protos.join(""), () => lines.join(""));
  xml = xml.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:V${2 + Math.max(1, rows.length)}"/>`);
  zip.file(path, xml);
  return zip.generateAsync({ type: "uint8array" });
}

/** Texto do PDF por linha (pdf.js no navegador; os PDFs da Drogal usam fonte com codificação própria). */
export async function pdfLines(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const out: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const content = await (await pdf.getPage(p)).getTextContent();
    const byY = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5]! / 2);
      if (!byY.has(y)) byY.set(y, []);
      byY.get(y)!.push({ x: it.transform[4]!, s: it.str.trim() });
    }
    [...byY.entries()].sort((a, b) => b[0] - a[0]).forEach(([, v]) => out.push(v.sort((a, b) => a.x - b.x).map((i) => i.s).join(" ")));
  }
  return out;
}
