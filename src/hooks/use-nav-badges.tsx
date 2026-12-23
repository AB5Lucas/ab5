import { fetchFleetBalanceParts } from "@/lib/fleet-balance-data";
import { useQuery } from "@tanstack/react-query";
import { useAccess } from "@/hooks/use-access";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { addDays, todayISO } from "@/lib/scheduling";
import { useServiceDistribution } from "@/hooks/use-service-distribution";
import { useNextBusinessDayAlerts } from "@/hooks/use-schedule-alerts";
import { useSeenAlerts } from "@/hooks/use-seen-alerts";
import { worstAlertTone } from "@/lib/schedule-alerts";
import { hiringBadge } from "@/lib/hiring-badge";
import { balanceBadgeTone, fleetBalance } from "@/lib/fleet-balance";

/** Aviso do menu: vermelho = exige ação/vencido; laranja = atenção/a vencer; label "!" = alerta de valor. detail = texto do sino e do mouse. */
export type MenuBadge = { count: number; tone: "red" | "orange"; title?: string; label?: string; detail?: string };


/** Contadores discretos do menu lateral: vencidos (vermelho) ou a vencer (laranja) e pendências de sincronização. */
function useBadgeData() {
  // Cada bloco só é lido por quem acessa a página do aviso (antes todos os usuários liam tudo).
  const { canAccess, loading } = useAccess();
  const can = {
    docs: canAccess("/agendamentos") || canAccess("/documentos/agendamentos") || canAccess("/conferencia"),
    purchases: canAccess("/obras/compras"),
    orders: canAccess("/fechamentos/suzano"),
    billing: canAccess("/relatorios/sincronizacao"),
    fleet: canAccess("/frota/notas"),
    scApproval: canAccess("/compras/aprovacao"),
    scOpen: canAccess("/compras/solicitacoes") || canAccess("/compras/comprador"),
    scBuyer: canAccess("/compras/comprador"),
    faApproval: canAccess("/compras/aprovacao-compra"),
    users: canAccess("/admin/usuarios"),
    emergency: canAccess("/compras/emergencial"),
  };
  return useQuery({
    queryKey: ["menu-badges", can],
    enabled: !loading,
    // Atualiza a cada 2 min, ao voltar à janela e logo depois de qualquer gravação (MutationCache em router.tsx).
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    queryFn: async () => {
      const today = todayISO();
      const safe = async <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]);
      const when = <T,>(ok: boolean, f: () => Promise<T[]>) => (ok ? safe(f()) : Promise.resolve([] as T[]));
      type Kind = { expired: number; expiring: number };
      type Counts = { byKind: Record<string, Kind>; conference: Kind; purchases: number; orders: number; billingInd: number; billingSrv: number };
      const zero = { expired: 0, expiring: 0 };
      const empty: Counts = { byKind: { agendamentos: zero, aso: zero, int: zero, trn: zero, epi: zero }, conference: zero, purchases: 0, orders: 0, billingInd: 0, billingSrv: 0 };
      // Contagens de Documentação, Conferência, Compras, Pedidos e Faturamento vêm prontas do banco
      // (menu_badge_counts, com a RLS do usuário); antes o navegador baixava as tabelas inteiras.
      // SCs aguardando a minha validação (gestor ou substituto; a RLS só devolve as que posso ver).
      const uid = (await supabase.auth.getSession()).data.session?.user.id ?? "";
      const [counts, fleetParts, scPend, scOpenRows, pendingUsers, released, emergencyAck] = await Promise.all([
        can.docs || can.purchases || can.orders || can.billing
          ? supabase.rpc("menu_badge_counts" as never, { p_today: today, p_docs: can.docs, p_purchases: can.purchases, p_orders: can.orders, p_billing: can.billing } as never)
            .then((r: { data: unknown; error: unknown }) => (r.error ? empty : (r.data as Counts) ?? empty), () => empty)
          : Promise.resolve(empty),
        when(can.fleet, () => fetchFleetBalanceParts().then((p) => [p])),
        // Validação: só as que estão com a pessoa agora (gestor; o substituto só enquanto o gestor está de férias).
        when(can.scApproval && !!uid, async () => ((await supabase.rpc("purchase_my_pending_validation" as never)).data as { due_date: string | null }[] | null) ?? []),
        // Enviadas e ainda não compradas (em validação ou em Compras); rascunho e canceladas ficam de fora.
        when(can.scOpen, async () => (await supabase.from("purchase_requests").select("due_date, requester_id, stage").in("stage", ["aprovacao", "compras"])
          .not("status", "in", '("COMPRA EFETIVADA","ALMOXARIFADO","CANCELADA","RECUSADA")')).data ?? []),
        // Usuários novos aguardando liberação (bolinha no rodapé do menu).
        when(can.users, async () => (await supabase.from("users_profiles").select("id").eq("pending", true)).data ?? []),
        // Novos Clientes: como a Conferência, pela próxima conferência (hoje = laranja, vencida = vermelho).
        when(can.docs, async () => (await supabase.from("client_onboardings").select("next_check_date").eq("status", "pendente").lte("next_check_date", today)).data ?? []),
        // Emergencial: compras que citam a pessoa como quem autorizou, sem a ciência dela.
        when(can.emergency && !!uid, async () => ((await supabase.from("emergency_purchases" as never).select("id").eq("authorized_user_id", uid).is("ack_at", null)).data as { id: string }[] | null) ?? []),
      ]);
      // Saldo do posto: faturas em aberto + abastecimentos ainda não faturados (mesma conta da aba Abastecimento).
      const fp = fleetParts[0] as { open: number; unbilled: number } | undefined;
      const fleetSaldo = fleetBalance(fp?.open ?? 0, fp?.unbilled ?? 0);
      // Fichas de EPI vencidas/vencendo só sinalizam para Yasmin, Larissa, Daniela e Marcelo Barrella (pedido 15/12).
      const byKind = EPI_ALERT_USERS.has(uid) ? counts.byKind : { ...counts.byKind, epi: zero };
      const vals = Object.values(byKind);
      const expired = vals.reduce((a, v) => a + Number(v.expired), 0);
      const expiring = vals.reduce((a, v) => a + Number(v.expiring), 0);
      const { conference, purchases, orders, billingInd, billingSrv } = counts;
      // Vermelho: alguma com prazo em até 5 dias; laranja: todas com mais de 5 dias.
      const soon = addDays(today, 5);
      const scApproval = { count: scPend.length, urgent: scPend.filter((r: any) => r.due_date <= soon).length };
      const late = (rows: any[]) => rows.filter((r) => r.due_date && r.due_date < today).length;
      // Solicitações: só as do próprio solicitante (enviadas e pendentes), para todos, inclusive admin e comprador.
      const mineRows = scOpenRows.filter((r: any) => r.requester_id === uid);
      const scOpen = { count: mineRows.length, late: late(mineRows) };
      // Comprador: só para quem compra (grupo Compras ou acesso liberado na pessoa), não para quem só enxerga a página (admin/diretoria).
      // Comprador: só quem está no bloco Comprador das Alçadas (não quem só enxerga a página).
      const isBuyer = can.scBuyer && !!uid && await (async () => {
        const { data } = await supabase.from("purchase_alcadas").select("user_id").eq("user_id", uid).eq("alcada", "comprador").maybeSingle();
        return !!data;
      })();
      const buyRows = isBuyer ? scOpenRows.filter((r: any) => r.stage === "compras") : [];
      const scBuy = { count: buyRows.length, late: late(buyRows) };
      // Aprovador: SCs que a pessoa pode aprovar agora (pelas Alçadas) + ciências pendentes (nível Executivo).
      const faApproval = can.faApproval && uid ? await (async () => {
        const { data } = await supabase.rpc("purchase_fa_my_perms" as never);
        const p = (data ?? {}) as { exec?: boolean; decide?: string[]; items_pending?: string[] };
        const ids = [...new Set([...(p.decide ?? []), ...(p.items_pending ?? [])])];
        let ack = 0, urgent = 0;
        if (p.exec) {
          const { count } = await supabase.from("purchase_requests").select("id", { count: "exact", head: true }).eq("fa_ack_needed", true);
          ack = count ?? 0;
        }
        if (ids.length) {
          const { data: rs } = await supabase.from("purchase_requests").select("due_date").in("id", ids);
          const lim = addDays(today, 2);
          urgent = (rs ?? []).filter((r: any) => r.due_date && r.due_date <= lim).length;
        }
        return { count: ids.length, ack, urgent };
      })() : null;
      const onboarding = { expired: released.filter((r: any) => r.next_check_date < today).length, expiring: released.filter((r: any) => r.next_check_date === today).length };
      return { faApproval, emergencyAck: emergencyAck.length, onboarding, pendingUsers: pendingUsers.length, scApproval, scOpen, scBuy, scBuyer: can.scBuyer, fleetSaldo, conference, byKind, expired, expiring, purchases, orders, billing: billingInd + billingSrv, billingInd, billingSrv };
    },
  });
}

