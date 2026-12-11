import { createFileRoute, redirect } from "@tanstack/react-router";

// A aba Ferramentas saiu do menu: Manutenção e Perdas ficam em Itens (links antigos vão para lá).
export const Route = createFileRoute("/_authenticated/almoxarifado/ferramentas")({
  validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s["tab"] === "string" ? { tab: s["tab"] } : {}),
  beforeLoad: ({ search }) => { throw redirect({ to: "/almoxarifado/itens", search: { tab: search.tab === "perdas" ? "perdas" : "manutencao" }, replace: true }); },
});
