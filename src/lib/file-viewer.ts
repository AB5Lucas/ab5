/**
 * Mostra um arquivo numa janela dentro do sistema, sem abrir o endereço do armazenamento em outra aba
 * (o Edge bloqueia *.lovable.cloud em nova aba — ERR_BLOCKED_BY_CLIENT — e o leitor de PDF em quadros).
 * PDF: páginas desenhadas como imagens (pdfjs, como openPdf dos certificados); imagem: na tela; demais (Excel, CSV…): baixa.
 */
export async function showFileInApp(blob: Blob, name: string) {
  const isPdf = blob.type === "application/pdf" || /\.pdf$/i.test(name);
  const isImage = blob.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name);
  const url = URL.createObjectURL(blob);
  const download = () => { const a = document.createElement("a"); a.href = url; a.download = name; a.click(); };
  if (!isPdf && !isImage) { download(); setTimeout(() => URL.revokeObjectURL(url), 60_000); return; }

  const overlay = document.createElement("div");
  // pointer-events:auto: também funciona aberto de dentro de um diálogo (que desliga os cliques no resto da página).
  overlay.style.cssText = "position:fixed;inset:0;z-index:9999;pointer-events:auto;background:rgba(0,0,0,.7);display:flex;flex-direction:column;padding:16px;gap:8px";
  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;align-items:center;justify-content:flex-end;gap:8px";
  const title = document.createElement("span");
  title.textContent = name;
  title.style.cssText = "margin-right:auto;color:#fff;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  const mkBtn = (label: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = "background:#fff;color:#111;border-radius:6px;padding:6px 14px;font-size:14px;font-weight:500;cursor:pointer";
    return b;
  };
  const dl = mkBtn("Baixar");
  dl.onclick = download;
  const close = mkBtn("Fechar");
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.click(); };
  close.onclick = () => { overlay.remove(); document.removeEventListener("keydown", onKey); URL.revokeObjectURL(url); };
  document.addEventListener("keydown", onKey);
  bar.append(title, dl, close);
  const pages = document.createElement("div");
  pages.style.cssText = "flex:1;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:12px;color:#fff";
  overlay.append(bar, pages);
  document.body.appendChild(overlay);

  if (isImage) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = name;
    img.style.cssText = "max-width:100%;height:auto;background:#fff;border-radius:4px;box-shadow:0 2px 12px rgba(0,0,0,.4)";
    pages.appendChild(img);
    return;
  }
  pages.textContent = "Carregando…";
  try {
    const pdfjs = await import("pdfjs-dist");
    const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    pages.textContent = "";
    const width = Math.min(pages.clientWidth - 16, 1100);
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = (width / base.width) * (window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = vp.width;
      canvas.height = vp.height;
      canvas.style.cssText = `width:${width}px;background:#fff;border-radius:4px;box-shadow:0 2px 12px rgba(0,0,0,.4)`;
      pages.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
    }
  } catch (e) {
    pages.textContent = "Não foi possível mostrar a pré-visualização. Use o botão Baixar.";
    console.error(e);
  }
}