/** Quem vê o aviso de Fichas de EPI (users_profiles.id): Yasmin Corrêa, Larissa Fischer, Daniela Faria e Marcelo Barrella Martin. */
const EPI_ALERT_USERS = new Set([
  "e0dd725d-5e41-405a-95e7-e38c891bedec",
  "ee988d88-ac53-4702-9989-e5cac6a0ca80",
  "6481186e-f63b-44e4-bffe-8c6b2a22694f",
  "cfd87887-421e-48f6-871c-a229e8634700",
]);

/** Total de pendências (vencidas + a vencer); vermelho se houver ao menos uma vencida. */
const toBadge = (v?: { expired: number; expiring: number }): MenuBadge | undefined =>
  !v || !(v.expired + v.expiring) ? undefined : { count: v.expired + v.expiring, tone: v.expired ? "red" : "orange" };
const conferenceBadge = (v?: { expired: number; expiring: number }): MenuBadge | undefined =>
  !v ? undefined : v.expired ? { count: v.expired, tone: "red" } : v.expiring ? { count: v.expiring, tone: "orange" } : undefined;

/** Contadores das subabas de Documentação. */
export function useControlBadges() {
  const data = useBadgeData().data;
  const k = data?.byKind;
  return {
    agendamentos: toBadge(k?.["agendamentos"]), asos: toBadge(k?.["aso"]), integracoes: toBadge(k?.["int"]), treinamentos: toBadge(k?.["trn"]), epi: toBadge(k?.["epi"]),
    // Novos Clientes: conferência do dia (laranja) ou vencida (vermelho), como a Conferência.
    "novos-clientes": conferenceBadge(data?.onboarding),
  } as Record<string, MenuBadge | undefined>;
}

