import tplUrl from "@/assets/templates/apontamentos-fol.xlsx?url";

/**
 * Planilha Apontamentos_FOL no modelo do RH (aba Apontamentos_Mensais, sem a aba BASE e sem fórmulas).
 * Colunas pela linha 2: C Prêmio sem Inc. (Horas Prêmio), D Vale Transporte (+ Prêmio Motorista),
 * E quantidade de refeição, F Prêmio Viagem, G Prêmio (Prêmios Gerais), O Café Descontar, S Desconto Farmácia, V Horas Folga (horas, não valor).
 */
type N = number | undefined;
export type FolRow = { reg: string; name: string; C?: N; D?: N; E?: N; F?: N; G?: N; O?: N; S?: N; V?: N };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function buildApontamentoFol(rows: FolRow[]): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await (await fetch(tplUrl)).arrayBuffer());
  const path = "xl/worksheets/sheet1.xml";
  let xml = await zip.file(path)!.async("string");
  const proto = xml.match(/<row r="3"[^>]*>.*?<\/row>/s)![0];
  const open = proto.match(/^<row [^>]*>/)![0];
  const styles = new Map([...proto.matchAll(/<c r="([A-Z]+)3" s="(\d+)"/g)].map((m) => [m[1]!, m[2]!]));
  const cols = "ABCDEFGHIJKLMNOPQRSTUV".split("");
  const lines = rows.map((r, i) => {
    const n = 3 + i;
    const cells = cols.map((c) => {
      const s = c === "E" || c === "V" ? "" : styles.has(c) ? ` s="${styles.get(c)}"` : "";
      const ref = `${c}${n}`;
      if (c === "A") return `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(r.reg)}</t></is></c>`;
      if (c === "B") return `<c r="${ref}"${s} t="inlineStr"><is><t>${esc(r.name)}</t></is></c>`;
      const v = (r as Record<string, unknown>)[c];
      return typeof v === "number" && v ? `<c r="${ref}"${s}><v>${Math.round(v * 100) / 100}</v></c>` : `<c r="${ref}"${s}/>`;
    });
    return `${open.replace('r="3"', `r="${n}"`).replace(' thickTop="1"', i ? "" : ' thickTop="1"')}${cells.join("")}</row>`;
  });
  xml = xml.replace(proto, () => lines.join(""));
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
