import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { memo, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, User2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppSidebar } from "@/components/app-sidebar";
import { RailMenu } from "@/components/nav/rail-menu";
import { TopMenu } from "@/components/nav/top-menu";
import { MenuSearch } from "@/components/nav/menu-search";
import { NotificationsBell } from "@/components/nav/notifications-bell";
import { useMenuStyle } from "@/components/nav/menu-prefs";
import { ReloadButton, ThemeToggle } from "@/components/nav/theme-toggle";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCurrentUser, ROLE_LABEL } from "@/hooks/use-auth";
import { useAccess } from "@/hooks/use-access";
import { menuUrlFor, MENU_GROUPS } from "@/lib/menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { DashboardWarmup } from "@/components/dashboard-warmup";
import { DashPersist } from "@/components/dash-persist";
import { clearDash } from "@/lib/dash-persist";
import { AppUpdateWatcher } from "@/components/app-update-watcher";
import { DashboardSkeleton } from "@/components/dashboard-skeleton";

// Menu, busca e avisos não dependem das props do layout: memo evita redesenhá-los inteiros a cada troca de página
// (eles se atualizam sozinhos pelos próprios hooks).
const RailMenuM = memo(RailMenu);
const TopMenuM = memo(TopMenu);
const AppSidebarM = memo(AppSidebar);
const MenuSearchM = memo(MenuSearch);
const BellM = memo(NotificationsBell);
const ThemeToggleM = memo(ThemeToggle);
const ReloadButtonM = memo(ReloadButton);

let cachedUser: import("@supabase/supabase-js").User | null = null;
if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((_e, session) => {
    cachedUser = session?.user ?? null;
  });
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    if (cachedUser) return { user: cachedUser };
    // Lê a sessão salva primeiro (não depende de rede) para manter o login ao recarregar.
    let { data: s } = await supabase.auth.getSession();
    if (!s.session) {
      await new Promise((r) => setTimeout(r, 600));
      ({ data: s } = await supabase.auth.getSession());
    }
    if (s.session?.user) { cachedUser = s.session.user; return { user: s.session.user }; }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    cachedUser = data.user;
    return { user: data.user };
  },
  component: AuthenticatedSessionLayout,
});

