/**
 * Menu superior: módulos escritos por extenso numa barra horizontal no cabeçalho; o módulo da página atual fica
 * dentro de uma pílula preta que desliza até o novo módulo ao trocar de página. Passar o mouse num módulo abre,
 * logo abaixo do cabeçalho, um painel de vidro com as páginas do módulo entrando em sequência.
 * No celular usa a barra de baixo do menu flutuante (renderizada pelo layout).
 */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Bell, LayoutList, PanelLeft, Search, Settings } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MENU_GROUPS, menuUrlFor } from "@/lib/menu";
import { useAccess } from "@/hooks/use-access";
import { useMenuBadges } from "@/hooks/use-nav-badges";
import { useIsMobile } from "@/hooks/use-mobile";
import { BadgePill, openMenuSearch, useMenuStyle, worstTone } from "@/components/nav/menu-prefs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function TopMenu() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const current = menuUrlFor(pathname) ?? pathname;
  const { canAccess, loading } = useAccess();
  const badges = useMenuBadges();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [, setStyle] = useMenuStyle();

  const all = loading ? [] : MENU_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canAccess(i.url)) })).filter((g) => g.items.length);
  const modules = all.filter((g) => !g.userMenu);
  const adminItems = all.filter((g) => g.userMenu).flatMap((g) => g.items);
  const currentMod = modules.find((g) => g.overview === current || g.items.some((i) => i.url === current))?.label ?? null;

  const [hover, setHover] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const openSoon = (label: string) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setHover(label), hover ? 60 : 140); };
  const closeSoon = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setHover(null), 220); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => setHover(null), [current]);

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

  const openGroup = modules.find((g) => g.label === hover) ?? null;
  // Mantém o último conteúdo enquanto o painel fecha, para a saída ser suave.
  const [shown, setShown] = useState(openGroup);
  useEffect(() => { if (openGroup) setShown(openGroup); }, [openGroup?.label]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isMobile) return null;

  return (
    <div className="relative hidden min-w-0 flex-1 md:block" onMouseLeave={closeSoon}>
      <div className="flex justify-center overflow-x-auto [scrollbar-width:none]">
        <div ref={barRef} role="menubar" className="relative flex items-center gap-0.5 rounded-full bg-foreground/[0.04] p-1">
          {pill && (
            <span aria-hidden
              className={cn("absolute inset-y-1 left-0 rounded-full bg-foreground shadow-[0_4px_14px_rgba(0,0,0,0.25)]",
                pill.ready && "transition-[transform,width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]")}
              style={{ transform: `translateX(${pill.x}px)`, width: pill.w, opacity: pill.w ? 1 : 0 }} />
          )}
          {modules.map((g) => {
            const active = g.label === currentMod;
            const tone = worstTone(g.items.map((i) => badges[i.url]));
            return (
              <button key={g.label} type="button" role="menuitem"
                ref={(el) => { if (el) btnRefs.current.set(g.label, el); else btnRefs.current.delete(g.label); }}
                onMouseEnter={() => openSoon(g.label)}
                onFocus={() => setHover(g.label)}
                onClick={() => {
                  if (g.overview) void navigate({ to: g.overview as never });
                  else setHover(hover === g.label ? null : g.label);
                }}
                className={cn("relative z-10 flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors duration-300",
                  active ? "text-background" : hover === g.label ? "text-foreground" : "text-foreground/65 hover:text-foreground")}>
                {g.label}
                {tone && <span className={cn("h-1.5 w-1.5 rounded-full", tone === "red" ? "bg-destructive" : "bg-warning")} />}
              </button>
            );
          })}
          <span className="mx-1 h-5 w-px bg-foreground/10" />
          <button type="button" onClick={openMenuSearch} aria-label="Buscar (Ctrl+K)" title="Buscar (Ctrl+K)"
            className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-foreground/65 hover:text-foreground">
            <Search className="h-4 w-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Configurações" className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-foreground/65 hover:text-foreground">
                <Settings className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {adminItems.length > 0 && <DropdownMenuLabel>Administração</DropdownMenuLabel>}
              {adminItems.map((i) => (
                <DropdownMenuItem key={i.url} asChild>
                  <Link to={(i.to ?? i.url) as never}>{i.icon && <i.icon className="h-4 w-4" />} {i.title}</Link>
                </DropdownMenuItem>
              ))}
              {adminItems.length > 0 && <DropdownMenuSeparator />}
              <DropdownMenuItem asChild>
                <Link to="/notificacoes" search={{ aba: "preferencias" } as never}><Bell className="h-4 w-4" /> Notificações</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setStyle("rail")}><LayoutList className="h-4 w-4" /> Usar menu flutuante</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setStyle("modern")}><PanelLeft className="h-4 w-4" /> Usar menu lateral</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Painel das páginas do módulo */}
      <div onMouseEnter={() => window.clearTimeout(timer.current)}
        className={cn("absolute left-1/2 top-full z-40 w-max min-w-[22rem] max-w-[min(56rem,calc(100vw-2rem))] -translate-x-1/2 pt-3 transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          openGroup ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0")}>
        {shown && (
          <div key={shown.label} className="liquid-glass liquid-glass-menu top-menu-panel rounded-[24px] p-3">
            <div className="mb-2 flex items-center gap-2 px-2">
              <shown.icon className="h-4 w-4 text-muted-foreground" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{shown.label}</span>
              {shown.overview && (
                <Link to={shown.overview as never} className="ml-auto text-xs text-muted-foreground hover:text-foreground">Visão geral →</Link>
              )}
            </div>
            <div className={cn("grid gap-1", shown.items.length > 4 ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-2")}>
              {shown.items.map((i, idx) => {
                const b = badges[i.url];
                const active = i.url === current;
                return (
                  <Link key={i.url} to={(i.to ?? i.url) as never} style={{ animationDelay: `${idx * 35}ms` }}
                    className={cn("top-menu-item group flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors",
                      active ? "bg-foreground text-background" : "hover:bg-foreground/[0.06]")}>
                    {i.icon && (
                      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-300 group-hover:scale-110",
                        active ? "bg-background/15" : "bg-foreground/[0.06]")}>
                        <i.icon className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    {b && <BadgePill b={b} />}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