export function useMenuBadges() {
  const d = useBadgeData().data;
  const distribution = useServiceDistribution().data;
  const w = useWorkflowBadges().data;
  const out: Record<string, MenuBadge | undefined> = {};
  // "!" na Programação: avisos do próximo dia útil (vermelho = alto impacto, laranja = pequeno impacto).
  const next = useNextBusinessDayAlerts().data;
  const { isSeen } = useSeenAlerts();
  const nextPending = next ? next.alerts.filter((x) => !isSeen(next.date, x)) : [];
  const nt = worstAlertTone(nextPending);
  if (next && nt) out["/programacao/diaria"] = { count: nextPending.length, label: "!", tone: nt, detail: `${next.date.split("-").reverse().join("/")}: ${nextPending.map((x) => x.title).join(" · ")}` };
  if (distribution?.pendingClients) out["/programacao/servicos"] = { count: distribution.pendingClients, tone: "red", detail: `${distribution.pendingClients} cliente(s) com distribuição de serviço pendente` };
  if (w?.andaimes) out["/andaimes/solicitacoes"] = { count: w.andaimes, tone: "red", detail: `${w.andaimes} solicitação(ões) aguardando você` };
  if (w?.hiring) out["/demandas/contratacoes"] = { count: w.hiring, tone: w.hiringTone ?? "red", detail: `${w.hiring} contratação(ões) com novidade` };
  if (d) {
    // Agendamentos é página própria (Documentos › Agendamentos); a Documentação soma só ASO, integrações, treinamentos e EPI.
    const ag = toBadge(d.byKind["agendamentos"]);
    if (ag) out["/documentos/agendamentos"] = { ...ag, detail: `Agendamentos: ${[d.byKind["agendamentos"]!.expired ? `${d.byKind["agendamentos"]!.expired} atrasado(s)` : "", d.byKind["agendamentos"]!.expiring ? `${d.byKind["agendamentos"]!.expiring} a vencer` : ""].filter(Boolean).join(", ")}` };
    const docKinds = Object.entries(d.byKind).filter(([k]) => k !== "agendamentos");
    const docs = toBadge({ expired: docKinds.reduce((a, [, v]) => a + Number(v.expired), 0), expiring: docKinds.reduce((a, [, v]) => a + Number(v.expiring), 0) });
    if (docs) {
      const names: Record<string, string> = { aso: "ASO", int: "Integrações", trn: "Treinamentos", epi: "Fichas de EPI" };
      const parts = docKinds.filter(([, v]) => v.expired + v.expiring)
        .map(([k, v]) => `${names[k] ?? k}: ${[v.expired ? `${v.expired} vencido(s)` : "", v.expiring ? `${v.expiring} a vencer` : ""].filter(Boolean).join(", ")}`);
      out["/agendamentos"] = { ...docs, detail: parts.join(" · ") };
    }
    // Novos Clientes: conferência do dia (laranja) ou vencida (vermelho) soma no aviso de Documentação.
    const ob = conferenceBadge(d.onboarding);
    if (ob) {
      const cur = out["/agendamentos"];
      const part = `Novos clientes: ${ob.count} ${ob.tone === "red" ? "conferência(s) vencida(s)" : "conferência(s) para hoje"}`;
      out["/agendamentos"] = cur
        ? { ...cur, count: cur.count + ob.count, tone: cur.tone === "red" || ob.tone === "red" ? "red" : "orange", detail: [cur.detail, part].filter(Boolean).join(" · ") }
        : { ...ob, detail: part };
    }
    const c = conferenceBadge(d.conference); if (c) out["/conferencia"] = { ...c, detail: c.tone === "red" ? `${c.count} conferência(s) com prazo vencido` : `${c.count} conferência(s) para hoje` };
    const ft = balanceBadgeTone(d.fleetSaldo);
    if (ft) out["/frota/notas"] = { count: 1, label: "!", tone: ft, title: `Saldo do posto: ${d.fleetSaldo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` };
    if (d.scApproval?.count) out["/compras/aprovacao"] = {
      count: d.scApproval.count, tone: d.scApproval.urgent ? "red" : "orange",
      detail: `${d.scApproval.count} solicitação(ões) de compra para validar${d.scApproval.urgent ? ` · ${d.scApproval.urgent} com prazo em até 5 dias` : ""}`,
    };
    if (d.faApproval && d.faApproval.count + d.faApproval.ack > 0) out["/compras/aprovacao-compra"] = {
      count: d.faApproval.count + d.faApproval.ack, tone: d.faApproval.urgent ? "red" : "orange",
      detail: [d.faApproval.count ? `${d.faApproval.count} SC(s) para aprovar${d.faApproval.urgent ? ` · ${d.faApproval.urgent} com prazo em até 2 dias` : ""}` : "",
        d.faApproval.ack ? `${d.faApproval.ack} aprovada(s) aguardando sua ciência` : ""].filter(Boolean).join(" · "),
    };
    if (d.emergencyAck) out["/compras/emergencial"] = { count: d.emergencyAck, tone: "orange", detail: `${d.emergencyAck} compra(s) emergencial(is) aguardando sua ciência` };
    if (d.pendingUsers) out["/admin/usuarios"] = { count: d.pendingUsers, tone: "red", detail: `${d.pendingUsers} usuário(s) novo(s) aguardando liberação de acesso` };
    if (d.scOpen?.count) out["/compras/solicitacoes"] = {
      count: d.scOpen.count, tone: d.scOpen.late ? "red" : "orange",
      detail: `${d.scOpen.count} SC(s) sua(s) enviada(s) e ainda não comprada(s)${d.scOpen.late ? ` · ${d.scOpen.late} com prazo vencido` : ""}`,
    };
    // Comprador: mesmas SCs em aberto (o comprador vê todas as de Compras pela RLS).
    if (d.scBuyer && d.scBuy?.count) out["/compras/comprador"] = {
      count: d.scBuy.count, tone: d.scBuy.late ? "red" : "orange",
      detail: `${d.scBuy.count} SC(s) para comprar${d.scBuy.late ? ` · ${d.scBuy.late} com prazo vencido` : ""}`,
    };
    if (d.purchases) out["/obras/compras"] = { count: d.purchases, tone: "red", detail: `${d.purchases} linha(s) de compra pendente(s)` };
    // Vermelho = Serviços, laranja = Indústria; basta 1 da Serviços para ficar vermelho.
    if (d.orders) out["/fechamentos/suzano"] = { count: d.orders, tone: "orange", title: "Pendentes da Indústria" };
    if (d.billing) out["/relatorios/sincronizacao"] = { count: d.billing, tone: d.billingSrv ? "red" : "orange", title: d.billingSrv ? `Pendentes: ${d.billingSrv} da Serviços, ${d.billingInd} da Indústria` : "Pendentes da Indústria" };
  }
  return out;
}

