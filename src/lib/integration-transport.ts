import { supabase } from "@/integrations/supabase/client";

/** Integração presencial (viaja até o cliente) ou online (não precisa de transporte). */
export type IntegrationModality = "presencial" | "online";

export type IntegrationTransportSummary = {
  cars: { plate: string; model: string | null; auto: boolean; driver: string | null; passengers: string[] }[];
  own: string[];
  pending: string[];
};

const first = (n: string | null | undefined) => String(n ?? "").trim().split(/\s+/)[0] || "—";

/**
 * Monta (ou completa) o transporte das integrações presenciais do cliente no dia, na aba Transporte:
 * lugares livres nos carros que já vão para o cliente, depois carros novos com motorista do próprio grupo
 * (o banco faz tudo em plan_integration_transport; o gatilho dos agendamentos também chama). Devolve o resumo.
 */
export async function planIntegrationTransport(date: string, clientId: string): Promise<IntegrationTransportSummary | null> {
  const { data, error } = await supabase.rpc("plan_integration_transport", { _date: date, _client_id: clientId });
  if (error) throw new Error(error.message);
  return (data as unknown as IntegrationTransportSummary) ?? null;
}

/** Texto curto do resumo para o aviso depois de agendar. */
export function integrationTransportText(s: IntegrationTransportSummary | null, clientName: string, dateBr: string) {
  if (!s) return null;
  const cars = s.cars.filter((c) => c.driver || c.passengers.length).map((c) =>
    `${c.plate}${c.model ? ` ${c.model}` : ""}${c.auto ? " (novo)" : ""}: ${first(c.driver)}${c.passengers.length ? ` + ${c.passengers.map(first).join(", ")}` : ""}`);
  const parts = [`Transporte ${clientName} em ${dateBr}`, ...cars];
  if (s.own.length) parts.push(`Por conta (VT): ${s.own.map(first).join(", ")}`);
  return { text: parts.join(" · "), pending: s.pending };
}

/** Depois de agendar/remarcar uma integração presencial: monta o transporte e avisa o que ficou (ou quem ficou sem lugar). */
export async function notifyIntegrationTransport(date: string, clientId: string, clientName: string) {
  const { toast } = await import("sonner");
  try {
    const s = await planIntegrationTransport(date, clientId);
    const r = integrationTransportText(s, clientName, date.split("-").reverse().join("/"));
    if (!r) return;
    if (r.pending.length) {
      toast.warning(`${r.text}. Sem transporte: ${r.pending.join(", ")} — monte na aba Transporte (falta motorista ou carro livre).`, { duration: 15000 });
    } else {
      toast.info(r.text, { duration: 10000 });
    }
  } catch (e) {
    toast.error(`Integração agendada, mas o transporte não foi montado: ${(e as Error).message}`);
  }
}
