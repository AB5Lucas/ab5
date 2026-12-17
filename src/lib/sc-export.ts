// Exportar uma SC para conferência (PDF A4 horizontal ou Excel): as colunas da tabela de itens da SC, mais a coluna
// "Conferência / observação" em branco, para quem recebe anotar se o item já chegou ou ainda vai chegar.
// Qualquer pessoa que vê a SC exporta (solicitante, validador, comprador...). Pedido do usuário em 16/12/2026.

export type ScExportRow = {
  item: string; qty: string; unit: string; description: string; budget: string; notes: string;
  work: string; cc: string; status: string; statusAt: string; order: string;
};

export type ScExportHeader = { title: string; lines: [string, string][]; justification: string };

export const SC_EXPORT_COLUMNS: { key: keyof ScExportRow | "check"; label: string; width: number }[] = [
  { key: "item", label: "Item", width: 9 },
  { key: "qty", label: "Qtd", width: 11 },
  { key: "unit", label: "Un.", width: 10 },
  { key: "description", label: "Descrição", width: 56 },
  { key: "budget", label: "Verba (R$)", width: 18 },
  { key: "notes", label: "Observações", width: 33 },
  { key: "work", label: "Centro de custo", width: 33 },
  { key: "cc", label: "CC", width: 15 },
  { key: "status", label: "Status", width: 22 },
  { key: "statusAt", label: "Data do status", width: 15 },
  { key: "order", label: "Pedido de compras", width: 17 },
  { key: "check", label: "Conferência / observação", width: 34 },
];

const cell = (r: ScExportRow, key: keyof ScExportRow | "check") => (key === "check" ? "" : r[key] || "—");

