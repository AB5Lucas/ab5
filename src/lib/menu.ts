import { BanknoteDollar } from "@/components/icons/banknote-dollar";
import {
  Award,
  Bus,
  Calculator,
  ChartPie,
  ClipboardCheck,
  FileCheck,
  CalendarClock,
  FileText,
  Fuel,
  Gauge,
  GraduationCap,
  Inbox,
  KeyRound,
  Landmark,
  ListChecks,
  NotebookPen,
  Receipt,
  Route,
  Search,
  Settings,
  ShoppingCart,
  TrendingUp,
  UserCog,
  UserPlus,
  UserX,
  Utensils,
  Scale,
  Wrench,
  Warehouse,
  PackageSearch,
  type LucideIcon,
  CalendarDays,
  Users,
  Building2,
  Truck,
  Wallet,
  Shield,
  ClipboardList,
  Boxes,
  ShieldCheck,
  FilePlus,
  PackageCheck,
  Stamp,
  BadgeCheck,
  Siren,
} from "lucide-react";

/** url = chave de acesso (Acessos); to = para onde o menu leva, quando diferente (ex.: Clientes abre em /clientes). */
export type MenuItem = { title: string; url: string; icon?: LucideIcon; to?: string };
/** userMenu = grupo que fica no menu do usuário (rodapé), fora da lista principal (ex.: Administração). */
/** overview: página de visão geral do módulo (aberta ao clicar no título do módulo no menu). */
export type MenuGroup = {
  /** Páginas na ordem escrita aqui; sem isso, ordem alfabética. */
  fixedOrder?: boolean; label: string; icon: typeof Users; items: MenuItem[]; userMenu?: boolean; overview?: string };

/**
 * Menu real do sistema — fonte única para o menu lateral e a página Acessos.
 * Módulos por área de trabalho; páginas sempre em ordem alfabética.
 */
