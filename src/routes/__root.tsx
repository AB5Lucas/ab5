import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { THEME_BOOT_SCRIPT } from "@/components/nav/theme-toggle";
import splashHtml from "@/assets/ab5-hub-splash.html?raw";
import { createPreloadRecoveryHandler } from "@/lib/route-preload-recovery";
import { deferAuthRefresh } from "@/lib/login-request";


function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-semibold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

const STALE_RE = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i;
function reloadForNewVersion() {
  if (typeof window === "undefined") return false;
  const last = Number(sessionStorage.getItem("ab5-stale-reload") || 0);
  if (Date.now() - last < 30000) return false;
  sessionStorage.setItem("ab5-stale-reload", String(Date.now()));
  window.location.reload();
  return true;
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    const msg = error instanceof Error ? error.message : String(error);
    if (STALE_RE.test(msg) && reloadForNewVersion()) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      // O sistema é em português: sem isso o Chrome achava que era inglês e o tradutor automático alterava o texto
      // da página por baixo do React, quebrando telas ("This page didn't load"), sobretudo no Chrome.
      { name: "google", content: "notranslate" },
      { title: "Programação Operacional Integrada" },
      {
        name: "description",
        content:
          "Gestão operacional de colaboradores, obras, equipes, veículos, treinamentos e benefícios.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;500;600;700&display=swap",
      },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg?v=ab5a" },
      // App instalável (necessário para notificação push no iPhone: Compartilhar › Adicionar à Tela de Início).
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-180.png?v=ab5a" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

/* Estilo crítico da abertura: vem antes do CSS do app, então a primeira pintura já é a abertura no tema certo
 * (nunca tela branca). Enquanto a abertura está na tela, html/body usam o fundo dela; quando ela sai,
 * <html data-booted> devolve o fundo ao CSS do app (--background). */
const SPLASH_CSS = `:root{--splash-bg:#f6f6f4;--splash-ink:#141414;--splash-red:#f5121f}:root.dark{--splash-bg:#0a0a0a;--splash-ink:#ededed;--splash-red:#f5121f}html:not([data-booted]),html:not([data-booted]) body{background:var(--splash-bg)}#ab5-splash{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:var(--splash-bg);transition:opacity 300ms cubic-bezier(0.22,1,0.36,1)}#ab5-splash.leaving{opacity:0;pointer-events:none}`;

/** Abertura AB5 → HUB: só no carregamento completo da página (a navegação pelo menu não a mostra de novo).
 *  A animação é só CSS de transform/opacity (roda no compositor, fluida mesmo com o app carregando por baixo;
 *  movimento reduzido = quadro final parado, também por CSS). Sai quando a animação terminou (3,1 s do início
 *  dela) e a rota está pronta; no máximo 10 s.
 *  Sem piscar (02/01/2027), em `assets/ab5-hub-splash.html`: (1) as animações são declaradas num `<style>` no FIM
 *  do HTML da abertura, e até ele chegar a caixa fica invisível. Assim todas começam no mesmo relógio, mesmo com o
 *  HTML chegando da rede em pedaços (antes, cada pedaço começava no seu, e o logo AB5 de baixo voltava a aparecer
 *  no meio da troca). (2) Cada quadro da troca entra e fica (`both`), nunca some: nenhum atraso expõe o que está
 *  embaixo. Não voltar as animações para o `<style>` do começo nem fazer quadro sumir. */
function SplashOverlay() {
  const ready = useRouterState({ select: (s) => s.status === "idle" && !s.isLoading });
  const [phase, setPhase] = useState<"visible" | "leaving" | "gone">("visible");
  const [minDone, setMinDone] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Relógio da própria animação: ela começa quando o HTML chega (não na navegação), então a saída nunca corta o fim.
    const anim = document.querySelector("#ab5-splash .ab5s-last")?.getAnimations()[0];
    const t = anim?.currentTime;
    const elapsed = Math.min(performance.now(), typeof t === "number" ? t : Infinity);
    const min = setTimeout(() => setMinDone(true), reduce ? 600 : Math.max(0, 3100 - elapsed));
    const safety = setTimeout(() => setPhase((p) => (p === "visible" ? "leaving" : p)), 10000);
    return () => { clearTimeout(min); clearTimeout(safety); };
  }, []);

  useEffect(() => {
    if (minDone && ready) setPhase((p) => (p === "visible" ? "leaving" : p));
  }, [minDone, ready]);

  useEffect(() => {
    if (phase !== "leaving") return;
    document.documentElement.setAttribute("data-booted", "");
    const t = setTimeout(() => setPhase("gone"), 300);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === "gone") return null;
  return (
    <div id="ab5-splash" aria-hidden="true" className={phase === "leaving" ? "leaving" : undefined}
      dangerouslySetInnerHTML={{ __html: splashHtml }} />
  );
}

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" translate="no" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: SPLASH_CSS }} />
        <HeadContent />
      </head>
      <body>
        <SplashOverlay />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const onPreload = createPreloadRecoveryHandler(reloadForNewVersion);
    window.addEventListener("vite:preloadError", onPreload);
    return () => window.removeEventListener("vite:preloadError", onPreload);
  }, []);

  useEffect(() => {
    // O supabase manda SIGNED_IN toda vez que a aba volta a ficar visível: só recarrega tudo se o usuário mudou
    // (antes recarregava todas as consultas a cada volta à aba).
    let lastUser: string | null | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null;
      const first = lastUser === undefined;
      const changed = !first && uid !== lastUser;
      lastUser = uid;
      if (event === "SIGNED_OUT" || event === "USER_UPDATED" || (event === "SIGNED_IN" && changed)) {
        clearTimeout(refreshTimer);
        refreshTimer = deferAuthRefresh(() => {
          void router.invalidate();
          if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
        });
      }
    });
    return () => { clearTimeout(refreshTimer); sub.subscription.unsubscribe(); };
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  );
}

