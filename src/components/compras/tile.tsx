/** Quadro de número usado no Emergencial e no Comprador. */
export function Tile({ label, value, sub, hot, tone }: { label: string; value: string | number; sub: string; hot?: boolean; /** Cor do número (no lugar do vermelho de `hot`). */ tone?: string | undefined }) {
  return (
    <div className="panel h-full p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-3xl font-medium ${tone ?? (hot ? "text-destructive" : "")}`}>{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
