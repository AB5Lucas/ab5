import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Gráfico da página Resultados (modelo novo, monocromático como os dashboards), em arquivo próprio para o recharts ser
 * carregado sob demanda (React.lazy). O modelo anterior tem o seu em components/resultado-classic.
 */
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brlK = (v: number) => Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil` : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

/** Andamento Mensal: custos (MO, transporte, materiais) empilhados por mês e o faturamento do mês como linha. */
export function MonthBarsChart({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
        <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} />
        <YAxis fontSize={11} tickFormatter={(v: number) => brlK(v)} width={56} tickLine={false} axisLine={false} />
        <Tooltip
          cursor={{ fill: "var(--color-muted)", opacity: 0.5 }}
          content={({ active, payload, label }: any) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload;
            const cost = Number(p.mo ?? 0) + Number(p.materiais ?? 0) + Number(p.transporte ?? 0);
            if (!cost && !p.faturamento) return null;
            return (
              <div className="rounded-lg border bg-popover px-2.5 py-1.5 text-[11px] text-popover-foreground shadow-md">
                <p className="mb-0.5 font-medium">{label}</p>
                <p className="tabular-nums">Faturamento: {brl(Number(p.faturamento ?? 0))}</p>
                <p className="tabular-nums text-muted-foreground">MO: {brl(Number(p.mo ?? 0))}</p>
                <p className="tabular-nums text-muted-foreground">Transporte: {brl(Number(p.transporte ?? 0))}</p>
                <p className="tabular-nums text-muted-foreground">Materiais: {brl(Number(p.materiais ?? 0))}</p>
                <p className="tabular-nums">Custos: {brl(cost)}</p>
              </div>
            );
          }}
        />
        <Bar dataKey="mo" name="MO" stackId="c" fill="var(--color-foreground)" maxBarSize={36} />
        <Bar dataKey="transporte" name="Transporte" stackId="c" fill="var(--color-foreground)" fillOpacity={0.55} maxBarSize={36} />
        <Bar dataKey="materiais" name="Materiais" stackId="c" fill="var(--color-foreground)" fillOpacity={0.25} radius={[4, 4, 0, 0]} maxBarSize={36} />
        <Line dataKey="faturamento" name="Faturamento" type="monotone" stroke="var(--color-muted-foreground)" strokeWidth={2} dot={{ r: 2.5 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
