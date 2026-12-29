import type { S } from '@/api/client'

/** Regras puras das listas de clientes e do clube: filtros, ordem e o que está aplicado. */

export type ClubRow = S['CustomerListItem']

export type ClubStatus = '' | 'none' | 'no_subscription' | 'no_package' | 'subscriber' | 'package' | 'loyalty'
export type ClubSort = 'name' | 'most_used' | 'debt' | 'away' | 'recent' | 'spent'

export type ClubFilter = {
  club: ClubStatus
  subscriptionPlanId: string
  packagePlanId: string
  /** Faltam no máximo X lavagens para a grátis. */
  loyaltyMissingMax: number | null
  debt: '' | 'yes' | 'no'
  /** Sem vir há mais de X dias. */
  awayDays: number | null
  gender: '' | 'F' | 'M'
  sort: ClubSort
}

export const EMPTY_FILTER: ClubFilter = {
  club: '',
  subscriptionPlanId: '',
  packagePlanId: '',
  loyaltyMissingMax: null,
  debt: '',
  awayDays: null,
  gender: '',
  sort: 'name',
}

/** Onde a lista está: todos os clientes ou dentro de uma assinatura, pacote ou fidelidade. */
export type ClubScope = { kind: 'all' } | { kind: 'subscription'; id: string } | { kind: 'package'; id: string } | { kind: 'loyalty' }

export const CLUB_OPTIONS: { value: ClubStatus; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'subscriber', label: 'Com assinatura' },
  { value: 'package', label: 'Com pacote' },
  { value: 'loyalty', label: 'Na fidelidade' },
  { value: 'no_subscription', label: 'Sem assinatura' },
  { value: 'no_package', label: 'Sem pacote' },
  { value: 'none', label: 'Sem assinatura e sem pacote' },
]

export const SORT_OPTIONS: { value: ClubSort; label: string }[] = [
  { value: 'name', label: 'Nome' },
  { value: 'most_used', label: 'Quem mais usou' },
  { value: 'debt', label: 'Quem mais deve' },
  { value: 'away', label: 'Sumidos primeiro' },
  { value: 'recent', label: 'Visita mais recente' },
  { value: 'spent', label: 'Quem mais gastou' },
]

export const AWAY_OPTIONS = [15, 30, 60, 90]
export const MISSING_OPTIONS = [1, 2, 3, 5]

export const debtOf = (r: ClubRow) => r.stats.receivable_cents + (r.stats.overdue_cents ?? 0)
export const subsOf = (r: ClubRow) => r.club?.subscriptions ?? []
export const packagesOf = (r: ClubRow) => r.club?.packages ?? []
export const hasSubscription = (r: ClubRow) => subsOf(r).length > 0
export const hasPackage = (r: ClubRow) => packagesOf(r).length > 0
export const inLoyalty = (r: ClubRow) => (r.club?.stamps ?? 0) > 0 || (r.club?.rewards_available ?? 0) > 0

export function daysSince(iso: string | null | undefined, today = new Date()): number | null {
  if (!iso) return null
  return Math.floor((today.getTime() - new Date(iso).getTime()) / 86_400_000)
}

/** Quem está dentro do grupo aberto no Clube. */
export function inScope(r: ClubRow, scope: ClubScope): boolean {
  if (scope.kind === 'subscription') return subsOf(r).some((s) => s.plan_id === scope.id)
  if (scope.kind === 'package') return packagesOf(r).some((p) => p.package_plan_id === scope.id)
  if (scope.kind === 'loyalty') return inLoyalty(r)
  return true
}

/** Quanto usou: lavagens da assinatura, do pacote, carimbos ou lavagens no total. */
export function usageOf(r: ClubRow, scope: ClubScope): number {
  if (scope.kind === 'subscription') return subsOf(r).filter((s) => s.plan_id === scope.id).reduce((n, s) => n + s.uses, 0)
  if (scope.kind === 'package') return r.club?.package_uses ?? 0
  if (scope.kind === 'loyalty') return (r.club?.stamps ?? 0) + (r.club?.rewards_available ?? 0) * 100
  return r.stats.washes
}

export function matchesFilter(r: ClubRow, f: ClubFilter, today = new Date()): boolean {
  const subs = hasSubscription(r)
  const pkgs = hasPackage(r)
  const status: Record<ClubStatus, boolean> = {
    '': true,
    none: !subs && !pkgs,
    no_subscription: !subs,
    no_package: !pkgs,
    subscriber: subs,
    package: pkgs,
    loyalty: inLoyalty(r),
  }
  if (!status[f.club]) return false
  if (f.subscriptionPlanId && !subsOf(r).some((s) => s.plan_id === f.subscriptionPlanId)) return false
  if (f.packagePlanId && !packagesOf(r).some((p) => p.package_plan_id === f.packagePlanId)) return false
  const missing = r.club?.loyalty_missing
  if (f.loyaltyMissingMax !== null && (missing == null || missing > f.loyaltyMissingMax)) return false
  if (f.debt === 'yes' && debtOf(r) <= 0) return false
  if (f.debt === 'no' && debtOf(r) > 0) return false
  if (f.awayDays !== null) {
    const d = daysSince(r.stats.last_visit, today)
    if (d !== null && d <= f.awayDays) return false
  }
  if (f.gender && r.gender !== f.gender) return false
  return true
}

