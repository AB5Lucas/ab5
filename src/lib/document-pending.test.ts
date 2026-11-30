import { describe, expect, it } from "vitest";
import { pendingDocuments, type PendingDocument, type DocumentAppointment } from "./document-pending";

const document: PendingDocument = { id: "integration", kind: "integracao", collaboratorId: "person", clientId: "client", trainingId: null, person: "Neilson De Sousa", work: "Base Calderaria", label: "Integração", expires: "2026-11-29" };
const appointment: DocumentAppointment = { collaborator_id: "person", client_id: "client", training_id: null, type: "integracao", status: "agendado" };
describe("pendingDocuments", () => {
  it("keeps expired integration visible until scheduled", () => {
    expect(pendingDocuments([document], [], "2026-11-30").map((row) => row.id)).toEqual(["integration"]);
    expect(pendingDocuments([document], [appointment], "2026-11-30")).toEqual([]);
  });
  it("does not hide integration scheduled for another client", () => {
    expect(pendingDocuments([document], [{ ...appointment, client_id: "other" }], "2026-11-30")).toHaveLength(1);
  });
  it("cancelled appointments do not remove pending documents", () => {
    expect(pendingDocuments([document], [{ ...appointment, status: "cancelado" }], "2026-11-30")).toHaveLength(1);
  });
  it("hides documents with status Documentação even when expired", () => {
    expect(pendingDocuments([{ ...document, documentation: true }], [], "2026-11-30")).toEqual([]);
  });
  it("ignores documentation flag when the document is not near expiry", () => {
    expect(pendingDocuments([{ ...document, expires: "2027-06-30", documentation: true }], [], "2026-11-30")).toEqual([]);
  });
  it("includes near-expiry documents but excludes documents outside the warning window", () => {
    expect(pendingDocuments([{ ...document, expires: "2026-12-30" }], [], "2026-11-30")).toHaveLength(1);
    expect(pendingDocuments([{ ...document, expires: "2026-12-31" }], [], "2026-11-30")).toEqual([]);
  });
  it("only hides the matching training", () => {
    const training = { ...document, kind: "treinamento" as const, trainingId: "NR35" };
    expect(pendingDocuments([training], [{ ...appointment, type: "treinamento", training_id: "NR33" }], "2026-11-30")).toHaveLength(1);
    expect(pendingDocuments([training], [{ ...appointment, type: "treinamento", training_id: "NR35" }], "2026-11-30")).toEqual([]);
  });
});