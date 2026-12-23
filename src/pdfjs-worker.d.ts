// O pdfjs não publica tipos para o worker; a leitura das FRs da Suzano o carrega no próprio processo.
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}
