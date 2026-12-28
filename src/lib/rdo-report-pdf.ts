/**
 * PDF dos relatórios de obra que vão para o cliente (resumo semanal e entrega), no padrão visual do RDO (lib/rdo-pdf.ts).
 * Sem DOM nem banco: recebe tudo pronto (logo e fotos em data URL) e roda igual no navegador e no servidor.
 */
import { jsPDF } from "jspdf";

export type ReportPhoto = { caption: string; data?: string | null; w?: number; h?: number };
export type ReportBlock =
  | { kind: "section"; title: string }
  | { kind: "text"; text: string }
  | { kind: "bullets"; items: { title?: string; text: string }[] }
  | { kind: "stats"; items: { label: string; value: string }[] }
  | { kind: "table"; head: string[]; widths: number[]; rows: string[][]; right?: number[] }
  | { kind: "photos"; items: ReportPhoto[] };
export type ReportDoc = { title: string; subtitle: string; right: [string, string]; footer: string; logo?: string | null; blocks: ReportBlock[] };

const RED: [number, number, number] = [200, 16, 46];
const DARK: [number, number, number] = [20, 20, 20];
const GREY: [number, number, number] = [110, 110, 110];
const W = 210, M = 14, BOTTOM = 280;

export function buildReportPdf(r: ReportDoc): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let y = 40, sec = 0;
  const ensure = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 18; } };
  const font = (style: "normal" | "bold", size = 9, color = DARK) => { doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(...color); };
  const lines = (text: string, w: number): string[] => doc.splitTextToSize(text || "—", w) as string[];

  // Cabeçalho (igual ao do RDO)
  doc.setFillColor(...DARK); doc.rect(0, 0, W, 30, "F");
  const top = M + 18 + 12, bottom = top - 8;
  doc.setFillColor(255, 255, 255);
  doc.lines([[top, 0], [bottom - top, 30], [-bottom, 0]], 0, 0, [1, 1], "F", true);
  doc.setDrawColor(...RED); doc.setLineWidth(0.6);
  doc.line(top + 0.3, -1, bottom + 0.3, 30); doc.line(0, 30.3, W, 30.3);
  doc.setLineWidth(0.2);
  if (r.logo) doc.addImage(r.logo, "PNG", M, 6, 18, 18);
  font("bold", 15, [255, 255, 255]); doc.text(r.title, top + 4, 15);
  font("normal", 9, [255, 255, 255]); doc.text(r.subtitle, top + 4, 21);
  doc.text(r.right[0], W - M, 15, { align: "right" }); doc.text(r.right[1], W - M, 21, { align: "right" });

  const table = (b: Extract<ReportBlock, { kind: "table" }>) => {
    const row = (cells: string[], head = false) => {
      font(head ? "bold" : "normal");
      const wrapped = cells.map((c, i) => lines(c, b.widths[i]! - 3));
      const h = Math.max(...wrapped.map((w) => w.length)) * 4 + 2;
      if (y + h > BOTTOM) { doc.addPage(); y = 18; if (!head) { row(b.head, true); font("normal"); } }
      if (head) { doc.setFillColor(240, 240, 240); doc.rect(M, y - 3.5, W - 2 * M, h, "F"); }
      let x = M;
      wrapped.forEach((w, i) => {
        if (b.right?.includes(i)) doc.text(w, x + b.widths[i]! - 2, y, { align: "right" }); else doc.text(w, x + 1, y);
        x += b.widths[i]!;
      });
      doc.setDrawColor(225, 225, 225); doc.line(M, y - 3.5 + h, W - M, y - 3.5 + h);
      y += h;
    };
    ensure(14); y += 1;
    row(b.head, true); b.rows.forEach((x) => row(x));
    y += 2;
  };

  r.blocks.forEach((b, i) => {
    if (b.kind === "section") {
      // O título nunca fica sozinho no pé da página (foto precisa de mais espaço).
      ensure(r.blocks[i + 1]?.kind === "photos" ? 80 : 36);
      y += 4;
      doc.setFillColor(...RED); doc.rect(M, y, 2, 6, "F");
      font("bold", 11); doc.text(`${++sec} — ${b.title.toUpperCase()}`, M + 4, y + 4.6);
      y += 11;
    } else if (b.kind === "text") {
      font("normal");
      for (const l of lines(b.text, W - 2 * M)) { ensure(5); font("normal"); doc.text(l, M, y); y += 4.5; }
      y += 1.5;
    } else if (b.kind === "bullets") {
      for (const it of b.items) {
        font("normal");
        const body = lines(it.text, W - 2 * M - 5);
        ensure((it.title ? 4.5 : 0) + Math.min(body.length, 4) * 4.5 + 2);
        doc.setFillColor(...RED); doc.circle(M + 1.2, y - 1.1, 0.8, "F");
        if (it.title) { font("bold"); doc.text(it.title, M + 5, y); y += 4.5; }
        for (const l of body) { ensure(5); font("normal"); doc.text(l, M + 5, y); y += 4.5; }
        y += 1.5;
      }
    } else if (b.kind === "stats") {
      ensure(18);
      const gap = 3, w = (W - 2 * M - gap * (b.items.length - 1)) / b.items.length;
      b.items.forEach((s, k) => {
        const x = M + k * (w + gap);
        doc.setFillColor(246, 246, 246); doc.rect(x, y - 3, w, 15, "F");
        font("bold", 13); doc.text(s.value, x + 3, y + 3.5);
        font("normal", 8, GREY); doc.text(s.label, x + 3, y + 8.8);
      });
      y += 17;
    } else if (b.kind === "table") table(b);
    else {
      const cw = (W - 2 * M - 6) / 2, ph = 58;
      for (let k = 0; k < b.items.length; k += 2) {
        const pair = b.items.slice(k, k + 2);
        font("normal", 8);
        const caps = pair.map((p) => lines(p.caption, cw));
        const h = ph + Math.max(...caps.map((c) => c.length)) * 3.6 + 6;
        ensure(h);
        pair.forEach((p, j) => {
          const x = M + j * (cw + 6);
          doc.setFillColor(238, 238, 238); doc.rect(x, y, cw, ph, "F");
          if (p.data) {
            // Foto inteira, sem cortar nem esticar.
            const s = Math.min(cw / (p.w || 4), ph / (p.h || 3)), iw = (p.w || 4) * s, ih = (p.h || 3) * s;
            doc.addImage(p.data, "JPEG", x + (cw - iw) / 2, y + (ph - ih) / 2, iw, ih);
          } else { font("normal", 9, GREY); doc.text("Foto do RDO", x + cw / 2, y + ph / 2, { align: "center" }); }
          font("normal", 8, GREY); doc.text(caps[j]!, x, y + ph + 4);
        });
        y += h;
      }
    }
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); font("normal", 8, GREY);
    doc.text(r.footer, M, 292); doc.text(`${p}/${pages}`, W - M, 292, { align: "right" });
  }
  return doc;
}
