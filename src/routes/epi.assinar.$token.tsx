import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { epiLinkInfo, epiSignLink } from "@/lib/epi-delivery.functions";
import { SignFlow } from "@/components/epi/sign-flow";

export const Route = createFileRoute("/epi/assinar/$token")({
  ssr: false,
  head: () => ({ meta: [{ title: "Assinatura de EPI | AB5" }, { name: "description", content: "Assinatura eletrônica do recebimento de EPI." }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { token } = Route.useParams();
  const info = useServerFn(epiLinkInfo); const sign = useServerFn(epiSignLink);
  const q = useQuery({ queryKey: ["epi-link", token], retry: false, queryFn: () => info({ data: { token } }) });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ number: string; verify_code: string } | null>(null);

  async function submit(p: { consent: any; capture: any }) {
    setBusy(true);
    try { setDone(await sign({ data: { token, consent: p.consent, capture: p.capture } })); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return <main className="mx-auto min-h-dvh max-w-lg space-y-4 p-4">
    <header className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /><h1 className="font-display text-lg font-semibold">AB5 · Ficha de EPI</h1></header>
    {q.isLoading ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
      : q.error ? <p className="rounded-md border p-4 text-sm">{(q.error as Error).message}</p>
      : done ? <div className="space-y-3 rounded-md border p-4 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <p className="font-medium">Assinatura registrada ({done.number}).</p>
          <p className="text-sm text-muted-foreground">Guarde este link do seu comprovante:</p>
          <Link to="/epi/v/$code" params={{ code: done.verify_code }} className="text-sm font-medium text-primary underline">Ver comprovante {done.verify_code}</Link>
        </div>
      : q.data && <>
        <p className="text-sm">Olá, <b>{q.data.name}</b> (CPF {q.data.cpf}). Confira os itens e assine.</p>
        <SignFlow needsConsent={q.data.needsConsent} termText={q.data.termText ?? ""} kind={q.data.kind as "entrega" | "devolucao"} busy={busy} onSubmit={submit}
          summary={<div className="rounded-md border p-3 text-sm"><p className="font-medium">{q.data.number} · {q.data.reason}</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{q.data.items.map((i: any, k: number) => <li key={k}>{i.quantity} {i.unit} · {i.name}{i.ca_number ? ` · CA ${i.ca_number}` : ""}</li>)}</ul></div>} />
      </>}
  </main>;
}