const RAW_GROUPS: MenuGroup[] = [
  {
    label: "Planejamento",
    icon: CalendarDays,
    overview: "/planejamento",
    items: [
      { title: "Programação", url: "/programacao/diaria", icon: CalendarDays },
      { title: "Serviços", url: "/programacao/servicos", icon: ListChecks },
      { title: "Transporte", url: "/veiculos/transporte", icon: Bus },
    ],
  },
  {
    label: "Funcionários",
    icon: Users,
    overview: "/funcionarios",
    items: [
      { title: "Colaboradores", url: "/colaboradores", icon: Users },
      { title: "Ausências", url: "/ausencias", icon: UserX },
      { title: "Contratações", url: "/demandas/contratacoes", icon: UserPlus },
      { title: "Consulta", url: "/consulta", icon: Search },
    ],
  },
  {
    label: "Documentos",
    icon: ShieldCheck,
    overview: "/documentos",
    items: [
      { title: "Agendamentos", url: "/documentos/agendamentos", icon: CalendarClock },
      { title: "Documentação", url: "/agendamentos", icon: FileCheck },
      { title: "Conferência", url: "/conferencia", icon: ClipboardCheck },
      { title: "Certificados", url: "/demandas/certificados", icon: GraduationCap },
    ],
  },
  {
    label: "Remuneração",
    icon: Wallet,
    overview: "/remuneracao",
    items: [
      { title: "Premiações", url: "/fechamento", icon: Award },
      { title: "Vale Alimentação", url: "/relatorios/vale-alimentacao", icon: Utensils },
      { title: "Comparativo", url: "/relatorios/comparativo", icon: Scale },
      { title: "Alocações", url: "/relatorios", icon: ChartPie },
    ],
  },
  {
    label: "Atividades",
    icon: Building2,
    overview: "/atividades",
    items: [
      { title: "Clientes", url: "/obras", to: "/clientes", icon: Building2 },
      { title: "Resultados", url: "/obras/resultado", icon: TrendingUp },
      { title: "Relatório Diário", url: "/externo/relatorio-diario", icon: NotebookPen },
    ],
  },
  {
    label: "Financeiro",
    icon: BanknoteDollar,
    overview: "/financeiro",
    items: [
      { title: "Fechamento", url: "/fechamentos/financeiro", icon: Calculator },
      { title: "Pedidos", url: "/fechamentos/suzano", icon: Receipt },
      { title: "Faturamento", url: "/relatorios/sincronizacao", icon: FileText },
    ],
  },
  {
    // Solicitações de compra (SC): solicitante → Validação (gestor do cliente) → Comprador (subaba Validadores). Relatório = a antiga aba Compras (mesma chave de acesso).
    label: "Compras",
    icon: ShoppingCart,
    overview: "/compras",
    fixedOrder: true,
    items: [
      { title: "Solicitações", url: "/compras/solicitacoes", icon: FilePlus },
      { title: "Validação", url: "/compras/aprovacao", icon: BadgeCheck },
      { title: "Comprador", url: "/compras/comprador", icon: PackageCheck },
      { title: "Aprovador", url: "/compras/aprovacao-compra", icon: Stamp },
      { title: "Emergencial", url: "/compras/emergencial", icon: Siren },
      { title: "Relatório", url: "/obras/compras", icon: ChartPie },
    ],
  },
  {
    label: "Almoxarifado",
    icon: Boxes,
    overview: "/almoxarifado",
    items: [
      { title: "Requisições", url: "/almoxarifado/requisicoes", icon: ClipboardList },
      { title: "Almoxarife", url: "/almoxarifado/almoxarife", icon: PackageCheck },
      { title: "Estoque", url: "/almoxarifado/estoque", icon: Warehouse },
      { title: "Itens", url: "/almoxarifado/itens", icon: PackageSearch },
      { title: "Cadastros", url: "/almoxarifado/cadastros", icon: Settings },
    ],
  },
  {
    label: "Veículos",
    icon: Truck,
    overview: "/frota",
    items: [
      { title: "Abastecimento", url: "/frota/notas", icon: Fuel },
      { title: "Logística", url: "/logistica", icon: Route },
      { title: "Manutenção", url: "/frota/manutencao", icon: Wrench },
    ],
  },
  {
    label: "Andaimes",
    icon: Boxes,
    overview: "/andaimes",
    items: [
      { title: "Inventário", url: "/andaimes/inventario", icon: ClipboardList },
      { title: "Estoque", url: "/andaimes/estoque", icon: Boxes },
      { title: "Solicitações", url: "/andaimes/solicitacoes", icon: Inbox },
      { title: "Acompanhamento", url: "/andaimes/acompanhamento", icon: Route },
      { title: "Patrimônio", url: "/andaimes/patrimonio", icon: Landmark },
    ],
  },
  {
    label: "Administração",
    icon: Shield,
    userMenu: true,
    items: [
      { title: "Usuários", url: "/admin/usuarios", icon: UserCog },
      { title: "Configurações", url: "/admin/configuracoes", icon: Settings },
      { title: "Acessos", url: "/admin/acessos", icon: KeyRound },
    ],
  },
];

const byName = (a: string, b: string) => a.localeCompare(b, "pt-BR");
/** Módulos na ordem acima; páginas de cada módulo em ordem alfabética. */
export const MENU_GROUPS: MenuGroup[] = RAW_GROUPS.map((g) => ({ ...g, items: g.fixedOrder ? g.items : [...g.items].sort((a, b) => byName(a.title, b.title)) }));

export const ALL_MENU_URLS = MENU_GROUPS.flatMap((g) => g.items.map((i) => i.url));

/** Página do menu que "contém" a rota atual (ex.: /ausencias/ferias → Ausências). */
export function menuUrlFor(pathname: string): string | null {
  if (ALL_MENU_URLS.includes(pathname)) return pathname;
  if (pathname.startsWith("/programacao")) return "/programacao/diaria";
  if (pathname === "/clientes") return "/obras";
  if (pathname.startsWith("/ausencias")) return "/ausencias";
  // Página de uma SC: a RLS decide quem vê (solicitante, observador, validador ou comprador), sem trava de página.
  if (pathname.startsWith("/compras/solicitacoes/")) return null;
  return null;
}

/**
 * Está num dashboard (início ou visão geral de um módulo)? Só daí o clique no título de outro módulo abre o dashboard dele;
 * de dentro de uma página, o clique só abre a lista de páginas do módulo (08/12).
 */
export const isDashboardPath = (path: string) => path === "/dashboard" || MENU_GROUPS.some((g) => g.overview === path);
/** Ao clicar no título de um módulo, abre o dashboard dele, exceto quando já se está numa página desse módulo (aí só abre a lista). */
export const opensModuleDashboard = (g: MenuGroup, path: string) =>
  !!g.overview && path !== g.overview &&
  (isDashboardPath(path) || !g.items.some((i) => path === i.url || path.startsWith(i.url + "/")));
