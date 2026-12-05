import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import ab5Logo from "@/assets/ab5-logo.png.asset.json";
import { FACE_MATCH_MAX } from "@/lib/epi-delivery";

export const verifyUrl = (code: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/epi/v/${code}`;

const dt = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
const d = (iso: string | null | undefined) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—";

async function logoData(): Promise<string | null> {
  try {
    const blob = await (await fetch(ab5Logo.url)).blob();
    return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  } catch { return null; }
}

export type PdfDelivery = {
  number: string; kind: string; reason: string; notes: string | null; status: string; signed_at: string | null; mode: string;
  warehouse: string | null; operator: string | null; client: string | null; work: string | null;
  collaborator: { full_name: string; cpf: string | null; registration_number: string | null };
  items: { name: string; unit: string; quantity: number; ca_number: string | null; ca_valid_until: string | null; next_replacement: string | null }[];
  doc_hash: string | null; verify_code: string | null; tsa: { url: string; gen_time: string | null } | null;
  ip: string | null; geo: { lat: number; lon: number } | null; face_distance: number | null; liveness: { challenges?: string[] } | null;
  signature?: string | null; selfie?: string | null; consentHash?: string | null;
};

function header(doc: jsPDF, logo: string | null, title: string, sub: string) {
  if (logo) { const im = doc.getImageProperties(logo); doc.addImage(logo, "PNG", 12, 8, 22, 22 * im.height / im.width); }
  doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(title, 40, 14);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.text(sub, 40, 19.5);
}

/** Comprovante de uma entrega/devolução, com evidências e QR Code de conferência. */
export async function deliveryPdf(x: PdfDelivery) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await logoData();
  header(doc, logo, x.kind === "entrega" ? "Comprovante de entrega de EPI" : "Comprovante de devolução de EPI", `AB5 Indústria e Comércio Ltda. · Nº ${x.number}`);
  let y = 32;
  const kv = (k: string, v: string, x0 = 12) => { doc.setFont("helvetica", "bold"); doc.text(`${k}:`, x0, y); doc.setFont("helvetica", "normal"); doc.text(v, x0 + doc.getTextWidth(`${k}: `), y); };
  doc.setFontSize(9);
  kv("Colaborador", x.collaborator.full_name); y += 5;
  kv("CPF", x.collaborator.cpf ?? "—"); kv("Matrícula", x.collaborator.registration_number ?? "—", 80); y += 5;
  kv("Data/hora", dt(x.signed_at)); kv("Almoxarifado", x.warehouse ?? "—", 80); y += 5;
  kv("Cliente", x.client ?? "—"); kv("Serviço", x.work ?? "—", 80); y += 5;
  kv("Motivo", x.reason); kv("Responsável", x.operator ?? "—", 80); y += 5;
  if (x.notes) { kv("Observações", x.notes); y += 5; }
  y += 2;
  const cols = [{ t: "Item", w: 78 }, { t: "Qtd.", w: 14 }, { t: "Un.", w: 12 }, { t: "CA", w: 22 }, { t: "Validade CA", w: 24 }, { t: "Próxima troca", w: 36 }];
  doc.setFillColor(235, 235, 235); doc.rect(12, y - 4, 186, 6, "F"); doc.setFont("helvetica", "bold"); doc.setFontSize(8);
  let cx = 13; for (const c of cols) { doc.text(c.t, cx, y); cx += c.w; }
  y += 5; doc.setFont("helvetica", "normal");
  for (const i of x.items) {
    const name = doc.splitTextToSize(i.name, cols[0]!.w - 2) as string[];
    const vals = [name, String(i.quantity).replace(".", ","), i.unit, i.ca_number ?? "—", d(i.ca_valid_until), d(i.next_replacement)];
    cx = 13; vals.forEach((v, k) => { doc.text(v as any, cx, y); cx += cols[k]!.w; });
    y += Math.max(5, name.length * 3.6 + 1.5); doc.setDrawColor(220); doc.line(12, y - 3.5, 198, y - 3.5); doc.setDrawColor(0);
  }
  y += 3; doc.setFontSize(8.5);
  const decl = x.kind === "entrega"
    ? "Declaro que recebi gratuitamente os EPIs acima, em perfeito estado, e que fui orientado(a) sobre o uso correto, a guarda e a conservação, comprometendo-me a usá-los conforme a NR-6."
    : "Declaro que devolvi os EPIs acima ao almoxarifado da AB5.";
  const dl = doc.splitTextToSize(decl, 186) as string[]; doc.text(dl, 12, y); y += dl.length * 4 + 4;
  if (x.signature) { doc.addImage(x.signature, "PNG", 12, y, 60, 20); }
  if (x.selfie) { doc.addImage(x.selfie, "JPEG", 80, y, 26, 20); }
  doc.line(12, y + 21, 72, y + 21); doc.setFontSize(7.5); doc.text("Assinatura eletrônica do colaborador", 12, y + 24.5);
  if (x.selfie) doc.text("Foto da prova de vida", 80, y + 24.5);
  if (x.verify_code) {
    const qr = await QRCode.toDataURL(verifyUrl(x.verify_code), { margin: 0, width: 220 });
    doc.addImage(qr, "PNG", 168, y, 30, 30); doc.text("Confira este documento", 165, y + 33.5); doc.text(`Código ${x.verify_code}`, 168, y + 37);
  }
  y += 42;
  doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.text("Evidências da assinatura eletrônica", 12, y); y += 4.5;
  doc.setFont("courier", "normal"); doc.setFontSize(7.2);
  const ev = [
    `Situação: ${x.status.toUpperCase()}   Modo: ${x.mode === "link" ? "celular do colaborador (link)" : "presencial no almoxarifado"}`,
    `Prova de vida: ${(x.liveness?.challenges ?? []).join(", ") || "—"}   Distância facial ao cadastro: ${x.face_distance ?? "—"} (aceito até ${String(FACE_MATCH_MAX).replace(".", ",")})`,
    `SHA-256 do documento: ${x.doc_hash ?? "—"}`,
    `Carimbo de tempo (RFC 3161): ${x.tsa ? `${dt(x.tsa.gen_time)} · ${x.tsa.url}` : "pendente"}`,
    `IP: ${x.ip ?? "—"}   Localização: ${x.geo ? `${x.geo.lat.toFixed(5)}, ${x.geo.lon.toFixed(5)}` : "não informada"}`,
    ...(x.consentHash ? [`Termo de adesão (SHA-256): ${x.consentHash}`] : []),
    ...(x.verify_code ? [`Conferência: ${verifyUrl(x.verify_code)}`] : []),
  ];
  for (const l of ev) { const ls = doc.splitTextToSize(l, 186) as string[]; doc.text(ls, 12, y); y += ls.length * 3.4; }
  doc.setFont("helvetica", "normal"); doc.setFontSize(6.8); doc.setTextColor(110);
  doc.text(doc.splitTextToSize("Registro eletrônico de fornecimento de EPI (NR-6), assinado eletronicamente com prova de vida e reconhecimento facial nos termos do termo de adesão (MP 2.200-2/2001, art. 10, § 2º). A integridade pode ser conferida pelo QR Code ou pelo código acima.", 186) as string[], 12, 287);
  doc.save(`${x.number}.pdf`);
}

export type FichaRow = { signed_at: string; number: string; kind: string; reason: string; place: string; name: string; quantity: number; unit: string; ca_number: string | null; next_replacement: string | null; verify_code: string | null };

/** Ficha de EPI do colaborador (todas as entregas e devoluções assinadas). */
export async function fichaPdf(p: { collaborator: { full_name: string; cpf: string | null; registration_number: string | null; position?: string | null }; consent: { signed_at: string; doc_hash: string; verify_code: string } | null; rows: FichaRow[] }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const logo = await logoData();
  const draw = () => {
    header(doc, logo, "Ficha de controle de EPI (NR-6)", "AB5 Indústria e Comércio Ltda. · registro eletrônico");
    doc.setFontSize(9);
    doc.text(`Colaborador: ${p.collaborator.full_name}    CPF: ${p.collaborator.cpf ?? "—"}    Matrícula: ${p.collaborator.registration_number ?? "—"}${p.collaborator.position ? `    Função: ${p.collaborator.position}` : ""}`, 12, 32);
    doc.setFontSize(7.5);
    doc.text(p.consent ? `Termo de adesão à assinatura eletrônica assinado em ${dt(p.consent.signed_at)} · código ${p.consent.verify_code} · SHA-256 ${p.consent.doc_hash}` : "Sem termo de adesão à assinatura eletrônica.", 12, 37);
  };
  const cols = [{ t: "Data", w: 30 }, { t: "Nº", w: 22 }, { t: "Tipo", w: 20 }, { t: "Motivo", w: 28 }, { t: "Cliente / serviço", w: 40 }, { t: "EPI", w: 60 }, { t: "Qtd.", w: 14 }, { t: "CA", w: 20 }, { t: "Próx. troca", w: 22 }, { t: "Código", w: 19 }];
  let y = 0;
  const head = () => { draw(); y = 44; doc.setFillColor(235, 235, 235); doc.rect(12, y - 4, 273, 6, "F"); doc.setFont("helvetica", "bold"); doc.setFontSize(8); let cx = 13; for (const c of cols) { doc.text(c.t, cx, y); cx += c.w; } y += 5.5; doc.setFont("helvetica", "normal"); };
  head();
  for (const r of p.rows) {
    const name = doc.splitTextToSize(r.name, cols[5]!.w - 2) as string[];
    const place = doc.splitTextToSize(r.place, cols[4]!.w - 2) as string[];
    const h = Math.max(5, Math.max(name.length, place.length) * 3.6 + 1.5);
    if (y + h > 196) { doc.addPage(); head(); }
    const vals = [dt(r.signed_at), r.number, r.kind === "entrega" ? "Entrega" : "Devolução", r.reason, place, name, `${String(r.quantity).replace(".", ",")} ${r.unit}`, r.ca_number ?? "—", d(r.next_replacement), r.verify_code ?? "—"];
    let cx = 13; doc.setFontSize(7.8); vals.forEach((v, k) => { doc.text(v as any, cx, y); cx += cols[k]!.w; });
    y += h; doc.setDrawColor(220); doc.line(12, y - 3.5, 285, y - 3.5); doc.setDrawColor(0);
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(6.8); doc.setTextColor(110);
    doc.text(`Cada linha foi assinada eletronicamente pelo colaborador (prova de vida + reconhecimento facial + assinatura desenhada). Confira em ${verifyUrl("")}<código>.   Página ${i} de ${pages} · emitida em ${dt(new Date().toISOString())}`, 12, 203);
    doc.setTextColor(0);
  }
  doc.save(`Ficha EPI - ${p.collaborator.full_name}.pdf`);
}
