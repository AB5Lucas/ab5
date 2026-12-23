import { createFileRoute } from "@tanstack/react-router";
import { AlmRequestDetail } from "@/components/almoxarifado/request-detail";
import { AlmRequestList } from "@/components/almoxarifado/request-list";

export const Route = createFileRoute("/_authenticated/almoxarifado/requisicoes")({
  validateSearch: (s: Record<string, unknown>) => ({ req: typeof s["req"] === "string" ? (s["req"] as string) : undefined }),
  head: () => ({ meta: [{ title: "Requisições do Almoxarifado | AB5 Hub" }, { name: "description", content: "Suas requisições de materiais ao almoxarifado no AB5 Hub." }] }),
  component: Page,
});

/** Requisições: a tela de quem pede (as Solicitações do almoxarifado). Quem atende usa a aba Almoxarife. */
function Page() {
  const { req } = Route.useSearch(); const nav = Route.useNavigate();
  if (req) return <AlmRequestDetail key={req} id={req} mode="requisitante" onClose={() => nav({ search: { req: undefined } })} />;
  return <AlmRequestList mode="requisitante" onOpen={(id) => nav({ search: { req: id } })} />;
}