const red = (n?: number): MenuBadge | undefined => (n ? { count: n, tone: "red" } : undefined);

/** Contadores das subabas de Faturamento. */
export function useBillingBadges() {
  const d = useBadgeData().data;
  return { servicos: red(d?.billingSrv), industria: d?.billingInd ? { count: d.billingInd, tone: "orange" } : undefined } as Record<string, MenuBadge | undefined>;
}

export function BadgeDot({ b }: { b?: MenuBadge | undefined }) {
  if (!b) return null;
  return (
    <span className={`ml-1.5 min-w-4 rounded-[4px] px-1 text-center text-[11px] font-semibold leading-4 tabular-nums ${b.tone === "red" ? "bg-destructive/85 text-destructive-foreground" : "bg-warning/85 text-warning-foreground"}`}>
      {b.label ?? (b.count > 99 ? "99+" : b.count)}
    </span>
  );
}

const SEEN_KEY = (uid: string) => `hiring-seen:${uid}`;
export function readHiringSeen(uid: string): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY(uid)) || "{}"); } catch { return {}; }
}
/** Marca a solicitação de contratação como vista pelo usuário (zera o aviso dela). */
export function markHiringSeen(uid: string | undefined, reqId: string) {
  if (!uid) return;
  const s = readHiringSeen(uid);
  s[reqId] = new Date().toISOString();
  if (!s["__base"]) s["__base"] = s[reqId];
  localStorage.setItem(SEEN_KEY(uid), JSON.stringify(s));
  window.dispatchEvent(new Event("hiring-seen"));
}

