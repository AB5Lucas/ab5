import { docStatus } from "./doc-status";

export type PendingDocument = {
  id: string;
  kind: "aso" | "integracao" | "treinamento";
  collaboratorId: string;
  clientId: string | null;
  trainingId: string | null;
  person: string;
  work: string;
  label: string;
  expires: string | null;
  documentation?: boolean;
};
export type DocumentAppointment = {
  collaborator_id: string;
  client_id: string | null;
  training_id: string | null;
  type: string;
  status: string;
};

/** Only expired or near-expiry documents, until an appointment exists for that exact document. */
export function pendingDocuments(documents: PendingDocument[], appointments: DocumentAppointment[], today: string) {
  return documents.filter((document) => {
    if (document.documentation) return false; // já em "Documentação": fora das notificações
    if (docStatus(document.expires, today) === "valid") return false;
    return !appointments.some((appointment) => {
      if (appointment.status !== "agendado" && appointment.status !== "realizado") return false;
      if (appointment.collaborator_id !== document.collaboratorId) return false;
      const kind = appointment.type.toLowerCase();
      if (document.kind === "aso") return kind.includes("aso");
      if (document.kind === "integracao") return kind.startsWith("integ") && appointment.client_id === document.clientId;
      return kind.startsWith("trein") && appointment.training_id === document.trainingId;
    });
  }).sort((a, b) => (a.expires ?? "").localeCompare(b.expires ?? "") || a.person.localeCompare(b.person, "pt-BR"));
}