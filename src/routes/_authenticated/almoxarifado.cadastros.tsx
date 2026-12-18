import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Lock, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SearchSelect } from "@/components/search-select";
import { AlmResponsibleForm } from "@/components/almoxarifado/responsible-form";
import { AlmSelect } from "@/components/almoxarifado/fields";
import { almRpc, useAlmCategories, useAlmPerms, useWarehouses } from "@/components/almoxarifado/use-alm";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useClientsList, useScUsers } from "@/components/compras/sc-shared";

export const Route = createFileRoute("/_authenticated/almoxarifado/cadastros")({
  head: () => ({ meta: [{ title: "Cadastros do Almoxarifado | AB5 Hub" }, { name: "description", content: "Responsáveis por almoxarifado e acesso geral no AB5 Hub." }] }),
  component: Page,
});
function Page() {
  const { manager } = useAlmPerms(); const qc = useQueryClient();
  const whs = useWarehouses(); const users = useScUsers(); const clients = useClientsList();
  const [editing, setEditing] = useState<any | null | undefined>(undefined);
  const [adding, setAdding] = useState("");
  const access = useQuery({ queryKey: ["alm-access"], enabled: manager, queryFn: async () => (await supabase.from("alm_access").select("*")).data ?? [] });
  const setAccess = useMutation({ mutationFn: ({ user, level }: { user: string; level: string }) => almRpc("alm_access_set", { _user: user, _level: level }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["alm-access"] }); setAdding(""); }, onError: (e: Error) => toast.error(e.message) });
  const names = new Map((users.data ?? []).map((u) => [u.id, u.full_name || u.email || "—"]));
  const cName = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const levels = { "Visualizar": "view", "Visualizar e editar": "edit" } as const;
  return <div className="space-y-6"><PageHeader title="Cadastros do Almoxarifado" />
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Almoxarifados e responsáveis</h2>
      <Button onClick={() => setEditing(null)} disabled={!manager} title={manager ? "Incluir almoxarifado" : "Somente a gestão (Diretoria, Marcelo Barrella e Vitória Brasilino)"}><Plus className="h-4 w-4" />Incluir</Button></div>
    <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow>{["Almoxarifado", "Tipo", "Cliente vinculado", "CC padrão", "Titular", "Substituto", "Ativo", ""].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{(whs.data ?? []).map((w) => <TableRow key={w.id}><TableCell className="font-medium">{w.name}</TableCell><TableCell>{w.kind === "central" ? "Central" : "Obra"}</TableCell><TableCell>{w.client_id ? cName.get(w.client_id) ?? "—" : "—"}</TableCell>
        <TableCell>{w.cc_code ?? "—"}</TableCell><TableCell>{names.get(w.titular_id) ?? "—"}</TableCell><TableCell>{w.substitute_id ? names.get(w.substitute_id) ?? "—" : "—"}</TableCell><TableCell>{w.active ? "Sim" : "Não"}</TableCell>
        <TableCell>{manager && <Button size="icon" variant="ghost" aria-label={`Editar ${w.name}`} onClick={() => setEditing(w)}><Pencil className="h-4 w-4" /></Button>}</TableCell></TableRow>)}</TableBody></Table></div>
    <div className="space-y-2"><h2 className="font-display text-lg font-semibold">Acesso a todos os almoxarifados</h2>
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Edição exclusiva da gestão. Responsáveis já veem os próprios almoxarifados.</div></div>
    {manager ? <>
      <div className="max-w-sm"><SearchSelect value={adding} onChange={(v) => setAccess.mutate({ user: v, level: "view" })} options={(users.data ?? []).filter((u) => u.active && !(access.data ?? []).some((a) => a.user_id === u.id)).map((u) => ({ value: u.id, label: u.full_name || u.email || "—" }))} placeholder="Incluir pessoa" searchPlaceholder="Digite o nome" /></div>
      <div className="panel overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow><TableHead>Usuário</TableHead><TableHead>Nível</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{(access.data ?? []).length ? (access.data ?? []).map((a) => <TableRow key={a.user_id}><TableCell>{names.get(a.user_id) ?? "—"}</TableCell>
          <TableCell className="w-56"><AlmSelect id={`lvl-${a.user_id}`} value={a.can_edit ? "Visualizar e editar" : "Visualizar"} onChange={(v) => setAccess.mutate({ user: a.user_id, level: levels[v as keyof typeof levels] })} options={Object.keys(levels)} /></TableCell>
          <TableCell><Button size="icon" variant="ghost" aria-label="Remover acesso" onClick={() => setAccess.mutate({ user: a.user_id, level: "" })}><Trash2 className="h-4 w-4" /></Button></TableCell></TableRow>)
          : <TableRow><TableCell colSpan={3} className="h-20 text-center text-muted-foreground">Ninguém com acesso geral.</TableCell></TableRow>}</TableBody></Table></div>
    </> : <p className="text-sm text-muted-foreground">Somente a gestão vê esta lista.</p>}
    <CategoriesSection />
    {editing !== undefined && <AlmResponsibleForm editing={editing} onClose={() => setEditing(undefined)} />}
  </div>;
}

/** Categorias dos itens: a lista suspensa do cadastro de item. Só quem edita o almoxarifado (gestão ou acesso geral de edição) muda. */
function CategoriesSection() {
  const { generalEdit } = useAlmPerms(); const qc = useQueryClient(); const cats = useAlmCategories();
  const [name, setName] = useState("");
  const save = useMutation({ mutationFn: (p: { id: string | null; name: string; active: boolean }) => almRpc("alm_category_save", { _id: p.id, _name: p.name, _active: p.active }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["alm-categories"] }); qc.invalidateQueries({ queryKey: ["alm-items"] }); setName(""); },
    onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["alm-categories"] }); } });
  const list = [...(cats.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return <div className="space-y-2">
    <h2 className="font-display text-lg font-semibold">Categorias dos itens</h2>
    <div className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Aparecem na lista suspensa do cadastro de item. Só quem tem permissão de editar o almoxarifado inclui, renomeia ou desativa. Renomear troca também nos itens.</div>
    {generalEdit && <div className="flex max-w-md gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nova categoria" aria-label="Nova categoria"
      onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) save.mutate({ id: null, name, active: true }); }} />
      <Button disabled={!name.trim() || save.isPending} onClick={() => save.mutate({ id: null, name, active: true })}><Plus className="h-4 w-4" />Incluir</Button></div>}
    <div className="panel max-w-md overflow-x-auto"><Table className="text-xs"><TableHeader><TableRow><TableHead>Categoria</TableHead><TableHead className="w-20">Ativa</TableHead></TableRow></TableHeader>
      <TableBody>{list.length ? list.map((c) => <TableRow key={c.id}>
        <TableCell>{generalEdit ? <Input key={c.name} className="h-8" defaultValue={c.name} aria-label={`Nome da categoria ${c.name}`}
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.name) save.mutate({ id: c.id, name: v, active: c.active }); else e.target.value = c.name; }} /> : c.name}</TableCell>
        <TableCell><Switch checked={c.active} disabled={!generalEdit || save.isPending} aria-label={`Categoria ${c.name} ativa`} onCheckedChange={(v) => save.mutate({ id: c.id, name: c.name, active: v })} /></TableCell>
      </TableRow>) : <TableRow><TableCell colSpan={2} className="h-16 text-center text-muted-foreground">{cats.isLoading ? "Carregando…" : "Nenhuma categoria."}</TableCell></TableRow>}</TableBody></Table></div>
  </div>;
}
