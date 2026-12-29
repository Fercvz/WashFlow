import { BarChart3, CalendarDays, ClipboardList, Crown, HardHat, Home, Settings, Users, type LucideIcon } from 'lucide-react'

/** Sub-opção de uma área (vira ?aba=<slug> no endereço). A primeira é a padrão. */
export type SubTab<K extends string = string> = { key: K; slug: string; label: string; ownerOnly?: boolean }

export const AGENDA_TABS = [
  { key: 'agenda', slug: 'agendamentos', label: 'Agendamentos' },
  { key: 'rules', slug: 'regras', label: 'Regras' },
] as const satisfies readonly SubTab[]

export const CLUB_TABS = [
  { key: 'subs', slug: 'assinaturas', label: 'Assinaturas' },
  { key: 'packages', slug: 'pacotes', label: 'Pacotes' },
  { key: 'loyalty', slug: 'fidelidade', label: 'Fidelidade' },
  { key: 'referral', slug: 'indicacao', label: 'Indicação' },
  { key: 'promos', slug: 'promocoes', label: 'Promoções' },
  { key: 'campaigns', slug: 'campanhas', label: 'Campanhas', ownerOnly: true },
] as const satisfies readonly SubTab[]

export const SETTINGS_TABS = [
  { key: 'services', slug: 'servicos', label: 'Serviços e preços', ownerOnly: true },
  { key: 'products', slug: 'produtos', label: 'Produtos', ownerOnly: true },
  { key: 'types', slug: 'tipos', label: 'Tipos de veículo', ownerOnly: true },
  { key: 'employees', slug: 'funcionarios', label: 'Funcionários' },
  { key: 'messages', slug: 'mensagens', label: 'Mensagens', ownerOnly: true },
  { key: 'shop', slug: 'estabelecimento', label: 'Estabelecimento', ownerOnly: true },
  { key: 'users', slug: 'logins', label: 'Logins', ownerOnly: true },
] as const satisfies readonly SubTab[]

export const INSIGHTS_TABS = [
  { key: 'overview', slug: 'geral', label: 'Visão geral' },
  { key: 'wages', slug: 'diarias', label: 'Diárias' },
] as const satisfies readonly SubTab[]

export type NavSection = {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** Outros endereços que também pertencem a esta área (ex.: a OS aberta pertence a Ordens). */
  also?: string[]
  ownerOnly?: boolean
  tabs?: readonly SubTab[]
}

export const NAV: NavSection[] = [
  { to: '/painel', label: 'Hoje', icon: Home, end: true },
  { to: '/painel/agenda', label: 'Agenda', icon: CalendarDays, tabs: AGENDA_TABS },
  { to: '/painel/ordens', label: 'Ordens', icon: ClipboardList, also: ['/painel/os'] },
  { to: '/painel/clientes', label: 'Clientes', icon: Users },
  { to: '/painel/clube', label: 'Clube', icon: Crown, tabs: CLUB_TABS },
  { to: '/painel/equipe', label: 'Equipe', icon: HardHat, ownerOnly: true },
  { to: '/painel/numeros', label: 'Indicadores', icon: BarChart3, ownerOnly: true, tabs: INSIGHTS_TABS },
  { to: '/painel/ajustes', label: 'Ajustes', icon: Settings, tabs: SETTINGS_TABS },
]

/** Áreas e sub-opções que o perfil pode ver. */
export function navFor(owner: boolean): NavSection[] {
  return NAV.filter((n) => owner || !n.ownerOnly).map((n) => ({
    ...n,
    tabs: n.tabs?.filter((t) => owner || !t.ownerOnly),
  }))
}

/** Endereço de uma sub-opção: a primeira não leva ?aba. */
export const tabHref = (section: NavSection, tab: SubTab) =>
  !section.tabs?.length || section.tabs[0]!.slug === tab.slug ? section.to : `${section.to}?aba=${tab.slug}`

/** Área aberta agora (a mais específica que combina com o endereço). */
export function activeSection(nav: NavSection[], pathname: string): NavSection | undefined {
  return [...nav]
    .sort((a, b) => b.to.length - a.to.length)
    .find(
      (n) =>
        (n.end ? pathname === n.to || pathname === `${n.to}/` : pathname === n.to || pathname.startsWith(`${n.to}/`)) ||
        n.also?.some((a) => pathname === a || pathname.startsWith(`${a}/`)),
    )
}

/** Sub-opção atual de uma lista, lida de ?aba=. Sem aba (ou aba que o perfil não vê): a primeira. */
export function currentTab<T extends SubTab>(tabs: readonly T[], aba: string | null): T {
  return tabs.find((t) => t.slug === aba) ?? tabs[0]!
}