export function sortRows(rows: ClubRow[], sort: ClubSort, scope: ClubScope): ClubRow[] {
  const time = (r: ClubRow) => (r.stats.last_visit ? new Date(r.stats.last_visit).getTime() : 0)
  const by: Record<ClubSort, (a: ClubRow, b: ClubRow) => number> = {
    name: (a, b) => a.name.localeCompare(b.name, 'pt-BR'),
    most_used: (a, b) => usageOf(b, scope) - usageOf(a, scope),
    debt: (a, b) => debtOf(b) - debtOf(a),
    away: (a, b) => time(a) - time(b),
    recent: (a, b) => time(b) - time(a),
    spent: (a, b) => b.stats.total_spent_cents - a.stats.total_spent_cents,
  }
  return [...rows].sort((a, b) => by[sort](a, b) || a.name.localeCompare(b.name, 'pt-BR'))
}

export function applyClub(rows: ClubRow[], f: ClubFilter, scope: ClubScope, today = new Date()): ClubRow[] {
  return sortRows(
    rows.filter((r) => inScope(r, scope) && matchesFilter(r, f, today)),
    f.sort,
    scope,
  )
}

export type Chip = { key: keyof ClubFilter; label: string }

/** O que está filtrado, em palavras, para a faixa "Filtro aplicado". */
export function filterChips(f: ClubFilter, names: { plan: (id: string) => string; pkg: (id: string) => string }): Chip[] {
  const chips: Chip[] = []
  if (f.club) chips.push({ key: 'club', label: CLUB_OPTIONS.find((o) => o.value === f.club)!.label })
  if (f.subscriptionPlanId) chips.push({ key: 'subscriptionPlanId', label: `Assinatura: ${names.plan(f.subscriptionPlanId)}` })
  if (f.packagePlanId) chips.push({ key: 'packagePlanId', label: `Pacote: ${names.pkg(f.packagePlanId)}` })
  if (f.loyaltyMissingMax !== null)
    chips.push({ key: 'loyaltyMissingMax', label: f.loyaltyMissingMax === 1 ? 'Falta 1 para a grátis' : `Faltam até ${f.loyaltyMissingMax} para a grátis` })
  if (f.debt) chips.push({ key: 'debt', label: f.debt === 'yes' ? 'Devendo' : 'Em dia' })
  if (f.awayDays !== null) chips.push({ key: 'awayDays', label: `Sem vir há +${f.awayDays} dias` })
  if (f.gender) chips.push({ key: 'gender', label: f.gender === 'F' ? 'Mulheres' : 'Homens' })
  if (f.sort !== 'name') chips.push({ key: 'sort', label: SORT_OPTIONS.find((o) => o.value === f.sort)!.label })
  return chips
}

export const clearChip = (f: ClubFilter, key: keyof ClubFilter): ClubFilter => ({ ...f, [key]: EMPTY_FILTER[key] })

const DAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const DAY_LONG = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

/** Dias da promoção em português curto: "Seg a sex", "Sábado", "Ter e qui", "Seg, qua e sex". 0 = segunda. */
export function weekdaysText(days: number[]): string {
  const d = [...new Set(days)].filter((x) => x >= 0 && x <= 6).sort((a, b) => a - b)
  if (d.length === 0) return 'Nenhum dia'
  if (d.length === 7) return 'Todos os dias'
  const short = d.map((x, i) => (i === 0 ? DAY_SHORT[x] : DAY_SHORT[x]?.toLowerCase()) ?? '')
  if (d.length === 1) return DAY_LONG[d[0] ?? 0] ?? ''
  const run = d.every((x, i) => i === 0 || x === (d[i - 1] ?? 0) + 1)
  if (run && d.length >= 3) return `${short[0]} a ${short[short.length - 1]}`
  return `${short.slice(0, -1).join(', ')} e ${short[short.length - 1]}`
}

/** Busca por nome, telefone ou placa (Clientes e listas do clube). */
export function matchesCustomer(c: Pick<ClubRow, 'name' | 'whatsapp' | 'vehicles'>, search: string): boolean {
  const q = search.trim().toLowerCase()
  return !q || [c.name, c.whatsapp, ...c.vehicles].some((t) => t.toLowerCase().includes(q))
}

/** Aviso ao salvar a fidelidade: diz quando lavagens já pagas entraram nas cartelas. */
export function loyaltySaved(added = 0): string {
  if (added === 0) return 'Fidelidade salva.'
  return added === 1 ? 'Fidelidade salva. 1 lavagem já paga entrou na cartela.' : `Fidelidade salva. ${added} lavagens já pagas entraram nas cartelas.`
}
