import { createFileRoute } from "@tanstack/react-router";
import { AlmRequestDetail } from "@/components/almoxarifado/request-detail";
import { AlmRequestList } from "@/components/almoxarifado/request-list";

export const Route = createFileRoute("/_authenticated/almoxarifado/almoxarife")({
  validateSearch: (s: Record<string, unknown>) => ({ req: typeof s["req"] === "string" ? (s["req"] as string) : undefined }),
  head: () => ({ meta: [{ title: "Almoxarife | AB5 Hub" }, { name: "description", content: "Requisições recebidas pelos almoxarifados, para o almoxarife atender." }] }),
  component: Page,
});

/** Almoxarife: a lista de trabalho de quem atende (o Comprador do almoxarifado). */
function Page() {
  const { req } = Route.useSearch(); const nav = Route.useNavigate();
  if (req) return <AlmRequestDetail key={req} id={req} mode="almoxarife" onClose={() => nav({ search: { req: undefined } })} />;
  return <AlmRequestList mode="almoxarife" onOpen={(id) => nav({ search: { req: id } })} />;
}
