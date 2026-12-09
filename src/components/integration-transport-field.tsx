import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

/** Pergunta obrigatória ao agendar integração: precisa de transporte (já monta na aba Transporte) ou não. */
export function IntegrationTransportField({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>Precisa de transporte? *</Label>
      <div className="flex gap-2">
        {([true, false] as const).map((m) => (
          <Button key={String(m)} type="button" size="sm" variant={value === m ? "default" : "outline"} aria-pressed={value === m} onClick={() => onChange(m)}>
            {m ? "Sim" : "Não"}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {value === true ? "O transporte é montado sozinho na aba Transporte (carros e motoristas do grupo)."
          : value === false ? "Não entra na aba Transporte." : "Escolha para continuar."}
      </p>
    </div>
  );
}