// New boundary for the shared-session hook: discard queues left by the previous per-component session.
function AuthenticatedSessionLayout() {
  const { profile, role, isForeman } = useCurrentUser();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const dashboardPending = useRouterState({ select: (r) => r.status === "pending" && r.location.pathname !== r.resolvedLocation?.pathname && ["/planejamento", "/funcionarios", "/documentos", "/documentos/", "/remuneracao", "/atividades", "/frota", "/frota/", "/andaimes", "/andaimes/", "/financeiro", "/compras", "/compras/"].includes(r.location.pathname) });
  const queryClient = useQueryClient();
  const { canAccess, loading: accessLoading } = useAccess();
  const pageUrl = menuUrlFor(pathname);
  const [menuStyle] = useMenuStyle();
  const top = menuStyle === "top";
  const rail = menuStyle === "rail" || top;
  const blocked = !accessLoading && !!pageUrl && !canAccess(pageUrl);
  useEffect(() => {
    if (!blocked) return;
    if (isForeman && canAccess("/externo/relatorio-diario")) {
      navigate({ to: "/externo/relatorio-diario", replace: true });
      return;
    }
    if (pathname === "/dashboard" || pathname === "/programacao/diaria") {
      const first = MENU_GROUPS.flatMap((g) => g.items).find((i) => canAccess(i.url));
      if (first) navigate({ to: first.url, replace: true });
    }
  }, [isForeman, blocked, pathname, navigate]); // eslint-disable-line react-hooks/exhaustive-deps
  // Celular: dashboards (visão geral dos módulos) não abrem; vai para a 1ª página liberada do módulo.
  const isMobile = useIsMobile();
  useEffect(() => {
    if (!isMobile || accessLoading) return;
    const p = pathname.replace(/\/$/, "") || "/";
    const g = MENU_GROUPS.find((m) => m.overview === p);
    if (!g) return;
    const first = g.items.find((i) => canAccess(i.url)) ?? MENU_GROUPS.flatMap((m) => m.items).find((i) => canAccess(i.url));
    if (first) navigate({ to: (first.to ?? first.url) as never, replace: true });
  }, [isMobile, accessLoading, pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Menu superior: em telas menores o cabeçalho inteiro (nome do sistema, menu, usuário) encolhe na mesma proporção,
  // em vez de cortar ou esconder partes. Mede o que cada parte precisa em tamanho normal e aplica CSS zoom.
  const headerRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const h = headerRef.current;
    if (!h) return;
    if (!top || isMobile) { h.style.zoom = ""; return; }
    let raf = 0;
    const fit = () => {
      h.style.zoom = "";
      const [left, , right] = [...h.children] as HTMLElement[];
      const natural = (el: HTMLElement | undefined) => { if (!el) return 0; const w = el.style.width; el.style.width = "max-content"; const n = el.offsetWidth; el.style.width = w; return n; };
      const menu = h.querySelector<HTMLElement>('[role="menubar"]')?.scrollWidth ?? 0;
      // Menu centralizado: as duas laterais ocupam o tamanho da maior; + espaços entre as colunas e margens.
      const need = 2 * Math.max(natural(left), natural(right)) + menu + 2 * 12 + 2 * 12 + 8;
      const z = Math.min(1, h.clientWidth / need);
      if (z < 0.995) h.style.zoom = String(Math.max(0.5, z));
    };
    const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
    fit();
    window.addEventListener("resize", later);
    const bar = h.querySelector<HTMLElement>('[role="menubar"]');
    const ro = new ResizeObserver(later); if (bar) ro.observe(bar);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", later); ro.disconnect(); };
  }, [top, isMobile, accessLoading]);

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await clearDash(); // dados dos dashboards guardados no navegador
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  // Usuário sem acesso liberado (novo ou desativado): só a mensagem, sem menu nem páginas.
  if (profile && profile.active === false) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6 text-center">
          <h1 className="font-display text-lg">Acesso ainda não liberado</h1>
          <p className="text-sm text-muted-foreground">
            Olá{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}. Seu cadastro foi recebido, mas você ainda não tem acesso ao sistema.
            Fale com o administrador do sistema para que os seus acessos sejam liberados.
          </p>
          <Button variant="outline" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" /> Sair
          </Button>
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        {top ? (isMobile ? <RailMenuM /> : null) : rail ? <RailMenuM /> : <AppSidebarM />}
        <MenuSearchM />
        <div className={`flex min-w-0 flex-1 flex-col ${rail ? "pb-20 md:pb-0" : ""}`}>
          {/* Cabeçalho de vidro (mesmo liquid glass do menu) na largura toda; a página rola por baixo. */}
          <header ref={headerRef} className={`liquid-glass liquid-glass-bar sticky top-0 z-30 flex h-14 items-center gap-3 px-3 ${rail && !top ? "md:pl-20" : ""} ${top ? "md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" : ""}`}>
            <div className="flex min-w-0 items-center gap-3">
            {!rail && <SidebarTrigger />}
            {isForeman ? (
              <span className="font-display text-sm uppercase tracking-widest">Relatório Diário</span>
            ) : (
              <Link to="/programacao/diaria" className="whitespace-nowrap font-display text-sm uppercase tracking-widest">
                Programação Operacional
              </Link>
            )}
            {top && !isMobile && (
              <div className="flex items-center gap-3">
                <ReloadButtonM />
                <ThemeToggleM />
                <BellM showMenuAlerts />
              </div>
            )}
            </div>
            {top && <TopMenuM />}
            <div className="ml-auto flex items-center justify-end gap-3">
              {(!top || isMobile) && (
                <div className="contents">
                  <ReloadButtonM />
                  <ThemeToggleM />
                  <BellM showMenuAlerts />
                </div>
              )}
              <Badge variant="secondary" className="hidden sm:inline-flex">
                {ROLE_LABEL[role]}
              </Badge>
              <span className="hidden items-center gap-1 text-sm text-muted-foreground md:flex">
                <User2 className="h-4 w-4" />
                {profile?.full_name || profile?.email}
              </span>
              <Button variant="ghost" size="sm" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Sair</span>
              </Button>
            </div>
          </header>
          <main className={`flex-1 p-4 md:p-6 ${rail && !top ? "md:pl-[6.5rem]" : ""}`}>
            <DashPersist />
            {accessLoading ? <DashboardSkeleton /> : blocked ? (
              <div className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                Você não tem acesso a esta página. Fale com um administrador.
              </div>
            ) : (
              <>
                <DashboardWarmup />
                <AppUpdateWatcher />
                {dashboardPending && <DashboardSkeleton />}
                <div className={dashboardPending ? "hidden" : "contents"}><PageEnter><Outlet /></PageEnter></div>
              </>
            )}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

/** Entrada suave a cada troca de página (sem remontar a página: só reinicia a animação). */
function PageEnter({ children }: { children: ReactNode }) {
  // Só depois que a página nova carregou (resolvedLocation): com location a animação reiniciava na página antiga
  // enquanto a nova ainda carregava, e a tela "piscava" na mesma aba antes de trocar.
  const path = useRouterState({ select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove("page-enter");
    void el.offsetWidth; // reinicia a animação
    el.classList.add("page-enter");
  }, [path]);
  return <div ref={ref} className="page-enter">{children}</div>;
}
