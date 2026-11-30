import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Lock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlmoxarifadoAvailability } from "@/components/almoxarifado/availability";
import { AlmResponsibleForm } from "@/components/almoxarifado/responsible-form";
import { useCurrentUser } from "@/hooks/use-auth";
import { FIXED_OBSERVERS } from "@/lib/purchase-requests";

export const Route = createFileRoute("/_authenticated/almoxarifado/cadastros")({
  head: () => ({ meta: [{ title: "Cadastros do Almoxarifado | AB5 Hub" }, { name: "description", content: "Responsáveis por almoxarifado e acesso geral no AB5 Hub." }, { property: "og:title", content: "Cadastros do Almoxarifado | AB5 Hub" }, { property: "og:description", content: "Responsáveis, substitutos, clientes vinculados e acesso aos almoxarifados." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Page,
});
function Page() {
  const { user } = useCurrentUser();
  const management = !!user && FIXED_OBSERVERS.includes(user.id);
  const [creating, setCreating] = useState(false);
  return <div className="space-y-4"><PageHeader title="Cadastros do Almoxarifado" /><AlmoxarifadoAvailability />
    <Tabs defaultValue="responsaveis"><TabsList><TabsTrigger value="responsaveis">Responsáveis</TabsTrigger></TabsList><TabsContent value="responsaveis" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Almoxarifados</h2><Button onClick={() => setCreating(true)} disabled={!management} title={management ? "Incluir almoxarifado" : "Somente Marcelo Barrella e Vitória Brasilino"}><Plus className="h-4 w-4" />Incluir</Button></div>
      <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Almoxarifado", "Tipo", "Cliente vinculado", "CC padrão", "Titular", "Substituto", "Ativo", "Ações"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={8} className="h-28 text-center text-muted-foreground">Cadastro indisponível até a ativação do Almoxarifado.</TableCell></TableRow></TableBody></Table></div>
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Acesso a todos os almoxarifados</h2><Button variant="outline" disabled title="Aguardando ativação dos registros"><Plus className="h-4 w-4" />Incluir pessoa</Button></div>
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Edição exclusiva de Marcelo Barrella e Vitória Brasilino.</div>
      <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow><TableHead>Usuário</TableHead><TableHead>Nível</TableHead><TableHead>Ações</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell colSpan={3} className="h-24 text-center text-muted-foreground">Consulta indisponível até a ativação do Almoxarifado.</TableCell></TableRow></TableBody></Table></div>
    </TabsContent></Tabs>{creating && <AlmResponsibleForm onClose={() => setCreating(false)} />}
  </div>;
}