import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlmoxarifadoAvailability } from "@/components/almoxarifado/availability";
import { AlmRequestForm } from "@/components/almoxarifado/request-form";
import { AlmField } from "@/components/almoxarifado/fields";

export const Route = createFileRoute("/_authenticated/almoxarifado/requisicoes")({
  head: () => ({ meta: [{ title: "Requisições do Almoxarifado | AB5 Hub" }, { name: "description", content: "Requisições de materiais por almoxarifado, atendimento e encaminhamento para Compras no AB5 Hub." }, { property: "og:title", content: "Requisições do Almoxarifado | AB5 Hub" }, { property: "og:description", content: "Requisições de materiais, prazos e atendimento por almoxarifado." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Page,
});
function Page() {
  const [creating, setCreating] = useState(false);
  return <div className="space-y-4"><PageHeader title="Requisições" /><AlmoxarifadoAvailability />
    <div className="flex flex-wrap items-end gap-3"><AlmField label="Almoxarifado"><Input disabled placeholder="Aguardando ativação" /></AlmField><AlmField label="Requisitante"><Input disabled placeholder="Todos" /></AlmField><AlmField label="Status"><Input disabled placeholder="Todos" /></AlmField><AlmField label="Prazo"><Input disabled type="date" /></AlmField><Button className="sm:ml-auto" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Nova requisição</Button></div>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Nº da requisição", "Data", "Status", "Requisitante", "Almoxarifado", "Cliente", "Prazo Almoxarifado", "Prazo dos itens", "Controle de prazo"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={9} className="h-32 text-center text-muted-foreground">Consulta indisponível até a ativação do Almoxarifado.</TableCell></TableRow></TableBody></Table></div>
    {creating && <AlmRequestForm onClose={() => setCreating(false)} />}
  </div>;
}