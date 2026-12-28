/** Parte do navegador dos relatórios de obra: baixa as fotos reais do RDO, reduz para caber no WhatsApp e monta o PDF. */
import { supabase } from "@/integrations/supabase/client";
import ab5Logo from "@/assets/ab5-logo.png.asset.json";
import { buildReportDoc, type PhotoPick, type ReportData, type ReportText } from "./work-report";
import type { ReportPhoto } from "./rdo-report-pdf";
import type { RdoPdfFile } from "./rdo-download";

const MAX = 1400;

export type LoadedPhoto = PhotoPick & { data: string; w: number; h: number };

async function loadPhoto(p: PhotoPick): Promise<LoadedPhoto | null> {
  const { data } = await supabase.storage.from("rdo-media").download(p.path);
  if (!data) return null;
  try {
    const bmp = await createImageBitmap(data, { imageOrientation: "from-image" });
    const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return { ...p, data: c.toDataURL("image/jpeg", 0.8), w: c.width, h: c.height };
  } catch { return null; }
}

/** Baixa 4 por vez, para não pesar no celular. */
export async function loadPhotos(picks: PhotoPick[]): Promise<LoadedPhoto[]> {
  const out: LoadedPhoto[] = [];
  for (let i = 0; i < picks.length; i += 4) out.push(...(await Promise.all(picks.slice(i, i + 4).map(loadPhoto))).filter((x): x is LoadedPhoto => !!x));
  return out;
}

async function logoData(): Promise<string | null> {
  try {
    const blob = await (await fetch(ab5Logo.url)).blob();
    return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(blob); });
  } catch { return null; }
}

export async function workReportFile(data: ReportData, text: ReportText, photos: ReportPhoto[]): Promise<RdoPdfFile> {
  const { buildReportPdf } = await import("./rdo-report-pdf");
  const doc = buildReportPdf(buildReportDoc(data, text, photos, await logoData()));
  const name = [data.kind === "semanal" ? "Relatorio_semanal" : "Relatorio_entrega", data.client, data.services.length === 1 ? data.services[0] : null, data.to]
    .filter(Boolean).join("_").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "_");
  return { blob: doc.output("blob"), filename: `${name}.pdf` };
}
