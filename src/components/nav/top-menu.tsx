/**
 * Menu superior: módulos escritos por extenso numa barra horizontal no cabeçalho; o módulo da página atual fica
 * dentro de uma pílula preta que desliza até o novo módulo ao trocar de página. Passar o mouse num módulo abre,
 * logo abaixo do cabeçalho, um painel de vidro com as páginas do módulo entrando em sequência.
 * No celular usa a barra de baixo do menu flutuante (renderizada pelo layout).
 */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { LayoutList, Search, Settings } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MENU_GROUPS, opensModuleDashboard, menuUrlFor } from "@/lib/menu";
import { useAccess } from "@/hooks/use-access";
import { useMenuBadges } from "@/hooks/use-nav-badges";
import { useIsMobile } from "@/hooks/use-mobile";
import { BadgePill, nextMenuStyle, openMenuSearch, useMenuStyle, worstTone } from "@/components/nav/menu-prefs";
import { cn } from "@/lib/utils";

const ADMIN = "Administração";
const NOTIF_ITEM = { url: "/notificacoes", title: "Notificações", to: undefined as string | undefined, search: { aba: "preferencias" } };

export function TopMenu() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const current = menuUrlFor(pathname) ?? pathname;
  const { canAccess, loading } = useAccess();
  const badges = useMenuBadges();
  const isMobile = useIsMobile();
  const [style, setStyle] = useMenuStyle();

  const all = loading ? [] : MENU_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canAccess(i.url)) })).filter((g) => g.items.length);
  const modules = all.filter((g) => !g.userMenu);
  const adminItems = all.filter((g) => g.userMenu).flatMap((g) => g.items);
  const currentMod = modules.find((g) => g.overview === current || g.items.some((i) => i.url === current))?.label ?? null;

  // Barra de páginas: abre ao clicar no título do módulo, numa linha única embaixo dele.
  const [hover, setHover] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const keepOpen = useRef(false);
  useEffect(() => { if (keepOpen.current) { keepOpen.current = false; return; } setHover(null); }, [current]);
  useEffect(() => {
    if (!hover) return;
    const down = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setHover(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setHover(null); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [hover]);

  // Pílula preta: mede o botão do módulo atual e desliza até ele.
  const barRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef(new Map<string, HTMLButtonElement>());
  const [pill, setPill] = useState<{ x: number; w: number; ready: boolean } | null>(null);
  const measure = () => {
    const el = currentMod ? btnRefs.current.get(currentMod) : null;
    if (!el) { setPill((p) => (p ? { ...p, w: 0 } : null)); return; }
    setPill((p) => ({ x: el.offsetLeft, w: el.offsetWidth, ready: !!p }));
  };
  useLayoutEffect(measure, [currentMod, modules.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (barRef.current) ro.observe(barRef.current);
    return () => ro.disconnect();
  }, [currentMod]); // eslint-disable-line react-hooks/exhaustive-deps

  const adminGroup = { label: ADMIN, icon: Settings, overview: undefined as string | undefined, items: [...adminItems, NOTIF_ITEM] };
  const openGroup = hover === ADMIN ? adminGroup : modules.find((g) => g.label === hover) ?? null;
  // Mantém o último conteúdo enquanto o painel fecha, para a saída ser suave.
  const [shown, setShown] = useState(openGroup);
  useEffect(() => { if (openGroup) setShown(openGroup); }, [openGroup?.label]); // eslint-disable-line react-hooks/exhaustive-deps

  // Centraliza a barra embaixo do título escolhido, sem sair da tela.
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelX, setPanelX] = useState(0);
  useLayoutEffect(() => {
    const btn = shown ? btnRefs.current.get(shown.label) : null;
    const root = rootRef.current, panel = panelRef.current;
    if (!btn || !root || !panel) return;
    const r = root.getBoundingClientRect(), br = btn.getBoundingClientRect();
    // Cabeçalho com zoom (telas menores): medidas da tela ÷ zoom = medidas do layout.
    const z = root.offsetWidth ? r.width / root.offsetWidth : 1;
    const w = panel.offsetWidth * z;
    let x = br.left + br.width / 2 - w / 2;
    x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    setPanelX((x - r.left) / z);
  }, [shown?.label]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isMobile) return null;

  return (
    <div ref={rootRef} className="relative hidden min-w-0 flex-1 md:block">
      <div className="flex justify-center overflow-x-auto [scrollbar-width:none]">
        <div ref={barRef} role="menubar" className="relative flex items-center gap-0.5 rounded-full bg-foreground/[0.04] p-1">
          {pill && (
            <span aria-hidden
              className={cn("absolute inset-y-1 left-0 overflow-hidden rounded-full bg-foreground [clip-path:inset(0_round_9999px)]",
                pill.ready && "transition-[transform,width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]")}
              style={{ transform: `translateX(${pill.x}px)`, width: pill.w, opacity: pill.w ? 1 : 0 }} />
          )}
          {modules.map((g) => {
            const active = g.label === currentMod;
            const tone = worstTone(g.items.map((i) => badges[i.url]));
            return (
              <button key={g.label} type="button" role="menuitem"
                ref={(el) => { if (el) btnRefs.current.set(g.label, el); else btnRefs.current.delete(g.label); }}
                onClick={() => {
                  if (hover === g.label) { setHover(null); return; }
                  setHover(g.label);
                  // Título com dashboard: abre o dashboard e mantém a barra de páginas aberta.
                  // Dentro de uma página do próprio módulo só abre a lista; de qualquer outro lugar, abre o dashboard.
                  if (opensModuleDashboard(g, current)) { keepOpen.current = true; navigate({ to: g.overview as never }); }
                }}
                className={cn("relative z-10 flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-foreground/30",
                  hover === g.label ? "text-foreground" : "text-foreground/65 hover:text-foreground")}>
                {/* Ativo = texto claro por cima, trocado por opacidade (roda no compositor). Com transição de cor, a troca
                    parava no meio enquanto o dashboard carregava (preto no preto no módulo novo, apagado no antigo). */}
                <span className={cn("transition-opacity duration-300", active && "opacity-0")}>{g.label}</span>
                <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-background transition-opacity duration-300", active ? "opacity-100" : "opacity-0")}>{g.label}</span>
                {tone && <span className={cn("h-1.5 w-1.5 rounded-full", tone === "red" ? "bg-destructive" : "bg-warning")} />}
              </button>
            );
          })}
          <span className="mx-1 h-5 w-px bg-foreground/10" />
          <button type="button" onClick={openMenuSearch} aria-label="Buscar (Ctrl+K)" title="Buscar (Ctrl+K)"
            className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 text-foreground/65 hover:text-foreground">
            <Search className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Configurações" title="Configurações"
            ref={(el) => { if (el) btnRefs.current.set(ADMIN, el); else btnRefs.current.delete(ADMIN); }}
            onClick={() => setHover(hover === ADMIN ? null : ADMIN)}
            className={cn("relative z-10 flex h-8 w-8 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 transition-colors",
              hover === ADMIN ? "bg-foreground/[0.08] text-foreground" : "text-foreground/65 hover:text-foreground")}>
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Barra das páginas do módulo, embaixo do título clicado */}
      <div ref={panelRef} style={{ left: panelX }}
        className={cn("absolute top-full z-40 pt-2 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          openGroup ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-1.5 opacity-0")}>
        {shown && (
          <div key={shown.label} className="liquid-glass liquid-glass-menu top-menu-panel flex items-center gap-1 whitespace-nowrap rounded-full p-1">
            {shown.overview ? (
              <Link to={shown.overview as never} title="Visão geral" aria-label="Visão geral"
                className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-foreground/30",
                  current === shown.overview ? "bg-foreground text-background" : "bg-foreground/[0.06] hover:bg-foreground/[0.12]")}>
                <shown.icon className="h-4 w-4" />
              </Link>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06]"><shown.icon className="h-4 w-4" /></span>
            )}
            <span className="mx-0.5 h-4 w-px bg-foreground/10" />
            {shown.items.map((i, idx) => {
              const b = badges[i.url];
              const active = i.url === current;
              return (
                <Link key={i.url} to={(i.to ?? i.url) as never} search={("search" in i ? i.search : undefined) as never} style={{ animationDelay: `${idx * 35}ms` }}
                  className={cn("top-menu-item flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 transition-colors",
                    active ? "bg-foreground text-background" : "text-foreground/75 hover:bg-foreground/[0.06] hover:text-foreground")}>
                  {i.title}
                  {b && <BadgePill b={b} />}
                </Link>
              );
            })}
            {shown.label === ADMIN && (
              <>
                <span className="mx-0.5 h-4 w-px bg-foreground/10" />
                <button type="button" onClick={() => { setHover(null); setStyle(nextMenuStyle(style)); }}
                  className="top-menu-item flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 text-foreground/75 transition-colors hover:bg-foreground/[0.06] hover:text-foreground">
                  <LayoutList className="h-4 w-4" /> Trocar menu
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