/** Nome do arquivo sem caracteres que o Windows recusa. */
export const scExportFileBase = (number: string) => `${number} - conferência`.replace(/[\\/:*?"<>|]/g, "-");

export async function exportScPdf(head: ScExportHeader, rows: ScExportRow[], filename: string) {
  const [{ jsPDF }, logoAsset] = await Promise.all([import("jspdf"), import("@/assets/ab5-logo.png.asset.json")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  let logo: string | null = null;
  try {
    const blob = await (await fetch(logoAsset.default.url)).blob();
    logo = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  } catch { logo = null; }
  const margin = 12, right = 285, bottom = 192;
  let y = 0;
  const tableHead = () => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(7);
    let x = margin;
    for (const c of SC_EXPORT_COLUMNS) { doc.text(doc.splitTextToSize(c.label, c.width - 1.5) as string[], x + 0.8, y + 3); x += c.width; }
    y += 7; doc.setLineWidth(0.25); doc.line(margin, y, right, y);
    doc.setFont("helvetica", "normal");
  };
  const pageHead = (first: boolean) => {
    if (logo) { const im = doc.getImageProperties(logo); doc.addImage(logo, "PNG", margin, 8, 22, 22 * im.height / im.width); }
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(head.title, 40, 14);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    y = 20;
    if (first) {
      // Dados da SC em 3 colunas e a justificativa embaixo.
      const colW = 80;
      head.lines.forEach(([k, v], i) => {
        const col = i % 3, row = Math.floor(i / 3);
        doc.setFont("helvetica", "bold"); doc.text(`${k}:`, 40 + col * colW, y + row * 4.2);
        const lw = doc.getTextWidth(`${k}: `);
        doc.setFont("helvetica", "normal");
        // Valor longo (ex.: local de entrega) é cortado para não invadir a coluna ao lado.
        const vl = doc.splitTextToSize(String(v || "—"), colW - lw - 3) as string[];
        doc.text(vl.length > 1 ? `${vl[0]!.replace(/\s+$/, "")}…` : vl[0] ?? "—", 40 + col * colW + lw, y + row * 4.2);
      });
      y += Math.ceil(head.lines.length / 3) * 4.2;
      if (head.justification) {
        const j = doc.splitTextToSize(`Justificativa: ${head.justification}`, right - 40) as string[];
        doc.text(j, 40, y); y += j.length * 3.6;
      }
      y = Math.max(y + 3, 34);
    } else {
      y = 26;
    }
    tableHead();
  };
  pageHead(true);
  doc.setFontSize(7);
  for (const r of rows) {
    const cells = SC_EXPORT_COLUMNS.map((c) => doc.splitTextToSize(String(cell(r, c.key)), c.width - 1.5) as string[]);
    // Linha alta o bastante para escrever à mão na conferência.
    const h = Math.max(8, ...cells.map((l) => l.length * 3 + 2.4));
    if (y + h > bottom) { doc.addPage(); pageHead(false); doc.setFontSize(7); }
    let x = margin;
    cells.forEach((l, i) => { doc.text(l, x + 0.8, y + 3.4); x += SC_EXPORT_COLUMNS[i]!.width; });
    y += h; doc.setDrawColor(200); doc.line(margin, y, right, y); doc.setDrawColor(0);
  }
  // Rodapé em todas as páginas: total de itens, assinatura de quem conferiu e numeração.
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(7.5);
    doc.text(`${rows.length} item(ns) · emitido em ${new Date().toLocaleString("pt-BR")}`, margin, 204);
    doc.text("Conferido por: ______________________________   Data: ____/____/______", 110, 204);
    doc.text(`Página ${i} de ${pages}`, right, 204, { align: "right" });
  }
  doc.save(filename);
}

export async function exportScXlsx(head: ScExportHeader, rows: ScExportRow[], filename: string) {
  const XLSX = await import("xlsx");
  const info = head.lines.map(([k, v]) => [`${k}:`, v || "—"]);
  const aoa = [
    [head.title], ...info, ...(head.justification ? [["Justificativa:", head.justification]] : []), [],
    SC_EXPORT_COLUMNS.map((c) => c.label),
    ...rows.map((r) => SC_EXPORT_COLUMNS.map((c) => (c.key === "check" ? "" : r[c.key] ?? ""))),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = SC_EXPORT_COLUMNS.map((c) => ({ wch: Math.max(8, Math.round(c.width * 0.9)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Conferência");
  XLSX.writeFile(wb, filename);
}

// ---------- Tabela genérica (Recomendação de compras: as colunas visíveis na tela) ----------
export type TableExport = { title: string; subtitle: string[]; head: string[]; body: string[][]; foot?: string[] | undefined };

/** Larguras proporcionais ao conteúdo (com mínimo e máximo), somando a largura útil da página. */
function autoWidths(t: TableExport, total: number) {
  const est = t.head.map((h, i) => {
    const lens = [h.length, ...t.body.map((r) => (r[i] ?? "").length)].sort((a, b) => a - b);
    const p90 = lens[Math.floor(lens.length * 0.9)] ?? h.length;
    return Math.min(40, Math.max(6, p90));
  });
  const sum = est.reduce((s, x) => s + x, 0);
  return est.map((x) => (x / sum) * total);
}

export async function exportTablePdf(t: TableExport, filename: string) {
  const [{ jsPDF }, logoAsset] = await Promise.all([import("jspdf"), import("@/assets/ab5-logo.png.asset.json")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  let logo: string | null = null;
  try {
    const blob = await (await fetch(logoAsset.default.url)).blob();
    logo = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  } catch { logo = null; }
  const margin = 12, right = 285, bottom = 192;
  const widths = autoWidths(t, right - margin);
  let y = 0;
  const row = (cells: string[], bold: boolean) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    const lines = cells.map((c, i) => doc.splitTextToSize(c || "—", widths[i]! - 1.5) as string[]);
    const h = Math.max(6, ...lines.map((l) => l.length * 3 + 2.4));
    return { lines, h };
  };
  const draw = (r: { lines: string[][]; h: number }) => {
    let x = margin;
    r.lines.forEach((l, i) => { doc.text(l, x + 0.8, y + 3.4); x += widths[i]!; });
    y += r.h;
  };
  const pageHead = (first: boolean) => {
    if (logo) { const im = doc.getImageProperties(logo); doc.addImage(logo, "PNG", margin, 8, 22, 22 * im.height / im.width); }
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(t.title, 40, 14);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    y = 19;
    if (first) for (const s of t.subtitle) { const l = doc.splitTextToSize(s, right - 40) as string[]; doc.text(l, 40, y); y += l.length * 3.6; }
    y = Math.max(y + 2, 30);
    doc.setFontSize(7);
    draw(row(t.head, true));
    doc.setLineWidth(0.25); doc.line(margin, y, right, y);
  };
  pageHead(true);
  for (const b of t.body) {
    const r = row(b, false);
    if (y + r.h > bottom) { doc.addPage(); pageHead(false); }
    draw(r);
    doc.setDrawColor(200); doc.line(margin, y, right, y); doc.setDrawColor(0);
  }
  if (t.foot) {
    const r = row(t.foot, true);
    if (y + r.h > bottom) { doc.addPage(); pageHead(false); }
    draw(r);
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5);
    doc.text(`emitido em ${new Date().toLocaleString("pt-BR")}`, margin, 204);
    doc.text(`Página ${i} de ${pages}`, right, 204, { align: "right" });
  }
  doc.save(filename);
}

export async function exportTableXlsx(t: TableExport, filename: string, sheet = "Recomendação") {
  const XLSX = await import("xlsx");
  const aoa = [[t.title], ...t.subtitle.map((s) => [s]), [], t.head, ...t.body, ...(t.foot ? [t.foot] : [])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = autoWidths(t, t.head.length * 16).map((w) => ({ wch: Math.round(w) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, filename);
}
