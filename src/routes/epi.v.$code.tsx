import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { epiVerify } from "@/lib/epi-delivery.functions";

export const Route = createFileRoute("/epi/v/$code")({
  ssr: false,
  head: () => ({ meta: [{ title: "Conferência de comprovante de EPI | AB5" }, { name: "description", content: "Conferência de integridade de registro eletrônico de EPI." }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

const dt = (s: string | null) => s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
const d = (s: string | null) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—";

function Page() {
  const { code } = Route.useParams();
  const fn = useServerFn(epiVerify);
  const q = useQuery({ queryKey: ["epi-verify", code], retry: false, queryFn: () => fn({ data: { code } }) });
  const r = q.data;
  const ok = r?.found && r.hashOk && r.status !== "cancelada";
  return <main className="mx-auto min-h-dvh max-w-xl space-y-4 p-4">
    <h1 className="font-display text-lg font-semibold">AB5 · Conferência de registro de EPI</h1>
    {q.isLoading ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
      : q.error ? <p className="rounded-md border p-4 text-sm">{(q.error as Error).message}</p>
      : !r?.found ? <p className="rounded-md border p-4 text-sm">Nenhum registro com o código <b>{code}</b>.</p>
      : <>
        <div className={`flex items-start gap-3 rounded-md border p-4 ${ok ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40" : "border-destructive/40 bg-destructive/5"}`}>
          {ok ? <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-600" /> : <ShieldAlert className="h-6 w-6 shrink-0 text-destructive" />}
          <div className="text-sm"><p className="font-medium">{ok ? "Registro íntegro: o conteúdo não foi alterado desde a assinatura." : r.hashOk ? `Registro ${r.status}.` : "Atenção: o conteúdo não confere com o código de integridade."}</p>
            <p className="text-muted-foreground">{r.title}{r.number ? ` · ${r.number}` : ""}</p></div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Colaborador</dt><dd>{r.name} · CPF {r.cpf}</dd>
          <dt className="text-muted-foreground">Assinado em</dt><dd>{dt(r.signed_at)}</dd>
          {r.client && <><dt className="text-muted-foreground">Cliente</dt><dd>{r.client}{r.work ? ` · ${r.work}` : ""}</dd></>}
          {r.reason && <><dt className="text-muted-foreground">Motivo</dt><dd>{r.reason}</dd></>}
          <dt className="text-muted-foreground">Modo</dt><dd>{r.mode === "link" ? "Celular do colaborador" : "Presencial no almoxarifado"}</dd>
          <dt className="text-muted-foreground">Prova de vida</dt><dd>{r.liveness.join(", ") || "—"}{r.faceDistance != null ? ` · distância facial ${r.faceDistance}` : ""}</dd>
          <dt className="text-muted-foreground">Carimbo de tempo</dt><dd>{r.tsa ? `${dt(r.tsa.gen_time)} (${r.tsa.ok ? "confere" : "não confere"}) · ${r.tsa.url}` : "pendente"}</dd>
        </dl>
        {r.items.length > 0 && <table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1">Item</th><th>Qtd.</th><th>CA</th><th>Próx. troca</th></tr></thead>
          <tbody>{r.items.map((i, k) => <tr key={k} className="border-t"><td className="py-1">{i.nome}</td><td>{i.quantidade} {i.unidade}</td><td>{i.ca ?? "—"}</td><td>{d(i.proxima_troca)}</td></tr>)}</tbody></table>}
        <p className="break-all rounded-md bg-muted/40 p-2 font-mono text-[11px]">SHA-256: {r.hash}</p>
        <p className="text-xs text-muted-foreground">Dados pessoais exibidos de forma parcial (LGPD). O registro completo, com as evidências da assinatura, fica guardado pela AB5 e pode ser apresentado em perícia.</p>
      </>}
  </main>;
}
