import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { HourDetail } from "@/lib/payroll-extrato";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: number, d = 1) => v.toLocaleString("pt-BR", { maximumFractionDigits: d });
const pct = (v: number) => `${num(v * 100, 2)}%`;
type Row = { ym: string; cargo: string | null; salary: number; work_cost: number; paid_eq_hours: number; hourly_cost: number | null; detail: HourDetail | null };

/** O que entra no valor da hora de uma pessoa, por folha (payroll_hour_detail: administradores e coordenadores). */
export function HourCostDialog({ id, name, yms, onClose }: { id: string; name: string; yms: string[]; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["payroll-people", "hour", id, yms.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("payroll_hour_detail" as never, { p_collaborator: id, p_yms: yms } as never);
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
  const label = (ym: string) => `${ym.slice(5)}/${ym.slice(0, 4)}`;
  const rows = q.data ?? [];
  const missing = q.data ? yms.filter((ym) => !rows.some((r) => r.ym === ym)) : [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Valor da hora: {name}</DialogTitle></DialogHeader>
        <div className="max-h-[70vh] space-y-6 overflow-auto text-sm">
          {q.isLoading && <p className="text-muted-foreground">Carregando…</p>}
          {q.error && <p className="text-destructive">{(q.error as Error).message}</p>}
          {rows.map((r) => <Month key={r.ym} r={r} title={`Folha de ${label(r.ym)}`} />)}
          {missing.length > 0 && <p className="text-muted-foreground">{missing.map(label).join(", ")}: sem folha lida para esta pessoa. A hora é provisória, pela média dos últimos extratos lidos corrigida pelo valor hora atual.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Month({ r, title }: { r: Row; title: string }) {
  const d = r.detail;
  if (!d) return <p className="text-muted-foreground">{title}: aguardando a releitura do extrato (abra Remuneração, Comparativo).</p>;
  const eq = Number(r.paid_eq_hours), p = d.pay;
  const items: [string, number][] = [
    ["Horas normais", p.normal], ["DSR e feriados", p.dsr], ["Horas extras e reflexo no DSR", p.extra], ["Adicional noturno", p.noturno],
    ["Periculosidade, inter e intrajornada", p.adicional], ["Comissões", p.comissao], ["Outras verbas", p.outros], ["Faltas descontadas", -p.faltas],
    [d.decimoReal ? "13º (valor pago no ano, por mês)" : "13º (1/11 por mês trabalhado)", d.decimo], ["Férias com 1/3, diluídas no ano", d.ferias],
    [`INSS da empresa, RAT e terceiros (${pct(d.inssRate)})`, d.inss], ["FGTS (8%)", d.fgts], [`Rescisões da empresa, diluídas (${pct(d.rescRate)})`, d.rescisao],
  ];
  const h = d.hours;
  // Horista: o salário do extrato já é por hora; mensalista: salário ÷ 220.
  const sal = Number(r.salary) || 0, wage = sal > 0 && sal < 400 ? sal : sal / 220;
  return (
    <section>
      <h3 className="mb-1 font-medium">{title}</h3>
      {/* 30/12: o salário-hora do holerite à vista; "Horas normais ÷ horas equivalentes" era lido como o valor da hora. */}
      {wage > 0 && <p className="mb-2 text-muted-foreground">Salário-hora no holerite: <b className="font-medium text-foreground">{brl(wage)}</b>. Com encargos, 13º, férias e extras, cada hora de serviço custa <b className="font-medium text-foreground">{r.hourly_cost ? brl(Number(r.hourly_cost)) : "—"}</b>.</p>}
      <table className="w-full tabular-nums">
        <thead><tr className="border-b text-muted-foreground"><th className="py-1 text-left font-normal">O que entra</th><th className="text-right font-normal">No mês</th><th className="text-right font-normal" title="Cada verba dividida pelas horas equivalentes do mês. Não é o salário-hora.">Parte na hora</th></tr></thead>
        <tbody>
          {items.filter(([, v]) => Math.abs(v) >= 0.005).map(([l, v]) => <tr key={l} className="border-b border-border/40"><td className="py-1">{l}</td><td className="text-right">{brl(v)}</td><td className="text-right">{eq > 0 ? brl(v / eq) : "—"}</td></tr>)}
          <tr className="font-medium"><td className="py-1.5">Custo da hora</td><td className="text-right">{brl(Number(r.work_cost))}</td><td className="text-right">{r.hourly_cost ? brl(Number(r.hourly_cost)) : "—"}</td></tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        Dividido por {num(eq)} horas equivalentes: jornada de {num(h.jornada)} h no ciclo de 26 a 25{h.faltas ? ` menos ${num(h.faltas)} h de faltas` : ""}{h.extra ? `, extras ${num(h.extra)} h (já com 60% e 100%)` : ""}{h.noturno ? `, noturno ${num(h.noturno)} h` : ""}. Na obra, a hora extra custa 1,6 ou 2 vezes esse valor, por isso a média do serviço pode ser maior. Na coluna "Parte na hora", cada verba está dividida por essas horas equivalentes; não é o salário-hora. Na tabela de mão de obra do serviço, o valor hora é o custo ÷ as horas do período e junta as folhas de todos os meses vistos; mês sem folha lida usa hora provisória.
      </p>
    </section>
  );
}
