import { AlertCircle } from "lucide-react";

export function AlmoxarifadoAvailability() {
  return <div role="alert" className="flex items-start gap-3 rounded-md border border-border bg-muted p-4 text-sm">
    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
    <div><p className="font-medium">Almoxarifado aguardando ativação</p><p className="mt-1 text-muted-foreground">Um erro no histórico do sistema impediu a criação dos registros. O salvamento de responsáveis e requisições ainda não está disponível.</p></div>
  </div>;
}