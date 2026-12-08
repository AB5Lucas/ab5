import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import type { IntegrationModality } from "@/lib/integration-transport";

/** Pergunta obrigatória ao agendar integração: presencial (já monta o transporte) ou online. */
export function IntegrationModalityField({ value, onChange }: { value: IntegrationModality | ""; onChange: (v: IntegrationModality) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>Presencial ou online? *</Label>
      <div className="flex gap-2">
        {(["presencial", "online"] as const).map((m) => (
          <Button key={m} type="button" size="sm" variant={value === m ? "default" : "outline"} aria-pressed={value === m} onClick={() => onChange(m)}>
            {m === "presencial" ? "Presencial" : "Online"}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {value === "presencial" ? "O transporte é montado sozinho na aba Transporte (carros e motoristas do grupo)."
          : value === "online" ? "Online não precisa de transporte." : "Escolha para continuar."}
      </p>
    </div>
  );
}