/** Avisos individuais: Solicitações de andaimes e Contratações. */
export function useWorkflowBadges() {
  const { canAccess, loading } = useAccess();
  const can = { andaimes: canAccess("/andaimes/solicitacoes"), hiring: canAccess("/demandas/contratacoes") };
  return useQuery({
    queryKey: ["workflow-badges", can],
    enabled: !loading,
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    queryFn: async () => {
      // Sessão local (sem ir ao servidor de login a cada atualização).
      const { data: auth } = await supabase.auth.getSession();
      const uid = auth.session?.user?.id;
      if (!uid) return { andaimes: 0, hiring: 0 };
      // Aviso de Contratações só para quem tem a marcação individual (antes grupo RH) e o Marcelo Barrella.
      const [{ data: me }, { data: flag }] = can.hiring
        ? await Promise.all([
            supabase.from("users_profiles").select("full_name").eq("id", uid).maybeSingle(),
            supabase.from("user_page_access").select("allowed").eq("user_id", uid).eq("path", "@aviso-contratacoes").maybeSingle(),
          ])
        : [{ data: null }, { data: null }];
      const plain = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      const hiringWatcher = !!flag?.allowed || /MARCELO BARRELLA/.test(plain((me as any)?.full_name));
      const { flowPendingFor } = await import("@/lib/andaimes");
      const [flowRoles, reqs, hires] = await Promise.all([
        can.andaimes ? supabase.from("andam_flow_roles").select("key, user_id").then((r) => r.data ?? []) : Promise.resolve([]),
        can.andaimes ? fetchAll<any>((a, b) => supabase.from("andam_requests").select("flow_stage, user_id").neq("flow_stage", "encerrada").order("id").range(a, b)) : Promise.resolve([] as any[]),
        // Só as pendentes (mesma regra de hiringBadge) e só a coluna usada, paginado (sem o corte de 1000 linhas).
        can.hiring && hiringWatcher
          ? fetchAll<any>((a, b) => supabase.from("hiring_requests").select("status").or("status.is.null,status.not.in.(atendida,cancelada)").order("id").range(a, b))
          : Promise.resolve([] as any[]),
      ]);
      const ids: any = {};
      for (const f of flowRoles as any[]) ids[f.key] = f.user_id;
      const andaimes = reqs.filter((r) => flowPendingFor(r.flow_stage, { ...ids, solicitante: r.user_id }) === uid).length;
      let hiring = 0;
      let hiringTone: "red" | "orange" = "orange";
      if (hiringWatcher) {
        const badge = hiringBadge(hires);
        hiring = badge?.count ?? 0;
        hiringTone = badge?.tone ?? "orange";
      }
      return { andaimes, hiring, hiringTone };
    },
  });
}
